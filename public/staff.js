const $=s=>document.querySelector(s);
let operationCount=0,operationHideTimer=null;
function showOperationStatus(message,state="loading"){
 let node=document.querySelector("#operation-status");
 if(!node){node=document.createElement("div");node.id="operation-status";node.className="operation-status";node.setAttribute("role","status");node.setAttribute("aria-live","polite");document.body.appendChild(node)}
 node.className="operation-status is-visible "+(state==="loading"?"is-loading":state==="error"?"is-error":"is-success");
 node.innerHTML=state==="loading"?'<span class="operation-spinner" aria-hidden="true"></span><span>'+message+'</span>':'<span aria-hidden="true">'+(state==="error"?"!":"✓")+'</span><span>'+message+'</span>';
}
function startOperation(method){
 operationCount++;if(operationHideTimer)clearTimeout(operationHideTimer);
 const label=method==="POST"?"Criando / salvando...":method==="PATCH"?"Alterando...":method==="DELETE"?"Removendo...":"Processando...";
 showOperationStatus(label,"loading");
}
function finishOperation(){
 operationCount=Math.max(0,operationCount-1);
 if(operationCount>0)return;
 if(operationHideTimer)clearTimeout(operationHideTimer);
 const node=document.querySelector("#operation-status");
 node?.classList.remove("is-visible");
}
const api=async(u,o={})=>{const method=(o.method||"GET").toUpperCase(),mutating=["POST","PATCH","PUT","DELETE"].includes(method),trackOperation=mutating&&!String(u).startsWith("/api/auth/");if(trackOperation)startOperation(method);try{const r=await fetch(u,{...o,credentials:"same-origin",headers:{"Content-Type":"application/json",...(o.headers||{})}}),d=await r.json().catch(()=>({}));if(!r.ok){const error=Error(d.error||"Não foi possível concluir.");error.details=d;throw error;}if(trackOperation)finishOperation(false);return d}catch(error){if(trackOperation)finishOperation(true);throw error}};
const toast=m=>{const t=$("#staff-toast");t.textContent=m;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),3500)};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

document.querySelectorAll("[data-staff-password-toggle]").forEach(button=>{
 button.addEventListener("click",()=>{
  const input=document.getElementById(button.dataset.staffPasswordToggle);
  if(!input)return;
  const showing=input.type==="password";
  input.type=showing?"text":"password";
  button.setAttribute("aria-label",showing?"Ocultar senha":"Mostrar senha");
  button.setAttribute("aria-pressed",String(showing));
  button.innerHTML=showing
   ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 3 18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a16 16 0 0 1-3.1 3.9"/><path d="M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4-.8"/></svg>'
   : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
 });
});

