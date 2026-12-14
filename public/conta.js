const $=s=>document.querySelector(s);
async function api(url,options={}){const r=await fetch(url,{...options,credentials:"same-origin",headers:{"Content-Type":"application/json",...(options.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||"Não foi possível concluir.");return d}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function toast(m){const e=$("#toast");e.textContent=m;e.classList.add("show");setTimeout(()=>e.classList.remove("show"),3000)}
function statusLabel(s){return ({RECEIVED:"Recebida",IN_REVIEW:"Em análise",AWAITING_PATIENT:"Aguardando você",REFERRED:"Encaminhada",RESOLVED:"Orientação concluída",CLOSED:"Encerrada",PROPOSAL_SENT:"Aguardando sua confirmação",CONFIRMED:"Atendimento confirmado",CANCELLED:"Cancelada pelo cidadão",EXPIRED:"Expirada por falta de resposta",COMPLETED:"Atendimento concluído"})[s]||s}
function requestCard(x){
 const category=({CONSULTATION:"Consulta ou avaliação",VACCINATION:"Vacinação",GUIDANCE:"Orientação sobre serviços"})[x.category]||x.category;
 const unit=x.healthUnit?.name||"Unidade de saúde";
 const proposal=x.proposedPeriodSchedule;
 const appointment=x.appointment;
 const proposalDetails=x.status==="PROPOSAL_SENT"&&proposal?'<div class="location-note"><b>Proposta da unidade</b><p><i data-lucide="user-round"></i>'+esc(x.proposedDoctor?.name||"Médico não informado")+'</p><p><i data-lucide="calendar-clock"></i>'+esc(new Date(x.proposedStartsAt||proposal.startsAt).toLocaleString("pt-BR"))+' · '+esc(proposal.specialty||"Atendimento")+'</p><p><i data-lucide="map-pin"></i>'+esc(unit)+'</p><p><b>Responda até:</b> '+esc(new Date(x.responseDeadlineAt).toLocaleString("pt-BR"))+'</p></div><div class="staff-person-actions"><button class="button button-primary" type="button" data-request-response="ACCEPT" data-request-id="'+esc(x.id)+'">Aceitar proposta</button><button class="button button-outline" type="button" data-request-response="DECLINE" data-request-id="'+esc(x.id)+'">Recusar proposta</button></div>':'';
 const confirmedDetails=x.status==="CONFIRMED"&&appointment?'<div class="location-note"><b>Atendimento confirmado</b><p><i data-lucide="user-round"></i>'+esc(appointment.doctor?.name||x.proposedDoctor?.name||"Médico")+'</p><p><i data-lucide="calendar-clock"></i>'+esc(new Date(appointment.startsAt).toLocaleString("pt-BR"))+'</p><p><i data-lucide="map-pin"></i>'+esc(appointment.unit||unit)+'</p></div>':'';
 return '<article class="dashboard-appointment"><div class="dashboard-appointment-top"><b>'+esc(category)+'</b><span class="status-pill">'+esc(x.statusLabel||statusLabel(x.status))+'</span></div><p><i data-lucide="map-pin"></i>'+esc(unit)+'</p><p>'+esc(x.description)+'</p>'+proposalDetails+confirmedDetails+(x.orientation?'<div class="location-note"><b>Orientação da unidade</b><p>'+esc(x.orientation)+'</p></div>':'')+(x.cancellationReason?'<small class="muted">'+esc(x.cancellationReason)+'</small>':'')+'<small>Solicitada em '+esc(new Date(x.createdAt).toLocaleString("pt-BR"))+'</small></article>';
}
async function loadRequests(){
 const box=$("#account-requests");box.innerHTML='<p class="muted">Carregando solicitações...</p>';
 try{
  const r=await api("/api/patient/service-requests");
  box.innerHTML=r.requests.length?r.requests.map(requestCard).join(""):'<div class="dashboard-empty"><i data-lucide="clipboard-list"></i><p>Você ainda não enviou solicitações.</p><small>Quando precisar, use “Fazer uma solicitação”.</small></div>';
  box.querySelectorAll("[data-request-response]").forEach(button=>button.addEventListener("click",async()=>{
   const decision=button.dataset.requestResponse,id=button.dataset.requestId;
   const prompt=decision==="ACCEPT"?"Deseja confirmar este atendimento?":"Deseja recusar esta proposta? A vaga será liberada para outra pessoa.";
   if(!confirm(prompt))return;
   const card=button.closest(".dashboard-appointment");
   card?.querySelectorAll("button[data-request-response]").forEach(item=>item.disabled=true);
   try{const result=await api("/api/patient/service-requests/"+encodeURIComponent(id)+"/respond",{method:"PATCH",body:JSON.stringify({decision})});toast(result.message);await Promise.all([loadRequests(),loadAppointments()])}
   catch(error){toast(error.message);card?.querySelectorAll("button[data-request-response]").forEach(item=>item.disabled=false);await loadRequests()}
  }));
  if(window.lucide)lucide.createIcons();
 }catch(e){box.innerHTML='<p class="form-error">'+esc(e.message)+'</p>'}
}
function appointmentCard(a,allowCancel){
 const d=new Date(a.startsAt),p=a.periodSchedule,period=p?({MORNING:"Manhã",AFTERNOON:"Tarde",EVENING:"Noite"}[p.period]||p.period):d.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
 const status=({SCHEDULED:"Confirmado",CANCELLED:"Cancelado",COMPLETED:"Concluído",NO_SHOW:"Não compareceu"})[a.status]||a.status;
 return '<article class="dashboard-appointment"><div class="dashboard-appointment-top"><b>'+esc(a.specialty)+'</b><span class="status-pill">'+esc(status)+'</span></div><p><i data-lucide="calendar"></i>'+esc(d.toLocaleDateString("pt-BR"))+' · '+esc(period)+'</p><p><i data-lucide="map-pin"></i>'+esc(a.unit)+'</p><p><i data-lucide="user-round"></i>'+esc(a.doctor)+'</p>'+(allowCancel&&a.status==="SCHEDULED"?'<button class="button button-outline" data-cancel="'+esc(a.id)+'" type="button">Cancelar atendimento confirmado</button>':"")+'</article>'
}
async function loadAppointments(){
 try{const r=await api("/api/appointments"),now=Date.now(),up=r.appointments.filter(a=>a.status==="SCHEDULED"&&new Date(a.startsAt).getTime()>=now).sort((a,b)=>new Date(a.startsAt)-new Date(b.startsAt)),hist=r.appointments.filter(a=>a.status!=="SCHEDULED"||new Date(a.startsAt).getTime()<now).sort((a,b)=>new Date(b.startsAt)-new Date(a.startsAt));
 $("#account-upcoming-count").textContent=up.length+(up.length===1?" atendimento confirmado":" atendimentos confirmados");
 $("#account-upcoming").innerHTML=up.length?up.map(a=>appointmentCard(a,true)).join(""):'<div class="dashboard-empty"><i data-lucide="calendar-check"></i><p>Você não tem atendimentos confirmados futuros.</p><small>Solicitações ainda em análise não aparecem nesta lista.</small></div>';
 $("#account-history-list").innerHTML=hist.length?hist.map(a=>appointmentCard(a,false)).join(""):'<div class="dashboard-empty"><i data-lucide="notebook-text"></i><p>Seu histórico de atendimentos confirmados aparecerá aqui.</p></div>';
 document.querySelectorAll("[data-cancel]").forEach(b=>b.addEventListener("click",async()=>{if(!confirm("Deseja cancelar este atendimento já confirmado?"))return;b.disabled=true;try{await api("/api/appointments/"+encodeURIComponent(b.dataset.cancel)+"/cancel",{method:"PATCH"});toast("Atendimento cancelado.");await loadAppointments()}catch(e){toast(e.message);b.disabled=false}}));
 if(window.lucide)lucide.createIcons();
 }catch(e){toast(e.message)}
}
async function loadPharmacyReservations(){
 const box=$("#account-pharmacy-reservations");if(!box)return;
 box.innerHTML='<p class="muted">Carregando reservas...</p>';
 try{
  const {reservations}=await api("/api/patient/pharmacy-reservations");
  box.innerHTML=reservations.length?reservations.map(item=>{
   const change=item.pickupChange;
   const labels={REQUESTED:"Solicitação aguardando análise",APPROVED:"Mudança aprovada — aguardando despacho",IN_TRANSIT:"Medicamento em trânsito",PENDING:"Pendente — equipe resolvendo ocorrência",COMPLETED:"Mudança concluída",REJECTED:"Mudança não aprovada",CANCELLED:"Mudança cancelada"};
   const changeText=change?'<div class="location-note"><b>'+esc(labels[change.status]||change.status)+'</b><p>Destino solicitado: '+esc(change.destinationLocation?.name||"Farmácia de destino")+'</p>'+(change.pendingReason?'<p>'+esc(change.pendingReason)+'</p>':'')+'<small>Solicitada em '+esc(new Date(change.requestedAt).toLocaleString("pt-BR"))+'</small></div>':'';
   const canChange=item.status==="ACTIVE"&&!change&&item.eligibleDestinations.length;
   const select=canChange?'<form class="pickup-change-form" data-reservation-id="'+esc(item.id)+'"><label>Nova farmácia de retirada<select name="destinationLocationId" required><option value="">Selecione uma farmácia habilitada</option>'+item.eligibleDestinations.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+(x.address?' · '+esc(x.address):'')+'</option>').join("")+'</select></label><label>Motivo (opcional)<input name="requestNote" maxlength="500" placeholder="Ex.: mais próximo de casa"></label><button class="button button-outline" type="submit">Solicitar mudança</button></form>':'';
   const status=item.status==="TRANSFERRING"?"Mudança em andamento":item.status==="ACTIVE"?"Reserva ativa":"Reserva: "+item.status;
   return '<article class="dashboard-appointment"><div class="dashboard-appointment-top"><b>'+esc(item.medication.name)+' · '+esc(item.medication.concentration||"")+'</b><span class="status-pill">'+esc(status)+'</span></div><p><i data-lucide="map-pin"></i>Local atual: '+esc(item.pharmacyLocation.name)+' · '+esc(item.pharmacyLocation.municipality)+'</p><p>Quantidade reservada: '+item.quantity+' · Validade da reserva: '+esc(new Date(item.expiresAt).toLocaleString("pt-BR"))+'</p>'+changeText+(canChange?select:(!change&&item.status==="ACTIVE"?"<p class=\"muted\">Não há outra farmácia habilitada com regra vigente para este medicamento neste momento.</p>":""))+'</article>';
  }).join(""):'<div class="dashboard-empty"><i data-lucide="package"></i><p>Você não possui reservas ativas de medicamentos.</p><small>Pedidos ainda em análise aparecem em “Minhas solicitações”.</small></div>';
  box.querySelectorAll(".pickup-change-form").forEach(form=>form.addEventListener("submit",async event=>{
   event.preventDefault();const button=form.querySelector('[type="submit"]');button.disabled=true;
   const data=new FormData(form);
   try{const result=await api("/api/patient/pharmacy-reservations/"+encodeURIComponent(form.dataset.reservationId)+"/pickup-change",{method:"POST",body:JSON.stringify({destinationLocationId:data.get("destinationLocationId"),requestNote:String(data.get("requestNote")||"").trim()||null})});toast(result.message);await loadPharmacyReservations();}
   catch(error){toast(error.message);button.disabled=false;}
  }));
  if(window.lucide)lucide.createIcons();
 }catch(error){box.innerHTML='<p class="form-error">'+esc(error.message)+'</p>'}
}
async function loadPharmacyHistory(){
 const box=$("#account-pharmacy-history");if(!box)return;
 box.innerHTML='<p class="muted">Carregando histórico de medicamentos...</p>';
 try{
  const {dispensations}=await api("/api/patient/pharmacy-dispensations");
  box.innerHTML=dispensations.length?dispensations.map(item=>{
   const med=item.batch.medication,dt=new Date(item.deliveredAt),code=item.id.replace(/-/g,"").slice(0,12).toUpperCase();
   return '<article class="dashboard-appointment pharmacy-receipt" data-dispensation-receipt="'+esc(item.id)+'"><div class="dashboard-appointment-top"><b>'+esc(med.name)+' · '+esc(med.concentration||"")+'</b><span class="status-pill">Entregue</span></div><p><i data-lucide="package-check"></i>Quantidade: '+item.quantity+' '+esc(med.unitOfMeasure||"unidade(s)")+'</p><p><i data-lucide="calendar-check"></i>Entrega confirmada: '+esc(dt.toLocaleString("pt-BR"))+'</p><p><i data-lucide="map-pin"></i>'+esc(item.pharmacyLocation.name)+' · '+esc(item.pharmacyLocation.municipality)+'</p><p><i data-lucide="user-round"></i>Profissional responsável: '+esc(item.dispensedBy.name)+'</p>'+(item.documentReference?'<p>Referência do documento: '+esc(item.documentReference)+'</p>':'')+'<p class="muted">Comprovante nº SP-'+code+'</p><button class="button button-outline" type="button" data-print-dispensation="'+esc(item.id)+'"><i data-lucide="printer"></i> Imprimir comprovante</button></article>';
  }).join(""):'<div class="dashboard-empty"><i data-lucide="pill"></i><p>Nenhum medicamento foi registrado como entregue.</p><small>Quando uma farmácia confirmar a entrega, o comprovante aparecerá aqui.</small></div>';
  box.querySelectorAll("[data-print-dispensation]").forEach(button=>button.addEventListener("click",()=>{
   const card=button.closest("[data-dispensation-receipt]");if(!card)return;
   document.body.dataset.printingDispensation=card.dataset.dispensationReceipt;
   window.print();
  }));
  if(window.lucide)lucide.createIcons();
 }catch(error){box.innerHTML='<p class="form-error">'+esc(error.message)+'</p>'}
}
window.addEventListener("afterprint",()=>{delete document.body.dataset.printingDispensation});
async function load(){await Promise.all([loadRequests(),loadAppointments(),loadPharmacyHistory(),loadPharmacyReservations()])}
async function init(){try{const s=await api("/api/auth/me");if(s.user.role!=="PATIENT"){location.href="/staff.html";return}$("#account-name").textContent=s.user.name||"cidadão";$("#account-email").textContent=s.user.email||"—";$("#account-cpf").textContent=s.user.cpf||"—";$("#account-sus").textContent=s.user.susCard||"Não informado";$("#account-phone").textContent=s.user.phone||"—";["#account-email","#account-cpf","#account-sus","#account-phone"].forEach(selector=>$(selector).classList.remove("skeleton-text"));await load()}catch{location.href="/?login=required"}}
$("#account-refresh").addEventListener("click",loadAppointments);
$("#requests-refresh").addEventListener("click",loadRequests);
$("#pharmacy-history-refresh").addEventListener("click",loadPharmacyHistory);
$("#pickup-changes-refresh")?.addEventListener("click",loadPharmacyReservations);
$("#account-logout").addEventListener("click",async()=>{try{await api("/api/auth/logout",{method:"POST"});location.href="/"}catch(e){toast(e.message)}});
if(window.lucide)lucide.createIcons();init();
