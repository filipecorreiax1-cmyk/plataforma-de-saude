require("dotenv").config();
const path=require("node:path"),express=require("express"),helmet=require("helmet"),cookieParser=require("cookie-parser"),rateLimit=require("express-rate-limit"),bcrypt=require("bcryptjs"),jwt=require("jsonwebtoken"),speakeasy=require("speakeasy"),{PrismaClient}=require("@prisma/client"),{z}=require("zod");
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
const {saoPauloDate,isOperatingDate,isAllowedPeriod,isAllowedOperatingSchedule,isWithinPeriodTimes,isWithinAllowedHours,nextOperatingDates,localTime}=require("./operating-calendar");
const {isUnitOpenForDate,isUnitOpenForSchedule}=require("./unit-operating-calendar");
const {isUnitOpenAt}=require("./unit-operating-calendar");
const {nextUnitResponseDeadline}=require("./service-request-deadline");
const safe=u=>({id:u.id,name:u.name,email:u.email,role:u.role,cpf:cpfMask(u.cpf),susCard:susMask(u.susCard),phone:u.phone,twoFactorOn:u.twoFactorOn});
const token=u=>jwt.sign({sub:u.id},SECRET,{expiresIn:"8h",issuer:"saude",audience:"portal"});
const auth=()=>async(req,res,next)=>{try{const t=req.cookies.saude_session||(req.headers.authorization||"").replace(/^Bearer /i,"");if(!t)return res.status(401).json({error:"Faça login para continuar."});const p=jwt.verify(t,SECRET,{issuer:"saude",audience:"portal"});const u=await prisma.user.findUnique({where:{id:p.sub}});if(!u||!u.active)return res.status(401).json({error:"Sessão inválida."});req.user=u;next()}catch{return res.status(401).json({error:"Sessão expirada ou inválida."})}};
const roles=(...r)=>(req,res,next)=>{
 if(req.user.role==="ADMIN"&&!req.user.twoFactorOn&&!req.path.includes("/2fa/"))return res.status(403).json({error:"Configure a autenticação em duas etapas da conta administradora antes de continuar."});
 return r.includes(req.user.role)?next():res.status(403).json({error:"Acesso não autorizado."});
};
const log=(actorId,action,entity,entityId)=>prisma.auditEvent.create({data:{actorId,action,entity,entityId}}).catch(()=>{});
const cpfSchema=z.string().transform(v=>v.replace(/\D/g,"")).refine(cpfOk,"CPF inválido");
app.get("/api/health",(q,s)=>s.json({status:"ok"}));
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