let currentUser=null,pending2faId=null,adminUnits=[],adminDoctors=[],adminStaff=[];let unitMap=null,unitMarker=null;const defaultUnitMapPoint=[-19.0,-44.0];
function setUnitCoordinates(lat,lng){$("#unit-latitude").value=Number(lat).toFixed(7);$("#unit-longitude").value=Number(lng).toFixed(7);if(unitMap){const point=[Number(lat),Number(lng)];if(unitMarker)unitMarker.setLatLng(point);else unitMarker=L.marker(point,{draggable:true}).addTo(unitMap);unitMap.setView(point,16)}$("#unit-map-status").textContent="Ponto definido no mapa. Salve a unidade para guardar a localização."}
function ensureUnitMap(){if(unitMap||!window.L||!$("#unit-location-map"))return;unitMap=L.map("unit-location-map").setView(defaultUnitMapPoint,6);L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,referrerPolicy:"strict-origin-when-cross-origin",attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'}).addTo(unitMap);unitMap.on("click",e=>setUnitCoordinates(e.latlng.lat,e.latlng.lng));const lat=$("#unit-latitude").value,lng=$("#unit-longitude").value;if(lat&&lng)setUnitCoordinates(lat,lng);}
if($("#unit-search-address"))$("#unit-search-address").onclick=async()=>{const status=$("#unit-map-status"),address=[$("#unit-address").value,$("#unit-municipality").value,"Brasil"].filter(Boolean).join(", ");if($("#unit-address").value.trim().length<5||$("#unit-municipality").value.trim().length<2){status.textContent="Preencha o endereço e o município antes de buscar.";return}ensureUnitMap();if(!unitMap){status.textContent="O mapa não carregou. Atualize a página e tente novamente.";return}status.textContent="Buscando endereço...";try{const url="https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q="+encodeURIComponent(address);const response=await fetch(url,{headers:{Accept:"application/json"}});if(!response.ok)throw Error("Serviço de localização indisponível.");const results=await response.json();if(!results.length)throw Error("Endereço não encontrado. Confira o endereço e tente novamente.");setUnitCoordinates(results[0].lat,results[0].lon);status.textContent="Endereço encontrado: "+results[0].display_name+". Confira o marcador e ajuste se necessário."}catch(error){status.textContent=error.message}};
if($("#unit-open-google-satellite"))$("#unit-open-google-satellite").onclick=()=>{const lat=Number($("#unit-latitude").value),lng=Number($("#unit-longitude").value),status=$("#unit-map-status");if(!$("#unit-latitude").value||!$("#unit-longitude").value||!Number.isFinite(lat)||!Number.isFinite(lng)){status.textContent="Primeiro localize o endereço ou marque o ponto no mapa. Depois abra a imagem de satélite.";return}const url="https://www.google.com/maps/@?api=1&map_action=map&center="+encodeURIComponent(lat+","+lng)+"&zoom=19&basemap=satellite";window.open(url,"_blank","noopener,noreferrer");status.textContent="Abrindo a imagem de satélite do Google Maps em outra aba."};
if($("#unit-capture-location"))$("#unit-capture-location").onclick=()=>{const status=$("#unit-map-status");if(!navigator.geolocation){status.textContent="GPS indisponível neste aparelho.";return}status.textContent="Obtendo localização do aparelho...";navigator.geolocation.getCurrentPosition(pos=>{setUnitCoordinates(pos.coords.latitude,pos.coords.longitude);status.textContent="GPS capturado. Confira o marcador e salve."},err=>{status.textContent=err.code===1?"Permissão de localização negada. Use a busca pelo endereço.":"Não foi possível obter o GPS. Use a busca pelo endereço."},{enableHighAccuracy:true,timeout:15000,maximumAge:0})};
function setupAdminUserCard(){
 const footer=$("#admin-sidebar .admin-sidebar-footer");
 if(!footer||footer.querySelector(".admin-user-card"))return;
 const name=currentUser?.name||"Administrador";
 const role=currentUser?.role==="ADMIN"?"Administrador":currentUser?.role||"Equipe";
 const card=document.createElement("div");card.className="admin-user-card";
 const avatar=document.createElement("span");avatar.className="admin-user-avatar";avatar.textContent=name.trim().split(/\s+/).slice(0,2).map(part=>part[0]||"").join("").toUpperCase();
 const copy=document.createElement("span");copy.className="admin-user-copy";
 const strong=document.createElement("strong");strong.textContent=name;
 const label=document.createElement("span");label.textContent=role;
 copy.append(strong,label);
 const logout=$("#logout").cloneNode(true);logout.removeAttribute("id");logout.classList.add("admin-user-logout");logout.setAttribute("aria-label","Sair da conta");logout.textContent="Sair";logout.addEventListener("click",()=>$("#logout").click());
 card.append(avatar,copy,logout);footer.append(card);
}

let appLoadingProgress=8,appLoadingTimer=null;
function setAppLoadingRole(role){
 const title=$("#app-loading-title"),subtitle=$("#app-loading-subtitle");
 const areas={ADMIN:["Administração","Estamos preparando o painel administrativo."],DOCTOR:["Área do médico","Estamos carregando sua agenda e seus atendimentos."],NURSE:["Área de enfermagem","Estamos carregando as ferramentas de enfermagem."],RECEPTIONIST:["Área da recepção","Estamos preparando o atendimento e a organização da fila."],PHARMACIST:["Área da farmácia","Estamos preparando o controle de medicamentos."],COORDINATOR:["Coordenação da unidade","Estamos preparando os indicadores e a gestão da unidade."]};
 const copy=areas[role]||["Área da equipe","Estamos carregando suas ferramentas de trabalho."];
 if(title)title.textContent=copy[0];
 if(subtitle)subtitle.textContent=copy[1];
}
function startAppLoading(){
 const bar=$("#app-loading-progress");
 if(bar)bar.style.width=appLoadingProgress+"%";
 appLoadingTimer=setInterval(()=>{
  appLoadingProgress=Math.min(92,appLoadingProgress+Math.max(0.35,(92-appLoadingProgress)*0.075));
  if(bar)bar.style.width=appLoadingProgress+"%";
 },110);
}
function finishAppLoading(){
 if(appLoadingTimer)clearInterval(appLoadingTimer);
 const screen=$("#app-loading-screen"),bar=$("#app-loading-progress");
 if(!screen)return;
 if(bar)bar.style.width="100%";
 screen.classList.add("is-complete");
 setTimeout(()=>{screen.classList.add("is-hidden");setTimeout(()=>screen.remove(),420)},220);
}
async function loadReceptionUnits(){const d=await api("/api/reception/units");$("#reception-unit").innerHTML='<option value="">Selecione sua unidade</option>'+d.units.map(u=>'<option value="'+u.id+'">'+esc(u.name)+' · '+esc(u.municipality)+'</option>').join("");if(!d.units.length){$("#reception-appointments").innerHTML="";$("#reception-queue").innerHTML="";$("#reception-refresh").disabled=true;$("#reception-message").textContent="Nenhuma unidade está vinculada a este usuário. Solicite ao administrador o vínculo com a unidade correta.";return}$("#reception-refresh").disabled=false;if(d.units.length===1){$("#reception-unit").value=d.units[0].id;await loadReceptionData()}}
async function loadReceptionData(){
 const unitId=$("#reception-unit").value;
 if(!unitId){
  $("#reception-appointments").innerHTML="";
  $("#reception-queue").innerHTML="";
  $("#reception-summary").innerHTML="";
  $("#reception-service-requests").innerHTML="";
  $("#reception-message").textContent="Selecione uma unidade para consultar a fila.";
  return;
 }
 try{
  const [a,q,r,p]=await Promise.all([
   api("/api/reception/appointments?unitId="+encodeURIComponent(unitId)),
   api("/api/reception/queue?unitId="+encodeURIComponent(unitId)),
   api("/api/reception/service-requests?unitId="+encodeURIComponent(unitId)),
   api("/api/reception/service-request-schedules?unitId="+encodeURIComponent(unitId))
  ]);
  const requestCategories={CONSULTATION:"Consulta ou avaliação",VACCINATION:"Vacinação",GUIDANCE:"Orientação sobre serviços"};
  const requestStatuses={RECEIVED:"Recebida",IN_REVIEW:"Em análise",AWAITING_PATIENT:"Aguardando cidadão",REFERRED:"Encaminhada",RESOLVED:"Orientação concluída",CLOSED:"Encerrada",PROPOSAL_SENT:"Aguardando confirmação",CONFIRMED:"Atendimento confirmado",CANCELLED:"Cancelada",EXPIRED:"Expirada",COMPLETED:"Concluída"};
  const scheduleOptions=(p.schedules||[]).map(item=>'<option value="'+item.id+'" data-start="'+new Date(item.startsAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",hour12:false})+'" data-end="'+new Date(new Date(item.endsAt).getTime()-30*60000).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",hour12:false})+'" data-date="'+new Date(item.startsAt).toLocaleDateString("en-CA",{timeZone:"America/Sao_Paulo"})+'">'+new Date(item.startsAt).toLocaleDateString("pt-BR")+' · '+new Date(item.startsAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+'–'+new Date(item.endsAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+' · '+esc(item.doctor.name)+' · '+esc(item.specialty)+' · '+esc(item.remaining)+' vaga(s)</option>').join("");
  $("#reception-service-requests").innerHTML=r.requests.length?r.requests.map(item=>{
   const proposalSent=item.status==="PROPOSAL_SENT",locked=["CONFIRMED","COMPLETED","CLOSED","CANCELLED","EXPIRED"].includes(item.status);
   const schedule=item.proposedPeriodSchedule;
   const proposalDetails=proposalSent&&schedule?'<div class="location-note"><b>Proposta enviada</b><p>'+esc(item.proposedDoctor?.name||"Médico")+' · '+new Date(item.proposedStartsAt||schedule.startsAt).toLocaleString("pt-BR")+'</p><p>Responder até: '+new Date(item.responseDeadlineAt).toLocaleString("pt-BR")+'</p></div>':'';
   const proposalForm=!locked&&!proposalSent?'<label>Período e médico<select data-proposal-period="'+item.id+'" '+(!(p.schedules||[]).length?"disabled":"")+'><option value="">Selecione uma opção disponível</option>'+scheduleOptions+'</select></label><label>Horário da consulta<input type="time" data-proposal-time="'+item.id+'" disabled required></label><p class="muted">'+esc(p.message||((p.schedules||[]).length?"A consulta precisa acontecer depois do prazo de resposta.":"Não há períodos futuros disponíveis para proposta neste momento."))+'</p><div class="staff-person-actions"><button class="button button-primary" type="button" data-send-service-proposal="'+item.id+'" '+(!(p.schedules||[]).length?"disabled":"")+'>Enviar proposta ao cidadão</button></div>':'';
   const updateForm=!locked&&!proposalSent?'<label>Orientação adicional (opcional)<textarea rows="2" maxlength="1000" data-request-orientation="'+item.id+'" placeholder="Orientação ou encaminhamento">'+esc(item.orientation||"")+'</textarea></label><label>Andamento<select data-request-status="'+item.id+'">'+["IN_REVIEW","REFERRED","RESOLVED","CLOSED"].map(status=>'<option value="'+status+'" '+(item.status===status?"selected":"")+'>'+requestStatuses[status]+'</option>').join("")+'</select></label><div class="staff-person-actions"><button class="button button-outline" type="button" data-save-service-request="'+item.id+'">Salvar andamento</button></div>':'';
   const wasHandled=Boolean(item.handledAt);const reviewInfo=wasHandled?'<p class="reception-reviewed-note">Analisada'+(item.handledBy?.name?' por '+esc(item.handledBy.name):'')+' · '+new Date(item.handledAt).toLocaleString("pt-BR")+'</p>':'';const reviewAction=item.status==="RECEIVED"?'<button class="button button-primary" type="button" data-mark-request-reviewed="'+item.id+'">Marcar como em análise</button>':item.status==="IN_REVIEW"?'<span class="reception-reviewed-pill">Em análise</span>':'';return '<article class="appointment-row reception-request-item" data-request-id="'+item.id+'" data-request-status="'+item.status+'" data-request-reviewed="'+(wasHandled?"true":"false")+'"><div class="reception-queue-person"><b>'+esc(item.patient.name)+'</b><span class="reception-status">'+esc(requestStatuses[item.status]||item.status)+'</span></div><p><b>'+esc(requestCategories[item.category]||item.category)+'</b> · '+new Date(item.createdAt).toLocaleString("pt-BR")+'</p><p>'+esc(item.description)+'</p>'+reviewInfo+proposalDetails+(item.orientation?'<div class="location-note"><b>Orientação registrada</b><p>'+esc(item.orientation)+'</p></div>':'')+'<div class="reception-review-action">'+reviewAction+'</div>'+proposalForm+updateForm+'</article>';
  }).join(""):'<p class="muted">Não há solicitações para esta unidade.</p>';
  updateReceptionRequestFilters(r.requests||[]);
  $("#reception-tab-appointments-count").textContent=a.appointments.length;
  $("#reception-tab-queue-count").textContent=(q.queue||[]).filter(x=>x.status!=="ATTENDED"&&x.appointmentStatus!=="COMPLETED").length;
  $("#reception-tab-requests-count").textContent=(r.requests||[]).filter(x=>x.status==="RECEIVED").length;
  $("#reception-appointments").innerHTML=a.appointments.length?a.appointments.map(x=>{
   const canMarkNoShow=new Date(x.startsAt).getTime()<=Date.now();
   return '<article class="appointment-row"><b>'+esc(x.patient.name)+'</b><p>'+new Date(x.startsAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+' · '+esc(x.doctor)+'</p><p>CPF: '+esc(x.patient.cpf)+' · Cartão SUS: '+esc(x.patient.susCard||"Não informado")+'</p><div class="staff-person-actions"><button class="button button-primary" type="button" data-reception-checkin="'+x.id+'">Confirmar chegada</button>'+(canMarkNoShow?'<button class="button button-outline" type="button" data-reception-no-show="'+x.id+'">Registrar não comparecimento</button>':'')+'</div></article>';
  }).join(""):'<p class="muted">Não há agendamentos pendentes de chegada hoje.</p>';
  const items=q.queue||[];
  const completed=items.filter(x=>x.appointmentStatus==="COMPLETED"||x.status==="ATTENDED");
  const referred=items.filter(x=>x.status==="REFERRED"&&x.appointmentStatus!=="COMPLETED");
  const called=items.filter(x=>x.status==="CALLED"&&x.appointmentStatus!=="COMPLETED");
  const waiting=items.filter(x=>x.status==="WAITING"&&x.appointmentStatus!=="COMPLETED");
  const noShows=q.noShows||[];
  $("#reception-summary").innerHTML=[
   ["Aguardando",waiting.length,"waiting"],
   ["Chamados",called.length,"called"],
   ["Encaminhados",referred.length,"referred"],
   ["Atendidos",completed.length,"completed"],
   ["Não compareceram",noShows.length,"no-show"]
  ].map(([label,count,kind])=>'<div class="reception-stat reception-stat-'+kind+'"><span>'+label+'</span><strong>'+count+'</strong></div>').join("");
  const renderQueueItem=x=>{
   const isDone=x.appointmentStatus==="COMPLETED"||x.status==="ATTENDED";
   const isReferred=x.status==="REFERRED"&&!isDone;
   const isCalled=x.status==="CALLED";
   const status=isDone?"Atendido":isReferred?"Encaminhado ao profissional":isCalled?"Chamado":"Aguardando";
   const actions=isDone||isReferred?'':'<div class="staff-person-actions"><button class="button button-outline" type="button" data-reception-status="'+x.id+'" data-status="'+(isCalled?"WAITING":"CALLED")+'">'+(isCalled?"Voltar para fila":"Chamar paciente")+'</button>'+(isCalled?'<button class="button button-primary" type="button" data-reception-status="'+x.id+'" data-status="REFERRED">Encaminhar ao profissional</button>':'')+'</div>';
   return '<article class="appointment-row reception-queue-item"><div class="reception-queue-person"><b>Senha '+String(x.queueNumber).padStart(3,"0")+' · '+esc(x.patient.name)+'</b><span class="reception-status reception-status-'+(isDone?"completed":isReferred?"referred":isCalled?"called":"waiting")+'">'+status+'</span></div><p>'+new Date(x.startsAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+' · '+esc(x.doctor)+'</p>'+actions+'</article>';
  };
  const renderGroup=(title,list,empty)=>'<section class="reception-queue-group"><div class="reception-group-heading"><h4>'+title+'</h4><span>'+list.length+'</span></div><div class="staff-list">'+(list.length?list.map(renderQueueItem).join(""):'<p class="muted reception-empty">'+empty+'</p>')+'</div></section>';
  $("#reception-queue").innerHTML=
   renderGroup("Aguardando chamada",waiting,"Nenhum paciente aguardando.")+
   renderGroup("Chamados",called,"Nenhum paciente chamado no momento.")+
   renderGroup("Encaminhados ao profissional",referred,"Nenhum cidadão encaminhado.")+
   renderGroup("Atendimentos concluídos",completed,"Nenhum atendimento concluído hoje.")+
   (noShows.length?'<section class="reception-queue-group"><div class="reception-group-heading"><h4>Não comparecimentos</h4><span>'+noShows.length+'</span></div><div class="staff-list">'+noShows.map(x=>'<article class="appointment-row reception-queue-item"><div class="reception-queue-person"><b>'+esc(x.patient.name)+'</b><span class="reception-status reception-status-no-show">Não compareceu</span></div><p>'+new Date(x.startsAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+' · '+esc(x.doctor)+'</p></article>').join("")+'</div></section>':'');
  $("#reception-message").textContent="Atendimento atualizado.";
 }catch(e){$("#reception-message").textContent=e.message}
}

let acsDwellings=[];
function acsFillSelect(selector,items,placeholder,labelFn){const el=$(selector);if(!el)return;const old=el.value;el.innerHTML='<option value="">'+esc(placeholder)+'</option>'+items.map(x=>'<option value="'+x.id+'">'+esc(labelFn(x))+'</option>').join("");if(items.some(x=>x.id===old))el.value=old}
function acsHouseholds(){return acsDwellings.flatMap(d=>(d.households||[]).map(h=>({...h,dwelling:d})))}
async function loadAcsWorkspace(){
 const [dashboard,dwellingsData,visitsData]=await Promise.all([api("/api/acs/dashboard"),api("/api/acs/dwellings"),api("/api/acs/visits")]);
 acsDwellings=dwellingsData.dwellings||[];
 const a=dashboard.assignment,m=dashboard.metrics;
 $("#acs-assignment-title").textContent=a.microArea.code+" · "+a.microArea.name;
 $("#acs-assignment-subtitle").textContent=a.territory+" · "+a.unit.name+" · "+a.unit.municipality;
 $("#acs-metrics").innerHTML=[["Domicílios",m.dwellings],["Famílias",m.households],["Visitas no mês",m.visitsThisMonth],["Retornos pendentes",m.followUps]].map(([label,value])=>'<article class="reception-summary-card"><span>'+label+'</span><strong>'+value+'</strong></article>').join("");
 acsFillSelect("#acs-household-dwelling",acsDwellings.filter(d=>d.status==="ACTIVE"),"Selecione o domicílio",d=>d.addressLine);
 acsFillSelect("#acs-visit-dwelling",acsDwellings,"Selecione o domicílio",d=>d.addressLine);
 acsFillSelect("#acs-member-household",acsHouseholds(),"Selecione a família",h=>h.dwelling.addressLine+" · "+h.label);
 const visitDwelling=$("#acs-visit-dwelling").value;
 const visitsHouseholds=visitDwelling?acsDwellings.find(d=>d.id===visitDwelling)?.households||[]:[];
 acsFillSelect("#acs-visit-household",visitsHouseholds,"Visita ao domicílio",h=>h.label);
 $("#acs-dwelling-list").innerHTML=acsDwellings.length?acsDwellings.map(d=>{const statusLabels={ACTIVE:"Ativo",NOT_LOCATED:"Não localizado",VACANT:"Desocupado",MOVED:"Mudança de endereço"};return '<article class="appointment-row"><b>'+esc(d.addressLine)+'</b><p>'+esc(d.neighborhood||"Bairro não informado")+(d.referencePoint?" · Referência: "+esc(d.referencePoint):"")+'</p><p><b>Situação:</b> '+esc(statusLabels[d.status]||d.status)+' · '+((d.households||[]).length)+' família(s) · '+(d._count?.visits||0)+' visita(s)</p><div class="reception-toolbar"><label>Atualizar situação<select data-acs-dwelling-status="'+d.id+'"><option value="ACTIVE" '+(d.status==="ACTIVE"?"selected":"")+'>Ativo</option><option value="NOT_LOCATED" '+(d.status==="NOT_LOCATED"?"selected":"")+'>Não localizado</option><option value="VACANT" '+(d.status==="VACANT"?"selected":"")+'>Desocupado</option><option value="MOVED" '+(d.status==="MOVED"?"selected":"")+'>Mudança de endereço</option></select></label><button class="button button-outline button-small" type="button" data-acs-save-dwelling-status="'+d.id+'">Salvar situação</button></div>'+((d.households||[]).map(h=>'<div class="unit-doctor-row"><span><b>'+esc(h.label)+'</b> · '+(h.members||[]).length+' cidadão(s)'+((h.members||[]).length?'<small>'+h.members.map(m=>esc(m.patient.name)).join(", ")+'</small>':"")+'</span></div>').join(""))+'</article>'}).join(""):'<p class="muted">Nenhum domicílio cadastrado nesta microárea.</p>';
 const visits=visitsData.visits||[];
 $("#acs-visit-history").innerHTML=visits.length?visits.map(v=>'<article class="appointment-row"><b>'+esc(v.dwelling.addressLine)+'</b><p>'+new Date(v.visitedAt).toLocaleString("pt-BR")+' · '+({COMPLETED:"Realizada",NOT_HOME:"Morador ausente",REFUSED:"Recusada",RESCHEDULED:"Retorno necessário",ADDRESS_NOT_FOUND:"Endereço não localizado"}[v.status]||v.status)+'</p>'+(v.household?'<p>Família: '+esc(v.household.label)+'</p>':"")+(v.notes?'<p>'+esc(v.notes)+'</p>':"")+(v.followUpRequired?(v.followUpResolvedAt?'<p><b>Retorno:</b> Resolvido em '+new Date(v.followUpResolvedAt).toLocaleString("pt-BR")+'</p>':'<p><b>Retorno pendente:</b> '+(v.followUpAt?new Date(v.followUpAt).toLocaleDateString("pt-BR"):"Data não definida")+'</p><button class="button button-outline button-small" type="button" data-acs-resolve-followup="'+v.id+'">Marcar retorno como resolvido</button>'):"")+'</article>').join(""):'<p class="muted">Nenhuma visita registrada.</p>';
}
$("#acs-visit-history")?.addEventListener("click",async e=>{const b=e.target.closest("[data-acs-resolve-followup]");if(!b)return;b.disabled=true;try{const d=await api("/api/acs/visits/"+encodeURIComponent(b.dataset.acsResolveFollowup)+"/follow-up",{method:"PATCH"});toast(d.message);await loadAcsWorkspace()}catch(x){b.disabled=false;toast(x.message)}});
$("#acs-refresh")?.addEventListener("click",async()=>{try{await loadAcsWorkspace()}catch(e){toast(e.message)}});
$("#acs-dwelling-form")?.addEventListener("submit",async e=>{e.preventDefault();try{const d=await api("/api/acs/dwellings",{method:"POST",body:JSON.stringify({addressLine:$("#acs-dwelling-address").value,neighborhood:$("#acs-dwelling-neighborhood").value,referencePoint:$("#acs-dwelling-reference").value})});$("#acs-dwelling-message").textContent=d.message;e.target.reset();await loadAcsWorkspace()}catch(x){$("#acs-dwelling-message").textContent=x.message}});
$("#acs-dwelling-list")?.addEventListener("click",async e=>{const b=e.target.closest("[data-acs-save-dwelling-status]");if(!b)return;const id=b.dataset.acsSaveDwellingStatus,select=$('[data-acs-dwelling-status="'+id+'"]');if(!select)return;b.disabled=true;try{const d=await api("/api/acs/dwellings/"+encodeURIComponent(id)+"/status",{method:"PATCH",body:JSON.stringify({status:select.value})});toast(d.message);await loadAcsWorkspace()}catch(x){toast(x.message);b.disabled=false}});
$("#acs-household-form")?.addEventListener("submit",async e=>{e.preventDefault();try{const id=$("#acs-household-dwelling").value,d=await api("/api/acs/dwellings/"+id+"/households",{method:"POST",body:JSON.stringify({label:$("#acs-household-label").value})});$("#acs-household-message").textContent=d.message;e.target.reset();await loadAcsWorkspace()}catch(x){$("#acs-household-message").textContent=x.message}});
$("#acs-patient-search-form")?.addEventListener("submit",async e=>{e.preventDefault();try{const q=$("#acs-patient-query").value,d=await api("/api/acs/patients?q="+encodeURIComponent(q));$("#acs-patient-results").innerHTML=d.patients.length?d.patients.map(p=>'<article class="appointment-row"><b>'+esc(p.name)+'</b><p>Nascimento: '+(p.dateOfBirth?new Date(p.dateOfBirth).toLocaleDateString("pt-BR",{timeZone:"UTC"}):"Não informado")+' · CPF: '+esc(p.cpf||"Não informado")+' · CNS: '+esc(p.susCard||"Não informado")+'</p><p>'+esc(p.referenceUnit)+'</p><p class="muted">'+(p.withinTerritory?"Morador já vinculado à sua microárea.":"Correspondência exata no cadastro municipal. Confirme endereço e residência antes de encaminhar à recepção para atualização territorial.")+'</p><button class="button button-outline button-small" type="button" data-acs-select-patient="'+p.id+'" data-patient-name="'+esc(p.name)+'">Selecionar cidadão</button></article>').join(""):'<p class="muted">Nenhum cidadão encontrado. Para localizar alguém de outra área, informe o nome completo ou o CPF/CNS exato. Se não houver cadastro, encaminhe a informação à recepção para cadastro assistido.</p>'}catch(x){$("#acs-patient-results").textContent=x.message}});

$("#acs-patient-create-form")?.addEventListener("submit",async e=>{e.preventDefault();try{
 const d=await api("/api/acs/patients",{method:"POST",body:JSON.stringify({name:$("#acs-new-patient-name").value,dateOfBirth:$("#acs-new-patient-dob").value,cpf:$("#acs-new-patient-cpf").value,susCard:$("#acs-new-patient-sus").value})});
 $("#acs-patient-create-message").textContent=d.message;$("#acs-selected-patient-id").value=d.patient.id;$("#acs-selected-patient-name").value=d.patient.name;$("#acs-member-message").textContent="Novo cadastro selecionado. Escolha a família para concluir o vínculo.";
 e.target.reset();$("#acs-patient-results").innerHTML='<article class="appointment-row"><b>'+esc(d.patient.name)+'</b><p>Situação cadastral: pendente de complementação</p></article>';
 }catch(x){const duplicates=x.details?.possibleDuplicates||[];if(duplicates.length){$("#acs-patient-create-message").textContent=x.message+" Selecione o registro correto abaixo.";$("#acs-patient-results").innerHTML=duplicates.map(p=>'<article class="appointment-row"><b>'+esc(p.name)+'</b><p>CPF: '+esc(p.cpf||"Não informado")+' · CNS: '+esc(p.susCard||"Não informado")+' · Unidade: '+esc(p.referenceUnit)+'</p><button class="button button-outline button-small" type="button" data-acs-select-patient="'+p.id+'" data-patient-name="'+esc(p.name)+'">Selecionar cadastro existente</button></article>').join("")}else $("#acs-patient-create-message").textContent=x.message}});

$("#acs-patient-results")?.addEventListener("click",e=>{const b=e.target.closest("[data-acs-select-patient]");if(!b)return;$("#acs-selected-patient-id").value=b.dataset.acsSelectPatient;$("#acs-selected-patient-name").value=b.dataset.patientName;$("#acs-member-message").textContent="Cidadão selecionado. Escolha a família e confirme o vínculo."});
$("#acs-member-form")?.addEventListener("submit",async e=>{e.preventDefault();try{const householdId=$("#acs-member-household").value,patientId=$("#acs-selected-patient-id").value;if(!patientId)throw Error("Pesquise e selecione um cidadão primeiro.");const d=await api("/api/acs/households/"+householdId+"/members",{method:"POST",body:JSON.stringify({patientId,relationship:$("#acs-member-relationship").value,isHead:$("#acs-member-head").checked})});$("#acs-member-message").textContent=d.message;$("#acs-selected-patient-id").value="";$("#acs-selected-patient-name").value="";$("#acs-member-relationship").value="";$("#acs-member-head").checked=false;await loadAcsWorkspace()}catch(x){$("#acs-member-message").textContent=x.message}});
$("#acs-visit-dwelling")?.addEventListener("change",()=>{const id=$("#acs-visit-dwelling").value,households=acsDwellings.find(d=>d.id===id)?.households||[];acsFillSelect("#acs-visit-household",households,"Visita ao domicílio",h=>h.label)});
$("#acs-followup-required")?.addEventListener("change",()=>{$("#acs-followup-date-wrap").hidden=!$("#acs-followup-required").checked;$("#acs-followup-date").required=$("#acs-followup-required").checked});
$("#acs-visit-form")?.addEventListener("submit",async e=>{e.preventDefault();try{const d=await api("/api/acs/visits",{method:"POST",body:JSON.stringify({dwellingId:$("#acs-visit-dwelling").value,householdId:$("#acs-visit-household").value||null,status:$("#acs-visit-status").value,notes:$("#acs-visit-notes").value,followUpRequired:$("#acs-followup-required").checked,followUpAt:$("#acs-followup-date").value||null})});$("#acs-visit-message").textContent=d.message;e.target.reset();$("#acs-followup-date-wrap").hidden=true;$("#acs-followup-date").required=false;await loadAcsWorkspace()}catch(x){$("#acs-visit-message").textContent=x.message}});

async function init(){try{const d=await api("/api/auth/me");currentUser=d.user;setAppLoadingRole(currentUser.role);if(currentUser.role==="PATIENT"){location.replace("/");return}$("#staff-identity").textContent=currentUser.name+" · "+currentUser.role;$("#staff-title").textContent="Olá, "+currentUser.name.split(" ")[0];$("#staff-description").textContent="Gerencie as tarefas autorizadas para seu perfil.";
if(currentUser.role==="DOCTOR"){$("#doctor-area").hidden=false;await loadDoctorAppointments()}
if(currentUser.role==="ADMIN"){
 $("#admin-area").hidden=false;
 if(!currentUser.twoFactorOn){
  $("#staff-select").innerHTML='<option value="'+currentUser.id+'">Minha conta administradora</option>';
  document.querySelectorAll(".admin-view").forEach(v=>v.hidden=true);$("#admin-view-security").hidden=false;$("#admin-sidebar").hidden=true;$("#admin-menu-toggle").hidden=true;
  $("#twofa-message").textContent="Antes de administrar o sistema, ative o segundo fator da sua própria conta.";
 }else{
  await Promise.all([loadStaff(),loadDoctors(),loadAdminAppointments(),loadUnits(),loadPeriods(),loadCampaigns()]);loadPeriodDoctors();showAdminView("overview");document.body.classList.add("is-admin-layout");setupAdminUserCard();$("#vaccine-area").hidden=false;
 }
}
if(currentUser.role==="NURSE"){$("#vaccine-area").hidden=false;$("#admin-view-vaccines").hidden=false;await loadCampaigns()}
if(["RECEPTIONIST","PHARMACIST","COORDINATOR","ACS"].includes(currentUser.role)){const area=$("#professional-area");if(area){area.hidden=false;$("#professional-area-title").textContent=({RECEPTIONIST:"Área da recepção",PHARMACIST:"Área da farmácia",COORDINATOR:"Coordenação da unidade",ACS:"Área do agente comunitário de saúde"})[currentUser.role];$("#professional-area-description").textContent=currentUser.role==="ACS"?"Acompanhe sua microárea, organize domicílios e famílias e registre visitas.":"Acesso limitado às unidades vinculadas ao seu perfil."}if(currentUser.role==="RECEPTIONIST"){await loadReceptionUnits();$("#reception-tools").hidden=false}if(currentUser.role==="ACS"){$("#acs-workspace").hidden=false;try{await loadAcsWorkspace()}catch(e){$("#acs-assignment-subtitle").textContent=e.message;$("#acs-metrics").innerHTML='<p class="muted">Verifique com a administração se sua microárea está ativa e atribuída.</p>'}}}
if(currentUser.role==="ADMIN"&&currentUser.twoFactorOn)$("#vaccine-area").hidden=false;
}catch{location.replace("/?login=required")}finally{finishAppLoading()}}
function showAdminView(target){document.querySelectorAll("#admin-area .admin-view, #admin-view-vaccines").forEach(v=>v.hidden=v.id!=="admin-view-"+target);if(target==="units")setTimeout(()=>{ensureUnitMap();if(unitMap)unitMap.invalidateSize()},80);document.querySelectorAll("[data-admin-target]").forEach(a=>{const active=a.dataset.adminTarget===target;a.classList.toggle("active",active);if(active)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")});if(target==="periods")loadPeriodDoctors();if(target==="vaccines")loadCampaigns()}
const adminMenuToggle=$("#admin-menu-toggle"),adminSidebar=$("#admin-sidebar"),adminBackdrop=$("#admin-menu-backdrop");
function closeAdminMenu({restoreFocus=true}={}){const wasOpen=adminSidebar?.classList.contains("open");adminSidebar?.classList.remove("open");adminBackdrop?.classList.remove("show");if(adminBackdrop)adminBackdrop.hidden=true;adminMenuToggle?.setAttribute("aria-expanded","false");if(adminMenuToggle){adminMenuToggle.innerHTML='<span aria-hidden="true">☰</span><span class="admin-menu-label">Menu</span>';adminMenuToggle.setAttribute("aria-label","Abrir menu administrativo");if(restoreFocus&&wasOpen)adminMenuToggle.focus()}}
if(adminMenuToggle&&adminSidebar){adminMenuToggle.onclick=()=>{const open=!adminSidebar.classList.contains("open");if(open){adminSidebar.classList.add("open");adminBackdrop.hidden=false;requestAnimationFrame(()=>{adminBackdrop.classList.add("show");adminSidebar.querySelector("[data-admin-target]")?.focus()});adminMenuToggle.setAttribute("aria-expanded","true");adminMenuToggle.innerHTML='<span aria-hidden="true">×</span><span class="admin-menu-label">Fechar</span>';adminMenuToggle.setAttribute("aria-label","Fechar menu administrativo")}else closeAdminMenu()};adminBackdrop.onclick=()=>closeAdminMenu();adminSidebar.querySelectorAll("[data-admin-target]").forEach(link=>link.addEventListener("click",e=>{e.preventDefault();showAdminView(link.dataset.adminTarget);closeAdminMenu({restoreFocus:false});history.replaceState(null,"",link.getAttribute("href"))}));document.addEventListener("keydown",e=>{if(!adminSidebar.classList.contains("open"))return;if(e.key==="Escape"){e.preventDefault();closeAdminMenu();return}if(e.key==="Tab"){const focusable=[...adminSidebar.querySelectorAll('a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el=>el.getClientRects().length);if(!focusable.length)return;const first=focusable[0],last=focusable[focusable.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}})}
$("#logout").onclick=async()=>{try{await api("/api/auth/logout",{method:"POST"})}finally{location.replace("/")}};
async function loadDoctorAppointments(){const d=await api("/api/appointments");$("#doctor-appointments").innerHTML=d.appointments.length?d.appointments.map(a=>'<article class="appointment-row"><b>'+esc(a.patient?.name||"Paciente")+'</b><p>'+new Date(a.startsAt).toLocaleString("pt-BR")+' · '+esc(a.specialty)+' · '+esc(a.unit)+'</p><p>CPF: '+esc(a.patient?.cpf||"—")+' · Cartão SUS: '+esc(a.patient?.susCard||"—")+'</p><p>Telefone: '+esc(a.patient?.phone||"—")+' · Status: '+esc(a.status)+'</p></article>').join(""):"<p>Nenhum atendimento vinculado à sua agenda.</p>"}
async function loadAdminAppointments(){const d=await api("/api/appointments");$("#admin-appointments").innerHTML=d.appointments.map(a=>'<article class="appointment-row"><b>'+esc(a.patient?.name||"Paciente")+'</b><p>'+new Date(a.startsAt).toLocaleString("pt-BR")+' · '+esc(a.doctor)+' · '+esc(a.unit)+'</p><p>CPF: '+esc(a.patient?.cpf||"—")+' · Status: '+esc(a.status)+'</p></article>').join("")||"<p>Nenhum agendamento cadastrado.</p>"}
async function loadStaff(){const d=await api("/api/admin/staff");adminStaff=d.staff;if($("#acs-assignment-user"))$("#acs-assignment-user").innerHTML='<option value="">Selecione um ACS</option>'+adminStaff.filter(x=>x.role==="ACS"&&x.active).map(x=>'<option value="'+x.id+'">'+esc(x.name)+'</option>').join("");$("#staff-select").innerHTML='<option value="">Selecione</option>'+d.staff.map(x=>'<option value="'+x.id+'">'+esc(x.name)+' · '+esc(x.role)+' · 2FA: '+(x.twoFactorOn?"ativo":"pendente")+'</option>').join("");renderStaffControls();if($("#assignment-staff"))$("#assignment-staff").innerHTML='<option value="">Selecione um profissional</option>'+adminStaff.filter(x=>["NURSE","RECEPTIONIST","PHARMACIST","COORDINATOR"].includes(x.role)&&x.active).map(x=>'<option value="'+x.id+'">'+esc(x.name)+' · '+esc(x.role)+'</option>').join("")}
function renderStaffControls(){const list=$("#staff-list"),people=adminStaff.filter(x=>["DOCTOR","NURSE","RECEPTIONIST","PHARMACIST","COORDINATOR","ACS"].includes(x.role));list.innerHTML=people.length?people.map(x=>'<article class="appointment-row staff-person-card"><div class="staff-person-info"><b>'+esc(x.name)+'</b><p><span class="staff-role-tag">'+(({DOCTOR:"Médico",NURSE:"Enfermeiro(a)",RECEPTIONIST:"Recepcionista",PHARMACIST:"Farmacêutico(a)",COORDINATOR:"Coordenador(a)",ACS:"Agente Comunitário de Saúde"}[x.role])||"Profissional")+'</span><span class="staff-status-tag '+(x.active?"is-active":"is-inactive")+'">'+(x.active?"Acesso ativo":"Acesso desativado")+'</span><span class="staff-2fa-tag">2FA: '+(x.twoFactorOn?"Ativo":"Pendente")+'</span></p>'+(x.role==="DOCTOR"?'<p><b>Especialidades:</b> '+(x.doctorSpecialties?.length?x.doctorSpecialties.map(s=>esc(s.name)+(s.isPrimary?' (principal)':'')).join(" · "):'Não cadastradas')+'</p>':'')+'</div><div class="staff-person-actions">'+(x.role==="DOCTOR"?'<button class="button button-outline" type="button" data-staff-specialties="'+x.id+'">Editar especialidades</button>':'')+'<button class="button '+(x.active?"button-outline":"button-primary")+'" type="button" data-staff-toggle="'+x.id+'" data-active="'+x.active+'">'+(x.active?"Desativar acesso":"Reativar acesso")+'</button></div></article>').join(""):'<p class="muted">Nenhum profissional cadastrado.</p>';list.querySelectorAll("[data-staff-specialties]").forEach(button=>button.onclick=async()=>{const person=adminStaff.find(x=>x.id===button.dataset.staffSpecialties);if(!person)return;const current=(person.doctorSpecialties||[]).map(s=>s.name).join(", ");const value=prompt("Informe as especialidades de "+person.name+", separadas por vírgula. A primeira será a principal.",current);if(value===null)return;const specialties=value.split(",").map(x=>x.trim()).filter(Boolean);try{const result=await api("/api/admin/staff/"+person.id+"/specialties",{method:"PATCH",body:JSON.stringify({specialties})});toast(result.message);await Promise.all([loadStaff(),loadDoctors()])}catch(error){toast(error.message)}});list.querySelectorAll("[data-staff-toggle]").forEach(button=>button.onclick=async()=>{const activating=button.dataset.active!=="true",person=adminStaff.find(x=>x.id===button.dataset.staffToggle),action=activating?"reativar":"desativar";if(!confirm("Deseja "+action+" "+(person?.name||"este profissional")+"? "+(activating?"Confira a agenda antes de publicar novos horários.":"Novos agendamentos serão bloqueados. Consultas já marcadas e histórico serão preservados.")))return;try{const result=await api("/api/admin/staff/"+button.dataset.staffToggle+"/status",{method:"PATCH",body:JSON.stringify({active:activating})});toast(result.message);await Promise.all([loadStaff(),loadDoctors(),loadUnits()])}catch(error){toast(error.message)}})}
async function loadDoctors(){const d=await api("/api/admin/staff");adminDoctors=d.staff.filter(x=>x.role==="DOCTOR"&&x.active);$("#assignment-doctor").innerHTML='<option value="">Selecione um médico</option>'+adminDoctors.map(x=>'<option value="'+x.id+'">'+esc(x.name)+'</option>').join("");loadPeriodDoctors();}
function loadPeriodDoctors(){const unit=adminUnits.find(x=>x.id===$("#period-unit").value);const ids=new Set((unit?.doctors||[]).map(x=>x.id));const doctors=adminDoctors.filter(x=>ids.has(x.id));$("#period-doctor").innerHTML=doctors.length?'<option value="">Selecione um médico</option>'+doctors.map(x=>'<option value="'+x.id+'">'+esc(x.name)+'</option>').join(""):'<option value="">Nenhum médico vinculado à unidade</option>';loadPeriodSpecialties()}
function loadPeriodSpecialties(){const doctor=adminDoctors.find(x=>x.id===$("#period-doctor").value);const specialties=doctor?.doctorSpecialties||[];$("#period-specialty").innerHTML=specialties.length?'<option value="">Selecione a especialidade atendida</option>'+specialties.map(x=>'<option value="'+esc(x.name)+'">'+esc(x.name)+(x.isPrimary?' · principal':'')+'</option>').join(""):'<option value="">Cadastre especialidades para este médico</option>';$("#period-specialty").disabled=!specialties.length}
function unitCalendarSummary(unit){
 const days={1:"Seg",2:"Ter",3:"Qua",4:"Qui",5:"Sex",6:"Sáb",0:"Dom"};
 const hours=unit.operatingHours||[];
 const details=hours.slice(0,4).map(h=>days[h.weekday]+" "+(h.period==="MORNING"?"manhã":"tarde")+" "+h.startsAtTime+"–"+h.endsAtTime).join(" · ")+(hours.length>4?" · +"+(hours.length-4)+" períodos":"");
 const today=new Date().toLocaleDateString("en-CA",{timeZone:"America/Sao_Paulo"});
 const todayClosure=(unit.closures||[]).find(x=>new Date(x.date).toISOString().slice(0,10)===today);
 const nextClosure=(unit.closures||[])[0];
 const status=!unit.active?"Inativa / em preparação":!hours.length?"Sem expediente configurado":todayClosure?"Fechada hoje":!unit.doctors.length?"Sem médico vinculado":"Funcionamento configurado";
 const closureNote=todayClosure?"Fechamento hoje: "+todayClosure.reason:nextClosure?"Próximo fechamento: "+new Date(nextClosure.date).toLocaleDateString("pt-BR",{timeZone:"UTC"})+" · "+nextClosure.reason:"";
 return '<p><b>Situação operacional:</b> '+esc(status)+'</p><p><b>Expediente:</b> '+esc(details||"Não configurado")+'</p>'+(closureNote?'<p><b>Calendário:</b> '+esc(closureNote)+'</p>':"");
}
async function loadUnits(){const d=await api("/api/admin/units");adminUnits=d.units;if($("#acs-transfer-unit")){const previousTransferUnit=$("#acs-transfer-unit").value;$("#acs-transfer-unit").innerHTML='<option value="">Selecione uma unidade</option>'+adminUnits.map(u=>'<option value="'+u.id+'">'+esc(u.name)+' · '+esc(u.municipality)+'</option>').join("");if(adminUnits.some(u=>u.id===previousTransferUnit))$("#acs-transfer-unit").value=previousTransferUnit;}if($("#acs-territory-unit"))$("#acs-territory-unit").innerHTML='<option value="">Selecione a unidade ativa</option>'+adminUnits.filter(u=>u.active).map(u=>'<option value="'+u.id+'">'+esc(u.name)+' · '+esc(u.municipality)+'</option>').join("");if($("#acs-territory-unit")&&adminUnits.some(u=>u.id===$("#acs-territory-unit").value))loadAcsTerritories();if($("#new-unit"))$("#new-unit").innerHTML="<option value=\"\">Selecione a unidade</option>"+adminUnits.filter(u=>u.active).map(u=>"<option value=\""+u.id+"\">"+esc(u.name)+" · "+esc(u.municipality)+"</option>").join("");if($("#assignment-unit"))$("#assignment-unit").innerHTML='<option value="">Selecione uma unidade</option>'+adminUnits.map(u=>'<option value="'+u.id+'">'+esc(u.name)+' · '+esc(u.municipality)+'</option>').join("");if($("#assignment-staff"))$("#assignment-staff").innerHTML='<option value="">Selecione um profissional</option>'+adminStaff.filter(x=>["NURSE","RECEPTIONIST","PHARMACIST","COORDINATOR"].includes(x.role)&&x.active).map(x=>'<option value="'+x.id+'">'+esc(x.name)+' · '+esc(x.role)+'</option>').join("");$("#unit-list").innerHTML=adminUnits.length?adminUnits.map(u=>'<article class="appointment-row unit-admin-card"><div class="unit-admin-heading"><b>'+esc(u.name)+'</b><span class="staff-status-tag '+(u.active?'is-active':'is-inactive')+'">'+(u.active?'Disponível':'Inativa / em preparação')+'</span></div><p>'+esc(u.address)+' · '+esc(u.municipality)+'</p><p>Telefone: '+esc(u.phone||"Não informado")+' · Abrangência: '+esc(u.coverageArea||"Não definida")+'</p>'+unitCalendarSummary(u)+'<div class="unit-doctors-section"><b>Equipe vinculada</b><div class="unit-doctor-list">'+(u.staffMembers?.length?u.staffMembers.map(x=>'<div class="unit-doctor-row"><span class="unit-doctor-name">'+esc(x.user.name)+' · '+esc(x.user.role)+(x.user.active?"":" · inativo")+(x.user.twoFactorOn?" · 2FA ativo":" · 2FA pendente")+'</span><button class="button button-outline button-small" type="button" data-unassign-staff="'+u.id+'" data-unassign-user="'+x.user.id+'">Remover</button></div>').join(""):"<p class=\'muted\'>Nenhum profissional vinculado.</p>")+'</div></div><p><b>Localização:</b> '+(u.latitude!=null&&u.longitude!=null?u.latitude.toFixed(5)+', '+u.longitude.toFixed(5):'Não cadastrada')+'</p><button class="button button-outline" type="button" data-unit-edit-location="'+u.id+'">Editar dados/localização</button><div class="unit-doctors-section"><b>Médicos vinculados</b><div class="unit-doctor-list">'+(u.doctors.length?u.doctors.map(x=>'<div class="unit-doctor-row"><span class="unit-doctor-name">'+esc(x.name)+(x.active===false?' · profissional inativo':'')+'</span><button class="button button-outline button-small" type="button" data-unassign-unit="'+u.id+'" data-unassign-doctor="'+x.id+'">Remover desta unidade</button></div>').join(""):"<p class='muted'>Nenhum médico vinculado.</p>")+'</div></div><div class="unit-admin-actions"><button class="button '+(u.active?'button-outline':'button-primary')+'" type="button" data-unit-toggle="'+u.id+'" data-active="'+u.active+'">'+(u.active?'Desativar unidade':'Ativar unidade')+'</button></div></article>').join(""):"<p class='muted'>Nenhuma unidade cadastrada.</p>";const unitOptions='<option value="">Selecione uma unidade</option>'+adminUnits.map(u=>'<option value="'+u.id+'">'+esc(u.name)+' — '+esc(u.municipality)+'</option>').join("");$("#assignment-unit").innerHTML=unitOptions;$("#period-unit").innerHTML='<option value="">Selecione uma unidade ativa</option>'+adminUnits.filter(u=>u.active).map(u=>'<option value="'+u.id+'">'+esc(u.name)+' — '+esc(u.municipality)+'</option>').join("")+adminUnits.filter(u=>!u.active).map(u=>'<option value="" disabled>'+esc(u.name)+' — inativa (ative em Unidades)</option>').join("");loadPeriodDoctors();
const hourUnitValue=$("#unit-hours-unit").value,closureUnitValue=$("#closure-unit").value,closureMunicipalityValue=$("#closure-municipality").value;
$("#unit-hours-unit").innerHTML='<option value="">Selecione uma unidade</option>'+adminUnits.map(u=>'<option value="'+u.id+'">'+esc(u.name)+' — '+esc(u.municipality)+'</option>').join("");
$("#closure-unit").innerHTML='<option value="">Selecione uma unidade</option>'+adminUnits.map(u=>'<option value="'+u.id+'">'+esc(u.name)+' — '+esc(u.municipality)+'</option>').join("");
const municipalities=[...new Set(adminUnits.map(u=>u.municipality).filter(Boolean))].sort();
$("#closure-municipality").innerHTML='<option value="">Selecione o município</option>'+municipalities.map(m=>'<option value="'+esc(m)+'">'+esc(m)+'</option>').join("");
if(adminUnits.some(u=>u.id===hourUnitValue))$("#unit-hours-unit").value=hourUnitValue;else if(adminUnits.length)$("#unit-hours-unit").value=adminUnits[0].id;
if(adminUnits.some(u=>u.id===closureUnitValue))$("#closure-unit").value=closureUnitValue;
if(municipalities.includes(closureMunicipalityValue))$("#closure-municipality").value=closureMunicipalityValue;
if($("#unit-hours-unit").value)loadUnitHours();
loadClosures();
$("#unit-list").querySelectorAll("[data-unit-toggle]").forEach(b=>b.onclick=async()=>{const activating=b.dataset.active!=="true",unit=adminUnits.find(x=>x.id===b.dataset.unitToggle);if(!confirm("Deseja "+(activating?"ativar ":"desativar ")+(unit?.name||"esta unidade")+"? "+(activating?"Confira os dados e os vínculos antes de disponibilizar a unidade.":"Novos agendamentos serão bloqueados. Consultas já marcadas e histórico serão preservados.")))return;try{const result=await api("/api/admin/units/"+b.dataset.unitToggle,{method:"PATCH",body:JSON.stringify({active:activating})});toast(result.message);await loadUnits()}catch(e){toast(e.message)}});$("#unit-list").querySelectorAll("[data-unassign-unit]").forEach(b=>b.onclick=async()=>{const unit=adminUnits.find(x=>x.id===b.dataset.unassignUnit),doctor=unit?.doctors.find(x=>x.id===b.dataset.unassignDoctor);if(!confirm("Remover "+(doctor?.name||"este médico")+" apenas da unidade "+(unit?.name||"selecionada")+"? As consultas já marcadas serão preservadas."))return;try{const result=await api("/api/admin/units/"+b.dataset.unassignUnit+"/doctors/"+b.dataset.unassignDoctor,{method:"DELETE"});toast(result.message);await loadUnits()}catch(e){toast(e.message)}})}

const weekdayLabels=[[1,"Segunda-feira"],[2,"Terça-feira"],[3,"Quarta-feira"],[4,"Quinta-feira"],[5,"Sexta-feira"],[6,"Sábado"],[0,"Domingo"]];
function renderUnitHours(hours){
 const byKey=new Map(hours.map(h=>[h.weekday+"-"+h.period,h]));
 const periods=[{key:"MORNING",label:"Manhã",start:"07:00",end:"12:00"},{key:"AFTERNOON",label:"Tarde",start:"13:00",end:"17:00"}];
 $("#unit-hours-grid").innerHTML=weekdayLabels.map(([day,label])=>'<fieldset class="unit-hours-day"><legend>'+label+'</legend>'+periods.map(p=>{const h=byKey.get(day+"-"+p.key),enabledDefault=day>=1&&day<=5;return '<div class="unit-hour-row" data-weekday="'+day+'" data-period="'+p.key+'"><label class="unit-hour-enabled"><input type="checkbox" data-active '+(h?(h.active?'checked':''):(enabledDefault?'checked':''))+'> '+p.label+'</label><label>Início<input type="time" data-start value="'+(h?.startsAtTime||p.start)+'" required></label><label>Fim<input type="time" data-end value="'+(h?.endsAtTime||p.end)+'" required></label></div>'}).join("")+'</fieldset>').join("");
}
async function loadUnitHours(){
 const id=$("#unit-hours-unit").value;if(!id){$("#unit-hours-grid").innerHTML="";return}
 $("#unit-hours-message").textContent="Carregando funcionamento...";
 try{const d=await api("/api/admin/units/"+id+"/operating-hours");renderUnitHours(d.hours);$("#unit-hours-message").textContent="Configure cada dia de forma independente. Sábado e domingo começam desativados e só serão oferecidos quando você os habilitar e salvar."}
 catch(e){$("#unit-hours-message").textContent=e.message}
}
async function loadClosures(){
 const list=$("#closure-list");if(!list)return;
 try{const d=await api("/api/admin/closures");list.innerHTML=d.closures.length?d.closures.map(x=>'<article class="appointment-row unit-closure-card"><div><b>'+new Date(x.date).toLocaleDateString("pt-BR",{timeZone:"UTC"})+' · '+esc(x.reason)+'</b><p>'+(x.healthUnit?esc(x.healthUnit.name)+' — '+esc(x.healthUnit.municipality):x.municipality?'Município: '+esc(x.municipality):'Todas as unidades')+'</p></div><button class="button button-outline button-small" type="button" data-closure-delete="'+x.id+'">Remover fechamento</button></article>').join(""):"<p class='muted'>Nenhum fechamento futuro cadastrado.</p>";}
 catch(e){list.innerHTML='<p class="form-error">'+esc(e.message)+'</p>'}
}
$("#unit-hours-unit").addEventListener("change",loadUnitHours);
$("#unit-hours-form").onsubmit=async e=>{
 e.preventDefault();const unitId=$("#unit-hours-unit").value;if(!unitId)return;
 try{const hours=[...$("#unit-hours-grid").querySelectorAll(".unit-hour-row")].map(row=>({weekday:Number(row.dataset.weekday),period:row.dataset.period,active:row.querySelector("[data-active]").checked,startsAtTime:row.querySelector("[data-start]").value,endsAtTime:row.querySelector("[data-end]").value}));
 const d=await api("/api/admin/units/"+unitId+"/operating-hours",{method:"PUT",body:JSON.stringify({hours})});$("#unit-hours-message").textContent=d.message;await loadUnitHours();}
 catch(x){$("#unit-hours-message").textContent=x.message}
};
$("#closure-scope").addEventListener("change",()=>{const scope=$("#closure-scope").value;$("#closure-municipality-wrap").hidden=scope!=="MUNICIPALITY";$("#closure-unit-wrap").hidden=scope!=="UNIT"});
$("#closure-date").min=new Date().toLocaleDateString("en-CA");
$("#closure-form").onsubmit=async e=>{
 e.preventDefault();const scope=$("#closure-scope").value,body={date:$("#closure-date").value,reason:$("#closure-reason").value.trim()};
 if(scope==="UNIT"){if(!$("#closure-unit").value){$("#closure-message").textContent="Selecione a unidade.";return}body.healthUnitId=$("#closure-unit").value}
 if(scope==="MUNICIPALITY"){if(!$("#closure-municipality").value){$("#closure-message").textContent="Selecione o município.";return}body.municipality=$("#closure-municipality").value}
 try{const d=await api("/api/admin/closures",{method:"POST",body:JSON.stringify(body)});$("#closure-message").textContent=d.message;e.target.reset();$("#closure-municipality-wrap").hidden=true;$("#closure-unit-wrap").hidden=true;await loadClosures();}
 catch(x){$("#closure-message").textContent=x.message}
};
$("#closure-list").addEventListener("click",async e=>{const b=e.target.closest("[data-closure-delete]");if(!b)return;if(!confirm("Remover este fechamento? Os períodos não serão reativados automaticamente."))return;try{const d=await api("/api/admin/closures/"+b.dataset.closureDelete,{method:"DELETE"});$("#closure-message").textContent=d.message;await loadClosures()}catch(x){$("#closure-message").textContent=x.message}});
$("#unit-assignment-form").onsubmit=async e=>{e.preventDefault();$("#unit-assignment-message").textContent="";try{const unitId=$("#assignment-unit").value,doctorId=$("#assignment-doctor").value;if(!unitId||!doctorId)throw Error("Selecione a unidade e o médico.");const d=await api("/api/admin/units/"+unitId+"/doctors",{method:"POST",body:JSON.stringify({doctorId})});$("#unit-assignment-message").textContent=d.message;await loadUnits()}catch(x){$("#unit-assignment-message").textContent=x.message}};
$("#period-unit").addEventListener("change",loadPeriodDoctors);
$("#period-doctor").addEventListener("change",loadPeriodSpecialties);
$("#new-role").addEventListener("change",()=>{const role=$("#new-role").value,isDoctor=role==="DOCTOR",needsUnit=["RECEPTIONIST","ACS"].includes(role);$("#new-specialties-wrap").hidden=!isDoctor;$("#new-specialties").required=isDoctor;$("#new-unit-wrap").hidden=!needsUnit;$("#new-unit").required=needsUnit;});
$("#unit-list").addEventListener("click",e=>{const b=e.target.closest("[data-unit-edit-location]");if(!b)return;const u=adminUnits.find(x=>x.id===b.dataset.unitEditLocation);if(!u)return;$("#unit-latitude").value=u.latitude??"";$("#unit-longitude").value=u.longitude??"";ensureUnitMap();if(u.latitude!=null&&u.longitude!=null)setUnitCoordinates(u.latitude,u.longitude);else if(unitMarker){unitMap.removeLayer(unitMarker);unitMarker=null;}$("#unit-name").value=u.name;$("#unit-address").value=u.address;$("#unit-phone").value=u.phone||"";$("#unit-municipality").value=u.municipality;$("#unit-coverage").value=u.coverageArea||"";$("#unit-message").textContent="Editando "+u.name+". Atualize os dados e toque em Salvar alterações.";$("#unit-map-status").textContent=u.latitude!=null&&u.longitude!=null?"Localização atual carregada. Arraste o marcador ou toque no mapa para corrigir.":"Esta unidade ainda não tem um ponto no mapa. Busque o endereço para marcar.";$("#unit-form").dataset.editId=u.id;$("#unit-form-submit").textContent="Salvar alterações";$("#unit-form-cancel").hidden=false;$("#unit-form").scrollIntoView({behavior:"smooth",block:"start"})});
$("#unit-form-cancel").onclick=()=>{$("#unit-form").reset();if(unitMarker&&unitMap){unitMap.removeLayer(unitMarker);unitMarker=null;}$("#unit-map-status").textContent="Digite o endereço completo e toque em “Localizar endereço no mapa”.";delete $("#unit-form").dataset.editId;$("#unit-form-submit").textContent="Cadastrar unidade";$("#unit-form-cancel").hidden=true;$("#unit-message").textContent="Edição cancelada."};

$("#unit-form").onsubmit=async e=>{e.preventDefault();$("#unit-message").textContent="";try{const editId=e.target.dataset.editId,body={name:$("#unit-name").value,address:$("#unit-address").value,phone:$("#unit-phone").value,municipality:$("#unit-municipality").value,coverageArea:$("#unit-coverage").value,latitude:$("#unit-latitude").value===""?null:Number($("#unit-latitude").value),longitude:$("#unit-longitude").value===""?null:Number($("#unit-longitude").value)};const d=await api(editId?"/api/admin/units/"+editId:"/api/admin/units",{method:editId?"PATCH":"POST",body:JSON.stringify(body)});$("#unit-message").textContent=editId?"Unidade atualizada.":d.message;$("#unit-map-status").textContent="Unidade salva. Para cadastrar outra, informe o endereço e localize no mapa.";if(unitMarker&&unitMap){unitMap.removeLayer(unitMarker);unitMarker=null;}e.target.reset();delete e.target.dataset.editId;$("#unit-form-submit").textContent="Cadastrar unidade";$("#unit-form-cancel").hidden=true;await loadUnits()}catch(x){$("#unit-message").textContent=x.message}};

async function loadAcsTerritories(){const unitId=$("#acs-territory-unit")?.value;if(!unitId)return;try{const d=await api("/api/admin/acs/territories?unitId="+encodeURIComponent(unitId));const territories=d.territories||[];$("#acs-microarea-territory").innerHTML='<option value="">Selecione um território</option>'+territories.filter(t=>t.active).map(t=>'<option value="'+t.id+'">'+esc(t.name)+'</option>').join("");const areas=territories.flatMap(t=>(t.microAreas||[]).filter(a=>a.active).map(a=>({id:a.id,label:t.name+" · "+a.code+" — "+a.name})));$("#acs-assignment-area").innerHTML='<option value="">Selecione uma microárea</option>'+areas.map(a=>'<option value="'+a.id+'">'+esc(a.label)+'</option>').join("");$("#acs-territory-list").innerHTML=territories.length?territories.map(t=>'<article class="appointment-row"><b>'+esc(t.name)+'</b><p>'+esc(t.description||"Sem descrição")+(t.active?"":" · Inativo")+'</p>'+(t.microAreas||[]).map(a=>'<div class="unit-doctor-row"><span>'+esc(a.code)+' — '+esc(a.name)+(a.active?"":" · Inativa")+' · '+((a.assignments||[]).map(x=>esc(x.user.name)).join(", ")||"Sem ACS atribuído")+'</span>'+((a.assignments||[]).map(x=>'<button type="button" class="button button-outline button-small" data-acs-end-assignment="'+x.id+'">Encerrar atribuição</button>').join(""))+'</div>').join("")+'</article>').join(""):"<p class='muted'>Nenhum território cadastrado nesta unidade.</p>"}catch(e){$("#acs-territory-list").textContent=e.message}}
$("#acs-territory-unit")?.addEventListener("change",loadAcsTerritories);

async function loadAcsTransferDwellings(){
 const unitId=$("#acs-transfer-unit")?.value,container=$("#acs-transfer-dwellings");
 if(!unitId||!container)return;
 container.innerHTML='<p class="muted">Carregando domicílios...</p>';
 try{
  const d=await api("/api/admin/acs/dwellings?unitId="+encodeURIComponent(unitId));
  const destinations=d.destinations||[];
  container.innerHTML=(d.dwellings||[]).length?d.dwellings.map(dw=>{
   const current=dw.microArea;
   const options=destinations.filter(a=>a.id!==current.id).map(a=>'<option value="'+a.id+'">'+esc(a.territory.healthUnit.name)+' · '+esc(a.territory.name)+' · '+esc(a.code)+' — '+esc(a.name)+'</option>').join("");
   return '<article class="appointment-row"><b>'+esc(dw.addressLine)+'</b><p>'+esc(dw.neighborhood||"Bairro não informado")+' · '+esc(current.territory.healthUnit.name)+' · '+esc(current.territory.name)+' · Microárea '+esc(current.code)+' — '+esc(current.name)+'</p><p>'+dw._count.households+' família(s) · '+dw._count.visits+' visita(s) registrada(s) · Situação: '+esc(dw.status)+'</p><label>Nova microárea<select data-transfer-target="'+dw.id+'"><option value="">Selecione o destino</option>'+options+'</select></label><label>Justificativa<textarea rows="2" maxlength="500" minlength="5" data-transfer-reason="'+dw.id+'" placeholder="Explique o motivo da transferência"></textarea></label><div class="staff-person-actions"><button class="button button-primary" type="button" data-transfer-dwelling="'+dw.id+'" '+(!options?'disabled':'')+'>Transferir domicílio</button><button class="button button-outline" type="button" data-transfer-history="'+dw.id+'">Ver histórico</button></div><div data-transfer-history-result="'+dw.id+'" class="muted"></div></article>';
  }).join(""):'<p class="muted">Não há domicílios cadastrados nesta unidade.</p>';
 }catch(e){container.textContent=e.message}
}
$("#acs-transfer-unit")?.addEventListener("change",loadAcsTransferDwellings);
$("#acs-transfer-dwellings")?.addEventListener("click",async e=>{
 const transfer=e.target.closest("[data-transfer-dwelling]");
 const history=e.target.closest("[data-transfer-history]");
 if(history){
  const id=history.dataset.transferHistory,node=$("[data-transfer-history-result=\""+id+"\"]");
  node.textContent="Carregando histórico...";
  try{const d=await api("/api/admin/acs/dwellings/"+id+"/transfers");node.innerHTML=(d.transfers||[]).length?d.transfers.map(x=>'<p><b>'+new Date(x.transferredAt).toLocaleString("pt-BR")+'</b> · '+esc(x.fromMicroArea.territory.healthUnit.name)+' / '+esc(x.fromMicroArea.territory.name)+' / '+esc(x.fromMicroArea.code)+' → '+esc(x.toMicroArea.territory.healthUnit.name)+' / '+esc(x.toMicroArea.territory.name)+' / '+esc(x.toMicroArea.code)+'<br>Responsável: '+esc(x.transferredBy.name)+' · Motivo: '+esc(x.reason)+'</p>').join(""):'Nenhuma transferência registrada.'}catch(err){node.textContent=err.message}
  return;
 }
 if(!transfer)return;
 const id=transfer.dataset.transferDwelling,target=$("[data-transfer-target=\""+id+"\"]").value,reason=$("[data-transfer-reason=\""+id+"\"]").value.trim();
 if(!target||reason.length<5){toast("Selecione a microárea de destino e informe uma justificativa de pelo menos 5 caracteres.");return}
 if(!confirm("Confirmar a transferência deste domicílio? As visitas anteriores permanecerão no histórico da microárea de origem."))return;
 transfer.disabled=true;
 try{const d=await api("/api/admin/acs/dwellings/"+id+"/transfer",{method:"POST",body:JSON.stringify({toMicroAreaId:target,reason})});toast(d.message);await loadAcsTransferDwellings();await loadAcsTerritories()}catch(err){toast(err.message);transfer.disabled=false}
});

$("#acs-territory-form")?.addEventListener("submit",async e=>{e.preventDefault();try{const unitId=$("#acs-territory-unit").value,d=await api("/api/admin/acs/territories",{method:"POST",body:JSON.stringify({healthUnitId:unitId,name:$("#acs-territory-name").value,description:$("#acs-territory-description").value})});$("#acs-territory-message").textContent=d.message;$("#acs-territory-name").value="";$("#acs-territory-description").value="";$("#acs-territory-unit").value=unitId;await loadAcsTerritories()}catch(x){$("#acs-territory-message").textContent=x.message}});
$("#acs-microarea-form")?.addEventListener("submit",async e=>{e.preventDefault();try{const d=await api("/api/admin/acs/micro-areas",{method:"POST",body:JSON.stringify({territoryId:$("#acs-microarea-territory").value,code:$("#acs-microarea-code").value,name:$("#acs-microarea-name").value})});$("#acs-microarea-message").textContent=d.message;$("#acs-microarea-code").value="";$("#acs-microarea-name").value="";await loadAcsTerritories()}catch(x){$("#acs-microarea-message").textContent=x.message}});
$("#acs-assignment-form")?.addEventListener("submit",async e=>{e.preventDefault();try{const d=await api("/api/admin/acs/assignments",{method:"POST",body:JSON.stringify({microAreaId:$("#acs-assignment-area").value,userId:$("#acs-assignment-user").value})});$("#acs-assignment-message").textContent=d.message;e.target.reset();await loadAcsTerritories()}catch(x){$("#acs-assignment-message").textContent=x.message}});
$("#acs-territory-list")?.addEventListener("click",async e=>{const b=e.target.closest("[data-acs-end-assignment]");if(!b)return;if(!confirm("Encerrar esta atribuição? O histórico será preservado."))return;try{const d=await api("/api/admin/acs/assignments/"+b.dataset.acsEndAssignment,{method:"DELETE"});$("#acs-assignment-message").textContent=d.message;await loadAcsTerritories()}catch(x){$("#acs-assignment-message").textContent=x.message}});

$("#unit-staff-assignment-form").onsubmit=async e=>{e.preventDefault();try{const unitId=$("#assignment-unit").value,userId=$("#assignment-staff").value;const d=await api("/api/admin/units/"+unitId+"/staff",{method:"POST",body:JSON.stringify({userId})});$("#unit-staff-assignment-message").textContent=d.message;await Promise.all([loadUnits(),loadStaff()])}catch(x){$("#unit-staff-assignment-message").textContent=x.message}};
$("#unit-list").addEventListener("click",async e=>{const b=e.target.closest("[data-unassign-staff]");if(!b)return;try{await api("/api/admin/units/"+b.dataset.unassignStaff+"/staff/"+b.dataset.unassignUser,{method:"DELETE"});await loadUnits()}catch(x){toast(x.message)}});
let receptionRequestFilter="new";
function updateReceptionRequestFilters(requests){
 const counts={new:0,review:0,waiting:0,other:0,all:requests.length};
 for(const item of requests){
  if(item.status==="RECEIVED")counts.new++;
  else if(item.status==="IN_REVIEW")counts.review++;
  else if(item.status==="PROPOSAL_SENT")counts.waiting++;
  else counts.other++;
 }
 document.querySelectorAll("[data-request-count]").forEach(el=>el.textContent=counts[el.dataset.requestCount]??0);
 applyReceptionRequestFilter();
}
function applyReceptionRequestFilter(){
 document.querySelectorAll("#reception-service-requests [data-request-id]").forEach(card=>{
  const status=card.dataset.requestStatus;
  const show=receptionRequestFilter==="all"||
   (receptionRequestFilter==="new"&&status==="RECEIVED")||
   (receptionRequestFilter==="review"&&status==="IN_REVIEW")||
   (receptionRequestFilter==="waiting"&&status==="PROPOSAL_SENT")||
   (receptionRequestFilter==="other"&&!["RECEIVED","IN_REVIEW","PROPOSAL_SENT"].includes(status));
  card.hidden=!show;
 });
 document.querySelectorAll("[data-request-filter]").forEach(button=>{
  const active=button.dataset.requestFilter===receptionRequestFilter;
  button.classList.toggle("is-active",active);button.setAttribute("aria-pressed",String(active));
 });
}


let patientRegistrationStep=1;
const patientRegistrationForm=$("#reception-patient-create");
const patientStepTitles={1:"Identificação",2:"Contato",3:"Endereço e unidade",4:"Revisão"};
function showPatientRegistrationStep(step){
 patientRegistrationStep=step;
 document.querySelectorAll("[data-patient-step]").forEach(el=>el.hidden=Number(el.dataset.patientStep)!==step);
 $("#patient-step-indicator").textContent="Etapa "+step+" de 4 · "+patientStepTitles[step];
 $("#new-patient-back").hidden=step===1;
 $("#new-patient-next").hidden=step===4;
 $("#new-patient-submit").hidden=step!==4;
 if(step===4){
  const f=new FormData(patientRegistrationForm),labels=[["Nome",f.get("name")],["Nascimento",f.get("dateOfBirth")||"Não informado"],["CPF",f.get("cpf")||"Não informado"],["Cartão SUS",f.get("susCard")||"Não informado"],["Telefone",f.get("phone")||"Não informado"],["E-mail",f.get("email")||"Não informado"],["Nome da mãe",f.get("motherName")||"Não informado"],["Endereço",f.get("addressLine")||"Não informado"],["Bairro",f.get("neighborhood")||"Não informado"]];
  $("#new-patient-review").innerHTML=labels.map(([k,v])=>'<p><b>'+k+':</b> '+esc(v)+'</p>').join("");
  $("#new-patient-unit-label").textContent=$("#reception-unit").selectedOptions[0]?.textContent||"unidade selecionada";
 }
}
$("#new-patient-next")?.addEventListener("click",()=>{
 const fieldset=patientRegistrationForm.querySelector('[data-patient-step="'+patientRegistrationStep+'"]');
 const required=fieldset.querySelectorAll("[required]");
 for(const field of required)if(!field.reportValidity())return;
 if(patientRegistrationStep===1&&!$("#new-patient-name").value.trim()){ $("#new-patient-name").reportValidity();return}
 showPatientRegistrationStep(Math.min(4,patientRegistrationStep+1));
});
$("#new-patient-back")?.addEventListener("click",()=>showPatientRegistrationStep(Math.max(1,patientRegistrationStep-1)));
patientRegistrationForm?.addEventListener("submit",async e=>{
 e.preventDefault();
 if(patientRegistrationStep!==4||!$("#new-patient-confirm").checked)return;
 const f=new FormData(patientRegistrationForm),payload=Object.fromEntries(f.entries());payload.unitId=$("#reception-unit").value;
 const message=$("#new-patient-message"),submit=$("#new-patient-submit");
 if(!payload.unitId){message.textContent="Selecione a unidade antes de cadastrar.";return}
 submit.disabled=true;message.textContent="Salvando cadastro...";
 try{
  const d=await api("/api/reception/patients",{method:"POST",body:JSON.stringify(payload)});
  message.textContent=d.message+" Número de registro: "+d.patient.id;
  patientRegistrationForm.reset();showPatientRegistrationStep(1);
  $("#reception-patient-query").value=d.patient.name;$("#reception-patient-search").requestSubmit();
 }catch(x){
  message.textContent=x.message;
  if(x.details?.possibleDuplicates?.length)message.textContent+=" Possíveis cadastros: "+x.details.possibleDuplicates.map(p=>p.name+" (CPF "+(p.cpf||"não informado")+")").join("; ");
 }finally{submit.disabled=false}
});
const patientSearchForm=$("#reception-patient-search");
if(patientSearchForm)patientSearchForm.addEventListener("submit",async e=>{
 e.preventDefault();
 const query=$("#reception-patient-query").value.trim(),unitId=$("#reception-unit").value;
 const message=$("#reception-patient-search-message"),results=$("#reception-patient-results"),record=$("#reception-patient-record");
 record.hidden=true;record.innerHTML="";results.innerHTML="";
 if(!unitId){message.textContent="Selecione a unidade antes de pesquisar.";return}
 message.textContent="Pesquisando...";
 try{
  const d=await api("/api/reception/patients?unitId="+encodeURIComponent(unitId)+"&q="+encodeURIComponent(query));
  message.textContent=d.patients.length?d.patients.length+" cidadão(s) encontrado(s).":"Nenhum cidadão encontrado.";
  results.innerHTML=d.patients.map(p=>'<article class="appointment-row"><div class="reception-queue-person"><b>'+esc(p.name)+'</b><span>'+esc(p.referenceUnit)+'</span></div><p>Nascimento: '+(p.dateOfBirth?new Date(p.dateOfBirth).toLocaleDateString("pt-BR",{timeZone:"UTC"}):"Não informado")+' · CPF: '+esc(p.cpf)+' · CNS: '+esc(p.susCard)+' · Situação: '+esc(p.registrationStatus==="PENDING"?"Cadastro pendente":p.registrationStatus==="COMPLETE"?"Cadastro completo":p.registrationStatus||"Não informada")+'</p><button type="button" class="button button-outline" data-open-patient-record="'+p.id+'">Abrir ficha administrativa</button></article>').join("");
 }catch(x){message.textContent=x.message}
});
$("#reception-patient-results")?.addEventListener("click",async e=>{
 const button=e.target.closest("[data-open-patient-record]");if(!button)return;
 button.disabled=true;
 try{
  const unitId=$("#reception-unit").value,d=await api("/api/reception/patients/"+encodeURIComponent(button.dataset.openPatientRecord)+"?unitId="+encodeURIComponent(unitId)),p=d.patient,record=$("#reception-patient-record");
  const requests=p.requests||[],appointments=p.appointments||[];
  record.innerHTML='<div class="reception-panel-heading"><div><span class="eyebrow">FICHA ADMINISTRATIVA</span><h3>'+esc(p.name)+'</h3><p class="muted">Dados administrativos; não inclui prontuário clínico.</p></div></div><p><b>CPF:</b> '+esc(p.cpf)+' · <b>CNS:</b> '+esc(p.susCard)+'</p><p><b>Nascimento:</b> '+(p.dateOfBirth?new Date(p.dateOfBirth).toLocaleDateString("pt-BR",{timeZone:"UTC"}):"Não informado")+'</p><p><b>Contato:</b> '+esc(p.phone||"Não informado")+' · '+esc(p.email)+'</p><p><b>Unidade de referência:</b> '+esc(p.referenceUnit)+'</p><h4>Solicitações recentes</h4>'+(requests.length?'<ul>'+requests.map(x=>'<li>'+esc(x.category)+' · '+esc(x.status)+' · '+esc(x.healthUnit.name)+' · '+new Date(x.createdAt).toLocaleDateString("pt-BR")+'</li>').join("")+'</ul>':'<p class="muted">Nenhuma solicitação registrada.</p>')+'<h4>Histórico administrativo de agendamentos</h4>'+(appointments.length?'<ul>'+appointments.map(x=>'<li>'+new Date(x.startsAt).toLocaleString("pt-BR")+' · '+esc(x.specialty)+' · '+esc(x.unit)+' · '+esc(x.doctor.name)+' · '+esc(x.status)+'</li>').join("")+'</ul>':'<p class="muted">Nenhum agendamento registrado.</p>')+'<button type="button" class="button button-outline" data-close-patient-record>Fechar ficha</button>';
  record.hidden=false;record.scrollIntoView({behavior:"smooth",block:"start"});
 }catch(x){$("#reception-patient-search-message").textContent=x.message}
 finally{button.disabled=false}
});
$("#reception-patient-record")?.addEventListener("click",e=>{if(e.target.closest("[data-close-patient-record]")){$("#reception-patient-record").hidden=true;$("#reception-patient-record").innerHTML=""}});

document.querySelectorAll("[data-reception-area]").forEach(button=>button.addEventListener("click",()=>{
 const target=button.dataset.receptionArea;
 document.querySelectorAll("[data-reception-area]").forEach(tab=>{const active=tab===button;tab.classList.toggle("is-active",active);tab.setAttribute("aria-pressed",String(active))});
 document.querySelectorAll("[data-reception-panel]").forEach(panel=>panel.hidden=panel.dataset.receptionPanel!==target);
}));
document.querySelectorAll("[data-request-filter]").forEach(button=>button.addEventListener("click",()=>{
 receptionRequestFilter=button.dataset.requestFilter;applyReceptionRequestFilter();
}));
$("#reception-service-requests").addEventListener("change",e=>{
 const select=e.target.closest("[data-proposal-period]");if(!select)return;
 const card=select.closest("[data-request-id]"),time=card?.querySelector("[data-proposal-time]"),option=select.selectedOptions?.[0];
 if(!time)return;
 time.disabled=!option?.value;time.value="";time.min=option?.dataset.start||"";time.max=option?.dataset.end||"";
});
$("#reception-service-requests").addEventListener("click",async e=>{
 const proposal=e.target.closest("[data-send-service-proposal]");
 const save=e.target.closest("[data-save-service-request]");
 const markReviewed=e.target.closest("[data-mark-request-reviewed]");
 if(markReviewed){markReviewed.disabled=true;try{const card=markReviewed.closest("[data-request-id]");const orientation=card?.querySelector("[data-request-orientation]")?.value||"";const d=await api("/api/reception/service-requests/"+encodeURIComponent(markReviewed.dataset.markRequestReviewed),{method:"PATCH",body:JSON.stringify({status:"IN_REVIEW",orientation})});toast(d.message||"Solicitação marcada como em análise.");await loadReceptionData()}catch(error){toast(error.message);markReviewed.disabled=false}return}
 if(proposal){
  const id=proposal.dataset.sendServiceProposal,card=proposal.closest("[data-request-id]"),periodSelect=card?.querySelector("[data-proposal-period]"),periodId=periodSelect?.value,time=card?.querySelector("[data-proposal-time]")?.value,selected=periodSelect?.selectedOptions?.[0],date=selected?.dataset.date,orientation=card?.querySelector("[data-request-orientation]")?.value||"";
  if(!periodId||!time||!date){toast("Selecione o período e o horário da consulta.");return}
  proposal.disabled=true;
  try{const d=await api("/api/reception/service-requests/"+encodeURIComponent(id)+"/proposal",{method:"PATCH",body:JSON.stringify({periodScheduleId:periodId,proposedStartsAt:date+"T"+time+":00-03:00",orientation})});toast(d.message);await loadReceptionData()}
  catch(error){toast(error.message);proposal.disabled=false}
 }
 if(save){
  const id=save.dataset.saveServiceRequest,card=save.closest("[data-request-id]"),status=card?.querySelector("[data-request-status]")?.value,orientation=card?.querySelector("[data-request-orientation]")?.value||"";
  if(!status)return;
  save.disabled=true;
  try{const d=await api("/api/reception/service-requests/"+encodeURIComponent(id),{method:"PATCH",body:JSON.stringify({status,orientation})});toast(d.message);await loadReceptionData()}
  catch(error){toast(error.message);save.disabled=false}
 }
});
$("#reception-unit").addEventListener("change",loadReceptionData);$("#reception-refresh").addEventListener("click",loadReceptionData);
$("#reception-appointments").addEventListener("click",async e=>{const checkIn=e.target.closest("[data-reception-checkin]"),noShow=e.target.closest("[data-reception-no-show]");if(!checkIn&&!noShow)return;try{const unitId=$("#reception-unit").value;const d=checkIn?await api("/api/reception/check-in",{method:"POST",body:JSON.stringify({appointmentId:checkIn.dataset.receptionCheckin,unitId})}):await api("/api/reception/appointments/"+noShow.dataset.receptionNoShow+"/no-show",{method:"PATCH",body:JSON.stringify({unitId})});$("#reception-message").textContent=d.message;await loadReceptionData()}catch(x){$("#reception-message").textContent=x.message}});
$("#reception-queue").addEventListener("click",async e=>{const statusButton=e.target.closest("[data-reception-status]");if(!statusButton)return;statusButton.disabled=true;try{const d=await api("/api/reception/check-ins/"+statusButton.dataset.receptionStatus+"/status",{method:"PATCH",body:JSON.stringify({status:statusButton.dataset.status})});$("#reception-message").textContent=d.message;await loadReceptionData()}catch(x){$("#reception-message").textContent=x.message;statusButton.disabled=false}});
$("#staff-form").onsubmit=async e=>{e.preventDefault();$("#staff-error").textContent="";try{const password=$("#new-password").value,confirmation=$("#new-password-confirm").value;if(password!==confirmation)throw Error("As senhas não coincidem. Confira os dois campos.");const role=$("#new-role").value,specialties=$("#new-specialties").value.split(",").map(x=>x.trim()).filter(Boolean),unitId=$("#new-unit").value,needsUnit=["RECEPTIONIST","ACS"].includes(role);if(needsUnit&&!unitId)throw Error("Selecione a unidade de trabalho do profissional.");const d=await api("/api/admin/staff",{method:"POST",body:JSON.stringify({name:$("#new-name").value,email:$("#new-email").value,cpf:$("#new-cpf").value,phone:$("#new-phone").value,password,role,specialties,unitId:needsUnit?unitId:undefined})});toast(d.message);e.target.reset();$("#new-role").dispatchEvent(new Event("change"));await Promise.all([loadStaff(),loadDoctors(),loadUnits()])}catch(x){$("#staff-error").textContent=x.message}};
$("#setup-2fa").onclick=async()=>{try{const id=$("#staff-select").value;if(!id)throw Error("Selecione um profissional.");const d=await api("/api/admin/staff/"+id+"/2fa/setup",{method:"POST"});pending2faId=id;$("#twofa-key").hidden=false;$("#twofa-key").textContent="Chave de configuração: "+d.manualKey+" · Entregue ao profissional por canal seguro.";$("#confirm-2fa").hidden=false;$("#twofa-message").textContent=d.instructions}catch(x){$("#twofa-message").textContent=x.message}};
$("#confirm-2fa").onsubmit=async e=>{e.preventDefault();try{await api("/api/admin/staff/"+pending2faId+"/2fa/confirm",{method:"POST",body:JSON.stringify({otp:$("#twofa-code").value})});$("#twofa-message").textContent="2FA ativado com sucesso. Atualizando sua sessão...";$("#confirm-2fa").hidden=true;$("#twofa-key").hidden=true;setTimeout(()=>location.reload(),900)}catch(x){$("#twofa-message").textContent=x.message}};
$("#period-recurring").addEventListener("change",()=>{$("#period-weekdays").hidden=!$("#period-recurring").checked;$("#period-until").disabled=!$("#period-recurring").checked});
$("#period-until").disabled=true;
$("#period-form").onsubmit=async e=>{e.preventDefault();try{const date=$("#period-date").value,start=$("#period-start").value,end=$("#period-end").value;if(!date||!start||!end)throw Error("Informe a data e o intervalo.");const recurring=$("#period-recurring").checked;const selectedWeekday=new Date(date+"T12:00:00").getDay();const localISO=value=>new Date(date+"T"+value+":00").toISOString();const common={doctorId:$("#period-doctor").value,healthUnitId:$("#period-unit").value,period:$("#period-name").value,specialty:$("#period-specialty").value,capacity:Number($("#period-capacity").value)};let result;if(recurring){const weekdays=[...$("#period-weekdays").querySelectorAll('input[type="checkbox"]:checked')].map(x=>Number(x.value));if(!weekdays.length)throw Error("Selecione ao menos um dia da semana.");result=await api("/api/admin/recurring-periods",{method:"POST",body:JSON.stringify({...common,validFrom:date,validUntil:$("#period-until").value||null,weekdays,startsAtTime:start,endsAtTime:end})})}else{result=await api("/api/admin/period-schedules",{method:"POST",body:JSON.stringify({...common,date,startsAt:localISO(start),endsAt:localISO(end)})})}$("#period-message").textContent=result.message;e.target.reset();$("#period-start").value="07:00";$("#period-end").value="12:00";$("#period-capacity").value="20";$("#period-weekdays").hidden=true;$("#period-until").disabled=true;$("#period-specialty").innerHTML='<option value="">Selecione primeiro o médico</option>';$("#period-specialty").disabled=true;await loadPeriods()}catch(x){$("#period-message").textContent=x.message}};
let adminVaccines=[],adminEvents=[];async function fileAsData(file){if(!file)return undefined;if(file.size>3500000)throw Error("A imagem deve ter até 3,5 MB.");return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error("Não foi possível ler a imagem."));reader.readAsDataURL(file)})}function resetVaccine(){ $("#vaccine-form").reset();$("#vaccine-id").value="";$("#vaccine-form-title").textContent="Cadastrar vacina";$("#vaccine-image").value=""}async function loadCampaigns(){try{const [v,e]=await Promise.all([api("/api/admin/vaccines"),api("/api/admin/immunization-events")]);adminVaccines=v.vaccines;adminEvents=e.events;$("#vaccine-list-admin").innerHTML=adminVaccines.length?adminVaccines.map(x=>'<article class="appointment-row">'+(x.imageData?'<img class="campaign-image" src="'+x.imageData+'" alt="">':"")+'<b>'+esc(x.name)+'</b><p>'+esc(x.targetGroup)+' · '+(x.active?"Ativa":"Inativa")+"</p><button class=\"button button-outline\" type=\"button\" data-vaccine-edit=\""+x.id+"\">Editar</button><button class=\"button button-outline\" type=\"button\" data-vaccine-toggle=\""+x.id+"\" data-active=\""+x.active+"\">"+(x.active?"Desativar":"Reativar")+"</button></article>").join(""):"<p>Nenhuma vacina cadastrada.</p>";$("#event-list-admin").innerHTML=adminEvents.length?adminEvents.map(x=>'<article class="appointment-row">'+(x.imageData?'<img class="campaign-image" src="'+x.imageData+'" alt="">':"")+'<b>'+esc(x.title)+'</b><p>'+esc(x.unit)+' · '+new Date(x.startsAt).toLocaleDateString("pt-BR")+" a "+new Date(x.endsAt).toLocaleDateString("pt-BR")+" · "+(x.active?"Ativa":"Encerrada")+"</p><p>"+esc(x.description)+"</p>"+(x.active?'<button class="button button-outline" type="button" data-event-edit="'+x.id+'">Editar</button>':"")+('<button class="button button-outline" type="button" data-event-reuse="'+x.id+'">Reutilizar campanha</button>')+"</article>").join(""):"<p>Nenhuma campanha cadastrada.</p>";$("#vaccine-list-admin").querySelectorAll("[data-vaccine-edit]").forEach(b=>b.onclick=()=>{const x=adminVaccines.find(v=>v.id===b.dataset.vaccineEdit);$("#vaccine-id").value=x.id;$("#vaccine-name").value=x.name;$("#vaccine-description").value=x.description;$("#vaccine-target").value=x.targetGroup;$("#vaccine-doses").value=x.doses;$("#vaccine-form-title").textContent="Editar vacina";$("#vaccine-form").scrollIntoView({behavior:"smooth"})});$("#vaccine-list-admin").querySelectorAll("[data-vaccine-toggle]").forEach(b=>b.onclick=async()=>{try{await api("/api/vaccines/"+b.dataset.vaccineToggle,{method:"PATCH",body:JSON.stringify({active:b.dataset.active!=="true"})});await loadCampaigns()}catch(x){toast(x.message)}});$("#event-list-admin").querySelectorAll("[data-event-edit]").forEach(b=>b.onclick=()=>{const x=adminEvents.find(v=>v.id===b.dataset.eventEdit);$("#event-id").value=x.id;$("#event-reuse-id").value="";$("#event-title").value=x.title;$("#event-description").value=x.description;$("#event-unit").value=x.unit;$("#event-start").value=x.startsAt.slice(0,16);$("#event-end").value=x.endsAt.slice(0,16);$("#event-form-title").textContent="Editar campanha";$("#event-form").scrollIntoView({behavior:"smooth"})});$("#event-list-admin").querySelectorAll("[data-event-reuse]").forEach(b=>b.onclick=()=>{const x=adminEvents.find(v=>v.id===b.dataset.eventReuse);$("#event-id").value="";$("#event-reuse-id").value=x.id;$("#event-title").value=x.title;$("#event-description").value=x.description;$("#event-unit").value=x.unit;$("#event-start").value="";$("#event-end").value="";$("#event-form-title").textContent="Criar nova edição da campanha";$("#event-form").scrollIntoView({behavior:"smooth"})})}catch(x){toast(x.message)}}async function loadPeriods(){try{const [d,r]=await Promise.all([api("/api/admin/period-schedules"),api("/api/admin/recurring-periods")]);$("#recurring-period-list").innerHTML=r.schedules.length?'<h4>Repetições semanais cadastradas</h4>'+r.schedules.filter(x=>["MORNING","AFTERNOON"].includes(x.period)).map(x=>'<article class="appointment-row"><b>'+esc(x.doctor.name)+' · '+esc(x.healthUnit.name)+'</b><p>'+x.weekdays.map(n=>["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"][n]).join(", ")+' · '+esc(x.specialty)+' · '+esc(x.startsAtTime)+' às '+esc(x.endsAtTime)+'</p><p>'+x.capacity+' pacientes por dia · '+new Date(x.validFrom).toLocaleDateString("pt-BR",{timeZone:"UTC"})+(x.validUntil?' até '+new Date(x.validUntil).toLocaleDateString("pt-BR",{timeZone:"UTC"}):' sem data final')+'</p><button class="button button-outline" type="button" data-recurring-toggle="'+x.id+'" data-active="'+x.active+'">'+(x.active?"Desativar repetição":"Reativar repetição")+'</button></article>').join(""):"<p>Nenhuma repetição semanal cadastrada.</p>";$("#recurring-period-list").querySelectorAll("[data-recurring-toggle]").forEach(b=>b.onclick=async()=>{try{await api("/api/admin/recurring-periods/"+b.dataset.recurringToggle,{method:"PATCH",body:JSON.stringify({active:b.dataset.active!=="true"})});await loadPeriods()}catch(x){toast(x.message)}});$("#period-list").innerHTML=d.schedules.length?d.schedules.filter(x=>["MORNING","AFTERNOON"].includes(x.period)).map(x=>'<article class="appointment-row"><b>'+esc(x.doctor.name)+' · '+esc(x.healthUnit.name)+'</b><p>'+new Date(x.date).toLocaleDateString("pt-BR",{timeZone:"UTC"})+" · "+({MORNING:"Manhã",AFTERNOON:"Tarde"}[x.period]||"")+" · "+esc(x.specialty)+"</p><p>"+new Date(x.startsAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+" às "+new Date(x.endsAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+" · "+x.booked+"/"+x.capacity+" pacientes</p><button class=\"button button-outline\" type=\"button\" data-period-toggle=\""+x.id+"\" data-active=\""+x.active+"\">"+(x.active?"Desativar período":"Reativar período")+"</button></article>").join(""):"<p>Nenhum período cadastrado.</p>";$("#period-list").querySelectorAll("[data-period-toggle]").forEach(b=>b.onclick=async()=>{try{await api("/api/admin/period-schedules/"+b.dataset.periodToggle,{method:"PATCH",body:JSON.stringify({active:b.dataset.active!=="true"})});await loadPeriods()}catch(x){toast(x.message)}})}catch(x){$("#period-message").textContent=x.message}}
$("#vaccine-form").onsubmit=async e=>{e.preventDefault();try{const id=$("#vaccine-id").value,image=await fileAsData($("#vaccine-image").files[0]),body={name:$("#vaccine-name").value,description:$("#vaccine-description").value,targetGroup:$("#vaccine-target").value,doses:$("#vaccine-doses").value};if(image!==undefined)body.imageData=image;const result=await api(id?"/api/vaccines/"+id:"/api/vaccines",{method:id?"PATCH":"POST",body:JSON.stringify(body)});$("#vaccine-message").textContent=id?"Vacina atualizada.":"Vacina cadastrada.";resetVaccine();await loadCampaigns()}catch(x){$("#vaccine-message").textContent=x.message}};$("#vaccine-reset").onclick=resetVaccine;$("#event-form").onsubmit=async e=>{e.preventDefault();try{const id=$("#event-id").value,reuse=$("#event-reuse-id").value,image=await fileAsData($("#event-image").files[0]),body={title:$("#event-title").value,description:$("#event-description").value,startsAt:new Date($("#event-start").value).toISOString(),endsAt:new Date($("#event-end").value).toISOString(),unit:$("#event-unit").value};if(image!==undefined)body.imageData=image;const url=reuse?"/api/immunization-events/"+reuse+"/reuse":id?"/api/immunization-events/"+id:"/api/immunization-events";const result=await api(url,{method:reuse?"POST":id?"PATCH":"POST",body:JSON.stringify(body)});$("#event-message").textContent=result.message||"Campanha salva.";$("#event-form").reset();$("#event-id").value="";$("#event-reuse-id").value="";$("#event-form-title").textContent="Cadastrar campanha";await loadCampaigns()}catch(x){$("#event-message").textContent=x.message}};$("#event-reset").onclick=()=>{$("#event-form").reset();$("#event-id").value="";$("#event-reuse-id").value="";$("#event-form-title").textContent="Cadastrar campanha"};
startAppLoading();init();