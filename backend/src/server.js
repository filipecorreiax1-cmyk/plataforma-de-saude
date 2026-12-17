require("dotenv").config();
const path=require("node:path"),crypto=require("node:crypto"),{Readable}=require("node:stream"),express=require("express"),helmet=require("helmet"),cookieParser=require("cookie-parser"),rateLimit=require("express-rate-limit"),bcrypt=require("bcryptjs"),jwt=require("jsonwebtoken"),speakeasy=require("speakeasy"),{PrismaClient}=require("@prisma/client"),{z}=require("zod");
const {calculateAvailableQuantity,reservationExpiresAt,reservationExpiresAtForBatch,missingRequiredDocuments,isCitizenRequestCancellable,isCitizenRequestTransitionAllowed,citizenRequestMatchesReservation,isPharmacyLocationEligible,isPharmacyRuleValid,canCompletePickupChange}=require("./pharmacy-domain");
const {isPharmacyPermissionValid}=require("./pharmacy-permissions");
const app=express(),prisma=new PrismaClient(),PORT=process.env.PORT||3000,SECRET=process.env.JWT_SECRET;
if (!SECRET || SECRET.length < 32) {
  throw new Error("Configure JWT_SECRET com ao menos 32 caracteres.");
}
app.disable("x-powered-by");app.set("trust proxy",1);
app.use((req,res,next)=>{req.id=require("node:crypto").randomUUID();res.setHeader("X-Request-Id",req.id);next()});
app.use((req,res,next)=>{if(process.env.NODE_ENV==="production"&&req.get("x-forwarded-proto")!=="https")return res.redirect(308,"https://"+req.get("host")+req.originalUrl);next()});
app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'","https://unpkg.com"],styleSrc:["'self'","'unsafe-inline'","https://unpkg.com"],imgSrc:["'self'","data:","https://tile.openstreetmap.org","https://*.tile.openstreetmap.org"],connectSrc:["'self'","https://nominatim.openstreetmap.org"],fontSrc:["'self'"],objectSrc:["'none'"],frameAncestors:["'none'"]}}}));app.use(express.json({limit:"6mb"}));app.use(cookieParser());app.use(rateLimit({windowMs:900000,limit:120,standardHeaders:"draft-8",legacyHeaders:false}));
const loginLimiter=rateLimit({windowMs:900000,limit:8,standardHeaders:"draft-8",legacyHeaders:false,message:{error:"Muitas tentativas de login. Aguarde 15 minutos."}});
const registerLimiter=rateLimit({windowMs:3600000,limit:5,standardHeaders:"draft-8",legacyHeaders:false,message:{error:"Muitas tentativas de cadastro. Tente novamente mais tarde."}});app.use(express.static(path.join(__dirname,"../../public")));
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "../../index.html"));
});
const {cpfOk,cpfMask,susMask}=require("./validation");
const {createQaAdminBootstrapRouter}=require("./qa-admin-bootstrap");
const {hashPatientIdentifier,identifierLast4}=require("./patient-identity");
const {saoPauloDate,isOperatingDate,isAllowedPeriod,isAllowedOperatingSchedule,isWithinPeriodTimes,isWithinAllowedHours,nextOperatingDates,localTime}=require("./operating-calendar");
const {isUnitOpenForDate,isUnitOpenForSchedule}=require("./unit-operating-calendar");
const {isUnitOpenAt,nextUnitResponseDeadline}=require("./service-request-deadline");
const safe=u=>({id:u.id,name:u.name,email:u.email,role:u.role,cpf:cpfMask(u.cpf),susCard:susMask(u.susCard),phone:u.phone,twoFactorOn:u.twoFactorOn});
const token=(u,mfaVerified=false)=>jwt.sign({sub:u.id,mfa:Boolean(mfaVerified)},SECRET,{expiresIn:"8h",issuer:"saude",audience:"portal"});
const auth=()=>async(req,res,next)=>{try{const t=req.cookies.saude_session||(req.headers.authorization||"").replace(/^Bearer /i,"");if(!t)return res.status(401).json({error:"Faça login para continuar."});const p=jwt.verify(t,SECRET,{issuer:"saude",audience:"portal"});const u=await prisma.user.findUnique({where:{id:p.sub}});if(!u||!u.active)return res.status(401).json({error:"Sessão inválida."});req.user=u;req.authClaims=p;next()}catch{return res.status(401).json({error:"Sessão expirada ou inválida."})}};
const roles=(...r)=>(req,res,next)=>{
 if(req.user.role==="ADMIN"&&(!req.user.twoFactorOn||req.authClaims?.mfa!==true)&&!req.path.includes("/2fa/"))return res.status(403).json({error:"Entre novamente com o código de autenticação em duas etapas para continuar."});
 return r.includes(req.user.role)?next():res.status(403).json({error:"Acesso não autorizado."});
};
const log=(actorId,action,entity,entityId)=>prisma.auditEvent.create({data:{actorId,action,entity,entityId}}).catch(()=>{});
const cpfSchema=z.string().transform(v=>v.replace(/\D/g,"")).refine(cpfOk,"CPF inválido");
app.get("/api/health",(q,s)=>s.json({status:"ok"}));
app.use("/api/qa/bootstrap-admin",createQaAdminBootstrapRouter({prisma,cpfOk}));
app.get("/api/internal/expire-service-requests",async(req,res)=>{
 const secret=process.env.CRON_SECRET;
 if(!secret||req.get("authorization")!=="Bearer "+secret)return res.status(401).json({error:"Acesso não autorizado."});
 try{
  const now=new Date();
  const count=await expireServiceRequestProposals(prisma);
  console.log(JSON.stringify({level:"info",event:"service_request_proposals_expired",count,at:now.toISOString()}));
  res.json({expired:count,at:now.toISOString()});
 }catch(error){logError(error,req);res.status(500).json({error:"Não foi possível expirar as propostas vencidas."})}
});

app.post("/api/auth/register",registerLimiter,async(req,res)=>{try{const d=z.object({name:z.string().trim().min(3).max(100),email:z.string().email().max(160),password:z.string().min(10).max(72),cpf:cpfSchema,phone:z.string().min(10).max(20),susCard:z.string().optional(),privacyNoticeAccepted:z.literal(true)}).parse(req.body);const email=d.email.toLowerCase();if(await prisma.user.findFirst({where:{OR:[{email},{cpf:d.cpf}]}}))return res.status(409).json({error:"Já existe cadastro com este e-mail ou CPF."});const u=await prisma.user.create({data:{name:d.name,email,cpf:d.cpf,phone:d.phone,susCard:d.susCard?d.susCard.replace(/\D/g,""):null,privacyNoticeAcceptedAt:new Date(),passwordHash:await bcrypt.hash(d.password,12),role:"PATIENT"}});await log(u.id,"PATIENT_REGISTERED","User",u.id);res.status(201).json({message:"Cadastro realizado. Faça login para continuar.",user:safe(u)})}catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível realizar o cadastro."})}});
app.post("/api/auth/login",loginLimiter,async(req,res)=>{try{const d=z.object({email:z.string().email(),password:z.string().min(1),otp:z.string().optional()}).parse(req.body);const u=await prisma.user.findUnique({where:{email:d.email.toLowerCase()}});if(!u||!u.active||!await bcrypt.compare(d.password,u.passwordHash))return res.status(401).json({error:"E-mail ou senha incorretos."});const requires2FA=["DOCTOR","NURSE","RECEPTIONIST","PHARMACIST","COORDINATOR"].includes(u.role)||(u.role==="ADMIN"&&u.twoFactorOn);if(requires2FA&&(!u.twoFactorOn||!u.twoFactorSecret))return res.status(403).json({error:"Esta conta profissional precisa ter a autenticação em duas etapas configurada e ativada pelo administrador antes do primeiro acesso."});if(requires2FA&&!d.otp)return res.json({requiresTwoFactor:true,message:"Senha confirmada. Informe o código de 6 dígitos do aplicativo autenticador e entre novamente."});if(requires2FA&&!speakeasy.totp.verify({secret:u.twoFactorSecret,encoding:"base32",token:d.otp,window:1}))return res.status(401).json({error:"Código de autenticação em duas etapas inválido. Confira o código atual do aplicativo autenticador."});res.cookie("saude_session",token(u,requires2FA),{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"strict",maxAge:28800000,path:"/"});await log(u.id,"LOGIN","User",u.id);res.json({user:safe(u)})}catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Dados de acesso inválidos."})}});
app.post("/api/auth/logout",(q,s)=>s.clearCookie("saude_session",{httpOnly:true,sameSite:"strict",secure:process.env.NODE_ENV==="production",path:"/"}).json({message:"Sessão encerrada."}));
app.get("/api/auth/me",auth(),(q,s)=>s.json({user:safe(q.user)}));
// Provisionamento de 2FA: somente administrador pode iniciar; o profissional confirma o código no app autenticador.
app.post("/api/admin/staff/:id/2fa/setup",auth(),roles("ADMIN"),async(req,res)=>{
 const staff=await prisma.user.findUnique({where:{id:req.params.id}});
 if(!staff||staff.role==="PATIENT")return res.status(404).json({error:"Profissional não encontrado."});
 const secret=speakeasy.generateSecret({name:"Saúde Perto ("+staff.email+")"});
 await prisma.user.update({where:{id:staff.id},data:{twoFactorSecret:secret.base32,twoFactorOn:false}});
 res.json({otpauthUrl:secret.otpauth_url,manualKey:secret.base32,instructions:"Cadastre a chave em um aplicativo autenticador e confirme o código para ativar."});
});
app.post("/api/admin/staff/:id/2fa/confirm",auth(),roles("ADMIN"),async(req,res)=>{
 const {otp}=z.object({otp:z.string().length(6)}).parse(req.body);
 const staff=await prisma.user.findUnique({where:{id:req.params.id}});
 if(!staff||!staff.twoFactorSecret)return res.status(404).json({error:"Configuração não iniciada."});
 if(!speakeasy.totp.verify({secret:staff.twoFactorSecret,encoding:"base32",token:otp,window:1}))return res.status(400).json({error:"Código inválido."});
 await prisma.user.update({where:{id:staff.id},data:{twoFactorOn:true}});
 await log(req.user.id,"STAFF_2FA_ENABLED","User",staff.id);
 res.json({message:"Autenticação em duas etapas ativada."});
});
app.get("/api/staff/doctors",async(q,s)=>{const now=new Date();const doctors=await prisma.user.findMany({where:{role:"DOCTOR",active:true,twoFactorOn:true,twoFactorSecret:{not:null},healthUnitAssignments:{some:{healthUnit:{is:{active:true}}}},OR:[{availableSlots:{some:{isOpen:true,startsAt:{gt:now},healthUnit:{is:{active:true}}}}},{doctorPeriodSchedules:{some:{active:true,date:{gte:new Date(new Date().toISOString().slice(0,10)+"T00:00:00.000Z")},healthUnit:{is:{active:true}},appointments:{none:{status:"SCHEDULED"}}}}}]},select:{id:true,name:true}});s.json({doctors})});
app.get("/api/units",async(q,s)=>{try{const units=await prisma.healthUnit.findMany({where:{active:true},select:{id:true,name:true,municipality:true,address:true,latitude:true,longitude:true},orderBy:[{municipality:"asc"},{name:"asc"}]});s.json({units});}catch(e){logError(e,q);s.status(500).json({error:"Não foi possível carregar as unidades disponíveis."});}});
app.get("/api/staff/slots",async(req,res)=>{
 const doctorId=String(req.query.doctorId||"");
 if(!doctorId)return res.status(400).json({error:"Informe o profissional."});
 const slots=await prisma.scheduleSlot.findMany({where:{doctorId,isOpen:true,startsAt:{gt:new Date()},healthUnitId:{not:null},healthUnit:{is:{active:true,doctors:{some:{doctorId}}}},doctor:{is:{active:true,twoFactorOn:true,twoFactorSecret:{not:null}}}},orderBy:{startsAt:"asc"},take:100,select:{id:true,startsAt:true,specialty:true,unit:true,healthUnitId:true}});
 const available=await Promise.all(slots.map(async slot=>{const period=localTime(slot.startsAt)<"12:00"?"MORNING":"AFTERNOON";return {...slot,allowed:await isUnitOpenForSchedule(prisma,slot.healthUnitId,saoPauloDate(slot.startsAt),period,slot.startsAt,new Date(slot.startsAt.getTime()+30*60000))}}));
 res.json({slots:available.filter(x=>x.allowed).map(({allowed,...slot})=>slot)});
});

const periodSchema=z.enum(["MORNING","AFTERNOON"]);
const imageSchema=z.string().max(5_000_000).optional().nullable().refine(v=>!v||/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v),"Envie uma imagem PNG, JPG ou WebP válida.");
const validationMessage=error=>error?.issues?.[0]?.message||error?.errors?.[0]?.message||(error?.status>=400&&error.status<500?error.message:undefined);
const requestId=req=>req?.id||"unknown";
const logError=(error,req)=>{
 const route=req?.route?.path?String(req.baseUrl||"")+String(req.route.path):String(req?.path||"/").split("?")[0];
 const record={level:"error",event:"request_failed",requestId:requestId(req),method:req?.method||"UNKNOWN",route,errorName:error?.name||"Error",errorCode:error?.code||undefined,stack:typeof error?.stack==="string"?error.stack.split("\n").slice(0,12).join("\n"):undefined};
 console.error(JSON.stringify(record));
};
const publicErrorMessage=(error,fallback)=>{
 if(error?.status>=400&&error.status<500&&typeof error.message==="string")return error.message;
 if(error?.name==="ZodError"&&(error.issues?.[0]?.message||error.errors?.[0]?.message))return error?.issues?.[0]?.message||error?.errors?.[0]?.message;
 if(error?.code==="P2002")return "Já existe um registro com esses dados.";
 if(error?.code==="P2025")return "O registro solicitado não foi encontrado.";
 return fallback;
};
async function materializeRecurringPeriods(unitId){
 const serviceDates=nextOperatingDates(new Date(),14);
 const firstDate=new Date(serviceDates[0]+"T00:00:00.000Z");
 const lastDate=new Date(serviceDates[serviceDates.length-1]+"T00:00:00.000Z");
 await prisma.$transaction(async tx=>{
  // Lock the unit, then batch-read its calendar to avoid N+1 queries
  // for each recurring rule and date inside the interactive transaction.
  await tx.$queryRaw`SELECT "id" FROM "HealthUnit" WHERE "id"=${unitId} FOR UPDATE`;
  const unit=await tx.healthUnit.findFirst({where:{id:unitId,active:true},select:{id:true,municipality:true}});
  if(!unit)return;
  const rules=await tx.doctorRecurringPeriod.findMany({where:{healthUnitId:unitId,active:true,validFrom:{lte:lastDate},OR:[{validUntil:null},{validUntil:{gte:firstDate}}],doctor:{is:{active:true,twoFactorOn:true,twoFactorSecret:{not:null}}},healthUnit:{is:{active:true}},period:{in:["MORNING","AFTERNOON"]}},orderBy:[{updatedAt:"asc"},{createdAt:"asc"},{id:"asc"}]});
  if(!rules.length)return;
  const weekdays=[...new Set(serviceDates.map(date=>new Date(date+"T00:00:00.000Z").getUTCDay()))];
  const [hours,closures]=await Promise.all([
   tx.healthUnitOperatingHour.findMany({where:{healthUnitId:unitId,weekday:{in:weekdays},active:true},select:{weekday:true,period:true,startsAtTime:true,endsAtTime:true}}),
   tx.healthUnitClosure.findMany({where:{date:{in:serviceDates.map(date=>new Date(date+"T00:00:00.000Z"))},OR:[{healthUnitId:unitId},{municipality:unit.municipality},{healthUnitId:null,municipality:null}]},select:{date:true}})
  ]);
  const hoursByKey=new Map(hours.map(hour=>[hour.weekday+"-"+hour.period,hour]));
  const closedDates=new Set(closures.map(closure=>closure.date.toISOString().slice(0,10)));
  const now=new Date();
  // A unique key allows only one period per doctor/unit/date/shift. If a recurring
  // rule changes, createMany(skipDuplicates) leaves the old generated row untouched.
  // Reconcile generated rows in place, but never rewrite a period with booked patients
  // or an active manually-published period.
  const desired=new Map();
  for(const rule of rules){
   for(const date of serviceDates){
    const day=new Date(date+"T00:00:00.000Z");
    if(day<rule.validFrom||(rule.validUntil&&day>rule.validUntil)||!rule.weekdays.includes(day.getUTCDay())||closedDates.has(date))continue;
    if(!isWithinPeriodTimes(rule.period,rule.startsAtTime,rule.endsAtTime))continue;
    const startsAt=new Date(date+"T"+rule.startsAtTime+":00-03:00");
    const endsAt=new Date(date+"T"+rule.endsAtTime+":00-03:00");
    if(endsAt<=now||localTime(startsAt)>=localTime(endsAt))continue;
    const hour=hoursByKey.get(day.getUTCDay()+"-"+rule.period);
    if(!hour||localTime(startsAt)<hour.startsAtTime||localTime(endsAt)>hour.endsAtTime)continue;
    const key=rule.doctorId+"-"+date+"-"+rule.period;
    // Ordered rules make the most recently changed valid rule the deterministic winner.
    desired.set(key,{doctorId:rule.doctorId,healthUnitId:unitId,date:day,period:rule.period,startsAt,endsAt,specialty:rule.specialty,capacity:rule.capacity,active:true,recurringPeriodId:rule.id});
   }
  }
  const doctorIds=[...new Set([...desired.values()].map(item=>item.doctorId))];
  const existingRows=doctorIds.length?await tx.doctorPeriodSchedule.findMany({
   where:{healthUnitId:unitId,doctorId:{in:doctorIds},date:{in:serviceDates.map(value=>new Date(value+"T00:00:00.000Z"))},period:{in:["MORNING","AFTERNOON"]}},
   include:{appointments:{where:{status:"SCHEDULED"},select:{id:true}}}
  }):[];
  const existingByKey=new Map(existingRows.map(item=>[item.doctorId+"-"+item.date.toISOString().slice(0,10)+"-"+item.period,item]));
  for(const [key,data] of desired){
   const existing=existingByKey.get(key);
   if(!existing){
    await tx.doctorPeriodSchedule.create({data});
    continue;
   }
   if(existing.appointments.length)continue;
   if(existing.active&&existing.recurringPeriodId===null){
    const existingDate=existing.date.toISOString().slice(0,10);
    const existingWeekday=existing.date.getUTCDay();
    const existingHour=hoursByKey.get(existingWeekday+"-"+existing.period);
    const existingStillFits=!closedDates.has(existingDate)&&Boolean(existingHour)&&localTime(existing.startsAt)>=existingHour.startsAtTime&&localTime(existing.endsAt)<=existingHour.endsAtTime&&localTime(existing.startsAt)<localTime(existing.endsAt);
    if(existingStillFits)continue;
   }
   await tx.doctorPeriodSchedule.update({where:{id:existing.id},data:{
    startsAt:data.startsAt,endsAt:data.endsAt,specialty:data.specialty,capacity:data.capacity,
    active:true,recurringPeriodId:data.recurringPeriodId
   }});
  }
 },{maxWait:10000,timeout:15000});
}
app.get("/api/period-schedules",async(req,res)=>{
 try{
  const unitId=String(req.query.unitId||"");
  const specialty=String(req.query.specialty||"");
  const date=String(req.query.date||"");
  if(!unitId)return res.status(400).json({error:"Selecione a unidade."});
  const serviceDates=nextOperatingDates(new Date(),14);
  await materializeRecurringPeriods(unitId);
  const where={healthUnitId:unitId,active:true,period:{in:["MORNING","AFTERNOON"]},date:{in:serviceDates.map(value=>new Date(value+"T00:00:00.000Z"))},endsAt:{gt:new Date()},doctor:{is:{active:true,twoFactorOn:true,twoFactorSecret:{not:null},healthUnitAssignments:{some:{healthUnitId:unitId}}}},healthUnit:{is:{active:true}},...(specialty?{specialty}:{})};
  if(date){
   if(!serviceDates.includes(date))return res.json({schedules:[]});
   where.date=new Date(date+"T00:00:00.000Z");
  }
  await expireServiceRequestProposals(prisma,{healthUnitId:unitId});
  const schedules=await prisma.doctorPeriodSchedule.findMany({where,include:{doctor:{select:{id:true,name:true}},appointments:{where:{status:"SCHEDULED"},select:{id:true}}},orderBy:[{date:"asc"},{startsAt:"asc"},{doctor:{name:"asc"}}]});
  const eligible=await Promise.all(schedules.map(async x=>{
   const [unitOpen,held]=await Promise.all([
    isUnitOpenForSchedule(prisma,x.healthUnitId,x.date.toISOString().slice(0,10),x.period,x.startsAt,x.endsAt),
    prisma.serviceRequest.count({where:{proposedPeriodScheduleId:x.id,status:"PROPOSAL_SENT",responseDeadlineAt:{gt:new Date()}}})
   ]);
   return {...x,unitOpen,held};
  }));
  res.json({schedules:eligible.filter(x=>x.unitOpen&&x.appointments.length+x.held<x.capacity&&isWithinPeriodTimes(x.period,localTime(x.startsAt),localTime(x.endsAt))).map(x=>({id:x.id,date:x.date,period:x.period,startsAt:x.startsAt,endsAt:x.endsAt,specialty:x.specialty,unitId:x.healthUnitId,unit:x.healthUnitId,doctor:x.doctor,capacity:x.capacity,remaining:x.capacity-x.appointments.length-x.held}))});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar os períodos disponíveis."})}
});
app.get("/api/admin/recurring-periods",auth(),roles("ADMIN"),async(req,res)=>{
 const schedules=await prisma.doctorRecurringPeriod.findMany({where:{period:{in:["MORNING","AFTERNOON"]}},include:{doctor:{select:{id:true,name:true}},healthUnit:{select:{id:true,name:true}}},orderBy:{createdAt:"desc"},take:100});
 res.json({schedules:schedules.filter(x=>x.weekdays.every(day=>Number.isInteger(day)&&day>=0&&day<=6)&&isWithinPeriodTimes(x.period,x.startsAtTime,x.endsAtTime))});
});
app.patch("/api/admin/recurring-periods/:id",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const {active}=z.object({active:z.boolean()}).parse(req.body);
  const rule=await prisma.$transaction(async tx=>{
   const current=await tx.doctorRecurringPeriod.findUnique({where:{id:req.params.id}});
   if(!current)throw Object.assign(new Error("Repetição não encontrada."),{status:404});
   await tx.$queryRaw`SELECT "id" FROM "HealthUnit" WHERE "id"=${current.healthUnitId} FOR UPDATE`;
   if(active){
    if(!isAllowedPeriod(current.period)||current.weekdays.some(day=>!Number.isInteger(day)||day<0||day>6)||!isWithinPeriodTimes(current.period,current.startsAtTime,current.endsAtTime))throw Object.assign(new Error("Confira os dias selecionados e os horários: manhã das 06h às 12h ou tarde das 12h às 18h."),{status:400});
    const [unit,doctor,assignment,specialty,configuredDays]=await Promise.all([
     tx.healthUnit.findFirst({where:{id:current.healthUnitId,active:true}}),
     tx.user.findFirst({where:{id:current.doctorId,role:"DOCTOR",active:true,twoFactorOn:true,twoFactorSecret:{not:null}}}),
     tx.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:current.healthUnitId,doctorId:current.doctorId}}}),
     tx.doctorSpecialty.findFirst({where:{doctorId:current.doctorId,name:current.specialty}}),
     tx.healthUnitOperatingHour.findMany({where:{healthUnitId:current.healthUnitId,weekday:{in:current.weekdays},period:current.period,active:true},select:{weekday:true}})
    ]);
    if(!unit||!doctor||!assignment||!specialty)throw Object.assign(new Error("A unidade, o médico, o 2FA ou a especialidade não está habilitado para esta repetição."),{status:409});
    if(new Set(configuredDays.map(x=>x.weekday)).size!==new Set(current.weekdays).size)throw Object.assign(new Error("A unidade não possui expediente ativo para todos os dias selecionados nesta repetição."),{status:409});
   }
   const updated=await tx.doctorRecurringPeriod.update({where:{id:current.id},data:{active}});
   const today=new Date(saoPauloDate()+"T00:00:00.000Z");
   if(!active){
    const schedules=await tx.doctorPeriodSchedule.findMany({
     where:{recurringPeriodId:updated.id,date:{gte:today}},
     include:{appointments:{where:{status:"SCHEDULED"},select:{id:true}}}
    });
    for(const schedule of schedules){
     if(schedule.appointments.length){
      // Keep booked periods available for their existing patients, but close
      // any remaining capacity after the recurring rule is deactivated.
      await tx.doctorPeriodSchedule.update({where:{id:schedule.id},data:{active:true,capacity:schedule.appointments.length}});
     }else{
      await tx.doctorPeriodSchedule.update({where:{id:schedule.id},data:{active:false}});
     }
    }
   }else{
    const schedules=await tx.doctorPeriodSchedule.findMany({where:{recurringPeriodId:updated.id,date:{gte:today},startsAt:{gt:new Date()}}});
    for(const schedule of schedules){
     const date=schedule.date.toISOString().slice(0,10);
     const open=await isUnitOpenForSchedule(tx,schedule.healthUnitId,date,schedule.period,schedule.startsAt,schedule.endsAt);
     if(open)await tx.doctorPeriodSchedule.update({where:{id:schedule.id},data:{active:true}});
    }
   }
   return updated;
  });
  await log(req.user.id,active?"RECURRING_PERIOD_ACTIVATED":"RECURRING_PERIOD_DEACTIVATED","DoctorRecurringPeriod",rule.id);
  res.json({schedule:rule,message:active?"Repetição reativada.":"Repetição desativada. Os períodos já publicados e agendamentos existentes foram preservados."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível alterar a repetição.")})}
});
app.get("/api/admin/period-schedules",auth(),roles("ADMIN"),async(req,res)=>{
 const serviceDates=nextOperatingDates(new Date(),14);
 const schedules=await prisma.doctorPeriodSchedule.findMany({where:{period:{in:["MORNING","AFTERNOON"]},date:{in:serviceDates.map(value=>new Date(value+"T00:00:00.000Z"))}},include:{doctor:{select:{id:true,name:true}},healthUnit:{select:{id:true,name:true}},_count:{select:{appointments:true}}},orderBy:[{date:"asc"},{startsAt:"asc"}]});
 const rows=await Promise.all(schedules.map(async x=>({...x,booked:await prisma.appointment.count({where:{periodScheduleId:x.id,status:"SCHEDULED"}})})));
 const eligible=await Promise.all(rows.map(async x=>({...x,unitOpen:await isUnitOpenForSchedule(prisma,x.healthUnitId,x.date.toISOString().slice(0,10),x.period,x.startsAt,x.endsAt)})));res.json({schedules:eligible.filter(x=>x.unitOpen&&isWithinPeriodTimes(x.period,new Intl.DateTimeFormat("en-GB",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(x.startsAt),new Intl.DateTimeFormat("en-GB",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(x.endsAt))),visibleDates:serviceDates});
});
app.patch("/api/admin/period-schedules/:id",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const {active}=z.object({active:z.boolean()}).parse(req.body);
  const item=await prisma.$transaction(async tx=>{
   const current=await tx.doctorPeriodSchedule.findUnique({where:{id:req.params.id}});
   if(!current)throw Object.assign(new Error("Período não encontrado."),{status:404});
   await tx.$queryRaw`SELECT "id" FROM "HealthUnit" WHERE "id"=${current.healthUnitId} FOR UPDATE`;
   if(active){
    const date=current.date.toISOString().slice(0,10);
    if(!isAllowedOperatingSchedule(date,current.period)||current.startsAt<=new Date()||!isWithinPeriodTimes(current.period,localTime(current.startsAt),localTime(current.endsAt)))throw Object.assign(new Error("Só é permitido reativar períodos futuros dentro do horário de manhã ou tarde."),{status:400});
    const [unit,doctor,assignment,specialty]=await Promise.all([
     tx.healthUnit.findFirst({where:{id:current.healthUnitId,active:true}}),
     tx.user.findFirst({where:{id:current.doctorId,role:"DOCTOR",active:true,twoFactorOn:true,twoFactorSecret:{not:null}}}),
     tx.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:current.healthUnitId,doctorId:current.doctorId}}}),
     tx.doctorSpecialty.findFirst({where:{doctorId:current.doctorId,name:current.specialty}})
    ]);
    if(!unit||!doctor||!assignment||!specialty)throw Object.assign(new Error("A unidade, o médico, o 2FA ou a especialidade não está habilitado para este período."),{status:409});
    if(!await isUnitOpenForSchedule(tx,current.healthUnitId,date,current.period,current.startsAt,current.endsAt))throw Object.assign(new Error("A unidade está fechada nesta data ou o período está fora do expediente configurado."),{status:409});
   }
   return tx.doctorPeriodSchedule.update({where:{id:current.id},data:{active}});
  });
  await log(req.user.id,active?"DOCTOR_PERIOD_ACTIVATED":"DOCTOR_PERIOD_DEACTIVATED","DoctorPeriodSchedule",item.id);
  res.json({schedule:item,message:active?"Período reativado.":"Período desativado para novas reservas."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível alterar o período.")})}
});
app.post("/api/admin/recurring-periods",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({doctorId:z.string().uuid(),healthUnitId:z.string().uuid(),validFrom:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),validUntil:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),weekdays:z.array(z.number().int().min(0).max(6)).min(1).max(7),period:periodSchema,startsAtTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),endsAtTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),specialty:z.string().trim().min(2).max(80),capacity:z.number().int().min(1).max(200)}).parse(req.body);
  const from=new Date(d.validFrom+"T00:00:00.000Z"),to=d.validUntil?new Date(d.validUntil+"T00:00:00.000Z"):null;
  if(to&&to<from)return res.status(400).json({error:"A data final deve ser igual ou posterior à data inicial."});
  if(!isWithinPeriodTimes(d.period,d.startsAtTime,d.endsAtTime))return res.status(400).json({error:"Manhã: entre 06h e 12h. Tarde: entre 12h e 18h. Atendimento noturno não é permitido."});
  if(from<new Date(new Date().toISOString().slice(0,10)+"T00:00:00.000Z"))return res.status(400).json({error:"A repetição deve começar hoje ou em uma data futura."});
  const rule=await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT "id" FROM "HealthUnit" WHERE "id"=${d.healthUnitId} FOR UPDATE`;
   const [doctor,unit,assignment,specialtyAssignment]=await Promise.all([
    tx.user.findFirst({where:{id:d.doctorId,role:"DOCTOR",active:true,twoFactorOn:true,twoFactorSecret:{not:null}}}),
    tx.healthUnit.findFirst({where:{id:d.healthUnitId,active:true}}),
    tx.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:d.healthUnitId,doctorId:d.doctorId}}}),
    tx.doctorSpecialty.findFirst({where:{doctorId:d.doctorId,name:d.specialty}})
   ]);
   if(!doctor||!unit||!assignment)throw Object.assign(new Error("Confira se o médico está ativo, com 2FA e vinculado à unidade ativa."),{status:409});
   if(!specialtyAssignment)throw Object.assign(new Error("Esta especialidade não está cadastrada no perfil do médico."),{status:409});
   const configuredDays=await tx.healthUnitOperatingHour.findMany({where:{healthUnitId:unit.id,weekday:{in:d.weekdays},period:d.period,active:true},select:{weekday:true}});
   if(new Set(configuredDays.map(x=>x.weekday)).size!==new Set(d.weekdays).size)throw Object.assign(new Error("A unidade precisa ter expediente ativo em todos os dias selecionados para esta repetição."),{status:409});
   return tx.doctorRecurringPeriod.create({data:{...d,weekdays:[...new Set(d.weekdays)],validFrom:from,validUntil:to}});
  });
  await materializeRecurringPeriods(d.healthUnitId);
  await log(req.user.id,"DOCTOR_RECURRING_PERIOD_CREATED","DoctorRecurringPeriod",rule.id);
  res.status(201).json({schedule:rule,message:"Repetição semanal cadastrada. Os períodos dos próximos 14 dias serão preparados automaticamente conforme os dias selecionados."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível cadastrar a repetição semanal.")})}
});
app.post("/api/admin/period-schedules",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({doctorId:z.string().uuid(),healthUnitId:z.string().uuid(),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),period:periodSchema,startsAt:z.string().datetime(),endsAt:z.string().datetime(),specialty:z.string().trim().min(2).max(80),capacity:z.number().int().min(1).max(200)}).parse(req.body);
  const start=new Date(d.startsAt),end=new Date(d.endsAt),day=new Date(d.date+"T00:00:00.000Z");
  if(!isAllowedOperatingSchedule(d.date,d.period)||saoPauloDate(start)!==d.date||saoPauloDate(end)!==d.date||!isWithinPeriodTimes(d.period,new Intl.DateTimeFormat("en-GB",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(start),new Intl.DateTimeFormat("en-GB",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(end)))return res.status(400).json({error:"Manhã: entre 06h e 12h. Tarde: entre 12h e 18h. Escolha um dia e horário dentro do expediente da unidade."});
  if(start<=new Date()||end<=start)return res.status(400).json({error:"Confira a data e o intervalo do período."});
  const schedule=await prisma.$transaction(async tx=>{
   // Lock the unit first so schedule creation cannot race with closures or hours changes.
   await tx.$queryRaw`SELECT "id" FROM "HealthUnit" WHERE "id"=${d.healthUnitId} FOR UPDATE`;
   const [doctor,unit,assignment,specialtyAssignment]=await Promise.all([
    tx.user.findFirst({where:{id:d.doctorId,role:"DOCTOR",active:true,twoFactorOn:true,twoFactorSecret:{not:null}}}),
    tx.healthUnit.findFirst({where:{id:d.healthUnitId,active:true}}),
    tx.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:d.healthUnitId,doctorId:d.doctorId}}}),
    tx.doctorSpecialty.findFirst({where:{doctorId:d.doctorId,name:d.specialty}})
   ]);
   if(!doctor||!unit||!assignment)throw Object.assign(new Error("Confira se o médico está ativo, com 2FA e vinculado à unidade ativa."),{status:409});
   if(!specialtyAssignment)throw Object.assign(new Error("Esta especialidade não está cadastrada no perfil do médico. Atualize as especialidades antes de publicar o período."),{status:409});
   if(!await isUnitOpenForSchedule(tx,d.healthUnitId,d.date,d.period,start,end))throw Object.assign(new Error("O horário informado não está dentro do funcionamento configurado para esta unidade ou existe um fechamento."),{status:409});
   const unique={doctorId_healthUnitId_date_period:{doctorId:d.doctorId,healthUnitId:d.healthUnitId,date:day,period:d.period}};
   const existing=await tx.doctorPeriodSchedule.findUnique({where:unique,include:{appointments:{where:{status:"SCHEDULED"},select:{id:true}}}});
   if(existing&&existing.appointments.length){
    if(!existing.active)throw Object.assign(new Error("Este período está desativado e possui pacientes agendados. Não o reative por uma nova publicação; regularize os atendimentos primeiro."),{status:409});
    if(existing.startsAt.getTime()!==start.getTime()||existing.endsAt.getTime()!==end.getTime()||existing.specialty!==d.specialty)throw Object.assign(new Error("Este período já possui pacientes. Para preservar os comprovantes e horários, não altere início, fim ou especialidade; publique outro período ou ajuste apenas a capacidade."),{status:409});
    if(existing.appointments.length>d.capacity)throw Object.assign(new Error("A capacidade não pode ficar abaixo dos pacientes já agendados ("+existing.appointments.length+")."),{status:409});
   }
   return tx.doctorPeriodSchedule.upsert({where:unique,create:{...d,date:day,startsAt:start,endsAt:end},update:{startsAt:start,endsAt:end,specialty:d.specialty,capacity:d.capacity,active:true}});
  });
  await log(req.user.id,"DOCTOR_PERIOD_SCHEDULE_SAVED","DoctorPeriodSchedule",schedule.id);
  res.status(201).json({schedule,message:"Período de atendimento publicado."});
 }catch(e){logError(e,req);res.status(e.status||(e.code==="P2002"?409:400)).json({error:e.code==="P2002"?"Já existe um período para este médico, unidade e dia.":validationMessage(e)||publicErrorMessage(e,"Não foi possível publicar o período.")})}
});
app.patch("/api/appointments/:id/period",auth(),roles("PATIENT"),async(req,res)=>{
 try{
  const {periodScheduleId}=z.object({periodScheduleId:z.string().uuid()}).parse(req.body);
  const updated=await prisma.$transaction(async tx=>{
   const appointment=await tx.appointment.findUnique({where:{id:req.params.id}});
   if(!appointment||appointment.patientId!==req.user.id)throw Object.assign(new Error("Agendamento não encontrado."),{status:404});
   if(appointment.status!=="SCHEDULED")throw Object.assign(new Error("Este agendamento não está ativo."),{status:409});
   if(!appointment.periodScheduleId)throw Object.assign(new Error("Este agendamento antigo não utiliza períodos flexíveis e não pode ser alterado por esta opção."),{status:409});
   const source=await tx.doctorPeriodSchedule.findUnique({where:{id:appointment.periodScheduleId}});
   if(!source)throw Object.assign(new Error("O período original não foi encontrado. Procure a unidade para regularizar o atendimento."),{status:409});
   if(source.id===periodScheduleId)throw Object.assign(new Error("Selecione um período diferente do atual."),{status:400});
   await tx.$queryRaw`SELECT "id" FROM "DoctorPeriodSchedule" WHERE "id" = ${periodScheduleId} FOR UPDATE`;
   const target=await tx.doctorPeriodSchedule.findUnique({where:{id:periodScheduleId},include:{appointments:{where:{status:"SCHEDULED"},select:{id:true}}}});
   if(!target||!target.active||target.endsAt<=new Date()||!isAllowedOperatingSchedule(target.date.toISOString().slice(0,10),target.period)||saoPauloDate(target.startsAt)!==target.date.toISOString().slice(0,10)||!isWithinPeriodTimes(target.period,localTime(target.startsAt),localTime(target.endsAt))||target.appointments.length>=target.capacity||target.date<new Date(saoPauloDate()+"T00:00:00.000Z"))throw Object.assign(new Error("Este período não possui mais disponibilidade."),{status:409});
   if(target.doctorId!==appointment.doctorId||target.healthUnitId!==source.healthUnitId)throw Object.assign(new Error("A troca deve ser para outro período do mesmo médico e unidade."),{status:400});
   const [unit,doctor,assignment,specialty]=await Promise.all([
    tx.healthUnit.findFirst({where:{id:target.healthUnitId,active:true}}),
    tx.user.findFirst({where:{id:target.doctorId,role:"DOCTOR",active:true,twoFactorOn:true,twoFactorSecret:{not:null}}}),
    tx.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:target.healthUnitId,doctorId:target.doctorId}}}),
    tx.doctorSpecialty.findFirst({where:{doctorId:target.doctorId,name:target.specialty}})
   ]);
   if(!unit||!doctor||!assignment||!specialty)throw Object.assign(new Error("A unidade ou o profissional não está mais habilitado para este atendimento."),{status:409});
   if(!await isUnitOpenForSchedule(tx,target.healthUnitId,target.date.toISOString().slice(0,10),target.period,target.startsAt,target.endsAt))throw Object.assign(new Error("A unidade está fechada nesta data ou o período está fora do horário de funcionamento."),{status:409});
   return tx.appointment.update({where:{id:appointment.id},data:{periodScheduleId:target.id,startsAt:target.startsAt,specialty:target.specialty,unit:unit.name}});
  });
  await log(req.user.id,"APPOINTMENT_PERIOD_CHANGED","Appointment",updated.id);
  res.json({appointment:updated,message:"Período alterado com sucesso."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:publicErrorMessage(e,"Não foi possível alterar o período.")})}
});
app.post("/api/admin/slots",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({doctorId:z.string().uuid(),healthUnitId:z.string().uuid(),startsAt:z.string().datetime(),specialty:z.string().trim().min(2).max(80)}).parse(req.body);
  const slotStart=new Date(d.startsAt);
  if(!isOperatingDate(saoPauloDate(slotStart))||!isWithinAllowedHours(slotStart))return res.status(400).json({error:"Horários avulsos devem respeitar o expediente da unidade, entre 06h e 18h."});
  if(slotStart<=new Date())return res.status(400).json({error:"O horário precisa ser futuro."});
  const slot=await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT "id" FROM "HealthUnit" WHERE "id"=${d.healthUnitId} FOR UPDATE`;
   const [doctor,unit,assignment]=await Promise.all([
    tx.user.findFirst({where:{id:d.doctorId,role:"DOCTOR",active:true,twoFactorOn:true,twoFactorSecret:{not:null}}}),
    tx.healthUnit.findFirst({where:{id:d.healthUnitId,active:true}}),
    tx.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:d.healthUnitId,doctorId:d.doctorId}}})
   ]);
   if(!doctor)throw Object.assign(new Error("Médico não encontrado ou inativo."),{status:404});
   if(!unit)throw Object.assign(new Error("Unidade não encontrada ou ainda não está ativa."),{status:404});
   if(!assignment)throw Object.assign(new Error("Vincule este médico à unidade antes de publicar horários."),{status:409});
   const legacyPeriod=localTime(slotStart)<"12:00"?"MORNING":"AFTERNOON";
   if(!await isUnitOpenForSchedule(tx,unit.id,saoPauloDate(slotStart),legacyPeriod,slotStart,new Date(slotStart.getTime()+30*60000)))throw Object.assign(new Error("Este horário está fora do funcionamento cadastrado para a unidade ou há um fechamento."),{status:409});
   return tx.scheduleSlot.create({data:{doctorId:d.doctorId,healthUnitId:unit.id,startsAt:slotStart,specialty:d.specialty,unit:unit.name}});
  });
  await log(req.user.id,"SCHEDULE_SLOT_CREATED","ScheduleSlot",slot.id);
  res.status(201).json({slot});
 }catch(e){logError(e,req);res.status(e.status||(e.code==="P2002"?409:400)).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível cadastrar horário.")})}
});
app.get("/api/admin/closures",auth(),roles("ADMIN"),async(req,res)=>{
 const closures=await prisma.healthUnitClosure.findMany({where:{date:{gte:new Date(saoPauloDate()+"T00:00:00.000Z")}},include:{healthUnit:{select:{id:true,name:true,municipality:true}}},orderBy:{date:"asc"},take:200});
 res.json({closures});
});
app.post("/api/admin/closures",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),healthUnitId:z.string().uuid().nullable().optional(),municipality:z.string().trim().min(2).max(120).nullable().optional(),reason:z.string().trim().min(3).max(240)}).parse(req.body);
  const parsed=new Date(d.date+"T00:00:00.000Z");
  if(Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==d.date||d.date<saoPauloDate())return res.status(400).json({error:"Informe uma data válida, de hoje em diante."});
  if(d.healthUnitId&&d.municipality)return res.status(400).json({error:"Escolha uma unidade específica, um município ou todas as unidades."});
  if(d.healthUnitId&&!await prisma.healthUnit.findUnique({where:{id:d.healthUnitId}}))return res.status(404).json({error:"Unidade não encontrada."});
  if(d.municipality&&!await prisma.healthUnit.findFirst({where:{municipality:d.municipality}}))return res.status(404).json({error:"Não há unidades cadastradas neste município."});
  const scheduleWhere={date:parsed,...(d.healthUnitId?{healthUnitId:d.healthUnitId}:d.municipality?{healthUnit:{is:{municipality:d.municipality}}}:{})};
  const slotWhere={isOpen:true,startsAt:{gte:new Date(d.date+"T00:00:00-03:00"),lt:new Date(new Date(d.date+"T00:00:00-03:00").getTime()+86400000)},...(d.healthUnitId?{healthUnitId:d.healthUnitId}:d.municipality?{healthUnit:{is:{municipality:d.municipality}}}:{})};
  const closure=await prisma.$transaction(async tx=>{
   // Lock affected units first; schedule creation and operating-hours changes use the same lock.
   if(d.healthUnitId)await tx.$queryRaw`SELECT "id" FROM "HealthUnit" WHERE "id"=${d.healthUnitId} FOR UPDATE`;
   else if(d.municipality)await tx.$queryRaw`SELECT "id" FROM "HealthUnit" WHERE "municipality"=${d.municipality} ORDER BY "id" FOR UPDATE`;
   else await tx.$queryRaw`SELECT "id" FROM "HealthUnit" ORDER BY "id" FOR UPDATE`;
   // Lock the same schedule/slot rows used by booking before checking appointments.
   const lockedSchedules=d.healthUnitId
    ?await tx.$queryRaw`SELECT "id" FROM "DoctorPeriodSchedule" WHERE "date"=${parsed} AND "healthUnitId"=${d.healthUnitId} FOR UPDATE`
    :d.municipality
     ?await tx.$queryRaw`SELECT p."id" FROM "DoctorPeriodSchedule" p JOIN "HealthUnit" u ON u."id"=p."healthUnitId" WHERE p."date"=${parsed} AND u."municipality"=${d.municipality} FOR UPDATE OF p`
     :await tx.$queryRaw`SELECT "id" FROM "DoctorPeriodSchedule" WHERE "date"=${parsed} FOR UPDATE`;
   const lockedSlots=d.healthUnitId
    ?await tx.$queryRaw`SELECT "id" FROM "ScheduleSlot" WHERE "startsAt">=${new Date(d.date+"T00:00:00-03:00")} AND "startsAt"<${new Date(new Date(d.date+"T00:00:00-03:00").getTime()+86400000)} AND "healthUnitId"=${d.healthUnitId} FOR UPDATE`
    :d.municipality
     ?await tx.$queryRaw`SELECT s."id" FROM "ScheduleSlot" s JOIN "HealthUnit" u ON u."id"=s."healthUnitId" WHERE s."startsAt">=${new Date(d.date+"T00:00:00-03:00")} AND s."startsAt"<${new Date(new Date(d.date+"T00:00:00-03:00").getTime()+86400000)} AND u."municipality"=${d.municipality} FOR UPDATE OF s`
     :await tx.$queryRaw`SELECT "id" FROM "ScheduleSlot" WHERE "startsAt">=${new Date(d.date+"T00:00:00-03:00")} AND "startsAt"<${new Date(new Date(d.date+"T00:00:00-03:00").getTime()+86400000)} FOR UPDATE`;
   const ids=lockedSchedules.map(x=>x.id);
   const periodAppointments=ids.length?await tx.appointment.count({where:{status:"SCHEDULED",periodScheduleId:{in:ids}}}):0;
   const legacyAppointments=await tx.appointment.count({where:{status:"SCHEDULED",slotId:{not:null},startsAt:slotWhere.startsAt,...(d.healthUnitId?{slot:{is:{healthUnitId:d.healthUnitId}}}:d.municipality?{slot:{is:{healthUnit:{is:{municipality:d.municipality}}}}}:{})}});
   if(periodAppointments+legacyAppointments>0)throw Object.assign(new Error("Existem "+(periodAppointments+legacyAppointments)+" agendamento(s) nesta data. Reagende ou cancele esses atendimentos antes de registrar o fechamento; nenhum histórico será apagado."),{status:409});
   const item=await tx.healthUnitClosure.create({data:{date:parsed,healthUnitId:d.healthUnitId||null,municipality:d.municipality||null,reason:d.reason}});
   await tx.doctorPeriodSchedule.updateMany({where:scheduleWhere,data:{active:false}});
   await tx.scheduleSlot.updateMany({where:slotWhere,data:{isOpen:false}});
   return item;
  });
  await log(req.user.id,"UNIT_CLOSURE_CREATED","HealthUnitClosure",closure.id);
  res.status(201).json({closure,message:"Fechamento registrado. Novos agendamentos foram bloqueados nessa data."});
 }catch(e){logError(e,req);res.status(e.code==="P2002"?409:400).json({error:e.code==="P2002"?"Já existe um fechamento com este escopo nesta data.":validationMessage(e)||"Não foi possível registrar o fechamento."})}
});
app.delete("/api/admin/closures/:id",auth(),roles("ADMIN"),async(req,res)=>{
 const closure=await prisma.healthUnitClosure.findUnique({where:{id:req.params.id}});
 if(!closure)return res.status(404).json({error:"Fechamento não encontrado."});
 await prisma.healthUnitClosure.delete({where:{id:closure.id}});
 await log(req.user.id,"UNIT_CLOSURE_REMOVED","HealthUnitClosure",closure.id);
 res.json({message:"Fechamento removido. Os períodos desativados não serão reativados automaticamente; revise e publique novamente se a unidade voltar a funcionar."});
});
app.get("/api/admin/units/:id/operating-hours",auth(),roles("ADMIN"),async(req,res)=>{
 const unit=await prisma.healthUnit.findUnique({where:{id:req.params.id},select:{id:true,name:true,municipality:true,active:true}});
 if(!unit)return res.status(404).json({error:"Unidade não encontrada."});
 const hours=await prisma.healthUnitOperatingHour.findMany({where:{healthUnitId:unit.id},orderBy:[{weekday:"asc"},{period:"asc"}]});
 res.json({unit,hours});
});
app.put("/api/admin/units/:id/operating-hours",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({hours:z.array(z.object({weekday:z.number().int().min(0).max(6),period:periodSchema,startsAtTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),endsAtTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),active:z.boolean()})).max(14)}).parse(req.body);
  const unit=await prisma.healthUnit.findUnique({where:{id:req.params.id}});
  if(!unit)return res.status(404).json({error:"Unidade não encontrada."});
  const keys=d.hours.map(x=>x.weekday+"-"+x.period);
  if(new Set(keys).size!==keys.length)return res.status(400).json({error:"Há períodos duplicados no mesmo dia."});
  for(const h of d.hours)if(!isWithinPeriodTimes(h.period,h.startsAtTime,h.endsAtTime))return res.status(400).json({error:"Manhã deve ficar entre 06h e 12h; tarde, entre 12h e 18h."});
  if(unit.active&&!d.hours.some(x=>x.active))return res.status(400).json({error:"Uma unidade ativa precisa ter pelo menos um período de funcionamento."});
  const today=new Date(saoPauloDate()+"T00:00:00.000Z");
  const now=new Date();
  await prisma.$transaction(async tx=>{
   // Serialize expediente changes with schedule creation, closure registration and bookings.
   await tx.$queryRaw`SELECT "id" FROM "HealthUnit" WHERE "id"=${unit.id} FOR UPDATE`;
   await tx.$queryRaw`SELECT "id" FROM "DoctorPeriodSchedule" WHERE "healthUnitId"=${unit.id} AND "active"=true AND "date">=${today} FOR UPDATE`;
   await tx.$queryRaw`SELECT "id" FROM "ScheduleSlot" WHERE "healthUnitId"=${unit.id} AND "isOpen"=true AND "startsAt">${now} FOR UPDATE`;
   const [futureSchedules,futureSlots]=await Promise.all([
    tx.doctorPeriodSchedule.findMany({where:{healthUnitId:unit.id,active:true,date:{gte:today}},include:{appointments:{where:{status:"SCHEDULED"},select:{id:true}}}}),
    tx.scheduleSlot.findMany({where:{healthUnitId:unit.id,isOpen:true,startsAt:{gt:now}},include:{appointment:{select:{id:true,status:true}}}})
   ]);
   const hoursByKey=new Map(d.hours.filter(x=>x.active).map(x=>[x.weekday+"-"+x.period,x]));
   const invalid=[];
   for(const schedule of futureSchedules){
    const weekday=schedule.date.getUTCDay(),h=hoursByKey.get(weekday+"-"+schedule.period);
    const start=localTime(schedule.startsAt),end=localTime(schedule.endsAt);
    if(!h||start<h.startsAtTime||end>h.endsAtTime)invalid.push(schedule);
   }
   const invalidSlots=[];
   for(const slot of futureSlots){
    const date=saoPauloDate(slot.startsAt),weekday=new Date(date+"T00:00:00.000Z").getUTCDay();
    const period=localTime(slot.startsAt)<"12:00"?"MORNING":"AFTERNOON",h=hoursByKey.get(weekday+"-"+period);
    const slotEnd=new Date(slot.startsAt.getTime()+30*60000);
    if(!h||localTime(slot.startsAt)<h.startsAtTime||localTime(slotEnd)>h.endsAtTime)invalidSlots.push(slot);
   }
   if(invalid.some(x=>x.appointments.length)||invalidSlots.some(x=>x.appointment?.status==="SCHEDULED"))throw Object.assign(new Error("Há atendimentos agendados fora do novo expediente. Reagende esses pacientes antes de alterar o funcionamento."),{status:409});
   await tx.healthUnitOperatingHour.deleteMany({where:{healthUnitId:unit.id}});
   if(d.hours.length)await tx.healthUnitOperatingHour.createMany({data:d.hours.map(x=>({...x,healthUnitId:unit.id}))});
   if(invalid.length)await tx.doctorPeriodSchedule.updateMany({where:{id:{in:invalid.map(x=>x.id)}},data:{active:false}});
   if(invalidSlots.length)await tx.scheduleSlot.updateMany({where:{id:{in:invalidSlots.map(x=>x.id)},isOpen:true},data:{isOpen:false}});
  });
  await log(req.user.id,"UNIT_OPERATING_HOURS_UPDATED","HealthUnit",unit.id);
  res.json({message:"Funcionamento da unidade atualizado. Períodos futuros incompatíveis e sem pacientes foram desativados.",hours:d.hours});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível atualizar o funcionamento da unidade.")})}
});
app.get("/api/admin/units",auth(),roles("ADMIN"),async(q,s)=>{
 const today=new Date(saoPauloDate()+"T00:00:00.000Z");
 const [units,closures]=await Promise.all([
  prisma.healthUnit.findMany({include:{doctors:{include:{doctor:{select:{id:true,name:true,active:true}}}},staffMembers:{include:{user:{select:{id:true,name:true,role:true,active:true,twoFactorOn:true}}}},operatingHours:{where:{active:true},select:{weekday:true,period:true,startsAtTime:true,endsAtTime:true},orderBy:[{weekday:"asc"},{period:"asc"}]}},orderBy:[{municipality:"asc"},{name:"asc"}]}),
  prisma.healthUnitClosure.findMany({where:{date:{gte:today}},select:{id:true,healthUnitId:true,municipality:true,date:true,reason:true},orderBy:{date:"asc"},take:500})
 ]);
 s.json({units:units.map(unit=>({...unit,doctors:unit.doctors.map(item=>item.doctor),closures:closures.filter(x=>x.healthUnitId===unit.id||x.municipality===unit.municipality||(!x.healthUnitId&&!x.municipality))}))});
});
app.post("/api/admin/units",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({name:z.string().trim().min(3).max(120),address:z.string().trim().min(5).max(240),phone:z.string().trim().max(30).optional().default(""),municipality:z.string().trim().min(2).max(120),coverageArea:z.string().trim().max(240).optional().default(""),latitude:z.number().min(-90).max(90).nullable().optional(),longitude:z.number().min(-180).max(180).nullable().optional()}).parse(req.body);
  const unit=await prisma.healthUnit.create({data:{...d,active:false}});
  await log(req.user.id,"HEALTH_UNIT_CREATED","HealthUnit",unit.id);
  res.status(201).json({unit,message:"Unidade cadastrada como Em preparação. Ative-a somente após revisar os dados."});
 }catch(e){logError(e,req);res.status(e.code==="P2002"?409:400).json({error:e.code==="P2002"?"Já existe uma unidade com esse nome.":validationMessage(e)||"Não foi possível cadastrar a unidade."})}
});
app.patch("/api/admin/units/:id",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({name:z.string().trim().min(3).max(120).optional(),address:z.string().trim().min(5).max(240).optional(),phone:z.string().trim().max(30).optional(),municipality:z.string().trim().min(2).max(120).optional(),coverageArea:z.string().trim().max(240).optional(),latitude:z.number().min(-90).max(90).nullable().optional(),longitude:z.number().min(-180).max(180).nullable().optional(),active:z.boolean().optional()}).refine(v=>Object.keys(v).length>0).parse(req.body);
  if(d.active===true){const configured=await prisma.healthUnitOperatingHour.count({where:{healthUnitId:req.params.id,active:true}});if(!configured)return res.status(409).json({error:"Configure pelo menos um dia e período de funcionamento antes de ativar esta unidade."});}
  const unit=await prisma.$transaction(async tx=>{
   const updated=await tx.healthUnit.update({where:{id:req.params.id},data:d});
   if(d.active===false)await tx.scheduleSlot.updateMany({where:{healthUnitId:updated.id,isOpen:true,startsAt:{gt:new Date()}},data:{isOpen:false}});
   return updated;
  });
  await log(req.user.id,d.active===undefined?"HEALTH_UNIT_UPDATED":d.active?"HEALTH_UNIT_ACTIVATED":"HEALTH_UNIT_DEACTIVATED","HealthUnit",unit.id);
  res.json({unit});
 }catch(e){logError(e,req);res.status(e.code==="P2025"?404:e.code==="P2002"?409:400).json({error:e.code==="P2025"?"Unidade não encontrada.":e.code==="P2002"?"Já existe uma unidade com esse nome.":validationMessage(e)||"Não foi possível atualizar a unidade."})}
});
app.post("/api/admin/units/:id/doctors",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const {doctorId}=z.object({doctorId:z.string().uuid()}).parse(req.body);
  const [unit,doctor]=await Promise.all([
   prisma.healthUnit.findUnique({where:{id:req.params.id}}),
   prisma.user.findFirst({where:{id:doctorId,role:"DOCTOR",active:true}})
  ]);
  if(!unit)return res.status(404).json({error:"Unidade não encontrada."});
  if(!doctor)return res.status(404).json({error:"Médico não encontrado ou inativo."});
  const assignment=await prisma.healthUnitDoctor.upsert({where:{healthUnitId_doctorId:{healthUnitId:unit.id,doctorId:doctor.id}},create:{healthUnitId:unit.id,doctorId:doctor.id},update:{}});
  await log(req.user.id,"HEALTH_UNIT_DOCTOR_ASSIGNED","HealthUnitDoctor",assignment.id);
  res.status(201).json({assignment,message:"Profissional vinculado à unidade."});
 }catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível vincular o profissional."})}
});
app.post("/api/admin/units/:id/staff",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const {userId}=z.object({userId:z.string().uuid()}).parse(req.body);
  const [unit,staff]=await Promise.all([
   prisma.healthUnit.findUnique({where:{id:req.params.id}}),
   prisma.user.findFirst({where:{id:userId,active:true,role:{in:["DOCTOR","NURSE","RECEPTIONIST","PHARMACIST","COORDINATOR"]}}})
  ]);
  if(!unit)return res.status(404).json({error:"Unidade não encontrada."});
  if(!staff)return res.status(404).json({error:"Profissional não encontrado ou inativo."});
  const assignment=await prisma.healthUnitStaff.upsert({where:{healthUnitId_userId:{healthUnitId:unit.id,userId:staff.id}},create:{healthUnitId:unit.id,userId:staff.id},update:{}});
  await log(req.user.id,"HEALTH_UNIT_STAFF_ASSIGNED","HealthUnitStaff",assignment.id);
  res.status(201).json({assignment,message:"Profissional vinculado à unidade."});
 }catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível vincular o profissional."})}
});
app.delete("/api/admin/units/:id/staff/:userId",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const unitId=req.params.id,userId=req.params.userId;
  const activeResponsibility=await prisma.pharmacyTechnicalResponsibility.findFirst({where:{professionalUserId:userId,pharmacyLocation:{healthUnitId:unitId},status:"ACTIVE"},select:{id:true}});
  if(activeResponsibility)return res.status(409).json({error:"Este profissional possui designação de responsável técnico ativa nesta unidade. Encerre ou substitua formalmente a designação antes de remover o vínculo."});
  const result=await prisma.$transaction(async tx=>{
   const removed=await tx.healthUnitStaff.deleteMany({where:{healthUnitId:unitId,userId}});
   if(removed.count)await tx.pharmacyStaffPermission.updateMany({where:{userId,pharmacyLocation:{healthUnitId:unitId},revokedAt:null},data:{revokedAt:new Date()}});
   return removed;
  });
  if(!result.count)return res.status(404).json({error:"Vínculo não encontrado."});
  await log(req.user.id,"HEALTH_UNIT_STAFF_UNASSIGNED","HealthUnitStaff",unitId+":"+userId);
  res.json({message:"Vínculo removido. As permissões farmacêuticas locais também foram revogadas; o histórico foi preservado."});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível remover o vínculo."})}
});
app.delete("/api/admin/units/:id/doctors/:doctorId",auth(),roles("ADMIN"),async(req,res)=>{
 const result=await prisma.$transaction(async tx=>{const removed=await tx.healthUnitDoctor.deleteMany({where:{healthUnitId:req.params.id,doctorId:req.params.doctorId}});if(removed.count)await tx.scheduleSlot.updateMany({where:{healthUnitId:req.params.id,doctorId:req.params.doctorId,isOpen:true},data:{isOpen:false}});return removed;});
 if(!result.count)return res.status(404).json({error:"Vínculo não encontrado."});
 await log(req.user.id,"HEALTH_UNIT_DOCTOR_UNASSIGNED","HealthUnitDoctor",req.params.id+":"+req.params.doctorId);
 res.json({message:"Vínculo removido."});
});
app.get("/api/admin/staff",auth(),roles("ADMIN"),async(q,s)=>{
 const staff=await prisma.user.findMany({where:{role:{in:["DOCTOR","NURSE","RECEPTIONIST","PHARMACIST","COORDINATOR","ADMIN"]}},select:{id:true,name:true,email:true,role:true,active:true,twoFactorOn:true,doctorSpecialties:{select:{name:true,isPrimary:true},orderBy:{isPrimary:"desc"}}},orderBy:{name:"asc"}});
 s.json({staff});
});
app.patch("/api/admin/staff/:id/specialties",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({specialties:z.array(z.string().trim().min(2).max(80)).max(12)}).parse(req.body);
  const names=[...new Set(d.specialties.map(x=>x.trim()).filter(Boolean))];
  if(!names.length)return res.status(400).json({error:"Informe ao menos uma especialidade para o médico."});
  const doctor=await prisma.user.findFirst({where:{id:req.params.id,role:"DOCTOR"}});
  if(!doctor)return res.status(404).json({error:"Médico não encontrado."});
  await prisma.$transaction(async tx=>{
   await tx.doctorSpecialty.deleteMany({where:{doctorId:doctor.id}});
   await tx.doctorSpecialty.createMany({data:names.map((name,index)=>({doctorId:doctor.id,name,isPrimary:index===0}))});
  });
  await log(req.user.id,"DOCTOR_SPECIALTIES_UPDATED","User",doctor.id);
  res.json({message:"Especialidades atualizadas.",specialties:names.map((name,index)=>({name,isPrimary:index===0}))});
 }catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível atualizar as especialidades."})}
});
app.patch("/api/admin/staff/:id/status",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const {active}=z.object({active:z.boolean()}).parse(req.body);
  const staff=await prisma.user.findUnique({where:{id:req.params.id}});
  if(!staff||!["DOCTOR","NURSE","RECEPTIONIST","PHARMACIST","COORDINATOR"].includes(staff.role))return res.status(404).json({error:"Profissional não encontrado."});
  if(staff.id===req.user.id)return res.status(400).json({error:"Não é permitido desativar a própria conta por esta função."});
  if(!active&&staff.role==="PHARMACIST"){
   const responsibility=await prisma.pharmacyTechnicalResponsibility.findFirst({where:{professionalUserId:staff.id,status:"ACTIVE"},select:{id:true}});
   if(responsibility)return res.status(409).json({error:"Este farmacêutico possui designação de responsável técnico ativa. Encerre ou substitua formalmente a designação antes de desativar a conta."});
  }
  await prisma.$transaction(async tx=>{
   await tx.user.update({where:{id:staff.id},data:{active}});
   if(!active&&staff.role==="DOCTOR")await tx.scheduleSlot.updateMany({where:{doctorId:staff.id,isOpen:true,startsAt:{gt:new Date()}},data:{isOpen:false}});
   if(!active&&staff.role==="PHARMACIST")await tx.pharmacyStaffPermission.updateMany({where:{userId:staff.id,revokedAt:null},data:{revokedAt:new Date()}});
  });
  await log(req.user.id,active?"STAFF_REACTIVATED":"STAFF_DEACTIVATED","User",staff.id);
  res.json({message:active?"Profissional reativado. Revise e publique novos horários quando estiver pronto.":"Profissional desativado. Novos agendamentos foram bloqueados; consultas existentes e histórico foram preservados."});
 }catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível alterar a situação do profissional."})}
});
app.post("/api/admin/staff",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({name:z.string().trim().min(3).max(100),email:z.string().email(),cpf:cpfSchema,phone:z.string().min(10).max(20),password:z.string().min(12).max(72),role:z.enum(["DOCTOR","NURSE","RECEPTIONIST","PHARMACIST","COORDINATOR"]),specialties:z.array(z.string().trim().min(2).max(80)).max(12).optional().default([]),unitId:z.string().uuid().optional(),unitIds:z.array(z.string().uuid()).max(30).optional().default([])}).parse(req.body);
  const specialties=[...new Set(d.specialties.map(x=>x.trim()).filter(Boolean))],unitIds=[...new Set(d.unitIds)];
  if(d.role==="DOCTOR"&&!specialties.length)return res.status(400).json({error:"Informe ao menos uma especialidade para o médico."});
  const email=d.email.toLowerCase();
  if(await prisma.user.findFirst({where:{OR:[{email},{cpf:d.cpf}]}}))return res.status(409).json({error:"E-mail ou CPF já cadastrado."});
  if(d.role==="RECEPTIONIST"&&!d.unitId)return res.status(400).json({error:"Selecione a unidade do recepcionista."});
  if(d.role==="RECEPTIONIST"&&unitIds.length)return res.status(400).json({error:"O cadastro de recepcionista exige somente uma unidade."});
  if(d.role==="PHARMACIST"&&!unitIds.length)return res.status(400).json({error:"Selecione ao menos uma unidade para o farmacêutico."});
  if(d.role==="PHARMACIST"&&d.unitId)return res.status(400).json({error:"Para farmacêutico, utilize a seleção de uma ou mais unidades."});
  if(!["RECEPTIONIST","PHARMACIST"].includes(d.role)&&(d.unitId||unitIds.length))return res.status(400).json({error:"Este perfil não aceita vínculo inicial por este formulário."});
  const u=await prisma.$transaction(async tx=>{
   if(d.role==="PHARMACIST"){
    const units=await tx.healthUnit.findMany({where:{id:{in:unitIds},active:true},select:{id:true}});
    if(units.length!==unitIds.length)throw Object.assign(new Error("Uma ou mais unidades não foram encontradas ou estão inativas."),{status:400});
   }
   if(d.role==="RECEPTIONIST"){
    const unit=await tx.healthUnit.findFirst({where:{id:d.unitId,active:true},select:{id:true}});
    if(!unit)throw Object.assign(new Error("Unidade não encontrada ou inativa."),{status:400});
   }
   const created=await tx.user.create({data:{name:d.name,email,cpf:d.cpf,phone:d.phone,passwordHash:await bcrypt.hash(d.password,12),role:d.role}});
   if(d.role==="DOCTOR")await tx.doctorSpecialty.createMany({data:specialties.map((name,index)=>({doctorId:created.id,name,isPrimary:index===0}))});
   if(d.role==="RECEPTIONIST")await tx.healthUnitStaff.create({data:{healthUnitId:d.unitId,userId:created.id}});
   if(d.role==="PHARMACIST")await tx.healthUnitStaff.createMany({data:unitIds.map(healthUnitId=>({healthUnitId,userId:created.id}))});
   return created;
  },{maxWait:10000,timeout:15000});
  await log(req.user.id,"STAFF_CREATED","User",u.id);
  res.status(201).json({staff:{id:u.id,name:u.name,email:u.email,role:u.role,twoFactorOn:false},message:d.role==="PHARMACIST"?"Farmacêutico cadastrado e vinculado às unidades selecionadas. Configure o 2FA e as permissões de cada farmácia antes de liberar o acesso.":"Profissional cadastrado. Configure o 2FA antes de liberar o acesso."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível cadastrar o profissional."})}
});

// Catálogo municipal: inativação preserva referências e histórico.

/* Imagens do catálogo: arquivos privados, validados por assinatura real e sem base64 no banco. */
const medicationImageType=buffer=>{
 if(!Buffer.isBuffer(buffer))return null;
 if(buffer.length>=8&&buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return "image/png";
 if(buffer.length>=3&&buffer[0]===0xff&&buffer[1]===0xd8&&buffer[2]===0xff)return "image/jpeg";
 if(buffer.length>=12&&buffer.toString("ascii",0,4)==="RIFF"&&buffer.toString("ascii",8,12)==="WEBP")return "image/webp";
 return null;
};
app.post("/api/admin/pharmacy/medications/:medicationId/image",auth(),roles("ADMIN"),express.raw({type:["image/png","image/jpeg","image/webp"],limit:"5mb"}),async(req,res)=>{
 let storageKey;
 try{
  const bytes=req.body, mimeType=medicationImageType(bytes);
  if(!mimeType||bytes.length<32||bytes.length>5*1024*1024)return res.status(400).json({error:"Envie uma imagem PNG, JPG ou WebP válida de até 5 MB."});
  const medication=await prisma.medication.findUnique({where:{id:req.params.medicationId},select:{id:true,name:true}});
  if(!medication)return res.status(404).json({error:"Medicamento não encontrado."});
  storageKey="pharmacy/medications/"+medication.id+"/"+crypto.randomUUID()+"."+({ "image/png":"png","image/jpeg":"jpg","image/webp":"webp"}[mimeType]);
  const {put,del}=await import("@vercel/blob");
  await put(storageKey,bytes,{access:"private",contentType:mimeType,addRandomSuffix:false});
  try{
   await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT "id" FROM "Medication" WHERE "id"=${medication.id} FOR UPDATE`;
    await tx.medicationImage.updateMany({where:{medicationId:medication.id,status:"ACTIVE"},data:{status:"REPLACED",replacedAt:new Date()}});
    await tx.medicationImage.create({data:{medicationId:medication.id,storageKey,mimeType,byteSize:bytes.length,altText:"Imagem ilustrativa de "+medication.name,uploadedById:req.user.id}});
   });
  }catch(error){await del(storageKey).catch(()=>{});throw error}
  await log(req.user.id,"PHARMACY_MEDICATION_IMAGE_UPLOADED","Medication",medication.id);
  res.status(201).json({message:"Imagem do medicamento salva no armazenamento privado."});
 }catch(e){logError(e,req);res.status(e.status||500).json({error:e.status===413?"A imagem excede o limite de 5 MB.":"Não foi possível salvar a imagem do medicamento."})}
});
app.get("/api/admin/pharmacy/medications/:medicationId/image",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const image=await prisma.medicationImage.findFirst({where:{medicationId:req.params.medicationId,status:"ACTIVE"},orderBy:{createdAt:"desc"},select:{storageKey:true,mimeType:true,byteSize:true}});
  if(!image)return res.status(404).end();
  const {get}=await import("@vercel/blob"),file=await get(image.storageKey,{access:"private"});
  if(!file?.stream||file.blob?.contentType!==image.mimeType)return res.status(404).end();
  res.setHeader("Content-Type",image.mimeType);
  res.setHeader("Content-Disposition",'inline; filename="imagem-medicamento"');
  res.setHeader("Cache-Control","private, no-store, max-age=0");
  res.setHeader("X-Content-Type-Options","nosniff");
  if(image.byteSize)res.setHeader("Content-Length",String(image.byteSize));
  Readable.fromWeb(file.stream).on("error",error=>{logError(error,req);if(!res.headersSent)res.status(502).end();else res.destroy(error)}).pipe(res);
 }catch(e){logError(e,req);if(!res.headersSent)res.status(500).end()}
});

app.get("/api/admin/pharmacy/rename-reference",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const q=String(req.query.q||"").trim().slice(0,120);
  const where=q?{OR:[{dcb:{contains:q,mode:"insensitive"}},{concentration:{contains:q,mode:"insensitive"}},{pharmaceuticalForm:{contains:q,mode:"insensitive"}},{fundingComponent:{contains:q,mode:"insensitive"}},{fundingGroup:{contains:q,mode:"insensitive"}},{atcCode:{contains:q,mode:"insensitive"}}]}:{};
  const [items,total]=await Promise.all([
   prisma.renameMedicationReference.findMany({where,orderBy:[{dcb:"asc"},{concentration:"asc"}],take:500}),
   prisma.renameMedicationReference.count({where})
  ]);
  res.json({items,total,edition:"RENAME 2024 — 2ª edição (2025)"});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível consultar a referência RENAME."})}
});
app.post("/api/admin/pharmacy/rename-reference/import",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const payload=z.object({records:z.array(z.object({
   sourceKey:z.string().trim().min(1).max(240),
   dcb:z.string().trim().min(2).max(240),
   concentration:z.string().trim().min(1).max(160),
   pharmaceuticalForm:z.string().trim().min(2).max(160),
   fundingComponent:z.string().trim().min(2).max(120),
   fundingGroup:z.string().trim().max(80).optional().nullable(),
   annex:z.enum(["I","II","III","V"]),
   atcCode:z.string().trim().max(40).optional().nullable(),
   sourceEdition:z.string().trim().min(2).max(80),
   sourceReference:z.string().trim().min(10).max(500)
  })).min(1).max(2000)}).parse(req.body);
  const keys=payload.records.map(x=>x.sourceKey);
  if(new Set(keys).size!==keys.length)return res.status(400).json({error:"O arquivo contém chaves duplicadas. Corrija antes de importar."});
  let created=0,updated=0;
  await prisma.$transaction(async tx=>{
   for(const item of payload.records){
    const exists=await tx.renameMedicationReference.findUnique({where:{sourceKey:item.sourceKey},select:{id:true}});
    await tx.renameMedicationReference.upsert({
     where:{sourceKey:item.sourceKey},
     create:{...item,fundingGroup:item.fundingGroup||null,atcCode:item.atcCode||null},
     update:{dcb:item.dcb,concentration:item.concentration,pharmaceuticalForm:item.pharmaceuticalForm,fundingComponent:item.fundingComponent,fundingGroup:item.fundingGroup||null,annex:item.annex,atcCode:item.atcCode||null,sourceEdition:item.sourceEdition,sourceReference:item.sourceReference}
    });
    if(exists)updated++;else created++;
   }
  },{timeout:20000});
  await log(req.user.id,"PHARMACY_RENAME_REFERENCE_IMPORTED","RenameMedicationReference",null,{created,updated,edition:"RENAME 2024 — 2ª edição (2025)"});
  res.status(200).json({message:"Referência RENAME importada sem alterar estoque ou catálogo municipal.",created,updated});
 }catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível importar a referência RENAME."})}
});

app.get("/api/admin/pharmacy/medications",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const medications=await prisma.medication.findMany({orderBy:[{active:"desc"},{name:"asc"}],include:{_count:{select:{pharmacyRules:true}},images:{where:{status:"ACTIVE"},select:{id:true,altText:true,mimeType:true},take:1}}});
  res.json({medications});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar o catálogo de medicamentos."})}
});
app.post("/api/admin/pharmacy/medications",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({
   code:z.string().trim().max(60).regex(/^[A-Za-z0-9._-]+$/).optional().nullable(),
   name:z.string().trim().min(2).max(180),activeIngredient:z.string().trim().min(2).max(180),
   concentration:z.string().trim().min(1).max(100),pharmaceuticalForm:z.string().trim().min(2).max(100),
   presentation:z.string().trim().min(1).max(160),unitOfMeasure:z.string().trim().min(1).max(40),
   classification:z.enum(["BASIC","SPECIALIZED","CONTROLLED","OTHER"]).default("BASIC"),
   requiresPrescription:z.boolean().default(true),
   controlledCategory:z.enum(["ANTIMICROBIAL","CONTROLLED_A","CONTROLLED_B","CONTROLLED_C","OTHER"]).nullable().optional(),
   storageInstructions:z.string().trim().max(1000).optional().nullable(),
   catalogOrigin:z.enum(["MUNICIPAL","RENAME"]).default("MUNICIPAL"),
   sourceKey:z.string().trim().min(1).max(240).optional().nullable(),
   sourceEdition:z.string().trim().min(1).max(80).optional().nullable(),
   fundingComponent:z.string().trim().min(1).max(120).optional().nullable(),
   sourceReference:z.string().trim().min(1).max(500).optional().nullable()
  }).refine(d=>d.catalogOrigin!=="RENAME"||(Boolean(d.sourceEdition)&&Boolean(d.sourceReference)),{message:"Para referência RENAME, informe a edição e a fonte oficial.",path:["sourceReference"]}).parse(req.body);
  if(d.classification==="CONTROLLED"&&!d.controlledCategory)return res.status(400).json({error:"Informe a categoria regulatória do medicamento controlado."});
  if(d.classification!=="CONTROLLED"&&d.controlledCategory)return res.status(400).json({error:"Categoria controlada só pode ser informada para classificação CONTROLLED."});
  if(d.classification==="CONTROLLED"&&!d.requiresPrescription)return res.status(400).json({error:"Medicamento controlado deve exigir receita."});
  const medication=await prisma.medication.create({data:{...d,code:d.code?.toUpperCase()||null,sourceKey:d.sourceKey||null,sourceEdition:d.sourceEdition||null,fundingComponent:d.fundingComponent||null,sourceReference:d.sourceReference||null,createdById:req.user.id}});
  await log(req.user.id,"PHARMACY_MEDICATION_CREATED","Medication",medication.id);
  res.status(201).json({medication,message:"Medicamento cadastrado no catálogo. Ainda não há estoque nem disponibilidade de retirada associados."});
 }catch(e){logError(e,req);res.status(e.code==="P2002"?409:400).json({error:e.code==="P2002"?"Já existe medicamento com esse código.":validationMessage(e)||"Não foi possível cadastrar o medicamento."})}
});
app.patch("/api/admin/pharmacy/medications/:medicationId",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({
   code:z.string().trim().max(60).regex(/^[A-Za-z0-9._-]+$/).nullable().optional(),
   name:z.string().trim().min(2).max(180).optional(),activeIngredient:z.string().trim().min(2).max(180).optional(),
   concentration:z.string().trim().min(1).max(100).optional(),pharmaceuticalForm:z.string().trim().min(2).max(100).optional(),
   presentation:z.string().trim().min(1).max(160).optional(),unitOfMeasure:z.string().trim().min(1).max(40).optional(),
   classification:z.enum(["BASIC","SPECIALIZED","CONTROLLED","OTHER"]).optional(),
   requiresPrescription:z.boolean().optional(),
   controlledCategory:z.enum(["ANTIMICROBIAL","CONTROLLED_A","CONTROLLED_B","CONTROLLED_C","OTHER"]).nullable().optional(),
   storageInstructions:z.string().trim().max(1000).nullable().optional(),
   catalogOrigin:z.enum(["MUNICIPAL","RENAME"]).optional(),
   sourceKey:z.string().trim().min(1).max(240).nullable().optional(),
   sourceEdition:z.string().trim().min(1).max(80).nullable().optional(),
   fundingComponent:z.string().trim().min(1).max(120).nullable().optional(),
   sourceReference:z.string().trim().min(1).max(500).nullable().optional(),
   active:z.boolean().optional()
  }).refine(v=>Object.keys(v).length>0).parse(req.body);
  const current=await prisma.medication.findUnique({where:{id:req.params.medicationId},select:{id:true,classification:true,controlledCategory:true,requiresPrescription:true,catalogOrigin:true,sourceEdition:true,sourceReference:true}});
  if(!current)return res.status(404).json({error:"Medicamento não encontrado."});
  const origin=d.catalogOrigin??current.catalogOrigin,edition=d.sourceEdition!==undefined?d.sourceEdition:current.sourceEdition,reference=d.sourceReference!==undefined?d.sourceReference:current.sourceReference;
  if(origin==="RENAME"&&(!edition||!reference))return res.status(400).json({error:"Para referência RENAME, informe a edição e a fonte oficial."});
  const classification=d.classification??current.classification,category=d.controlledCategory!==undefined?d.controlledCategory:current.controlledCategory,requires=d.requiresPrescription??current.requiresPrescription;
  if(classification==="CONTROLLED"&&(!category||!requires))return res.status(400).json({error:"Medicamento controlado exige categoria regulatória e receita obrigatória."});
  if(classification!=="CONTROLLED"&&category)return res.status(400).json({error:"Remova a categoria controlada antes de alterar a classificação."});
  const medication=await prisma.medication.update({where:{id:current.id},data:{...d,code:d.code===undefined?undefined:(d.code?.toUpperCase()||null),updatedById:req.user.id}});
  await log(req.user.id,d.active===false?"PHARMACY_MEDICATION_DEACTIVATED":"PHARMACY_MEDICATION_UPDATED","Medication",medication.id);
  res.json({medication,message:d.active===false?"Medicamento inativado. Regras e histórico foram preservados.":"Cadastro do medicamento atualizado."});
 }catch(e){logError(e,req);res.status(e.code==="P2002"?409:e.code==="P2025"?404:400).json({error:e.code==="P2002"?"Já existe medicamento com esse código.":e.code==="P2025"?"Medicamento não encontrado.":validationMessage(e)||"Não foi possível atualizar o medicamento."})}
});
app.get("/api/admin/pharmacy/medications/:medicationId/rules",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const rules=await prisma.pharmacyMedicationRule.findMany({where:{medicationId:req.params.medicationId},include:{pharmacyLocation:{select:{id:true,code:true,name:true,type:true,active:true,habilitationStatus:true}}},orderBy:[{program:"asc"},{createdAt:"desc"}]});
  res.json({rules});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar as regras do medicamento."})}
});
app.put("/api/admin/pharmacy/medications/:medicationId/rules/:locationId/:program",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const program=z.enum(["MUNICIPAL_BASIC","CEAF","CONTROLLED","OTHER"]).parse(req.params.program);
  const d=z.object({
   enabled:z.boolean(),requiresColdChain:z.boolean().default(false),storageConfirmed:z.boolean().default(false),
   authorizationReference:z.string().trim().max(160).optional().nullable(),
   authorizationAuthority:z.string().trim().max(160).optional().nullable(),
   validFrom:z.coerce.date().nullable().optional(),validUntil:z.coerce.date().nullable().optional(),
   requiredDocuments:z.array(z.string().trim().min(2).max(120)).max(30).default([]),
   reservationHours:z.number().int().min(1).max(168).default(48),
   notes:z.string().trim().max(1000).optional().nullable()
  }).parse(req.body);
  const [medication,location]=await Promise.all([
   prisma.medication.findUnique({where:{id:req.params.medicationId},select:{id:true,active:true,classification:true,controlledCategory:true}}),
   prisma.pharmacyLocation.findUnique({where:{id:req.params.locationId},select:{id:true,active:true,habilitationStatus:true,habilitatedUntil:true,healthUnitId:true,healthUnit:{select:{active:true}}}})
  ]);
  if(!medication||!location)return res.status(404).json({error:"Medicamento ou farmácia não encontrado."});
  if(d.enabled&&(!medication.active||!location.active||location.habilitationStatus!=="ACTIVE"||(location.habilitatedUntil&&location.habilitatedUntil<=new Date())||(location.healthUnitId&&!location.healthUnit?.active)))return res.status(409).json({error:"Só é possível habilitar a regra para medicamento ativo e farmácia vigente, habilitada e vinculada a unidade ativa."});
  if(d.enabled&&medication.classification==="SPECIALIZED"&&program!=="CEAF")return res.status(400).json({error:"Medicamento especializado só pode ser configurado no programa CEAF."});
  if(d.enabled&&medication.classification==="CONTROLLED"&&program!=="CONTROLLED")return res.status(400).json({error:"Medicamento controlado exige regra do programa CONTROLLED."});
  if(d.enabled&&program==="CEAF"&&(!d.authorizationReference||!d.authorizationAuthority||!d.validFrom))return res.status(400).json({error:"CEAF exige referência de autorização, autoridade emissora e início de vigência."});
  if(d.enabled&&program==="CONTROLLED"&&(!medication.controlledCategory||!d.authorizationReference||!d.authorizationAuthority||!d.validFrom))return res.status(400).json({error:"Medicamento controlado exige categoria, referência de autorização, autoridade e início de vigência."});
  if(d.enabled&&d.requiresColdChain&&!d.storageConfirmed)return res.status(409).json({error:"Confirme formalmente que o local possui estrutura e monitoramento adequados para a condição de armazenamento."});
  if(d.validUntil&&d.validFrom&&d.validUntil<=d.validFrom)return res.status(400).json({error:"A data final da regra deve ser posterior à inicial."});
  if(d.enabled&&d.validFrom&&d.validFrom>new Date())return res.status(400).json({error:"A regra ainda não entrou em vigor."});
  if(d.enabled&&d.validUntil&&d.validUntil<=new Date())return res.status(400).json({error:"A validade da regra já terminou."});
  const rule=await prisma.pharmacyMedicationRule.upsert({
   where:{medicationId_pharmacyLocationId_program:{medicationId:medication.id,pharmacyLocationId:location.id,program}},
   create:{...d,program,medicationId:medication.id,pharmacyLocationId:location.id,configuredById:req.user.id},
   update:{...d,configuredById:req.user.id}
  });
  await log(req.user.id,d.enabled?"PHARMACY_MEDICATION_RULE_ENABLED":"PHARMACY_MEDICATION_RULE_UPDATED","PharmacyMedicationRule",rule.id);
  res.json({rule,message:d.enabled?"Regra de atendimento habilitada. Isso não confirma estoque nem disponibilidade para retirada.":"Regra salva desabilitada; o medicamento não será elegível neste local."});
 }catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível salvar a regra do medicamento."})}
});

app.get("/api/admin/pharmacy/locations/:locationId/permissions",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const location=await prisma.pharmacyLocation.findUnique({where:{id:req.params.locationId},select:{id:true,name:true}});
  if(!location)return res.status(404).json({error:"Farmácia não encontrada."});
  const permissions=await prisma.pharmacyStaffPermission.findMany({where:{pharmacyLocationId:location.id},include:{user:{select:{id:true,name:true,role:true,active:true,twoFactorOn:true}}},orderBy:[{createdAt:"desc"}],take:300});
  res.json({location,permissions});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível consultar as permissões desta farmácia."})}
});
app.post("/api/admin/pharmacy/locations/:locationId/permissions",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({userId:z.string().uuid(),permission:z.enum(["COUNTER_INTAKE","DOCUMENT_VIEW","TECHNICAL_REVIEW","DISPENSE","STOCK_RECEIVE","STOCK_TRANSFER_REQUEST","STOCK_TRANSFER_APPROVE","STOCK_ADJUST_REQUEST","STOCK_ADJUST_APPROVE","INVENTORY_COUNT","REPORT_VIEW","MANAGE_CATALOG","MANAGE_LOCAL_RULES"]),validUntil:z.string().datetime().optional(),reason:z.string().trim().min(5).max(500)}).parse(req.body);
  const [location,staff]=await Promise.all([
   prisma.pharmacyLocation.findUnique({where:{id:req.params.locationId},select:{id:true,healthUnitId:true,active:true,habilitationStatus:true,healthUnit:{select:{active:true}}}}),
   prisma.user.findUnique({where:{id:d.userId},select:{id:true,role:true,active:true,twoFactorOn:true,twoFactorSecret:true}})
  ]);
  if(!location||!location.active||location.habilitationStatus!=="ACTIVE"||(location.healthUnitId&&!location.healthUnit?.active))return res.status(404).json({error:"Farmácia não encontrada, unidade inativa ou estabelecimento ainda não habilitado."});
  if(!staff||!staff.active||!["PHARMACIST","RECEPTIONIST"].includes(staff.role))return res.status(400).json({error:"Selecione um farmacêutico ou recepcionista ativo."});
  const technicalPermissions=["TECHNICAL_REVIEW","DISPENSE","STOCK_RECEIVE","STOCK_TRANSFER_REQUEST","STOCK_TRANSFER_APPROVE","STOCK_TRANSFER_RECEIVE","STOCK_ADJUST_REQUEST","STOCK_ADJUST_APPROVE","INVENTORY_COUNT","MANAGE_CATALOG","MANAGE_LOCAL_RULES"];
  if(technicalPermissions.includes(d.permission)&&staff.role!=="PHARMACIST")return res.status(403).json({error:"Esta permissão exige perfil de farmacêutico."});
  if(technicalPermissions.includes(d.permission)&&(!staff.twoFactorOn||!staff.twoFactorSecret))return res.status(409).json({error:"Ative a autenticação em duas etapas do farmacêutico antes de conceder esta permissão."});
  if(location.healthUnitId){
   const linked=await prisma.healthUnitStaff.findUnique({where:{healthUnitId_userId:{healthUnitId:location.healthUnitId,userId:staff.id}},select:{id:true}});
   if(!linked)return res.status(409).json({error:"O profissional precisa estar vinculado à unidade da farmácia antes de receber permissões."});
  }
  const now=new Date(),validUntil=d.validUntil?new Date(d.validUntil):null;
  if(validUntil&&validUntil<=now)return res.status(400).json({error:"A validade da permissão deve ser futura."});
  const existing=await prisma.pharmacyStaffPermission.findFirst({where:{userId:staff.id,pharmacyLocationId:location.id,permission:d.permission,revokedAt:null},select:{id:true,validUntil:true}});
  if(existing&&(!existing.validUntil||existing.validUntil>now))return res.status(409).json({error:"Esta permissão já está ativa para o profissional nesta farmácia."});
  const permission=await prisma.$transaction(async tx=>{
   if(existing)await tx.pharmacyStaffPermission.update({where:{id:existing.id},data:{revokedAt:now}});
   return tx.pharmacyStaffPermission.create({data:{userId:staff.id,pharmacyLocationId:location.id,permission:d.permission,grantedById:req.user.id,validUntil,reason:d.reason}});
  });
  await log(req.user.id,"PHARMACY_PERMISSION_GRANTED","PharmacyStaffPermission",permission.id);
  res.status(201).json({permission,message:"Permissão concedida somente para esta farmácia."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível conceder a permissão."})}
});
app.delete("/api/admin/pharmacy/permissions/:permissionId",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const result=await prisma.pharmacyStaffPermission.updateMany({where:{id:req.params.permissionId,revokedAt:null},data:{revokedAt:new Date()}});
  if(!result.count)return res.status(404).json({error:"Permissão ativa não encontrada."});
  await log(req.user.id,"PHARMACY_PERMISSION_REVOKED","PharmacyStaffPermission",req.params.permissionId);
  res.json({message:"Permissão revogada. O histórico operacional foi preservado."});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível revogar a permissão."})}
});
app.get("/api/pharmacy/locations",auth(),roles("PHARMACIST","RECEPTIONIST"),async(req,res)=>{
 try{
  if(!req.user.twoFactorOn||!req.user.twoFactorSecret)return res.status(403).json({error:"Ative a autenticação em duas etapas para acessar a farmácia."});
  const now=new Date();
  if(req.user.role==="PHARMACIST"&&(!req.user.twoFactorOn||!req.user.twoFactorSecret))return res.status(403).json({error:"Ative a autenticação em duas etapas para acessar a farmácia."});
  const locations=await prisma.pharmacyLocation.findMany({
   where:{active:true,habilitationStatus:"ACTIVE",AND:[{OR:[{habilitatedFrom:null},{habilitatedFrom:{lte:now}}]},{OR:[{habilitatedUntil:null},{habilitatedUntil:{gt:now}}]},{OR:[{healthUnitId:null},{healthUnit:{is:{active:true}}}]}],staffPermissions:{some:{userId:req.user.id,revokedAt:null,validFrom:{lte:now},...(req.user.role==="RECEPTIONIST"?{permission:{in:["COUNTER_INTAKE","DOCUMENT_VIEW"]}}:{}),OR:[{validUntil:null},{validUntil:{gt:now}}]}}},
   select:{id:true,code:true,name:true,type:true,municipality:true,healthUnitId:true,active:true,habilitationStatus:true,habilitatedFrom:true,habilitatedUntil:true,staffPermissions:{where:{userId:req.user.id,revokedAt:null,validFrom:{lte:now},OR:[{validUntil:null},{validUntil:{gt:now}}]},select:{permission:true,validUntil:true}}},orderBy:[{municipality:"asc"},{name:"asc"}]
  });
  res.json({locations});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar as farmácias autorizadas."})}
});
app.get("/api/admin/pharmacy/locations",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const locations=await prisma.pharmacyLocation.findMany({
   include:{healthUnit:{select:{id:true,name:true,municipality:true,active:true}},_count:{select:{staffPermissions:true,technicalResponsibilities:true}}},
   orderBy:[{municipality:"asc"},{name:"asc"}]
  });
  res.json({locations});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar os estabelecimentos farmacêuticos."})}
});
app.post("/api/admin/pharmacy/locations",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({
   code:z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9._-]+$/),
   name:z.string().trim().min(3).max(160),
   type:z.enum(["CENTRAL","UNIT","SPECIALIZED"]),
   municipality:z.string().trim().min(2).max(120),
   address:z.string().trim().max(240).optional().default(""),
   healthUnitId:z.string().uuid().nullable().optional()
  }).parse(req.body);
  if(d.type==="UNIT"&&!d.healthUnitId)return res.status(400).json({error:"Uma farmácia do tipo Unidade precisa estar vinculada a uma unidade de saúde."});
  if(d.healthUnitId){
   const unit=await prisma.healthUnit.findUnique({where:{id:d.healthUnitId},select:{id:true}});
   if(!unit)return res.status(404).json({error:"Unidade de saúde vinculada não encontrada."});
  }
  const location=await prisma.pharmacyLocation.create({data:{
   code:d.code.toUpperCase(),name:d.name,type:d.type,municipality:d.municipality,address:d.address||null,
   healthUnitId:d.healthUnitId||null,active:false,habilitationStatus:"PENDING",createdById:req.user.id
  }});
  await log(req.user.id,"PHARMACY_LOCATION_CREATED","PharmacyLocation",location.id);
  res.status(201).json({location,message:"Farmácia cadastrada como pendente. Ela não poderá atender nem movimentar estoque antes da habilitação."});
 }catch(e){logError(e,req);const status=e.code==="P2002"?409:e.name==="ZodError"?400:e.status>=400&&e.status<500?e.status:500;const error=e.code==="P2002"?"Já existe um estabelecimento com esse código.":status===400?validationMessage(e)||"Confira os dados informados para cadastrar a farmácia.":status===404?e.message:"Não foi possível cadastrar a farmácia neste momento.";res.status(status).json({error,requestId:requestId(req)})}
});
app.patch("/api/admin/pharmacy/locations/:locationId",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({
   code:z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9._-]+$/).optional(),
   name:z.string().trim().min(3).max(160).optional(),
   type:z.enum(["CENTRAL","UNIT","SPECIALIZED"]).optional(),
   municipality:z.string().trim().min(2).max(120).optional(),
   address:z.string().trim().max(240).nullable().optional(),
   healthUnitId:z.string().uuid().nullable().optional()
  }).refine(v=>Object.keys(v).length>0).parse(req.body);
  if(d.healthUnitId){
   const unit=await prisma.healthUnit.findUnique({where:{id:d.healthUnitId},select:{id:true}});
   if(!unit)return res.status(404).json({error:"Unidade de saúde vinculada não encontrada."});
  }
  const current=await prisma.pharmacyLocation.findUnique({where:{id:req.params.locationId},select:{id:true,active:true,healthUnitId:true,type:true}});
  if(!current)return res.status(404).json({error:"Farmácia não encontrada."});
  const resultingType=d.type??current.type,resultingUnitId=d.healthUnitId!==undefined?d.healthUnitId:current.healthUnitId;
  if(resultingType==="UNIT"&&!resultingUnitId)return res.status(400).json({error:"Uma farmácia do tipo Unidade precisa estar vinculada a uma unidade de saúde."});
  if(current.active&&((d.healthUnitId!==undefined&&d.healthUnitId!==current.healthUnitId)||(d.type!==undefined&&d.type!==current.type)))return res.status(409).json({error:"Suspenda a habilitação antes de alterar o vínculo ou o tipo do estabelecimento."});
  const data={...d};if(data.code)data.code=data.code.toUpperCase();
  const location=await prisma.pharmacyLocation.update({where:{id:req.params.locationId},data});
  await log(req.user.id,"PHARMACY_LOCATION_UPDATED","PharmacyLocation",location.id);
  res.json({location,message:"Dados da farmácia atualizados. A situação de habilitação foi preservada."});
 }catch(e){logError(e,req);res.status(e.code==="P2025"?404:e.code==="P2002"?409:400).json({error:e.code==="P2025"?"Farmácia não encontrada.":e.code==="P2002"?"Já existe um estabelecimento com esse código.":validationMessage(e)||"Não foi possível atualizar a farmácia."})}
});
app.patch("/api/admin/pharmacy/locations/:locationId/habilitation",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({
   status:z.enum(["PENDING","ACTIVE","SUSPENDED","EXPIRED"]),
   protocol:z.string().trim().max(100).optional().default(""),
   authority:z.string().trim().max(160).optional().default(""),
   validFrom:z.coerce.date().nullable().optional(),
   validUntil:z.coerce.date().nullable().optional(),
   notes:z.string().trim().max(500).optional().default("")
  }).parse(req.body);
  const location=await prisma.pharmacyLocation.findUnique({where:{id:req.params.locationId},select:{id:true,healthUnitId:true}});
  if(!location)return res.status(404).json({error:"Farmácia não encontrada."});
  const now=new Date(),from=d.validFrom||null,until=d.validUntil||null;
  if(d.status==="ACTIVE"){
   if(!d.protocol||!d.authority||!from)return res.status(400).json({error:"Para habilitar, informe o protocolo/ato, a autoridade emissora e o início da vigência."});
   if(from>now)return res.status(400).json({error:"A habilitação ainda não entrou em vigor. Mantenha o estabelecimento pendente até a data inicial."});
   if(until&&until<=now)return res.status(400).json({error:"A habilitação informada já venceu. Atualize a vigência antes de ativar."});
   if(until&&until<=from)return res.status(400).json({error:"A data final deve ser posterior à data inicial."});
   if(location.healthUnitId){
    const unit=await prisma.healthUnit.findUnique({where:{id:location.healthUnitId},select:{active:true}});
    if(!unit?.active)return res.status(409).json({error:"Ative primeiro a unidade de saúde vinculada antes de habilitar a farmácia."});
   }
  }
  if(d.status==="SUSPENDED"&&!d.notes)return res.status(400).json({error:"Informe o motivo da suspensão para manter a trilha administrativa."});
  if(d.status==="EXPIRED"&&(!until||until>now))return res.status(400).json({error:"Para marcar como vencida, informe uma data final de vigência já encerrada."});
  const updated=await prisma.pharmacyLocation.update({where:{id:location.id},data:{
   habilitationStatus:d.status,active:d.status==="ACTIVE",habilitationProtocol:d.protocol||null,
   habilitationAuthority:d.authority||null,habilitationNotes:d.notes||null,
   habilitatedFrom:from,habilitatedUntil:until
  }});
  await log(req.user.id,"PHARMACY_HABILITATION_"+d.status,"PharmacyLocation",updated.id);
  res.json({location:updated,message:d.status==="ACTIVE"?"Habilitação registrada. A farmácia está operacional, sujeita às permissões e regras específicas.":d.status==="SUSPENDED"?"Habilitação suspensa. O acesso operacional ao estabelecimento foi bloqueado.":"Situação de habilitação atualizada; o estabelecimento permanece indisponível para operação."});
 }catch(e){logError(e,req);res.status(e.code==="P2025"?404:400).json({error:e.code==="P2025"?"Farmácia não encontrada.":validationMessage(e)||"Não foi possível atualizar a habilitação."})}
});
// Estoque por lote, inventário e transferências: cada operação valida permissão vigente no estabelecimento.
// A origem só baixa no despacho; o destino só recebe saldo após conferência física.

// Fila de alterações do local de retirada solicitadas pelos cidadãos.
app.get("/api/admin/pharmacy/pickup-changes",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const locationId=String(req.query.locationId||"");
  if(!locationId)return res.status(400).json({error:"Selecione a farmácia para consultar as solicitações."});
  if(!await requirePharmacyPermission(req,res,locationId,["TECHNICAL_REVIEW","STOCK_TRANSFER_APPROVE","STOCK_TRANSFER_RECEIVE"]))return;
  const changes=await prisma.pharmacyPickupChange.findMany({where:{OR:[{sourceLocationId:locationId},{destinationLocationId:locationId}]},include:{reservation:{include:{batch:{include:{medication:{select:{name:true,concentration:true,unitOfMeasure:true}}}}}},patientRecord:{select:{id:true,name:true,birthDate:true,cpfLast4:true,susLast4:true}},sourceLocation:{select:{id:true,name:true}},destinationLocation:{select:{id:true,name:true}},transfer:{select:{id:true,status:true,incident:{select:{status:true,details:true}}}}},orderBy:{requestedAt:"desc"},take:100});
  res.json({changes});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível consultar as solicitações de mudança de retirada."})}
});
app.post("/api/admin/pharmacy/pickup-changes/:changeId/approve",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const d=z.object({note:z.string().trim().max(500).optional().nullable()}).parse(req.body);
  const pre=await prisma.pharmacyPickupChange.findUnique({where:{id:req.params.changeId},select:{sourceLocationId:true}});
  if(!pre)return res.status(404).json({error:"Solicitação de mudança não encontrada."});
  if(!await requirePharmacyPermission(req,res,pre.sourceLocationId,["STOCK_TRANSFER_APPROVE"]))return;
  const result=await prisma.$transaction(async tx=>{
   const change=await tx.pharmacyPickupChange.findUnique({where:{id:req.params.changeId},include:{reservation:{include:{batch:{include:{medication:{select:{id:true,active:true}}}}}},sourceLocation:true,destinationLocation:true}});
   if(!change||change.status!=="REQUESTED")throw Object.assign(new Error("A solicitação não está aguardando aprovação."),{status:409});
   const now=new Date(),patient=await tx.patientRecord.findUnique({where:{id:change.patientRecordId},select:{municipality:true,referenceHealthUnit:{select:{municipality:true}}}});
   if(!change.reservation||change.reservation.status!=="ACTIVE"||change.reservation.expiresAt<=now)throw Object.assign(new Error("A reserva original não está mais ativa. A mudança não pode prosseguir."),{status:409});
   const municipality=patient?.municipality||patient?.referenceHealthUnit?.municipality;
   if(!isPharmacyLocationEligible(change.destinationLocation,municipality,now))throw Object.assign(new Error("A farmácia de destino deixou de estar habilitada. A reserva original foi preservada."),{status:409});
   const rule=await tx.pharmacyMedicationRule.findFirst({where:{medicationId:change.reservation.batch.medicationId,pharmacyLocationId:change.destinationLocationId,program:change.reservation.program,enabled:true,AND:[{OR:[{validFrom:null},{validFrom:{lte:now}}]},{OR:[{validUntil:null},{validUntil:{gt:now}}]}]},select:{id:true}});
   if(!rule)throw Object.assign(new Error("A regra do medicamento não está mais vigente no destino. A reserva original foi preservada."),{status:409});
   const transfer=await tx.stockTransfer.create({data:{sourceLocationId:change.sourceLocationId,destinationLocationId:change.destinationLocationId,requestNote:"Mudança de local de retirada solicitada pelo cidadão. "+(d.note||""),requestedById:req.user.id,items:{create:[{sourceBatchId:change.reservation.batchId,quantity:change.reservation.quantity}]}}});
   const updated=await tx.pharmacyPickupChange.update({where:{id:change.id},data:{status:"APPROVED",transferId:transfer.id,reviewedById:req.user.id,reviewedAt:now,pendingReason:null}});
   return {change:updated,transfer};
  },{isolationLevel:"Serializable",maxWait:10000,timeout:20000});
  await log(req.user.id,"PHARMACY_PICKUP_CHANGE_APPROVED","PharmacyPickupChange",result.change.id);
  res.status(201).json({...result,message:"Mudança aprovada e encaminhada ao fluxo formal de transferência. A reserva permanece vinculada ao local atual até a conferência no destino."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível aprovar a mudança do local de retirada."})}
});

app.post("/api/admin/pharmacy/pickup-changes/:changeId/complete",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const d=z.object({note:z.string().trim().min(10).max(500)}).parse(req.body);
  const pre=await prisma.pharmacyPickupChange.findUnique({where:{id:req.params.changeId},select:{destinationLocationId:true}});
  if(!pre)return res.status(404).json({error:"Solicitação de mudança não encontrada."});
  if(!await requirePharmacyPermission(req,res,pre.destinationLocationId,["STOCK_TRANSFER_RECEIVE"]))return;
  const result=await prisma.$transaction(async tx=>{
   const change=await tx.pharmacyPickupChange.findUnique({where:{id:req.params.changeId},include:{reservation:true,transfer:{include:{items:{include:{sourceBatch:true,receivedBatch:true}},incident:{include:{physicalReceipt:true}}}},destinationLocation:true}});
   if(!change||change.status!=="PENDING"||!change.transfer||change.transfer.status!=="RECEIVED"||change.reservation.status!=="TRANSFERRING")throw Object.assign(new Error("A mudança ainda não está pronta para conclusão. A transferência precisa estar recebida e a reserva em trânsito."),{status:409});
   const transfer=change.transfer;
   if(transfer.items.length!==1||!transfer.items[0].receivedBatch)throw Object.assign(new Error("O lote recebido não foi identificado. A mudança permanece pendente."),{status:409});
   const batch=transfer.items[0].receivedBatch,now=new Date(),today=new Date(now);today.setUTCHours(0,0,0,0);
   const patient=await tx.patientRecord.findUnique({where:{id:change.patientRecordId},select:{municipality:true,referenceHealthUnit:{select:{municipality:true}}}});
   const municipality=patient?.municipality||patient?.referenceHealthUnit?.municipality;
   if(!isPharmacyLocationEligible(change.destinationLocation,municipality,now))throw Object.assign(new Error("A farmácia de destino ainda não está habilitada. A solicitação continua pendente."),{status:409});
   const reserved=await tx.medicationReservation.aggregate({where:{batchId:batch.id,status:"ACTIVE",expiresAt:{gt:now}},_sum:{quantity:true}});const available=batch.quantityOnHand-(batch.quantityQuarantined||0)-(reserved._sum.quantity||0);
   if(batch.status!=="AVAILABLE"||batch.expiresAt<=today||available<change.reservation.quantity)throw Object.assign(new Error("O lote ainda não possui a quantidade integral e disponível para proteger a reserva. A solicitação continua pendente."),{status:409});
   const rule=await tx.pharmacyMedicationRule.findFirst({where:{medicationId:batch.medicationId,pharmacyLocationId:change.destinationLocationId,program:change.reservation.program,enabled:true,AND:[{OR:[{validFrom:null},{validFrom:{lte:now}}]},{OR:[{validUntil:null},{validUntil:{gt:now}}]}]},select:{reservationHours:true,requiredDocuments:true}});
   if(!rule||missingRequiredDocuments(rule.requiredDocuments,change.reservation.confirmedDocuments).length)throw Object.assign(new Error("A regra ou os documentos obrigatórios do destino ainda não permitem concluir a mudança. A solicitação continua pendente."),{status:409});
   const expiresAt=reservationExpiresAtForBatch(now,rule.reservationHours,batch.expiresAt);
   const reservation=await tx.medicationReservation.update({where:{id:change.reservationId},data:{pharmacyLocationId:change.destinationLocationId,batchId:batch.id,status:"ACTIVE",expiresAt,releasedAt:null,releasedById:null,releaseReason:null}});
   await tx.stockMovement.create({data:{batchId:batch.id,pharmacyLocationId:change.destinationLocationId,movementType:"RESERVATION_HOLD",quantity:reservation.quantity,referenceType:"RESERVATION",referenceId:reservation.id,reason:"Reserva reativada no destino após resolução documentada da pendência: "+d.note,actorId:req.user.id}});
   const updated=await tx.pharmacyPickupChange.update({where:{id:change.id},data:{status:"COMPLETED",completedAt:now,pendingReason:null}});
   return {change:updated,reservation};
  },{isolationLevel:"Serializable",maxWait:10000,timeout:20000});
  await log(req.user.id,"PHARMACY_PICKUP_CHANGE_COMPLETED","PharmacyPickupChange",result.change.id);
  res.json({...result,message:"Pendência resolvida. A reserva foi vinculada à farmácia de destino após nova validação do estoque, da habilitação e dos documentos."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível concluir a mudança de retirada."})}
});
app.get("/api/admin/pharmacy/transfers",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  if(req.user.role==="PHARMACIST"&&(!req.user.twoFactorOn||!req.user.twoFactorSecret||req.authClaims?.mfa!==true))return res.status(403).json({error:"Entre novamente com o código de autenticação em duas etapas para consultar transferências."});
  const where={};
  if(req.user.role==="PHARMACIST")where.OR=[{sourceLocation:{staffPermissions:{some:{userId:req.user.id,permission:{in:["STOCK_TRANSFER_REQUEST","STOCK_TRANSFER_APPROVE","STOCK_TRANSFER_RECEIVE"]},revokedAt:null,validFrom:{lte:new Date()},OR:[{validUntil:null},{validUntil:{gt:new Date()}}]}}}},{destinationLocation:{staffPermissions:{some:{userId:req.user.id,permission:{in:["STOCK_TRANSFER_RECEIVE","STOCK_TRANSFER_APPROVE","STOCK_ADJUST_APPROVE"]},revokedAt:null,validFrom:{lte:new Date()},OR:[{validUntil:null},{validUntil:{gt:new Date()}}]}}}}];
  if(req.query.locationId)where.AND=[{OR:[{sourceLocationId:req.query.locationId},{destinationLocationId:req.query.locationId}]}];
  if(req.query.status)where.status=req.query.status;
  const found=await prisma.stockTransfer.findMany({where,include:{sourceLocation:{select:{id:true,code:true,name:true}},destinationLocation:{select:{id:true,code:true,name:true}},items:{include:{sourceBatch:{include:{medication:{select:{name:true,activeIngredient:true,concentration:true,unitOfMeasure:true}}}},receivedBatch:true}},incident:{include:{reportedBy:{select:{id:true,name:true}},reviewedBy:{select:{id:true,name:true}},resolvedBy:{select:{id:true,name:true}},physicalReceipt:{include:{confirmedBy:{select:{id:true,name:true}}}}}},returnProcess:{include:{createdBy:{select:{id:true,name:true}},dispatchedBy:{select:{id:true,name:true}},receivedBy:{select:{id:true,name:true}}}},pickupChange:{include:{reservation:{include:{batch:{include:{medication:{select:{name:true,concentration:true}}}}}},patientRecord:{select:{name:true,cpfLast4:true,susLast4:true}}}}},orderBy:{requestedAt:"desc"},take:100});
  const transfers=req.user.role==="ADMIN"?found:(await Promise.all(found.map(async t=>({transfer:t,source:await hasPharmacyPermission(req.user,t.sourceLocationId,["STOCK_TRANSFER_REQUEST","STOCK_TRANSFER_APPROVE","STOCK_TRANSFER_RECEIVE"],req.authClaims?.mfa===true),destination:await hasPharmacyPermission(req.user,t.destinationLocationId,["STOCK_TRANSFER_RECEIVE","STOCK_TRANSFER_APPROVE","STOCK_ADJUST_APPROVE"],req.authClaims?.mfa===true)})))).filter(x=>x.source||x.destination).map(x=>x.transfer);
  res.json({transfers});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível consultar as transferências."})}
});
app.post("/api/admin/pharmacy/transfers",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const d=z.object({sourceLocationId:z.string().uuid(),destinationLocationId:z.string().uuid(),requestNote:z.string().trim().max(500).optional(),items:z.array(z.object({sourceBatchId:z.string().uuid(),quantity:z.number().int().positive().max(1000000)})).min(1).max(100)}).refine(x=>x.sourceLocationId!==x.destinationLocationId,{message:"Origem e destino devem ser diferentes."}).parse(req.body);
  if(!await requirePharmacyPermission(req,res,d.sourceLocationId,["STOCK_TRANSFER_REQUEST"]))return;
  const ids=d.items.map(x=>x.sourceBatchId);
  if(new Set(ids).size!==ids.length)return res.status(400).json({error:"Não repita o mesmo lote na transferência."});
  const transfer=await prisma.$transaction(async tx=>{
   const locations=await tx.pharmacyLocation.findMany({where:{id:{in:[d.sourceLocationId,d.destinationLocationId]}},select:{id:true,active:true,habilitationStatus:true,habilitatedFrom:true,habilitatedUntil:true,healthUnitId:true,healthUnit:{select:{active:true}}}});
   if(locations.length!==2)throw Object.assign(new Error("Farmácia de origem ou destino não encontrada."),{status:404});
   const now=new Date();
   for(const l of locations)if(!l.active||l.habilitationStatus!=="ACTIVE"||(l.habilitatedFrom&&l.habilitatedFrom>now)||(l.habilitatedUntil&&l.habilitatedUntil<=now)||(l.healthUnitId&&!l.healthUnit?.active))throw Object.assign(new Error("Origem e destino precisam estar habilitados e vigentes."),{status:409});
   const batches=await tx.medicationBatch.findMany({where:{id:{in:ids},pharmacyLocationId:d.sourceLocationId},include:{medication:{select:{id:true,active:true}}}});
   if(batches.length!==ids.length)throw Object.assign(new Error("Um ou mais lotes não pertencem à farmácia de origem."),{status:400});
   for(const item of d.items){
    const batch=batches.find(x=>x.id===item.sourceBatchId);
    const reserved=await tx.medicationReservation.aggregate({where:{batchId:batch.id,status:"ACTIVE",expiresAt:{gt:now}},_sum:{quantity:true}});const available=batch.quantityOnHand-(batch.quantityQuarantined||0)-(reserved._sum.quantity||0);
    if(batch.status!=="AVAILABLE"||batch.expiresAt<=now||!batch.medication.active||available<item.quantity)throw Object.assign(new Error("Há lote indisponível, vencido, inativo ou com saldo disponível insuficiente após as reservas."),{status:409});
    const rule=await tx.pharmacyMedicationRule.findFirst({where:{medicationId:batch.medicationId,pharmacyLocationId:d.destinationLocationId,enabled:true},select:{id:true,enabled:true,validFrom:true,validUntil:true}});
    if(!isPharmacyRuleValid(rule,now))throw Object.assign(new Error("O destino não possui regra vigente para um dos medicamentos."),{status:409});
   }
   return tx.stockTransfer.create({data:{sourceLocationId:d.sourceLocationId,destinationLocationId:d.destinationLocationId,requestNote:d.requestNote,requestedById:req.user.id,items:{create:d.items.map(x=>({sourceBatchId:x.sourceBatchId,quantity:x.quantity}))}},include:{items:true}});
  },{isolationLevel:"Serializable",maxWait:10000,timeout:20000});
  await log(req.user.id,"PHARMACY_TRANSFER_REQUESTED","StockTransfer",transfer.id);
  res.status(201).json({transfer,message:"Solicitação registrada. Nenhum saldo foi baixado ou reservado nesta fase."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível solicitar a transferência."})}
});
app.post("/api/admin/pharmacy/transfers/:transferId/approve",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const d=z.object({decision:z.enum(["APPROVE","REJECT"]),note:z.string().trim().min(5).max(500)}).parse(req.body);
  const pre=await prisma.stockTransfer.findUnique({where:{id:req.params.transferId},select:{sourceLocationId:true}});
  if(!pre)return res.status(404).json({error:"Transferência não encontrada."});
  if(!await requirePharmacyPermission(req,res,pre.sourceLocationId,["STOCK_TRANSFER_APPROVE"]))return;
  const transfer=await prisma.$transaction(async tx=>{
   const t=await tx.stockTransfer.findUnique({where:{id:req.params.transferId},include:{items:true}});
   if(!t)throw Object.assign(new Error("Transferência não encontrada."),{status:404});
   if(t.status!=="REQUESTED")throw Object.assign(new Error("A transferência não está aguardando aprovação."),{status:409});
   if(t.requestedById===req.user.id)throw Object.assign(new Error("Quem solicitou não pode aprovar a própria transferência."),{status:403});
   return tx.stockTransfer.update({where:{id:t.id},data:d.decision==="APPROVE"?{status:"APPROVED",approvedById:req.user.id,approvedAt:new Date(),decisionNote:d.note}:{status:"REJECTED",approvedById:req.user.id,approvedAt:new Date(),decisionNote:d.note},include:{items:true}});
  });
  await log(req.user.id,"PHARMACY_TRANSFER_"+d.decision,"StockTransfer",transfer.id);
  res.json({transfer,message:d.decision==="APPROVE"?"Transferência aprovada. O saldo será baixado somente no despacho.":"Transferência rejeitada; nenhum saldo foi alterado."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível revisar a transferência."})}
});
app.post("/api/admin/pharmacy/transfers/:transferId/cancel",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const d=z.object({reason:z.string().trim().min(5).max(500)}).parse(req.body);
  const current=await prisma.stockTransfer.findUnique({where:{id:req.params.transferId},select:{id:true,sourceLocationId:true,requestedById:true,status:true}});
  if(!current)return res.status(404).json({error:"Transferência não encontrada."});
  if(!await requirePharmacyPermission(req,res,current.sourceLocationId,["STOCK_TRANSFER_REQUEST"]))return;
  if(current.requestedById!==req.user.id)return res.status(403).json({error:"Somente o profissional que solicitou pode cancelar esta solicitação."});
  if(current.status!=="REQUESTED")return res.status(409).json({error:"Somente transferências ainda não aprovadas podem ser canceladas por quem solicitou."});
  const changed=await prisma.stockTransfer.updateMany({where:{id:current.id,requestedById:req.user.id,status:"REQUESTED"},data:{status:"CANCELLED",decisionNote:d.reason}});
  if(changed.count!==1)return res.status(409).json({error:"A transferência foi atualizada por outro profissional. Atualize a fila."});
  await log(req.user.id,"PHARMACY_TRANSFER_CANCELLED","StockTransfer",current.id);
  res.json({message:"Solicitação cancelada. Nenhum saldo de estoque foi alterado."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível cancelar a transferência."})}
});
app.post("/api/admin/pharmacy/transfers/:transferId/dispatch",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const d=z.object({documentReference:z.string().trim().min(2).max(160)}).parse(req.body);
  const pre=await prisma.stockTransfer.findUnique({where:{id:req.params.transferId},select:{sourceLocationId:true}});
  if(!pre)return res.status(404).json({error:"Transferência não encontrada."});
  if(!await requirePharmacyPermission(req,res,pre.sourceLocationId,["STOCK_TRANSFER_APPROVE"]))return;
  const result=await prisma.$transaction(async tx=>{
   const t=await tx.stockTransfer.findUnique({where:{id:req.params.transferId},include:{items:true,pickupChange:{include:{reservation:true}}}});
   if(!t)throw Object.assign(new Error("Transferência não encontrada."),{status:404});
   if(t.status!=="APPROVED")throw Object.assign(new Error("Somente transferência aprovada pode ser despachada."),{status:409});
   if(t.approvedById===req.user.id)throw Object.assign(new Error("O aprovador não pode executar o despacho desta transferência."),{status:403});
   for(const item of t.items){
    const batch=await tx.medicationBatch.findUnique({where:{id:item.sourceBatchId}});
    const now=new Date();
    if(!batch||batch.pharmacyLocationId!==t.sourceLocationId||batch.status!=="AVAILABLE"||batch.expiresAt<=now)throw Object.assign(new Error("Um lote não está mais apto para despacho."),{status:409});
    const reserved=await tx.medicationReservation.aggregate({where:{batchId:batch.id,status:"ACTIVE",expiresAt:{gt:now}},_sum:{quantity:true}});let reservedQuantity=reserved._sum.quantity||0;
    if(t.pickupChange){const r=t.pickupChange.reservation;if(!r||r.status!=="ACTIVE"||r.batchId!==batch.id||r.quantity!==item.quantity)throw Object.assign(new Error("A reserva vinculada à mudança não corresponde ao lote e à quantidade despachados."),{status:409});reservedQuantity=Math.max(0,reservedQuantity-r.quantity);}
    const available=batch.quantityOnHand-(batch.quantityQuarantined||0)-reservedQuantity;
    if(available<item.quantity)throw Object.assign(new Error("O lote possui reservas ativas e não há saldo livre suficiente para o despacho."),{status:409});
    const changed=await tx.medicationBatch.updateMany({where:{id:batch.id,quantityOnHand:{gte:item.quantity},status:"AVAILABLE",expiresAt:{gt:now}},data:{quantityOnHand:{decrement:item.quantity}}});
    if(changed.count!==1)throw Object.assign(new Error("Saldo insuficiente ou alterado durante o despacho. Atualize e tente novamente."),{status:409});
    await tx.stockMovement.create({data:{batchId:batch.id,pharmacyLocationId:t.sourceLocationId,movementType:"TRANSFER_OUT",quantity:item.quantity,sourceLocationId:t.sourceLocationId,destinationLocationId:t.destinationLocationId,referenceType:"TRANSFER",referenceId:t.id,documentReference:d.documentReference,reason:"Despacho de transferência",actorId:req.user.id}});
    const after=await tx.medicationBatch.findUnique({where:{id:batch.id}});
    if(after.quantityOnHand===0)await tx.medicationBatch.update({where:{id:batch.id},data:{status:"DEPLETED"}});
   }
   if(t.pickupChange){await tx.medicationReservation.update({where:{id:t.pickupChange.reservationId},data:{status:"TRANSFERRING"}});await tx.pharmacyPickupChange.update({where:{id:t.pickupChange.id},data:{status:"IN_TRANSIT",pendingReason:null}});}
   return tx.stockTransfer.update({where:{id:t.id},data:{status:"DISPATCHED",dispatchedById:req.user.id,dispatchedAt:new Date(),documentReference:d.documentReference},include:{items:true}});
  },{isolationLevel:"Serializable",maxWait:10000,timeout:30000});
  await log(req.user.id,"PHARMACY_TRANSFER_DISPATCHED","StockTransfer",result.id);
  res.json({transfer:result,message:"Despacho registrado. O estoque do destino ainda não foi creditado; aguarda conferência física."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível despachar a transferência."})}
});
app.post("/api/admin/pharmacy/transfers/:transferId/incident",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const d=z.object({
   documentReference:z.string().trim().min(2).max(160),
   incidentType:z.enum(["QUANTITY_SHORTAGE","QUANTITY_EXCESS","DAMAGE","TEMPERATURE","EXPIRED","PACKAGING","OTHER"]),
   details:z.string().trim().min(10).max(1000),
   items:z.array(z.object({itemId:z.string().uuid(),dispatchedQuantity:z.number().int().positive(),receivedQuantity:z.number().int().min(0).max(1000000),condition:z.enum(["INTACT","DAMAGED","EXPIRED","MISSING","OTHER"])})).min(1).max(100)
  }).parse(req.body);
  const pre=await prisma.stockTransfer.findUnique({where:{id:req.params.transferId},select:{destinationLocationId:true}});
  if(!pre)return res.status(404).json({error:"Transferência não encontrada."});
  if(!await requirePharmacyPermission(req,res,pre.destinationLocationId,["STOCK_TRANSFER_RECEIVE"]))return;
  const result=await prisma.$transaction(async tx=>{
   const t=await tx.stockTransfer.findUnique({where:{id:req.params.transferId},include:{items:true,incident:true,pickupChange:true}});
   if(!t)throw Object.assign(new Error("Transferência não encontrada."),{status:404});
   if(t.status!=="DISPATCHED"||t.incident)throw Object.assign(new Error("Somente transferências despachadas e sem ocorrência anterior podem receber um registro de divergência."),{status:409});
   if(t.dispatchedById===req.user.id)throw Object.assign(new Error("Quem despachou não pode registrar a conferência de recebimento da própria transferência."),{status:403});
   if(d.items.length!==t.items.length||new Set(d.items.map(x=>x.itemId)).size!==t.items.length)throw Object.assign(new Error("Informe todos os itens despachados, sem duplicações."),{status:400});
   for(const input of d.items){
    const item=t.items.find(x=>x.id===input.itemId);
    if(!item||input.dispatchedQuantity!==item.quantity)throw Object.assign(new Error("A quantidade despachada informada não corresponde ao registro original."),{status:409});
    if(input.receivedQuantity>item.quantity&&d.incidentType!=="QUANTITY_EXCESS")throw Object.assign(new Error("Quantidade recebida acima do despacho exige ocorrência do tipo excesso."),{status:400});
    if(input.condition==="MISSING"&&input.receivedQuantity!==0)throw Object.assign(new Error("Item marcado como não localizado não pode ter quantidade recebida."),{status:400});
    if(input.receivedQuantity===item.quantity&&input.condition==="INTACT")throw Object.assign(new Error("Este item não apresenta divergência. Registre apenas itens com diferença ou avaria."),{status:400});
   }
   const incident=await tx.stockTransferIncident.create({data:{
    transferId:t.id,reportedById:req.user.id,documentReference:d.documentReference,
    incidentType:d.incidentType,details:d.details,reportedItems:d.items
   }});
   const transfer=await tx.stockTransfer.update({where:{id:t.id},data:{status:"INCIDENT"}});
   if(t.pickupChange)await tx.pharmacyPickupChange.update({where:{id:t.pickupChange.id},data:{status:"PENDING",pendingReason:d.details}});
   return {incident,transfer};
  },{isolationLevel:"Serializable",maxWait:10000,timeout:20000});
  await log(req.user.id,"PHARMACY_TRANSFER_INCIDENT_REPORTED","StockTransferIncident",result.incident.id);
  res.status(201).json({...result,message:"Ocorrência registrada. Nenhuma quantidade foi creditada no estoque de destino; a transferência ficará bloqueada até análise e resolução autorizada."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível registrar a ocorrência."})}
});
app.post("/api/admin/pharmacy/transfers/:transferId/incident/review",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const d=z.object({note:z.string().trim().min(10).max(500)}).parse(req.body);
  const pre=await prisma.stockTransfer.findUnique({where:{id:req.params.transferId},select:{destinationLocationId:true}});
  if(!pre)return res.status(404).json({error:"Transferência não encontrada."});
  if(!await requirePharmacyPermission(req,res,pre.destinationLocationId,["STOCK_TRANSFER_RECEIVE"]))return;
  const result=await prisma.$transaction(async tx=>{
   const t=await tx.stockTransfer.findUnique({where:{id:req.params.transferId},include:{incident:true}});
   if(!t||t.status!=="INCIDENT"||!t.incident)throw Object.assign(new Error("Não há ocorrência aberta para análise nesta transferência."),{status:409});
   if(t.incident.reportedById===req.user.id)throw Object.assign(new Error("Quem registrou a ocorrência não pode realizar a revisão."),{status:403});
   if(t.incident.status!=="OPEN")throw Object.assign(new Error("Esta ocorrência já foi encaminhada para análise ou resolvida."),{status:409});
   const incident=await tx.stockTransferIncident.update({where:{id:t.incident.id},data:{status:"UNDER_REVIEW",reviewedById:req.user.id,reviewedAt:new Date(),reviewNote:d.note}});
   return incident;
  },{isolationLevel:"Serializable",maxWait:10000,timeout:15000});
  await log(req.user.id,"PHARMACY_TRANSFER_INCIDENT_REVIEW_STARTED","StockTransferIncident",result.id);
  res.json({incident:result,message:"Análise iniciada e registrada. O estoque permanece bloqueado e nenhuma quantidade foi creditada."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível iniciar a análise da ocorrência."})}
});
app.post("/api/admin/pharmacy/transfers/:transferId/incident/resolve",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const d=z.object({documentReference:z.string().trim().min(2).max(160),note:z.string().trim().min(20).max(1000),items:z.array(z.object({itemId:z.string().uuid(),acceptedQuantity:z.number().int().min(0).max(1000000),quarantineQuantity:z.number().int().min(0).max(1000000),returnQuantity:z.number().int().min(0).max(1000000),missingQuantity:z.number().int().min(0).max(1000000)})).min(1).max(100)}).parse(req.body);
  const pre=await prisma.stockTransfer.findUnique({where:{id:req.params.transferId},select:{destinationLocationId:true}});
  if(!pre)return res.status(404).json({error:"Transferência não encontrada."});
  if(!await requirePharmacyPermission(req,res,pre.destinationLocationId,["STOCK_TRANSFER_RECEIVE"]))return;
  const result=await prisma.$transaction(async tx=>{
   const t=await tx.stockTransfer.findUnique({where:{id:req.params.transferId},include:{items:{include:{sourceBatch:true}},incident:true}});
   if(!t||t.status!=="INCIDENT"||!t.incident)throw Object.assign(new Error("Não há ocorrência registrada para resolver."),{status:409});
   const incident=t.incident;
   if(incident.status!=="UNDER_REVIEW")throw Object.assign(new Error("A ocorrência precisa estar em análise antes da decisão final."),{status:409});
   if(incident.reportedById===req.user.id||incident.reviewedById===req.user.id)throw Object.assign(new Error("A resolução deve ser feita por um terceiro profissional, diferente de quem registrou e de quem iniciou a revisão."),{status:403});
   const reported=Array.isArray(incident.reportedItems)?incident.reportedItems:[];
   if(d.items.length!==t.items.length||new Set(d.items.map(x=>x.itemId)).size!==t.items.length)throw Object.assign(new Error("Informe a destinação de todos os itens, sem duplicações."),{status:400});
   const resolution=[];
   for(const input of d.items){
    const item=t.items.find(x=>x.id===input.itemId),report=reported.find(x=>x.itemId===input.itemId);
    if(!item||!report||report.dispatchedQuantity!==item.quantity)throw Object.assign(new Error("Os dados da ocorrência não correspondem aos itens despachados."),{status:409});
    const physical=input.acceptedQuantity+input.quarantineQuantity+input.returnQuantity;
    const expectedMissing=Math.max(0,item.quantity-report.receivedQuantity);
    const excess=Math.max(0,report.receivedQuantity-item.quantity);
    if(physical!==report.receivedQuantity||input.missingQuantity!==expectedMissing||input.quarantineQuantity<excess)throw Object.assign(new Error("As destinações devem corresponder ao recebido; faltantes devem refletir a diferença e qualquer excesso precisa ficar em quarentena."),{status:400});
    if(input.acceptedQuantity>0&&report.condition!=="INTACT")throw Object.assign(new Error("Somente itens registrados como íntegros podem ser classificados como aceitos. Itens avariados, vencidos ou com condição incerta devem ficar em quarentena ou devolução."),{status:409});
    resolution.push({itemId:item.id,medicationId:item.sourceBatch.medicationId,batchNumber:item.sourceBatch.batchNumber,dispatchedQuantity:item.quantity,physicallyReceivedQuantity:physical,acceptedQuantity:input.acceptedQuantity,quarantineQuantity:input.quarantineQuantity,returnQuantity:input.returnQuantity,missingQuantity:input.missingQuantity,excessQuantity:excess,reportedCondition:report.condition});
   }
   return tx.stockTransferIncident.update({where:{id:incident.id},data:{status:"RESOLVED",resolvedById:req.user.id,resolvedAt:new Date(),resolutionNote:d.note,resolutionDocumentReference:d.documentReference,resolutionItems:resolution}});
  },{isolationLevel:"Serializable",maxWait:10000,timeout:20000});
  await log(req.user.id,"PHARMACY_TRANSFER_INCIDENT_RESOLVED","StockTransferIncident",result.id);
  res.json({incident:result,message:"Decisão da ocorrência registrada. Nenhuma quantidade foi lançada no estoque; aceite, quarentena e devolução dependem de conferência física e movimentação própria."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível registrar a resolução da ocorrência."})}
});

app.post("/api/admin/pharmacy/transfers/:transferId/incident/physical-receipt",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const d=z.object({documentReference:z.string().trim().min(2).max(160),items:z.array(z.object({itemId:z.string().uuid(),acceptedQuantity:z.number().int().min(0).max(1000000),quarantineQuantity:z.number().int().min(0).max(1000000),returnQuantity:z.number().int().min(0).max(1000000),missingQuantity:z.number().int().min(0).max(1000000)})).min(1).max(100)}).parse(req.body);
  const pre=await prisma.stockTransfer.findUnique({where:{id:req.params.transferId},select:{destinationLocationId:true}});
  if(!pre)return res.status(404).json({error:"Transferência não encontrada."});
  if(!await requirePharmacyPermission(req,res,pre.destinationLocationId,["STOCK_TRANSFER_RECEIVE"]))return;
  const result=await prisma.$transaction(async tx=>{
   const t=await tx.stockTransfer.findUnique({where:{id:req.params.transferId},include:{items:{include:{sourceBatch:true}},incident:{include:{physicalReceipt:true}},pickupChange:{include:{reservation:true}}}});
   if(!t||t.status!=="INCIDENT"||!t.incident)throw Object.assign(new Error("Transferência com ocorrência não encontrada."),{status:404});
   const incident=t.incident;
   if(incident.status!=="RESOLVED"||!incident.resolutionItems)throw Object.assign(new Error("A decisão administrativa precisa estar concluída antes da conferência física."),{status:409});
   if(incident.physicalReceipt)throw Object.assign(new Error("A conferência física desta ocorrência já foi registrada e não pode ser repetida."),{status:409});
   if([incident.reportedById,incident.reviewedById,incident.resolvedById,t.dispatchedById].includes(req.user.id))throw Object.assign(new Error("A conferência física deve ser realizada por profissional diferente de quem despachou, registrou, revisou ou resolveu a ocorrência."),{status:403});
   if(d.items.length!==t.items.length||new Set(d.items.map(x=>x.itemId)).size!==t.items.length)throw Object.assign(new Error("Informe todos os itens da transferência, sem duplicações."),{status:400});
   const reported=Array.isArray(incident.reportedItems)?incident.reportedItems:[];
   const resolved=Array.isArray(incident.resolutionItems)?incident.resolutionItems:[];
   const now=new Date(),today=new Date(now);today.setUTCHours(0,0,0,0);
   const physicalResults=[];
   const returnItems=[];
   let returnPending=false;
   for(const input of d.items){
    const item=t.items.find(x=>x.id===input.itemId);
    const report=reported.find(x=>x.itemId===input.itemId);
    const decision=resolved.find(x=>x.itemId===input.itemId);
    if(!item||!report||!decision)throw Object.assign(new Error("A conferência, a decisão e os itens despachados não correspondem."),{status:409});
    if(input.acceptedQuantity!==decision.acceptedQuantity||input.quarantineQuantity!==decision.quarantineQuantity||input.returnQuantity!==decision.returnQuantity||input.missingQuantity!==decision.missingQuantity)throw Object.assign(new Error("As quantidades físicas devem coincidir exatamente com a decisão aprovada."),{status:409});
    if(input.acceptedQuantity+input.quarantineQuantity+input.returnQuantity!==report.receivedQuantity)throw Object.assign(new Error("As quantidades recebidas devem corresponder à conferência original."),{status:409});
    if(input.missingQuantity!==Math.max(0,item.quantity-report.receivedQuantity))throw Object.assign(new Error("A quantidade faltante não corresponde à diferença registrada no recebimento."),{status:409});
    if(input.acceptedQuantity>0&&(report.condition!=="INTACT"||item.sourceBatch.expiresAt<=today))throw Object.assign(new Error("Lote avariado, vencido ou com condição incerta não pode entrar como disponível; mantenha-o em quarentena."),{status:409});
    returnPending=returnPending||input.returnQuantity>0;
    physicalResults.push({itemId:item.id,sourceBatchId:item.sourceBatchId,destinationBatchId:null,priorDestinationBatchStatus:null,acceptedQuantity:input.acceptedQuantity,quarantineQuantity:input.quarantineQuantity,returnQuantity:input.returnQuantity,missingQuantity:input.missingQuantity});
   }
   const receipt=await tx.stockTransferIncidentPhysicalReceipt.create({data:{incidentId:incident.id,confirmedById:req.user.id,documentReference:d.documentReference,items:physicalResults}});
   for(const input of d.items){
    const item=t.items.find(x=>x.id===input.itemId),src=item.sourceBatch;
    const physical=input.acceptedQuantity+input.quarantineQuantity+input.returnQuantity;
    let dest=null;
    if(physical>0){
     const unique={medicationId_pharmacyLocationId_manufacturer_batchNumber:{medicationId:src.medicationId,pharmacyLocationId:t.destinationLocationId,manufacturer:src.manufacturer,batchNumber:src.batchNumber}};
     const existing=await tx.medicationBatch.findUnique({where:unique});
     if(existing&&existing.expiresAt.getTime()!==src.expiresAt.getTime())throw Object.assign(new Error("O lote correspondente no destino possui validade divergente."),{status:409});
     if(input.acceptedQuantity>0&&existing&&["QUARANTINE","BLOCKED","RECALLED","EXPIRED"].includes(existing.status))throw Object.assign(new Error("O lote correspondente no destino está bloqueado e não pode receber saldo disponível."),{status:409});
     const quarantined=input.quarantineQuantity+input.returnQuantity;
     if(existing){
      dest=await tx.medicationBatch.update({where:{id:existing.id},data:{quantityReceived:{increment:physical},quantityOnHand:{increment:physical},quantityQuarantined:{increment:quarantined},status:input.acceptedQuantity>0?"AVAILABLE":existing.status}});
     }else{
      dest=await tx.medicationBatch.create({data:{medicationId:src.medicationId,pharmacyLocationId:t.destinationLocationId,manufacturer:src.manufacturer,batchNumber:src.batchNumber,manufacturedAt:src.manufacturedAt,expiresAt:src.expiresAt,sourceDocumentReference:d.documentReference,quantityReceived:physical,quantityOnHand:physical,quantityQuarantined:quarantined,status:input.acceptedQuantity>0?"AVAILABLE":"QUARANTINE",receivedById:req.user.id}});
     }
     if(input.acceptedQuantity>0)await tx.stockMovement.create({data:{batchId:dest.id,pharmacyLocationId:t.destinationLocationId,movementType:"TRANSFER_IN",quantity:input.acceptedQuantity,sourceLocationId:t.sourceLocationId,destinationLocationId:t.destinationLocationId,referenceType:"TRANSFER_INCIDENT",referenceId:incident.id,documentReference:d.documentReference,reason:"Quantidade íntegra aceita após conferência física da ocorrência.",actorId:req.user.id}});
     if(input.quarantineQuantity>0)await tx.stockMovement.create({data:{batchId:dest.id,pharmacyLocationId:t.destinationLocationId,movementType:"QUARANTINE_IN",quantity:input.quarantineQuantity,sourceLocationId:t.sourceLocationId,destinationLocationId:t.destinationLocationId,referenceType:"TRANSFER_INCIDENT",referenceId:incident.id,documentReference:d.documentReference,reason:"Quantidade recebida segregada em quarentena após ocorrência.",actorId:req.user.id}});
     if(input.returnQuantity>0)await tx.stockMovement.create({data:{batchId:dest.id,pharmacyLocationId:t.destinationLocationId,movementType:"TRANSFER_RETURN_PENDING",quantity:input.returnQuantity,sourceLocationId:t.destinationLocationId,destinationLocationId:t.sourceLocationId,referenceType:"TRANSFER_INCIDENT",referenceId:incident.id,documentReference:d.documentReference,reason:"Quantidade fisicamente recebida e segregada aguardando processo próprio de devolução.",actorId:req.user.id}});
     const receiptItem=physicalResults.find(x=>x.itemId===item.id);receiptItem.destinationBatchId=dest.id;receiptItem.priorDestinationBatchStatus=existing?.status||null;
     if(input.returnQuantity>0)returnItems.push({itemId:item.id,batchId:dest.id,sourceBatchId:src.id,quantity:input.returnQuantity});
     await tx.stockTransferItem.update({where:{id:item.id},data:{receivedBatchId:dest.id}});
    }
    if(input.missingQuantity>0)await tx.stockMovement.create({data:{batchId:src.id,pharmacyLocationId:t.sourceLocationId,movementType:"TRANSFER_LOSS",quantity:input.missingQuantity,sourceLocationId:t.sourceLocationId,destinationLocationId:t.destinationLocationId,referenceType:"TRANSFER_INCIDENT",referenceId:incident.id,documentReference:d.documentReference,reason:"Perda em trânsito registrada após ocorrência; a baixa física já ocorreu no despacho e não é repetida.",actorId:req.user.id}});
   }
   await tx.stockTransferIncidentPhysicalReceipt.update({where:{id:receipt.id},data:{items:physicalResults}});
   const returnProcess=returnPending?await tx.stockTransferReturn.create({data:{transferId:t.id,createdById:req.user.id,items:returnItems}}):null;
   if(t.pickupChange&&!returnPending){
    const change=t.pickupChange,reservation=change.reservation,only=physicalResults[0];
    if(t.items.length===1&&physicalResults.length===1&&only&&canCompletePickupChange({reservedQuantity:reservation.quantity,acceptedQuantity:only.acceptedQuantity,quarantineQuantity:only.quarantineQuantity,returnQuantity:only.returnQuantity,missingQuantity:only.missingQuantity})&&only.destinationBatchId){
     const destinationBatch=await tx.medicationBatch.findUnique({where:{id:only.destinationBatchId}});
     const patient=await tx.patientRecord.findUnique({where:{id:reservation.patientRecordId},select:{municipality:true,referenceHealthUnit:{select:{municipality:true}}}});
     const destination=await tx.pharmacyLocation.findUnique({where:{id:t.destinationLocationId},select:{id:true,municipality:true,active:true,habilitationStatus:true,habilitatedFrom:true,habilitatedUntil:true,healthUnitId:true,healthUnit:{select:{active:true}}}});
     const municipality=patient?.municipality||patient?.referenceHealthUnit?.municipality;
     const now2=new Date();
     const rule=await tx.pharmacyMedicationRule.findFirst({where:{medicationId:t.items[0].sourceBatch.medicationId,pharmacyLocationId:t.destinationLocationId,program:reservation.program,enabled:true,AND:[{OR:[{validFrom:null},{validFrom:{lte:now2}}]},{OR:[{validUntil:null},{validUntil:{gt:now2}}]}]},select:{reservationHours:true,requiredDocuments:true}});
     const reservedAtDestination=destinationBatch?await tx.medicationReservation.aggregate({where:{batchId:destinationBatch.id,status:"ACTIVE",expiresAt:{gt:now2}},_sum:{quantity:true}}):{_sum:{quantity:0}};
     const availableAtDestination=destinationBatch?calculateAvailableQuantity(destinationBatch.quantityOnHand,reservedAtDestination._sum.quantity||0,destinationBatch.status,destinationBatch.expiresAt,today,destinationBatch.quantityQuarantined||0):0;
     if(destinationBatch&&availableAtDestination>=reservation.quantity&&isPharmacyLocationEligible(destination,municipality,now2)&&rule&&!missingRequiredDocuments(rule.requiredDocuments,reservation.confirmedDocuments).length){
      await tx.medicationReservation.update({where:{id:reservation.id},data:{pharmacyLocationId:t.destinationLocationId,batchId:destinationBatch.id,status:"ACTIVE",expiresAt:reservationExpiresAtForBatch(now2,rule.reservationHours,destinationBatch.expiresAt),releasedAt:null,releasedById:null,releaseReason:null}});
      await tx.stockMovement.create({data:{batchId:destinationBatch.id,pharmacyLocationId:t.destinationLocationId,movementType:"RESERVATION_HOLD",quantity:reservation.quantity,referenceType:"RESERVATION",referenceId:reservation.id,reason:"Reserva preservada após resolução integral da ocorrência na transferência solicitada pelo cidadão.",actorId:req.user.id}});
      await tx.pharmacyPickupChange.update({where:{id:change.id},data:{status:"COMPLETED",completedAt:now2,pendingReason:null}});
     }else{
      await tx.pharmacyPickupChange.update({where:{id:change.id},data:{status:"PENDING",pendingReason:"A ocorrência foi conferida, mas a reserva ainda depende de validação da habilitação, da regra ou dos documentos no destino."}});
     }
    }else{
     await tx.pharmacyPickupChange.update({where:{id:change.id},data:{status:"PENDING",pendingReason:"A ocorrência foi conferida, mas a quantidade íntegra recebida não corresponde integralmente à reserva. A equipe precisa resolver a pendência antes da mudança."}});
    }
   }
   const transfer=await tx.stockTransfer.update({where:{id:t.id},data:{status:returnPending?"RETURN_PENDING":"RECEIVED",receivedById:req.user.id,receivedAt:now,documentReference:d.documentReference}});
   return {receipt,transfer,returnProcess,returnPending};
  },{isolationLevel:"Serializable",maxWait:10000,timeout:30000});
  await log(req.user.id,"PHARMACY_TRANSFER_INCIDENT_PHYSICAL_RECEIPT","StockTransferIncidentPhysicalReceipt",result.receipt.id);
  res.json({...result,message:result.returnPending?"Conferência física registrada. Itens aceitos e em quarentena foram lançados; quantidades para devolução permanecem segregadas até o fluxo próprio de retorno.":"Conferência física registrada. Itens aceitos, quarentena e perdas em trânsito foram contabilizados sem duplicar a baixa do despacho."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível registrar a conferência física da ocorrência."})}
});



app.post("/api/admin/pharmacy/transfers/:transferId/incident/quarantine-release",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const d=z.object({itemId:z.string().uuid(),quantity:z.number().int().positive().max(1000000),documentReference:z.string().trim().min(2).max(160),reason:z.string().trim().min(10).max(500)}).parse(req.body);
  const pre=await prisma.stockTransfer.findUnique({where:{id:req.params.transferId},select:{destinationLocationId:true}});
  if(!pre)return res.status(404).json({error:"Transferência não encontrada."});
  if(!await requirePharmacyPermission(req,res,pre.destinationLocationId,["STOCK_ADJUST_APPROVE"]))return;
  const result=await prisma.$transaction(async tx=>{
   const t=await tx.stockTransfer.findUnique({where:{id:req.params.transferId},include:{items:true,incident:{include:{physicalReceipt:true}}}});
   const incident=t?.incident,receipt=incident?.physicalReceipt;
   if(!t||!incident||incident.status!=="RESOLVED"||!receipt)throw Object.assign(new Error("A ocorrência precisa ter decisão e conferência física registradas."),{status:409});
   if([incident.reportedById,incident.reviewedById,incident.resolvedById,receipt.confirmedById].includes(req.user.id))throw Object.assign(new Error("A liberação da quarentena exige profissional diferente de quem registrou, revisou, resolveu ou confirmou fisicamente a ocorrência."),{status:403});
   const receiptItems=Array.isArray(receipt.items)?receipt.items:[];
   const physical=receiptItems.find(x=>x.itemId===d.itemId);
   const transferItem=t.items.find(x=>x.id===d.itemId);
   if(!physical||!transferItem||!physical.destinationBatchId)throw Object.assign(new Error("Item recebido não localizado para liberação."),{status:404});
   if(d.quantity>physical.quarantineQuantity)throw Object.assign(new Error("A quantidade solicitada supera a quarentena registrada para este item."),{status:400});
   if(["QUARANTINE","BLOCKED","RECALLED","EXPIRED"].includes(physical.priorDestinationBatchStatus))throw Object.assign(new Error("O lote já estava bloqueado antes desta ocorrência. A liberação exige revisão específica desse bloqueio original."),{status:409});
   const batch=await tx.medicationBatch.findFirst({where:{id:physical.destinationBatchId,pharmacyLocationId:t.destinationLocationId}});
   const now=new Date(),today=new Date(now);today.setUTCHours(0,0,0,0);
   if(!batch||batch.expiresAt<=today||["BLOCKED","RECALLED","EXPIRED"].includes(batch.status))throw Object.assign(new Error("Lote inexistente, vencido, bloqueado ou recolhido não pode ser liberado."),{status:409});
   const released=await tx.stockMovement.aggregate({where:{batchId:batch.id,movementType:"QUARANTINE_RELEASE",referenceType:"TRANSFER_INCIDENT",referenceId:incident.id},_sum:{quantity:true}});
   const remaining=physical.quarantineQuantity-(released._sum.quantity||0);
   if(d.quantity>remaining||d.quantity>batch.quantityQuarantined)throw Object.assign(new Error("A quantidade solicitada supera o saldo ainda segregado e liberável desta ocorrência."),{status:409});
   const updated=await tx.medicationBatch.update({where:{id:batch.id},data:{quantityQuarantined:{decrement:d.quantity},status:["QUARANTINE","DEPLETED"].includes(batch.status)?"AVAILABLE":batch.status}});
   const movement=await tx.stockMovement.create({data:{batchId:batch.id,pharmacyLocationId:t.destinationLocationId,movementType:"QUARANTINE_RELEASE",quantity:d.quantity,referenceType:"TRANSFER_INCIDENT",referenceId:incident.id,documentReference:d.documentReference,reason:d.reason,actorId:req.user.id}});
   return {batch:updated,movement,remaining:remaining-d.quantity};
  },{isolationLevel:"Serializable",maxWait:10000,timeout:20000});
  await log(req.user.id,"PHARMACY_TRANSFER_QUARANTINE_RELEASED","StockMovement",result.movement.id);
  res.json({...result,message:"Liberação registrada. A quantidade deixou a quarentena e passou a compor o saldo disponível, sem alterar o saldo físico."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível liberar a quantidade em quarentena."})}
});

app.post("/api/admin/pharmacy/transfers/:transferId/return/dispatch",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const d=z.object({documentReference:z.string().trim().min(2).max(160)}).parse(req.body);
  const pre=await prisma.stockTransfer.findUnique({where:{id:req.params.transferId},select:{destinationLocationId:true}});
  if(!pre)return res.status(404).json({error:"Transferência não encontrada."});
  if(!await requirePharmacyPermission(req,res,pre.destinationLocationId,["STOCK_TRANSFER_APPROVE"]))return;
  const result=await prisma.$transaction(async tx=>{
   const t=await tx.stockTransfer.findUnique({where:{id:req.params.transferId},include:{returnProcess:true}});
   const process=t?.returnProcess;
   if(!t||t.status!=="RETURN_PENDING"||!process||process.status!=="PENDING")throw Object.assign(new Error("Não há devolução pendente para despacho nesta transferência."),{status:409});
   if(process.createdById===req.user.id||t.dispatchedById===req.user.id)throw Object.assign(new Error("Quem confirmou o recebimento ou despachou a transferência original não pode despachar a devolução."),{status:403});
   const items=Array.isArray(process.items)?process.items:[];
   if(!items.length)throw Object.assign(new Error("A devolução não possui itens registrados."),{status:409});
   for(const item of items){
    const batch=await tx.medicationBatch.findFirst({where:{id:item.batchId,pharmacyLocationId:t.destinationLocationId}});
    if(!batch||batch.quantityOnHand<item.quantity||batch.quantityQuarantined<item.quantity)throw Object.assign(new Error("O saldo segregado para devolução não confere com o lote de destino."),{status:409});
    const updated=await tx.medicationBatch.update({where:{id:batch.id},data:{quantityOnHand:{decrement:item.quantity},quantityQuarantined:{decrement:item.quantity},status:batch.quantityOnHand===item.quantity?"DEPLETED":batch.status}});
    await tx.stockMovement.create({data:{batchId:batch.id,pharmacyLocationId:t.destinationLocationId,movementType:"TRANSFER_RETURN_OUT",quantity:item.quantity,sourceLocationId:t.destinationLocationId,destinationLocationId:t.sourceLocationId,referenceType:"TRANSFER_RETURN",referenceId:process.id,documentReference:d.documentReference,reason:"Devolução despachada; saldo retirado da quarentena no destino e ainda não creditado na origem.",actorId:req.user.id}});
   }
   return tx.stockTransferReturn.update({where:{id:process.id},data:{status:"DISPATCHED",dispatchedById:req.user.id,dispatchedAt:new Date(),dispatchDocumentReference:d.documentReference}});
  },{isolationLevel:"Serializable",maxWait:10000,timeout:30000});
  await log(req.user.id,"PHARMACY_TRANSFER_RETURN_DISPATCHED","StockTransferReturn",result.id);
  res.json({returnProcess:result,message:"Devolução despachada. O estoque da farmácia de origem ainda não foi creditado; aguarda recebimento físico."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível despachar a devolução."})}
});
app.post("/api/admin/pharmacy/transfers/:transferId/return/receive",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const d=z.object({documentReference:z.string().trim().min(2).max(160)}).parse(req.body);
  const pre=await prisma.stockTransfer.findUnique({where:{id:req.params.transferId},select:{sourceLocationId:true}});
  if(!pre)return res.status(404).json({error:"Transferência não encontrada."});
  if(!await requirePharmacyPermission(req,res,pre.sourceLocationId,["STOCK_TRANSFER_RECEIVE"]))return;
  const result=await prisma.$transaction(async tx=>{
   const t=await tx.stockTransfer.findUnique({where:{id:req.params.transferId},include:{returnProcess:true}});
   const process=t?.returnProcess;
   if(!t||t.status!=="RETURN_PENDING"||!process||process.status!=="DISPATCHED")throw Object.assign(new Error("A devolução ainda não foi despachada ou já foi recebida."),{status:409});
   if(process.dispatchedById===req.user.id||process.createdById===req.user.id||t.dispatchedById===req.user.id)throw Object.assign(new Error("Quem preparou ou despachou a devolução, ou despachou a transferência original, não pode confirmar seu recebimento na origem."),{status:403});
   const items=Array.isArray(process.items)?process.items:[];
   const now=new Date(),today=new Date(now);today.setUTCHours(0,0,0,0);
   for(const item of items){
    const batch=await tx.medicationBatch.findFirst({where:{id:item.sourceBatchId,pharmacyLocationId:t.sourceLocationId}});
    if(!batch)throw Object.assign(new Error("Lote original não encontrado no estoque de origem."),{status:409});
    const quarantine=batch.expiresAt<=today||["QUARANTINE","BLOCKED","RECALLED","EXPIRED"].includes(batch.status);
    await tx.medicationBatch.update({where:{id:batch.id},data:{quantityOnHand:{increment:item.quantity},...(quarantine?{quantityQuarantined:{increment:item.quantity}}:{}),status:quarantine?batch.status:(batch.status==="DEPLETED"?"AVAILABLE":batch.status)}});
    await tx.stockMovement.create({data:{batchId:batch.id,pharmacyLocationId:t.sourceLocationId,movementType:"TRANSFER_RETURN_IN",quantity:item.quantity,sourceLocationId:t.destinationLocationId,destinationLocationId:t.sourceLocationId,referenceType:"TRANSFER_RETURN",referenceId:process.id,documentReference:d.documentReference,reason:quarantine?"Devolução recebida na origem e mantida em quarentena por condição ou status do lote.":"Devolução recebida fisicamente e recreditada ao lote original.",actorId:req.user.id}});
   }
   const updated=await tx.stockTransferReturn.update({where:{id:process.id},data:{status:"RECEIVED",receivedById:req.user.id,receivedAt:now,receiptDocumentReference:d.documentReference}});
   const transfer=await tx.stockTransfer.update({where:{id:t.id},data:{status:"RECEIVED"}});
   return {returnProcess:updated,transfer};
  },{isolationLevel:"Serializable",maxWait:10000,timeout:30000});
  await log(req.user.id,"PHARMACY_TRANSFER_RETURN_RECEIVED","StockTransferReturn",result.returnProcess.id);
  res.json({...result,message:"Devolução recebida na origem. O saldo foi recreditado somente após a confirmação física; lotes vencidos ou bloqueados permanecem em quarentena."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível confirmar o recebimento da devolução."})}
});

app.post("/api/admin/pharmacy/transfers/:transferId/receive",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const d=z.object({documentReference:z.string().trim().min(2).max(160),items:z.array(z.object({itemId:z.string().uuid(),receivedQuantity:z.number().int().positive().max(1000000)})).min(1).max(100)}).parse(req.body);
  const pre=await prisma.stockTransfer.findUnique({where:{id:req.params.transferId},select:{destinationLocationId:true}});
  if(!pre)return res.status(404).json({error:"Transferência não encontrada."});
  if(!await requirePharmacyPermission(req,res,pre.destinationLocationId,["STOCK_TRANSFER_RECEIVE"]))return;
  const result=await prisma.$transaction(async tx=>{
   // Serialize concurrent receipts for this transfer before checking its state or crediting destination stock.
   await tx.$queryRaw`SELECT "id" FROM "StockTransfer" WHERE "id"=${req.params.transferId} FOR UPDATE`;
   const t=await tx.stockTransfer.findUnique({where:{id:req.params.transferId},include:{items:{include:{sourceBatch:true}},pickupChange:{include:{reservation:true}}}});
   if(!t)throw Object.assign(new Error("Transferência não encontrada."),{status:404});
   if(t.status!=="DISPATCHED"||t.incident)throw Object.assign(new Error("A transferência não está liberada para recebimento. Verifique se há ocorrência registrada."),{status:409});
   if(t.dispatchedById===req.user.id)throw Object.assign(new Error("Quem despachou não pode confirmar o recebimento da própria transferência."),{status:403});
   if(d.items.length!==t.items.length||new Set(d.items.map(x=>x.itemId)).size!==t.items.length)throw Object.assign(new Error("Informe a conferência de todos os itens, sem duplicações."),{status:400});
   const received=[];
   for(const input of d.items){
    const item=t.items.find(x=>x.id===input.itemId);
    if(!item||input.receivedQuantity!==item.quantity)throw Object.assign(new Error("Divergência de quantidade detectada. O recebimento deve ser integral e coincidir com o despacho; registre ocorrência e trate em procedimento separado."),{status:409});
    const src=item.sourceBatch;
    if(src.expiresAt<=new Date())throw Object.assign(new Error("Lote venceu durante o transporte; não credite o estoque. Registre ocorrência e coloque a carga em quarentena."),{status:409});
    const unique={medicationId_pharmacyLocationId_manufacturer_batchNumber:{medicationId:src.medicationId,pharmacyLocationId:t.destinationLocationId,manufacturer:src.manufacturer,batchNumber:src.batchNumber}};
    const existing=await tx.medicationBatch.findUnique({where:unique});
    if(existing&&existing.expiresAt.getTime()!==src.expiresAt.getTime())throw Object.assign(new Error("Lote correspondente no destino possui validade divergente."),{status:409});
    if(existing&&["QUARANTINE","BLOCKED","RECALLED","EXPIRED"].includes(existing.status))throw Object.assign(new Error("Lote correspondente no destino está bloqueado."),{status:409});
    const dest=existing?await tx.medicationBatch.update({where:{id:existing.id},data:{quantityReceived:{increment:input.receivedQuantity},quantityOnHand:{increment:input.receivedQuantity},status:"AVAILABLE"}}):await tx.medicationBatch.create({data:{medicationId:src.medicationId,pharmacyLocationId:t.destinationLocationId,manufacturer:src.manufacturer,batchNumber:src.batchNumber,manufacturedAt:src.manufacturedAt,expiresAt:src.expiresAt,sourceDocumentReference:d.documentReference,quantityReceived:input.receivedQuantity,quantityOnHand:input.receivedQuantity,receivedById:req.user.id}});
    await tx.stockMovement.create({data:{batchId:dest.id,pharmacyLocationId:t.destinationLocationId,movementType:"TRANSFER_IN",quantity:input.receivedQuantity,sourceLocationId:t.sourceLocationId,destinationLocationId:t.destinationLocationId,referenceType:"TRANSFER",referenceId:t.id,documentReference:d.documentReference,reason:"Recebimento conferido no destino",actorId:req.user.id}});
    await tx.stockTransferItem.update({where:{id:item.id},data:{receivedBatchId:dest.id}});
    received.push(dest);
   }
   if(t.pickupChange){
    const change=t.pickupChange,reservation=change.reservation;
    if(t.items.length!==1||received.length!==1||!reservation||reservation.status!=="TRANSFERRING"||t.items[0].quantity!==reservation.quantity)throw Object.assign(new Error("A transferência não corresponde integralmente à reserva original. A mudança permanecerá pendente para análise."),{status:409});
    const now2=new Date(),today2=new Date(now2);today2.setUTCHours(0,0,0,0);
    const reservedAtDestination=await tx.medicationReservation.aggregate({where:{batchId:received[0].id,status:"ACTIVE",expiresAt:{gt:now2}},_sum:{quantity:true}});
    const availableAtDestination=calculateAvailableQuantity(received[0].quantityOnHand,reservedAtDestination._sum.quantity||0,received[0].status,received[0].expiresAt,today2,received[0].quantityQuarantined||0);
    const patient=await tx.patientRecord.findUnique({where:{id:reservation.patientRecordId},select:{municipality:true,referenceHealthUnit:{select:{municipality:true}}}});
    const destination=await tx.pharmacyLocation.findUnique({where:{id:t.destinationLocationId},select:{id:true,municipality:true,active:true,habilitationStatus:true,habilitatedFrom:true,habilitatedUntil:true,healthUnitId:true,healthUnit:{select:{active:true}}}});
    const municipality=patient?.municipality||patient?.referenceHealthUnit?.municipality;
    const eligible=isPharmacyLocationEligible(destination,municipality,now2);
    const rule=eligible?await tx.pharmacyMedicationRule.findFirst({where:{medicationId:t.items[0].sourceBatch.medicationId,pharmacyLocationId:t.destinationLocationId,program:reservation.program,enabled:true,AND:[{OR:[{validFrom:null},{validFrom:{lte:now2}}]},{OR:[{validUntil:null},{validUntil:{gt:now2}}]}]},select:{reservationHours:true,requiredDocuments:true}}):null;
    const missing=rule?missingRequiredDocuments(rule.requiredDocuments,reservation.confirmedDocuments):[];
    let pendingReason=null;
    if(!eligible)pendingReason="A farmácia de destino deixou de estar habilitada. A reserva permanece protegida até nova validação.";
    else if(!rule)pendingReason="A regra do medicamento deixou de estar vigente no destino. A reserva permanece protegida até nova validação.";
    else if(missing.length)pendingReason="O destino exige documentos adicionais: "+missing.join(", ")+". A reserva permanece protegida até regularização.";
    else if(availableAtDestination<reservation.quantity)pendingReason="O saldo disponível no destino é insuficiente após descontar quarentena e outras reservas. A reserva permanece protegida até liberação de saldo.";
    if(pendingReason){
     await tx.pharmacyPickupChange.update({where:{id:change.id},data:{status:"PENDING",pendingReason}});
    }else{
     const expiresAt=reservationExpiresAtForBatch(now2,rule.reservationHours,received[0].expiresAt);
     await tx.medicationReservation.update({where:{id:reservation.id},data:{pharmacyLocationId:t.destinationLocationId,batchId:received[0].id,status:"ACTIVE",expiresAt,releasedAt:null,releasedById:null,releaseReason:null}});
     await tx.stockMovement.create({data:{batchId:received[0].id,pharmacyLocationId:t.destinationLocationId,movementType:"RESERVATION_HOLD",quantity:reservation.quantity,referenceType:"RESERVATION",referenceId:reservation.id,reason:"Reserva preservada após transferência concluída a pedido do cidadão.",actorId:req.user.id}});
     await tx.pharmacyPickupChange.update({where:{id:change.id},data:{status:"COMPLETED",completedAt:now2,pendingReason:null}});
    }
   }
   const transfer=await tx.stockTransfer.update({where:{id:t.id},data:{status:"RECEIVED",receivedById:req.user.id,receivedAt:new Date(),documentReference:d.documentReference},include:{items:true}});
   return {transfer,received};
  },{maxWait:10000,timeout:30000});
  await log(req.user.id,"PHARMACY_TRANSFER_RECEIVED","StockTransfer",result.transfer.id);
  res.json({...result,message:"Recebimento conferido. O estoque do destino foi creditado somente após a confirmação."});
 }catch(e){if(e.status===409)await prisma.pharmacyPickupChange.updateMany({where:{transferId:req.params.transferId,status:"IN_TRANSIT"},data:{status:"PENDING",pendingReason:e.message||"A conferência exige análise da equipe."}}).catch(()=>{});logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível confirmar o recebimento."})}
});
// Bloqueios e perdas de estoque por lote, com autorização local e justificativa obrigatória.
app.patch("/api/admin/pharmacy/locations/:locationId/stock/batches/:batchId/status",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  if(!await requirePharmacyPermission(req,res,req.params.locationId,["STOCK_ADJUST_REQUEST"]))return;
  const d=z.object({status:z.enum(["AVAILABLE","QUARANTINE","BLOCKED","RECALLED"]),reason:z.string().trim().min(5).max(500)}).parse(req.body);
  const result=await prisma.$transaction(async tx=>{
   const batch=await tx.medicationBatch.findFirst({where:{id:req.params.batchId,pharmacyLocationId:req.params.locationId},select:{id:true,status:true,expiresAt:true,quantityOnHand:true,quantityQuarantined:true}});
   if(!batch)throw Object.assign(new Error("Lote não encontrado nesta farmácia."),{status:404});
   const today=new Date();today.setUTCHours(0,0,0,0);
   if(d.status==="AVAILABLE"&&batch.quantityQuarantined>0)throw Object.assign(new Error("Há quantidade segregada em quarentena. Faça a liberação formal dessa quantidade antes de tornar o lote integralmente disponível."),{status:409});
    if(d.status==="AVAILABLE"&&(batch.expiresAt<=today||batch.status==="EXPIRED"||batch.status==="RECALLED"))throw Object.assign(new Error("Lote vencido ou recolhido não pode voltar ao estoque disponível."),{status:409});
   if(d.status!=="AVAILABLE"){const reserved=await tx.medicationReservation.aggregate({where:{batchId:batch.id,status:"ACTIVE",expiresAt:{gt:new Date()}},_sum:{quantity:true}});if((reserved._sum.quantity||0)>0)throw Object.assign(new Error("Não é possível bloquear o lote enquanto houver reservas ativas. Libere ou finalize as reservas primeiro."),{status:409});}
   const updated=await tx.medicationBatch.update({where:{id:batch.id},data:{status:d.status}});
   return {before:batch,after:updated};
  },{isolationLevel:"Serializable",maxWait:10000,timeout:15000});
  await log(req.user.id,"PHARMACY_BATCH_STATUS_CHANGED","MedicationBatch",result.after.id);
  res.json({batch:result.after,message:"Situação do lote atualizada. O histórico da alteração foi registrado."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível alterar a situação do lote."})}
});
app.post("/api/admin/pharmacy/locations/:locationId/stock/batches/:batchId/losses",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  if(!await requirePharmacyPermission(req,res,req.params.locationId,["STOCK_ADJUST_REQUEST"]))return;
  const d=z.object({quantity:z.number().int().positive().max(1000000),reason:z.string().trim().min(5).max(500),documentReference:z.string().trim().max(160).optional()}).parse(req.body);
  const result=await prisma.$transaction(async tx=>{
   const batch=await tx.medicationBatch.findFirst({where:{id:req.params.batchId,pharmacyLocationId:req.params.locationId},select:{id:true,status:true,expiresAt:true,quantityOnHand:true,quantityQuarantined:true}});
   if(!batch)throw Object.assign(new Error("Lote não encontrado nesta farmácia."),{status:404});
   const reserved=await tx.medicationReservation.aggregate({where:{batchId:batch.id,status:"ACTIVE",expiresAt:{gt:new Date()}},_sum:{quantity:true}});const available=batch.quantityOnHand-(batch.quantityQuarantined||0)-(reserved._sum.quantity||0);
   if(d.quantity>available)throw Object.assign(new Error("A perda supera o saldo disponível. Há quantidades comprometidas em reservas ativas."),{status:409});
   const changed=await tx.medicationBatch.updateMany({where:{id:batch.id,quantityOnHand:{gte:d.quantity}},data:{quantityOnHand:{decrement:d.quantity}}});
   if(changed.count!==1)throw Object.assign(new Error("O saldo mudou durante a operação. Atualize a tela e tente novamente."),{status:409});
   const movement=await tx.stockMovement.create({data:{batchId:batch.id,pharmacyLocationId:req.params.locationId,movementType:"LOSS",quantity:d.quantity,documentReference:d.documentReference,reason:d.reason,actorId:req.user.id}});
   const after=await tx.medicationBatch.findUnique({where:{id:batch.id}});
   if(after.quantityOnHand===0&&after.status==="AVAILABLE")await tx.medicationBatch.update({where:{id:batch.id},data:{status:"DEPLETED"}});
   return {batch:after,movement};
  },{isolationLevel:"Serializable",maxWait:10000,timeout:15000});
  await log(req.user.id,"PHARMACY_STOCK_LOSS_RECORDED","StockMovement",result.movement.id);
  res.status(201).json({batch:result.batch,movement:result.movement,message:"Perda registrada e saldo atualizado com trilha de auditoria."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível registrar a perda."})}
});

// Inventário físico: captura fotografia de saldo, exige contagem e aprovação por pessoa diferente.
app.post("/api/admin/pharmacy/locations/:locationId/inventory",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  if(!await requirePharmacyPermission(req,res,req.params.locationId,["INVENTORY_COUNT"]))return;
  const d=z.object({note:z.string().trim().max(500).optional()}).parse(req.body);
  const session=await prisma.$transaction(async tx=>{
   const location=await tx.pharmacyLocation.findUnique({where:{id:req.params.locationId},select:{id:true}});
   if(!location)throw Object.assign(new Error("Farmácia não encontrada."),{status:404});
   const open=await tx.inventorySession.findFirst({where:{pharmacyLocationId:location.id,status:{in:["OPEN","COUNTING","PENDING_APPROVAL"]}},select:{id:true}});
   if(open)throw Object.assign(new Error("Já existe um inventário aberto ou aguardando aprovação nesta farmácia."),{status:409});
   const batches=await tx.medicationBatch.findMany({where:{pharmacyLocationId:location.id,status:{notIn:["EXPIRED","DEPLETED"]}},select:{id:true,quantityOnHand:true}});
   return tx.inventorySession.create({data:{pharmacyLocationId:location.id,note:d.note,createdById:req.user.id,counts:{create:batches.map(b=>({batchId:b.id,expectedQuantity:b.quantityOnHand}))}},include:{counts:true}});
  });
  await log(req.user.id,"PHARMACY_INVENTORY_STARTED","InventorySession",session.id);
  res.status(201).json({session,message:"Inventário iniciado com fotografia do saldo de cada lote."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível iniciar o inventário."})}
});
app.patch("/api/admin/pharmacy/inventory/:sessionId/counts/:countId",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const accessSession=await prisma.inventorySession.findUnique({where:{id:req.params.sessionId},select:{pharmacyLocationId:true}});
  if(!accessSession)return res.status(404).json({error:"Inventário não encontrado."});
  if(!await requirePharmacyPermission(req,res,accessSession.pharmacyLocationId,["INVENTORY_COUNT"]))return;
  const d=z.object({countedQuantity:z.number().int().nonnegative().max(1000000),discrepancyReason:z.string().trim().max(500).optional()}).parse(req.body);
  const result=await prisma.$transaction(async tx=>{
   const count=await tx.inventoryCount.findFirst({where:{id:req.params.countId,sessionId:req.params.sessionId},include:{session:true}});
   if(!count)throw Object.assign(new Error("Contagem não encontrada."),{status:404});
   if(!["OPEN","COUNTING"].includes(count.session.status))throw Object.assign(new Error("Este inventário não está aberto para contagem."),{status:409});
   if(d.countedQuantity!==count.expectedQuantity&&!d.discrepancyReason)throw Object.assign(new Error("Informe o motivo da divergência encontrada."),{status:400});
   await tx.inventorySession.update({where:{id:count.sessionId},data:{status:"COUNTING"}});
   return tx.inventoryCount.update({where:{id:count.id},data:{countedQuantity:d.countedQuantity,discrepancyReason:d.discrepancyReason||null,countedById:req.user.id,countedAt:new Date()}});
  });
  res.json({count:result,message:"Contagem registrada."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível registrar a contagem."})}
});
app.post("/api/admin/pharmacy/inventory/:sessionId/submit",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const accessSession=await prisma.inventorySession.findUnique({where:{id:req.params.sessionId},select:{pharmacyLocationId:true}});
  if(!accessSession)return res.status(404).json({error:"Inventário não encontrado."});
  if(!await requirePharmacyPermission(req,res,accessSession.pharmacyLocationId,["INVENTORY_COUNT"]))return;
  const session=await prisma.$transaction(async tx=>{
   const current=await tx.inventorySession.findUnique({where:{id:req.params.sessionId},include:{counts:true}});
   if(!current)throw Object.assign(new Error("Inventário não encontrado."),{status:404});
   if(!["OPEN","COUNTING"].includes(current.status))throw Object.assign(new Error("Inventário não pode ser enviado neste estado."),{status:409});
   if(current.counts.some(x=>x.countedQuantity===null))throw Object.assign(new Error("Conclua a contagem de todos os lotes antes de enviar."),{status:400});
   return tx.inventorySession.update({where:{id:current.id},data:{status:"PENDING_APPROVAL",submittedAt:new Date()}});
  });
  await log(req.user.id,"PHARMACY_INVENTORY_SUBMITTED","InventorySession",session.id);
  res.json({session,message:"Inventário enviado para aprovação por outra pessoa autorizada."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível enviar o inventário."})}
});
app.post("/api/admin/pharmacy/inventory/:sessionId/review",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const accessSession=await prisma.inventorySession.findUnique({where:{id:req.params.sessionId},select:{pharmacyLocationId:true}});
  if(!accessSession)return res.status(404).json({error:"Inventário não encontrado."});
  if(!await requirePharmacyPermission(req,res,accessSession.pharmacyLocationId,["STOCK_ADJUST_APPROVE"]))return;
  const d=z.object({decision:z.enum(["APPROVE","REJECT"]),reviewNote:z.string().trim().min(5).max(500)}).parse(req.body);
  const result=await prisma.$transaction(async tx=>{
   const session=await tx.inventorySession.findUnique({where:{id:req.params.sessionId},include:{counts:{include:{batch:true}}}});
   if(!session)throw Object.assign(new Error("Inventário não encontrado."),{status:404});
   if(session.status!=="PENDING_APPROVAL")throw Object.assign(new Error("Inventário não está aguardando aprovação."),{status:409});
   if(session.createdById===req.user.id||session.counts.some(c=>c.countedById===req.user.id))throw Object.assign(new Error("Quem iniciou ou realizou a contagem não pode aprovar o próprio inventário."),{status:403});
   if(d.decision==="REJECT"){
    const rejected=await tx.inventorySession.update({where:{id:session.id},data:{status:"REJECTED",reviewedById:req.user.id,reviewedAt:new Date(),reviewNote:d.reviewNote}});
    return {session:rejected,adjustments:0};
   }
   let adjustments=0;
   for(const count of session.counts){
    if(count.countedQuantity===null)throw Object.assign(new Error("Há lotes sem contagem."),{status:409});
    const batch=await tx.medicationBatch.findUnique({where:{id:count.batchId}});
    if(!batch||batch.pharmacyLocationId!==session.pharmacyLocationId)throw Object.assign(new Error("Um lote não pertence mais a esta farmácia."),{status:409});
    const reserved=await tx.medicationReservation.aggregate({where:{batchId:batch.id,status:"ACTIVE",expiresAt:{gt:new Date()}},_sum:{quantity:true}});if(count.countedQuantity<batch.quantityQuarantined+(reserved._sum.quantity||0))throw Object.assign(new Error("A contagem física do lote é menor que a quantidade comprometida em reservas ativas. Libere ou revise as reservas antes de aprovar."),{status:409});
    if(count.countedQuantity<batch.quantityQuarantined)throw Object.assign(new Error("A contagem não pode ficar abaixo da quantidade segregada em quarentena."),{status:409});
     const delta=count.countedQuantity-batch.quantityOnHand;
    if(delta!==0){
     await tx.medicationBatch.update({where:{id:batch.id},data:{quantityOnHand:count.countedQuantity,status:count.countedQuantity===0&&batch.status==="AVAILABLE"?"DEPLETED":batch.status==="DEPLETED"&&count.countedQuantity>0?"AVAILABLE":batch.status}});
     await tx.stockMovement.create({data:{batchId:batch.id,pharmacyLocationId:session.pharmacyLocationId,movementType:"ADJUSTMENT",quantity:Math.abs(delta),reason:"Ajuste aprovado em inventário: "+d.reviewNote,referenceType:"INVENTORY",referenceId:session.id,actorId:req.user.id,approvedById:req.user.id}});
     adjustments++;
    }
   }
   const approved=await tx.inventorySession.update({where:{id:session.id},data:{status:"APPROVED",reviewedById:req.user.id,reviewedAt:new Date(),reviewNote:d.reviewNote}});
   return {session:approved,adjustments};
  },{isolationLevel:"Serializable",maxWait:10000,timeout:30000});
  await log(req.user.id,"PHARMACY_INVENTORY_"+d.decision,"InventorySession",result.session.id);
  res.json({...result,message:d.decision==="APPROVE"?"Inventário aprovado; divergências foram registradas como movimentos de ajuste.":"Inventário rejeitado; nenhum saldo foi alterado."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível revisar o inventário."})}
});


app.get("/api/pharmacy/transfer-destinations",auth(),roles("PHARMACIST"),async(req,res)=>{
 try{
  if(!await requirePharmacyPermission(req,res,req.query.sourceLocationId,["STOCK_TRANSFER_REQUEST"]))return;
  const now=new Date();
  const locations=await prisma.pharmacyLocation.findMany({where:{id:{not:req.query.sourceLocationId},active:true,habilitationStatus:"ACTIVE",AND:[{OR:[{habilitatedFrom:null},{habilitatedFrom:{lte:now}}]},{OR:[{habilitatedUntil:null},{habilitatedUntil:{gt:now}}]},{OR:[{healthUnitId:null},{healthUnit:{is:{active:true}}}]}]},select:{id:true,code:true,name:true,type:true,municipality:true},orderBy:[{municipality:"asc"},{name:"asc"}]});
  res.json({locations});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível consultar os destinos habilitados."})}
});
app.get("/api/admin/pharmacy/locations/:locationId/medications",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  if(!await requirePharmacyPermission(req,res,req.params.locationId,["STOCK_RECEIVE"]))return;
  const rules=await prisma.pharmacyMedicationRule.findMany({where:{pharmacyLocationId:req.params.locationId,enabled:true,validFrom:{lte:new Date()},OR:[{validUntil:null},{validUntil:{gt:new Date()}}],medication:{active:true}},select:{medication:{select:{id:true,name:true,activeIngredient:true,concentration:true,unitOfMeasure:true,classification:true}}},orderBy:{medication:{name:"asc"}}});
  res.json({medications:rules.map(x=>x.medication)});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar os medicamentos habilitados nesta farmácia."})}
});
app.get("/api/admin/pharmacy/locations/:locationId/movements",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  if(!await requirePharmacyPermission(req,res,req.params.locationId,["REPORT_VIEW","TECHNICAL_REVIEW","DISPENSE","STOCK_RECEIVE","INVENTORY_COUNT","STOCK_ADJUST_REQUEST","STOCK_ADJUST_APPROVE","STOCK_TRANSFER_REQUEST","STOCK_TRANSFER_APPROVE","STOCK_TRANSFER_RECEIVE"]))return;
  const take=Math.min(Math.max(Number.parseInt(req.query.take,10)||50,1),100);
  const where={pharmacyLocationId:req.params.locationId};
  if(req.query.type)where.movementType=req.query.type;
  if(req.query.batchId)where.batchId=req.query.batchId;
  const movements=await prisma.stockMovement.findMany({where,include:{batch:{include:{medication:{select:{name:true,activeIngredient:true,concentration:true,unitOfMeasure:true}}}},actor:{select:{id:true,name:true}}},orderBy:[{occurredAt:"desc"},{id:"desc"}],take});
  res.json({movements});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível consultar o histórico de movimentações."})}
});
app.get("/api/admin/pharmacy/locations/:locationId/inventory",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  if(!await requirePharmacyPermission(req,res,req.params.locationId,["INVENTORY_COUNT","STOCK_ADJUST_APPROVE"]))return;
  const sessions=await prisma.inventorySession.findMany({where:{pharmacyLocationId:req.params.locationId},include:{createdBy:{select:{id:true,name:true}},reviewedBy:{select:{id:true,name:true}},counts:{include:{batch:{include:{medication:{select:{name:true,concentration:true,unitOfMeasure:true}}}}}}},orderBy:{createdAt:"desc"},take:20});
  res.json({sessions});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível consultar os inventários desta farmácia."})}
});
app.get("/api/pharmacy/locations/:locationId/patient-lookup",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  if(!await requirePharmacyPermission(req,res,req.params.locationId,["TECHNICAL_REVIEW","DISPENSE","DOCUMENT_VIEW"]))return;
  const location=await prisma.pharmacyLocation.findUnique({where:{id:req.params.locationId},select:{municipality:true}});
  if(!location)return res.status(404).json({error:"Farmácia não encontrada."});
  const raw=String(req.query.q||"").trim();
  const scope={OR:[{municipality:location.municipality},{referenceHealthUnit:{is:{municipality:location.municipality}}}]};
  let patients=[];
  if(/^[0-9./\s-]+$/.test(raw)&&raw.replace(/\D/g,"").length>0){
   const digits=raw.replace(/\D/g,"");
   const identity=patientIdentityInput.parse({cpf:digits.length===11?digits:undefined,susCard:digits.length===15?digits:undefined});
   const where=identity.cpf?{cpfLookupHash:hashPatientIdentifier("CPF",identity.cpf)}:{susLookupHash:hashPatientIdentifier("SUS",identity.susCard)};
   const patient=await prisma.patientRecord.findFirst({where:{AND:[where,scope]},select:patientRecordLookupSelect});
   if(patient)patients=[patient];
  }else{
   if(raw.length<3)return res.status(400).json({error:"Digite pelo menos 3 letras do nome, CPF ou Cartão SUS."});
   patients=await prisma.patientRecord.findMany({where:{AND:[{name:{contains:raw,mode:"insensitive"}},scope]},select:patientRecordLookupSelect,orderBy:{name:"asc"},take:20});
  }
  await Promise.all(patients.map(p=>log(req.user.id,"PHARMACY_PATIENT_LOOKUP","PatientRecord",p.id)));
  res.json({patients,message:patients.length?"Cadastro localizado. Confirme a identidade presencialmente.":"Nenhum cidadão localizado neste município."});
 }catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível localizar o cidadão."})}
});
app.get("/api/admin/pharmacy/locations/:locationId/reservation-rules",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  if(!await requirePharmacyPermission(req,res,req.params.locationId,["TECHNICAL_REVIEW"]))return;
  const now=new Date();
  const rules=await prisma.pharmacyMedicationRule.findMany({where:{pharmacyLocationId:req.params.locationId,enabled:true,AND:[{OR:[{validFrom:null},{validFrom:{lte:now}}]},{OR:[{validUntil:null},{validUntil:{gt:now}}]}],medication:{active:true}},select:{id:true,medicationId:true,program:true,requiredDocuments:true,reservationHours:true,medication:{select:{name:true,requiresPrescription:true,classification:true}}},orderBy:[{medication:{name:"asc"}},{program:"asc"}]});
  res.json({rules});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar os requisitos de reserva."})}
});
app.get("/api/admin/pharmacy/locations/:locationId/citizen-requests",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  if(!await requirePharmacyPermission(req,res,req.params.locationId,["TECHNICAL_REVIEW"]))return;
  const requests=await prisma.pharmacyCitizenRequest.findMany({where:{pharmacyLocationId:req.params.locationId},include:{patientRecord:{select:{id:true,name:true,birthDate:true,cpfLast4:true,susLast4:true}},medication:{select:{id:true,name:true,activeIngredient:true,concentration:true,pharmaceuticalForm:true,requiresPrescription:true,classification:true}},reviewedBy:{select:{id:true,name:true}}},orderBy:[{status:"asc"},{createdAt:"asc"}],take:150});
  res.json({requests});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar a fila de pedidos dos cidadãos."})}
});
app.patch("/api/admin/pharmacy/citizen-requests/:requestId/review",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const d=z.object({status:z.enum(["IN_REVIEW","WAITING_DOCUMENTS","REJECTED"]),reviewNotes:z.string().trim().min(5).max(500)}).parse(req.body);
  const current=await prisma.pharmacyCitizenRequest.findUnique({where:{id:req.params.requestId},select:{id:true,pharmacyLocationId:true,status:true}});
  if(!current)return res.status(404).json({error:"Pedido não encontrado."});
  if(!await requirePharmacyPermission(req,res,current.pharmacyLocationId,["TECHNICAL_REVIEW"]))return;
  if(!isCitizenRequestTransitionAllowed(current.status,d.status))return res.status(409).json({error:"Esta mudança de situação não é permitida a partir do estado atual do pedido."});
  const updated=await prisma.pharmacyCitizenRequest.updateMany({where:{id:current.id,status:current.status},data:{status:d.status,reviewNotes:d.reviewNotes,reviewedById:req.user.id,reviewedAt:new Date()}});
  if(updated.count!==1)return res.status(409).json({error:"O pedido foi atualizado por outro profissional. Atualize a fila."});
  await log(req.user.id,"PHARMACY_CITIZEN_REQUEST_REVIEWED","PharmacyCitizenRequest",current.id);
  res.json({message:"Análise do pedido registrada.",status:d.status});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível registrar a análise do pedido."})}
});
app.get("/api/admin/pharmacy/locations/:locationId/reservations",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  if(!await requirePharmacyPermission(req,res,req.params.locationId,["TECHNICAL_REVIEW","DISPENSE"]))return;
  const now=new Date();
  await prisma.$transaction(async tx=>{
   const expired=await tx.medicationReservation.findMany({where:{pharmacyLocationId:req.params.locationId,status:"ACTIVE",expiresAt:{lte:now}},select:{id:true,batchId:true,quantity:true}});
   if(expired.length){
    await tx.medicationReservation.updateMany({where:{id:{in:expired.map(x=>x.id)},status:"ACTIVE"},data:{status:"EXPIRED",releasedAt:now,releaseReason:"Prazo de reserva encerrado."}});
    await tx.stockMovement.createMany({data:expired.map(x=>({batchId:x.batchId,pharmacyLocationId:req.params.locationId,movementType:"RESERVATION_RELEASE",quantity:x.quantity,referenceType:"RESERVATION",referenceId:x.id,reason:"Reserva expirada; quantidade liberada.",actorId:req.user.id}))});
   }
  },{isolationLevel:"Serializable",maxWait:10000,timeout:20000});
  const reservations=await prisma.medicationReservation.findMany({where:{pharmacyLocationId:req.params.locationId},include:{patientRecord:{select:{id:true,name:true,birthDate:true,cpfLast4:true,susLast4:true}},batch:{include:{medication:{select:{id:true,name:true,activeIngredient:true,concentration:true,unitOfMeasure:true,requiresPrescription:true}}}},createdBy:{select:{id:true,name:true}},dispensation:true},orderBy:[{status:"asc"},{createdAt:"desc"}],take:100});
  res.json({reservations});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível consultar as reservas."})}
});
app.post("/api/admin/pharmacy/locations/:locationId/reservations",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  if(!await requirePharmacyPermission(req,res,req.params.locationId,["TECHNICAL_REVIEW"]))return;
  const d=z.object({patientRecordId:z.string().uuid(),batchId:z.string().uuid(),quantity:z.number().int().positive().max(100000),program:z.enum(["MUNICIPAL_BASIC","CEAF","CONTROLLED","OTHER"]),prescriptionReference:z.string().trim().min(2).max(160).optional().nullable(),documentsConfirmed:z.literal(true),confirmedDocuments:z.array(z.string().trim().min(2).max(120)).max(30).default([]),notes:z.string().trim().max(500).optional().nullable(),citizenRequestId:z.string().uuid().optional().nullable()}).parse(req.body);
  const now=new Date(),today=new Date(now);today.setUTCHours(0,0,0,0);
  const reservation=await prisma.$transaction(async tx=>{
   const citizenRequest=d.citizenRequestId?await tx.pharmacyCitizenRequest.findUnique({where:{id:d.citizenRequestId}}):null;
   if(d.citizenRequestId&&!citizenRequest)throw Object.assign(new Error("Pedido do cidadão não encontrado."),{status:404});
   const [location,batch,patient]=await Promise.all([
    tx.pharmacyLocation.findUnique({where:{id:req.params.locationId},select:{id:true,municipality:true,active:true,habilitationStatus:true,habilitatedFrom:true,habilitatedUntil:true,healthUnitId:true,healthUnit:{select:{active:true}}}}),
    tx.medicationBatch.findFirst({where:{id:d.batchId,pharmacyLocationId:req.params.locationId},include:{medication:{select:{id:true,name:true,active:true,requiresPrescription:true,classification:true,controlledCategory:true}}}}),
    tx.patientRecord.findUnique({where:{id:d.patientRecordId},select:{id:true,municipality:true,referenceHealthUnit:{select:{municipality:true}}}})
   ]);
   if(!location||!location.active||location.habilitationStatus!=="ACTIVE"||(location.habilitatedFrom&&location.habilitatedFrom>now)||(location.habilitatedUntil&&location.habilitatedUntil<=now)||(location.healthUnitId&&!location.healthUnit?.active))throw Object.assign(new Error("Farmácia inativa ou fora da vigência de habilitação."),{status:409});
   if(!batch||batch.status!=="AVAILABLE"||batch.expiresAt<=today||!batch.medication.active)throw Object.assign(new Error("Lote indisponível, vencido ou medicamento inativo."),{status:409});
   if(citizenRequest&&batch.medicationId!==citizenRequest.medicationId)throw Object.assign(new Error("O lote selecionado não corresponde ao medicamento solicitado pelo cidadão."),{status:409});
   if(!patient||(patient.municipality!==location.municipality&&patient.referenceHealthUnit?.municipality!==location.municipality))throw Object.assign(new Error("Cidadão não pertence ao município atendido por esta farmácia."),{status:404});
    if(citizenRequest&&!citizenRequestMatchesReservation(citizenRequest,{pharmacyLocationId:location.id,patientRecordId:patient.id,medicationId:batch?.medicationId,program:d.program,quantity:d.quantity}))throw Object.assign(new Error("O pedido do cidadão não está em análise ou os dados da reserva não correspondem à solicitação."),{status:409});
   if(batch.medication.requiresPrescription&&!d.prescriptionReference)throw Object.assign(new Error("Informe a referência da receita antes de reservar este medicamento."),{status:400});
   if(batch.medication.classification==="SPECIALIZED"&&d.program!=="CEAF")throw Object.assign(new Error("Medicamento especializado exige o programa CEAF."),{status:400});
   if(batch.medication.classification==="CONTROLLED"&&d.program!=="CONTROLLED")throw Object.assign(new Error("Medicamento controlado exige o programa CONTROLLED."),{status:400});
   const rule=await tx.pharmacyMedicationRule.findFirst({where:{medicationId:batch.medicationId,pharmacyLocationId:location.id,program:d.program,enabled:true,AND:[{OR:[{validFrom:null},{validFrom:{lte:now}}]},{OR:[{validUntil:null},{validUntil:{gt:now}}]}]},select:{id:true,reservationHours:true,requiredDocuments:true}});
   if(!rule)throw Object.assign(new Error("Não existe regra vigente para este medicamento e programa nesta farmácia."),{status:409});
   const missingDocuments=missingRequiredDocuments(rule.requiredDocuments,d.confirmedDocuments);
   if(missingDocuments.length)throw Object.assign(new Error("Confirme os documentos obrigatórios: "+missingDocuments.join(", ")),{status:400});
   const reserved=await tx.medicationReservation.aggregate({where:{batchId:batch.id,status:"ACTIVE",expiresAt:{gt:now}},_sum:{quantity:true}});
   const available=batch.quantityOnHand-(batch.quantityQuarantined||0)-(reserved._sum.quantity||0);
   if(available<d.quantity)throw Object.assign(new Error("Saldo disponível insuficiente. O estoque físico inclui quantidades já reservadas."),{status:409});
   const expiresAt=reservationExpiresAtForBatch(now,rule.reservationHours,batch.expiresAt);
   const created=await tx.medicationReservation.create({data:{pharmacyLocationId:location.id,patientRecordId:patient.id,batchId:batch.id,quantity:d.quantity,program:d.program,prescriptionReference:d.prescriptionReference||null,confirmedDocuments:d.confirmedDocuments,notes:d.notes||null,createdById:req.user.id,expiresAt},include:{patientRecord:{select:{id:true,name:true}},batch:{include:{medication:{select:{name:true,concentration:true}}}}}});
   await tx.stockMovement.create({data:{batchId:batch.id,pharmacyLocationId:location.id,movementType:"RESERVATION_HOLD",quantity:d.quantity,referenceType:"RESERVATION",referenceId:created.id,documentReference:d.prescriptionReference||null,reason:"Reserva criada após conferência técnica e documental.",actorId:req.user.id}});
   if(citizenRequest)await tx.pharmacyCitizenRequest.update({where:{id:citizenRequest.id},data:{status:"APPROVED",reviewNotes:"Pedido aprovado e convertido em reserva de estoque.",reviewedById:req.user.id,reviewedAt:now}});
   return created;
  },{isolationLevel:"Serializable",maxWait:10000,timeout:20000});
  await log(req.user.id,"PHARMACY_RESERVATION_CREATED","MedicationReservation",reservation.id);
  res.status(201).json({reservation,message:"Reserva criada. O saldo físico não foi reduzido; a quantidade ficou comprometida até a retirada ou o vencimento do prazo."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:e.code==="P2034"?"O estoque foi atualizado simultaneamente. Atualize a tela e tente novamente.":validationMessage(e)||"Não foi possível criar a reserva."})}
});
app.post("/api/admin/pharmacy/reservations/:reservationId/release",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const d=z.object({reason:z.string().trim().min(5).max(500)}).parse(req.body);
  const current=await prisma.medicationReservation.findUnique({where:{id:req.params.reservationId},select:{pharmacyLocationId:true}});
  if(!current)return res.status(404).json({error:"Reserva não encontrada."});
  if(!await requirePharmacyPermission(req,res,current.pharmacyLocationId,["TECHNICAL_REVIEW"]))return;
  const now=new Date();
  const result=await prisma.$transaction(async tx=>{
   const reservation=await tx.medicationReservation.findUnique({where:{id:req.params.reservationId}});
   if(!reservation||reservation.status!=="ACTIVE")throw Object.assign(new Error("Esta reserva não está mais ativa."),{status:409});
   const expired=reservation.expiresAt<=now;
   const updated=await tx.medicationReservation.update({where:{id:reservation.id},data:{status:expired?"EXPIRED":"RELEASED",releasedAt:now,releasedById:req.user.id,releaseReason:d.reason}});
   await tx.stockMovement.create({data:{batchId:reservation.batchId,pharmacyLocationId:reservation.pharmacyLocationId,movementType:"RESERVATION_RELEASE",quantity:reservation.quantity,referenceType:"RESERVATION",referenceId:reservation.id,reason:d.reason,actorId:req.user.id}});
   return updated;
  },{isolationLevel:"Serializable",maxWait:10000,timeout:20000});
  await log(req.user.id,"PHARMACY_RESERVATION_RELEASED","MedicationReservation",result.id);
  res.json({reservation:result,message:"Reserva encerrada e quantidade liberada. O saldo físico permanece inalterado."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível liberar a reserva."})}
});
app.post("/api/admin/pharmacy/reservations/:reservationId/dispense",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  const d=z.object({identityConfirmed:z.literal(true),documentsConfirmed:z.literal(true),documentReference:z.string().trim().min(2).max(160).optional().nullable(),notes:z.string().trim().max(500).optional().nullable()}).parse(req.body);
  const current=await prisma.medicationReservation.findUnique({where:{id:req.params.reservationId},select:{pharmacyLocationId:true}});
  if(!current)return res.status(404).json({error:"Reserva não encontrada."});
  if(!await requirePharmacyPermission(req,res,current.pharmacyLocationId,["DISPENSE"]))return;
  const now=new Date(),today=new Date(now);today.setUTCHours(0,0,0,0);
  const dispensation=await prisma.$transaction(async tx=>{
   const reservation=await tx.medicationReservation.findUnique({where:{id:req.params.reservationId},include:{batch:{include:{medication:{select:{name:true,requiresPrescription:true,active:true}}}},patientRecord:{select:{id:true,municipality:true,referenceHealthUnit:{select:{municipality:true}}}}}});
   if(!reservation||reservation.status!=="ACTIVE"||reservation.expiresAt<=now)throw Object.assign(new Error("Reserva inexistente, encerrada ou expirada. Atualize a fila de reservas."),{status:409});
   const location=await tx.pharmacyLocation.findUnique({where:{id:reservation.pharmacyLocationId},select:{id:true,municipality:true,active:true,habilitationStatus:true,habilitatedFrom:true,habilitatedUntil:true,healthUnitId:true,healthUnit:{select:{active:true}}}});
   const municipality=reservation.patientRecord?.municipality||reservation.patientRecord?.referenceHealthUnit?.municipality;
   if(!isPharmacyLocationEligible(location,municipality,now))throw Object.assign(new Error("A farmácia não está ativa ou habilitada para dispensar neste momento. A reserva foi preservada e a entrega não foi registrada."),{status:409});
   if(reservation.batch.status!=="AVAILABLE"||reservation.batch.expiresAt<=today||!reservation.batch.medication.active)throw Object.assign(new Error("O lote está bloqueado, vencido ou o medicamento foi inativado e não pode ser dispensado."),{status:409});
   const rule=await tx.pharmacyMedicationRule.findFirst({where:{medicationId:reservation.batch.medicationId,pharmacyLocationId:reservation.pharmacyLocationId,program:reservation.program,enabled:true,AND:[{OR:[{validFrom:null},{validFrom:{lte:now}}]},{OR:[{validUntil:null},{validUntil:{gt:now}}]}]},select:{requiredDocuments:true}});
   if(!rule)throw Object.assign(new Error("A regra de atendimento foi suspensa ou expirou; a dispensação foi bloqueada."),{status:409});
   const missingDocuments=missingRequiredDocuments(rule.requiredDocuments,reservation.confirmedDocuments);
   if(missingDocuments.length)throw Object.assign(new Error("A reserva não possui confirmação dos documentos obrigatórios atuais."),{status:409});
   const doc=d.documentReference||reservation.prescriptionReference;
   if(reservation.batch.medication.requiresPrescription&&!doc)throw Object.assign(new Error("A referência da receita é obrigatória para concluir a dispensação."),{status:400});
   const changed=await tx.medicationBatch.updateMany({where:{id:reservation.batchId,pharmacyLocationId:reservation.pharmacyLocationId,quantityOnHand:{gte:reservation.quantity},status:"AVAILABLE",expiresAt:{gt:today}},data:{quantityOnHand:{decrement:reservation.quantity}}});
   if(changed.count!==1)throw Object.assign(new Error("Saldo físico insuficiente ou lote indisponível. A entrega não foi registrada."),{status:409});
   const batch=await tx.medicationBatch.findUnique({where:{id:reservation.batchId},select:{quantityOnHand:true}});
   if(batch.quantityOnHand===0)await tx.medicationBatch.update({where:{id:reservation.batchId},data:{status:"DEPLETED"}});
   const record=await tx.dispensation.create({data:{reservationId:reservation.id,pharmacyLocationId:reservation.pharmacyLocationId,patientRecordId:reservation.patientRecordId,batchId:reservation.batchId,quantity:reservation.quantity,documentReference:doc||null,dispensedById:req.user.id,notes:d.notes||null}});
   await tx.medicationReservation.update({where:{id:reservation.id},data:{status:"DISPENSED",dispensedAt:now}});
   await tx.stockMovement.create({data:{batchId:reservation.batchId,pharmacyLocationId:reservation.pharmacyLocationId,movementType:"DISPENSE",quantity:reservation.quantity,referenceType:"DISPENSATION",referenceId:record.id,documentReference:doc||null,reason:"Entrega confirmada presencialmente ao cidadão.",actorId:req.user.id}});
   return record;
  },{isolationLevel:"Serializable",maxWait:10000,timeout:20000});
  await log(req.user.id,"PHARMACY_MEDICATION_DISPENSED","Dispensation",dispensation.id);
  res.status(201).json({dispensation,message:"Entrega confirmada e baixa física registrada no lote."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:e.code==="P2034"?"O estoque foi atualizado simultaneamente. Atualize a tela e tente novamente.":validationMessage(e)||"Não foi possível concluir a dispensação."})}
});
app.get("/api/admin/pharmacy/locations/:locationId/stock",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  if(!await requirePharmacyPermission(req,res,req.params.locationId,["REPORT_VIEW","STOCK_RECEIVE","INVENTORY_COUNT","STOCK_ADJUST_REQUEST","STOCK_ADJUST_APPROVE","STOCK_TRANSFER_REQUEST","STOCK_TRANSFER_APPROVE","STOCK_TRANSFER_RECEIVE"]))return;
  const location=await prisma.pharmacyLocation.findUnique({where:{id:req.params.locationId},select:{id:true,name:true,active:true,habilitationStatus:true}});
  if(!location)return res.status(404).json({error:"Farmácia não encontrada."});
  const batches=await prisma.medicationBatch.findMany({
   where:{pharmacyLocationId:location.id},
   include:{medication:{select:{id:true,code:true,name:true,activeIngredient:true,concentration:true,unitOfMeasure:true}}},
   orderBy:[{expiresAt:"asc"},{medication:{name:"asc"}}]
  });
  const now=new Date(),today=new Date(now);today.setUTCHours(0,0,0,0);
  const reservedRows=await prisma.medicationReservation.groupBy({by:["batchId"],where:{pharmacyLocationId:location.id,status:"ACTIVE",expiresAt:{gt:now}},_sum:{quantity:true}});
  const reservedByBatch=new Map(reservedRows.map(x=>[x.batchId,x._sum.quantity||0]));
  const enriched=batches.map(b=>({...b,reservedQuantity:reservedByBatch.get(b.id)||0,availableQuantity:calculateAvailableQuantity(b.quantityOnHand,reservedByBatch.get(b.id)||0,b.status,b.expiresAt,today,b.quantityQuarantined||0)}));
  const summary=enriched.reduce((acc,b)=>{
   const expired=b.expiresAt<=today||b.status==="EXPIRED";
   if(expired)acc.expiredLots++;
   else if(b.status==="AVAILABLE"){acc.physicalUnits+=b.quantityOnHand;acc.reservedUnits+=b.reservedQuantity;acc.availableUnits+=b.availableQuantity;}
   if(b.status==="QUARANTINE"||b.status==="BLOCKED"||b.status==="RECALLED")acc.blockedUnits+=b.quantityQuarantined||0;
    if(b.status==="QUARANTINE"||b.status==="BLOCKED"||b.status==="RECALLED")acc.blockedUnits+=b.quantityOnHand-(b.quantityQuarantined||0);
   if(!expired&&b.status==="AVAILABLE"&&b.quantityOnHand===0)acc.depletedLots++;
   return acc;
  },{physicalUnits:0,reservedUnits:0,availableUnits:0,blockedUnits:0,expiredLots:0,depletedLots:0});
  res.json({location,batches:enriched,summary,message:"Saldo disponível = saldo físico menos reservas ativas e quantidades em quarentena. A reserva não reduz o saldo físico."});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível consultar o estoque por lote."})}
});
app.post("/api/admin/pharmacy/locations/:locationId/stock/receipts",auth(),roles("ADMIN","PHARMACIST"),async(req,res)=>{
 try{
  if(!await requirePharmacyPermission(req,res,req.params.locationId,["STOCK_RECEIVE"]))return;
  const d=z.object({
   medicationId:z.string().uuid(),
   manufacturer:z.string().trim().min(2).max(160),
   batchNumber:z.string().trim().min(1).max(100),
   manufacturedAt:z.coerce.date().optional().nullable(),
   expiresAt:z.coerce.date(),
   quantity:z.number().int().positive().max(1000000),
   documentReference:z.string().trim().min(2).max(160),
   reason:z.string().trim().max(500).optional().default("")
  }).parse(req.body);
  const today=new Date();today.setUTCHours(0,0,0,0);
  const expiry=new Date(d.expiresAt);expiry.setUTCHours(0,0,0,0);
  const manufactured=d.manufacturedAt?new Date(d.manufacturedAt):null;
  if(expiry<=today)return res.status(400).json({error:"Não é permitido receber lote vencido ou com validade de hoje."});
  if(manufactured&&manufactured>expiry)return res.status(400).json({error:"A data de fabricação não pode ser posterior à validade."});
  const result=await prisma.$transaction(async tx=>{
   const location=await tx.pharmacyLocation.findUnique({where:{id:req.params.locationId},select:{id:true,active:true,habilitationStatus:true,habilitatedUntil:true,healthUnitId:true,healthUnit:{select:{active:true}}}});
   if(!location)throw Object.assign(new Error("Farmácia não encontrada."),{status:404});
   if(!location.active||location.habilitationStatus!=="ACTIVE"||(location.habilitatedUntil&&location.habilitatedUntil<=new Date())||(location.healthUnitId&&!location.healthUnit?.active))throw Object.assign(new Error("A farmácia precisa estar habilitada e vigente para receber estoque."),{status:409});
   const medication=await tx.medication.findUnique({where:{id:d.medicationId},select:{id:true,active:true}});
   if(!medication?.active)throw Object.assign(new Error("Medicamento não encontrado ou inativo."),{status:409});
   const rule=await tx.pharmacyMedicationRule.findFirst({where:{medicationId:d.medicationId,pharmacyLocationId:location.id,enabled:true,validFrom:{lte:new Date()},OR:[{validUntil:null},{validUntil:{gt:new Date()}}]},select:{id:true}});
   if(!rule)throw Object.assign(new Error("O medicamento não possui regra de atendimento vigente nesta farmácia."),{status:409});
   const unique={medicationId_pharmacyLocationId_manufacturer_batchNumber:{medicationId:d.medicationId,pharmacyLocationId:location.id,manufacturer:d.manufacturer,batchNumber:d.batchNumber}};
   const existing=await tx.medicationBatch.findUnique({where:unique});
   if(existing&&existing.expiresAt.getTime()!==expiry.getTime())throw Object.assign(new Error("O mesmo lote já está cadastrado com outra validade. Confira a identificação antes de receber."),{status:409});
   if(existing&&["QUARANTINE","BLOCKED","RECALLED","EXPIRED"].includes(existing.status))throw Object.assign(new Error("Este lote está bloqueado. Não é permitido acrescentar saldo."),{status:409});
   const batch=existing
    ? await tx.medicationBatch.update({where:{id:existing.id},data:{quantityReceived:{increment:d.quantity},quantityOnHand:{increment:d.quantity},status:"AVAILABLE"}})
    : await tx.medicationBatch.create({data:{medicationId:d.medicationId,pharmacyLocationId:location.id,manufacturer:d.manufacturer,batchNumber:d.batchNumber,manufacturedAt:manufactured,expiresAt:expiry,sourceDocumentReference:d.documentReference,quantityReceived:d.quantity,quantityOnHand:d.quantity,receivedById:req.user.id}});
   const movement=await tx.stockMovement.create({data:{batchId:batch.id,pharmacyLocationId:location.id,movementType:"RECEIPT",quantity:d.quantity,documentReference:d.documentReference,reason:d.reason||"Recebimento conferido",actorId:req.user.id}});
   return {batch,movement};
  },{maxWait:10000,timeout:15000});
  await log(req.user.id,"PHARMACY_STOCK_RECEIVED","MedicationBatch",result.batch.id);
  res.status(201).json({batch:result.batch,movement:result.movement,message:"Entrada registrada. O saldo físico foi atualizado com o movimento; a quantidade disponível para dispensação considera habilitação, validade, bloqueios e reservas ativas."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:e.code==="P2002"?"Conflito ao registrar o lote. Atualize o estoque e tente novamente.":validationMessage(e)||"Não foi possível registrar a entrada do lote."})}
});


async function hasPharmacyPermission(user,locationId,permissions,mfaVerified=false){
 if(user.role==="ADMIN")return isPharmacyPermissionValid({user,mfaVerified});
 const now=new Date();
 const location=await prisma.pharmacyLocation.findUnique({where:{id:locationId},select:{id:true,active:true,habilitationStatus:true,habilitatedFrom:true,habilitatedUntil:true,healthUnitId:true,healthUnit:{select:{active:true}}}});
 if(!location)return false;
 let linkedToUnit=true;
 if(location.healthUnitId){
  const linked=await prisma.healthUnitStaff.findUnique({where:{healthUnitId_userId:{healthUnitId:location.healthUnitId,userId:user.id}},select:{id:true}});
  linkedToUnit=Boolean(linked);
 }
 const permission=await prisma.pharmacyStaffPermission.findFirst({where:{userId:user.id,pharmacyLocationId:location.id,permission:{in:permissions},revokedAt:null,validFrom:{lte:now},OR:[{validUntil:null},{validUntil:{gt:now}}]},select:{permission:true,revokedAt:true,validFrom:true,validUntil:true}});
 return isPharmacyPermissionValid({user,location,linkedToUnit,permission,permissions,mfaVerified,now});
}
async function requirePharmacyPermission(req,res,locationId,permissions){
 if(await hasPharmacyPermission(req.user,locationId,permissions,req.authClaims?.mfa===true))return true;
 res.status(403).json({error:"Você não possui permissão vigente para esta operação nesta farmácia. Confirme também o vínculo à unidade e a autenticação em duas etapas."});
 return false;
}

const receptionUnitAccess=async(user,unitId)=>{if(user.role==="ADMIN")return true;return Boolean(await prisma.healthUnitStaff.findUnique({where:{healthUnitId_userId:{healthUnitId:unitId,userId:user.id}}}));};
app.get("/api/coordinator/overview",auth(),roles("COORDINATOR"),async(req,res)=>{
 try{
  const memberships=await prisma.healthUnitStaff.findMany({
   where:{userId:req.user.id},
   include:{healthUnit:{select:{
    id:true,name:true,municipality:true,active:true,
    operatingHours:{where:{active:true},select:{id:true}},
    doctors:{select:{doctor:{select:{id:true,active:true}}}},
    staffMembers:{select:{user:{select:{id:true,role:true,active:true,twoFactorOn:true}}}}
   }}}
  });
  const units=memberships.map(item=>item.healthUnit);
  const unitIds=units.map(unit=>unit.id);
  if(!unitIds.length)return res.json({date:saoPauloDate(),units:[],totals:{activeUnits:0,professionals:0,doctors:0,pendingTwoFactor:0,pendingRequests:0},appointments:{},checkIns:{},encounters:{}});
  const today=saoPauloDate();
  const nextDate=new Date(today+"T00:00:00.000Z");nextDate.setUTCDate(nextDate.getUTCDate()+1);
  const dayStart=new Date(today+"T03:00:00.000Z");
  const dayEnd=new Date(nextDate.toISOString().slice(0,10)+"T03:00:00.000Z");
  const serviceDate=new Date(today+"T00:00:00.000Z");
  const [appointmentGroups,checkInGroups,encounterGroups,requestGroups]=await Promise.all([
   prisma.appointment.groupBy({by:["status"],where:{startsAt:{gte:dayStart,lt:dayEnd},OR:[
    {periodSchedule:{is:{healthUnitId:{in:unitIds}}}},
    {slot:{is:{healthUnitId:{in:unitIds}}}}
   ]},_count:{_all:true}}),
   prisma.receptionCheckIn.groupBy({by:["status"],where:{healthUnitId:{in:unitIds},serviceDate},_count:{_all:true}}),
   prisma.inPersonEncounter.groupBy({by:["status"],where:{healthUnitId:{in:unitIds},arrivalAt:{gte:dayStart,lt:dayEnd}},_count:{_all:true}}),
   prisma.serviceRequest.groupBy({by:["status"],where:{healthUnitId:{in:unitIds},status:{in:["RECEIVED","IN_REVIEW","AWAITING_PATIENT","REFERRED","PROPOSAL_SENT"]}},_count:{_all:true}})
  ]);
  const countMap=rows=>Object.fromEntries(rows.map(row=>[row.status,row._count._all]));
  const appointmentCounts=countMap(appointmentGroups),checkInCounts=countMap(checkInGroups),encounterCounts=countMap(encounterGroups),requestCounts=countMap(requestGroups);
  const activePeople=new Map();
  const unitSummaries=units.map(unit=>{
   const staff=unit.staffMembers.map(item=>item.user).filter(person=>person.active);
   staff.forEach(person=>activePeople.set(person.id,person));
   const activeDoctors=unit.doctors.filter(item=>item.doctor.active).length;
   return {id:unit.id,name:unit.name,municipality:unit.municipality,active:unit.active,activeHours:unit.operatingHours.length,activeDoctors,activeStaff:staff.length,pendingTwoFactor:staff.filter(person=>!person.twoFactorOn).length};
  });
  const people=[...activePeople.values()];
  res.json({
   date:today,units:unitSummaries,
   totals:{
    activeUnits:unitSummaries.filter(unit=>unit.active).length,
    professionals:people.length,
    doctors:people.filter(person=>person.role==="DOCTOR").length,
    pendingTwoFactor:people.filter(person=>!person.twoFactorOn).length,
    pendingRequests:Object.values(requestCounts).reduce((sum,count)=>sum+count,0)
   },
   appointments:appointmentCounts,checkIns:checkInCounts,encounters:encounterCounts
  });
 }catch(error){logError(error,req);res.status(500).json({error:"Não foi possível carregar os indicadores das unidades vinculadas."})}
});


async function receptionUnitIsOpenNow(unitId,now=new Date()){
 const date=saoPauloDate(now),time=localTime(now);
 const unit=await prisma.healthUnit.findUnique({where:{id:unitId},select:{active:true,municipality:true}});
 if(!unit?.active)return false;
 const weekday=new Date(date+"T00:00:00.000Z").getUTCDay();
 const closure=await prisma.healthUnitClosure.findFirst({where:{date:new Date(date+"T00:00:00.000Z"),OR:[{healthUnitId:unitId},{municipality:unit.municipality},{healthUnitId:null,municipality:null}]},select:{id:true}});
 if(closure)return false;
 const hours=await prisma.healthUnitOperatingHour.findMany({where:{healthUnitId:unitId,weekday,active:true},select:{startsAtTime:true,endsAtTime:true}});
 return hours.some(h=>time>=h.startsAtTime&&time<h.endsAtTime);
}
const receptionEncounterPatientSelect={id:true,name:true,cpfLast4:true,susLast4:true};
app.get("/api/reception/units",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{
 try{
  const where=req.user.role==="ADMIN"?{active:true}:{active:true,staffMembers:{some:{userId:req.user.id}}};
  const units=await prisma.healthUnit.findMany({where,select:{id:true,name:true,municipality:true,address:true},orderBy:[{municipality:"asc"},{name:"asc"}]});
  res.json({units});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar as unidades vinculadas."})}
});
app.post("/api/reception/encounters",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{
 try{
  const d=z.object({
   unitId:z.string().uuid(),patientRecordId:z.string().uuid(),
   serviceType:z.enum(["CONSULTATION","VACCINATION","OTHER"]),
   reason:z.string().trim().min(3).max(1000)
  }).parse(req.body);
  if(!await receptionUnitAccess(req.user,d.unitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
  if(!await receptionUnitIsOpenNow(d.unitId))return res.status(403).json({error:"A unidade está fora do horário de atendimento ou fechada nesta data."});
  const patient=await prisma.patientRecord.findUnique({where:{id:d.patientRecordId},select:{id:true}});
  if(!patient)return res.status(404).json({error:"Cadastro do cidadão não encontrado."});
  const encounter=await prisma.$transaction(async tx=>{
   const created=await tx.inPersonEncounter.create({data:{
    patientRecordId:d.patientRecordId,healthUnitId:d.unitId,serviceType:d.serviceType,
    reason:d.reason,status:"WAITING",triageDecision:"PENDING",checkedInById:req.user.id
   },include:{patientRecord:{select:receptionEncounterPatientSelect},healthUnit:{select:{id:true,name:true}}}});
   await tx.encounterEvent.create({data:{encounterId:created.id,actorId:req.user.id,eventType:"CHECKED_IN",note:"Chegada registrada pela recepção."}});
   return created;
  },{maxWait:10000,timeout:15000});
  await log(req.user.id,"IN_PERSON_ENCOUNTER_CREATED","InPersonEncounter",encounter.id);
  res.status(201).json({encounter,message:"Chegada registrada. O cidadão entrou na fila da unidade."});
 }catch(e){logError(e,req);res.status(e.code==="P2003"?404:400).json({error:validationMessage(e)||"Não foi possível registrar a chegada."})}
});
app.get("/api/reception/encounters",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{
 try{
  const unitId=String(req.query.unitId||"");
  if(!z.string().uuid().safeParse(unitId).success)return res.status(400).json({error:"Selecione uma unidade válida."});
  if(!await receptionUnitAccess(req.user,unitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
  const serviceType=req.query.serviceType?String(req.query.serviceType):undefined;
  if(serviceType&&!["CONSULTATION","VACCINATION","OTHER"].includes(serviceType))return res.status(400).json({error:"Tipo de atendimento inválido."});
  const status=req.query.status?String(req.query.status):undefined;
  const allowedStatuses=["WAITING","TRIAGE_PENDING","TRIAGE_IN_PROGRESS","RETURNED_TO_RECEPTION","WAITING_FOR_SERVICE","IN_SERVICE"];
  if(status&&!allowedStatuses.includes(status))return res.status(400).json({error:"Situação de fila inválida."});
  const encounters=await prisma.inPersonEncounter.findMany({
   where:{healthUnitId:unitId, ...(serviceType?{serviceType}:{}), ...(status?{status}:{status:{in:allowedStatuses}})},
   orderBy:[{arrivalAt:"asc"}],take:100,
   select:{id:true,serviceType:true,status:true,triageDecision:true,reason:true,arrivalAt:true,
    patientRecord:{select:receptionEncounterPatientSelect},
    events:{orderBy:{createdAt:"desc"},take:1,select:{eventType:true,createdAt:true}}
   }
  });
  res.json({encounters});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar a fila de atendimento."})}
});


app.get("/api/nurse/units",auth(),roles("NURSE","ADMIN"),async(req,res)=>{
 try{
  const where=req.user.role==="ADMIN"?{active:true}:{active:true,staffMembers:{some:{userId:req.user.id}}};
  const units=await prisma.healthUnit.findMany({where,select:{id:true,name:true,municipality:true,address:true},orderBy:[{municipality:"asc"},{name:"asc"}]});
  res.json({units});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar as unidades vinculadas."})}
});

app.get("/api/nurse/vaccines",auth(),roles("NURSE"),async(req,res)=>{
 try{
  if(req.authClaims?.mfa!==true)return res.status(403).json({error:"Confirme sua autenticação em duas etapas para acessar o registro de vacinação."});
  const vaccines=await prisma.vaccine.findMany({where:{active:true},orderBy:{name:"asc"},select:{id:true,name:true,doses:true,targetGroup:true}});
  res.json({vaccines});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar o catálogo de vacinas."})}
});
app.get("/api/nurse/vaccination-queue",auth(),roles("NURSE"),async(req,res)=>{
 try{
  const unitId=String(req.query.unitId||"");
  if(!z.string().uuid().safeParse(unitId).success)return res.status(400).json({error:"Selecione uma unidade válida."});
  if(req.authClaims?.mfa!==true)return res.status(403).json({error:"Confirme sua autenticação em duas etapas para registrar aplicações."});
  if(!await nurseUnitAccess(req.user.id,unitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
  const encounters=await prisma.inPersonEncounter.findMany({
   where:{healthUnitId:unitId,serviceType:"VACCINATION",status:"WAITING_FOR_SERVICE",vaccinationRecord:null},
   orderBy:{arrivalAt:"asc"},take:100,
   select:{id:true,reason:true,arrivalAt:true,patientRecord:{select:{id:true,name:true,birthDate:true}}}
  });
  res.json({encounters});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar a fila de vacinação."})}
});
app.post("/api/nurse/encounters/:id/vaccination",auth(),roles("NURSE"),async(req,res)=>{
 try{
  if(req.authClaims?.mfa!==true)return res.status(403).json({error:"Confirme sua autenticação em duas etapas antes de registrar a aplicação."});
  const d=z.object({
   vaccineId:z.string().uuid(),dose:z.string().trim().min(1).max(80),
   batchNumber:z.string().trim().min(1).max(100),
   manufacturer:z.string().trim().max(160).optional().default(""),
   administeredAt:z.string().datetime(),
   administrationSite:z.string().trim().max(120).optional().default(""),
   notes:z.string().trim().max(1000).optional().default("")
  }).parse(req.body);
  const administeredAt=new Date(d.administeredAt);
  if(Number.isNaN(administeredAt.getTime())||administeredAt.getTime()>Date.now())return res.status(400).json({error:"A data e hora da aplicação não podem estar no futuro."});
  const current=await prisma.inPersonEncounter.findUnique({where:{id:req.params.id},select:{id:true,healthUnitId:true,patientRecordId:true,serviceType:true,status:true,arrivalAt:true}});
  if(!current)return res.status(404).json({error:"Atendimento de vacinação não encontrado."});
  if(administeredAt<current.arrivalAt)return res.status(400).json({error:"A data da aplicação não pode ser anterior à chegada registrada na unidade."});
  if(!await nurseUnitAccess(req.user.id,current.healthUnitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
  if(current.serviceType!=="VACCINATION"||current.status!=="WAITING_FOR_SERVICE")return res.status(409).json({error:"Este atendimento não está liberado para aplicação da vacina."});
  const vaccine=await prisma.vaccine.findFirst({where:{id:d.vaccineId,active:true},select:{id:true}});
  if(!vaccine)return res.status(404).json({error:"Vacina não encontrada ou inativa no catálogo."});
  const record=await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT "id" FROM "InPersonEncounter" WHERE "id"=${current.id} FOR UPDATE`;
   const fresh=await tx.inPersonEncounter.findUnique({where:{id:current.id},select:{status:true,serviceType:true,vaccinationRecord:{select:{id:true}}}});
   if(!fresh||fresh.serviceType!=="VACCINATION"||fresh.status!=="WAITING_FOR_SERVICE"||fresh.vaccinationRecord)throw Object.assign(new Error("Este atendimento já foi concluído ou está sendo tratado por outro profissional."),{status:409});
   const created=await tx.vaccinationRecord.create({data:{
    patientRecordId:current.patientRecordId,vaccineId:d.vaccineId,healthUnitId:current.healthUnitId,
    encounterId:current.id,administeredById:req.user.id,administeredAt,dose:d.dose,
    batchNumber:d.batchNumber,manufacturer:d.manufacturer||null,
    administrationSite:d.administrationSite||null,notes:d.notes||null
   },include:{vaccine:{select:{name:true}},healthUnit:{select:{name:true}},administeredBy:{select:{name:true}}}});
   await tx.inPersonEncounter.update({where:{id:current.id},data:{status:"COMPLETED",completedAt:new Date(),completedById:req.user.id}});
   await tx.encounterEvent.create({data:{encounterId:current.id,actorId:req.user.id,eventType:"VACCINATION_ADMINISTERED",note:"Aplicação registrada no histórico individual de vacinação."}});
   await tx.auditEvent.create({data:{actorId:req.user.id,action:"VACCINATION_ADMINISTERED",entity:"VaccinationRecord",entityId:created.id}});
   return created;
  },{maxWait:10000,timeout:15000});
  res.status(201).json({vaccination:record,message:"Aplicação registrada no histórico vacinal. Atendimento concluído."});
 }catch(e){logError(e,req);res.status(e.status||(e.code==="P2002"?409:400)).json({error:e.status?e.message:validationMessage(e)||"Não foi possível registrar a aplicação."})}
});
app.get("/api/nurse/encounters",auth(),roles("NURSE","ADMIN"),async(req,res)=>{
 try{
  const unitId=String(req.query.unitId||"");
  if(!z.string().uuid().safeParse(unitId).success)return res.status(400).json({error:"Selecione uma unidade válida."});
  if(!await receptionUnitAccess(req.user,unitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
  const encounters=await prisma.inPersonEncounter.findMany({
   where:{healthUnitId:unitId,status:{in:["TRIAGE_PENDING","TRIAGE_IN_PROGRESS"]}},
   orderBy:[{arrivalAt:"asc"}],take:100,
   select:{id:true,status:true,reason:true,arrivalAt:true,serviceType:true,
    patientRecord:{select:{id:true,name:true,birthDate:true,cpfLast4:true,susLast4:true}},
    triageRecords:{orderBy:{version:"desc"},take:1,select:{version:true,status:true,symptoms:true,notes:true,systolicBp:true,diastolicBp:true,temperatureC:true,weightKg:true,heightCm:true,recordedAt:true,recordedBy:{select:{name:true}}}}
   }
  });
  res.json({encounters});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar a fila de triagem."})}
});

app.post("/api/nurse/encounters/:id/start",auth(),roles("NURSE","ADMIN"),async(req,res)=>{
 try{
  const current=await prisma.inPersonEncounter.findUnique({where:{id:req.params.id},select:{id:true,healthUnitId:true,status:true}});
  if(!current)return res.status(404).json({error:"Atendimento não encontrado."});
  if(!await receptionUnitAccess(req.user,current.healthUnitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
  if(!["TRIAGE_PENDING","TRIAGE_IN_PROGRESS"].includes(current.status))return res.status(409).json({error:"Este atendimento não está aguardando triagem."});
  if(current.status==="TRIAGE_PENDING"){
   await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT "id" FROM "InPersonEncounter" WHERE "id"=${current.id} FOR UPDATE`;
    const fresh=await tx.inPersonEncounter.findUnique({where:{id:current.id},select:{status:true}});
    if(fresh?.status!=="TRIAGE_PENDING")throw Object.assign(new Error("A situação deste atendimento foi alterada por outro profissional."),{status:409});
    await tx.inPersonEncounter.update({where:{id:current.id},data:{status:"TRIAGE_IN_PROGRESS"}});
    await tx.encounterEvent.create({data:{encounterId:current.id,actorId:req.user.id,eventType:"TRIAGE_STARTED",note:"Triagem iniciada pela enfermagem."}});
   },{maxWait:10000,timeout:15000});
   await log(req.user.id,"IN_PERSON_TRIAGE_STARTED","InPersonEncounter",current.id);
  }
  res.json({message:"Triagem iniciada. Registre os dados observados e conclua quando terminar."});
 }catch(e){logError(e,req);res.status(e.status||500).json({error:e.status?e.message:"Não foi possível iniciar a triagem."})}
});

app.post("/api/nurse/encounters/:id/triage",auth(),roles("NURSE","ADMIN"),async(req,res)=>{
 try{
  const d=z.object({
   symptoms:z.string().trim().max(1000).optional().default(""),
   notes:z.string().trim().max(2000).optional().default(""),
   systolicBp:z.number().int().min(50).max(300).optional(),
   diastolicBp:z.number().int().min(30).max(200).optional(),
   temperatureC:z.number().min(25).max(45).optional(),
   weightKg:z.number().positive().max(500).optional(),
   heightCm:z.number().positive().max(250).optional()
  }).superRefine((v,ctx)=>{
   if(!v.symptoms&&!v.notes&&v.systolicBp===undefined&&v.temperatureC===undefined&&v.weightKg===undefined&&v.heightCm===undefined){
    ctx.addIssue({code:"custom",message:"Registre ao menos um relato, observação ou sinal vital antes de concluir."});
   }
   if((v.systolicBp===undefined)!==(v.diastolicBp===undefined))ctx.addIssue({code:"custom",message:"Informe a pressão sistólica e diastólica juntas."});
   if(v.systolicBp!==undefined&&v.diastolicBp!==undefined&&v.systolicBp<=v.diastolicBp)ctx.addIssue({code:"custom",message:"Confira os valores da pressão arterial."});
  }).parse(req.body);
  const current=await prisma.inPersonEncounter.findUnique({where:{id:req.params.id},select:{id:true,healthUnitId:true,status:true}});
  if(!current)return res.status(404).json({error:"Atendimento não encontrado."});
  if(!await receptionUnitAccess(req.user,current.healthUnitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
  if(!["TRIAGE_PENDING","TRIAGE_IN_PROGRESS"].includes(current.status))return res.status(409).json({error:"Este atendimento não está disponível para conclusão da triagem."});
  const record=await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT "id" FROM "InPersonEncounter" WHERE "id"=${current.id} FOR UPDATE`;
   const fresh=await tx.inPersonEncounter.findUnique({where:{id:current.id},select:{status:true}});
   if(!fresh||!["TRIAGE_PENDING","TRIAGE_IN_PROGRESS"].includes(fresh.status))throw Object.assign(new Error("A situação deste atendimento foi alterada por outro profissional."),{status:409});
   const previous=await tx.triageRecord.findFirst({where:{encounterId:current.id},orderBy:{version:"desc"},select:{version:true}});
   const created=await tx.triageRecord.create({data:{
    encounterId:current.id,version:(previous?.version||0)+1,status:"COMPLETED",
    symptoms:d.symptoms||null,notes:d.notes||null,systolicBp:d.systolicBp,diastolicBp:d.diastolicBp,
    temperatureC:d.temperatureC,weightKg:d.weightKg,heightCm:d.heightCm,
    recordedById:req.user.id,completedAt:new Date()
   }});
   await tx.inPersonEncounter.update({where:{id:current.id},data:{status:"RETURNED_TO_RECEPTION",triageDecision:"REQUIRED"}});
   await tx.encounterEvent.create({data:{encounterId:current.id,actorId:req.user.id,eventType:"TRIAGE_COMPLETED",note:"Triagem registrada e devolvida à recepção."}});
   return created;
  },{maxWait:10000,timeout:15000});
  await log(req.user.id,"IN_PERSON_TRIAGE_COMPLETED","TriageRecord",record.id);
  res.status(201).json({message:"Triagem concluída. O atendimento retornou à fila da recepção."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:e.status?e.message:validationMessage(e)||"Não foi possível salvar a triagem."})}
});


const clinicalRecordSchema=z.object({
 complaintHistory:z.string().trim().min(3).max(4000),
 evaluation:z.string().trim().min(3).max(6000),
 diagnosis:z.string().trim().max(3000).optional().default(""),
 conduct:z.string().trim().min(3).max(6000),
 prescriptions:z.array(z.string().trim().min(1).max(1200)).max(30).optional().default([]),
 exams:z.array(z.string().trim().min(1).max(1200)).max(30).optional().default([]),
 referrals:z.array(z.string().trim().min(1).max(1200)).max(30).optional().default([])
});
async function doctorUnitAccess(doctorId,unitId){
 const [unit,assignment]=await Promise.all([
  prisma.healthUnit.findFirst({where:{id:unitId,active:true},select:{id:true}}),
  prisma.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:unitId,doctorId}},select:{id:true}})
 ]);
 return Boolean(unit&&assignment);
}
async function nurseUnitAccess(userId,unitId){
 const [unit,assignment]=await Promise.all([
  prisma.healthUnit.findFirst({where:{id:unitId,active:true},select:{id:true}}),
  prisma.healthUnitStaff.findUnique({where:{healthUnitId_userId:{healthUnitId:unitId,userId}},select:{id:true}})
 ]);
 return Boolean(unit&&assignment);
}

async function sendClinicalHistory(req,res,role){
 const patientRecordId=String(req.params.patientRecordId||"");
 const unitId=String(req.query.unitId||"");
 if(!z.string().uuid().safeParse(patientRecordId).success||!z.string().uuid().safeParse(unitId).success)
  return res.status(400).json({error:"Selecione um cidadão e uma unidade válidos."});
 if(req.authClaims?.mfa!==true)
  return res.status(403).json({error:"Confirme sua autenticação em duas etapas para consultar o prontuário."});
 const allowed=role==="DOCTOR"
  ?await doctorUnitAccess(req.user.id,unitId)
  :await nurseUnitAccess(req.user.id,unitId);
 if(!allowed)return res.status(403).json({error:"Você não está autorizado a consultar prontuários nesta unidade."});
 const unit=await prisma.healthUnit.findFirst({where:{id:unitId,active:true},select:{id:true,municipality:true}});
 if(!unit)return res.status(403).json({error:"A unidade selecionada não está ativa."});
 const municipalEncounter={encounters:{some:{healthUnit:{is:{municipality:unit.municipality}}}}};
 const municipalAppointment={portalUser:{is:{patientAppointments:{some:{receptionCheckIn:{is:{healthUnit:{is:{municipality:unit.municipality}}}}}}}}};
 const patientRecord=await prisma.patientRecord.findFirst({
  where:{id:patientRecordId,OR:[municipalEncounter,municipalAppointment]},
  select:{id:true}
 });
 if(!patientRecord)return res.status(404).json({error:"Não há histórico clínico disponível para este cidadão na rede municipal."});
 let records=[];
 if(role==="DOCTOR"){
  records=await prisma.clinicalRecord.findMany({
   where:{OR:[
    {encounter:{is:{patientRecordId,healthUnit:{is:{municipality:unit.municipality}}}}},
    {appointment:{is:{patient:{is:{patientRecord:{is:{id:patientRecordId}}}},receptionCheckIn:{is:{healthUnit:{is:{municipality:unit.municipality}}}}}}}
   ]},
   orderBy:[{signedAt:"desc"},{version:"desc"}],
   take:100,
   select:{
    id:true,version:true,complaintHistory:true,evaluation:true,diagnosis:true,conduct:true,
    prescriptions:true,exams:true,referrals:true,signedAt:true,
    doctor:{select:{name:true}},
    encounter:{select:{arrivalAt:true,healthUnit:{select:{name:true}}}},
    appointment:{select:{startsAt:true,unit:true,receptionCheckIn:{select:{healthUnit:{select:{name:true}}}}}}
   }
  });
 }
 const vaccinationRecords=await prisma.vaccinationRecord.findMany({
  where:{patientRecordId,healthUnit:{is:{municipality:unit.municipality}}},
  orderBy:{administeredAt:"desc"},take:100,
  select:{id:true,administeredAt:true,dose:true,batchNumber:true,manufacturer:true,administrationSite:true,notes:true,
   vaccine:{select:{name:true}},healthUnit:{select:{name:true}},administeredBy:{select:{name:true}}}
 });
 const triageRecords=await prisma.triageRecord.findMany({
  where:{status:"COMPLETED",encounter:{is:{patientRecordId,healthUnit:{is:{municipality:unit.municipality}}}}},
  orderBy:[{recordedAt:"desc"},{version:"desc"}],
  take:100,
  select:{
   id:true,version:true,symptoms:true,notes:true,systolicBp:true,diastolicBp:true,
   temperatureC:true,weightKg:true,heightCm:true,recordedAt:true,completedAt:true,
   recordedBy:{select:{name:true}},
   encounter:{select:{arrivalAt:true,healthUnit:{select:{name:true}},serviceType:true}}
  }
 });
 // A visualização só é liberada depois que a trilha de auditoria é gravada.
 await prisma.auditEvent.create({data:{
  actorId:req.user.id,
  action:role==="DOCTOR"?"CLINICAL_HISTORY_VIEWED":"NURSING_HISTORY_VIEWED",
  entity:"PatientRecord",entityId:patientRecordId
 }});
 return res.json({records,triageRecords,vaccinationRecords,scope:"MUNICIPAL_NETWORK"});
}
app.get("/api/doctor/patient-records/:patientRecordId/clinical-history",auth(),roles("DOCTOR"),async(req,res)=>{
 try{return await sendClinicalHistory(req,res,"DOCTOR")}
 catch(e){logError(e,req);return res.status(500).json({error:"Não foi possível consultar o histórico clínico."})}
});
app.get("/api/nurse/patient-records/:patientRecordId/clinical-history",auth(),roles("NURSE"),async(req,res)=>{
 try{return await sendClinicalHistory(req,res,"NURSE")}
 catch(e){logError(e,req);return res.status(500).json({error:"Não foi possível consultar o histórico clínico."})}
});
app.get("/api/doctor/units",auth(),roles("DOCTOR"),async(req,res)=>{
 try{
  const assignments=await prisma.healthUnitDoctor.findMany({
   where:{doctorId:req.user.id,healthUnit:{is:{active:true}}},
   select:{healthUnit:{select:{id:true,name:true,municipality:true}}},
   orderBy:{createdAt:"asc"}
  });
  res.json({units:assignments.map(item=>item.healthUnit)});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar suas unidades de atendimento."})}
});
app.get("/api/doctor/encounters",auth(),roles("DOCTOR"),async(req,res)=>{
 try{
  const unitId=String(req.query.unitId||"");
  if(!z.string().uuid().safeParse(unitId).success)return res.status(400).json({error:"Selecione uma unidade válida."});
  if(!await doctorUnitAccess(req.user.id,unitId))return res.status(403).json({error:"Você não está habilitado para atender nesta unidade."});
  const encounters=await prisma.inPersonEncounter.findMany({
   where:{healthUnitId:unitId,serviceType:"CONSULTATION",OR:[
    {status:"WAITING_FOR_SERVICE"},
    {status:"IN_SERVICE",attendingDoctorId:req.user.id}
   ]},
   orderBy:[{arrivalAt:"asc"}],take:100,
   select:{id:true,status:true,reason:true,arrivalAt:true,triageDecision:true,
    patientRecord:{select:{id:true,name:true,birthDate:true}},
    triageRecords:{orderBy:{version:"desc"},take:1,select:{version:true,symptoms:true,notes:true,systolicBp:true,diastolicBp:true,temperatureC:true,weightKg:true,heightCm:true,recordedAt:true,recordedBy:{select:{name:true}}}}
   }
  });
  res.json({encounters});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar a fila médica."})}
});
app.post("/api/doctor/encounters/:id/start",auth(),roles("DOCTOR"),async(req,res)=>{
 try{
  const current=await prisma.inPersonEncounter.findUnique({where:{id:req.params.id},select:{id:true,healthUnitId:true,status:true,attendingDoctorId:true,serviceType:true}});
  if(!current)return res.status(404).json({error:"Atendimento não encontrado."});
  if(current.serviceType!=="CONSULTATION")return res.status(409).json({error:"Este fluxo é destinado a consultas médicas."});
  if(!await doctorUnitAccess(req.user.id,current.healthUnitId))return res.status(403).json({error:"Você não está habilitado para atender nesta unidade."});
  if(current.status==="IN_SERVICE"&&current.attendingDoctorId===req.user.id)return res.json({message:"Consulta já está vinculada a você."});
  if(current.status!=="WAITING_FOR_SERVICE")return res.status(409).json({error:"Este atendimento ainda não foi liberado pela recepção ou já está em outra etapa."});
  await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT "id" FROM "InPersonEncounter" WHERE "id"=${current.id} FOR UPDATE`;
   const fresh=await tx.inPersonEncounter.findUnique({where:{id:current.id},select:{status:true,attendingDoctorId:true}});
   if(!fresh||fresh.status!=="WAITING_FOR_SERVICE")throw Object.assign(new Error("A situação deste atendimento foi alterada por outro profissional."),{status:409});
   await tx.inPersonEncounter.update({where:{id:current.id},data:{status:"IN_SERVICE",attendingDoctorId:req.user.id}});
   await tx.encounterEvent.create({data:{encounterId:current.id,actorId:req.user.id,eventType:"DOCTOR_CONSULTATION_STARTED",note:"Consulta iniciada pelo médico responsável."}});
  },{maxWait:10000,timeout:15000});
  await log(req.user.id,"DOCTOR_CONSULTATION_STARTED","InPersonEncounter",current.id);
  res.json({message:"Consulta iniciada. Registre a avaliação clínica antes de concluir."});
 }catch(e){logError(e,req);res.status(e.status||500).json({error:e.status?e.message:"Não foi possível iniciar a consulta."})}
});
app.post("/api/doctor/encounters/:id/clinical-record",auth(),roles("DOCTOR"),async(req,res)=>{
 try{
  const d=clinicalRecordSchema.parse(req.body);
  const current=await prisma.inPersonEncounter.findUnique({where:{id:req.params.id},select:{id:true,healthUnitId:true,status:true,attendingDoctorId:true,serviceType:true,reason:true}});
  if(!current)return res.status(404).json({error:"Atendimento não encontrado."});
  if(current.serviceType!=="CONSULTATION"||!await doctorUnitAccess(req.user.id,current.healthUnitId))return res.status(403).json({error:"Você não tem acesso a este atendimento."});
  if(current.status!=="IN_SERVICE"||current.attendingDoctorId!==req.user.id)return res.status(409).json({error:"A consulta precisa estar em atendimento com seu usuário para registrar a conclusão."});
  const result=await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT "id" FROM "InPersonEncounter" WHERE "id"=${current.id} FOR UPDATE`;
   const fresh=await tx.inPersonEncounter.findUnique({where:{id:current.id},select:{status:true,attendingDoctorId:true}});
   if(!fresh||fresh.status!=="IN_SERVICE"||fresh.attendingDoctorId!==req.user.id)throw Object.assign(new Error("A consulta foi atualizada por outro profissional."),{status:409});
   const previous=await tx.clinicalRecord.findFirst({where:{encounterId:current.id},orderBy:{version:"desc"},select:{version:true}});
   const record=await tx.clinicalRecord.create({data:{encounterId:current.id,doctorId:req.user.id,version:(previous?.version||0)+1,complaintHistory:d.complaintHistory,evaluation:d.evaluation,diagnosis:d.diagnosis||null,conduct:d.conduct,prescriptions:d.prescriptions,exams:d.exams,referrals:d.referrals,signedAt:new Date()}});
   await tx.inPersonEncounter.update({where:{id:current.id},data:{status:"COMPLETED",completedAt:new Date(),completedById:req.user.id}});
   await tx.encounterEvent.create({data:{encounterId:current.id,actorId:req.user.id,eventType:"DOCTOR_CONSULTATION_COMPLETED",note:"Avaliação médica registrada e consulta concluída."}});
   return record;
  },{maxWait:10000,timeout:15000});
  await log(req.user.id,"CLINICAL_RECORD_SIGNED","ClinicalRecord",result.id);
  res.status(201).json({message:"Registro clínico assinado e consulta concluída."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:e.status?e.message:validationMessage(e)||"Não foi possível salvar o registro clínico."})}
});
app.post("/api/doctor/appointments/:id/clinical-record",auth(),roles("DOCTOR"),async(req,res)=>{
 try{
  const d=clinicalRecordSchema.parse(req.body);
  const appointment=await prisma.appointment.findUnique({where:{id:req.params.id},include:{periodSchedule:{select:{healthUnitId:true}},slot:{select:{healthUnitId:true}},receptionCheckIn:{select:{status:true,healthUnitId:true}}}});
  if(!appointment)return res.status(404).json({error:"Agendamento não encontrado."});
  if(appointment.doctorId!==req.user.id)return res.status(403).json({error:"Este agendamento não pertence à sua agenda."});
  if(appointment.status!=="SCHEDULED")return res.status(409).json({error:"Este agendamento já foi atualizado ou concluído."});
  let unitId=appointment.periodSchedule?.healthUnitId||appointment.slot?.healthUnitId||appointment.receptionCheckIn?.healthUnitId;
  if(!unitId){
   const matchingUnits=await prisma.healthUnit.findMany({where:{name:appointment.unit,active:true,doctors:{some:{doctorId:req.user.id}}},select:{id:true},take:2});
   if(matchingUnits.length===1)unitId=matchingUnits[0].id;
  }
  if(!unitId||!await doctorUnitAccess(req.user.id,unitId))return res.status(403).json({error:"Você não está habilitado para atender nesta unidade."});
  if(appointment.receptionCheckIn?.status!=="CALLED"||appointment.receptionCheckIn?.healthUnitId!==unitId)return res.status(409).json({error:"A recepção precisa confirmar a chegada e chamar o cidadão antes da conclusão médica."});
  const result=await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT "id" FROM "Appointment" WHERE "id"=${appointment.id} FOR UPDATE`;
   await tx.$queryRaw`SELECT "id" FROM "ReceptionCheckIn" WHERE "appointmentId"=${appointment.id} FOR UPDATE`;
   const fresh=await tx.appointment.findUnique({where:{id:appointment.id},include:{receptionCheckIn:{select:{status:true,healthUnitId:true}}}});
   if(!fresh||fresh.status!=="SCHEDULED"||fresh.doctorId!==req.user.id)throw Object.assign(new Error("O agendamento foi atualizado por outro profissional."),{status:409});
   if(fresh.receptionCheckIn?.status!=="CALLED"||fresh.receptionCheckIn?.healthUnitId!==unitId)throw Object.assign(new Error("A recepção precisa confirmar a chegada e chamar o cidadão antes da conclusão médica."),{status:409});
   const previous=await tx.clinicalRecord.findFirst({where:{appointmentId:appointment.id},orderBy:{version:"desc"},select:{version:true}});
   const record=await tx.clinicalRecord.create({data:{appointmentId:appointment.id,doctorId:req.user.id,version:(previous?.version||0)+1,complaintHistory:d.complaintHistory,evaluation:d.evaluation,diagnosis:d.diagnosis||null,conduct:d.conduct,prescriptions:d.prescriptions,exams:d.exams,referrals:d.referrals,signedAt:new Date()}});
   await tx.appointment.update({where:{id:appointment.id},data:{status:"COMPLETED"}});
   await tx.serviceRequest.updateMany({where:{appointmentId:appointment.id},data:{status:"COMPLETED",handledAt:new Date()}});
   return record;
  },{maxWait:10000,timeout:15000});
  await log(req.user.id,"CLINICAL_RECORD_SIGNED","ClinicalRecord",result.id);
  res.status(201).json({message:"Registro clínico assinado e consulta concluída."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:e.status?e.message:validationMessage(e)||"Não foi possível salvar o registro clínico."})}
});

app.patch("/api/reception/encounters/:id/triage-decision",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{
 try{
  const {decision}=z.object({decision:z.enum(["REQUIRED","WAIVED"])}).parse(req.body);
  const current=await prisma.inPersonEncounter.findUnique({where:{id:req.params.id},select:{id:true,healthUnitId:true,status:true,triageDecision:true}});
  if(!current)return res.status(404).json({error:"Atendimento não encontrado."});
  if(!await receptionUnitAccess(req.user,current.healthUnitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
  if(current.status!=="WAITING"||current.triageDecision!=="PENDING")return res.status(409).json({error:"A decisão de triagem já foi definida ou o atendimento avançou de etapa."});
  await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT "id" FROM "InPersonEncounter" WHERE "id"=${current.id} FOR UPDATE`;
   const fresh=await tx.inPersonEncounter.findUnique({where:{id:current.id},select:{status:true,triageDecision:true}});
   if(!fresh||fresh.status!=="WAITING"||fresh.triageDecision!=="PENDING")throw Object.assign(new Error("A situação deste atendimento foi alterada por outro profissional."),{status:409});
   await tx.inPersonEncounter.update({where:{id:current.id},data:{triageDecision:decision,status:decision==="REQUIRED"?"TRIAGE_PENDING":"WAITING_FOR_SERVICE"}});
   await tx.encounterEvent.create({data:{encounterId:current.id,actorId:req.user.id,eventType:decision==="REQUIRED"?"TRIAGE_REQUESTED":"TRIAGE_WAIVED",note:decision==="REQUIRED"?"Recepção encaminhou o cidadão para avaliação da enfermagem.":"Triagem dispensada pela recepção conforme fluxo definido pela equipe."}});
  },{maxWait:10000,timeout:15000});
  await log(req.user.id,decision==="REQUIRED"?"IN_PERSON_TRIAGE_REQUESTED":"IN_PERSON_TRIAGE_WAIVED","InPersonEncounter",current.id);
  res.json({message:decision==="REQUIRED"?"Encaminhado para a fila de triagem.":"Triagem dispensada. O cidadão permanece na fila para o próximo atendimento."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:e.status?e.message:validationMessage(e)||"Não foi possível atualizar a decisão de triagem."})}
});



app.patch("/api/reception/encounters/:id/release",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{
 try{
  const current=await prisma.inPersonEncounter.findUnique({where:{id:req.params.id},select:{id:true,healthUnitId:true,status:true,serviceType:true}});
  if(!current)return res.status(404).json({error:"Atendimento não encontrado."});
  if(!await receptionUnitAccess(req.user,current.healthUnitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
  if(!["CONSULTATION","VACCINATION"].includes(current.serviceType)||current.status!=="RETURNED_TO_RECEPTION")return res.status(409).json({error:"Somente consultas ou atendimentos de vacinação que retornaram da triagem podem ser liberados."});
  await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT "id" FROM "InPersonEncounter" WHERE "id"=${current.id} FOR UPDATE`;
   const fresh=await tx.inPersonEncounter.findUnique({where:{id:current.id},select:{status:true,serviceType:true}});
   if(!fresh||fresh.status!=="RETURNED_TO_RECEPTION"||fresh.serviceType!==current.serviceType)throw Object.assign(new Error("A etapa deste atendimento foi alterada por outro profissional."),{status:409});
   await tx.inPersonEncounter.update({where:{id:current.id},data:{status:"WAITING_FOR_SERVICE"}});
   await tx.encounterEvent.create({data:{encounterId:current.id,actorId:req.user.id,eventType:current.serviceType==="CONSULTATION"?"DOCTOR_QUEUE_RELEASED":"VACCINATION_QUEUE_RELEASED",note:current.serviceType==="CONSULTATION"?"Recepção liberou a consulta para a fila médica após a triagem.":"Recepção liberou o atendimento de vacinação após a triagem."}});
  },{maxWait:10000,timeout:15000});
  await log(req.user.id,current.serviceType==="CONSULTATION"?"DOCTOR_QUEUE_RELEASED":"VACCINATION_QUEUE_RELEASED","InPersonEncounter",current.id);
  res.json({message:current.serviceType==="CONSULTATION"?"Consulta liberada para a fila médica.":"Atendimento liberado para a fila de vacinação."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:e.status?e.message:validationMessage(e)||"Não foi possível liberar a consulta."})}
});

const patientRecordView=record=>({
 id:record.id,name:record.name,cpfLast4:record.cpfLast4,susLast4:record.susLast4,
 phone:record.phone,birthDate:record.birthDate,addressLine:record.addressLine,
 addressNumber:record.addressNumber,addressComplement:record.addressComplement,
 neighborhood:record.neighborhood,municipality:record.municipality,postalCode:record.postalCode,
 addressStatus:record.addressStatus
});
const patientIdentityInput=z.object({
 cpf:z.string().optional().transform(v=>v?String(v).replace(/\D/g,""):undefined),
 susCard:z.string().optional().transform(v=>v?String(v).replace(/\D/g,""):undefined)
}).refine(v=>Boolean(v.cpf||v.susCard),"Informe CPF ou Cartão SUS.")
 .refine(v=>!v.cpf||cpfOk(v.cpf),"CPF inválido.")
 .refine(v=>!v.susCard||/^\d{15}$/.test(v.susCard),"Cartão SUS deve conter 15 dígitos.");
const patientRecordLookupSelect={
 id:true,name:true,cpfLast4:true,susLast4:true,phone:true,birthDate:true,
 addressLine:true,addressNumber:true,addressComplement:true,neighborhood:true,
 municipality:true,postalCode:true,addressStatus:true,
 referenceHealthUnit:{select:{id:true,name:true,municipality:true}}
};

app.get("/api/reception/patient-records/lookup",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{
 try{
  const unitId=String(req.query.unitId||"");
  if(!z.string().uuid().safeParse(unitId).success)return res.status(400).json({error:"Selecione uma unidade válida."});
  if(!await receptionUnitAccess(req.user,unitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
  const receptionUnit=await prisma.healthUnit.findFirst({where:{id:unitId,active:true},select:{municipality:true}});
  if(!receptionUnit)return res.status(409).json({error:"A unidade selecionada está inativa ou não foi encontrada."});
  const municipalityScope={OR:[{municipality:receptionUnit.municipality},{referenceHealthUnit:{is:{municipality:receptionUnit.municipality}}}]};
  const raw=String(req.query.q||"").trim();
  const legacyCpf=req.query.cpf,legacySus=req.query.susCard;
  let records=[];
  if(legacyCpf||legacySus||/^\d+$/.test(raw)){
   const identifier=patientIdentityInput.parse({
    cpf:legacyCpf||(raw.replace(/\D/g,"").length===11?raw:undefined),
    susCard:legacySus||(raw.replace(/\D/g,"").length===15?raw:undefined)
   });
   const where=identifier.cpf
    ?{cpfLookupHash:hashPatientIdentifier("CPF",identifier.cpf)}
    :{susLookupHash:hashPatientIdentifier("SUS",identifier.susCard)};
   const record=await prisma.patientRecord.findFirst({where:{AND:[where,municipalityScope]},select:patientRecordLookupSelect});
   if(record)records=[record];
  }else{
   if(raw.length<3)return res.status(400).json({error:"Digite pelo menos 3 letras do nome, CPF ou Cartão SUS."});
   records=await prisma.patientRecord.findMany({
    where:{AND:[{name:{contains:raw,mode:"insensitive"}},municipalityScope]},
    select:patientRecordLookupSelect,
    orderBy:[{name:"asc"},{createdAt:"desc"}],
    take:20
   });
  }
  if(records.length)await Promise.all(records.map(record=>log(req.user.id,"PATIENT_RECORD_LOOKUP","PatientRecord",record.id)));
  const message=records.length
   ?(records.length===1?"Cadastro localizado. Confira a identidade presencialmente.":records.length+" cadastros encontrados. Selecione a pessoa correta e confira a identidade.")
   :"Nenhum cadastro localizado com esses dados.";
  res.json({patient:records.length===1?records[0]:null,patients:records,message});
 }catch(e){
  if(e.message?.includes("PATIENT_IDENTITY_SECRET"))return res.status(503).json({error:"A proteção de identificação ainda não está configurada neste ambiente."});
  logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível localizar o cadastro."});
 }
});

app.post("/api/reception/patient-records",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{
 try{
  const d=z.object({
   unitId:z.string().uuid(),
   name:z.string().trim().min(3).max(120),
   cpf:z.string().optional().transform(v=>v?String(v).replace(/\D/g,""):undefined),
   susCard:z.string().optional().transform(v=>v?String(v).replace(/\D/g,""):undefined),
   phone:z.string().trim().min(8).max(20).optional().nullable(),
   birthDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
   addressLine:z.string().trim().max(160).optional().nullable(),
   addressNumber:z.string().trim().max(30).optional().nullable(),
   addressComplement:z.string().trim().max(100).optional().nullable(),
   neighborhood:z.string().trim().max(100).optional().nullable(),
   municipality:z.string().trim().max(100).optional().nullable(),
   postalCode:z.string().transform(v=>v?String(v).replace(/\D/g,""):undefined).optional().nullable()
  }).refine(v=>Boolean(v.cpf||v.susCard),"Informe CPF ou Cartão SUS.")
    .refine(v=>!v.cpf||cpfOk(v.cpf),"CPF inválido.")
    .refine(v=>!v.susCard||/^\d{15}$/.test(v.susCard),"Cartão SUS deve conter 15 dígitos.")
    .refine(v=>!v.postalCode||v.postalCode.length===8,"CEP deve conter 8 dígitos.")
    .parse(req.body);
  if(!await receptionUnitAccess(req.user,d.unitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
  const unit=await prisma.healthUnit.findFirst({where:{id:d.unitId,active:true},select:{id:true,municipality:true}});
  if(!unit)return res.status(409).json({error:"A unidade selecionada está inativa ou não foi encontrada."});
  const cpfHash=d.cpf?hashPatientIdentifier("CPF",d.cpf):null;
  const susHash=d.susCard?hashPatientIdentifier("SUS",d.susCard):null;
  const birthDate=d.birthDate?new Date(d.birthDate+"T00:00:00.000Z"):null;
  if(birthDate&&Number.isNaN(birthDate.getTime()))return res.status(400).json({error:"Data de nascimento inválida."});
  const record=await prisma.$transaction(async tx=>{
   const duplicate=await tx.patientRecord.findFirst({where:{OR:[
    ...(cpfHash?[{cpfLookupHash:cpfHash}]:[]),
    ...(susHash?[{susLookupHash:susHash}]:[])
   ]}});
   if(duplicate)throw Object.assign(new Error("Já existe uma ficha com esse CPF ou Cartão SUS. Localize o cadastro antes de continuar."),{status:409});
   return tx.patientRecord.create({data:{
    name:d.name,referenceHealthUnitId:unit.id,
    cpfLookupHash:cpfHash,cpfLast4:d.cpf?identifierLast4(d.cpf):null,
    susLookupHash:susHash,susLast4:d.susCard?identifierLast4(d.susCard):null,
    phone:d.phone||null,birthDate,addressLine:d.addressLine||null,addressNumber:d.addressNumber||null,
    addressComplement:d.addressComplement||null,neighborhood:d.neighborhood||null,
    municipality:d.municipality||unit.municipality,postalCode:d.postalCode||null
   },select:patientRecordLookupSelect});
  },{maxWait:10000,timeout:15000});
  await log(req.user.id,"PATIENT_RECORD_CREATED","PatientRecord",record.id);
  res.status(201).json({patient:record,message:"Cadastro administrativo criado. Unidade de referência definida como "+unit.municipality+". Confirme os documentos apresentados antes de iniciar o atendimento."});
 }catch(e){
  if(e.message?.includes("PATIENT_IDENTITY_SECRET"))return res.status(503).json({error:"A proteção de identificação ainda não está configurada neste ambiente."});
  logError(e,req);res.status(e.status||(e.code==="P2002"?409:400)).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível cadastrar o cidadão.")});
 }
});


const serviceRequestStatusLabels={RECEIVED:"Recebida",IN_REVIEW:"Em análise",AWAITING_PATIENT:"Aguardando você",REFERRED:"Encaminhada",RESOLVED:"Orientação concluída",CLOSED:"Encerrada",PROPOSAL_SENT:"Aguardando sua confirmação",CONFIRMED:"Atendimento confirmado",CANCELLED:"Cancelada pelo cidadão",EXPIRED:"Expirada por falta de resposta",COMPLETED:"Atendimento concluído"};
const serviceRequestInclude={healthUnit:{select:{id:true,name:true,municipality:true}},handledBy:{select:{name:true}},proposedDoctor:{select:{id:true,name:true}},proposedPeriodSchedule:{select:{id:true,date:true,startsAt:true,endsAt:true,period:true,specialty:true,healthUnitId:true,doctorId:true}},appointment:{select:{id:true,startsAt:true,status:true,unit:true,specialty:true,doctor:{select:{name:true}}}}};
async function expireServiceRequestProposals(db, where = {}) {
 const now=new Date();
 const expired=await db.serviceRequest.updateMany({where:{...where,status:"PROPOSAL_SENT",responseDeadlineAt:{lte:now}},data:{status:"EXPIRED",cancellationReason:"Prazo encerrado sem resposta do cidadão.",handledAt:now}});
 return expired.count;
}
app.post("/api/patient/service-requests",auth(),roles("PATIENT"),async(req,res)=>{
 try{
  const d=z.object({healthUnitId:z.string().uuid(),category:z.enum(["CONSULTATION","VACCINATION","GUIDANCE"]),description:z.string().trim().min(5,"Explique brevemente o que você precisa.").max(1000)}).parse(req.body);
  const item=await prisma.$transaction(async tx=>{
   // Serializa novos pedidos do mesmo cidadão para impedir duplicidade mesmo com envios simultâneos.
   await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${req.user.id} FOR UPDATE`;
   const unit=await tx.healthUnit.findFirst({where:{id:d.healthUnitId,active:true},select:{id:true}});
   if(!unit)throw Object.assign(new Error("Unidade não encontrada ou indisponível."),{status:404});
   const active=await tx.serviceRequest.findFirst({
    where:{patientId:req.user.id,category:d.category,status:{in:["RECEIVED","IN_REVIEW","AWAITING_PATIENT","REFERRED","PROPOSAL_SENT","CONFIRMED"]}},
    select:{id:true,healthUnit:{select:{name:true}}}
   });
   if(active)throw Object.assign(new Error("Você já tem uma solicitação desta categoria em andamento. Acompanhe a solicitação atual antes de enviar outra."),{status:409});
   return tx.serviceRequest.create({data:{patientId:req.user.id,healthUnitId:unit.id,category:d.category,description:d.description},include:serviceRequestInclude});
  },{maxWait:10000,timeout:15000});
  await log(req.user.id,"SERVICE_REQUEST_CREATED","ServiceRequest",item.id);
  res.status(201).json({request:item,message:"Solicitação recebida. A unidade analisará o pedido e responderá pelo portal."});
 }catch(e){logError(e,req);res.status(e.status||(e.code==="P2003"?404:400)).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível enviar sua solicitação.")})}
});

app.get("/api/pharmacy/catalog",auth(),roles("PATIENT"),async(req,res)=>{
 try{
  const patient=await prisma.patientRecord.findUnique({where:{portalUserId:req.user.id},select:{id:true,municipality:true,referenceHealthUnit:{select:{municipality:true}}}});
  if(!patient)return res.status(409).json({error:"Seu cadastro municipal ainda não está vinculado à sua conta. Procure a recepção da unidade de referência para concluir o vínculo."});
  const municipality=patient.municipality||patient.referenceHealthUnit?.municipality;
  if(!municipality)return res.status(409).json({error:"Não foi possível confirmar o município do seu cadastro. Atualize seus dados na unidade de referência."});
  const now=new Date(),today=new Date(now);today.setUTCHours(0,0,0,0);
  const rules=await prisma.pharmacyMedicationRule.findMany({
   where:{enabled:true,AND:[{OR:[{validFrom:null},{validFrom:{lte:now}}]},{OR:[{validUntil:null},{validUntil:{gt:now}}]}],medication:{active:true},pharmacyLocation:{municipality,active:true,habilitationStatus:"ACTIVE",AND:[{OR:[{habilitatedFrom:null},{habilitatedFrom:{lte:now}}]},{OR:[{habilitatedUntil:null},{habilitatedUntil:{gt:now}}]}],OR:[{healthUnitId:null},{healthUnit:{active:true}}]}},
   include:{medication:{select:{id:true,name:true,activeIngredient:true,concentration:true,pharmaceuticalForm:true,presentation:true,requiresPrescription:true,classification:true,batches:{where:{status:"AVAILABLE",expiresAt:{gt:today}},select:{id:true,pharmacyLocationId:true,quantityOnHand:true,quantityQuarantined:true,expiresAt:true,reservations:{where:{status:"ACTIVE",expiresAt:{gt:now}},select:{quantity:true}}}}}},pharmacyLocation:{select:{id:true,name:true,type:true,municipality:true,address:true}}}
  });
  const catalog=[];
  for(const rule of rules){
   if(rule.medication.classification==="SPECIALIZED"&&rule.program!=="CEAF")continue;
   if(rule.medication.classification==="CONTROLLED"&&rule.program!=="CONTROLLED")continue;
   const available=rule.medication.batches.filter(b=>b.pharmacyLocationId===rule.pharmacyLocationId).reduce((sum,b)=>sum+calculateAvailableQuantity(b.quantityOnHand,b.reservations.reduce((n,r)=>n+r.quantity,0),"AVAILABLE",b.expiresAt,now,b.quantityQuarantined||0),0);
   catalog.push({medication:((({batches,...m})=>m)(rule.medication)),pharmacyLocation:rule.pharmacyLocation,program:rule.program,requiresPrescription:rule.medication.requiresPrescription,availability:available>0?"AVAILABLE_FOR_REQUEST":"WAITING_STOCK"});
  }
  res.json({catalog});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível consultar as farmácias e os medicamentos disponíveis para solicitação."})}
});

// Alteração do local de retirada: a reserva permanece protegida e vinculada ao cidadão.
app.get("/api/patient/pharmacy-reservations",auth(),roles("PATIENT"),async(req,res)=>{
 try{
  const patient=await prisma.patientRecord.findUnique({where:{portalUserId:req.user.id},select:{id:true,municipality:true,referenceHealthUnit:{select:{municipality:true}}}});
  if(!patient)return res.status(409).json({error:"Seu cadastro municipal ainda não está vinculado à sua conta."});
  const reservations=await prisma.medicationReservation.findMany({
   where:{patientRecordId:patient.id,status:{in:["ACTIVE","TRANSFERRING"]}},
   include:{batch:{include:{medication:{select:{id:true,name:true,concentration:true,unitOfMeasure:true,active:true}}}},pharmacyLocation:{select:{id:true,name:true,municipality:true,address:true}},pickupChanges:{where:{status:{in:["REQUESTED","APPROVED","IN_TRANSIT","PENDING"]}},orderBy:{requestedAt:"desc"},take:1,select:{id:true,status:true,requestNote:true,pendingReason:true,requestedAt:true,destinationLocation:{select:{id:true,name:true,address:true}}}}},
   orderBy:{createdAt:"desc"},take:100
  });
  const municipality=patient.municipality||patient.referenceHealthUnit?.municipality;
  const result=await Promise.all(reservations.map(async reservation=>{
   const destinations=reservation.status==="ACTIVE"&&reservation.expiresAt>new Date()?await prisma.pharmacyLocation.findMany({where:{id:{not:reservation.pharmacyLocationId},municipality,active:true,habilitationStatus:"ACTIVE",AND:[{OR:[{habilitatedFrom:null},{habilitatedFrom:{lte:new Date()}}]},{OR:[{habilitatedUntil:null},{habilitatedUntil:{gt:new Date()}}]}]},select:{id:true,name:true,municipality:true,address:true,healthUnitId:true,healthUnit:{select:{active:true}}},orderBy:{name:"asc"}}):[];
   const eligible=[];
   for(const location of destinations){
    if(location.healthUnitId&&!location.healthUnit?.active)continue;
    const rule=await prisma.pharmacyMedicationRule.findFirst({where:{medicationId:reservation.batch.medicationId,pharmacyLocationId:location.id,program:reservation.program,enabled:true,AND:[{OR:[{validFrom:null},{validFrom:{lte:new Date()}}]},{OR:[{validUntil:null},{validUntil:{gt:new Date()}}]}]},select:{id:true}});
    if(rule)eligible.push({id:location.id,name:location.name,address:location.address});
   }
   const {batch,pharmacyLocation,...safeReservation}=reservation;
   return {...safeReservation,medication:batch.medication,pharmacyLocation,pickupChange:reservation.pickupChanges[0]||null,eligibleDestinations:eligible};
  }));
  res.json({reservations:result});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar suas reservas e opções de retirada."})}
});
app.post("/api/patient/pharmacy-reservations/:reservationId/pickup-change",auth(),roles("PATIENT"),async(req,res)=>{
 try{
  const d=z.object({destinationLocationId:z.string().uuid(),requestNote:z.string().trim().max(500).optional().nullable()}).parse(req.body);
  const change=await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${req.user.id} FOR UPDATE`;
   const patient=await tx.patientRecord.findUnique({where:{portalUserId:req.user.id},select:{id:true,municipality:true,referenceHealthUnit:{select:{municipality:true}}}});
   if(!patient)throw Object.assign(new Error("Seu cadastro municipal ainda não está vinculado à sua conta."),{status:409});
   const reservation=await tx.medicationReservation.findFirst({where:{id:req.params.reservationId,patientRecordId:patient.id},include:{batch:{include:{medication:{select:{id:true,active:true}}}},pharmacyLocation:{select:{id:true,municipality:true}}}});
   const now=new Date();
   if(!reservation||reservation.status!=="ACTIVE"||reservation.expiresAt<=now)throw Object.assign(new Error("Somente uma reserva ativa e dentro do prazo pode ter o local de retirada alterado."),{status:409});
   const municipality=patient.municipality||patient.referenceHealthUnit?.municipality;
   const [destination,existing]=await Promise.all([
    tx.pharmacyLocation.findUnique({where:{id:d.destinationLocationId},select:{id:true,name:true,municipality:true,active:true,habilitationStatus:true,habilitatedFrom:true,habilitatedUntil:true,healthUnitId:true,healthUnit:{select:{active:true}}}}),
    tx.pharmacyPickupChange.findFirst({where:{reservationId:reservation.id,status:{in:["REQUESTED","APPROVED","IN_TRANSIT","PENDING"]}},select:{id:true}})
   ]);
   if(existing)throw Object.assign(new Error("Já existe uma alteração de retirada em andamento para esta reserva."),{status:409});
   if(d.destinationLocationId===reservation.pharmacyLocationId)throw Object.assign(new Error("Escolha uma farmácia diferente da atual."),{status:400});
   if(!isPharmacyLocationEligible(destination,municipality,now))throw Object.assign(new Error("A farmácia escolhida não está habilitada para atender seu município neste momento."),{status:409});
   const rule=await tx.pharmacyMedicationRule.findFirst({where:{medicationId:reservation.batch.medicationId,pharmacyLocationId:destination.id,program:reservation.program,enabled:true,AND:[{OR:[{validFrom:null},{validFrom:{lte:now}}]},{OR:[{validUntil:null},{validUntil:{gt:now}}]}]},select:{id:true}});
   if(!rule||!reservation.batch.medication.active)throw Object.assign(new Error("A farmácia escolhida não possui regra vigente para este medicamento e programa."),{status:409});
   return tx.pharmacyPickupChange.create({data:{reservationId:reservation.id,patientRecordId:patient.id,sourceLocationId:reservation.pharmacyLocationId,destinationLocationId:destination.id,requestNote:d.requestNote||null}});
  },{isolationLevel:"Serializable",maxWait:10000,timeout:20000});
  await log(req.user.id,"PHARMACY_PICKUP_CHANGE_REQUESTED","PharmacyPickupChange",change.id);
  res.status(201).json({change,message:"Solicitação de mudança enviada. Sua reserva atual continua protegida até a transferência ser concluída."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível solicitar a mudança do local de retirada."})}
});

app.get("/api/patient/pharmacy-dispensations",auth(),roles("PATIENT"),async(req,res)=>{
 try{
  const patient=await prisma.patientRecord.findUnique({where:{portalUserId:req.user.id},select:{id:true}});
  if(!patient)return res.status(409).json({error:"Seu cadastro municipal ainda não está vinculado à sua conta."});
  const dispensations=await prisma.dispensation.findMany({where:{patientRecordId:patient.id},select:{id:true,quantity:true,documentReference:true,deliveredAt:true,batch:{select:{medication:{select:{name:true,activeIngredient:true,concentration:true,pharmaceuticalForm:true,unitOfMeasure:true}}}},pharmacyLocation:{select:{name:true,municipality:true,address:true}},dispensedBy:{select:{name:true}}},orderBy:{deliveredAt:"desc"},take:100});
  res.json({dispensations});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar seu histórico de medicamentos dispensados."})}
});
app.get("/api/patient/pharmacy-requests",auth(),roles("PATIENT"),async(req,res)=>{
 try{
  const patient=await prisma.patientRecord.findUnique({where:{portalUserId:req.user.id},select:{id:true}});
  if(!patient)return res.status(409).json({error:"Seu cadastro municipal ainda não está vinculado à sua conta."});
  const requests=await prisma.pharmacyCitizenRequest.findMany({where:{patientRecordId:patient.id},include:{medication:{select:{name:true,activeIngredient:true,concentration:true,pharmaceuticalForm:true}},pharmacyLocation:{select:{name:true,municipality:true,address:true}}},orderBy:{createdAt:"desc"},take:100});
  res.json({requests});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar seus pedidos de medicamentos."})}
});
app.post("/api/patient/pharmacy-requests",auth(),roles("PATIENT"),async(req,res)=>{
 try{
  const d=z.object({medicationId:z.string().uuid(),pharmacyLocationId:z.string().uuid(),program:z.enum(["MUNICIPAL_BASIC","CEAF","CONTROLLED","OTHER"]),quantity:z.number().int().positive().max(100),prescriptionReference:z.string().trim().min(2).max(160).optional().nullable(),notes:z.string().trim().max(500).optional().nullable()}).parse(req.body);
  const now=new Date(),today=new Date(now);today.setUTCHours(0,0,0,0);
  const {item,available}=await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${req.user.id} FOR UPDATE`;
   const patient=await tx.patientRecord.findUnique({where:{portalUserId:req.user.id},select:{id:true,municipality:true,referenceHealthUnit:{select:{municipality:true}}}});
   if(!patient)throw Object.assign(new Error("Seu cadastro municipal ainda não está vinculado à sua conta. Procure a recepção da unidade de referência."),{status:409});
   const municipality=patient.municipality||patient.referenceHealthUnit?.municipality;
   const [location,medication,rule]=await Promise.all([
    tx.pharmacyLocation.findUnique({where:{id:d.pharmacyLocationId},select:{id:true,name:true,municipality:true,active:true,habilitationStatus:true,habilitatedFrom:true,habilitatedUntil:true,healthUnitId:true,healthUnit:{select:{active:true}}}}),
    tx.medication.findUnique({where:{id:d.medicationId},select:{id:true,name:true,active:true,classification:true,requiresPrescription:true}}),
    tx.pharmacyMedicationRule.findUnique({where:{medicationId_pharmacyLocationId_program:{medicationId:d.medicationId,pharmacyLocationId:d.pharmacyLocationId,program:d.program}},select:{enabled:true,validFrom:true,validUntil:true}})
   ]);
   if(!location||!location.active||location.habilitationStatus!=="ACTIVE"||(location.habilitatedFrom&&location.habilitatedFrom>now)||(location.habilitatedUntil&&location.habilitatedUntil<=now)||(location.healthUnitId&&!location.healthUnit?.active)||location.municipality!==municipality)throw Object.assign(new Error("A farmácia selecionada não está habilitada para atender seu município neste momento."),{status:409});
   if(!medication?.active)throw Object.assign(new Error("Medicamento indisponível para solicitação."),{status:404});
   if((medication.classification==="SPECIALIZED"&&d.program!=="CEAF")||(medication.classification==="CONTROLLED"&&d.program!=="CONTROLLED"))throw Object.assign(new Error("O programa selecionado não corresponde à classificação deste medicamento."),{status:400});
   if(!rule?.enabled||(rule.validFrom&&rule.validFrom>now)||(rule.validUntil&&rule.validUntil<=now))throw Object.assign(new Error("Este medicamento não está habilitado nesta farmácia para o programa selecionado."),{status:409});
   const batches=await tx.medicationBatch.findMany({where:{medicationId:d.medicationId,pharmacyLocationId:location.id,status:"AVAILABLE",expiresAt:{gt:today}},select:{id:true,quantityOnHand:true,quantityQuarantined:true,status:true,expiresAt:true,reservations:{where:{status:"ACTIVE",expiresAt:{gt:now}},select:{quantity:true}}}});
   const available=batches.reduce((sum,b)=>sum+calculateAvailableQuantity(b.quantityOnHand,b.reservations.reduce((n,r)=>n+r.quantity,0),b.status,b.expiresAt,now,b.quantityQuarantined||0),0);
   
   const active=await tx.pharmacyCitizenRequest.findFirst({where:{patientRecordId:patient.id,medicationId:d.medicationId,status:{in:["REQUESTED","IN_REVIEW","WAITING_DOCUMENTS","APPROVED"]}},select:{id:true}});
   if(active)throw Object.assign(new Error("Você já possui um pedido deste medicamento em andamento."),{status:409});
   const request=await tx.pharmacyCitizenRequest.create({data:{patientRecordId:patient.id,medicationId:d.medicationId,pharmacyLocationId:location.id,program:d.program,requestedQuantity:d.quantity,prescriptionReference:d.prescriptionReference||null,notes:d.notes||null}});
   return {item:request,available};
  },{isolationLevel:"Serializable",maxWait:10000,timeout:20000});
  await log(req.user.id,"PHARMACY_CITIZEN_REQUEST_CREATED","PharmacyCitizenRequest",item.id);
  res.status(201).json({request:item,availability:available>=d.quantity?"AVAILABLE_FOR_REQUEST":"WAITING_STOCK",message:available>=d.quantity?"Pedido enviado. A equipe farmacêutica ainda precisa conferir a documentação e confirmar a reserva; nenhum medicamento foi reservado.":"Pedido registrado como pendente por falta de estoque disponível. A farmácia poderá analisá-lo quando houver reposição; nenhuma reserva ou entrega foi registrada."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||e.message||"Não foi possível enviar o pedido."})}
});
app.patch("/api/patient/pharmacy-requests/:requestId/cancel",auth(),roles("PATIENT"),async(req,res)=>{
 try{
  const patient=await prisma.patientRecord.findUnique({where:{portalUserId:req.user.id},select:{id:true}});
  if(!patient)return res.status(409).json({error:"Seu cadastro municipal ainda não está vinculado à sua conta."});
  const item=await prisma.pharmacyCitizenRequest.findFirst({where:{id:req.params.requestId,patientRecordId:patient.id},select:{id:true,status:true}});
  if(!item)return res.status(404).json({error:"Pedido não encontrado."});
  if(!isCitizenRequestCancellable(item.status))return res.status(409).json({error:"Este pedido já está em análise ou foi processado e não pode ser cancelado pelo portal."});
  const changed=await prisma.pharmacyCitizenRequest.updateMany({where:{id:item.id,patientRecordId:patient.id,status:item.status},data:{status:"CANCELLED"}});
  if(changed.count!==1)return res.status(409).json({error:"O pedido foi atualizado por outro atendimento. Atualize a página."});
  await log(req.user.id,"PHARMACY_CITIZEN_REQUEST_CANCELLED","PharmacyCitizenRequest",item.id);
  res.json({message:"Pedido cancelado. Nenhuma quantidade de estoque foi reservada."});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível cancelar o pedido."})}
});
app.get("/api/patient/service-requests",auth(),roles("PATIENT"),async(req,res)=>{
 try{
  await expireServiceRequestProposals(prisma,{patientId:req.user.id});
  const requests=await prisma.serviceRequest.findMany({where:{patientId:req.user.id},include:serviceRequestInclude,orderBy:{createdAt:"desc"},take:100});
  res.json({requests:requests.map(item=>({...item,statusLabel:serviceRequestStatusLabels[item.status]}))});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar suas solicitações."})}
});
app.get("/api/reception/service-requests",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{
 try{
  const unitId=String(req.query.unitId||"");
  if(!z.string().uuid().safeParse(unitId).success)return res.status(400).json({error:"Selecione uma unidade válida."});
  if(!await receptionUnitAccess(req.user,unitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
  await expireServiceRequestProposals(prisma,{healthUnitId:unitId});
  const requests=await prisma.serviceRequest.findMany({where:{healthUnitId:unitId,status:{notIn:["CLOSED","COMPLETED","CANCELLED","EXPIRED"]}},include:{...serviceRequestInclude,patient:{select:{id:true,name:true}}},orderBy:{createdAt:"asc"},take:200});
  res.json({requests:requests.map(item=>({...item,statusLabel:serviceRequestStatusLabels[item.status],patient:{id:item.patient.id,name:item.patient.name}}))});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar as solicitações da unidade."})}
});
app.get("/api/reception/service-request-schedules",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{
 try{
  const unitId=String(req.query.unitId||"");
  if(!z.string().uuid().safeParse(unitId).success)return res.status(400).json({error:"Selecione uma unidade válida."});
  if(!await receptionUnitAccess(req.user,unitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
  const now=new Date();
  await expireServiceRequestProposals(prisma,{healthUnitId:unitId});
  if(!await isUnitOpenAt(prisma,unitId,now))return res.json({schedules:[],responseDeadlineAt:null,message:"A recepção só pode enviar propostas durante o expediente da unidade."});
  const responseDeadlineAt=await nextUnitResponseDeadline(prisma,unitId,now);
  const today=saoPauloDate(now);
  await materializeRecurringPeriods(unitId);
  const schedules=await prisma.doctorPeriodSchedule.findMany({
   where:{healthUnitId:unitId,active:true,endsAt:{gt:responseDeadlineAt},date:{gte:new Date(today+"T00:00:00.000Z")},period:{in:["MORNING","AFTERNOON"]},doctor:{is:{active:true,twoFactorOn:true,twoFactorSecret:{not:null}}}},
   include:{doctor:{select:{id:true,name:true}},appointments:{where:{status:"SCHEDULED"},select:{id:true}}},
   orderBy:[{date:"asc"},{startsAt:"asc"}],
   take:100
  });
  const options=await Promise.all(schedules.map(async item=>{
   const [unitOpen,held,assignment]=await Promise.all([
    isUnitOpenForSchedule(prisma,unitId,item.date.toISOString().slice(0,10),item.period,item.startsAt,item.endsAt),
    prisma.serviceRequest.count({where:{proposedPeriodScheduleId:item.id,status:"PROPOSAL_SENT",responseDeadlineAt:{gt:now}}}),
    prisma.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:unitId,doctorId:item.doctorId}}})
   ]);
   return {...item,unitOpen,held,assignment};
  }));
  res.json({responseDeadlineAt,schedules:options.filter(x=>x.unitOpen&&x.assignment&&x.appointments.length+x.held<x.capacity&&isWithinPeriodTimes(x.period,localTime(x.startsAt),localTime(x.endsAt))).map(x=>({id:x.id,date:x.date,startsAt:x.startsAt,endsAt:x.endsAt,period:x.period,specialty:x.specialty,doctor:x.doctor,remaining:x.capacity-x.appointments.length-x.held}))});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar os períodos para proposta."})}
});
app.patch("/api/reception/service-requests/:id",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{
 try{
  const d=z.object({status:z.enum(["IN_REVIEW","REFERRED","RESOLVED","CLOSED"]),orientation:z.string().trim().max(1000).optional().nullable()}).parse(req.body);
  const current=await prisma.serviceRequest.findUnique({where:{id:req.params.id},select:{id:true,healthUnitId:true,status:true}});
  if(!current)return res.status(404).json({error:"Solicitação não encontrada."});
  if(!await receptionUnitAccess(req.user,current.healthUnitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
  if(["CLOSED","CANCELLED","EXPIRED","CONFIRMED","COMPLETED"].includes(current.status))return res.status(409).json({error:"Esta solicitação já foi encerrada ou confirmada."});
  const item=await prisma.serviceRequest.update({where:{id:current.id},data:{status:d.status,orientation:d.orientation===undefined?undefined:d.orientation||null,handledById:req.user.id,handledAt:new Date()},include:{...serviceRequestInclude,patient:{select:{id:true,name:true}}}});
  await log(req.user.id,"SERVICE_REQUEST_UPDATED","ServiceRequest",item.id);
  res.json({request:{...item,statusLabel:serviceRequestStatusLabels[item.status],patient:{id:item.patient.id,name:item.patient.name}},message:"Solicitação atualizada."});
 }catch(e){logError(e,req);res.status(e.code==="P2025"?404:400).json({error:validationMessage(e)||"Não foi possível atualizar a solicitação."})}
});
app.patch("/api/reception/service-requests/:id/proposal",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{
 try{
  const d=z.object({periodScheduleId:z.string().uuid(),proposedStartsAt:z.string().datetime({offset:true}),orientation:z.string().trim().max(1000).optional().nullable()}).parse(req.body);
  const current=await prisma.serviceRequest.findUnique({where:{id:req.params.id},select:{id:true,healthUnitId:true,patientId:true,status:true}});
  if(!current)return res.status(404).json({error:"Solicitação não encontrada."});
  if(!await receptionUnitAccess(req.user,current.healthUnitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
  if(!["RECEIVED","IN_REVIEW","AWAITING_PATIENT","PROPOSAL_SENT"].includes(current.status))return res.status(409).json({error:"Esta solicitação não aceita uma nova proposta."});
  const now=new Date();
  const result=await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT "id" FROM "ServiceRequest" WHERE "id"=${current.id} FOR UPDATE`;
   const lockedRequest=await tx.serviceRequest.findUnique({where:{id:current.id},select:{id:true,healthUnitId:true,patientId:true,status:true}});
   if(!lockedRequest||!["RECEIVED","IN_REVIEW","AWAITING_PATIENT","PROPOSAL_SENT"].includes(lockedRequest.status))throw Object.assign(new Error("Esta solicitação não aceita uma nova proposta."),{status:409});
   // Serializa propostas do mesmo cidadão para impedir reservas simultâneas conflitantes.
   await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${lockedRequest.patientId} FOR UPDATE`;
   await tx.$queryRaw`SELECT "id" FROM "DoctorPeriodSchedule" WHERE "id"=${d.periodScheduleId} FOR UPDATE`;
   const schedule=await tx.doctorPeriodSchedule.findUnique({where:{id:d.periodScheduleId},include:{doctor:{select:{id:true,active:true,role:true,twoFactorOn:true,twoFactorSecret:true}},healthUnit:{select:{id:true,name:true,active:true}},appointments:{where:{status:"SCHEDULED"},select:{id:true}}}});
   if(!schedule||!schedule.active||schedule.healthUnitId!==lockedRequest.healthUnitId||!schedule.healthUnit?.active)throw Object.assign(new Error("O período escolhido não pertence a esta unidade ou não está mais disponível."),{status:409});
   if(!schedule.doctor?.active||schedule.doctor.role!=="DOCTOR"||!schedule.doctor.twoFactorOn||!schedule.doctor.twoFactorSecret)throw Object.assign(new Error("O médico não está habilitado para receber novos atendimentos."),{status:409});
   const deadline=await nextUnitResponseDeadline(tx,lockedRequest.healthUnitId,now);
   if(!await isUnitOpenAt(tx,lockedRequest.healthUnitId,now))throw Object.assign(new Error("As propostas só podem ser enviadas durante o horário de funcionamento da unidade."),{status:409});
   const proposedStartsAt=new Date(d.proposedStartsAt), proposedEndsAt=new Date(proposedStartsAt.getTime()+30*60000);
   if(proposedStartsAt<=deadline||proposedStartsAt<=now||proposedStartsAt<schedule.startsAt||proposedEndsAt>schedule.endsAt||saoPauloDate(proposedStartsAt)!==schedule.date.toISOString().slice(0,10))throw Object.assign(new Error("Escolha um horário de 30 minutos dentro do período e posterior ao prazo de resposta, que termina às 12h do próximo dia de funcionamento."),{status:400});
   const proposedTime=localTime(proposedStartsAt),proposedEnd=localTime(proposedEndsAt);
   if(!isWithinPeriodTimes(schedule.period,proposedTime,proposedEnd))throw Object.assign(new Error("O horário escolhido precisa ficar dentro do período de manhã ou tarde."),{status:400});
   const [appointmentConflict,proposalConflict]=await Promise.all([
    tx.appointment.findFirst({where:{status:"SCHEDULED",startsAt:{lt:proposedEndsAt,gt:new Date(proposedStartsAt.getTime()-30*60000)},OR:[{doctorId:schedule.doctorId},{patientId:lockedRequest.patientId}]},select:{id:true}}),
    tx.serviceRequest.findFirst({where:{id:{not:current.id},status:"PROPOSAL_SENT",responseDeadlineAt:{gt:now},proposedStartsAt:{lt:proposedEndsAt,gt:new Date(proposedStartsAt.getTime()-30*60000)},OR:[{proposedDoctorId:schedule.doctorId},{patientId:lockedRequest.patientId}]},select:{id:true}})
   ]);
   if(appointmentConflict||proposalConflict)throw Object.assign(new Error("Este horário já está reservado para este cidadão ou para o profissional. Escolha outro horário."),{status:409});
   if(!isAllowedOperatingSchedule(schedule.date.toISOString().slice(0,10),schedule.period)||!await isUnitOpenForSchedule(tx,schedule.healthUnitId,schedule.date.toISOString().slice(0,10),schedule.period,schedule.startsAt,schedule.endsAt))throw Object.assign(new Error("O período está fora do expediente da unidade ou possui um fechamento cadastrado."),{status:409});
   const assignment=await tx.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:schedule.healthUnitId,doctorId:schedule.doctorId}}});
   if(!assignment)throw Object.assign(new Error("O médico não está vinculado a esta unidade."),{status:409});
   await tx.serviceRequest.updateMany({where:{proposedPeriodScheduleId:schedule.id,status:"PROPOSAL_SENT",responseDeadlineAt:{lte:now}},data:{status:"EXPIRED",cancellationReason:"Prazo encerrado sem resposta do cidadão.",handledAt:now}});
   const [booked,held]=await Promise.all([
    tx.appointment.count({where:{periodScheduleId:schedule.id,status:"SCHEDULED"}}),
    tx.serviceRequest.count({where:{proposedPeriodScheduleId:schedule.id,status:"PROPOSAL_SENT",responseDeadlineAt:{gt:now},id:{not:current.id}}})
   ]);
   if(booked+held>=schedule.capacity)throw Object.assign(new Error("Este período já atingiu sua capacidade, considerando as propostas aguardando resposta."),{status:409});
   return tx.serviceRequest.update({where:{id:current.id},data:{status:"PROPOSAL_SENT",orientation:d.orientation===undefined?undefined:d.orientation||null,handledById:req.user.id,handledAt:now,proposedDoctorId:schedule.doctorId,proposedPeriodScheduleId:schedule.id,proposedStartsAt,proposalSentAt:now,responseDeadlineAt:deadline,appointmentId:null,cancellationReason:null},include:serviceRequestInclude});
  },{maxWait:10000,timeout:15000});
  await log(req.user.id,"SERVICE_REQUEST_PROPOSAL_SENT","ServiceRequest",result.id);
  res.json({request:{...result,statusLabel:serviceRequestStatusLabels[result.status]},message:"Proposta enviada. O cidadão poderá aceitar ou recusar até às 12h do próximo dia de funcionamento da unidade."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível enviar a proposta.")})}
});
app.patch("/api/patient/service-requests/:id/respond",auth(),roles("PATIENT"),async(req,res)=>{
 try{
  const {decision}=z.object({decision:z.enum(["ACCEPT","DECLINE"])}).parse(req.body);
  const result=await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT "id" FROM "ServiceRequest" WHERE "id"=${req.params.id} FOR UPDATE`;
   const current=await tx.serviceRequest.findUnique({where:{id:req.params.id},include:{proposedPeriodSchedule:true,proposedDoctor:{select:{id:true,name:true,active:true,role:true,twoFactorOn:true,twoFactorSecret:true}}}});
   if(!current||current.patientId!==req.user.id)throw Object.assign(new Error("Solicitação não encontrada."),{status:404});
   if(current.status!=="PROPOSAL_SENT")throw Object.assign(new Error("Esta proposta não está mais aguardando sua resposta."),{status:409});
   const now=new Date();
   // O bloqueio da linha do cidadão impede duas confirmações concorrentes em pedidos diferentes.
   await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${current.patientId} FOR UPDATE`;
   if(!current.responseDeadlineAt||current.responseDeadlineAt<=now){
    await tx.serviceRequest.update({where:{id:current.id},data:{status:"EXPIRED",cancellationReason:"Prazo encerrado sem resposta do cidadão.",handledAt:now}});
    return {expired:true};
   }
   if(decision==="DECLINE"){
    const item=await tx.serviceRequest.update({where:{id:current.id},data:{status:"CANCELLED",cancellationReason:"Proposta recusada pelo cidadão.",handledAt:now},include:serviceRequestInclude});
    return {item};
   }
   const schedule=current.proposedPeriodSchedule, proposedStartsAt=current.proposedStartsAt;
   if(!schedule||!proposedStartsAt||!schedule.active||proposedStartsAt<=now||proposedStartsAt<=current.responseDeadlineAt)throw Object.assign(new Error("O período proposto não está mais disponível. Entre em contato com a unidade."),{status:409});
   await tx.$queryRaw`SELECT "id" FROM "DoctorPeriodSchedule" WHERE "id"=${schedule.id} FOR UPDATE`;
   const [unit,doctor,assignment,booked,held]=await Promise.all([
    tx.healthUnit.findFirst({where:{id:schedule.healthUnitId,active:true}}),
    tx.user.findFirst({where:{id:schedule.doctorId,role:"DOCTOR",active:true,twoFactorOn:true,twoFactorSecret:{not:null}}}),
    tx.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:schedule.healthUnitId,doctorId:schedule.doctorId}}}),
    tx.appointment.count({where:{periodScheduleId:schedule.id,status:"SCHEDULED"}}),
    tx.serviceRequest.count({where:{proposedPeriodScheduleId:schedule.id,status:"PROPOSAL_SENT",responseDeadlineAt:{gt:now}}})
   ]);
   if(!unit||!doctor||!assignment||!isAllowedOperatingSchedule(schedule.date.toISOString().slice(0,10),schedule.period)||!await isUnitOpenForSchedule(tx,schedule.healthUnitId,schedule.date.toISOString().slice(0,10),schedule.period,schedule.startsAt,schedule.endsAt))throw Object.assign(new Error("A unidade, o médico ou o período não está mais habilitado para este atendimento."),{status:409});
   if(booked+held>schedule.capacity)throw Object.assign(new Error("A capacidade deste período foi alterada. A unidade precisa revisar a proposta."),{status:409});
   const proposedEndsAt=new Date(proposedStartsAt.getTime()+30*60000);
   const [appointmentConflict,proposalConflict]=await Promise.all([
    tx.appointment.findFirst({where:{status:"SCHEDULED",startsAt:{lt:proposedEndsAt,gt:new Date(proposedStartsAt.getTime()-30*60000)},id:{not:current.appointmentId||"__none__"},OR:[{doctorId:schedule.doctorId},{patientId:current.patientId}]},select:{id:true}}),
    tx.serviceRequest.findFirst({where:{id:{not:current.id},status:"PROPOSAL_SENT",responseDeadlineAt:{gt:now},proposedStartsAt:{lt:proposedEndsAt,gt:new Date(proposedStartsAt.getTime()-30*60000)},OR:[{proposedDoctorId:schedule.doctorId},{patientId:current.patientId}]},select:{id:true}})
   ]);
   if(appointmentConflict||proposalConflict)throw Object.assign(new Error("O horário proposto conflita com outro atendimento deste cidadão ou do profissional. A unidade precisará revisar a proposta."),{status:409});
   const appointment=await tx.appointment.create({data:{patientId:req.user.id,doctorId:schedule.doctorId,startsAt:proposedStartsAt,specialty:schedule.specialty,unit:unit.name,periodScheduleId:schedule.id}});
   const item=await tx.serviceRequest.update({where:{id:current.id},data:{status:"CONFIRMED",appointmentId:appointment.id,handledAt:now,cancellationReason:null},include:serviceRequestInclude});
   return {item,appointment};
  },{maxWait:10000,timeout:15000});
  if(result.expired)return res.status(410).json({error:"O prazo terminou às 12h. Esta proposta expirou e a vaga foi liberada."});
  if(result.item.status==="CANCELLED")await log(req.user.id,"SERVICE_REQUEST_PROPOSAL_DECLINED","ServiceRequest",result.item.id);
  else {await log(req.user.id,"SERVICE_REQUEST_CONFIRMED","ServiceRequest",result.item.id);await log(req.user.id,"APPOINTMENT_CREATED_FROM_SERVICE_REQUEST","Appointment",result.appointment.id);}
  res.json({request:{...result.item,statusLabel:serviceRequestStatusLabels[result.item.status]},appointment:result.appointment,message:decision==="ACCEPT"?"Atendimento confirmado com sucesso.":"Proposta recusada. A vaga foi liberada."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível registrar sua resposta.")})}
});
app.get("/api/reception/units",auth(),roles("RECEPTIONIST"),async(req,res)=>{const assignments=await prisma.healthUnitStaff.findMany({where:{userId:req.user.id,healthUnit:{is:{active:true}}},include:{healthUnit:{select:{id:true,name:true,municipality:true}}},orderBy:{createdAt:"asc"}});res.json({units:assignments.map(x=>x.healthUnit)});});
app.get("/api/reception/appointments",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{try{const unitId=String(req.query.unitId||"");if(!z.string().uuid().safeParse(unitId).success)return res.status(400).json({error:"Selecione uma unidade válida."});if(!await receptionUnitAccess(req.user,unitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});const day=saoPauloDate(),start=new Date(day+"T00:00:00-03:00"),end=new Date(start.getTime()+86400000);const appointments=await prisma.appointment.findMany({where:{status:"SCHEDULED",startsAt:{gte:start,lt:end},OR:[{periodSchedule:{is:{healthUnitId:unitId}}},{slot:{is:{healthUnitId:unitId}}}],receptionCheckIn:{is:null}},include:{patient:{select:{name:true,cpf:true,susCard:true}},doctor:{select:{name:true}}},orderBy:{startsAt:"asc"},take:200});res.json({appointments:appointments.map(a=>({id:a.id,startsAt:a.startsAt,patient:{name:a.patient.name,cpf:cpfMask(a.patient.cpf),susCard:susMask(a.patient.susCard)},doctor:a.doctor.name}))});}catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar os agendamentos da unidade."})}});
app.patch("/api/reception/appointments/:id/no-show",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{try{
 const {unitId}=z.object({unitId:z.string().uuid()}).parse(req.body);
 if(!await receptionUnitAccess(req.user,unitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
 const updated=await prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT "id" FROM "HealthUnit" WHERE "id"=${unitId} FOR UPDATE`;
  const appointment=await tx.appointment.findUnique({where:{id:req.params.id},include:{periodSchedule:{select:{healthUnitId:true}},slot:{select:{healthUnitId:true}}}});
  if(!appointment||appointment.status!=="SCHEDULED"||saoPauloDate(appointment.startsAt)!==saoPauloDate())throw Object.assign(new Error("Agendamento não encontrado, encerrado ou não é de hoje."),{status:409});
  if((appointment.periodSchedule?.healthUnitId||appointment.slot?.healthUnitId)!==unitId)throw Object.assign(new Error("Este agendamento pertence a outra unidade."),{status:403});
  if(appointment.startsAt>new Date())throw Object.assign(new Error("Só é possível registrar ausência após o horário do agendamento."),{status:409});
  if(await tx.receptionCheckIn.findUnique({where:{appointmentId:appointment.id}}))throw Object.assign(new Error("O paciente já teve a chegada confirmada; atualize a fila."),{status:409});
  const result=await tx.appointment.updateMany({where:{id:appointment.id,status:"SCHEDULED"},data:{status:"NO_SHOW"}});
  if(!result.count)throw Object.assign(new Error("O agendamento já foi atualizado."),{status:409});
  return appointment.id;
 });
 await log(req.user.id,"RECEPTION_NO_SHOW","Appointment",updated);
 res.json({message:"Ausência registrada. O agendamento foi marcado como não comparecimento."});
 }catch(e){logError(e,req);res.status(e.status||(e.code==="P2002"?409:400)).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível registrar a ausência.")})}});

app.get("/api/reception/queue",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{try{const unitId=String(req.query.unitId||"");if(!z.string().uuid().safeParse(unitId).success)return res.status(400).json({error:"Selecione uma unidade válida."});if(!await receptionUnitAccess(req.user,unitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});const day=saoPauloDate(),serviceDate=new Date(day+"T00:00:00.000Z"),start=new Date(day+"T00:00:00-03:00"),end=new Date(start.getTime()+86400000);const [rows,noShows]=await Promise.all([prisma.receptionCheckIn.findMany({where:{healthUnitId:unitId,serviceDate},include:{appointment:{include:{patient:{select:{name:true,cpf:true,susCard:true}},doctor:{select:{name:true}}}}},orderBy:{queueNumber:"asc"}}),prisma.appointment.findMany({where:{status:"NO_SHOW",startsAt:{gte:start,lt:end},OR:[{periodSchedule:{is:{healthUnitId:unitId}}},{slot:{is:{healthUnitId:unitId}}}]},include:{patient:{select:{name:true,cpf:true,susCard:true}},doctor:{select:{name:true}}},orderBy:{startsAt:"asc"}})]);res.json({queue:rows.map(x=>({id:x.id,queueNumber:x.queueNumber,status:x.status,appointmentStatus:x.appointment.status,appointmentId:x.appointmentId,startsAt:x.appointment.startsAt,patient:{name:x.appointment.patient.name,cpf:cpfMask(x.appointment.patient.cpf),susCard:susMask(x.appointment.patient.susCard)},doctor:x.appointment.doctor.name})),noShows:noShows.map(x=>({id:x.id,startsAt:x.startsAt,appointmentStatus:x.status,patient:{name:x.patient.name,cpf:cpfMask(x.patient.cpf),susCard:susMask(x.patient.susCard)},doctor:x.doctor.name}))});}catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar a fila."})}});
app.post("/api/reception/check-in",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{try{const d=z.object({appointmentId:z.string().uuid(),unitId:z.string().uuid()}).parse(req.body);if(!await receptionUnitAccess(req.user,d.unitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});const dateText=saoPauloDate(),serviceDate=new Date(dateText+"T00:00:00.000Z");const item=await prisma.$transaction(async tx=>{await tx.$queryRaw`SELECT "id" FROM "HealthUnit" WHERE "id"=${d.unitId} FOR UPDATE`;const a=await tx.appointment.findUnique({where:{id:d.appointmentId},include:{periodSchedule:{select:{healthUnitId:true}},slot:{select:{healthUnitId:true}}}});if(!a||a.status!=="SCHEDULED"||saoPauloDate(a.startsAt)!==dateText)throw Object.assign(new Error("Agendamento não encontrado, cancelado ou não é de hoje."),{status:409});if((a.periodSchedule?.healthUnitId||a.slot?.healthUnitId)!==d.unitId)throw Object.assign(new Error("Este agendamento pertence a outra unidade."),{status:403});if(await tx.receptionCheckIn.findUnique({where:{appointmentId:a.id}}))throw Object.assign(new Error("A chegada deste paciente já foi confirmada."),{status:409});const count=await tx.receptionCheckIn.count({where:{healthUnitId:d.unitId,serviceDate}});return tx.receptionCheckIn.create({data:{appointmentId:a.id,healthUnitId:d.unitId,serviceDate,queueNumber:count+1,checkedInById:req.user.id}})});await log(req.user.id,"RECEPTION_CHECK_IN","ReceptionCheckIn",item.id);res.status(201).json({checkIn:item,message:"Chegada confirmada. Paciente adicionado à fila."});}catch(e){logError(e,req);res.status(e.status||(e.code==="P2002"?409:400)).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível confirmar a chegada.")})}});
app.patch("/api/reception/check-ins/:id/status",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{try{const d=z.object({status:z.enum(["WAITING","CALLED"])}).parse(req.body);const result=await prisma.$transaction(async tx=>{await tx.$queryRaw`SELECT "id" FROM "ReceptionCheckIn" WHERE "id"=${req.params.id} FOR UPDATE`;const current=await tx.receptionCheckIn.findUnique({where:{id:req.params.id},include:{appointment:{select:{status:true}}}});if(!current)throw Object.assign(new Error("Registro da fila não encontrado."),{status:404});if(!await receptionUnitAccess(req.user,current.healthUnitId))throw Object.assign(new Error("Você não está vinculado a esta unidade."),{status:403});if(current.appointment.status!=="SCHEDULED")throw Object.assign(new Error("Este atendimento já foi finalizado ou atualizado; a situação da fila não pode mais ser alterada."),{status:409});if(current.status===d.status)return current;return tx.receptionCheckIn.update({where:{id:current.id},data:{status:d.status}})});if(result.status!==d.status)await log(req.user.id,d.status==="CALLED"?"RECEPTION_PATIENT_CALLED":"RECEPTION_PATIENT_RETURNED","ReceptionCheckIn",result.id);res.json({checkIn:result,message:d.status==="CALLED"?"Paciente marcado como chamado.":"Paciente voltou para a fila."});}catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível atualizar a fila."})}});
// A recepção confirma chegada e organiza a fila; somente o médico conclui a consulta com registro clínico.

app.get("/api/appointments",auth(),roles("PATIENT","DOCTOR","ADMIN"),async(req,res)=>{const where=req.user.role==="PATIENT"?{patientId:req.user.id}:req.user.role==="DOCTOR"?{doctorId:req.user.id}:{};const rows=await prisma.appointment.findMany({where,include:{patient:{select:{id:true,name:true,cpf:true,susCard:true,phone:true}},doctor:{select:{name:true}},periodSchedule:{select:{id:true,period:true,startsAt:true,endsAt:true,healthUnitId:true,doctorId:true}},receptionCheckIn:{select:{status:true,healthUnitId:true}}},orderBy:{startsAt:"asc"}});res.json({appointments:rows.map(a=>({id:a.id,startsAt:a.startsAt,specialty:a.specialty,unit:a.unit,status:a.status,checkInStatus:req.user.role==="PATIENT"?undefined:a.receptionCheckIn?.status||null,doctor:a.doctor.name,periodSchedule:a.periodSchedule?{id:a.periodSchedule.id,period:a.periodSchedule.period,startsAt:a.periodSchedule.startsAt,endsAt:a.periodSchedule.endsAt,healthUnitId:a.periodSchedule.healthUnitId,doctorId:a.periodSchedule.doctorId}:null,patient:req.user.role==="PATIENT"?undefined:{id:a.patient.id,name:a.patient.name,cpf:cpfMask(a.patient.cpf),susCard:susMask(a.patient.susCard),phone:a.patient.phone}}))})});
app.post("/api/appointments",auth(),roles("PATIENT"),async(req,res)=>{
 try{
  const d=z.object({periodScheduleId:z.string().uuid().optional(),slotId:z.string().uuid().optional()}).refine(v=>Boolean(v.periodScheduleId||v.slotId),"Selecione um período.");
  const input=d.parse(req.body);
  const a=await prisma.$transaction(async tx=>{
   if(input.periodScheduleId){
    await tx.$queryRaw`SELECT "id" FROM "DoctorPeriodSchedule" WHERE "id" = ${input.periodScheduleId} FOR UPDATE`;
    const schedule=await tx.doctorPeriodSchedule.findUnique({where:{id:input.periodScheduleId},include:{appointments:{where:{status:"SCHEDULED"},select:{id:true}}}});
    const held=await tx.serviceRequest.count({where:{proposedPeriodScheduleId:input.periodScheduleId,status:"PROPOSAL_SENT",responseDeadlineAt:{gt:new Date()}}});
    if(!schedule||!schedule.active||schedule.endsAt<=new Date()||schedule.appointments.length+held>=schedule.capacity||!isAllowedOperatingSchedule(schedule.date.toISOString().slice(0,10),schedule.period)||saoPauloDate(schedule.startsAt)!==schedule.date.toISOString().slice(0,10)||!isWithinPeriodTimes(schedule.period,localTime(schedule.startsAt),localTime(schedule.endsAt)))throw Object.assign(new Error("Este período não está mais disponível ou está fora dos dias permitidos."),{status:409});
    const [unit,doctor,assignment]=await Promise.all([tx.healthUnit.findFirst({where:{id:schedule.healthUnitId,active:true}}),tx.user.findFirst({where:{id:schedule.doctorId,role:"DOCTOR",active:true,twoFactorOn:true,twoFactorSecret:{not:null}}}),tx.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:schedule.healthUnitId,doctorId:schedule.doctorId}}})]);
    if(!unit||!doctor||!assignment)throw Object.assign(new Error("A unidade ou o profissional não está mais habilitado para agendamentos."),{status:409});
    if(!await isUnitOpenForSchedule(tx,schedule.healthUnitId,schedule.date.toISOString().slice(0,10),schedule.period,schedule.startsAt,schedule.endsAt))throw Object.assign(new Error("A unidade está fechada nesta data ou o período está fora do horário de funcionamento."),{status:409});
    return tx.appointment.create({data:{patientId:req.user.id,doctorId:schedule.doctorId,startsAt:schedule.startsAt,specialty:schedule.specialty,unit:unit.name,periodScheduleId:schedule.id}});
   }
   const slot=await tx.scheduleSlot.findFirst({where:{id:input.slotId,isOpen:true,startsAt:{gt:new Date()},doctor:{is:{active:true,twoFactorOn:true,twoFactorSecret:{not:null}}},healthUnit:{is:{active:true}}}});
   const legacyPeriod=localTime(slot?.startsAt||new Date())<"12:00"?"MORNING":"AFTERNOON";
   if(!slot||!isOperatingDate(saoPauloDate(slot.startsAt))||!isWithinAllowedHours(slot.startsAt)||!await isUnitOpenForSchedule(tx,slot.healthUnitId,saoPauloDate(slot.startsAt),legacyPeriod,slot.startsAt,new Date(slot.startsAt.getTime()+30*60000)))throw Object.assign(new Error("Este horário não está mais disponível ou está fora do funcionamento permitido da unidade."),{status:409});
   const assignment=await tx.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:slot.healthUnitId,doctorId:slot.doctorId}}});
   if(!slot.healthUnitId||!assignment)throw Object.assign(new Error("A unidade ou o vínculo do profissional não está mais ativo."),{status:409});
   const claimed=await tx.scheduleSlot.updateMany({where:{id:slot.id,isOpen:true},data:{isOpen:false}});
   if(claimed.count!==1)throw Object.assign(new Error("Este horário acabou de ser reservado."),{status:409});
   return tx.appointment.create({data:{patientId:req.user.id,doctorId:slot.doctorId,startsAt:slot.startsAt,specialty:slot.specialty,unit:slot.unit,slotId:slot.id}});
  });
  await log(req.user.id,"APPOINTMENT_CREATED","Appointment",a.id);
  res.status(201).json({appointment:a});
 }catch(e){logError(e,req);res.status(e.status||(e.code==="P2002"?409:400)).json({error:publicErrorMessage(e,"Não foi possível agendar.")})}
});
app.patch("/api/appointments/:id/cancel",auth(),roles("PATIENT","ADMIN"),async(req,res)=>{const a=await prisma.appointment.findUnique({where:{id:req.params.id}});if(!a)return res.status(404).json({error:"Agendamento não encontrado."});if(req.user.role==="PATIENT"&&a.patientId!==req.user.id)return res.status(403).json({error:"Você não pode alterar este agendamento."});if(!["PATIENT","ADMIN"].includes(req.user.role))return res.status(403).json({error:"Ação não permitida."});if(a.status!=="SCHEDULED")return res.status(409).json({error:"Agendamento não está ativo."});const updated=await prisma.$transaction(async tx=>{const item=await tx.appointment.update({where:{id:a.id},data:{status:"CANCELLED",cancelledAt:new Date()}});if(item.slotId)await tx.scheduleSlot.update({where:{id:item.slotId},data:{isOpen:true}});await tx.serviceRequest.updateMany({where:{appointmentId:item.id},data:{status:"CANCELLED",cancellationReason:"Atendimento confirmado cancelado pelo cidadão.",handledAt:new Date()}});return item});await log(req.user.id,"APPOINTMENT_CANCELLED","Appointment",a.id);res.json({appointment:updated})});
app.get("/api/vaccines",async(q,s)=>{
 const now=new Date();
 await prisma.immunizationEvent.updateMany({where:{active:true,endsAt:{lt:now},archivedAt:null},data:{active:false,archivedAt:now}});
 const [vaccines,calendar]=await Promise.all([prisma.vaccine.findMany({where:{active:true},orderBy:{name:"asc"}}),prisma.immunizationEvent.findMany({where:{active:true,OR:[{endsAt:null},{endsAt:{gte:now}}]},orderBy:{startsAt:"asc"}})]);
 s.json({vaccines,calendar});
});
app.get("/api/admin/vaccines",auth(),roles("NURSE","ADMIN"),async(req,res)=>{const vaccines=await prisma.vaccine.findMany({orderBy:{updatedAt:"desc"}});res.json({vaccines})});
app.post("/api/vaccines",auth(),roles("NURSE","ADMIN"),async(req,res)=>{try{const d=z.object({name:z.string().min(2).max(120),description:z.string().min(5).max(1000),targetGroup:z.string().min(2).max(240),doses:z.string().min(1).max(120),imageData:imageSchema}).parse(req.body);const v=await prisma.vaccine.create({data:d});await log(req.user.id,"VACCINE_CREATED","Vaccine",v.id);res.status(201).json({vaccine:v})}catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Dados inválidos."})}});
app.patch("/api/vaccines/:id",auth(),roles("NURSE","ADMIN"),async(req,res)=>{try{const d=z.object({name:z.string().min(2).max(120).optional(),description:z.string().min(5).max(1000).optional(),targetGroup:z.string().min(2).max(240).optional(),doses:z.string().min(1).max(120).optional(),imageData:imageSchema,active:z.boolean().optional()}).parse(req.body);const v=await prisma.vaccine.update({where:{id:req.params.id},data:d});await log(req.user.id,"VACCINE_UPDATED","Vaccine",v.id);res.json({vaccine:v})}catch(e){logError(e,req);res.status(e.code==="P2025"?404:400).json({error:validationMessage(e)||"Não foi possível atualizar a vacina."})}});
app.get("/api/admin/immunization-events",auth(),roles("NURSE","ADMIN"),async(req,res)=>{const now=new Date();await prisma.immunizationEvent.updateMany({where:{active:true,endsAt:{lt:now},archivedAt:null},data:{active:false,archivedAt:now}});const events=await prisma.immunizationEvent.findMany({orderBy:{createdAt:"desc"},include:{editions:{select:{id:true,title:true,startsAt:true,endsAt:true,active:true}}}});res.json({events})});
app.post("/api/immunization-events",auth(),roles("NURSE","ADMIN"),async(req,res)=>{
 try{const d=z.object({title:z.string().min(3).max(120),description:z.string().min(5).max(1000),startsAt:z.string().datetime(),endsAt:z.string().datetime(),unit:z.string().min(2).max(120),imageData:imageSchema,parentCampaignId:z.string().uuid().optional()}).parse(req.body);const start=new Date(d.startsAt),end=new Date(d.endsAt);if(end<start)return res.status(400).json({error:"A data final deve ser posterior à inicial."});const event=await prisma.immunizationEvent.create({data:{...d,startsAt:start,endsAt:end}});await log(req.user.id,"IMMUNIZATION_EVENT_CREATED","ImmunizationEvent",event.id);res.status(201).json({event})}catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível cadastrar a campanha."})}
});
app.patch("/api/immunization-events/:id",auth(),roles("NURSE","ADMIN"),async(req,res)=>{try{const d=z.object({title:z.string().min(3).max(120).optional(),description:z.string().min(5).max(1000).optional(),startsAt:z.string().datetime().optional(),endsAt:z.string().datetime().optional(),unit:z.string().min(2).max(120).optional(),imageData:imageSchema,active:z.boolean().optional()}).parse(req.body);const data={...d};if(d.startsAt)data.startsAt=new Date(d.startsAt);if(d.endsAt)data.endsAt=new Date(d.endsAt);const event=await prisma.immunizationEvent.update({where:{id:req.params.id},data});await log(req.user.id,"IMMUNIZATION_EVENT_UPDATED","ImmunizationEvent",event.id);res.json({event})}catch(e){logError(e,req);res.status(e.code==="P2025"?404:400).json({error:validationMessage(e)||"Não foi possível atualizar a campanha."})}});
app.post("/api/immunization-events/:id/reuse",auth(),roles("NURSE","ADMIN"),async(req,res)=>{try{const old=await prisma.immunizationEvent.findUnique({where:{id:req.params.id}});if(!old)return res.status(404).json({error:"Campanha anterior não encontrada."});const d=z.object({title:z.string().min(3).max(120).optional(),description:z.string().min(5).max(1000).optional(),startsAt:z.string().datetime(),endsAt:z.string().datetime(),unit:z.string().min(2).max(120).optional(),imageData:imageSchema}).parse(req.body);const start=new Date(d.startsAt),end=new Date(d.endsAt);if(end<start)return res.status(400).json({error:"A data final deve ser posterior à inicial."});const event=await prisma.immunizationEvent.create({data:{title:d.title||old.title,description:d.description||old.description,startsAt:start,endsAt:end,unit:d.unit||old.unit,imageData:d.imageData===undefined?old.imageData:d.imageData,parentCampaignId:old.parentCampaignId||old.id}});await log(req.user.id,"IMMUNIZATION_EVENT_REUSED","ImmunizationEvent",event.id);res.status(201).json({event,message:"Nova edição criada a partir da campanha anterior."})}catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível reutilizar a campanha."})}});
app.get("/api/staff/patients",auth(),roles("DOCTOR","ADMIN"),async(req,res)=>{
 let patientIds;
 if(req.user.role==="DOCTOR"){
  const assigned=await prisma.appointment.findMany({where:{doctorId:req.user.id},select:{patientId:true},distinct:["patientId"]});
  patientIds=assigned.map(x=>x.patientId);
 }
 const p=await prisma.user.findMany({where:{role:"PATIENT",active:true,...(patientIds?{id:{in:patientIds}}:{})},select:{id:true,name:true,cpf:true,susCard:true,phone:true}});
 res.json({patients:p.map(x=>({...x,cpf:cpfMask(x.cpf),susCard:susMask(x.susCard)}))});
});

const privatePdfExists=async key=>{
 const {get}=await import("@vercel/blob");
 const stored=await get(key,{access:"private"});
 if(!stored?.stream||stored.blob?.contentType!=="application/pdf")return false;
 await stored.stream.cancel().catch(()=>{});
 return true;
};
/* Documentos de designação RT: upload e leitura somente por administrador autenticado com 2FA. */
app.post("/api/admin/pharmacy/locations/:locationId/technical-responsibility/document",auth(),roles("ADMIN"),express.raw({type:"application/pdf",limit:"4mb"}),async(req,res)=>{
 let pathname;
 try{
  if(!Buffer.isBuffer(req.body)||req.body.length<12||req.body.length>4*1024*1024)return res.status(400).json({error:"Envie um PDF válido de até 4 MB."});
  const pdfStart=req.body.subarray(0,5).toString("ascii"),tail=req.body.subarray(Math.max(0,req.body.length-2048)).toString("latin1");
  if(pdfStart!=="%PDF-"||!/%%EOF\s*$/.test(tail))return res.status(400).json({error:"O arquivo não corresponde a um PDF válido."});
  const location=await prisma.pharmacyLocation.findUnique({where:{id:req.params.locationId},select:{id:true,active:true,habilitationStatus:true}});
  if(!location||!location.active||location.habilitationStatus!=="ACTIVE")return res.status(409).json({error:"A farmácia precisa estar ativa e habilitada para anexar o documento."});
  pathname="pharmacy/technical-responsibility/"+location.id+"/"+crypto.randomUUID()+".pdf";
  const {put}=await import("@vercel/blob");
  const blob=await put(pathname,req.body,{access:"private",contentType:"application/pdf",addRandomSuffix:false});
  await log(req.user.id,"PHARMACY_RT_DOCUMENT_UPLOADED","PharmacyLocation",location.id);
  res.status(201).json({key:blob.pathname,message:"Documento PDF enviado ao armazenamento institucional privado."});
 }catch(e){logError(e,req);res.status(e.status||500).json({error:e.status===413?"O PDF excede o limite de 4 MB.": "Não foi possível armazenar o documento privado."})}
});
app.delete("/api/admin/pharmacy/locations/:locationId/technical-responsibility/document",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({key:z.string().min(20).max(500)}).parse(req.body);
  const prefix="pharmacy/technical-responsibility/"+req.params.locationId+"/";
  if(!d.key.startsWith(prefix)||!d.key.endsWith(".pdf"))return res.status(400).json({error:"Referência de documento inválida."});
  const linked=await prisma.pharmacyTechnicalResponsibility.findFirst({where:{appointmentDocumentKey:d.key},select:{id:true}});
  if(linked)return res.status(409).json({error:"O documento já está vinculado a uma designação e não pode ser removido por esta operação."});
  const {del}=await import("@vercel/blob");
  await del(d.key);
  await log(req.user.id,"PHARMACY_RT_DOCUMENT_UPLOAD_CANCELLED","PharmacyLocation",req.params.locationId);
  res.json({message:"Documento não vinculado removido do armazenamento privado."});
 }catch(e){logError(e,req);res.status(400).json({error:"Não foi possível remover o documento não vinculado."})}
});
app.get("/api/admin/pharmacy/technical-responsibilities/:id/document",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const appointment=await prisma.pharmacyTechnicalResponsibility.findUnique({where:{id:req.params.id},select:{id:true,pharmacyLocationId:true,appointmentDocumentKey:true}});
  if(!appointment||!appointment.appointmentDocumentKey)return res.status(404).json({error:"Documento da designação não encontrado."});
  const expectedPrefix="pharmacy/technical-responsibility/"+appointment.pharmacyLocationId+"/";
  if(!appointment.appointmentDocumentKey.startsWith(expectedPrefix))return res.status(404).json({error:"Referência do documento inválida."});
  const {get}=await import("@vercel/blob");
  const file=await get(appointment.appointmentDocumentKey,{access:"private"});
  if(!file?.stream||file.blob?.contentType!=="application/pdf")return res.status(404).json({error:"Arquivo PDF não encontrado no armazenamento privado."});
  await log(req.user.id,"PHARMACY_RT_DOCUMENT_ACCESSED","PharmacyTechnicalResponsibility",appointment.id);
  res.setHeader("Content-Type","application/pdf");
  res.setHeader("Content-Disposition",'attachment; filename="documento-responsabilidade-tecnica.pdf"');
  res.setHeader("Cache-Control","private, no-store, max-age=0");
  res.setHeader("X-Content-Type-Options","nosniff");
  if(file.blob?.size)res.setHeader("Content-Length",String(file.blob.size));
  Readable.fromWeb(file.stream).on("error",error=>{logError(error,req);if(!res.headersSent)res.status(502).end();else res.destroy(error)}).pipe(res);
 }catch(e){logError(e,req);if(!res.headersSent)res.status(500).json({error:"Não foi possível consultar o documento privado."})}
});

/* Designação formal de responsável técnico farmacêutico.
 * O documento PDF deve ter sido enviado ao armazenamento privado por rota autenticada.
 */
app.get("/api/admin/pharmacy/locations/:locationId/technical-responsibility",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const location=await prisma.pharmacyLocation.findUnique({where:{id:req.params.locationId},select:{id:true,name:true}});
  if(!location)return res.status(404).json({error:"Farmácia não encontrada."});
  const appointments=await prisma.pharmacyTechnicalResponsibility.findMany({
   where:{pharmacyLocationId:location.id},
   include:{professional:{select:{id:true,name:true,email:true,active:true,twoFactorOn:true}},appointedBy:{select:{id:true,name:true}},endedBy:{select:{id:true,name:true}}},
   orderBy:[{createdAt:"desc"}],take:100
  });
  res.json({location,appointments});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível consultar as designações de responsabilidade técnica."})}
});
app.post("/api/admin/pharmacy/locations/:locationId/technical-responsibility",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({
   professionalUserId:z.string().uuid(),
   registrationCouncil:z.string().trim().min(2).max(40),
   registrationNumber:z.string().trim().min(2).max(80),
   appointmentDocumentKey:z.string().trim().min(20).max(500),
   validFrom:z.string().datetime(),
   validUntil:z.string().datetime().optional().nullable()
  }).parse(req.body);
  const from=new Date(d.validFrom),until=d.validUntil?new Date(d.validUntil):null,now=new Date();
  if(!d.appointmentDocumentKey.startsWith("pharmacy/technical-responsibility/"+req.params.locationId+"/")||!d.appointmentDocumentKey.endsWith(".pdf"))return res.status(400).json({error:"Envie o documento comprobatório pelo formulário antes de registrar a designação."});
  if(!await privatePdfExists(d.appointmentDocumentKey))return res.status(409).json({error:"O PDF não foi localizado no armazenamento privado. Envie o documento novamente."});
  if(until&&until<=from)return res.status(400).json({error:"O fim da vigência deve ser posterior ao início."});
  if(until&&until<=now)return res.status(400).json({error:"A vigência informada já terminou."});
  const [location,professional]=await Promise.all([
   prisma.pharmacyLocation.findUnique({where:{id:req.params.locationId},select:{id:true,active:true,habilitationStatus:true,habilitatedFrom:true,habilitatedUntil:true,healthUnitId:true,healthUnit:{select:{active:true}}}}),
   prisma.user.findUnique({where:{id:d.professionalUserId},select:{id:true,name:true,role:true,active:true,twoFactorOn:true,twoFactorSecret:true}})
  ]);
  if(!location||!location.active||location.habilitationStatus!=="ACTIVE"||(location.habilitatedFrom&&location.habilitatedFrom>now)||(location.habilitatedUntil&&location.habilitatedUntil<=now)||(location.healthUnitId&&!location.healthUnit?.active))return res.status(409).json({error:"A farmácia precisa estar ativa e com habilitação vigente."});
  if(!professional||professional.role!=="PHARMACIST"||!professional.active||!professional.twoFactorOn||!professional.twoFactorSecret)return res.status(409).json({error:"O responsável técnico deve ser um farmacêutico ativo com autenticação em duas etapas configurada."});
  if(location.healthUnitId){
   const linked=await prisma.healthUnitStaff.findUnique({where:{healthUnitId_userId:{healthUnitId:location.healthUnitId,userId:professional.id}},select:{id:true}});
   if(!linked)return res.status(409).json({error:"O farmacêutico precisa estar vinculado à unidade da farmácia."});
  }
  const appointment=await prisma.$transaction(async tx=>{
   const current=await tx.pharmacyTechnicalResponsibility.findFirst({where:{pharmacyLocationId:location.id,status:"ACTIVE"},select:{id:true}});
   if(current)throw Object.assign(new Error("Já existe um responsável técnico ativo. Use a operação de substituição formal."),{status:409});
   return tx.pharmacyTechnicalResponsibility.create({data:{
    pharmacyLocationId:location.id,professionalUserId:professional.id,
    registrationCouncil:d.registrationCouncil,registrationNumber:d.registrationNumber,
    appointmentDocumentKey:d.appointmentDocumentKey,validFrom:from,validUntil:until,
    appointedById:req.user.id,status:"ACTIVE"
   },include:{professional:{select:{id:true,name:true}},appointedBy:{select:{id:true,name:true}}}});
  },{isolationLevel:"Serializable",maxWait:10000,timeout:15000});
  await log(req.user.id,"PHARMACY_RT_APPOINTED","PharmacyTechnicalResponsibility",appointment.id);
  res.status(201).json({appointment,message:"Designação registrada. O documento deve permanecer disponível no armazenamento institucional privado indicado pela chave informada."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:e.code==="P2002"?"Já existe uma designação ativa para esta farmácia.":validationMessage(e)||"Não foi possível registrar a designação."})}
});
app.post("/api/admin/pharmacy/technical-responsibilities/:id/end",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({reason:z.string().trim().min(10).max(500)}).parse(req.body);
  const ended=await prisma.$transaction(async tx=>{
   const current=await tx.pharmacyTechnicalResponsibility.findUnique({where:{id:req.params.id},select:{id:true,status:true,pharmacyLocationId:true}});
   if(!current)throw Object.assign(new Error("Designação não encontrada."),{status:404});
   if(current.status!=="ACTIVE")throw Object.assign(new Error("A designação não está ativa."),{status:409});
   return tx.pharmacyTechnicalResponsibility.update({where:{id:current.id},data:{status:"ENDED",endedById:req.user.id,endedAt:new Date(),endReason:d.reason}});
  },{isolationLevel:"Serializable",maxWait:10000,timeout:15000});
  await log(req.user.id,"PHARMACY_RT_ENDED","PharmacyTechnicalResponsibility",ended.id);
  res.json({appointment:ended,message:"Designação encerrada. O histórico foi preservado; permissões operacionais devem ser revisadas separadamente."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível encerrar a designação."})}
});
app.post("/api/admin/pharmacy/technical-responsibilities/:id/replace",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({
   professionalUserId:z.string().uuid(),registrationCouncil:z.string().trim().min(2).max(40),
   registrationNumber:z.string().trim().min(2).max(80),appointmentDocumentKey:z.string().trim().min(20).max(500),
   validFrom:z.string().datetime(),validUntil:z.string().datetime().optional().nullable(),
   reason:z.string().trim().min(10).max(500)
  }).parse(req.body);
  const from=new Date(d.validFrom),until=d.validUntil?new Date(d.validUntil):null,now=new Date();
  if(until&&until<=from)return res.status(400).json({error:"O fim da vigência deve ser posterior ao início."});
  if(until&&until<=now)return res.status(400).json({error:"A vigência informada já terminou."});
  const prior=await prisma.pharmacyTechnicalResponsibility.findUnique({where:{id:req.params.id},select:{id:true,pharmacyLocationId:true,status:true}});
  if(!prior)return res.status(404).json({error:"Designação atual não encontrada."});
  if(!d.appointmentDocumentKey.startsWith("pharmacy/technical-responsibility/"+prior.pharmacyLocationId+"/")||!d.appointmentDocumentKey.endsWith(".pdf"))return res.status(400).json({error:"Envie o documento comprobatório pelo formulário antes de substituir a designação."});
  if(!await privatePdfExists(d.appointmentDocumentKey))return res.status(409).json({error:"O PDF da nova designação não foi localizado no armazenamento privado. Envie o documento novamente."});
  const professional=await prisma.user.findUnique({where:{id:d.professionalUserId},select:{id:true,name:true,role:true,active:true,twoFactorOn:true,twoFactorSecret:true}});
  if(!professional||professional.role!=="PHARMACIST"||!professional.active||!professional.twoFactorOn||!professional.twoFactorSecret)return res.status(409).json({error:"O novo responsável deve ser um farmacêutico ativo com autenticação em duas etapas configurada."});
  const location=await prisma.pharmacyLocation.findUnique({where:{id:prior.pharmacyLocationId},select:{id:true,active:true,habilitationStatus:true,habilitatedFrom:true,habilitatedUntil:true,healthUnitId:true,healthUnit:{select:{active:true}}}});
  if(!location||!location.active||location.habilitationStatus!=="ACTIVE"||(location.habilitatedFrom&&location.habilitatedFrom>now)||(location.habilitatedUntil&&location.habilitatedUntil<=now)||(location.healthUnitId&&!location.healthUnit?.active))return res.status(409).json({error:"A farmácia precisa estar ativa e com habilitação vigente."});
  if(location.healthUnitId&&!await prisma.healthUnitStaff.findUnique({where:{healthUnitId_userId:{healthUnitId:location.healthUnitId,userId:professional.id}},select:{id:true}}))return res.status(409).json({error:"O novo responsável precisa estar vinculado à unidade da farmácia."});
  const result=await prisma.$transaction(async tx=>{
   const current=await tx.pharmacyTechnicalResponsibility.findUnique({where:{id:prior.id}});
   if(!current||current.status!=="ACTIVE")throw Object.assign(new Error("A designação atual não está ativa; atualize a tela."),{status:409});
   if(current.professionalUserId===professional.id)throw Object.assign(new Error("Selecione um profissional diferente do responsável atual para registrar uma substituição."),{status:409});
   await tx.pharmacyTechnicalResponsibility.update({where:{id:current.id},data:{status:"ENDED",endedById:req.user.id,endedAt:now,endReason:d.reason}});
   const replacement=await tx.pharmacyTechnicalResponsibility.create({data:{
    pharmacyLocationId:location.id,professionalUserId:professional.id,registrationCouncil:d.registrationCouncil,
    registrationNumber:d.registrationNumber,appointmentDocumentKey:d.appointmentDocumentKey,
    validFrom:from,validUntil:until,appointedById:req.user.id,status:"ACTIVE"
   },include:{professional:{select:{id:true,name:true}}}});
   return replacement;
  },{isolationLevel:"Serializable",maxWait:10000,timeout:15000});
  await log(req.user.id,"PHARMACY_RT_REPLACED","PharmacyTechnicalResponsibility",prior.id+"->"+result.id);
  res.status(201).json({appointment:result,message:"Substituição registrada em uma única transação. A designação anterior foi encerrada e a nova foi registrada; o histórico foi preservado."});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:e.code==="P2002"?"Conflito de designação ativa. Atualize os dados e tente novamente.":validationMessage(e)||"Não foi possível substituir o responsável técnico."})}
});

app.use((e,q,s,n)=>{logError(e,q);if(s.headersSent)return n(e);if(e.status===413||e.type==="entity.too.large")return s.status(413).json({error:"O arquivo excede o limite permitido de 4 MB.",requestId:requestId(q)});s.status(500).json({error:"Não foi possível concluir a solicitação. Tente novamente mais tarde.",requestId:requestId(q)})});
if (require.main === module) {
  app.listen(PORT, () => {
    console.log("Plataforma de Saúde na porta " + PORT);
  });
}

module.exports = app;
process.on("beforeExit",()=>prisma.$disconnect());