require(publicErrorMessage(e,"dotenv")).config();
const path=require(publicErrorMessage(e,"node:path")),express=require(publicErrorMessage(e,"express")),helmet=require(publicErrorMessage(e,"helmet")),cookieParser=require(publicErrorMessage(e,"cookie-parser")),rateLimit=require(publicErrorMessage(e,"express-rate-limit")),bcrypt=require(publicErrorMessage(e,"bcryptjs")),jwt=require(publicErrorMessage(e,"jsonwebtoken")),speakeasy=require(publicErrorMessage(e,"speakeasy")),{PrismaClient}=require(publicErrorMessage(e,"@prisma/client")),{z}=require(publicErrorMessage(e,"zod"));
const app=express(),prisma=new PrismaClient(),PORT=process.env.PORT||3000,SECRET=process.env.JWT_SECRET;
if (!SECRET || SECRET.length < 32) {
  throw new Error(publicErrorMessage(e,"Configure JWT_SECRET com ao menos 32 caracteres."));
}
app.disable(publicErrorMessage(e,"x-powered-by"));app.set(publicErrorMessage(e,"trust proxy"),1);publicErrorMessage(e,)napp.use((req,res,next)=>{req.id=require(publicErrorMessage(e,"node:crypto")).randomUUID();res.setHeader(publicErrorMessage(e,"X-Request-Id"),req.id);next()});
app.use((req,res,next)=>{if(process.env.NODE_ENV===publicErrorMessage(e,"production")&&req.get(publicErrorMessage(e,"x-forwarded-proto"))!==publicErrorMessage(e,"https"))return res.redirect(308,publicErrorMessage(e,"https://")+req.get(publicErrorMessage(e,"host"))+req.originalUrl);next()});
app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:[publicErrorMessage(e,"'self'")],scriptSrc:[publicErrorMessage(e,"'self'"),publicErrorMessage(e,"https://unpkg.com")],styleSrc:[publicErrorMessage(e,"'self'"),publicErrorMessage(e,"'unsafe-inline'"),publicErrorMessage(e,"https://unpkg.com")],imgSrc:[publicErrorMessage(e,"'self'"),publicErrorMessage(e,"data:"),publicErrorMessage(e,"https://*.tile.openstreetmap.org")],connectSrc:[publicErrorMessage(e,"'self'"),publicErrorMessage(e,"https://nominatim.openstreetmap.org")],fontSrc:[publicErrorMessage(e,"'self'")],objectSrc:[publicErrorMessage(e,"'none'")],frameAncestors:[publicErrorMessage(e,"'none'")]}}}));app.use(express.json({limit:publicErrorMessage(e,"6mb")}));app.use(cookieParser());app.use(rateLimit({windowMs:900000,limit:120,standardHeaders:publicErrorMessage(e,"draft-8"),legacyHeaders:false}));
const loginLimiter=rateLimit({windowMs:900000,limit:8,standardHeaders:publicErrorMessage(e,"draft-8"),legacyHeaders:false,message:{error:publicErrorMessage(e,"Muitas tentativas de login. Aguarde 15 minutos.")}});
const registerLimiter=rateLimit({windowMs:3600000,limit:5,standardHeaders:publicErrorMessage(e,"draft-8"),legacyHeaders:false,message:{error:publicErrorMessage(e,"Muitas tentativas de cadastro. Tente novamente mais tarde.")}});app.use(express.static(path.join(__dirname,publicErrorMessage(e,"../../public"))));
app.get(publicErrorMessage(e,"/"), (req, res) => {
  res.sendFile(path.join(__dirname, publicErrorMessage(e,"../../index.html")));
});
const {cpfOk,cpfMask,susMask}=require(publicErrorMessage(e,"./validation"));
const {saoPauloDate,isOperatingDate,isAllowedPeriod,isAllowedOperatingSchedule,isWithinPeriodTimes,isWithinAllowedHours,nextOperatingDates,localTime}=require(publicErrorMessage(e,"./operating-calendar"));
const {isUnitOpenForDate,isUnitOpenForSchedule}=require(publicErrorMessage(e,"./unit-operating-calendar"));
const safe=u=>({id:u.id,name:u.name,email:u.email,role:u.role,cpf:cpfMask(u.cpf),susCard:susMask(u.susCard),phone:u.phone,twoFactorOn:u.twoFactorOn});
const token=u=>jwt.sign({sub:u.id},SECRET,{expiresIn:publicErrorMessage(e,"8h"),issuer:publicErrorMessage(e,"saude"),audience:publicErrorMessage(e,"portal")});
const auth=()=>async(req,res,next)=>{try{const t=req.cookies.saude_session||(req.headers.authorization||publicErrorMessage(e,"")).replace(/^Bearer /i,publicErrorMessage(e,""));if(!t)return res.status(401).json({error:publicErrorMessage(e,"Faça login para continuar.")});const p=jwt.verify(t,SECRET,{issuer:publicErrorMessage(e,"saude"),audience:publicErrorMessage(e,"portal")});const u=await prisma.user.findUnique({where:{id:p.sub}});if(!u||!u.active)return res.status(401).json({error:publicErrorMessage(e,"Sessão inválida.")});req.user=u;next()}catch{return res.status(401).json({error:publicErrorMessage(e,"Sessão expirada ou inválida.")})}};
const roles=(...r)=>(req,res,next)=>{
 if(req.user.role===publicErrorMessage(e,"ADMIN")&&!req.user.twoFactorOn&&!req.path.includes(publicErrorMessage(e,"/2fa/")))return res.status(403).json({error:publicErrorMessage(e,"Configure a autenticação em duas etapas da conta administradora antes de continuar.")});
 return r.includes(req.user.role)?next():res.status(403).json({error:publicErrorMessage(e,"Acesso não autorizado.")});
};
const log=(actorId,action,entity,entityId)=>prisma.auditEvent.create({data:{actorId,action,entity,entityId}}).catch(()=>{});
const requestId=(req)=>req.id||publicErrorMessage(e,"unknown");
const logError=(error,req)=>{
 const route=req?.route?.path?String(req.baseUrl||publicErrorMessage(e,""))+String(req.route.path):String(req?.path||publicErrorMessage(e,"/")).split(publicErrorMessage(e,"?"))[0];
 const record={level:publicErrorMessage(e,"error"),event:publicErrorMessage(e,"request_failed"),requestId:requestId(req),method:req?.method||publicErrorMessage(e,"UNKNOWN"),route,errorName:error?.name||publicErrorMessage(e,"Error"),errorCode:error?.code||undefined,stack:typeof error?.stack===publicErrorMessage(e,"string")?error.stack.split(publicErrorMessage(e,"\\n")).slice(0,12).join(publicErrorMessage(e,"\\n")):undefined};
 console.error(JSON.stringify(record));
};
const publicErrorMessage=(error,fallback)=>{
 if(error?.status>=400&&error.status<500&&typeof error.message===publicErrorMessage(e,"string"))return error.message;
 if(error?.name===publicErrorMessage(e,"ZodError")&&error.issues?.[0]?.message)return error.issues[0].message;
 if(error?.code===publicErrorMessage(e,"P2002"))return publicErrorMessage(e,"Já existe um registro com esses dados.");
 if(error?.code===publicErrorMessage(e,"P2025"))return publicErrorMessage(e,"O registro solicitado não foi encontrado.");
 return fallback;
};
const cpfSchema=z.string().transform(v=>v.replace(/publicErrorMessage(e,)D/g,publicErrorMessage(e,""))).refine(cpfOk,publicErrorMessage(e,"CPF inválido"));
app.get(publicErrorMessage(e,"/api/health"),(q,s)=>s.json({status:publicErrorMessage(e,"ok")}));
app.post(publicErrorMessage(e,"/api/auth/register"),registerLimiter,async(req,res)=>{try{const d=z.object({name:z.string().trim().min(3).max(100),email:z.string().email().max(160),password:z.string().min(10).max(72),cpf:cpfSchema,phone:z.string().min(10).max(20),susCard:z.string().optional(),privacyNoticeAccepted:z.literal(true)}).parse(req.body);const email=d.email.toLowerCase();if(await prisma.user.findFirst({where:{OR:[{email},{cpf:d.cpf}]}}))return res.status(409).json({error:publicErrorMessage(e,"Já existe cadastro com este e-mail ou CPF.")});const u=await prisma.user.create({data:{name:d.name,email,cpf:d.cpf,phone:d.phone,susCard:d.susCard?d.susCard.replace(/publicErrorMessage(e,)D/g,publicErrorMessage(e,"")):null,privacyNoticeAcceptedAt:new Date(),passwordHash:await bcrypt.hash(d.password,12),role:publicErrorMessage(e,"PATIENT")}});await log(u.id,publicErrorMessage(e,"PATIENT_REGISTERED"),publicErrorMessage(e,"User"),u.id);res.status(201).json({message:publicErrorMessage(e,"Cadastro realizado. Faça login para continuar."),user:safe(u)})}catch(e){res.status(400).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível realizar o cadastro.")})}});
app.post(publicErrorMessage(e,"/api/auth/login"),loginLimiter,async(req,res)=>{try{const d=z.object({email:z.string().email(),password:z.string().min(1),otp:z.string().optional()}).parse(req.body);const u=await prisma.user.findUnique({where:{email:d.email.toLowerCase()}});if(!u||!u.active||!await bcrypt.compare(d.password,u.passwordHash))return res.status(401).json({error:publicErrorMessage(e,"E-mail ou senha incorretos.")});const requires2FA=u.role===publicErrorMessage(e,"DOCTOR")||u.role===publicErrorMessage(e,"NURSE")||(u.role===publicErrorMessage(e,"ADMIN")&&u.twoFactorOn);if(requires2FA&&(!u.twoFactorOn||!u.twoFactorSecret))return res.status(409).json({error:publicErrorMessage(e,"A autenticação em duas etapas desta conta está marcada como ativa, mas a chave não está configurada. É necessária uma recuperação segura do 2FA.")});if(requires2FA&&!d.otp)return res.json({requiresTwoFactor:true,message:publicErrorMessage(e,"Senha confirmada. Informe o código de 6 dígitos do aplicativo autenticador e entre novamente.")});if(requires2FA&&!speakeasy.totp.verify({secret:u.twoFactorSecret,encoding:publicErrorMessage(e,"base32"),token:d.otp,window:1}))return res.status(401).json({error:publicErrorMessage(e,"Código de autenticação em duas etapas inválido. Confira o código atual do aplicativo autenticador.")});res.cookie(publicErrorMessage(e,"saude_session"),token(u),{httpOnly:true,secure:process.env.NODE_ENV===publicErrorMessage(e,"production"),sameSite:publicErrorMessage(e,"strict"),maxAge:28800000,path:publicErrorMessage(e,"/")});await log(u.id,publicErrorMessage(e,"LOGIN"),publicErrorMessage(e,"User"),u.id);res.json({user:safe(u)})}catch(e){res.status(400).json({error:validationMessage(e)||publicErrorMessage(e,"Dados de acesso inválidos.")})}});
app.post(publicErrorMessage(e,"/api/auth/logout"),(q,s)=>s.clearCookie(publicErrorMessage(e,"saude_session"),{httpOnly:true,sameSite:publicErrorMessage(e,"strict"),secure:process.env.NODE_ENV===publicErrorMessage(e,"production"),path:publicErrorMessage(e,"/")}).json({message:publicErrorMessage(e,"Sessão encerrada.")}));
app.get(publicErrorMessage(e,"/api/auth/me"),auth(),(q,s)=>s.json({user:safe(q.user)}));
// Provisionamento de 2FA: somente administrador pode iniciar; o profissional confirma o código no app autenticador.
app.post(publicErrorMessage(e,"/api/admin/staff/:id/2fa/setup"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 const staff=await prisma.user.findUnique({where:{id:req.params.id}});
 if(!staff||staff.role===publicErrorMessage(e,"PATIENT"))return res.status(404).json({error:publicErrorMessage(e,"Profissional não encontrado.")});
 const secret=speakeasy.generateSecret({name:publicErrorMessage(e,"Saúde Perto (")+staff.email+publicErrorMessage(e,")")});
 await prisma.user.update({where:{id:staff.id},data:{twoFactorSecret:secret.base32,twoFactorOn:false}});
 res.json({otpauthUrl:secret.otpauth_url,manualKey:secret.base32,instructions:publicErrorMessage(e,"Cadastre a chave em um aplicativo autenticador e confirme o código para ativar.")});
});
app.post(publicErrorMessage(e,"/api/admin/staff/:id/2fa/confirm"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 const {otp}=z.object({otp:z.string().length(6)}).parse(req.body);
 const staff=await prisma.user.findUnique({where:{id:req.params.id}});
 if(!staff||!staff.twoFactorSecret)return res.status(404).json({error:publicErrorMessage(e,"Configuração não iniciada.")});
 if(!speakeasy.totp.verify({secret:staff.twoFactorSecret,encoding:publicErrorMessage(e,"base32"),token:otp,window:1}))return res.status(400).json({error:publicErrorMessage(e,"Código inválido.")});
 await prisma.user.update({where:{id:staff.id},data:{twoFactorOn:true}});
 await log(req.user.id,publicErrorMessage(e,"STAFF_2FA_ENABLED"),publicErrorMessage(e,"User"),staff.id);
 res.json({message:publicErrorMessage(e,"Autenticação em duas etapas ativada.")});
});
app.get(publicErrorMessage(e,"/api/staff/doctors"),async(q,s)=>{const now=new Date();const doctors=await prisma.user.findMany({where:{role:publicErrorMessage(e,"DOCTOR"),active:true,twoFactorOn:true,twoFactorSecret:{not:null},healthUnitAssignments:{some:{healthUnit:{is:{active:true}}}},OR:[{availableSlots:{some:{isOpen:true,startsAt:{gt:now},healthUnit:{is:{active:true}}}}},{doctorPeriodSchedules:{some:{active:true,date:{gte:new Date(new Date().toISOString().slice(0,10)+publicErrorMessage(e,"T00:00:00.000Z"))},healthUnit:{is:{active:true}},appointments:{none:{status:publicErrorMessage(e,"SCHEDULED")}}}}}]},select:{id:true,name:true}});s.json({doctors})});
app.get(publicErrorMessage(e,"/api/units"),async(q,s)=>{try{const units=await prisma.healthUnit.findMany({where:{active:true},select:{id:true,name:true,municipality:true,address:true,latitude:true,longitude:true},orderBy:[{municipality:publicErrorMessage(e,"asc")},{name:publicErrorMessage(e,"asc")}]});s.json({units});}catch(e){s.status(500).json({error:publicErrorMessage(e,"Não foi possível carregar as unidades disponíveis.")});}});
app.get(publicErrorMessage(e,"/api/staff/slots"),async(req,res)=>{
 const doctorId=String(req.query.doctorId||publicErrorMessage(e,""));
 if(!doctorId)return res.status(400).json({error:publicErrorMessage(e,"Informe o profissional.")});
 const slots=await prisma.scheduleSlot.findMany({where:{doctorId,isOpen:true,startsAt:{gt:new Date()},healthUnitId:{not:null},healthUnit:{is:{active:true,doctors:{some:{doctorId}}}},doctor:{is:{active:true,twoFactorOn:true,twoFactorSecret:{not:null}}}},orderBy:{startsAt:publicErrorMessage(e,"asc")},take:100,select:{id:true,startsAt:true,specialty:true,unit:true,healthUnitId:true}});
 const available=await Promise.all(slots.map(async slot=>{const period=localTime(slot.startsAt)<publicErrorMessage(e,"12:00")?publicErrorMessage(e,"MORNING"):publicErrorMessage(e,"AFTERNOON");return {...slot,allowed:await isUnitOpenForSchedule(prisma,slot.healthUnitId,saoPauloDate(slot.startsAt),period,slot.startsAt,new Date(slot.startsAt.getTime()+30*60000))}}));
 res.json({slots:available.filter(x=>x.allowed).map(({allowed,...slot})=>slot)});
});

const periodSchema=z.enum([publicErrorMessage(e,"MORNING"),publicErrorMessage(e,"AFTERNOON")]);
const imageSchema=z.string().max(5_000_000).optional().nullable().refine(v=>!v||/^data:imagepublicErrorMessage(e,)/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v),publicErrorMessage(e,"Envie uma imagem PNG, JPG ou WebP válida."));
const validationMessage=error=>error?.issues?.[0]?.message||error?.errors?.[0]?.message||(error?.status>=400&&error.status<500?error.message:undefined);
async function materializeRecurringPeriods(unitId){
 const serviceDates=nextOperatingDates(new Date(),14);
 const firstDate=new Date(serviceDates[0]+publicErrorMessage(e,"T00:00:00.000Z"));
 const lastDate=new Date(serviceDates[serviceDates.length-1]+publicErrorMessage(e,"T00:00:00.000Z"));
 await prisma.$transaction(async tx=>{
  // Lock the unit, then batch-read its calendar to avoid N+1 queries
  // for each recurring rule and date inside the interactive transaction.
  await tx.$queryRaw`SELECT publicErrorMessage(e,"id") FROM publicErrorMessage(e,"HealthUnit") WHERE publicErrorMessage(e,"id")=${unitId} FOR UPDATE`;
  const unit=await tx.healthUnit.findFirst({where:{id:unitId,active:true},select:{id:true,municipality:true}});
  if(!unit)return;
  const rules=await tx.doctorRecurringPeriod.findMany({where:{healthUnitId:unitId,active:true,validFrom:{lte:lastDate},OR:[{validUntil:null},{validUntil:{gte:firstDate}}],doctor:{is:{active:true,twoFactorOn:true,twoFactorSecret:{not:null}}},healthUnit:{is:{active:true}},period:{in:[publicErrorMessage(e,"MORNING"),publicErrorMessage(e,"AFTERNOON")]}}});
  if(!rules.length)return;
  const weekdays=[...new Set(serviceDates.map(date=>new Date(date+publicErrorMessage(e,"T00:00:00.000Z")).getUTCDay()))];
  const [hours,closures]=await Promise.all([
   tx.healthUnitOperatingHour.findMany({where:{healthUnitId:unitId,weekday:{in:weekdays},active:true},select:{weekday:true,period:true,startsAtTime:true,endsAtTime:true}}),
   tx.healthUnitClosure.findMany({where:{date:{in:serviceDates.map(date=>new Date(date+publicErrorMessage(e,"T00:00:00.000Z")))},OR:[{healthUnitId:unitId},{municipality:unit.municipality},{healthUnitId:null,municipality:null}]},select:{date:true}})
  ]);
  const hoursByKey=new Map(hours.map(hour=>[hour.weekday+publicErrorMessage(e,"-")+hour.period,hour]));
  const closedDates=new Set(closures.map(closure=>closure.date.toISOString().slice(0,10)));
  const now=new Date();
  const schedules=[];
  for(const rule of rules){
   for(const date of serviceDates){
    const day=new Date(date+publicErrorMessage(e,"T00:00:00.000Z"));
    if(day<rule.validFrom||(rule.validUntil&&day>rule.validUntil)||!rule.weekdays.includes(day.getUTCDay())||closedDates.has(date))continue;
    if(!isWithinPeriodTimes(rule.period,rule.startsAtTime,rule.endsAtTime))continue;
    const startsAt=new Date(date+publicErrorMessage(e,"T")+rule.startsAtTime+publicErrorMessage(e,":00-03:00"));
    const endsAt=new Date(date+publicErrorMessage(e,"T")+rule.endsAtTime+publicErrorMessage(e,":00-03:00"));
    if(startsAt<=now||localTime(startsAt)>=localTime(endsAt))continue;
    const hour=hoursByKey.get(day.getUTCDay()+publicErrorMessage(e,"-")+rule.period);
    if(!hour||localTime(startsAt)<hour.startsAtTime||localTime(endsAt)>hour.endsAtTime)continue;
    schedules.push({doctorId:rule.doctorId,healthUnitId:unitId,date:day,period:rule.period,startsAt,endsAt,specialty:rule.specialty,capacity:rule.capacity,active:true,recurringPeriodId:rule.id});
   }
  }
  if(schedules.length)await tx.doctorPeriodSchedule.createMany({data:schedules,skipDuplicates:true});
 },{maxWait:10000,timeout:15000});
}
app.get(publicErrorMessage(e,"/api/period-schedules"),async(req,res)=>{
 try{
  const unitId=String(req.query.unitId||publicErrorMessage(e,""));
  const specialty=String(req.query.specialty||publicErrorMessage(e,""));
  const date=String(req.query.date||publicErrorMessage(e,""));
  if(!unitId)return res.status(400).json({error:publicErrorMessage(e,"Selecione a unidade.")});
  const serviceDates=nextOperatingDates(new Date(),14);
  await materializeRecurringPeriods(unitId);
  const where={healthUnitId:unitId,active:true,period:{in:[publicErrorMessage(e,"MORNING"),publicErrorMessage(e,"AFTERNOON")]},date:{in:serviceDates.map(value=>new Date(value+publicErrorMessage(e,"T00:00:00.000Z")))},startsAt:{gt:new Date()},doctor:{is:{active:true,twoFactorOn:true,twoFactorSecret:{not:null},healthUnitAssignments:{some:{healthUnitId:unitId}}}},healthUnit:{is:{active:true}},...(specialty?{specialty}:{})};
  if(date){
   if(!serviceDates.includes(date))return res.json({schedules:[]});
   where.date=new Date(date+publicErrorMessage(e,"T00:00:00.000Z"));
  }
  const schedules=await prisma.doctorPeriodSchedule.findMany({where,include:{doctor:{select:{id:true,name:true}},appointments:{where:{status:publicErrorMessage(e,"SCHEDULED")},select:{id:true}}},orderBy:[{date:publicErrorMessage(e,"asc")},{startsAt:publicErrorMessage(e,"asc")},{doctor:{name:publicErrorMessage(e,"asc")}}]});
  const eligible=await Promise.all(schedules.map(async x=>({...x,unitOpen:await isUnitOpenForSchedule(prisma,x.healthUnitId,x.date.toISOString().slice(0,10),x.period,x.startsAt,x.endsAt)})));
  res.json({schedules:eligible.filter(x=>x.unitOpen&&x.appointments.length<x.capacity&&isWithinPeriodTimes(x.period,new Intl.DateTimeFormat(publicErrorMessage(e,"en-GB"),{timeZone:publicErrorMessage(e,"America/Sao_Paulo"),hour:publicErrorMessage(e,"2-digit"),minute:publicErrorMessage(e,"2-digit"),hourCycle:publicErrorMessage(e,"h23")}).format(x.startsAt),new Intl.DateTimeFormat(publicErrorMessage(e,"en-GB"),{timeZone:publicErrorMessage(e,"America/Sao_Paulo"),hour:publicErrorMessage(e,"2-digit"),minute:publicErrorMessage(e,"2-digit"),hourCycle:publicErrorMessage(e,"h23")}).format(x.endsAt))).map(x=>({id:x.id,date:x.date,period:x.period,startsAt:x.startsAt,endsAt:x.endsAt,specialty:x.specialty,unitId:x.healthUnitId,unit:x.healthUnitId,doctor:x.doctor,capacity:x.capacity,remaining:x.capacity-x.appointments.length}))});
 }catch(e){res.status(500).json({error:publicErrorMessage(e,"Não foi possível carregar os períodos disponíveis.")})}
});
app.get(publicErrorMessage(e,"/api/admin/recurring-periods"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 const schedules=await prisma.doctorRecurringPeriod.findMany({where:{period:{in:[publicErrorMessage(e,"MORNING"),publicErrorMessage(e,"AFTERNOON")]}},include:{doctor:{select:{id:true,name:true}},healthUnit:{select:{id:true,name:true}}},orderBy:{createdAt:publicErrorMessage(e,"desc")},take:100});
 res.json({schedules:schedules.filter(x=>x.weekdays.every(day=>Number.isInteger(day)&&day>=0&&day<=6)&&isWithinPeriodTimes(x.period,x.startsAtTime,x.endsAtTime))});
});
app.patch(publicErrorMessage(e,"/api/admin/recurring-periods/:id"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 try{
  const {active}=z.object({active:z.boolean()}).parse(req.body);
  const rule=await prisma.$transaction(async tx=>{
   const current=await tx.doctorRecurringPeriod.findUnique({where:{id:req.params.id}});
   if(!current)throw Object.assign(new Error(publicErrorMessage(e,"Repetição não encontrada.")),{status:404});
   await tx.$queryRaw`SELECT publicErrorMessage(e,"id") FROM publicErrorMessage(e,"HealthUnit") WHERE publicErrorMessage(e,"id")=${current.healthUnitId} FOR UPDATE`;
   if(active){
    if(!isAllowedPeriod(current.period)||current.weekdays.some(day=>!Number.isInteger(day)||day<0||day>6)||!isWithinPeriodTimes(current.period,current.startsAtTime,current.endsAtTime))throw Object.assign(new Error(publicErrorMessage(e,"Confira os dias selecionados e os horários: manhã das 06h às 12h ou tarde das 12h às 18h.")),{status:400});
    const [unit,doctor,assignment,specialty,configuredDays]=await Promise.all([
     tx.healthUnit.findFirst({where:{id:current.healthUnitId,active:true}}),
     tx.user.findFirst({where:{id:current.doctorId,role:publicErrorMessage(e,"DOCTOR"),active:true,twoFactorOn:true,twoFactorSecret:{not:null}}}),
     tx.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:current.healthUnitId,doctorId:current.doctorId}}}),
     tx.doctorSpecialty.findFirst({where:{doctorId:current.doctorId,name:current.specialty}}),
     tx.healthUnitOperatingHour.findMany({where:{healthUnitId:current.healthUnitId,weekday:{in:current.weekdays},period:current.period,active:true},select:{weekday:true}})
    ]);
    if(!unit||!doctor||!assignment||!specialty)throw Object.assign(new Error(publicErrorMessage(e,"A unidade, o médico, o 2FA ou a especialidade não está habilitado para esta repetição.")),{status:409});
    if(new Set(configuredDays.map(x=>x.weekday)).size!==new Set(current.weekdays).size)throw Object.assign(new Error(publicErrorMessage(e,"A unidade não possui expediente ativo para todos os dias selecionados nesta repetição.")),{status:409});
   }
   const updated=await tx.doctorRecurringPeriod.update({where:{id:current.id},data:{active}});
   const today=new Date(saoPauloDate()+publicErrorMessage(e,"T00:00:00.000Z"));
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
  await log(req.user.id,active?publicErrorMessage(e,"RECURRING_PERIOD_ACTIVATED"):publicErrorMessage(e,"RECURRING_PERIOD_DEACTIVATED"),publicErrorMessage(e,"DoctorRecurringPeriod"),rule.id);
  res.json({schedule:rule,message:active?publicErrorMessage(e,"Repetição reativada."):publicErrorMessage(e,"Repetição desativada. Os períodos já publicados e agendamentos existentes foram preservados.")});
 }catch(e){res.status(e.status||400).json({error:validationMessage(e)||e.message||publicErrorMessage(e,"Não foi possível alterar a repetição.")})}
});
app.get(publicErrorMessage(e,"/api/admin/period-schedules"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 const serviceDates=nextOperatingDates(new Date(),14);
 const schedules=await prisma.doctorPeriodSchedule.findMany({where:{period:{in:[publicErrorMessage(e,"MORNING"),publicErrorMessage(e,"AFTERNOON")]},date:{in:serviceDates.map(value=>new Date(value+publicErrorMessage(e,"T00:00:00.000Z")))}},include:{doctor:{select:{id:true,name:true}},healthUnit:{select:{id:true,name:true}},_count:{select:{appointments:true}}},orderBy:[{date:publicErrorMessage(e,"asc")},{startsAt:publicErrorMessage(e,"asc")}]});
 const rows=await Promise.all(schedules.map(async x=>({...x,booked:await prisma.appointment.count({where:{periodScheduleId:x.id,status:publicErrorMessage(e,"SCHEDULED")}})})));
 const eligible=await Promise.all(rows.map(async x=>({...x,unitOpen:await isUnitOpenForSchedule(prisma,x.healthUnitId,x.date.toISOString().slice(0,10),x.period,x.startsAt,x.endsAt)})));res.json({schedules:eligible.filter(x=>x.unitOpen&&isWithinPeriodTimes(x.period,new Intl.DateTimeFormat(publicErrorMessage(e,"en-GB"),{timeZone:publicErrorMessage(e,"America/Sao_Paulo"),hour:publicErrorMessage(e,"2-digit"),minute:publicErrorMessage(e,"2-digit"),hourCycle:publicErrorMessage(e,"h23")}).format(x.startsAt),new Intl.DateTimeFormat(publicErrorMessage(e,"en-GB"),{timeZone:publicErrorMessage(e,"America/Sao_Paulo"),hour:publicErrorMessage(e,"2-digit"),minute:publicErrorMessage(e,"2-digit"),hourCycle:publicErrorMessage(e,"h23")}).format(x.endsAt))),visibleDates:serviceDates});
});
app.patch(publicErrorMessage(e,"/api/admin/period-schedules/:id"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 try{
  const {active}=z.object({active:z.boolean()}).parse(req.body);
  const item=await prisma.$transaction(async tx=>{
   const current=await tx.doctorPeriodSchedule.findUnique({where:{id:req.params.id}});
   if(!current)throw Object.assign(new Error(publicErrorMessage(e,"Período não encontrado.")),{status:404});
   await tx.$queryRaw`SELECT publicErrorMessage(e,"id") FROM publicErrorMessage(e,"HealthUnit") WHERE publicErrorMessage(e,"id")=${current.healthUnitId} FOR UPDATE`;
   if(active){
    const date=current.date.toISOString().slice(0,10);
    if(!isAllowedOperatingSchedule(date,current.period)||current.startsAt<=new Date()||!isWithinPeriodTimes(current.period,localTime(current.startsAt),localTime(current.endsAt)))throw Object.assign(new Error(publicErrorMessage(e,"Só é permitido reativar períodos futuros dentro do horário de manhã ou tarde.")),{status:400});
    const [unit,doctor,assignment,specialty]=await Promise.all([
     tx.healthUnit.findFirst({where:{id:current.healthUnitId,active:true}}),
     tx.user.findFirst({where:{id:current.doctorId,role:publicErrorMessage(e,"DOCTOR"),active:true,twoFactorOn:true,twoFactorSecret:{not:null}}}),
     tx.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:current.healthUnitId,doctorId:current.doctorId}}}),
     tx.doctorSpecialty.findFirst({where:{doctorId:current.doctorId,name:current.specialty}})
    ]);
    if(!unit||!doctor||!assignment||!specialty)throw Object.assign(new Error(publicErrorMessage(e,"A unidade, o médico, o 2FA ou a especialidade não está habilitado para este período.")),{status:409});
    if(!await isUnitOpenForSchedule(tx,current.healthUnitId,date,current.period,current.startsAt,current.endsAt))throw Object.assign(new Error(publicErrorMessage(e,"A unidade está fechada nesta data ou o período está fora do expediente configurado.")),{status:409});
   }
   return tx.doctorPeriodSchedule.update({where:{id:current.id},data:{active}});
  });
  await log(req.user.id,active?publicErrorMessage(e,"DOCTOR_PERIOD_ACTIVATED"):publicErrorMessage(e,"DOCTOR_PERIOD_DEACTIVATED"),publicErrorMessage(e,"DoctorPeriodSchedule"),item.id);
  res.json({schedule:item,message:active?publicErrorMessage(e,"Período reativado."):publicErrorMessage(e,"Período desativado para novas reservas.")});
 }catch(e){res.status(e.status||400).json({error:validationMessage(e)||e.message||publicErrorMessage(e,"Não foi possível alterar o período.")})}
});
app.post(publicErrorMessage(e,"/api/admin/recurring-periods"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 try{
  const d=z.object({doctorId:z.string().uuid(),healthUnitId:z.string().uuid(),validFrom:z.string().regex(/^publicErrorMessage(e,)d{4}-publicErrorMessage(e,)d{2}-publicErrorMessage(e,)d{2}$/),validUntil:z.string().regex(/^publicErrorMessage(e,)d{4}-publicErrorMessage(e,)d{2}-publicErrorMessage(e,)d{2}$/).optional().nullable(),weekdays:z.array(z.number().int().min(0).max(6)).min(1).max(7),period:periodSchema,startsAtTime:z.string().regex(/^([01]publicErrorMessage(e,)d|2[0-3]):[0-5]publicErrorMessage(e,)d$/),endsAtTime:z.string().regex(/^([01]publicErrorMessage(e,)d|2[0-3]):[0-5]publicErrorMessage(e,)d$/),specialty:z.string().trim().min(2).max(80),capacity:z.number().int().min(1).max(200)}).parse(req.body);
  const from=new Date(d.validFrom+publicErrorMessage(e,"T00:00:00.000Z")),to=d.validUntil?new Date(d.validUntil+publicErrorMessage(e,"T00:00:00.000Z")):null;
  if(to&&to<from)return res.status(400).json({error:publicErrorMessage(e,"A data final deve ser igual ou posterior à data inicial.")});
  if(!isWithinPeriodTimes(d.period,d.startsAtTime,d.endsAtTime))return res.status(400).json({error:publicErrorMessage(e,"Manhã: entre 06h e 12h. Tarde: entre 12h e 18h. Atendimento noturno não é permitido.")});
  if(from<new Date(new Date().toISOString().slice(0,10)+publicErrorMessage(e,"T00:00:00.000Z")))return res.status(400).json({error:publicErrorMessage(e,"A repetição deve começar hoje ou em uma data futura.")});
  const rule=await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT publicErrorMessage(e,"id") FROM publicErrorMessage(e,"HealthUnit") WHERE publicErrorMessage(e,"id")=${d.healthUnitId} FOR UPDATE`;
   const [doctor,unit,assignment,specialtyAssignment]=await Promise.all([
    tx.user.findFirst({where:{id:d.doctorId,role:publicErrorMessage(e,"DOCTOR"),active:true,twoFactorOn:true,twoFactorSecret:{not:null}}}),
    tx.healthUnit.findFirst({where:{id:d.healthUnitId,active:true}}),
    tx.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:d.healthUnitId,doctorId:d.doctorId}}}),
    tx.doctorSpecialty.findFirst({where:{doctorId:d.doctorId,name:d.specialty}})
   ]);
   if(!doctor||!unit||!assignment)throw Object.assign(new Error(publicErrorMessage(e,"Confira se o médico está ativo, com 2FA e vinculado à unidade ativa.")),{status:409});
   if(!specialtyAssignment)throw Object.assign(new Error(publicErrorMessage(e,"Esta especialidade não está cadastrada no perfil do médico.")),{status:409});
   const configuredDays=await tx.healthUnitOperatingHour.findMany({where:{healthUnitId:unit.id,weekday:{in:d.weekdays},period:d.period,active:true},select:{weekday:true}});
   if(new Set(configuredDays.map(x=>x.weekday)).size!==new Set(d.weekdays).size)throw Object.assign(new Error(publicErrorMessage(e,"A unidade precisa ter expediente ativo em todos os dias selecionados para esta repetição.")),{status:409});
   return tx.doctorRecurringPeriod.create({data:{...d,weekdays:[...new Set(d.weekdays)],validFrom:from,validUntil:to}});
  });
  await materializeRecurringPeriods(d.healthUnitId);
  await log(req.user.id,publicErrorMessage(e,"DOCTOR_RECURRING_PERIOD_CREATED"),publicErrorMessage(e,"DoctorRecurringPeriod"),rule.id);
  res.status(201).json({schedule:rule,message:publicErrorMessage(e,"Repetição semanal cadastrada. Os períodos dos próximos 14 dias serão preparados automaticamente conforme os dias selecionados.")});
 }catch(e){res.status(e.status||400).json({error:validationMessage(e)||e.message||publicErrorMessage(e,"Não foi possível cadastrar a repetição semanal.")})}
});
app.post(publicErrorMessage(e,"/api/admin/period-schedules"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 try{
  const d=z.object({doctorId:z.string().uuid(),healthUnitId:z.string().uuid(),date:z.string().regex(/^publicErrorMessage(e,)d{4}-publicErrorMessage(e,)d{2}-publicErrorMessage(e,)d{2}$/),period:periodSchema,startsAt:z.string().datetime(),endsAt:z.string().datetime(),specialty:z.string().trim().min(2).max(80),capacity:z.number().int().min(1).max(200)}).parse(req.body);
  const start=new Date(d.startsAt),end=new Date(d.endsAt),day=new Date(d.date+publicErrorMessage(e,"T00:00:00.000Z"));
  if(!isAllowedOperatingSchedule(d.date,d.period)||saoPauloDate(start)!==d.date||saoPauloDate(end)!==d.date||!isWithinPeriodTimes(d.period,new Intl.DateTimeFormat(publicErrorMessage(e,"en-GB"),{timeZone:publicErrorMessage(e,"America/Sao_Paulo"),hour:publicErrorMessage(e,"2-digit"),minute:publicErrorMessage(e,"2-digit"),hourCycle:publicErrorMessage(e,"h23")}).format(start),new Intl.DateTimeFormat(publicErrorMessage(e,"en-GB"),{timeZone:publicErrorMessage(e,"America/Sao_Paulo"),hour:publicErrorMessage(e,"2-digit"),minute:publicErrorMessage(e,"2-digit"),hourCycle:publicErrorMessage(e,"h23")}).format(end)))return res.status(400).json({error:publicErrorMessage(e,"Manhã: entre 06h e 12h. Tarde: entre 12h e 18h. Escolha um dia e horário dentro do expediente da unidade.")});
  if(start<=new Date()||end<=start)return res.status(400).json({error:publicErrorMessage(e,"Confira a data e o intervalo do período.")});
  const schedule=await prisma.$transaction(async tx=>{
   // Lock the unit first so schedule creation cannot race with closures or hours changes.
   await tx.$queryRaw`SELECT publicErrorMessage(e,"id") FROM publicErrorMessage(e,"HealthUnit") WHERE publicErrorMessage(e,"id")=${d.healthUnitId} FOR UPDATE`;
   const [doctor,unit,assignment,specialtyAssignment]=await Promise.all([
    tx.user.findFirst({where:{id:d.doctorId,role:publicErrorMessage(e,"DOCTOR"),active:true,twoFactorOn:true,twoFactorSecret:{not:null}}}),
    tx.healthUnit.findFirst({where:{id:d.healthUnitId,active:true}}),
    tx.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:d.healthUnitId,doctorId:d.doctorId}}}),
    tx.doctorSpecialty.findFirst({where:{doctorId:d.doctorId,name:d.specialty}})
   ]);
   if(!doctor||!unit||!assignment)throw Object.assign(new Error(publicErrorMessage(e,"Confira se o médico está ativo, com 2FA e vinculado à unidade ativa.")),{status:409});
   if(!specialtyAssignment)throw Object.assign(new Error(publicErrorMessage(e,"Esta especialidade não está cadastrada no perfil do médico. Atualize as especialidades antes de publicar o período.")),{status:409});
   if(!await isUnitOpenForSchedule(tx,d.healthUnitId,d.date,d.period,start,end))throw Object.assign(new Error(publicErrorMessage(e,"O horário informado não está dentro do funcionamento configurado para esta unidade ou existe um fechamento.")),{status:409});
   const unique={doctorId_healthUnitId_date_period:{doctorId:d.doctorId,healthUnitId:d.healthUnitId,date:day,period:d.period}};
   const existing=await tx.doctorPeriodSchedule.findUnique({where:unique,include:{appointments:{where:{status:publicErrorMessage(e,"SCHEDULED")},select:{id:true}}}});
   if(existing&&existing.appointments.length){
    if(!existing.active)throw Object.assign(new Error(publicErrorMessage(e,"Este período está desativado e possui pacientes agendados. Não o reative por uma nova publicação; regularize os atendimentos primeiro.")),{status:409});
    if(existing.startsAt.getTime()!==start.getTime()||existing.endsAt.getTime()!==end.getTime()||existing.specialty!==d.specialty)throw Object.assign(new Error(publicErrorMessage(e,"Este período já possui pacientes. Para preservar os comprovantes e horários, não altere início, fim ou especialidade; publique outro período ou ajuste apenas a capacidade.")),{status:409});
    if(existing.appointments.length>d.capacity)throw Object.assign(new Error(publicErrorMessage(e,"A capacidade não pode ficar abaixo dos pacientes já agendados (")+existing.appointments.length+publicErrorMessage(e,").")),{status:409});
   }
   return tx.doctorPeriodSchedule.upsert({where:unique,create:{...d,date:day,startsAt:start,endsAt:end},update:{startsAt:start,endsAt:end,specialty:d.specialty,capacity:d.capacity,active:true}});
  });
  await log(req.user.id,publicErrorMessage(e,"DOCTOR_PERIOD_SCHEDULE_SAVED"),publicErrorMessage(e,"DoctorPeriodSchedule"),schedule.id);
  res.status(201).json({schedule,message:publicErrorMessage(e,"Período de atendimento publicado.")});
 }catch(e){res.status(e.status||(e.code===publicErrorMessage(e,"P2002")?409:400)).json({error:e.code===publicErrorMessage(e,"P2002")?publicErrorMessage(e,"Já existe um período para este médico, unidade e dia."):validationMessage(e)||e.message||publicErrorMessage(e,"Não foi possível publicar o período.")})}
});
app.patch(publicErrorMessage(e,"/api/appointments/:id/period"),auth(),roles(publicErrorMessage(e,"PATIENT")),async(req,res)=>{
 try{
  const {periodScheduleId}=z.object({periodScheduleId:z.string().uuid()}).parse(req.body);
  const updated=await prisma.$transaction(async tx=>{
   const appointment=await tx.appointment.findUnique({where:{id:req.params.id}});
   if(!appointment||appointment.patientId!==req.user.id)throw Object.assign(new Error(publicErrorMessage(e,"Agendamento não encontrado.")),{status:404});
   if(appointment.status!==publicErrorMessage(e,"SCHEDULED"))throw Object.assign(new Error(publicErrorMessage(e,"Este agendamento não está ativo.")),{status:409});
   if(!appointment.periodScheduleId)throw Object.assign(new Error(publicErrorMessage(e,"Este agendamento antigo não utiliza períodos flexíveis e não pode ser alterado por esta opção.")),{status:409});
   const source=await tx.doctorPeriodSchedule.findUnique({where:{id:appointment.periodScheduleId}});
   if(!source)throw Object.assign(new Error(publicErrorMessage(e,"O período original não foi encontrado. Procure a unidade para regularizar o atendimento.")),{status:409});
   if(source.id===periodScheduleId)throw Object.assign(new Error(publicErrorMessage(e,"Selecione um período diferente do atual.")),{status:400});
   await tx.$queryRaw`SELECT publicErrorMessage(e,"id") FROM publicErrorMessage(e,"DoctorPeriodSchedule") WHERE publicErrorMessage(e,"id") = ${periodScheduleId} FOR UPDATE`;
   const target=await tx.doctorPeriodSchedule.findUnique({where:{id:periodScheduleId},include:{appointments:{where:{status:publicErrorMessage(e,"SCHEDULED")},select:{id:true}}}});
   if(!target||!target.active||target.startsAt<=new Date()||!isAllowedOperatingSchedule(target.date.toISOString().slice(0,10),target.period)||saoPauloDate(target.startsAt)!==target.date.toISOString().slice(0,10)||!isWithinPeriodTimes(target.period,localTime(target.startsAt),localTime(target.endsAt))||target.appointments.length>=target.capacity||target.date<new Date(saoPauloDate()+publicErrorMessage(e,"T00:00:00.000Z")))throw Object.assign(new Error(publicErrorMessage(e,"Este período não possui mais disponibilidade.")),{status:409});
   if(target.doctorId!==appointment.doctorId||target.healthUnitId!==source.healthUnitId)throw Object.assign(new Error(publicErrorMessage(e,"A troca deve ser para outro período do mesmo médico e unidade.")),{status:400});
   const [unit,doctor,assignment,specialty]=await Promise.all([
    tx.healthUnit.findFirst({where:{id:target.healthUnitId,active:true}}),
    tx.user.findFirst({where:{id:target.doctorId,role:publicErrorMessage(e,"DOCTOR"),active:true,twoFactorOn:true,twoFactorSecret:{not:null}}}),
    tx.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:target.healthUnitId,doctorId:target.doctorId}}}),
    tx.doctorSpecialty.findFirst({where:{doctorId:target.doctorId,name:target.specialty}})
   ]);
   if(!unit||!doctor||!assignment||!specialty)throw Object.assign(new Error(publicErrorMessage(e,"A unidade ou o profissional não está mais habilitado para este atendimento.")),{status:409});
   if(!await isUnitOpenForSchedule(tx,target.healthUnitId,target.date.toISOString().slice(0,10),target.period,target.startsAt,target.endsAt))throw Object.assign(new Error(publicErrorMessage(e,"A unidade está fechada nesta data ou o período está fora do horário de funcionamento.")),{status:409});
   return tx.appointment.update({where:{id:appointment.id},data:{periodScheduleId:target.id,startsAt:target.startsAt,specialty:target.specialty,unit:unit.name}});
  });
  await log(req.user.id,publicErrorMessage(e,"APPOINTMENT_PERIOD_CHANGED"),publicErrorMessage(e,"Appointment"),updated.id);
  res.json({appointment:updated,message:publicErrorMessage(e,"Período alterado com sucesso.")});
 }catch(e){res.status(e.status||400).json({error:e.message||publicErrorMessage(e,"Não foi possível alterar o período.")})}
});
app.post(publicErrorMessage(e,"/api/admin/slots"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 try{
  const d=z.object({doctorId:z.string().uuid(),healthUnitId:z.string().uuid(),startsAt:z.string().datetime(),specialty:z.string().trim().min(2).max(80)}).parse(req.body);
  const slotStart=new Date(d.startsAt);
  if(!isOperatingDate(saoPauloDate(slotStart))||!isWithinAllowedHours(slotStart))return res.status(400).json({error:publicErrorMessage(e,"Horários avulsos devem respeitar o expediente da unidade, entre 06h e 18h.")});
  if(slotStart<=new Date())return res.status(400).json({error:publicErrorMessage(e,"O horário precisa ser futuro.")});
  const slot=await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT publicErrorMessage(e,"id") FROM publicErrorMessage(e,"HealthUnit") WHERE publicErrorMessage(e,"id")=${d.healthUnitId} FOR UPDATE`;
   const [doctor,unit,assignment]=await Promise.all([
    tx.user.findFirst({where:{id:d.doctorId,role:publicErrorMessage(e,"DOCTOR"),active:true,twoFactorOn:true,twoFactorSecret:{not:null}}}),
    tx.healthUnit.findFirst({where:{id:d.healthUnitId,active:true}}),
    tx.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:d.healthUnitId,doctorId:d.doctorId}}})
   ]);
   if(!doctor)throw Object.assign(new Error(publicErrorMessage(e,"Médico não encontrado ou inativo.")),{status:404});
   if(!unit)throw Object.assign(new Error(publicErrorMessage(e,"Unidade não encontrada ou ainda não está ativa.")),{status:404});
   if(!assignment)throw Object.assign(new Error(publicErrorMessage(e,"Vincule este médico à unidade antes de publicar horários.")),{status:409});
   const legacyPeriod=localTime(slotStart)<publicErrorMessage(e,"12:00")?publicErrorMessage(e,"MORNING"):publicErrorMessage(e,"AFTERNOON");
   if(!await isUnitOpenForSchedule(tx,unit.id,saoPauloDate(slotStart),legacyPeriod,slotStart,new Date(slotStart.getTime()+30*60000)))throw Object.assign(new Error(publicErrorMessage(e,"Este horário está fora do funcionamento cadastrado para a unidade ou há um fechamento.")),{status:409});
   return tx.scheduleSlot.create({data:{doctorId:d.doctorId,healthUnitId:unit.id,startsAt:slotStart,specialty:d.specialty,unit:unit.name}});
  });
  await log(req.user.id,publicErrorMessage(e,"SCHEDULE_SLOT_CREATED"),publicErrorMessage(e,"ScheduleSlot"),slot.id);
  res.status(201).json({slot});
 }catch(e){res.status(e.status||(e.code===publicErrorMessage(e,"P2002")?409:400)).json({error:validationMessage(e)||e.message||publicErrorMessage(e,"Não foi possível cadastrar horário.")})}
});
app.get(publicErrorMessage(e,"/api/admin/closures"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 const closures=await prisma.healthUnitClosure.findMany({where:{date:{gte:new Date(saoPauloDate()+publicErrorMessage(e,"T00:00:00.000Z"))}},include:{healthUnit:{select:{id:true,name:true,municipality:true}}},orderBy:{date:publicErrorMessage(e,"asc")},take:200});
 res.json({closures});
});
app.post(publicErrorMessage(e,"/api/admin/closures"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 try{
  const d=z.object({date:z.string().regex(/^publicErrorMessage(e,)d{4}-publicErrorMessage(e,)d{2}-publicErrorMessage(e,)d{2}$/),healthUnitId:z.string().uuid().nullable().optional(),municipality:z.string().trim().min(2).max(120).nullable().optional(),reason:z.string().trim().min(3).max(240)}).parse(req.body);
  const parsed=new Date(d.date+publicErrorMessage(e,"T00:00:00.000Z"));
  if(Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==d.date||d.date<saoPauloDate())return res.status(400).json({error:publicErrorMessage(e,"Informe uma data válida, de hoje em diante.")});
  if(d.healthUnitId&&d.municipality)return res.status(400).json({error:publicErrorMessage(e,"Escolha uma unidade específica, um município ou todas as unidades.")});
  if(d.healthUnitId&&!await prisma.healthUnit.findUnique({where:{id:d.healthUnitId}}))return res.status(404).json({error:publicErrorMessage(e,"Unidade não encontrada.")});
  if(d.municipality&&!await prisma.healthUnit.findFirst({where:{municipality:d.municipality}}))return res.status(404).json({error:publicErrorMessage(e,"Não há unidades cadastradas neste município.")});
  const scheduleWhere={date:parsed,...(d.healthUnitId?{healthUnitId:d.healthUnitId}:d.municipality?{healthUnit:{is:{municipality:d.municipality}}}:{})};
  const slotWhere={isOpen:true,startsAt:{gte:new Date(d.date+publicErrorMessage(e,"T00:00:00-03:00")),lt:new Date(new Date(d.date+publicErrorMessage(e,"T00:00:00-03:00")).getTime()+86400000)},...(d.healthUnitId?{healthUnitId:d.healthUnitId}:d.municipality?{healthUnit:{is:{municipality:d.municipality}}}:{})};
  const closure=await prisma.$transaction(async tx=>{
   // Lock affected units first; schedule creation and operating-hours changes use the same lock.
   if(d.healthUnitId)await tx.$queryRaw`SELECT publicErrorMessage(e,"id") FROM publicErrorMessage(e,"HealthUnit") WHERE publicErrorMessage(e,"id")=${d.healthUnitId} FOR UPDATE`;
   else if(d.municipality)await tx.$queryRaw`SELECT publicErrorMessage(e,"id") FROM publicErrorMessage(e,"HealthUnit") WHERE publicErrorMessage(e,"municipality")=${d.municipality} ORDER BY publicErrorMessage(e,"id") FOR UPDATE`;
   else await tx.$queryRaw`SELECT publicErrorMessage(e,"id") FROM publicErrorMessage(e,"HealthUnit") ORDER BY publicErrorMessage(e,"id") FOR UPDATE`;
   // Lock the same schedule/slot rows used by booking before checking appointments.
   const lockedSchedules=d.healthUnitId
    ?await tx.$queryRaw`SELECT publicErrorMessage(e,"id") FROM publicErrorMessage(e,"DoctorPeriodSchedule") WHERE publicErrorMessage(e,"date")=${parsed} AND publicErrorMessage(e,"healthUnitId")=${d.healthUnitId} FOR UPDATE`
    :d.municipality
     ?await tx.$queryRaw`SELECT p.publicErrorMessage(e,"id") FROM publicErrorMessage(e,"DoctorPeriodSchedule") p JOIN publicErrorMessage(e,"HealthUnit") u ON u.publicErrorMessage(e,"id")=p.publicErrorMessage(e,"healthUnitId") WHERE p.publicErrorMessage(e,"date")=${parsed} AND u.publicErrorMessage(e,"municipality")=${d.municipality} FOR UPDATE OF p`
     :await tx.$queryRaw`SELECT publicErrorMessage(e,"id") FROM publicErrorMessage(e,"DoctorPeriodSchedule") WHERE publicErrorMessage(e,"date")=${parsed} FOR UPDATE`;
   const lockedSlots=d.healthUnitId
    ?await tx.$queryRaw`SELECT publicErrorMessage(e,"id") FROM publicErrorMessage(e,"ScheduleSlot") WHERE publicErrorMessage(e,"startsAt")>=${new Date(d.date+publicErrorMessage(e,"T00:00:00-03:00"))} AND publicErrorMessage(e,"startsAt")<${new Date(new Date(d.date+publicErrorMessage(e,"T00:00:00-03:00")).getTime()+86400000)} AND publicErrorMessage(e,"healthUnitId")=${d.healthUnitId} FOR UPDATE`
    :d.municipality
     ?await tx.$queryRaw`SELECT s.publicErrorMessage(e,"id") FROM publicErrorMessage(e,"ScheduleSlot") s JOIN publicErrorMessage(e,"HealthUnit") u ON u.publicErrorMessage(e,"id")=s.publicErrorMessage(e,"healthUnitId") WHERE s.publicErrorMessage(e,"startsAt")>=${new Date(d.date+publicErrorMessage(e,"T00:00:00-03:00"))} AND s.publicErrorMessage(e,"startsAt")<${new Date(new Date(d.date+publicErrorMessage(e,"T00:00:00-03:00")).getTime()+86400000)} AND u.publicErrorMessage(e,"municipality")=${d.municipality} FOR UPDATE OF s`
     :await tx.$queryRaw`SELECT publicErrorMessage(e,"id") FROM publicErrorMessage(e,"ScheduleSlot") WHERE publicErrorMessage(e,"startsAt")>=${new Date(d.date+publicErrorMessage(e,"T00:00:00-03:00"))} AND publicErrorMessage(e,"startsAt")<${new Date(new Date(d.date+publicErrorMessage(e,"T00:00:00-03:00")).getTime()+86400000)} FOR UPDATE`;
   const ids=lockedSchedules.map(x=>x.id);
   const periodAppointments=ids.length?await tx.appointment.count({where:{status:publicErrorMessage(e,"SCHEDULED"),periodScheduleId:{in:ids}}}):0;
   const legacyAppointments=await tx.appointment.count({where:{status:publicErrorMessage(e,"SCHEDULED"),slotId:{not:null},startsAt:slotWhere.startsAt,...(d.healthUnitId?{slot:{is:{healthUnitId:d.healthUnitId}}}:d.municipality?{slot:{is:{healthUnit:{is:{municipality:d.municipality}}}}}:{})}});
   if(periodAppointments+legacyAppointments>0)throw Object.assign(new Error(publicErrorMessage(e,"Existem ")+(periodAppointments+legacyAppointments)+publicErrorMessage(e," agendamento(s) nesta data. Reagende ou cancele esses atendimentos antes de registrar o fechamento; nenhum histórico será apagado.")),{status:409});
   const item=await tx.healthUnitClosure.create({data:{date:parsed,healthUnitId:d.healthUnitId||null,municipality:d.municipality||null,reason:d.reason}});
   await tx.doctorPeriodSchedule.updateMany({where:scheduleWhere,data:{active:false}});
   await tx.scheduleSlot.updateMany({where:slotWhere,data:{isOpen:false}});
   return item;
  });
  await log(req.user.id,publicErrorMessage(e,"UNIT_CLOSURE_CREATED"),publicErrorMessage(e,"HealthUnitClosure"),closure.id);
  res.status(201).json({closure,message:publicErrorMessage(e,"Fechamento registrado. Novos agendamentos foram bloqueados nessa data.")});
 }catch(e){res.status(e.code===publicErrorMessage(e,"P2002")?409:400).json({error:e.code===publicErrorMessage(e,"P2002")?publicErrorMessage(e,"Já existe um fechamento com este escopo nesta data."):validationMessage(e)||publicErrorMessage(e,"Não foi possível registrar o fechamento.")})}
});
app.delete(publicErrorMessage(e,"/api/admin/closures/:id"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 const closure=await prisma.healthUnitClosure.findUnique({where:{id:req.params.id}});
 if(!closure)return res.status(404).json({error:publicErrorMessage(e,"Fechamento não encontrado.")});
 await prisma.healthUnitClosure.delete({where:{id:closure.id}});
 await log(req.user.id,publicErrorMessage(e,"UNIT_CLOSURE_REMOVED"),publicErrorMessage(e,"HealthUnitClosure"),closure.id);
 res.json({message:publicErrorMessage(e,"Fechamento removido. Os períodos desativados não serão reativados automaticamente; revise e publique novamente se a unidade voltar a funcionar.")});
});
app.get(publicErrorMessage(e,"/api/admin/units/:id/operating-hours"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 const unit=await prisma.healthUnit.findUnique({where:{id:req.params.id},select:{id:true,name:true,municipality:true,active:true}});
 if(!unit)return res.status(404).json({error:publicErrorMessage(e,"Unidade não encontrada.")});
 const hours=await prisma.healthUnitOperatingHour.findMany({where:{healthUnitId:unit.id},orderBy:[{weekday:publicErrorMessage(e,"asc")},{period:publicErrorMessage(e,"asc")}]});
 res.json({unit,hours});
});
app.put(publicErrorMessage(e,"/api/admin/units/:id/operating-hours"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 try{
  const d=z.object({hours:z.array(z.object({weekday:z.number().int().min(0).max(6),period:periodSchema,startsAtTime:z.string().regex(/^([01]publicErrorMessage(e,)d|2[0-3]):[0-5]publicErrorMessage(e,)d$/),endsAtTime:z.string().regex(/^([01]publicErrorMessage(e,)d|2[0-3]):[0-5]publicErrorMessage(e,)d$/),active:z.boolean()})).max(14)}).parse(req.body);
  const unit=await prisma.healthUnit.findUnique({where:{id:req.params.id}});
  if(!unit)return res.status(404).json({error:publicErrorMessage(e,"Unidade não encontrada.")});
  const keys=d.hours.map(x=>x.weekday+publicErrorMessage(e,"-")+x.period);
  if(new Set(keys).size!==keys.length)return res.status(400).json({error:publicErrorMessage(e,"Há períodos duplicados no mesmo dia.")});
  for(const h of d.hours)if(!isWithinPeriodTimes(h.period,h.startsAtTime,h.endsAtTime))return res.status(400).json({error:publicErrorMessage(e,"Manhã deve ficar entre 06h e 12h; tarde, entre 12h e 18h.")});
  if(unit.active&&!d.hours.some(x=>x.active))return res.status(400).json({error:publicErrorMessage(e,"Uma unidade ativa precisa ter pelo menos um período de funcionamento.")});
  const today=new Date(saoPauloDate()+publicErrorMessage(e,"T00:00:00.000Z"));
  const now=new Date();
  await prisma.$transaction(async tx=>{
   // Serialize expediente changes with schedule creation, closure registration and bookings.
   await tx.$queryRaw`SELECT publicErrorMessage(e,"id") FROM publicErrorMessage(e,"HealthUnit") WHERE publicErrorMessage(e,"id")=${unit.id} FOR UPDATE`;
   await tx.$queryRaw`SELECT publicErrorMessage(e,"id") FROM publicErrorMessage(e,"DoctorPeriodSchedule") WHERE publicErrorMessage(e,"healthUnitId")=${unit.id} AND publicErrorMessage(e,"active")=true AND publicErrorMessage(e,"date")>=${today} FOR UPDATE`;
   await tx.$queryRaw`SELECT publicErrorMessage(e,"id") FROM publicErrorMessage(e,"ScheduleSlot") WHERE publicErrorMessage(e,"healthUnitId")=${unit.id} AND publicErrorMessage(e,"isOpen")=true AND publicErrorMessage(e,"startsAt")>${now} FOR UPDATE`;
   const [futureSchedules,futureSlots]=await Promise.all([
    tx.doctorPeriodSchedule.findMany({where:{healthUnitId:unit.id,active:true,date:{gte:today}},include:{appointments:{where:{status:publicErrorMessage(e,"SCHEDULED")},select:{id:true}}}}),
    tx.scheduleSlot.findMany({where:{healthUnitId:unit.id,isOpen:true,startsAt:{gt:now}},include:{appointment:{select:{id:true,status:true}}}})
   ]);
   const hoursByKey=new Map(d.hours.filter(x=>x.active).map(x=>[x.weekday+publicErrorMessage(e,"-")+x.period,x]));
   const invalid=[];
   for(const schedule of futureSchedules){
    const weekday=schedule.date.getUTCDay(),h=hoursByKey.get(weekday+publicErrorMessage(e,"-")+schedule.period);
    const start=localTime(schedule.startsAt),end=localTime(schedule.endsAt);
    if(!h||start<h.startsAtTime||end>h.endsAtTime)invalid.push(schedule);
   }
   const invalidSlots=[];
   for(const slot of futureSlots){
    const date=saoPauloDate(slot.startsAt),weekday=new Date(date+publicErrorMessage(e,"T00:00:00.000Z")).getUTCDay();
    const period=localTime(slot.startsAt)<publicErrorMessage(e,"12:00")?publicErrorMessage(e,"MORNING"):publicErrorMessage(e,"AFTERNOON"),h=hoursByKey.get(weekday+publicErrorMessage(e,"-")+period);
    const slotEnd=new Date(slot.startsAt.getTime()+30*60000);
    if(!h||localTime(slot.startsAt)<h.startsAtTime||localTime(slotEnd)>h.endsAtTime)invalidSlots.push(slot);
   }
   if(invalid.some(x=>x.appointments.length)||invalidSlots.some(x=>x.appointment?.status===publicErrorMessage(e,"SCHEDULED")))throw Object.assign(new Error(publicErrorMessage(e,"Há atendimentos agendados fora do novo expediente. Reagende esses pacientes antes de alterar o funcionamento.")),{status:409});
   await tx.healthUnitOperatingHour.deleteMany({where:{healthUnitId:unit.id}});
   if(d.hours.length)await tx.healthUnitOperatingHour.createMany({data:d.hours.map(x=>({...x,healthUnitId:unit.id}))});
   if(invalid.length)await tx.doctorPeriodSchedule.updateMany({where:{id:{in:invalid.map(x=>x.id)}},data:{active:false}});
   if(invalidSlots.length)await tx.scheduleSlot.updateMany({where:{id:{in:invalidSlots.map(x=>x.id)},isOpen:true},data:{isOpen:false}});
  });
  await log(req.user.id,publicErrorMessage(e,"UNIT_OPERATING_HOURS_UPDATED"),publicErrorMessage(e,"HealthUnit"),unit.id);
  res.json({message:publicErrorMessage(e,"Funcionamento da unidade atualizado. Períodos futuros incompatíveis e sem pacientes foram desativados."),hours:d.hours});
 }catch(e){res.status(e.status||400).json({error:validationMessage(e)||e.message||publicErrorMessage(e,"Não foi possível atualizar o funcionamento da unidade.")})}
});
app.get(publicErrorMessage(e,"/api/admin/units"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(q,s)=>{
 const today=new Date(saoPauloDate()+publicErrorMessage(e,"T00:00:00.000Z"));
 const [units,closures]=await Promise.all([
  prisma.healthUnit.findMany({include:{doctors:{include:{doctor:{select:{id:true,name:true,active:true}}}},operatingHours:{where:{active:true},select:{weekday:true,period:true,startsAtTime:true,endsAtTime:true},orderBy:[{weekday:publicErrorMessage(e,"asc")},{period:publicErrorMessage(e,"asc")}]}},orderBy:[{municipality:publicErrorMessage(e,"asc")},{name:publicErrorMessage(e,"asc")}]}),
  prisma.healthUnitClosure.findMany({where:{date:{gte:today}},select:{id:true,healthUnitId:true,municipality:true,date:true,reason:true},orderBy:{date:publicErrorMessage(e,"asc")},take:500})
 ]);
 s.json({units:units.map(unit=>({...unit,doctors:unit.doctors.map(item=>item.doctor),closures:closures.filter(x=>x.healthUnitId===unit.id||x.municipality===unit.municipality||(!x.healthUnitId&&!x.municipality))}))});
});
app.post(publicErrorMessage(e,"/api/admin/units"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 try{
  const d=z.object({name:z.string().trim().min(3).max(120),address:z.string().trim().min(5).max(240),phone:z.string().trim().max(30).optional().default(publicErrorMessage(e,"")),municipality:z.string().trim().min(2).max(120),coverageArea:z.string().trim().max(240).optional().default(publicErrorMessage(e,"")),latitude:z.number().min(-90).max(90).nullable().optional(),longitude:z.number().min(-180).max(180).nullable().optional()}).parse(req.body);
  const unit=await prisma.healthUnit.create({data:{...d,active:false}});
  await log(req.user.id,publicErrorMessage(e,"HEALTH_UNIT_CREATED"),publicErrorMessage(e,"HealthUnit"),unit.id);
  res.status(201).json({unit,message:publicErrorMessage(e,"Unidade cadastrada como Em preparação. Ative-a somente após revisar os dados.")});
 }catch(e){res.status(e.code===publicErrorMessage(e,"P2002")?409:400).json({error:e.code===publicErrorMessage(e,"P2002")?publicErrorMessage(e,"Já existe uma unidade com esse nome."):validationMessage(e)||publicErrorMessage(e,"Não foi possível cadastrar a unidade.")})}
});
app.patch(publicErrorMessage(e,"/api/admin/units/:id"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 try{
  const d=z.object({name:z.string().trim().min(3).max(120).optional(),address:z.string().trim().min(5).max(240).optional(),phone:z.string().trim().max(30).optional(),municipality:z.string().trim().min(2).max(120).optional(),coverageArea:z.string().trim().max(240).optional(),latitude:z.number().min(-90).max(90).nullable().optional(),longitude:z.number().min(-180).max(180).nullable().optional(),active:z.boolean().optional()}).refine(v=>Object.keys(v).length>0).parse(req.body);
  if(d.active===true){const configured=await prisma.healthUnitOperatingHour.count({where:{healthUnitId:req.params.id,active:true}});if(!configured)return res.status(409).json({error:publicErrorMessage(e,"Configure pelo menos um dia e período de funcionamento antes de ativar esta unidade.")});}
  const unit=await prisma.$transaction(async tx=>{
   const updated=await tx.healthUnit.update({where:{id:req.params.id},data:d});
   if(d.active===false)await tx.scheduleSlot.updateMany({where:{healthUnitId:updated.id,isOpen:true,startsAt:{gt:new Date()}},data:{isOpen:false}});
   return updated;
  });
  await log(req.user.id,d.active===undefined?publicErrorMessage(e,"HEALTH_UNIT_UPDATED"):d.active?publicErrorMessage(e,"HEALTH_UNIT_ACTIVATED"):publicErrorMessage(e,"HEALTH_UNIT_DEACTIVATED"),publicErrorMessage(e,"HealthUnit"),unit.id);
  res.json({unit});
 }catch(e){res.status(e.code===publicErrorMessage(e,"P2025")?404:e.code===publicErrorMessage(e,"P2002")?409:400).json({error:e.code===publicErrorMessage(e,"P2025")?publicErrorMessage(e,"Unidade não encontrada."):e.code===publicErrorMessage(e,"P2002")?publicErrorMessage(e,"Já existe uma unidade com esse nome."):validationMessage(e)||publicErrorMessage(e,"Não foi possível atualizar a unidade.")})}
});
app.post(publicErrorMessage(e,"/api/admin/units/:id/doctors"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 try{
  const {doctorId}=z.object({doctorId:z.string().uuid()}).parse(req.body);
  const [unit,doctor]=await Promise.all([
   prisma.healthUnit.findUnique({where:{id:req.params.id}}),
   prisma.user.findFirst({where:{id:doctorId,role:publicErrorMessage(e,"DOCTOR"),active:true}})
  ]);
  if(!unit)return res.status(404).json({error:publicErrorMessage(e,"Unidade não encontrada.")});
  if(!doctor)return res.status(404).json({error:publicErrorMessage(e,"Médico não encontrado ou inativo.")});
  const assignment=await prisma.healthUnitDoctor.upsert({where:{healthUnitId_doctorId:{healthUnitId:unit.id,doctorId:doctor.id}},create:{healthUnitId:unit.id,doctorId:doctor.id},update:{}});
  await log(req.user.id,publicErrorMessage(e,"HEALTH_UNIT_DOCTOR_ASSIGNED"),publicErrorMessage(e,"HealthUnitDoctor"),assignment.id);
  res.status(201).json({assignment,message:publicErrorMessage(e,"Profissional vinculado à unidade.")});
 }catch(e){res.status(400).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível vincular o profissional.")})}
});
app.delete(publicErrorMessage(e,"/api/admin/units/:id/doctors/:doctorId"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 const result=await prisma.$transaction(async tx=>{const removed=await tx.healthUnitDoctor.deleteMany({where:{healthUnitId:req.params.id,doctorId:req.params.doctorId}});if(removed.count)await tx.scheduleSlot.updateMany({where:{healthUnitId:req.params.id,doctorId:req.params.doctorId,isOpen:true},data:{isOpen:false}});return removed;});
 if(!result.count)return res.status(404).json({error:publicErrorMessage(e,"Vínculo não encontrado.")});
 await log(req.user.id,publicErrorMessage(e,"HEALTH_UNIT_DOCTOR_UNASSIGNED"),publicErrorMessage(e,"HealthUnitDoctor"),req.params.id+publicErrorMessage(e,":")+req.params.doctorId);
 res.json({message:publicErrorMessage(e,"Vínculo removido.")});
});
app.get(publicErrorMessage(e,"/api/admin/staff"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(q,s)=>{
 const staff=await prisma.user.findMany({where:{role:{in:[publicErrorMessage(e,"DOCTOR"),publicErrorMessage(e,"NURSE"),publicErrorMessage(e,"ADMIN")]}},select:{id:true,name:true,email:true,role:true,active:true,twoFactorOn:true,doctorSpecialties:{select:{name:true,isPrimary:true},orderBy:{isPrimary:publicErrorMessage(e,"desc")}}},orderBy:{name:publicErrorMessage(e,"asc")}});
 s.json({staff});
});
app.patch(publicErrorMessage(e,"/api/admin/staff/:id/specialties"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 try{
  const d=z.object({specialties:z.array(z.string().trim().min(2).max(80)).max(12)}).parse(req.body);
  const names=[...new Set(d.specialties.map(x=>x.trim()).filter(Boolean))];
  if(!names.length)return res.status(400).json({error:publicErrorMessage(e,"Informe ao menos uma especialidade para o médico.")});
  const doctor=await prisma.user.findFirst({where:{id:req.params.id,role:publicErrorMessage(e,"DOCTOR")}});
  if(!doctor)return res.status(404).json({error:publicErrorMessage(e,"Médico não encontrado.")});
  await prisma.$transaction(async tx=>{
   await tx.doctorSpecialty.deleteMany({where:{doctorId:doctor.id}});
   await tx.doctorSpecialty.createMany({data:names.map((name,index)=>({doctorId:doctor.id,name,isPrimary:index===0}))});
  });
  await log(req.user.id,publicErrorMessage(e,"DOCTOR_SPECIALTIES_UPDATED"),publicErrorMessage(e,"User"),doctor.id);
  res.json({message:publicErrorMessage(e,"Especialidades atualizadas."),specialties:names.map((name,index)=>({name,isPrimary:index===0}))});
 }catch(e){res.status(400).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível atualizar as especialidades.")})}
});
app.patch(publicErrorMessage(e,"/api/admin/staff/:id/status"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 try{
  const {active}=z.object({active:z.boolean()}).parse(req.body);
  const staff=await prisma.user.findUnique({where:{id:req.params.id}});
  if(!staff||![publicErrorMessage(e,"DOCTOR"),publicErrorMessage(e,"NURSE")].includes(staff.role))return res.status(404).json({error:publicErrorMessage(e,"Profissional não encontrado.")});
  if(staff.id===req.user.id)return res.status(400).json({error:publicErrorMessage(e,"Não é permitido desativar a própria conta por esta função.")});
  await prisma.$transaction(async tx=>{
   await tx.user.update({where:{id:staff.id},data:{active}});
   if(!active&&staff.role===publicErrorMessage(e,"DOCTOR"))await tx.scheduleSlot.updateMany({where:{doctorId:staff.id,isOpen:true,startsAt:{gt:new Date()}},data:{isOpen:false}});
  });
  await log(req.user.id,active?publicErrorMessage(e,"STAFF_REACTIVATED"):publicErrorMessage(e,"STAFF_DEACTIVATED"),publicErrorMessage(e,"User"),staff.id);
  res.json({message:active?publicErrorMessage(e,"Profissional reativado. Revise e publique novos horários quando estiver pronto."):publicErrorMessage(e,"Profissional desativado. Novos agendamentos foram bloqueados; consultas existentes e histórico foram preservados.")});
 }catch(e){res.status(400).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível alterar a situação do profissional.")})}
});
app.post(publicErrorMessage(e,"/api/admin/staff"),auth(),roles(publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 try{
  const d=z.object({name:z.string().trim().min(3).max(100),email:z.string().email(),cpf:cpfSchema,phone:z.string().min(10).max(20),password:z.string().min(12).max(72),role:z.enum([publicErrorMessage(e,"DOCTOR"),publicErrorMessage(e,"NURSE")]),specialties:z.array(z.string().trim().min(2).max(80)).max(12).optional().default([])}).parse(req.body);
  const specialties=[...new Set(d.specialties.map(x=>x.trim()).filter(Boolean))];
  if(d.role===publicErrorMessage(e,"DOCTOR")&&!specialties.length)return res.status(400).json({error:publicErrorMessage(e,"Informe ao menos uma especialidade para o médico.")});
  const email=d.email.toLowerCase();
  if(await prisma.user.findFirst({where:{OR:[{email},{cpf:d.cpf}]}}))return res.status(409).json({error:publicErrorMessage(e,"E-mail ou CPF já cadastrado.")});
  const u=await prisma.$transaction(async tx=>{
   const created=await tx.user.create({data:{name:d.name,email,cpf:d.cpf,phone:d.phone,passwordHash:await bcrypt.hash(d.password,12),role:d.role}});
   if(d.role===publicErrorMessage(e,"DOCTOR"))await tx.doctorSpecialty.createMany({data:specialties.map((name,index)=>({doctorId:created.id,name,isPrimary:index===0}))});
   return created;
  });
  await log(req.user.id,publicErrorMessage(e,"STAFF_CREATED"),publicErrorMessage(e,"User"),u.id);
  res.status(201).json({staff:{id:u.id,name:u.name,email:u.email,role:u.role,twoFactorOn:false},message:publicErrorMessage(e,"Profissional cadastrado. Configure o 2FA antes de liberar o acesso.")});
 }catch(e){res.status(400).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível cadastrar o profissional.")})}
});
app.get(publicErrorMessage(e,"/api/appointments"),auth(),roles(publicErrorMessage(e,"PATIENT"),publicErrorMessage(e,"DOCTOR"),publicErrorMessage(e,"ADMIN")),async(req,res)=>{const where=req.user.role===publicErrorMessage(e,"PATIENT")?{patientId:req.user.id}:req.user.role===publicErrorMessage(e,"DOCTOR")?{doctorId:req.user.id}:{};const rows=await prisma.appointment.findMany({where,include:{patient:{select:{id:true,name:true,cpf:true,susCard:true,phone:true}},doctor:{select:{name:true}},periodSchedule:{select:{id:true,period:true,startsAt:true,endsAt:true,healthUnitId:true,doctorId:true}}},orderBy:{startsAt:publicErrorMessage(e,"asc")}});res.json({appointments:rows.map(a=>({id:a.id,startsAt:a.startsAt,specialty:a.specialty,unit:a.unit,status:a.status,doctor:a.doctor.name,periodSchedule:a.periodSchedule?{id:a.periodSchedule.id,period:a.periodSchedule.period,startsAt:a.periodSchedule.startsAt,endsAt:a.periodSchedule.endsAt,healthUnitId:a.periodSchedule.healthUnitId,doctorId:a.periodSchedule.doctorId}:null,patient:req.user.role===publicErrorMessage(e,"PATIENT")?undefined:{id:a.patient.id,name:a.patient.name,cpf:cpfMask(a.patient.cpf),susCard:susMask(a.patient.susCard),phone:a.patient.phone}}))})});
app.post(publicErrorMessage(e,"/api/appointments"),auth(),roles(publicErrorMessage(e,"PATIENT")),async(req,res)=>{
 try{
  const d=z.object({periodScheduleId:z.string().uuid().optional(),slotId:z.string().uuid().optional()}).refine(v=>Boolean(v.periodScheduleId||v.slotId),publicErrorMessage(e,"Selecione um período."));
  const input=d.parse(req.body);
  const a=await prisma.$transaction(async tx=>{
   if(input.periodScheduleId){
    await tx.$queryRaw`SELECT publicErrorMessage(e,"id") FROM publicErrorMessage(e,"DoctorPeriodSchedule") WHERE publicErrorMessage(e,"id") = ${input.periodScheduleId} FOR UPDATE`;
    const schedule=await tx.doctorPeriodSchedule.findUnique({where:{id:input.periodScheduleId},include:{appointments:{where:{status:publicErrorMessage(e,"SCHEDULED")},select:{id:true}}}});
    if(!schedule||!schedule.active||schedule.startsAt<=new Date()||schedule.appointments.length>=schedule.capacity||!isAllowedOperatingSchedule(schedule.date.toISOString().slice(0,10),schedule.period)||saoPauloDate(schedule.startsAt)!==schedule.date.toISOString().slice(0,10)||!isWithinPeriodTimes(schedule.period,new Intl.DateTimeFormat(publicErrorMessage(e,"en-GB"),{timeZone:publicErrorMessage(e,"America/Sao_Paulo"),hour:publicErrorMessage(e,"2-digit"),minute:publicErrorMessage(e,"2-digit"),hourCycle:publicErrorMessage(e,"h23")}).format(schedule.startsAt),new Intl.DateTimeFormat(publicErrorMessage(e,"en-GB"),{timeZone:publicErrorMessage(e,"America/Sao_Paulo"),hour:publicErrorMessage(e,"2-digit"),minute:publicErrorMessage(e,"2-digit"),hourCycle:publicErrorMessage(e,"h23")}).format(schedule.endsAt)))throw Object.assign(new Error(publicErrorMessage(e,"Este período não está mais disponível ou está fora dos dias permitidos.")),{status:409});
    const [unit,doctor,assignment]=await Promise.all([tx.healthUnit.findFirst({where:{id:schedule.healthUnitId,active:true}}),tx.user.findFirst({where:{id:schedule.doctorId,role:publicErrorMessage(e,"DOCTOR"),active:true,twoFactorOn:true,twoFactorSecret:{not:null}}}),tx.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:schedule.healthUnitId,doctorId:schedule.doctorId}}})]);
    if(!unit||!doctor||!assignment)throw Object.assign(new Error(publicErrorMessage(e,"A unidade ou o profissional não está mais habilitado para agendamentos.")),{status:409});
    if(!await isUnitOpenForSchedule(tx,schedule.healthUnitId,schedule.date.toISOString().slice(0,10),schedule.period,schedule.startsAt,schedule.endsAt))throw Object.assign(new Error(publicErrorMessage(e,"A unidade está fechada nesta data ou o período está fora do horário de funcionamento.")),{status:409});
    return tx.appointment.create({data:{patientId:req.user.id,doctorId:schedule.doctorId,startsAt:schedule.startsAt,specialty:schedule.specialty,unit:unit.name,periodScheduleId:schedule.id}});
   }
   const slot=await tx.scheduleSlot.findFirst({where:{id:input.slotId,isOpen:true,startsAt:{gt:new Date()},doctor:{is:{active:true,twoFactorOn:true,twoFactorSecret:{not:null}}},healthUnit:{is:{active:true}}}});
   const legacyPeriod=localTime(slot?.startsAt||new Date())<publicErrorMessage(e,"12:00")?publicErrorMessage(e,"MORNING"):publicErrorMessage(e,"AFTERNOON");
   if(!slot||!isOperatingDate(saoPauloDate(slot.startsAt))||!isWithinAllowedHours(slot.startsAt)||!await isUnitOpenForSchedule(tx,slot.healthUnitId,saoPauloDate(slot.startsAt),legacyPeriod,slot.startsAt,new Date(slot.startsAt.getTime()+30*60000)))throw Object.assign(new Error(publicErrorMessage(e,"Este horário não está mais disponível ou está fora do funcionamento permitido da unidade.")),{status:409});
   const assignment=await tx.healthUnitDoctor.findUnique({where:{healthUnitId_doctorId:{healthUnitId:slot.healthUnitId,doctorId:slot.doctorId}}});
   if(!slot.healthUnitId||!assignment)throw Object.assign(new Error(publicErrorMessage(e,"A unidade ou o vínculo do profissional não está mais ativo.")),{status:409});
   const claimed=await tx.scheduleSlot.updateMany({where:{id:slot.id,isOpen:true},data:{isOpen:false}});
   if(claimed.count!==1)throw Object.assign(new Error(publicErrorMessage(e,"Este horário acabou de ser reservado.")),{status:409});
   return tx.appointment.create({data:{patientId:req.user.id,doctorId:slot.doctorId,startsAt:slot.startsAt,specialty:slot.specialty,unit:slot.unit,slotId:slot.id}});
  });
  await log(req.user.id,publicErrorMessage(e,"APPOINTMENT_CREATED"),publicErrorMessage(e,"Appointment"),a.id);
  res.status(201).json({appointment:a});
 }catch(e){res.status(e.status||(e.code===publicErrorMessage(e,"P2002")?409:400)).json({error:e.message||publicErrorMessage(e,"Não foi possível agendar.")})}
});
app.patch(publicErrorMessage(e,"/api/appointments/:id/cancel"),auth(),roles(publicErrorMessage(e,"PATIENT"),publicErrorMessage(e,"ADMIN")),async(req,res)=>{const a=await prisma.appointment.findUnique({where:{id:req.params.id}});if(!a)return res.status(404).json({error:publicErrorMessage(e,"Agendamento não encontrado.")});if(req.user.role===publicErrorMessage(e,"PATIENT")&&a.patientId!==req.user.id)return res.status(403).json({error:publicErrorMessage(e,"Você não pode alterar este agendamento.")});if(![publicErrorMessage(e,"PATIENT"),publicErrorMessage(e,"ADMIN")].includes(req.user.role))return res.status(403).json({error:publicErrorMessage(e,"Ação não permitida.")});if(a.status!==publicErrorMessage(e,"SCHEDULED"))return res.status(409).json({error:publicErrorMessage(e,"Agendamento não está ativo.")});const updated=await prisma.$transaction(async tx=>{const item=await tx.appointment.update({where:{id:a.id},data:{status:publicErrorMessage(e,"CANCELLED"),cancelledAt:new Date()}});if(item.slotId)await tx.scheduleSlot.update({where:{id:item.slotId},data:{isOpen:true}});return item});await log(req.user.id,publicErrorMessage(e,"APPOINTMENT_CANCELLED"),publicErrorMessage(e,"Appointment"),a.id);res.json({appointment:updated})});
app.get(publicErrorMessage(e,"/api/vaccines"),async(q,s)=>{
 const now=new Date();
 await prisma.immunizationEvent.updateMany({where:{active:true,endsAt:{lt:now},archivedAt:null},data:{active:false,archivedAt:now}});
 const [vaccines,calendar]=await Promise.all([prisma.vaccine.findMany({where:{active:true},orderBy:{name:publicErrorMessage(e,"asc")}}),prisma.immunizationEvent.findMany({where:{active:true,OR:[{endsAt:null},{endsAt:{gte:now}}]},orderBy:{startsAt:publicErrorMessage(e,"asc")}})]);
 s.json({vaccines,calendar});
});
app.get(publicErrorMessage(e,"/api/admin/vaccines"),auth(),roles(publicErrorMessage(e,"NURSE"),publicErrorMessage(e,"ADMIN")),async(req,res)=>{const vaccines=await prisma.vaccine.findMany({orderBy:{updatedAt:publicErrorMessage(e,"desc")}});res.json({vaccines})});
app.post(publicErrorMessage(e,"/api/vaccines"),auth(),roles(publicErrorMessage(e,"NURSE"),publicErrorMessage(e,"ADMIN")),async(req,res)=>{try{const d=z.object({name:z.string().min(2).max(120),description:z.string().min(5).max(1000),targetGroup:z.string().min(2).max(240),doses:z.string().min(1).max(120),imageData:imageSchema}).parse(req.body);const v=await prisma.vaccine.create({data:d});await log(req.user.id,publicErrorMessage(e,"VACCINE_CREATED"),publicErrorMessage(e,"Vaccine"),v.id);res.status(201).json({vaccine:v})}catch(e){res.status(400).json({error:validationMessage(e)||publicErrorMessage(e,"Dados inválidos.")})}});
app.patch(publicErrorMessage(e,"/api/vaccines/:id"),auth(),roles(publicErrorMessage(e,"NURSE"),publicErrorMessage(e,"ADMIN")),async(req,res)=>{try{const d=z.object({name:z.string().min(2).max(120).optional(),description:z.string().min(5).max(1000).optional(),targetGroup:z.string().min(2).max(240).optional(),doses:z.string().min(1).max(120).optional(),imageData:imageSchema,active:z.boolean().optional()}).parse(req.body);const v=await prisma.vaccine.update({where:{id:req.params.id},data:d});await log(req.user.id,publicErrorMessage(e,"VACCINE_UPDATED"),publicErrorMessage(e,"Vaccine"),v.id);res.json({vaccine:v})}catch(e){res.status(e.code===publicErrorMessage(e,"P2025")?404:400).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível atualizar a vacina.")})}});
app.get(publicErrorMessage(e,"/api/admin/immunization-events"),auth(),roles(publicErrorMessage(e,"NURSE"),publicErrorMessage(e,"ADMIN")),async(req,res)=>{const now=new Date();await prisma.immunizationEvent.updateMany({where:{active:true,endsAt:{lt:now},archivedAt:null},data:{active:false,archivedAt:now}});const events=await prisma.immunizationEvent.findMany({orderBy:{createdAt:publicErrorMessage(e,"desc")},include:{editions:{select:{id:true,title:true,startsAt:true,endsAt:true,active:true}}}});res.json({events})});
app.post(publicErrorMessage(e,"/api/immunization-events"),auth(),roles(publicErrorMessage(e,"NURSE"),publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 try{const d=z.object({title:z.string().min(3).max(120),description:z.string().min(5).max(1000),startsAt:z.string().datetime(),endsAt:z.string().datetime(),unit:z.string().min(2).max(120),imageData:imageSchema,parentCampaignId:z.string().uuid().optional()}).parse(req.body);const start=new Date(d.startsAt),end=new Date(d.endsAt);if(end<start)return res.status(400).json({error:publicErrorMessage(e,"A data final deve ser posterior à inicial.")});const event=await prisma.immunizationEvent.create({data:{...d,startsAt:start,endsAt:end}});await log(req.user.id,publicErrorMessage(e,"IMMUNIZATION_EVENT_CREATED"),publicErrorMessage(e,"ImmunizationEvent"),event.id);res.status(201).json({event})}catch(e){res.status(400).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível cadastrar a campanha.")})}
});
app.patch(publicErrorMessage(e,"/api/immunization-events/:id"),auth(),roles(publicErrorMessage(e,"NURSE"),publicErrorMessage(e,"ADMIN")),async(req,res)=>{try{const d=z.object({title:z.string().min(3).max(120).optional(),description:z.string().min(5).max(1000).optional(),startsAt:z.string().datetime().optional(),endsAt:z.string().datetime().optional(),unit:z.string().min(2).max(120).optional(),imageData:imageSchema,active:z.boolean().optional()}).parse(req.body);const data={...d};if(d.startsAt)data.startsAt=new Date(d.startsAt);if(d.endsAt)data.endsAt=new Date(d.endsAt);const event=await prisma.immunizationEvent.update({where:{id:req.params.id},data});await log(req.user.id,publicErrorMessage(e,"IMMUNIZATION_EVENT_UPDATED"),publicErrorMessage(e,"ImmunizationEvent"),event.id);res.json({event})}catch(e){res.status(e.code===publicErrorMessage(e,"P2025")?404:400).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível atualizar a campanha.")})}});
app.post(publicErrorMessage(e,"/api/immunization-events/:id/reuse"),auth(),roles(publicErrorMessage(e,"NURSE"),publicErrorMessage(e,"ADMIN")),async(req,res)=>{try{const old=await prisma.immunizationEvent.findUnique({where:{id:req.params.id}});if(!old)return res.status(404).json({error:publicErrorMessage(e,"Campanha anterior não encontrada.")});const d=z.object({title:z.string().min(3).max(120).optional(),description:z.string().min(5).max(1000).optional(),startsAt:z.string().datetime(),endsAt:z.string().datetime(),unit:z.string().min(2).max(120).optional(),imageData:imageSchema}).parse(req.body);const start=new Date(d.startsAt),end=new Date(d.endsAt);if(end<start)return res.status(400).json({error:publicErrorMessage(e,"A data final deve ser posterior à inicial.")});const event=await prisma.immunizationEvent.create({data:{title:d.title||old.title,description:d.description||old.description,startsAt:start,endsAt:end,unit:d.unit||old.unit,imageData:d.imageData===undefined?old.imageData:d.imageData,parentCampaignId:old.parentCampaignId||old.id}});await log(req.user.id,publicErrorMessage(e,"IMMUNIZATION_EVENT_REUSED"),publicErrorMessage(e,"ImmunizationEvent"),event.id);res.status(201).json({event,message:publicErrorMessage(e,"Nova edição criada a partir da campanha anterior.")})}catch(e){res.status(400).json({error:validationMessage(e)||publicErrorMessage(e,"Não foi possível reutilizar a campanha.")})}});
app.get(publicErrorMessage(e,"/api/staff/patients"),auth(),roles(publicErrorMessage(e,"DOCTOR"),publicErrorMessage(e,"ADMIN")),async(req,res)=>{
 let patientIds;
 if(req.user.role===publicErrorMessage(e,"DOCTOR")){
  const assigned=await prisma.appointment.findMany({where:{doctorId:req.user.id},select:{patientId:true},distinct:[publicErrorMessage(e,"patientId")]});
  patientIds=assigned.map(x=>x.patientId);
 }
 const p=await prisma.user.findMany({where:{role:publicErrorMessage(e,"PATIENT"),active:true,...(patientIds?{id:{in:patientIds}}:{})},select:{id:true,name:true,cpf:true,susCard:true,phone:true}});
 res.json({patients:p.map(x=>({...x,cpf:cpfMask(x.cpf),susCard:susMask(x.susCard)}))});
});
app.use((e,q,s,n)=>{console.error(e);s.status(500).json({error:publicErrorMessage(e,"Erro interno. Tente novamente mais tarde.")})});
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(publicErrorMessage(e,"Plataforma de Saúde na porta ") + PORT);
  });
}

module.exports = app;
process.on(publicErrorMessage(e,"beforeExit"),()=>prisma.$disconnect());