app.post("/api/auth/register",registerLimiter,async(req,res)=>{try{const d=z.object({name:z.string().trim().min(3).max(100),email:z.string().email().max(160),password:z.string().min(10).max(72),cpf:cpfSchema,phone:z.string().min(10).max(20),susCard:z.string().optional(),dateOfBirth:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),privacyNoticeAccepted:z.literal(true)}).parse(req.body);const email=d.email.toLowerCase();if(await prisma.user.findFirst({where:{OR:[{email},{cpf:d.cpf}]}}))return res.status(409).json({error:"Já existe cadastro com este e-mail ou CPF."});const u=await prisma.user.create({data:{name:d.name,email,cpf:d.cpf,phone:d.phone,susCard:d.susCard?d.susCard.replace(/\D/g,""):null,dateOfBirth:d.dateOfBirth?new Date(d.dateOfBirth+"T00:00:00.000Z"):null,privacyNoticeAcceptedAt:new Date(),passwordHash:await bcrypt.hash(d.password,12),role:"PATIENT"}});await log(u.id,"PATIENT_REGISTERED","User",u.id);res.status(201).json({message:"Cadastro realizado. Faça login para continuar.",user:safe(u)})}catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível realizar o cadastro."})}});
app.post("/api/auth/login",loginLimiter,async(req,res)=>{try{const d=z.object({email:z.string().email(),password:z.string().min(1),otp:z.string().optional()}).parse(req.body);const u=await prisma.user.findUnique({where:{email:d.email.toLowerCase()}});if(!u||!u.active||!u.passwordHash||!u.email||!await bcrypt.compare(d.password,u.passwordHash))return res.status(401).json({error:"E-mail ou senha incorretos."});const requires2FA=["DOCTOR","NURSE","RECEPTIONIST","PHARMACIST","COORDINATOR","ACS"].includes(u.role)||(u.role==="ADMIN"&&u.twoFactorOn);if(requires2FA&&(!u.twoFactorOn||!u.twoFactorSecret))return res.status(403).json({error:"Esta conta profissional precisa ter a autenticação em duas etapas configurada e ativada pelo administrador antes do primeiro acesso."});if(requires2FA&&!d.otp)return res.json({requiresTwoFactor:true,message:"Senha confirmada. Informe o código de 6 dígitos do aplicativo autenticador e entre novamente."});if(requires2FA&&!speakeasy.totp.verify({secret:u.twoFactorSecret,encoding:"base32",token:d.otp,window:1}))return res.status(401).json({error:"Código de autenticação em duas etapas inválido. Confira o código atual do aplicativo autenticador."});res.cookie("saude_session",token(u),{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"strict",maxAge:28800000,path:"/"});await log(u.id,"LOGIN","User",u.id);res.json({user:safe(u)})}catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Dados de acesso inválidos."})}});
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
  const rules=await tx.doctorRecurringPeriod.findMany({where:{healthUnitId:unitId,active:true,validFrom:{lte:lastDate},OR:[{validUntil:null},{validUntil:{gte:firstDate}}],doctor:{is:{active:true,twoFactorOn:true,twoFactorSecret:{not:null}}},healthUnit:{is:{active:true}},period:{in:["MORNING","AFTERNOON"]}}});
  if(!rules.length)return;
  const weekdays=[...new Set(serviceDates.map(date=>new Date(date+"T00:00:00.000Z").getUTCDay()))];
  const [hours,closures]=await Promise.all([
   tx.healthUnitOperatingHour.findMany({where:{healthUnitId:unitId,weekday:{in:weekdays},active:true},select:{weekday:true,period:true,startsAtTime:true,endsAtTime:true}}),
   tx.healthUnitClosure.findMany({where:{date:{in:serviceDates.map(date=>new Date(date+"T00:00:00.000Z"))},OR:[{healthUnitId:unitId},{municipality:unit.municipality},{healthUnitId:null,municipality:null}]},select:{date:true}})
  ]);
  const hoursByKey=new Map(hours.map(hour=>[hour.weekday+"-"+hour.period,hour]));
  const closedDates=new Set(closures.map(closure=>closure.date.toISOString().slice(0,10)));
  const now=new Date();
  const schedules=[];
  for(const rule of rules){
   for(const date of serviceDates){
    const day=new Date(date+"T00:00:00.000Z");
    if(day<rule.validFrom||(rule.validUntil&&day>rule.validUntil)||!rule.weekdays.includes(day.getUTCDay())||closedDates.has(date))continue;
    if(!isWithinPeriodTimes(rule.period,rule.startsAtTime,rule.endsAtTime))continue;
    const startsAt=new Date(date+"T"+rule.startsAtTime+":00-03:00");
    const endsAt=new Date(date+"T"+rule.endsAtTime+":00-03:00");
    if(startsAt<=now||localTime(startsAt)>=localTime(endsAt))continue;
    const hour=hoursByKey.get(day.getUTCDay()+"-"+rule.period);
    if(!hour||localTime(startsAt)<hour.startsAtTime||localTime(endsAt)>hour.endsAtTime)continue;
    schedules.push({doctorId:rule.doctorId,healthUnitId:unitId,date:day,period:rule.period,startsAt,endsAt,specialty:rule.specialty,capacity:rule.capacity,active:true,recurringPeriodId:rule.id});
   }
  }
  if(schedules.length)await tx.doctorPeriodSchedule.createMany({data:schedules,skipDuplicates:true});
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
  const where={healthUnitId:unitId,active:true,period:{in:["MORNING","AFTERNOON"]},date:{in:serviceDates.map(value=>new Date(value+"T00:00:00.000Z"))},startsAt:{gt:new Date()},doctor:{is:{active:true,twoFactorOn:true,twoFactorSecret:{not:null},healthUnitAssignments:{some:{healthUnitId:unitId}}}},healthUnit:{is:{active:true}},...(specialty?{specialty}:{})};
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
    await tx.doctorPeriodSchedule.updateMany({where:{recurringPeriodId:updated.id,date:{gte:today}},data:{active:false}});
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
   if(!target||!target.active||target.startsAt<=new Date()||!isAllowedOperatingSchedule(target.date.toISOString().slice(0,10),target.period)||saoPauloDate(target.startsAt)!==target.date.toISOString().slice(0,10)||!isWithinPeriodTimes(target.period,localTime(target.startsAt),localTime(target.endsAt))||target.appointments.length>=target.capacity||target.date<new Date(saoPauloDate()+"T00:00:00.000Z"))throw Object.assign(new Error("Este período não possui mais disponibilidade."),{status:409});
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
 const result=await prisma.healthUnitStaff.deleteMany({where:{healthUnitId:req.params.id,userId:req.params.userId}});
 if(!result.count)return res.status(404).json({error:"Vínculo não encontrado."});
 await log(req.user.id,"HEALTH_UNIT_STAFF_UNASSIGNED","HealthUnitStaff",req.params.id+":"+req.params.userId);
 res.json({message:"Vínculo removido."});
});
app.delete("/api/admin/units/:id/doctors/:doctorId",auth(),roles("ADMIN"),async(req,res)=>{
 const result=await prisma.$transaction(async tx=>{const removed=await tx.healthUnitDoctor.deleteMany({where:{healthUnitId:req.params.id,doctorId:req.params.doctorId}});if(removed.count)await tx.scheduleSlot.updateMany({where:{healthUnitId:req.params.id,doctorId:req.params.doctorId,isOpen:true},data:{isOpen:false}});return removed;});
 if(!result.count)return res.status(404).json({error:"Vínculo não encontrado."});
 await log(req.user.id,"HEALTH_UNIT_DOCTOR_UNASSIGNED","HealthUnitDoctor",req.params.id+":"+req.params.doctorId);
 res.json({message:"Vínculo removido."});
});


 // Painel do ACS: todo acesso operacional é limitado à microárea atualmente atribuída.
 async function getAcsAssignment(userId,db=prisma){
  return db.microAreaAssignment.findFirst({where:{userId,endedAt:null,microArea:{is:{active:true,territory:{is:{active:true,healthUnit:{is:{active:true}}}}}}},include:{microArea:{include:{territory:{include:{healthUnit:{select:{id:true,name:true,municipality:true}}}}}}}});
 }
 app.get("/api/acs/dashboard",auth(),roles("ACS"),async(req,res)=>{
  try{
   const assignment=await getAcsAssignment(req.user.id);
   if(!assignment)return res.status(403).json({error:"Você ainda não possui uma microárea ativa. Solicite à administração a configuração do seu território."});
   const areaId=assignment.microAreaId,now=new Date(),monthStart=new Date(now.getFullYear(),now.getMonth(),1);
   const [dwellings,households,visits,pending]=await Promise.all([
    prisma.dwelling.count({where:{microAreaId:areaId,status:"ACTIVE"}}),
    prisma.household.count({where:{dwelling:{is:{microAreaId:areaId}},status:"ACTIVE"}}),
    prisma.aCSVisit.count({where:{microAreaId:areaId,visitedAt:{gte:monthStart}}}),
    prisma.aCSVisit.count({where:{microAreaId:areaId,followUpRequired:true,followUpResolvedAt:null}})
   ]);
   res.json({assignment:{id:assignment.id,microArea:{id:assignment.microArea.id,code:assignment.microArea.code,name:assignment.microArea.name},territory:assignment.microArea.territory.name,unit:assignment.microArea.territory.healthUnit},metrics:{dwellings,households,visitsThisMonth:visits,followUps:pending}});
  }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar o painel do ACS."})}
 });
 app.get("/api/acs/dwellings",auth(),roles("ACS"),async(req,res)=>{
  try{
   const assignment=await getAcsAssignment(req.user.id);if(!assignment)return res.status(403).json({error:"Nenhuma microárea ativa foi atribuída a esta conta."});
   const dwellings=await prisma.dwelling.findMany({where:{microAreaId:assignment.microAreaId},include:{households:{where:{status:"ACTIVE"},orderBy:{createdAt:"asc"},include:{members:{include:{patient:{select:{id:true,name:true,dateOfBirth:true}}}}}},_count:{select:{visits:true}}},orderBy:{addressLine:"asc"},take:300});
   res.json({dwellings});
  }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar os domicílios."})}
 });
 app.post("/api/acs/dwellings",auth(),roles("ACS"),async(req,res)=>{
  try{
   const d=z.object({addressLine:z.string().trim().min(5).max(180),neighborhood:z.string().trim().max(100).optional().or(z.literal("")),referencePoint:z.string().trim().max(180).optional().or(z.literal(""))}).parse(req.body);
   const assignment=await getAcsAssignment(req.user.id);if(!assignment)return res.status(403).json({error:"Nenhuma microárea ativa foi atribuída a esta conta."});
   const dwelling=await prisma.$transaction(async tx=>{
    const created=await tx.dwelling.create({data:{microAreaId:assignment.microAreaId,addressLine:d.addressLine,neighborhood:d.neighborhood||null,referencePoint:d.referencePoint||null}});
    await tx.auditEvent.create({data:{actorId:req.user.id,action:"ACS_DWELLING_CREATED",entity:"Dwelling",entityId:created.id}});
    return created;
   });
   res.status(201).json({dwelling,message:"Domicílio cadastrado na sua microárea."});
  }catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível cadastrar o domicílio."})}
 });
 app.patch("/api/acs/dwellings/:id/status",auth(),roles("ACS"),async(req,res)=>{
  try{
   const d=z.object({status:z.enum(["ACTIVE","NOT_LOCATED","VACANT","MOVED"])}).parse(req.body);
   const assignment=await getAcsAssignment(req.user.id);
   if(!assignment)return res.status(403).json({error:"Nenhuma microárea ativa foi atribuída a esta conta."});
   const updated=await prisma.$transaction(async tx=>{
    const dwelling=await tx.dwelling.findFirst({where:{id:req.params.id,microAreaId:assignment.microAreaId}});
    if(!dwelling)return null;
    if(dwelling.status===d.status)return {dwelling,changed:false};
    const result=await tx.dwelling.update({where:{id:dwelling.id},data:{status:d.status}});
    await tx.auditEvent.create({data:{actorId:req.user.id,action:"ACS_DWELLING_STATUS_CHANGED",entity:"Dwelling",entityId:dwelling.id}});
    return {dwelling:result,changed:true};
   });
   if(!updated)return res.status(404).json({error:"Domicílio não encontrado na sua microárea."});
   res.json({dwelling:updated.dwelling,message:updated.changed?"Situação do domicílio atualizada. O histórico foi preservado.":"A situação selecionada já estava registrada."});
  }catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível atualizar a situação do domicílio."})}
 });
 app.post("/api/acs/dwellings/:id/households",auth(),roles("ACS"),async(req,res)=>{
  try{
   const d=z.object({label:z.string().trim().min(2).max(100)}).parse(req.body);
   const assignment=await getAcsAssignment(req.user.id);if(!assignment)return res.status(403).json({error:"Nenhuma microárea ativa foi atribuída a esta conta."});
   const dwelling=await prisma.dwelling.findFirst({where:{id:req.params.id,microAreaId:assignment.microAreaId,status:"ACTIVE"}});
   if(!dwelling)return res.status(404).json({error:"Domicílio não encontrado na sua microárea."});
   const household=await prisma.$transaction(async tx=>{
    const created=await tx.household.create({data:{dwellingId:dwelling.id,label:d.label}});
    await tx.auditEvent.create({data:{actorId:req.user.id,action:"ACS_HOUSEHOLD_CREATED",entity:"Household",entityId:created.id}});
    return created;
   });
   res.status(201).json({household,message:"Família registrada no domicílio."});
  }catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível registrar a família."})}
 });

 app.post("/api/acs/patients",auth(),roles("ACS"),async(req,res)=>{
  try{
   const d=z.object({name:z.string().trim().min(3).max(100),dateOfBirth:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),cpf:z.string().optional().or(z.literal("")),susCard:z.string().optional().or(z.literal(""))}).parse(req.body);
   const assignment=await getAcsAssignment(req.user.id);if(!assignment)return res.status(403).json({error:"Nenhuma microárea ativa foi atribuída a esta conta."});
   const cpf=d.cpf?d.cpf.replace(/\D/g,""):null;if(cpf&&!cpfOk(cpf))return res.status(400).json({error:"CPF inválido. Confira os números ou deixe o campo em branco."});
   const susCard=d.susCard?d.susCard.replace(/\D/g,""):null;if(susCard&&susCard.length!==15)return res.status(400).json({error:"O Cartão SUS deve conter 15 números."});
   const dob=d.dateOfBirth?new Date(d.dateOfBirth+"T00:00:00.000Z"):null;
   const duplicateOr=[];if(cpf)duplicateOr.push({cpf});if(susCard)duplicateOr.push({susCard});if(dob)duplicateOr.push({name:{equals:d.name,mode:"insensitive"},dateOfBirth:dob});
   if(duplicateOr.length){
    const duplicates=await prisma.user.findMany({where:{role:"PATIENT",active:true,OR:duplicateOr},select:{id:true,name:true,dateOfBirth:true,cpf:true,susCard:true,referenceHealthUnit:{select:{name:true}}},take:10});
    if(duplicates.length)return res.status(409).json({error:"Encontramos possíveis cadastros existentes. Pesquise e selecione o cidadão antes de criar outro registro.",possibleDuplicates:duplicates.map(p=>({id:p.id,name:p.name,dateOfBirth:p.dateOfBirth,cpf:cpfMask(p.cpf),susCard:susMask(p.susCard),referenceUnit:p.referenceHealthUnit?.name||"Unidade não definida"}))});
   }
   const unit=assignment.microArea.territory.healthUnit;
   const patient=await prisma.$transaction(async tx=>{
    const created=await tx.user.create({data:{name:d.name,dateOfBirth:dob,cpf,susCard,municipality:unit.municipality,referenceHealthUnitId:unit.id,registrationStatus:"PENDING",registrationSource:"ACS",role:"PATIENT",active:true}});
    await tx.auditEvent.create({data:{actorId:req.user.id,action:"ACS_PATIENT_CREATED","entity":"User",entityId:created.id}});
    return created;
   });
   res.status(201).json({patient:{id:patient.id,name:patient.name,dateOfBirth:patient.dateOfBirth,registrationStatus:patient.registrationStatus},message:"Cadastro inicial criado com pendências. Agora vincule o cidadão à família correspondente."});
  }catch(e){logError(e,req);res.status(e.code==="P2002"?409:400).json({error:e.code==="P2002"?"Já existe um cadastro com um desses documentos. Pesquise o cidadão antes de continuar.":validationMessage(e)||"Não foi possível iniciar o cadastro do cidadão."})}
 });
 app.get("/api/acs/patients",auth(),roles("ACS"),async(req,res)=>{
  try{
   const term=String(req.query.q||"").trim();if(term.length<2)return res.status(400).json({error:"Digite pelo menos duas letras do nome ou informe o CPF/CNS completo."});
   const assignment=await getAcsAssignment(req.user.id);if(!assignment)return res.status(403).json({error:"Nenhuma microárea ativa foi atribuída a esta conta."});
   const municipality=String(assignment.microArea.territory.healthUnit.municipality||"").trim(),digits=term.replace(/\D/g,"");
   if(!municipality)return res.status(409).json({error:"A unidade do território está sem município cadastrado. Solicite à administração a correção antes de pesquisar cidadãos."});
   const localOr=[{name:{contains:term,mode:"insensitive"}}];
   const exactOr=[];
   if(digits.length===11){localOr.push({cpf:digits});exactOr.push({cpf:digits});}
   if(digits.length===15){localOr.push({susCard:digits});exactOr.push({susCard:digits});}
   if(/[A-Za-zÀ-ÿ]/.test(term))exactOr.push({name:{equals:term,mode:"insensitive"}});
   const localScope={householdMemberships:{some:{household:{is:{dwelling:{is:{microAreaId:assignment.microAreaId}}}}}}};
   const accessFilters=[{AND:[localScope,{OR:localOr}]}];
   if(exactOr.length)accessFilters.push({AND:[{municipality:{equals:municipality,mode:"insensitive"}},{OR:exactOr}]});
   const patients=await prisma.user.findMany({
    where:{role:"PATIENT",active:true,OR:accessFilters},
    select:{id:true,name:true,dateOfBirth:true,cpf:true,susCard:true,referenceHealthUnit:{select:{name:true}},householdMemberships:{where:{household:{is:{dwelling:{is:{microAreaId:assignment.microAreaId}}}}},select:{id:true},take:1}},
    orderBy:{name:"asc"},take:20
   });
   await prisma.auditEvent.create({data:{actorId:req.user.id,action:"ACS_PATIENT_DIRECTORY_SEARCH",entity:"PatientDirectory"}});
   res.json({patients:patients.map(p=>{const withinTerritory=p.householdMemberships.length>0;return {id:p.id,name:p.name,dateOfBirth:p.dateOfBirth,cpf:cpfMask(p.cpf),susCard:susMask(p.susCard),withinTerritory,referenceUnit:withinTerritory?(p.referenceHealthUnit?.name||"Unidade não definida"):"Cadastro de outra área do município"};})});
  }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível pesquisar cidadãos do município."})}
 });
 app.post("/api/acs/households/:id/members",auth(),roles("ACS"),async(req,res)=>{
  try{
   const d=z.object({patientId:z.string().uuid(),relationship:z.string().trim().max(40).optional().or(z.literal("")),isHead:z.boolean().optional().default(false)}).parse(req.body);
   const assignment=await getAcsAssignment(req.user.id);if(!assignment)return res.status(403).json({error:"Nenhuma microárea ativa foi atribuída a esta conta."});
   const household=await prisma.household.findFirst({where:{id:req.params.id,status:"ACTIVE",dwelling:{is:{microAreaId:assignment.microAreaId,status:"ACTIVE"}}}});
   if(!household)return res.status(404).json({error:"Família não encontrada na sua microárea."});
   const patient=await prisma.user.findFirst({where:{id:d.patientId,role:"PATIENT",active:true,municipality:{equals:assignment.microArea.territory.healthUnit.municipality,mode:"insensitive"}}});
   if(!patient)return res.status(404).json({error:"Cidadão não encontrado no cadastro municipal."});
   const member=await prisma.$transaction(async tx=>{
    const otherAreaMembership=await tx.householdMember.findFirst({where:{patientId:patient.id,household:{is:{status:"ACTIVE",dwelling:{is:{status:"ACTIVE",microAreaId:{not:assignment.microAreaId}}}}}},select:{id:true}});
    if(otherAreaMembership)throw Object.assign(new Error("Este cidadão já está vinculado a outra microárea. Confirme a mudança de residência e solicite a atualização territorial antes de vinculá-lo aqui."),{status:409});
    if(d.isHead)await tx.householdMember.updateMany({where:{householdId:household.id,isHead:true},data:{isHead:false}});
    const created=await tx.householdMember.create({data:{householdId:household.id,patientId:patient.id,relationship:d.relationship||null,isHead:d.isHead}});
    await tx.auditEvent.create({data:{actorId:req.user.id,action:"ACS_HOUSEHOLD_MEMBER_ADDED",entity:"HouseholdMember",entityId:created.id}});
    return created;
   },{isolationLevel:"Serializable"});
   res.status(201).json({member,message:"Cidadão vinculado à família."});
  }catch(e){logError(e,req);res.status(e.status||(e.code==="P2002"||e.code==="P2034"?409:400)).json({error:e.code==="P2002"?"Este cidadão já está vinculado a esta família.":e.code==="P2034"?"A família foi atualizada ao mesmo tempo. Atualize a tela e tente novamente.":validationMessage(e)||"Não foi possível vincular o cidadão."})}
 });
 app.get("/api/acs/visits",auth(),roles("ACS"),async(req,res)=>{
  try{
   const assignment=await getAcsAssignment(req.user.id);if(!assignment)return res.status(403).json({error:"Nenhuma microárea ativa foi atribuída a esta conta."});
   const visits=await prisma.aCSVisit.findMany({where:{acsId:req.user.id,microAreaId:assignment.microAreaId},include:{dwelling:{select:{id:true,addressLine:true,neighborhood:true}},household:{select:{id:true,label:true}}},orderBy:{visitedAt:"desc"},take:100});
   res.json({visits});
  }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar o histórico de visitas."})}
 });
 app.post("/api/acs/visits",auth(),roles("ACS"),async(req,res)=>{
  try{
   const d=z.object({dwellingId:z.string().uuid(),householdId:z.string().uuid().optional().nullable(),status:z.enum(["COMPLETED","NOT_HOME","REFUSED","RESCHEDULED","ADDRESS_NOT_FOUND"]),notes:z.string().trim().max(500).optional().or(z.literal("")),followUpRequired:z.boolean().optional().default(false),followUpAt:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable()}).parse(req.body);
   const assignment=await getAcsAssignment(req.user.id);if(!assignment)return res.status(403).json({error:"Nenhuma microárea ativa foi atribuída a esta conta."});
   const dwelling=await prisma.dwelling.findFirst({where:{id:d.dwellingId,microAreaId:assignment.microAreaId}});
   if(!dwelling)return res.status(404).json({error:"Domicílio não encontrado na sua microárea."});
   if(d.householdId){const household=await prisma.household.findFirst({where:{id:d.householdId,dwellingId:dwelling.id}});if(!household)return res.status(400).json({error:"A família selecionada não pertence a este domicílio."});}
   if(d.followUpRequired&&!d.followUpAt)return res.status(400).json({error:"Informe a data de retorno para criar uma pendência."});
   const visit=await prisma.$transaction(async tx=>{
    const created=await tx.aCSVisit.create({data:{microAreaId:assignment.microAreaId,dwellingId:dwelling.id,householdId:d.householdId||null,acsId:req.user.id,status:d.status,notes:d.notes||null,followUpRequired:d.followUpRequired,followUpAt:d.followUpAt?new Date(d.followUpAt+"T12:00:00.000Z"):null}});
    await tx.auditEvent.create({data:{actorId:req.user.id,action:"ACS_VISIT_RECORDED",entity:"ACSVisit",entityId:created.id}});
    return created;
   });
   res.status(201).json({visit,message:"Visita registrada e adicionada ao histórico."});
  }catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível registrar a visita."})}
 });

 app.patch("/api/acs/visits/:id/follow-up",auth(),roles("ACS"),async(req,res)=>{
  try{
   const assignment=await getAcsAssignment(req.user.id);
   if(!assignment)return res.status(403).json({error:"Nenhuma microárea ativa foi atribuída a esta conta."});
   const result=await prisma.$transaction(async tx=>{
    const visit=await tx.aCSVisit.findFirst({where:{id:req.params.id,acsId:req.user.id,microAreaId:assignment.microAreaId,followUpRequired:true,followUpResolvedAt:null}});
    if(!visit)return null;
    const updated=await tx.aCSVisit.update({where:{id:visit.id},data:{followUpResolvedAt:new Date()}});
    await tx.auditEvent.create({data:{actorId:req.user.id,action:"ACS_FOLLOW_UP_RESOLVED",entity:"ACSVisit",entityId:visit.id}});
    return updated;
   });
   if(!result)return res.status(404).json({error:"Pendência não encontrada, já resolvida ou fora da sua microárea."});
   res.json({visit:result,message:"Retorno marcado como resolvido. O registro da visita foi preservado."});
  }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível atualizar a pendência de retorno."})}
 });

 app.get("/api/admin/acs/dwellings",auth(),roles("ADMIN"),async(req,res)=>{
  try{
   const {unitId}=z.object({unitId:z.string().uuid()}).parse(req.query);
   const unit=await prisma.healthUnit.findUnique({where:{id:unitId},select:{id:true,municipality:true}});
   if(!unit)return res.status(404).json({error:"Unidade não encontrada."});
   const municipality=(unit.municipality||"").trim();
   const [dwellings,destinations]=await Promise.all([
    prisma.dwelling.findMany({where:{microArea:{territory:{healthUnitId:unitId}}},include:{microArea:{select:{id:true,code:true,name:true,territory:{select:{id:true,name:true,healthUnit:{select:{id:true,name:true}}}}}},_count:{select:{households:true,visits:true}}},orderBy:{addressLine:"asc"},take:500}),
    prisma.microArea.findMany({where:{active:true,territory:{is:{active:true,healthUnit:{is:{active:true,municipality:{equals:municipality,mode:"insensitive"}}}}}},include:{territory:{select:{name:true,healthUnit:{select:{name:true,municipality:true}}}}},orderBy:[{code:"asc"},{name:"asc"}]})
   ]);
   res.json({dwellings,destinations});
  }catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível carregar os domicílios para transferência."})}
 });
 app.post("/api/admin/acs/dwellings/:id/transfer",auth(),roles("ADMIN"),async(req,res)=>{
  try{
   const d=z.object({toMicroAreaId:z.string().uuid(),reason:z.string().trim().min(5).max(500)}).parse(req.body);
   const result=await prisma.$transaction(async tx=>{
    const dwelling=await tx.dwelling.findUnique({where:{id:req.params.id},include:{microArea:{include:{territory:{include:{healthUnit:true}}}}}});
    if(!dwelling)return {kind:"missing"};
    const target=await tx.microArea.findFirst({where:{id:d.toMicroAreaId,active:true,territory:{is:{active:true,healthUnit:{is:{active:true}}}}},include:{territory:{include:{healthUnit:true}}}});
    if(!target)return {kind:"target"};
    if(target.id===dwelling.microAreaId)return {kind:"same"};
    const sourceMunicipality=(dwelling.microArea.territory.healthUnit.municipality||"").trim().toLocaleLowerCase("pt-BR");
    const targetMunicipality=(target.territory.healthUnit.municipality||"").trim().toLocaleLowerCase("pt-BR");
    if(!sourceMunicipality||!targetMunicipality)return {kind:"municipality_missing"};
    if(sourceMunicipality!==targetMunicipality)return {kind:"municipality"};
    const transfer=await tx.dwellingTransfer.create({data:{dwellingId:dwelling.id,fromMicroAreaId:dwelling.microAreaId,toMicroAreaId:target.id,transferredById:req.user.id,reason:d.reason}});
    await tx.dwelling.update({where:{id:dwelling.id},data:{microAreaId:target.id}});
    await tx.auditEvent.create({data:{actorId:req.user.id,action:"ACS_DWELLING_TRANSFERRED",entity:"Dwelling",entityId:dwelling.id}});
    return {kind:"ok",transfer};
   },{isolationLevel:"Serializable",maxWait:10000,timeout:15000});
   if(result.kind==="missing")return res.status(404).json({error:"Domicílio não encontrado."});
   if(result.kind==="target")return res.status(404).json({error:"A microárea de destino não existe ou está inativa."});
   if(result.kind==="same")return res.status(400).json({error:"O domicílio já pertence a essa microárea."});
   if(result.kind==="municipality_missing")return res.status(400).json({error:"Cadastre o município nas duas unidades antes de transferir o domicílio."});
   if(result.kind==="municipality")return res.status(400).json({error:"A transferência entre municípios diferentes não é permitida por esta operação."});
   res.status(201).json({transfer:result.transfer,message:"Domicílio transferido. As visitas anteriores permanecem no histórico da microárea de origem."});
  }catch(e){logError(e,req);res.status(e.code==="P2034"?409:400).json({error:e.code==="P2034"?"O domicílio foi atualizado simultaneamente. Atualize a tela e tente novamente.":validationMessage(e)||"Não foi possível transferir o domicílio."})}
 });
 app.get("/api/admin/acs/dwellings/:id/transfers",auth(),roles("ADMIN"),async(req,res)=>{
  try{
   const dwelling=await prisma.dwelling.findUnique({where:{id:req.params.id},select:{id:true}});
   if(!dwelling)return res.status(404).json({error:"Domicílio não encontrado."});
   const transfers=await prisma.dwellingTransfer.findMany({
    where:{dwellingId:dwelling.id},
    include:{
     fromMicroArea:{select:{code:true,name:true,territory:{select:{name:true,healthUnit:{select:{name:true}}}}}},
     toMicroArea:{select:{code:true,name:true,territory:{select:{name:true,healthUnit:{select:{name:true}}}}}},
     transferredBy:{select:{name:true}}
    },
    orderBy:{transferredAt:"desc"}
   });
   res.json({transfers});
  }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível carregar o histórico de transferências."})}
 });
 app.get("/api/admin/acs/territories",auth(),roles("ADMIN"),async(req,res)=>{
  try{const {unitId}=z.object({unitId:z.string().uuid()}).parse(req.query);const unit=await prisma.healthUnit.findUnique({where:{id:unitId}});if(!unit)return res.status(404).json({error:"Unidade não encontrada."});const territories=await prisma.territory.findMany({where:{healthUnitId:unitId},include:{microAreas:{orderBy:{code:"asc"},include:{assignments:{where:{endedAt:null},include:{user:{select:{id:true,name:true,active:true,twoFactorOn:true}}}}}}},orderBy:{name:"asc"}});res.json({territories})}catch(e){res.status(400).json({error:validationMessage(e)||"Não foi possível carregar os territórios."})}
 });
 app.post("/api/admin/acs/territories",auth(),roles("ADMIN"),async(req,res)=>{
  try{const d=z.object({healthUnitId:z.string().uuid(),name:z.string().trim().min(2).max(100),description:z.string().trim().max(240).optional().default("")}).parse(req.body);const unit=await prisma.healthUnit.findFirst({where:{id:d.healthUnitId,active:true}});if(!unit)return res.status(400).json({error:"O território só pode ser criado em uma unidade ativa."});const territory=await prisma.territory.create({data:d});await log(req.user.id,"ACS_TERRITORY_CREATED","Territory",territory.id);res.status(201).json({territory,message:"Território cadastrado."})}catch(e){logError(e,req);res.status(e.code==="P2002"?409:400).json({error:e.code==="P2002"?"Já existe um território com esse nome nesta unidade.":validationMessage(e)||"Não foi possível cadastrar o território."})}
 });
 app.post("/api/admin/acs/micro-areas",auth(),roles("ADMIN"),async(req,res)=>{
  try{const d=z.object({territoryId:z.string().uuid(),code:z.string().trim().min(1).max(20),name:z.string().trim().min(2).max(100)}).parse(req.body);const territory=await prisma.territory.findFirst({where:{id:d.territoryId,active:true,healthUnit:{is:{active:true}}}});if(!territory)return res.status(404).json({error:"Território não encontrado ou unidade inativa."});const microArea=await prisma.microArea.create({data:d});await log(req.user.id,"ACS_MICRO_AREA_CREATED","MicroArea",microArea.id);res.status(201).json({microArea,message:"Microárea cadastrada."})}catch(e){logError(e,req);res.status(e.code==="P2002"?409:400).json({error:e.code==="P2002"?"Já existe uma microárea com esse código neste território.":validationMessage(e)||"Não foi possível cadastrar a microárea."})}
 });
 app.post("/api/admin/acs/assignments",auth(),roles("ADMIN"),async(req,res)=>{
  try{
   const d=z.object({microAreaId:z.string().uuid(),userId:z.string().uuid()}).parse(req.body);
   const assignment=await prisma.$transaction(async tx=>{
    const area=await tx.microArea.findFirst({where:{id:d.microAreaId,active:true,territory:{is:{active:true,healthUnit:{is:{active:true}}}}},include:{territory:true}});
    const acs=await tx.user.findFirst({where:{id:d.userId,role:"ACS",active:true}});
    const unitAssignment=await tx.healthUnitStaff.findFirst({where:{userId:d.userId}});
    if(!area)throw Object.assign(new Error("Microárea não encontrada ou inativa."),{status:404});
    if(!acs)throw Object.assign(new Error("ACS não encontrado ou inativo."),{status:404});
    if(!unitAssignment||unitAssignment.healthUnitId!==area.territory.healthUnitId)throw Object.assign(new Error("O ACS precisa estar vinculado à mesma unidade da microárea."),{status:400});
    const current=await tx.microAreaAssignment.findFirst({where:{userId:acs.id,endedAt:null}});
    if(current&&current.microAreaId!==area.id)throw Object.assign(new Error("Este ACS já possui uma microárea ativa. Encerre a atribuição atual antes de transferi-lo."),{status:409});
    const occupied=await tx.microAreaAssignment.findFirst({where:{microAreaId:area.id,endedAt:null,userId:{not:acs.id}}});
    if(occupied)throw Object.assign(new Error("Esta microárea já possui um ACS responsável."),{status:409});
    return current||await tx.microAreaAssignment.create({data:{microAreaId:area.id,userId:acs.id}});
   },{isolationLevel:"Serializable"});
   await log(req.user.id,"ACS_MICRO_AREA_ASSIGNED","MicroAreaAssignment",assignment.id);
   res.status(201).json({assignment,message:"ACS atribuído à microárea."});
  }catch(e){logError(e,req);res.status(e.status|| (e.code==="P2034"?409:400)).json({error:e.status?e.message:e.code==="P2034"?"Outra atribuição foi registrada simultaneamente. Atualize a tela e tente novamente.":validationMessage(e)||"Não foi possível atribuir o ACS."})}
 });
 app.delete("/api/admin/acs/assignments/:id",auth(),roles("ADMIN"),async(req,res)=>{
  const assignment=await prisma.microAreaAssignment.findFirst({where:{id:req.params.id,endedAt:null}});if(!assignment)return res.status(404).json({error:"Atribuição ativa não encontrada."});await prisma.microAreaAssignment.update({where:{id:assignment.id},data:{endedAt:new Date()}});await log(req.user.id,"ACS_MICRO_AREA_ASSIGNMENT_ENDED","MicroAreaAssignment",assignment.id);res.json({message:"Atribuição encerrada. O histórico foi preservado."});
 });

 app.get("/api/admin/staff",auth(),roles("ADMIN"),async(q,s)=>{
 const staff=await prisma.user.findMany({where:{role:{in:["DOCTOR","NURSE","RECEPTIONIST","PHARMACIST","COORDINATOR","ACS","ADMIN"]}},select:{id:true,name:true,email:true,role:true,active:true,twoFactorOn:true,doctorSpecialties:{select:{name:true,isPrimary:true},orderBy:{isPrimary:"desc"}}},orderBy:{name:"asc"}});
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
  if(!staff||!["DOCTOR","NURSE","RECEPTIONIST","PHARMACIST","COORDINATOR","ACS"].includes(staff.role))return res.status(404).json({error:"Profissional não encontrado."});
  if(staff.id===req.user.id)return res.status(400).json({error:"Não é permitido desativar a própria conta por esta função."});
  await prisma.$transaction(async tx=>{
   await tx.user.update({where:{id:staff.id},data:{active}});
   if(!active&&staff.role==="DOCTOR")await tx.scheduleSlot.updateMany({where:{doctorId:staff.id,isOpen:true,startsAt:{gt:new Date()}},data:{isOpen:false}});
  });
  await log(req.user.id,active?"STAFF_REACTIVATED":"STAFF_DEACTIVATED","User",staff.id);
  res.json({message:active?"Profissional reativado. Revise e publique novos horários quando estiver pronto.":"Profissional desativado. Novos agendamentos foram bloqueados; consultas existentes e histórico foram preservados."});
 }catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível alterar a situação do profissional."})}
});
app.post("/api/admin/staff",auth(),roles("ADMIN"),async(req,res)=>{
 try{
  const d=z.object({name:z.string().trim().min(3).max(100),email:z.string().email(),cpf:cpfSchema,phone:z.string().min(10).max(20),password:z.string().min(12).max(72),role:z.enum(["DOCTOR","NURSE","RECEPTIONIST","PHARMACIST","COORDINATOR","ACS"]),specialties:z.array(z.string().trim().min(2).max(80)).max(12).optional().default([]),unitId:z.string().uuid().optional()}).parse(req.body);
  const specialties=[...new Set(d.specialties.map(x=>x.trim()).filter(Boolean))];
  if(d.role==="DOCTOR"&&!specialties.length)return res.status(400).json({error:"Informe ao menos uma especialidade para o médico."});
  const email=d.email.toLowerCase();
  if(await prisma.user.findFirst({where:{OR:[{email},{cpf:d.cpf}]}}))return res.status(409).json({error:"E-mail ou CPF já cadastrado."});
  if(["RECEPTIONIST","ACS"].includes(d.role)&&!d.unitId)return res.status(400).json({error:"Selecione a unidade de trabalho do profissional."});
  if(!["RECEPTIONIST","ACS"].includes(d.role)&&d.unitId)return res.status(400).json({error:"Este perfil não recebe vínculo inicial por este formulário."});
  const u=await prisma.$transaction(async tx=>{
   const created=await tx.user.create({data:{name:d.name,email,cpf:d.cpf,phone:d.phone,passwordHash:await bcrypt.hash(d.password,12),role:d.role}});
   if(d.role==="DOCTOR")await tx.doctorSpecialty.createMany({data:specialties.map((name,index)=>({doctorId:created.id,name,isPrimary:index===0}))});
   if(["RECEPTIONIST","ACS"].includes(d.role)){const unit=await tx.healthUnit.findFirst({where:{id:d.unitId,active:true}});if(!unit)throw Object.assign(new Error("Unidade não encontrada ou inativa."),{status:400});await tx.healthUnitStaff.create({data:{healthUnitId:unit.id,userId:created.id}});}
   return created;
  });
  await log(req.user.id,"STAFF_CREATED","User",u.id);
  res.status(201).json({staff:{id:u.id,name:u.name,email:u.email,role:u.role,twoFactorOn:false},message:"Profissional cadastrado. Configure o 2FA antes de liberar o acesso."});
 }catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível cadastrar o profissional."})}
});
const receptionUnitAccess=async(user,unitId)=>{if(user.role==="ADMIN")return true;return Boolean(await prisma.healthUnitStaff.findUnique({where:{healthUnitId_userId:{healthUnitId:unitId,userId:user.id}}}));};

app.post("/api/reception/patients",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{
 try{
  const d=z.object({
   unitId:z.string().uuid(),
   name:z.string().trim().min(3).max(100),
   dateOfBirth:z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/).refine(v=>!v||(!Number.isNaN(Date.parse(v+"T00:00:00.000Z"))&&new Date(v+"T00:00:00.000Z").toISOString().slice(0,10)===v),"Data de nascimento inválida.").optional().or(z.literal("")),
   cpf:z.string().optional().or(z.literal("")),
   susCard:z.string().optional().or(z.literal("")),
   phone:z.string().trim().max(20).optional().or(z.literal("")),
   email:z.string().email().max(160).optional().or(z.literal("")),
   motherName:z.string().trim().max(100).optional().or(z.literal("")),
   addressLine:z.string().trim().max(180).optional().or(z.literal("")),
   neighborhood:z.string().trim().max(100).optional().or(z.literal(""))
  }).parse(req.body);
  if(!await receptionUnitAccess(req.user,d.unitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
  const unit=await prisma.healthUnit.findFirst({where:{id:d.unitId,active:true},select:{id:true,name:true,municipality:true}});
  if(!unit)return res.status(400).json({error:"Unidade não encontrada ou inativa."});
  const cpf=d.cpf?d.cpf.replace(/\\D/g,""):null;
  if(cpf&&!cpfOk(cpf))return res.status(400).json({error:"CPF inválido. Confira os números ou deixe o campo em branco."});
  const susCard=d.susCard?d.susCard.replace(/\\D/g,""):null;
  if(susCard&&susCard.length!==15)return res.status(400).json({error:"O Cartão SUS deve conter 15 números."});
  const email=d.email?d.email.toLowerCase():null;
  const phone=d.phone?d.phone.replace(/\\D/g,""):null;
  const dob=d.dateOfBirth?new Date(d.dateOfBirth+"T00:00:00.000Z"):null;
  const duplicateOr=[];
  if(cpf)duplicateOr.push({cpf});
  if(susCard)duplicateOr.push({susCard});
  if(email)duplicateOr.push({email});
  if(dob)duplicateOr.push({name:{equals:d.name,mode:"insensitive"},dateOfBirth:dob});
  if(duplicateOr.length){
   const duplicates=await prisma.user.findMany({where:{role:"PATIENT",active:true,OR:duplicateOr},select:{id:true,name:true,dateOfBirth:true,cpf:true,susCard:true,referenceHealthUnit:{select:{name:true}}},take:10});
   if(duplicates.length)return res.status(409).json({error:"Encontramos possíveis cadastros existentes. Confira antes de criar outro registro.",possibleDuplicates:duplicates.map(p=>({id:p.id,name:p.name,dateOfBirth:p.dateOfBirth,cpf:cpfMask(p.cpf),susCard:susMask(p.susCard),referenceUnit:p.referenceHealthUnit?.name||"Não definida"}))});
  }
  const patient=await prisma.$transaction(async tx=>{
   const created=await tx.user.create({data:{name:d.name,email,passwordHash:null,cpf,susCard,phone,dateOfBirth:dob,motherName:d.motherName||null,addressLine:d.addressLine||null,neighborhood:d.neighborhood||null,municipality:unit.municipality,referenceHealthUnitId:unit.id,registrationStatus:"PENDING",registrationSource:"RECEPTION",role:"PATIENT",active:true}});
   await tx.auditEvent.create({data:{actorId:req.user.id,action:"RECEPTION_PATIENT_CREATED",entity:"User",entityId:created.id}});
   return created;
  });
  res.status(201).json({message:"Cadastro iniciado. O cidadão foi registrado com pendências para complementação.",patient:{id:patient.id,name:patient.name,referenceUnit:unit.name,registrationStatus:patient.registrationStatus}});
 }catch(e){logError(e,req);res.status(400).json({error:validationMessage(e)||"Não foi possível cadastrar o cidadão."})}
});
app.get("/api/reception/patients",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{
 try{
  const unitId=String(req.query.unitId||""),term=String(req.query.q||"").trim();
  if(!z.string().uuid().safeParse(unitId).success)return res.status(400).json({error:"Selecione uma unidade válida."});
  if(!await receptionUnitAccess(req.user,unitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
  if(term.length<2)return res.status(400).json({error:"Digite pelo menos duas letras do nome ou informe o CPF/CNS completo."});
  const unit=await prisma.healthUnit.findUnique({where:{id:unitId},select:{municipality:true}});
  if(!unit)return res.status(404).json({error:"Unidade não encontrada."});
  const digits=term.replace(/\D/g,"");
  const or=[{name:{contains:term,mode:"insensitive"}}];
  if(digits.length===11)or.push({cpf:digits});
  if(digits.length===15)or.push({susCard:digits});
  const patients=await prisma.user.findMany({
   where:{role:"PATIENT",active:true,OR:or,AND:[{OR:[{referenceHealthUnit:{is:{municipality:{equals:unit.municipality,mode:"insensitive"}}}},{referenceHealthUnitId:null}]}]},
   select:{id:true,name:true,dateOfBirth:true,cpf:true,susCard:true,registrationStatus:true,referenceHealthUnit:{select:{id:true,name:true}},createdAt:true},
   orderBy:{name:"asc"},take:30
  });
  await prisma.auditEvent.create({data:{actorId:req.user.id,action:"RECEPTION_PATIENT_DIRECTORY_SEARCH",entity:"PatientDirectory"}});
  res.json({patients:patients.map(p=>({id:p.id,name:p.name,dateOfBirth:p.dateOfBirth,cpf:cpfMask(p.cpf),susCard:susMask(p.susCard),referenceUnit:p.referenceHealthUnit?.name||"Unidade de referência não definida",registrationStatus:p.registrationStatus,registeredAt:p.createdAt}))});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível pesquisar os cidadãos. Tente novamente."})}
});
app.get("/api/reception/patients/:id",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{
 try{
  const unitId=String(req.query.unitId||"");
  if(!z.string().uuid().safeParse(unitId).success)return res.status(400).json({error:"Selecione uma unidade válida."});
  if(!await receptionUnitAccess(req.user,unitId))return res.status(403).json({error:"Você não está vinculado a esta unidade."});
  const unit=await prisma.healthUnit.findUnique({where:{id:unitId},select:{municipality:true}});
  if(!unit)return res.status(404).json({error:"Unidade não encontrada."});
  const patient=await prisma.user.findFirst({where:{id:req.params.id,role:"PATIENT",active:true,OR:[{referenceHealthUnit:{is:{municipality:{equals:unit.municipality,mode:"insensitive"}}}},{referenceHealthUnitId:null}]},select:{id:true,name:true,email:true,phone:true,dateOfBirth:true,cpf:true,susCard:true,createdAt:true,referenceHealthUnit:{select:{id:true,name:true,municipality:true}},patientServiceRequests:{select:{id:true,category:true,status:true,createdAt:true,healthUnit:{select:{name:true}}},orderBy:{createdAt:"desc"},take:10},patientAppointments:{select:{id:true,startsAt:true,status:true,specialty:true,unit:true,doctor:{select:{name:true}}},orderBy:{startsAt:"desc"},take:10}}});
  if(!patient)return res.status(404).json({error:"Cidadão não encontrado neste município."});
  await prisma.auditEvent.create({data:{actorId:req.user.id,action:"RECEPTION_PATIENT_ADMIN_RECORD_VIEWED",entity:"User",entityId:patient.id}});
  res.json({patient:{id:patient.id,name:patient.name,email:patient.email,phone:patient.phone,dateOfBirth:patient.dateOfBirth,cpf:cpfMask(patient.cpf),susCard:susMask(patient.susCard),referenceUnit:patient.referenceHealthUnit?.name||"Unidade de referência não definida",registeredAt:patient.createdAt,requests:patient.patientServiceRequests,appointments:patient.patientAppointments}});
 }catch(e){logError(e,req);res.status(500).json({error:"Não foi possível abrir a ficha administrativa."})}
});


const serviceRequestStatusLabels={RECEIVED:"Recebida",IN_REVIEW:"Em análise",AWAITING_PATIENT:"Aguardando você",REFERRED:"Encaminhada",RESOLVED:"Orientação concluída",CLOSED:"Encerrada",PROPOSAL_SENT:"Aguardando sua confirmação",CONFIRMED:"Atendimento confirmado",CANCELLED:"Cancelada pelo cidadão",EXPIRED:"Expirada por falta de resposta",COMPLETED:"Atendimento concluído"};
const serviceRequestInclude={healthUnit:{select:{id:true,name:true,municipality:true}},handledBy:{select:{name:true}},proposedDoctor:{select:{id:true,name:true}},proposedPeriodSchedule:{select:{id:true,date:true,startsAt:true,endsAt:true,period:true,specialty:true,healthUnitId:true,doctorId:true}},appointment:{select:{id:true,startsAt:true,status:true,unit:true,specialty:true,doctor:{select:{name:true}}}}};
async function expireServiceRequestProposals(db, where = {}) {
 const now=new Date();
 // Expiração e trilha de auditoria precisam ser atômicas para não liberar
 // capacidade sem registrar a transição automática.
 const run=async tx=>{
  const due=await tx.serviceRequest.findMany({
   where:{...where,status:"PROPOSAL_SENT",responseDeadlineAt:{lte:now}},
   select:{id:true}
  });
  if(!due.length)return 0;
  let count=0;
  for(const item of due){
   const changed=await tx.serviceRequest.updateMany({
    where:{...where,id:item.id,status:"PROPOSAL_SENT",responseDeadlineAt:{lte:now}},
    data:{status:"EXPIRED",cancellationReason:"Prazo encerrado sem resposta do cidadão.",handledAt:now}
   });
   if(changed.count){
    await tx.auditEvent.create({data:{actorId:null,action:"SERVICE_REQUEST_PROPOSAL_EXPIRED",entity:"ServiceRequest",entityId:item.id}});
    count+=changed.count;
   }
  }
  return count;
 };
 return typeof db.$transaction==="function"?db.$transaction(run):run(db);
}
app.post("/api/patient/service-requests",auth(),roles("PATIENT"),async(req,res)=>{
 try{
  const d=z.object({healthUnitId:z.string().uuid(),category:z.enum(["CONSULTATION","VACCINATION","GUIDANCE"]),description:z.string().trim().min(5,"Explique brevemente o que você precisa.").max(1000)}).parse(req.body);
  const unit=await prisma.healthUnit.findFirst({where:{id:d.healthUnitId,active:true},select:{id:true}});
  if(!unit)return res.status(404).json({error:"Unidade não encontrada ou indisponível."});
  const item=await prisma.serviceRequest.create({data:{patientId:req.user.id,healthUnitId:unit.id,category:d.category,description:d.description},include:serviceRequestInclude});
  await log(req.user.id,"SERVICE_REQUEST_CREATED","ServiceRequest",item.id);
  res.status(201).json({request:item,message:"Solicitação recebida. A unidade analisará o pedido e responderá pelo portal."});
 }catch(e){logError(e,req);res.status(e.code==="P2003"?404:400).json({error:validationMessage(e)||"Não foi possível enviar sua solicitação."})}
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
  const d=z.object({periodScheduleId:z.string().uuid(),proposedStartsAt:z.string().datetime(),orientation:z.string().trim().max(1000).optional().nullable()}).parse(req.body);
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
   // Serializa reservas de horários sobrepostos do mesmo profissional, mesmo entre escalas diferentes.
   await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=(SELECT "doctorId" FROM "DoctorPeriodSchedule" WHERE "id"=${d.periodScheduleId}) FOR UPDATE`;
   const schedule=await tx.doctorPeriodSchedule.findUnique({where:{id:d.periodScheduleId},include:{doctor:{select:{id:true,active:true,role:true,twoFactorOn:true,twoFactorSecret:true}},healthUnit:{select:{id:true,name:true,active:true}},appointments:{where:{status:"SCHEDULED"},select:{id:true}}}});
   if(!schedule||!schedule.active||schedule.healthUnitId!==lockedRequest.healthUnitId||!schedule.healthUnit?.active)throw Object.assign(new Error("O período escolhido não pertence a esta unidade ou não está mais disponível."),{status:409});
   if(!schedule.doctor?.active||schedule.doctor.role!=="DOCTOR"||!schedule.doctor.twoFactorOn||!schedule.doctor.twoFactorSecret)throw Object.assign(new Error("O médico não está habilitado para receber novos atendimentos."),{status:409});
   const deadline=await nextUnitResponseDeadline(tx,lockedRequest.healthUnitId,now);
   if(!await isUnitOpenAt(tx,lockedRequest.healthUnitId,now))throw Object.assign(new Error("As propostas só podem ser enviadas durante o horário de funcionamento da unidade."),{status:409});
   const proposedStartsAt=new Date(d.proposedStartsAt), proposedEndsAt=new Date(proposedStartsAt.getTime()+30*60000);
   if(proposedStartsAt<=deadline||proposedStartsAt<=now||proposedStartsAt<schedule.startsAt||proposedEndsAt>schedule.endsAt||saoPauloDate(proposedStartsAt)!==schedule.date.toISOString().slice(0,10))throw Object.assign(new Error("Escolha um horário de 30 minutos dentro do período e posterior ao prazo de resposta, que termina às 12h do dia seguinte."),{status:400});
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
   const proposed=await tx.serviceRequest.update({where:{id:current.id},data:{status:"PROPOSAL_SENT",orientation:d.orientation===undefined?undefined:d.orientation||null,handledById:req.user.id,handledAt:now,proposedDoctorId:schedule.doctorId,proposedPeriodScheduleId:schedule.id,proposedStartsAt,proposalSentAt:now,responseDeadlineAt:deadline,appointmentId:null,cancellationReason:null},include:serviceRequestInclude});
   // Auditoria na mesma transação: se o registro falhar, a proposta também é revertida.
   await tx.auditEvent.create({data:{actorId:req.user.id,action:"SERVICE_REQUEST_PROPOSAL_SENT",entity:"ServiceRequest",entityId:proposed.id}});
   return proposed;
  },{maxWait:10000,timeout:15000});
  res.json({request:{...result,statusLabel:serviceRequestStatusLabels[result.status]},message:"Proposta enviada. O cidadão poderá aceitar ou recusar até às 12h do dia seguinte."});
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
    // A expiração detectada na própria resposta também precisa de trilha auditável.
    await tx.auditEvent.create({data:{actorId:null,action:"SERVICE_REQUEST_PROPOSAL_EXPIRED",entity:"ServiceRequest",entityId:current.id}});
    return {expired:true};
   }
   if(decision==="DECLINE"){
    const item=await tx.serviceRequest.update({where:{id:current.id},data:{status:"CANCELLED",cancellationReason:"Proposta recusada pelo cidadão.",handledAt:now},include:serviceRequestInclude});
    await tx.auditEvent.create({data:{actorId:req.user.id,action:"SERVICE_REQUEST_PROPOSAL_DECLINED",entity:"ServiceRequest",entityId:item.id}});
    return {item};
   }
   const schedule=current.proposedPeriodSchedule, proposedStartsAt=current.proposedStartsAt;
   if(!schedule||!proposedStartsAt||!schedule.active||proposedStartsAt<=now||proposedStartsAt<=current.responseDeadlineAt)throw Object.assign(new Error("O período proposto não está mais disponível. Entre em contato com a unidade."),{status:409});
   await tx.$queryRaw`SELECT "id" FROM "DoctorPeriodSchedule" WHERE "id"=${schedule.id} FOR UPDATE`;
   // Revalida conflitos sob bloqueio do médico para evitar dupla confirmação em escalas distintas.
   await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${schedule.doctorId} FOR UPDATE`;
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
   // Confirmação, consulta e auditoria são atômicas.
   await tx.auditEvent.createMany({data:[
    {actorId:req.user.id,action:"SERVICE_REQUEST_CONFIRMED",entity:"ServiceRequest",entityId:item.id},
    {actorId:req.user.id,action:"APPOINTMENT_CREATED_FROM_SERVICE_REQUEST",entity:"Appointment",entityId:appointment.id}
   ]});
   return {item,appointment};
  },{maxWait:10000,timeout:15000});
  if(result.expired)return res.status(410).json({error:"O prazo terminou às 12h. Esta proposta expirou e a vaga foi liberada."});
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
app.patch("/api/reception/check-ins/:id/status",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{try{
 const d=z.object({status:z.enum(["WAITING","CALLED","REFERRED"])}).parse(req.body);
 const result=await prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT "id" FROM "ReceptionCheckIn" WHERE "id"=${req.params.id} FOR UPDATE`;
  const current=await tx.receptionCheckIn.findUnique({where:{id:req.params.id},include:{appointment:{select:{status:true}}}});
  if(!current)throw Object.assign(new Error("Registro da fila não encontrado."),{status:404});
  if(!await receptionUnitAccess(req.user,current.healthUnitId))throw Object.assign(new Error("Você não está vinculado a esta unidade."),{status:403});
  if(current.appointment.status!=="SCHEDULED")throw Object.assign(new Error("Este agendamento já foi concluído ou atualizado; a fila não pode mais ser alterada."),{status:409});
  if(current.status==="REFERRED"&&d.status!=="REFERRED")throw Object.assign(new Error("O cidadão já foi encaminhado ao profissional. Esta etapa não pode ser desfeita pela recepção."),{status:409});
  if(d.status==="REFERRED"&&current.status!=="CALLED")throw Object.assign(new Error("Chame o cidadão antes de encaminhá-lo ao profissional."),{status:409});
  if(d.status==="CALLED"&&current.status!=="WAITING"&&current.status!=="CALLED")throw Object.assign(new Error("Não é possível chamar o cidadão neste estado da fila."),{status:409});
  if(d.status==="WAITING"&&current.status!=="CALLED"&&current.status!=="WAITING")throw Object.assign(new Error("Não é possível devolver o cidadão à fila neste estado."),{status:409});
  if(current.status===d.status)return current;
  const updated=await tx.receptionCheckIn.update({where:{id:current.id},data:{status:d.status}});
  const action=d.status==="CALLED"?"RECEPTION_PATIENT_CALLED":d.status==="WAITING"?"RECEPTION_PATIENT_RETURNED":"RECEPTION_PATIENT_REFERRED";
  await tx.auditEvent.create({data:{actorId:req.user.id,action,entity:"ReceptionCheckIn",entityId:current.id}});
  return updated;
 });
 const messages={WAITING:"Cidadão devolvido à fila.",CALLED:"Cidadão marcado como chamado.",REFERRED:"Cidadão encaminhado ao profissional. A consulta permanece aguardando conclusão clínica."};
 res.json({checkIn:result,message:messages[result.status]});
 }catch(e){logError(e,req);res.status(e.status||400).json({error:validationMessage(e)||"Não foi possível atualizar a fila."})}});
app.patch("/api/reception/check-ins/:id/complete",auth(),roles("RECEPTIONIST","ADMIN"),async(req,res)=>{
 res.status(410).json({error:"A recepção não pode finalizar consultas. Encaminhe o cidadão ao profissional responsável; a conclusão será registrada no painel clínico."});
});

app.get("/api/appointments",auth(),roles("PATIENT","DOCTOR","ADMIN"),async(req,res)=>{const where=req.user.role==="PATIENT"?{patientId:req.user.id}:req.user.role==="DOCTOR"?{doctorId:req.user.id}:{};const rows=await prisma.appointment.findMany({where,include:{patient:{select:{id:true,name:true,cpf:true,susCard:true,phone:true}},doctor:{select:{name:true}},periodSchedule:{select:{id:true,period:true,startsAt:true,endsAt:true,healthUnitId:true,doctorId:true}}},orderBy:{startsAt:"asc"}});res.json({appointments:rows.map(a=>({id:a.id,startsAt:a.startsAt,specialty:a.specialty,unit:a.unit,status:a.status,doctor:a.doctor.name,periodSchedule:a.periodSchedule?{id:a.periodSchedule.id,period:a.periodSchedule.period,startsAt:a.periodSchedule.startsAt,endsAt:a.periodSchedule.endsAt,healthUnitId:a.periodSchedule.healthUnitId,doctorId:a.periodSchedule.doctorId}:null,patient:req.user.role==="PATIENT"?undefined:{id:a.patient.id,name:a.patient.name,cpf:cpfMask(a.patient.cpf),susCard:susMask(a.patient.susCard),phone:a.patient.phone}}))})});
app.post("/api/appointments",auth(),roles("PATIENT"),async(req,res)=>{
 try{
  const d=z.object({periodScheduleId:z.string().uuid().optional(),slotId:z.string().uuid().optional()}).refine(v=>Boolean(v.periodScheduleId||v.slotId),"Selecione um período.");
  const input=d.parse(req.body);
  const a=await prisma.$transaction(async tx=>{
   if(input.periodScheduleId){
    await tx.$queryRaw`SELECT "id" FROM "DoctorPeriodSchedule" WHERE "id" = ${input.periodScheduleId} FOR UPDATE`;
    const schedule=await tx.doctorPeriodSchedule.findUnique({where:{id:input.periodScheduleId},include:{appointments:{where:{status:"SCHEDULED"},select:{id:true}}}});
    const held=await tx.serviceRequest.count({where:{proposedPeriodScheduleId:input.periodScheduleId,status:"PROPOSAL_SENT",responseDeadlineAt:{gt:new Date()}}});
    if(!schedule||!schedule.active||schedule.startsAt<=new Date()||schedule.appointments.length+held>=schedule.capacity||!isAllowedOperatingSchedule(schedule.date.toISOString().slice(0,10),schedule.period)||saoPauloDate(schedule.startsAt)!==schedule.date.toISOString().slice(0,10)||!isWithinPeriodTimes(schedule.period,localTime(schedule.startsAt),localTime(schedule.endsAt)))throw Object.assign(new Error("Este período não está mais disponível ou está fora dos dias permitidos."),{status:409});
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
app.use((e,q,s,n)=>{logError(e,q);if(s.headersSent)return n(e);s.status(500).json({error:"Não foi possível concluir a solicitação. Tente novamente mais tarde.",requestId:requestId(q)})});
if (require.main === module) {
  app.listen(PORT, () => {
    console.log("Plataforma de Saúde na porta " + PORT);
  });
}

module.exports = app;
process.on("beforeExit",()=>prisma.$disconnect());