const $=s=>document.querySelector(s);
let operationCount=0,operationHideTimer=null;
function showOperationStatus(message,state="loading"){
 let node=document.querySelector("#operation-status");
 if(!node){node=document.createElement("div");node.id="operation-status";node.className="operation-status";node.setAttribute("role","status");node.setAttribute("aria-live","polite");document.body.appendChild(node)}
 node.className="operation-status is-visible "+(state==="loading"?"is-loading":state==="error"?"is-error":state==="success"?"is-success":"is-notice");
 node.replaceChildren();
 if(state==="loading"){
  const spinner=document.createElement("span");spinner.className="operation-spinner";spinner.setAttribute("aria-hidden","true");node.appendChild(spinner);
 }else{
  const icon=document.createElement("span");icon.setAttribute("aria-hidden","true");icon.textContent=state==="error"?"!":state==="success"?"✓":"i";node.appendChild(icon);
 }
 const label=document.createElement("span");label.textContent=String(message??"");node.appendChild(label);
 if(operationHideTimer){clearTimeout(operationHideTimer);operationHideTimer=null}
 if(state!=="loading"){
  operationHideTimer=setTimeout(()=>{if(operationCount===0)node.classList.remove("is-visible");operationHideTimer=null},3500);
 }
}
function startOperation(method){
 operationCount++;if(operationHideTimer){clearTimeout(operationHideTimer);operationHideTimer=null}
 const label=method==="POST"?"Criando / salvando...":method==="PATCH"?"Alterando...":method==="DELETE"?"Removendo...":"Processando...";
 showOperationStatus(label,"loading");
}
function finishOperation(){
 operationCount=Math.max(0,operationCount-1);
 if(operationCount>0)return;
 if(operationHideTimer){clearTimeout(operationHideTimer);operationHideTimer=null}
 const node=document.querySelector("#operation-status");
 node?.classList.remove("is-visible");
}
const api=async(u,o={})=>{const method=(o.method||"GET").toUpperCase(),mutating=["POST","PATCH","PUT","DELETE"].includes(method),trackOperation=mutating&&!String(u).startsWith("/api/auth/");if(trackOperation)startOperation(method);try{const r=await fetch(u,{...o,credentials:"same-origin",headers:{...(o.body instanceof Blob?{}:{"Content-Type":"application/json"}),...(o.headers||{})}}),d=await r.json().catch(()=>({}));if(!r.ok){const error=Error(d.error||"Não foi possível concluir.");error.requestId=d.requestId||r.headers.get("X-Request-Id")||"";throw error;}if(trackOperation)finishOperation();return d}catch(error){if(trackOperation)finishOperation();throw error}};
const toast=(message,state="notice")=>showOperationStatus(message,state);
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

let currentUser=null,pending2faId=null,adminUnits=[],adminDoctors=[],adminStaff=[],adminAppointments=[];let unitMap=null,unitMarker=null;const defaultUnitMapPoint=[-19.0,-44.0];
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
async function loadReceptionUnits(){const d=await api("/api/reception/units");$("#reception-unit").innerHTML='<option value="">Selecione sua unidade</option>'+d.units.map(u=>'<option value="'+u.id+'">'+esc(u.name)+' · '+esc(u.municipality)+'</option>').join("");if(!d.units.length){$("#reception-appointments").innerHTML="";$("#reception-queue").innerHTML="";$("#reception-refresh").disabled=true;$("#reception-message").textContent="Nenhuma unidade está vinculada a este usuário. Solicite ao administrador o vínculo com a unidade correta.";return}$("#reception-refresh").disabled=false;if(d.units.length===1){$("#reception-unit").value=d.units[0].id;await loadReceptionData();await loadWalkInQueues()}}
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
  const scheduleOptions=(p.schedules||[]).map(item=>'<option value="'+item.id+'" data-start="'+new Date(item.startsAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",hour12:false})+'" data-end="'+new Date(new Date(item.endsAt).getTime()-30*60000).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",hour12:false})+'" data-date="'+String(item.date).slice(0,10)+'">'+new Date(item.startsAt).toLocaleDateString("pt-BR")+' · '+new Date(item.startsAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+'–'+new Date(item.endsAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+' · '+esc(item.doctor.name)+' · '+esc(item.specialty)+' · '+esc(item.remaining)+' vaga(s)</option>').join("");
  $("#reception-service-requests").innerHTML=r.requests.length?r.requests.map(item=>{
   const proposalSent=item.status==="PROPOSAL_SENT",locked=["CONFIRMED","COMPLETED","CLOSED","CANCELLED","EXPIRED"].includes(item.status);
   const schedule=item.proposedPeriodSchedule;
   const proposalDetails=proposalSent&&schedule?'<div class="location-note"><b>Proposta enviada</b><p>'+esc(item.proposedDoctor?.name||"Médico")+' · '+new Date(item.proposedStartsAt||schedule.startsAt).toLocaleString("pt-BR")+'</p><p>Responder até: '+new Date(item.responseDeadlineAt).toLocaleString("pt-BR")+'</p></div>':'';
   const proposalForm=!locked&&!proposalSent?'<label>Período e médico<select data-proposal-period="'+item.id+'" '+(!(p.schedules||[]).length?"disabled":"")+'><option value="">Selecione uma opção disponível</option>'+scheduleOptions+'</select></label><label>Horário da consulta<input type="time" data-proposal-time="'+item.id+'" disabled required></label><p class="muted">'+esc(p.message||((p.schedules||[]).length?"A consulta precisa acontecer depois do prazo de resposta.":"Não há períodos futuros disponíveis para proposta neste momento."))+'</p><div class="staff-person-actions"><button class="button button-primary" type="button" data-send-service-proposal="'+item.id+'" '+(!(p.schedules||[]).length?"disabled":"")+'>Enviar proposta ao cidadão</button></div>':'';
   const updateForm=!locked&&!proposalSent?'<label>Orientação adicional (opcional)<textarea rows="2" maxlength="1000" data-request-orientation="'+item.id+'" placeholder="Orientação ou encaminhamento">'+esc(item.orientation||"")+'</textarea></label><label>Andamento<select data-request-status="'+item.id+'">'+["IN_REVIEW","REFERRED","RESOLVED","CLOSED"].map(status=>'<option value="'+status+'" '+(item.status===status?"selected":"")+'>'+requestStatuses[status]+'</option>').join("")+'</select></label><div class="staff-person-actions"><button class="button button-outline" type="button" data-save-service-request="'+item.id+'">Salvar andamento</button></div>':'';
   return '<article class="appointment-row reception-request-item" data-request-id="'+item.id+'"><div class="reception-queue-person"><b>'+esc(item.patient.name)+'</b><span class="reception-status">'+esc(requestStatuses[item.status]||item.status)+'</span></div><p><b>'+esc(requestCategories[item.category]||item.category)+'</b> · '+new Date(item.createdAt).toLocaleString("pt-BR")+'</p><p>'+esc(item.description)+'</p>'+proposalDetails+(item.orientation?'<div class="location-note"><b>Orientação registrada</b><p>'+esc(item.orientation)+'</p></div>':'')+proposalForm+updateForm+'</article>';
  }).join(""):'<p class="muted">Não há solicitações para esta unidade.</p>';
  $("#reception-appointments").innerHTML=a.appointments.length?a.appointments.map(x=>{
   const canMarkNoShow=new Date(x.startsAt).getTime()<=Date.now();
   return '<article class="appointment-row"><b>'+esc(x.patient.name)+'</b><p>'+new Date(x.startsAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+' · '+esc(x.doctor)+'</p><p>CPF: '+esc(x.patient.cpf)+' · Cartão SUS: '+esc(x.patient.susCard||"Não informado")+'</p><div class="staff-person-actions"><button class="button button-primary" type="button" data-reception-checkin="'+x.id+'">Confirmar chegada</button>'+(canMarkNoShow?'<button class="button button-outline" type="button" data-reception-no-show="'+x.id+'">Registrar não comparecimento</button>':'')+'</div></article>';
  }).join(""):'<p class="muted">Não há agendamentos pendentes de chegada hoje.</p>';
  const items=q.queue||[];
  const completed=items.filter(x=>x.appointmentStatus==="COMPLETED"||x.status==="ATTENDED");
  const called=items.filter(x=>x.status==="CALLED"&&x.appointmentStatus!=="COMPLETED");
  const waiting=items.filter(x=>x.status!=="CALLED"&&x.status!=="ATTENDED"&&x.appointmentStatus!=="COMPLETED");
  const noShows=q.noShows||[];
  $("#reception-summary").innerHTML=[
   ["Aguardando",waiting.length,"waiting"],
   ["Chamados",called.length,"called"],
   ["Atendidos",completed.length,"completed"],
   ["Não compareceram",noShows.length,"no-show"]
  ].map(([label,count,kind])=>'<div class="reception-stat reception-stat-'+kind+'"><span>'+label+'</span><strong>'+count+'</strong></div>').join("");
  const renderQueueItem=x=>{
   const isDone=x.appointmentStatus==="COMPLETED"||x.status==="ATTENDED";
   const isCalled=x.status==="CALLED";
   const status=isDone?"Atendido":isCalled?"Chamado":"Aguardando";
   return '<article class="appointment-row reception-queue-item"><div class="reception-queue-person"><b>Senha '+String(x.queueNumber).padStart(3,"0")+' · '+esc(x.patient.name)+'</b><span class="reception-status reception-status-'+(isDone?"completed":isCalled?"called":"waiting")+'">'+status+'</span></div><p>'+new Date(x.startsAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+' · '+esc(x.doctor)+'</p>'+(isDone?'':'<div class="staff-person-actions"><button class="button button-outline" type="button" data-reception-status="'+x.id+'" data-status="'+(isCalled?"WAITING":"CALLED")+'">'+(isCalled?"Voltar para fila":"Chamar paciente")+'</button>'+'</div>')+'</article>';
  };
  const renderGroup=(title,list,empty)=>'<section class="reception-queue-group"><div class="reception-group-heading"><h4>'+title+'</h4><span>'+list.length+'</span></div><div class="staff-list">'+(list.length?list.map(renderQueueItem).join(""):'<p class="muted reception-empty">'+empty+'</p>')+'</div></section>';
  $("#reception-queue").innerHTML=
   renderGroup("Aguardando chamada",waiting,"Nenhum paciente aguardando.")+
   renderGroup("Em atendimento / chamados",called,"Nenhum paciente chamado no momento.")+
   renderGroup("Atendimentos finalizados",completed,"Nenhum atendimento finalizado hoje.")+
   (noShows.length?'<section class="reception-queue-group"><div class="reception-group-heading"><h4>Não comparecimentos</h4><span>'+noShows.length+'</span></div><div class="staff-list">'+noShows.map(x=>'<article class="appointment-row reception-queue-item"><div class="reception-queue-person"><b>'+esc(x.patient.name)+'</b><span class="reception-status reception-status-no-show">Não compareceu</span></div><p>'+new Date(x.startsAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+' · '+esc(x.doctor)+'</p></article>').join("")+'</div></section>':'');
  $("#reception-message").textContent="Atendimento atualizado.";
 }catch(e){$("#reception-message").textContent=e.message}
}

let selectedWalkInPatientId="";
let selectedWalkInServiceType="CONSULTATION";
let walkInSearchResults=[];
const walkInStatusLabels={WAITING:"Aguardando recepção",TRIAGE_PENDING:"Aguardando triagem",TRIAGE_IN_PROGRESS:"Em triagem",RETURNED_TO_RECEPTION:"Retornou à recepção",WAITING_FOR_SERVICE:"Aguardando atendimento",IN_SERVICE:"Em atendimento"};
function walkInUnitId(){return $("#reception-unit")?.value||""}
async function loadWalkInQueues(){
 const unitId=walkInUnitId(),list=$("#walkin-encounter-queue");
 if(!list)return;
 if(!unitId){list.innerHTML='<p class="muted">Selecione uma unidade para consultar.</p>';return}
 list.innerHTML='<p class="muted">Atualizando fila presencial...</p>';
 try{
  const params=new URLSearchParams({unitId,serviceType:selectedWalkInServiceType});
  const {encounters}=await api("/api/reception/encounters?"+params.toString());
  list.innerHTML=encounters.length?encounters.map((item,index)=>{
   const patient=item.patientRecord||{};
   const last4=patient.cpfLast4?"CPF final "+esc(patient.cpfLast4):patient.susLast4?"Cartão SUS final "+esc(patient.susLast4):"Identificação conferida";
   const decision=item.triageDecision==="REQUIRED"?"Indicada":item.triageDecision==="WAIVED"?"Dispensada":"A definir";
   const actions=item.status==="WAITING"&&item.triageDecision==="PENDING"
    ?'<div class="staff-person-actions"><button class="button button-primary" type="button" data-triage-decision="REQUIRED" data-encounter-id="'+item.id+'">Encaminhar para triagem</button><button class="button button-outline" type="button" data-triage-decision="WAIVED" data-encounter-id="'+item.id+'">Dispensar triagem</button></div>'
    :item.status==="RETURNED_TO_RECEPTION"&&["CONSULTATION","VACCINATION"].includes(item.serviceType)
     ?'<div class="staff-person-actions"><button class="button button-primary" type="button" data-release-doctor="'+item.id+'">'+(item.serviceType==="CONSULTATION"?"Liberar para fila médica":"Liberar para vacinação")+'</button></div>'
     :"";
   return '<article class="appointment-row reception-walkin-item"><div class="reception-queue-person"><b>'+(index+1)+'. '+esc(patient.name||"Cidadão")+'</b><span class="reception-status">'+esc(walkInStatusLabels[item.status]||item.status)+'</span></div><p>'+new Date(item.arrivalAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+' · '+last4+'</p><p><b>Motivo:</b> '+esc(item.reason)+'</p><p class="muted">Triagem: '+decision+'</p>'+actions+'</article>';
  }).join(""):'<p class="muted">Não há pessoas nesta fila no momento.</p>';
 }catch(error){list.innerHTML='<p class="form-error">'+esc(error.message)+'</p>'}
}
function clearWalkInSelection(){
 selectedWalkInPatientId="";
 walkInSearchResults=[];
 $("#walkin-search-results").innerHTML="";
 $("#walkin-patient-found").hidden=true;
 $("#walkin-new-patient-form").hidden=true;
 $("#walkin-encounter-form").hidden=true;
}
function selectWalkInPatient(record){
 selectedWalkInPatientId=record.id;
 const reference=record.referenceHealthUnit
  ?esc(record.referenceHealthUnit.name)+" · "+esc(record.referenceHealthUnit.municipality)
  :"Unidade de referência pendente de regularização.";
 const identifiers=[
  record.cpfLast4?"CPF final "+esc(record.cpfLast4):"",
  record.susLast4?"Cartão SUS final "+esc(record.susLast4):""
 ].filter(Boolean).join(" · ");
 const birth=record.birthDate?" · Nascimento: "+new Date(record.birthDate).toLocaleDateString("pt-BR",{timeZone:"UTC"}):"";
 const address=[record.addressLine,record.addressNumber,record.neighborhood,record.municipality,record.postalCode].filter(Boolean).join(", ");
 const addressStatus=record.addressStatus==="PENDING_REVIEW"?"Endereço pendente de revisão":"Endereço confirmado";
 $("#walkin-patient-found").innerHTML="<b>"+esc(record.name)+"</b><p>"+(identifiers||"Documentos não informados")+birth+"</p>"+(record.phone?"<p>Telefone: "+esc(record.phone)+"</p>":"")+(address?"<p>Endereço: "+esc(address)+" · "+addressStatus+"</p>":"<p>"+addressStatus+"</p>")+"<p><b>Unidade de referência:</b> "+reference+"</p><p>Confirme presencialmente a identidade antes de continuar.</p>";
 $("#walkin-patient-found").hidden=false;
 $("#walkin-search-results").innerHTML="";
 $("#walkin-encounter-form").hidden=false;
}
$("#walkin-search-results")?.addEventListener("click",event=>{
 const button=event.target.closest("[data-walkin-result]");
 if(!button)return;
 const record=walkInSearchResults[Number(button.dataset.walkinResult)];
 if(record)selectWalkInPatient(record);
});
$("#walkin-lookup")?.addEventListener("click",async()=>{
 const unitId=walkInUnitId(),raw=$("#walkin-identifier").value.trim(),digits=raw.replace(/\D/g,"");
 clearWalkInSelection();
 $("#walkin-lookup-message").textContent="";
 if(!unitId){$("#walkin-lookup-message").textContent="Selecione primeiro a unidade de atendimento.";return}
 const documentOnly=/^[\d.\-/\s]+$/.test(raw);
 const isDocument=digits.length===11||digits.length===15;
 if(documentOnly&&!isDocument){$("#walkin-lookup-message").textContent="Confira o documento: CPF deve ter 11 números e Cartão SUS, 15.";return}
 if(!isDocument&&raw.length<3){$("#walkin-lookup-message").textContent="Digite pelo menos 3 letras do nome ou informe um documento completo.";return}
 const restore=(()=>{const b=$("#walkin-lookup"),t=b.textContent;b.disabled=true;b.textContent="Localizando...";return()=>{b.disabled=false;b.textContent=t}})();
 try{
  const params=new URLSearchParams({unitId,q:isDocument?digits:raw});
  const result=await api("/api/reception/patient-records/lookup?"+params.toString());
  const records=result.patients|| (result.patient?[result.patient]:[]);
  if(records.length){
   walkInSearchResults=records;
   if(isDocument&&records.length===1)selectWalkInPatient(records[0]);
   else{
    $("#walkin-search-results").innerHTML=records.map((record,index)=>{
     const reference=record.referenceHealthUnit
      ?esc(record.referenceHealthUnit.name)+" · "+esc(record.referenceHealthUnit.municipality)
      :"Unidade de referência pendente";
     const docs=[record.cpfLast4?"CPF final "+esc(record.cpfLast4):"",record.susLast4?"SUS final "+esc(record.susLast4):""].filter(Boolean).join(" · ");
     const birth=record.birthDate?" · "+new Date(record.birthDate).toLocaleDateString("pt-BR",{timeZone:"UTC"}):"";
     return '<article class="appointment-row"><b>'+esc(record.name)+'</b><p>'+(docs||"Documento não informado")+birth+'</p><p>Unidade de referência: '+reference+'</p><button class="button button-outline" type="button" data-walkin-result="'+index+'">Selecionar este cidadão</button></article>';
    }).join("");
    $("#walkin-lookup-message").textContent=records.length===20?"Exibindo até 20 resultados. Refine a pesquisa para localizar a pessoa correta.":result.message;
   }
  }else if(isDocument){
   $("#walkin-lookup-message").textContent="Cadastro não localizado. Se os documentos foram conferidos, preencha os dados básicos para criar a ficha.";
   $("#walkin-new-patient-form").hidden=false;
  }else{
   $("#walkin-lookup-message").textContent="Nenhum cidadão localizado por esse nome. Para criar uma ficha, pesquise pelo CPF ou Cartão SUS apresentado.";
  }
 }catch(error){$("#walkin-lookup-message").textContent=error.message}
 finally{restore()}
});
$("#walkin-new-patient-form")?.addEventListener("submit",async event=>{
 event.preventDefault();
 const unitId=walkInUnitId(),digits=$("#walkin-identifier").value.replace(/\D/g,"");
 const body={unitId,name:$("#walkin-name").value.trim(),...(digits.length===11?{cpf:digits}:{susCard:digits}),phone:$("#walkin-phone").value||null,birthDate:$("#walkin-birth").value||null,addressLine:$("#walkin-address").value||null,addressNumber:$("#walkin-address-number").value||null,neighborhood:$("#walkin-neighborhood").value||null,municipality:$("#walkin-municipality").value||null,postalCode:$("#walkin-postal").value||null};
 const button=event.submitter,restore=(()=>{const label=button.textContent;button.disabled=true;button.textContent="Salvando...";return()=>{button.disabled=false;button.textContent=label}})();
 try{
  const result=await api("/api/reception/patient-records",{method:"POST",body:JSON.stringify(body)});
  selectedWalkInPatientId=result.patient.id;
  $("#walkin-patient-found").innerHTML='<b>'+esc(result.patient.name)+'</b><p>Cadastro criado e selecionado.</p><p><b>Unidade de referência:</b> '+esc(result.patient.referenceHealthUnit?.name||"Unidade não informada")+' · '+esc(result.patient.referenceHealthUnit?.municipality||"")+'</p><p>'+esc(result.message)+'</p>';
  $("#walkin-patient-found").hidden=false;$("#walkin-new-patient-form").hidden=true;$("#walkin-encounter-form").hidden=false;
  $("#walkin-lookup-message").textContent="Ficha criada. Agora registre a chegada.";
 }catch(error){$("#walkin-lookup-message").textContent=error.message}
 finally{restore()}
});
$("#walkin-encounter-form")?.addEventListener("submit",async event=>{
 event.preventDefault();
 if(!selectedWalkInPatientId){$("#walkin-lookup-message").textContent="Localize ou cadastre o cidadão antes de registrar a chegada.";return}
 const button=event.submitter,label=button.textContent;button.disabled=true;button.textContent="Registrando...";
 try{
  const result=await api("/api/reception/encounters",{method:"POST",body:JSON.stringify({unitId:walkInUnitId(),patientRecordId:selectedWalkInPatientId,serviceType:$("#walkin-service-type").value,reason:$("#walkin-reason").value.trim()})});
  $("#walkin-lookup-message").textContent=result.message;
  $("#walkin-identifier").value="";$("#walkin-new-patient-form").reset();$("#walkin-encounter-form").reset();clearWalkInSelection();
  await loadWalkInQueues();
 }catch(error){$("#walkin-lookup-message").textContent=error.message}
 finally{button.disabled=false;button.textContent=label}
});
document.querySelectorAll("[data-walkin-filter]").forEach(button=>button.addEventListener("click",async()=>{
 selectedWalkInServiceType=button.dataset.walkinFilter;
 document.querySelectorAll("[data-walkin-filter]").forEach(item=>item.classList.toggle("active",item===button));
 await loadWalkInQueues();
}));

$("#walkin-encounter-queue")?.addEventListener("click",async event=>{
 const release=event.target.closest("[data-release-doctor]");
 if(release){
  release.disabled=true;
  try{const result=await api("/api/reception/encounters/"+release.dataset.releaseDoctor+"/release",{method:"PATCH"});toast(result.message,"success");await loadWalkInQueues()}
  catch(error){toast(error.message,"error");release.disabled=false}
  return;
 }
 const button=event.target.closest("[data-triage-decision]");
 if(!button)return;
 const decision=button.dataset.triageDecision;
 if(decision==="WAIVED"&&!confirm("Confirmar que a triagem não é necessária neste atendimento?"))return;
 button.disabled=true;
 try{
  const result=await api("/api/reception/encounters/"+button.dataset.encounterId+"/triage-decision",{method:"PATCH",body:JSON.stringify({decision})});
  toast(result.message,"success");
  await loadWalkInQueues();
 }catch(error){toast(error.message,"error");button.disabled=false}
});
$("#reception-unit")?.addEventListener("change",()=>{clearWalkInSelection();loadWalkInQueues()});
$("#reception-refresh")?.addEventListener("click",()=>loadWalkInQueues());


function nurseUnitId(){return $("#nurse-unit")?.value||""}
async function loadNurseUnits(){
 const select=$("#nurse-unit");
 if(!select)return;
 const {units}=await api("/api/nurse/units");
 select.innerHTML='<option value="">Selecione sua unidade</option>'+units.map(unit=>'<option value="'+unit.id+'">'+esc(unit.name)+' · '+esc(unit.municipality)+'</option>').join("");
 if(units.length===1)select.value=units[0].id;
 await Promise.all([loadNurseQueue(),loadVaccinationQueue()]);
}
function clinicalHistoryMarkup(records,triageRecords,role,vaccinationRecords=[]){
 const list=value=>Array.isArray(value)&&value.length?'<ul>'+value.map(item=>'<li>'+esc(String(item))+'</li>').join("")+'</ul>':'<p class="muted">Não registrado.</p>';
 const clinical=records.map(record=>{
  const date=record.signedAt?new Date(record.signedAt).toLocaleString("pt-BR"):"Data não informada";
  const unit=record.encounter?.healthUnit?.name||record.appointment?.receptionCheckIn?.healthUnit?.name||record.appointment?.unit||"Unidade não informada";
  return '<article class="location-note clinical-history-record"><div class="reception-queue-person"><b>'+esc(record.doctor?.name||"Profissional responsável")+'</b><span class="reception-status">'+esc(date)+'</span></div><p>'+esc(unit)+' · Versão '+record.version+'</p><h5>Queixa e histórico</h5><p>'+esc(record.complaintHistory)+'</p><h5>Avaliação</h5><p>'+esc(record.evaluation)+'</p><h5>Diagnóstico</h5><p>'+esc(record.diagnosis||"Não registrado")+'</p><h5>Conduta e orientações</h5><p>'+esc(record.conduct)+'</p><div class="form-grid"><div><b>Prescrições</b>'+list(record.prescriptions)+'</div><div><b>Exames</b>'+list(record.exams)+'</div><div><b>Encaminhamentos</b>'+list(record.referrals)+'</div></div></article>';
 }).join("");
 const nursing=triageRecords.map(record=>{
  const date=record.recordedAt?new Date(record.recordedAt).toLocaleString("pt-BR"):"Data não informada";
  const measures=[
   record.systolicBp!==null&&record.systolicBp!==undefined&&record.diastolicBp!==null&&record.diastolicBp!==undefined?'Pressão arterial: '+record.systolicBp+'/'+record.diastolicBp+' mmHg':"",
   record.temperatureC!==null&&record.temperatureC!==undefined?'Temperatura: '+record.temperatureC+' °C':"",
   record.weightKg!==null&&record.weightKg!==undefined?'Peso: '+record.weightKg+' kg':"",
   record.heightCm!==null&&record.heightCm!==undefined?'Altura: '+record.heightCm+' cm':""
  ].filter(Boolean);
  return '<article class="location-note clinical-history-record"><div class="reception-queue-person"><b>Triagem · '+esc(record.recordedBy?.name||"Enfermagem")+'</b><span class="reception-status">'+esc(date)+'</span></div><p>'+esc(record.encounter?.healthUnit?.name||"Unidade não informada")+' · Versão '+record.version+'</p><h5>Relato e sintomas</h5><p>'+esc(record.symptoms||"Não registrado")+'</p><h5>Observações</h5><p>'+esc(record.notes||"Não registrado")+'</p><h5>Medidas registradas</h5>'+(measures.length?'<ul>'+measures.map(item=>'<li>'+esc(item)+'</li>').join("")+'</ul>':'<p class="muted">Nenhuma medida registrada.</p>')+'</article>';
 }).join("");
 const vaccination=vaccinationRecords.map(record=>{
  const date=record.administeredAt?new Date(record.administeredAt).toLocaleString("pt-BR"):"Data não informada";
  return '<article class="location-note clinical-history-record"><div class="reception-queue-person"><b>'+esc(record.vaccine?.name||"Vacina")+' · '+esc(record.dose)+'</b><span class="reception-status">'+esc(date)+'</span></div><p>'+esc(record.healthUnit?.name||"Unidade não informada")+' · Aplicador(a): '+esc(record.administeredBy?.name||"Não informado")+'</p><p><b>Lote:</b> '+esc(record.batchNumber)+(record.manufacturer?' · <b>Fabricante:</b> '+esc(record.manufacturer):"")+'</p>'+(record.administrationSite?'<p><b>Local de aplicação:</b> '+esc(record.administrationSite)+'</p>':"")+(record.notes?'<p><b>Observações:</b> '+esc(record.notes)+'</p>':"")+'</article>';
 }).join("");
 const empty='<p class="muted">Nenhum registro anterior disponível na rede municipal.</p>';
 if(role==="NURSE")return '<h4>Histórico de enfermagem da rede municipal</h4>'+(nursing||empty)+'<h4>Histórico vacinal</h4>'+(vaccination||empty);
 return '<h4>Histórico clínico da rede municipal</h4>'+(clinical||empty)+'<h4>Triagens anteriores</h4>'+(nursing||empty)+'<h4>Histórico vacinal</h4>'+(vaccination||empty);
}
async function openClinicalHistory(button,role,unitId){
 const patientRecordId=button.dataset.historyPatient;
 const article=button.closest("article");
 const target=article?.querySelector("[data-clinical-history]");
 if(!patientRecordId||!target||!unitId)return;
 if(!target.hidden){target.hidden=true;return}
 target.hidden=false;target.innerHTML='<p class="muted">Carregando histórico clínico...</p>';
 button.disabled=true;
 try{
  const endpoint=role==="DOCTOR"?"/api/doctor/patient-records/":"/api/nurse/patient-records/";
  const data=await api(endpoint+encodeURIComponent(patientRecordId)+"/clinical-history?"+new URLSearchParams({unitId}).toString());
  target.innerHTML=clinicalHistoryMarkup(data.records||[],data.triageRecords||[],role,data.vaccinationRecords||[]);
 }catch(error){target.innerHTML='<p class="form-error" role="alert">'+esc(error.message)+'</p>'}
 finally{button.disabled=false}
}
function localDateTimeValue(){
 const date=new Date(Date.now()-new Date().getTimezoneOffset()*60000);
 return date.toISOString().slice(0,16);
}
async function loadVaccinationQueue(){
 const unitId=nurseUnitId(),list=$("#nurse-vaccination-queue");
 if(!list)return;
 if(!unitId){list.innerHTML='<p class="muted">Selecione uma unidade vinculada.</p>';return}
 list.innerHTML='<p class="muted">Carregando fila de vacinação...</p>';
 try{
  const [queue,catalog]=await Promise.all([
   api("/api/nurse/vaccination-queue?"+new URLSearchParams({unitId}).toString()),
   api("/api/nurse/vaccines")
  ]);
  const vaccines=catalog.vaccines||[];
  if(!vaccines.length){list.innerHTML='<p class="muted">Não há vacinas ativas no catálogo. Solicite o cadastro do catálogo antes de registrar aplicações.</p>';return}
  const options='<option value="">Selecione a vacina</option>'+vaccines.map(v=>'<option value="'+v.id+'">'+esc(v.name)+' · doses: '+esc(v.doses)+'</option>').join("");
  list.innerHTML=queue.encounters?.length?queue.encounters.map(item=>{
   const patient=item.patientRecord||{};
   return '<article class="appointment-row vaccination-queue-item"><div class="reception-queue-person"><b>'+esc(patient.name||"Cidadão")+'</b><span class="reception-status">Aguardando vacinação</span></div><p>'+new Date(item.arrivalAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+' · '+esc(patient.birthDate?new Date(patient.birthDate).toLocaleDateString("pt-BR"):"Nascimento não informado")+'</p><p><b>Motivo informado:</b> '+esc(item.reason)+'</p><form class="nurse-vaccination-form" data-nurse-vaccination="'+item.id+'"><div class="form-grid"><label>Vacina<select name="vaccineId" required>'+options+'</select></label><label>Dose aplicada<input name="dose" required maxlength="80" placeholder="Ex.: 1ª dose, reforço"></label><label>Lote<input name="batchNumber" required maxlength="100" autocomplete="off"></label><label>Fabricante<input name="manufacturer" maxlength="160"></label><label>Data e hora da aplicação<input name="administeredAt" type="datetime-local" required value="'+localDateTimeValue()+'"></label><label>Local de aplicação<input name="administrationSite" maxlength="120" placeholder="Ex.: braço esquerdo"></label></div><label>Observações<textarea name="notes" rows="2" maxlength="1000" placeholder="Informações relevantes, se houver."></textarea></label><p class="muted">Confira a identidade do cidadão, a vacina, a dose e o lote antes de confirmar. O registro concluirá este atendimento.</p><button class="button button-primary" type="submit">Confirmar aplicação e registrar</button></form></article>';
  }).join(""):'<p class="muted">Nenhum atendimento de vacinação liberado nesta unidade.</p>';
 }catch(error){list.innerHTML='<p class="form-error">'+esc(error.message)+'</p>'}
}
async function loadNurseQueue(){
 const unitId=nurseUnitId(),list=$("#nurse-queue");
 if(!list)return;
 if(!unitId){list.innerHTML='<p class="muted">Selecione uma unidade vinculada para consultar a fila.</p>';return}
 list.innerHTML='<p class="muted">Carregando fila de triagem...</p>';
 try{
  const {encounters}=await api("/api/nurse/encounters?"+new URLSearchParams({unitId}).toString());
  list.innerHTML=encounters.length?encounters.map(item=>{
   const patient=item.patientRecord||{},record=item.triageRecords?.[0];
   const identifiers=[patient.cpfLast4?"CPF final "+esc(patient.cpfLast4):"",patient.susLast4?"SUS final "+esc(patient.susLast4):""].filter(Boolean).join(" · ");
   const start=item.status==="TRIAGE_PENDING"
    ?'<div class="staff-person-actions"><button class="button button-primary" type="button" data-nurse-start="'+item.id+'">Iniciar triagem</button></div>'
    :"";
   const form=item.status==="TRIAGE_IN_PROGRESS"
    ?'<form class="nurse-triage-form" data-nurse-triage="'+item.id+'"><h4>Registro da triagem</h4><p class="muted">Motivo informado na recepção: '+esc(item.reason)+'</p><label>Relato/sintomas informados<textarea name="symptoms" rows="3" maxlength="1000" placeholder="Registre o relato do cidadão, sem diagnóstico.">'+esc(record?.symptoms||"")+'</textarea></label><div class="form-grid"><label>Pressão sistólica (mmHg)<input name="systolicBp" type="number" min="50" max="300" step="1"></label><label>Pressão diastólica (mmHg)<input name="diastolicBp" type="number" min="30" max="200" step="1"></label><label>Temperatura (°C)<input name="temperatureC" type="number" min="25" max="45" step="0.1"></label><label>Peso (kg)<input name="weightKg" type="number" min="0.1" max="500" step="0.1"></label><label>Altura (cm)<input name="heightCm" type="number" min="20" max="250" step="0.1"></label></div><label>Observações objetivas<textarea name="notes" rows="3" maxlength="2000" placeholder="Anotações relevantes da avaliação.">'+esc(record?.notes||"")+'</textarea></label><button class="button button-primary" type="submit">Concluir triagem e devolver à recepção</button></form>'
    :"";
   return '<article class="appointment-row nurse-triage-item"><div class="reception-queue-person"><b>'+esc(patient.name||"Cidadão")+'</b><span class="reception-status">'+(item.status==="TRIAGE_PENDING"?"Aguardando enfermagem":"Em triagem")+'</span></div><p>'+new Date(item.arrivalAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+' · '+esc(item.serviceType==="CONSULTATION"?"Consulta / avaliação":item.serviceType==="VACCINATION"?"Vacinação":"Outro serviço")+(identifiers?" · "+identifiers:"")+'</p><p><b>Motivo da chegada:</b> '+esc(item.reason)+'</p>'+(patient.id?'<div class="staff-person-actions"><button class="button button-outline" type="button" data-history-patient="'+patient.id+'">Consultar histórico clínico</button></div><div data-clinical-history hidden></div>':"")+start+form+'</article>';
  }).join(""):'<p class="muted">Nenhum atendimento aguardando triagem nesta unidade.</p>';
 }catch(error){list.innerHTML='<p class="form-error">'+esc(error.message)+'</p>'}
}
$("#nurse-refresh")?.addEventListener("click",()=>{loadNurseQueue();loadVaccinationQueue()});
$("#nurse-vaccination-refresh")?.addEventListener("click",loadVaccinationQueue);
$("#nurse-unit")?.addEventListener("change",()=>{loadNurseQueue();loadVaccinationQueue()});
$("#nurse-queue")?.addEventListener("click",async event=>{
 const history=event.target.closest("[data-history-patient]");
 if(history){await openClinicalHistory(history,"NURSE",nurseUnitId());return}
 const button=event.target.closest("[data-nurse-start]");
 if(!button)return;
 button.disabled=true;
 try{const result=await api("/api/nurse/encounters/"+button.dataset.nurseStart+"/start",{method:"POST"});toast(result.message,"success");await loadNurseQueue()}
 catch(error){toast(error.message,"error");button.disabled=false}
});
$("#nurse-queue")?.addEventListener("submit",async event=>{
 const form=event.target.closest("form[data-nurse-triage]");
 if(!form)return;
 event.preventDefault();
 const value=name=>form.elements[name].value.trim();
 const numeric=name=>value(name)===""?undefined:Number(value(name));
 const body={symptoms:value("symptoms"),notes:value("notes"),systolicBp:numeric("systolicBp"),diastolicBp:numeric("diastolicBp"),temperatureC:numeric("temperatureC"),weightKg:numeric("weightKg"),heightCm:numeric("heightCm")};
 const button=event.submitter;button.disabled=true;button.textContent="Salvando triagem...";
 try{const result=await api("/api/nurse/encounters/"+form.dataset.nurseTriage+"/triage",{method:"POST",body:JSON.stringify(body)});toast(result.message,"success");await Promise.all([loadNurseQueue(),loadVaccinationQueue()])}
 catch(error){toast(error.message,"error");button.disabled=false;button.textContent="Concluir triagem e devolver à recepção"}
});

$("#nurse-vaccination-queue")?.addEventListener("submit",async event=>{
 const form=event.target.closest("form[data-nurse-vaccination]");
 if(!form)return;
 event.preventDefault();
 const value=name=>form.elements[name].value.trim();
 const body={vaccineId:value("vaccineId"),dose:value("dose"),batchNumber:value("batchNumber"),manufacturer:value("manufacturer"),administeredAt:new Date(value("administeredAt")).toISOString(),administrationSite:value("administrationSite"),notes:value("notes")};
 const button=event.submitter;button.disabled=true;button.textContent="Registrando aplicação...";
 try{const result=await api("/api/nurse/encounters/"+form.dataset.nurseVaccination+"/vaccination",{method:"POST",body:JSON.stringify(body)});toast(result.message,"success");await loadVaccinationQueue()}
 catch(error){toast(error.message,"error");button.disabled=false;button.textContent="Confirmar aplicação e registrar"}
});
async function loadCoordinatorDashboard(){
 const metrics=$("#coordinator-overview-metrics"),unitsList=$("#coordinator-units-list"),flow=$("#coordinator-flow-indicators");
 if(!metrics||!unitsList||!flow)return;
 metrics.innerHTML='<p class="muted">Carregando indicadores das unidades...</p>';
 try{
  const data=await api("/api/coordinator/overview");
  const totals=data.totals||{};
  const cards=[
   ["Unidades ativas",totals.activeUnits||0],
   ["Profissionais ativos",totals.professionals||0],
   ["Médicos ativos",totals.doctors||0],
   ["Solicitações em andamento",totals.pendingRequests||0]
  ];
  metrics.innerHTML=cards.map(([label,value])=>'<article class="admin-metric-card"><div><span>'+label+'</span><strong>'+value+'</strong></div></article>').join("");
  unitsList.innerHTML=data.units?.length?data.units.map(unit=>{
   const issues=[];
   if(!unit.active)issues.push("Unidade inativa");
   if(!unit.activeHours)issues.push("Expediente não configurado");
   if(!unit.activeDoctors)issues.push("Sem médico ativo vinculado");
   if(unit.pendingTwoFactor)issues.push(unit.pendingTwoFactor+" profissional(is) com 2FA pendente");
   return '<article class="coordinator-unit-card"><div class="coordinator-unit-heading"><div><b>'+esc(unit.name)+'</b><span>'+esc(unit.municipality)+'</span></div><span class="staff-status-tag '+(unit.active?"is-active":"is-inactive")+'">'+(unit.active?"Ativa":"Inativa")+'</span></div><div class="coordinator-unit-stats"><span><b>'+unit.activeStaff+'</b><small>Profissionais</small></span><span><b>'+unit.activeDoctors+'</b><small>Médicos</small></span><span><b>'+unit.activeHours+'</b><small>Horários ativos</small></span></div><p class="muted">'+(issues.length?esc(issues.join(" · ")):"Sem pendências estruturais identificadas.")+'</p></article>';
  }).join(""):'<p class="muted">Nenhuma unidade vinculada ao seu usuário. Solicite ao administrador o vínculo correto.</p>';
  const groups=[
   ["Agendamentos",data.appointments||{},{"SCHEDULED":"Agendados","COMPLETED":"Concluídos","CANCELLED":"Cancelados","NO_SHOW":"Não comparecimentos"}],
   ["Chegadas na recepção",data.checkIns||{},{"WAITING":"Aguardando","CALLED":"Chamados"}],
   ["Atendimentos presenciais",data.encounters||{},{"WAITING":"Aguardando","TRIAGE_PENDING":"Aguardando triagem","TRIAGE_IN_PROGRESS":"Em triagem","RETURNED_TO_RECEPTION":"Retornaram à recepção","WAITING_FOR_SERVICE":"Aguardando serviço","IN_SERVICE":"Em atendimento","COMPLETED":"Concluídos","NO_SHOW":"Não compareceram","CANCELLED":"Cancelados"}]
  ];
  flow.innerHTML=groups.map(([title,counts,labels])=>{
   const rows=Object.entries(labels).filter(([key])=>Number(counts[key]||0)>0);
   return '<section class="coordinator-flow-group"><h4>'+title+'</h4>'+(rows.length?rows.map(([key,label])=>'<div><span>'+label+'</span><b>'+counts[key]+'</b></div>').join(""):'<p class="muted">Nenhum registro hoje.</p>')+'</section>';
  }).join("");
  $("#coordinator-updated-at").textContent="Atualizado às "+new Date().toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",timeZone:"America/Sao_Paulo"});
 }catch(error){
  metrics.innerHTML='<p class="form-error" role="alert">'+esc(error.message)+'</p>';
  unitsList.innerHTML="";flow.innerHTML="";
 }
}
function mountStaffWorkSidebar(user){
 const main=$("#staff-main");
 if(!main||main.querySelector(".staff-work-sidebar"))return;
 const role=user?.role||"";
 const menus={
  DOCTOR:{label:"Área médica",items:[["Agenda de atendimentos","doctor-area","calendar"],["Consultas presenciais","doctor-encounters","clipboard"]]},
  NURSE:{label:"Enfermagem",items:[["Triagem de enfermagem","nurse-area","users"],["Fila de atendimento","nurse-queue","list"],["Vacinação e campanhas","vaccine-area","shield"]]},
  RECEPTIONIST:{label:"Recepção",items:[["Área da recepção","professional-area","layout"],["Chegada presencial","walkin-identifier","user-plus"],["Agendamentos","reception-appointments","calendar"],["Solicitações recebidas","reception-service-requests","inbox"],["Fila de atendimento","reception-queue","list"]]},
  PHARMACIST:{label:"Farmácia",items:[["Área da farmácia","professional-area","layout"],["Operações farmacêuticas","pharmacist-operations","package"],["Estoque e dispensação","professional-pharmacy-ops","box"]]},
  COORDINATOR:{label:"Coordenação",items:[["Visão geral","coordinator-overview","layout"],["Unidades vinculadas","coordinator-units","users"],["Indicadores do dia","coordinator-indicators","list"]]}
 };
 const menu=menus[role];if(!menu)return;
 const paths={
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  clipboard:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4.5h6M9 11h6M9 15h6"/>',
  users:'<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M20 8v6M23 11h-6"/>',
  shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  "user-plus":'<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M19 8v6M22 11h-6"/>',
  list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  inbox:'<path d="M4 4h16l2 12H2L4 4Z"/><path d="M2 16h6l2 3h4l2-3h6"/>',
  package:'<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="M3 8v9l9 5 9-5V8M12 13v9"/>',
  box:'<path d="M3 7h18v14H3zM3 7l2-4h14l2 4M8 11h8"/>',
  layout:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M9 9h12"/>'
 };
 const aside=document.createElement("aside");
 aside.className="staff-work-sidebar";
 aside.setAttribute("aria-label","Navegação da área profissional");
 const brand=document.createElement("div");brand.className="work-sidebar-brand";
 const brandLink=document.querySelector(".topbar .brand-mark");
 const mark=document.createElement("span");mark.className="brand-mark";
 if(brandLink){const img=brandLink.querySelector("img");if(img)mark.appendChild(img.cloneNode(true));}
 const brandText=document.createElement("div");
 const brandName=document.createElement("strong");brandName.textContent="Saúde Perto";
 const brandRole=document.createElement("small");brandRole.textContent=menu.label;
 brandText.append(brandName,brandRole);brand.append(mark,brandText);
 const userBox=document.createElement("div");userBox.className="work-sidebar-user";
 const userName=document.createElement("span");userName.textContent=String(user.name||"Profissional");
 const userRole=document.createElement("small");userRole.textContent=menu.label;
 userBox.append(userName,userRole);
 const toggle=document.createElement("button");toggle.type="button";toggle.className="work-sidebar-toggle";
 toggle.setAttribute("aria-expanded","true");toggle.setAttribute("aria-controls","staff-work-nav");toggle.textContent="Recolher navegação";
 const nav=document.createElement("nav");nav.id="staff-work-nav";nav.setAttribute("aria-label","Seções do painel");
 menu.items.forEach(([label,target,icon],index)=>{
  const link=document.createElement("a");link.href="#"+target;link.dataset.workTarget=target;
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");svg.innerHTML=paths[icon]||"";
  const text=document.createElement("span");text.textContent=label;link.append(svg,text);
  if(index===0)link.setAttribute("aria-current","page");
  nav.append(link);
 });
 const footer=document.createElement("div");footer.className="work-sidebar-footer";footer.textContent="Acesso conforme seu perfil e suas permissões.";
 toggle.addEventListener("click",()=>{const collapsed=aside.classList.toggle("is-collapsed");main.classList.toggle("staff-sidebar-collapsed",collapsed);toggle.setAttribute("aria-expanded",String(!collapsed));toggle.textContent=collapsed?"Expandir":"Recolher";toggle.setAttribute("aria-label",collapsed?"Expandir menu lateral":"Recolher menu lateral");});
 nav.addEventListener("click",event=>{const link=event.target.closest("a[data-work-target]");if(!link)return;const target=document.getElementById(link.dataset.workTarget);if(!target)return;nav.querySelectorAll("a").forEach(item=>item.removeAttribute("aria-current"));link.setAttribute("aria-current","page");});
 aside.append(brand,userBox,toggle,nav,footer);main.insertBefore(aside,main.firstChild);
}
async function init(){try{const d=await api("/api/auth/me");currentUser=d.user;setAppLoadingRole(currentUser.role);if(currentUser.role==="PATIENT"){location.replace("/");return}$("#staff-identity").textContent=currentUser.name+" · "+currentUser.role;$("#staff-title").textContent="Olá, "+currentUser.name.split(" ")[0];$("#staff-description").textContent="Gerencie as tarefas autorizadas para seu perfil.";
if(currentUser.role==="DOCTOR"){mountStaffWorkSidebar(currentUser);$("#doctor-area").hidden=false;await Promise.all([loadDoctorAppointments(),loadDoctorUnits()])}
if(currentUser.role==="ADMIN"){
 $("#admin-area").hidden=false;
 if(!currentUser.twoFactorOn){
  $("#staff-select").innerHTML='<option value="'+currentUser.id+'">Minha conta administradora</option>';
  document.querySelectorAll(".admin-view").forEach(v=>v.hidden=true);$("#admin-view-security").hidden=false;$("#admin-sidebar").hidden=true;$("#admin-menu-toggle").hidden=true;
  $("#twofa-message").textContent="Antes de administrar o sistema, ative o segundo fator da sua própria conta.";
 }else{
  await Promise.all([loadStaff(),loadDoctors(),loadAdminAppointments(),loadUnits(),loadPeriods(),loadCampaigns()]);renderAdminOverview();loadPeriodDoctors();showAdminView("overview");document.body.classList.add("is-admin-layout");setupAdminUserCard();$("#vaccine-area").hidden=false;
 }
}
if(currentUser.role==="NURSE"){mountStaffWorkSidebar(currentUser);$("#nurse-area").hidden=false;$("#vaccine-area").hidden=false;$("#admin-view-vaccines").hidden=false;await Promise.all([loadNurseUnits(),loadCampaigns()])}
if(["RECEPTIONIST","PHARMACIST","COORDINATOR"].includes(currentUser.role)){mountStaffWorkSidebar(currentUser);const area=$("#professional-area");if(area){area.hidden=false;$("#professional-area-title").textContent=({RECEPTIONIST:"Área da recepção",PHARMACIST:"Área da farmácia",COORDINATOR:"Coordenação da unidade"})[currentUser.role];$("#professional-area-description").textContent="Acesso limitado às unidades vinculadas ao seu perfil."}if(currentUser.role==="RECEPTIONIST"){await loadReceptionUnits();$("#reception-tools").hidden=false}if(currentUser.role==="COORDINATOR"){ $("#coordinator-dashboard").hidden=false; await loadCoordinatorDashboard(); }if(currentUser.role==="PHARMACIST"){$("#pharmacist-operations").hidden=false;if(!currentUser.twoFactorOn||!currentUser.twoFactorSecret)$("#professional-pharmacy-ops").innerHTML='<p class="form-error" role="alert">A autenticação em duas etapas é obrigatória para acessar as operações farmacêuticas. Solicite ao administrador a ativação do 2FA e entre novamente.</p>';else await mountPharmacyOperations("professional-pharmacy",false)}}
if(currentUser.role==="ADMIN"&&currentUser.twoFactorOn)$("#vaccine-area").hidden=false;
}catch{location.replace("/?login=required")}finally{finishAppLoading()}}

function pharmacyOpsMarkup(prefix){
 return '<div class="form-grid"><label>Farmácia<select id="'+prefix+'-location" required><option value="">Carregando estabelecimentos...</option></select></label><div class="walkin-search-action"><button type="button" class="button button-outline" id="'+prefix+'-refresh">Atualizar dados</button></div></div><p id="'+prefix+'-message" class="muted" role="status"></p><div class="form-grid"><article class="appointment-row"><b>Saldo disponível</b><p id="'+prefix+'-available">—</p></article><article class="appointment-row"><b>Quantidade reservada</b><p id="'+prefix+'-reserved">—</p></article><article class="appointment-row"><b>Saldo bloqueado</b><p id="'+prefix+'-blocked">—</p></article><article class="appointment-row"><b>Lotes vencidos</b><p id="'+prefix+'-expired">—</p></article></div><h3>Lotes e estoque físico</h3><div id="'+prefix+'-batches" class="staff-list" aria-live="polite"></div><section class="staff-form"><h3>Histórico de movimentações</h3><p class="muted">Últimas 50 movimentações registradas neste estabelecimento.</p><div id="'+prefix+'-movements" class="staff-list" aria-live="polite"></div></section><section class="staff-form" id="'+prefix+'-rule-admin" hidden><h3>Regras de atendimento e prazo de reserva</h3><p class="muted">A regra define os programas autorizados, documentos obrigatórios e prazo de reserva para este medicamento nesta farmácia.</p><form id="'+prefix+'-rule-form"><div class="form-grid"><label>Medicamento<select id="'+prefix+'-rule-medication" required><option value="">Selecione</option></select></label><label>Programa<select id="'+prefix+'-rule-program"><option value="MUNICIPAL_BASIC">Municipal básico</option><option value="CEAF">CEAF</option><option value="CONTROLLED">Controlado</option><option value="OTHER">Outro</option></select></label><label class="checkbox-label"><input id="'+prefix+'-rule-enabled" type="checkbox"> Regra habilitada</label><label>Prazo de reserva (horas)<input id="'+prefix+'-rule-hours" type="number" min="1" max="168" value="48" required></label><label>Documentos obrigatórios (separados por vírgula)<input id="'+prefix+'-rule-documents" maxlength="1000" placeholder="Receita, laudo, exame"></label><label>Referência de autorização<input id="'+prefix+'-rule-reference" maxlength="160"></label><label>Autoridade emissora<input id="'+prefix+'-rule-authority" maxlength="160"></label><label>Início da vigência<input id="'+prefix+'-rule-from" type="date"></label><label>Fim da vigência<input id="'+prefix+'-rule-until" type="date"></label><label class="checkbox-label"><input id="'+prefix+'-rule-cold" type="checkbox"> Exige cadeia fria</label><label class="checkbox-label"><input id="'+prefix+'-rule-storage" type="checkbox"> Estrutura de armazenamento confirmada</label><label>Observações<input id="'+prefix+'-rule-notes" maxlength="1000"></label></div><button class="button button-primary" type="submit">Salvar regra do medicamento</button></form></section><section class="staff-form"><h3>Receber lote</h3><p class="muted">Registre somente após conferência física do medicamento, lote, validade e documento de origem.</p><form id="'+prefix+'-receipt"><div class="form-grid"><label>Medicamento<select id="'+prefix+'-medication" required><option value="">Selecione a farmácia primeiro</option></select></label><label>Fabricante<input name="manufacturer" required minlength="2" maxlength="160"></label><label>Número do lote<input name="batchNumber" required maxlength="100"></label><label>Data de fabricação (opcional)<input name="manufacturedAt" type="date"></label><label>Validade<input name="expiresAt" type="date" required></label><label>Quantidade recebida<input name="quantity" type="number" min="1" max="1000000" required></label><label>Documento de origem<input name="documentReference" required minlength="2" maxlength="160"></label><label>Observação<input name="reason" maxlength="500"></label></div><button class="button button-primary" type="submit">Confirmar recebimento</button></form></section><section class="staff-form"><h3>Reservas e dispensação</h3><p class="muted">A reserva separa a quantidade do saldo disponível, sem baixar o estoque físico. A baixa ocorre somente após a confirmação presencial da entrega pelo farmacêutico.</p><section class="staff-form" id="'+prefix+'-citizen-request-section"><h3>Pedidos enviados pelos cidadãos</h3><p class="muted">Analise a solicitação, registre pendências ou recuse com justificativa. A aprovação só ocorre junto com a criação da reserva e a validação do estoque.</p><div id="'+prefix+'-citizen-requests" class="staff-list" aria-live="polite"><p class="muted">Carregando pedidos...</p></div></section><div class="form-grid"><label>Localizar cidadão por nome, CPF ou Cartão SUS<input id="'+prefix+'-patient-query" minlength="3" placeholder="Nome completo, CPF ou CNS"></label><div class="walkin-search-action"><button type="button" class="button button-outline" id="'+prefix+'-patient-search">Buscar cidadão</button></div></div><label>Cidadão<select id="'+prefix+'-patient-results" required><option value="">Busque e selecione o cidadão</option></select></label><form id="'+prefix+'-reservation-form"><div class="form-grid"><label>Lote do medicamento<select id="'+prefix+'-reserve-batch" required><option value="">Carregue o estoque</option></select></label><label>Quantidade<input id="'+prefix+'-reserve-quantity" type="number" min="1" max="100000" required></label><label>Programa<select id="'+prefix+'-reserve-program" required><option value="MUNICIPAL_BASIC">Municipal básico</option><option value="CEAF">CEAF / especializado</option><option value="CONTROLLED">Controlado</option><option value="OTHER">Outro</option></select></label><label>Referência da receita (quando exigida)<input id="'+prefix+'-reserve-prescription" maxlength="160"></label><div id="'+prefix+'-required-documents" class="form-grid"><p class="muted">Selecione um lote para consultar os documentos exigidos.</p></div><label class="checkbox-label"><input id="'+prefix+'-reserve-docs" type="checkbox" required> Confirmei a conferência dos documentos e requisitos aplicáveis.</label><label>Observação<input id="'+prefix+'-reserve-notes" maxlength="500"></label></div><button class="button button-primary" type="submit">Criar reserva</button></form><h4>Reservas deste estabelecimento</h4><div id="'+prefix+'-reservations" class="staff-list" aria-live="polite"></div></section><section class="staff-form"><h3>Inventário físico</h3><p class="muted">Abra uma contagem, registre a quantidade física de cada lote e envie para aprovação de outra pessoa autorizada.</p><label>Observação do inventário<input id="'+prefix+'-inventory-note" maxlength="500"></label><button class="button button-outline" type="button" id="'+prefix+'-inventory-start">Iniciar inventário</button><div id="'+prefix+'-inventories" class="staff-list" aria-live="polite"></div></section><section class="staff-form"><h3>Transferências entre farmácias</h3><form id="'+prefix+'-transfer-form"><div class="form-grid"><label>Farmácia de destino<select id="'+prefix+'-destination" required><option value="">Selecione o destino</option></select></label><label>Lote de origem<select id="'+prefix+'-transfer-batch"><option value="">Carregue o estoque</option></select></label><label>Quantidade<input id="'+prefix+'-transfer-quantity" type="number" min="1"></label><label>Observação<input id="'+prefix+'-transfer-note" maxlength="500"></label></div><button class="button button-outline" type="button" id="'+prefix+'-transfer-add">Adicionar lote à transferência</button><div id="'+prefix+'-transfer-cart" class="staff-list"></div><button class="button button-primary" type="submit">Enviar solicitação de transferência</button></form><div id="'+prefix+'-transfers" class="staff-list" aria-live="polite"></div></section><section class="staff-form"><h3>Mudanças de local de retirada solicitadas pelos cidadãos</h3><p class="muted">A reserva original permanece protegida até a transferência ser recebida e conferida. Ocorrências mantêm a mudança pendente.</p><div id="'+prefix+'-pickup-changes" class="staff-list" aria-live="polite"></div></section>';
}
function pharmacyStatusLabel(s){return ({AVAILABLE:"Disponível no estoque físico",QUARANTINE:"Quarentena",BLOCKED:"Bloqueado",RECALLED:"Recolhido",EXPIRED:"Vencido",DEPLETED:"Sem saldo"}[s]||s)}
function pharmacyDate(d){return d?new Date(d).toLocaleDateString("pt-BR"):"—"}
async function mountPharmacyOperations(prefix,adminMode){
 const root=$("#"+(adminMode?"admin-pharmacy-ops":"professional-pharmacy-ops"));if(!root)return;
 root.innerHTML=pharmacyOpsMarkup(prefix);
 const $p=id=>$("#"+prefix+"-"+id);
 const state={locations:[],batches:[],medications:[],sessions:[],transfers:[],pickupChanges:[],movements:[],transferItems:[],patients:[],reservations:[],citizenRequests:[],reservationRules:[],adminMedications:[],adminRules:[]};
 const can=permission=>adminMode||Boolean(state.locations.find(x=>x.id===$p("location").value)?.staffPermissions?.some(x=>x.permission===permission));
 async function loadLocations(){
  const d=await api(adminMode?"/api/admin/pharmacy/locations":"/api/pharmacy/locations");
  state.locations=d.locations||[];const select=$p("location");
  select.innerHTML='<option value="">Selecione a farmácia</option>'+state.locations.map(x=>'<option value="'+x.id+'">'+esc(x.name)+' · '+esc(x.code)+'</option>').join("");
  if(state.locations.length){select.value=state.locations[0].id;await loadAll()}
  else $p("message").textContent="Nenhuma farmácia habilitada e autorizada está disponível para seu perfil.";
 }
 async function loadMedications(){
  const locationId=$p("location").value;if(!locationId)return;
  try{
   const d=await api("/api/admin/pharmacy/locations/"+locationId+"/medications");
   state.medications=(d.medications||[]).filter(x=>x.active!==false);
   $p("medication").innerHTML='<option value="">Selecione o medicamento</option>'+state.medications.map(x=>'<option value="'+x.id+'">'+esc(x.name)+' · '+esc(x.concentration||"")+' · '+esc(x.unitOfMeasure||"")+'</option>').join("");
  }catch(e){state.medications=[];$p("medication").innerHTML='<option value="">Sem permissão de recebimento de estoque</option>'}
 }
 async function loadStock(){
  const locationId=$p("location").value;if(!locationId)return;
  const d=await api("/api/admin/pharmacy/locations/"+locationId+"/stock");
  state.batches=d.batches||[];
  $p("available").textContent=Number(d.summary?.availableUnits||0).toLocaleString("pt-BR");$p("reserved").textContent=Number(d.summary?.reservedUnits||0).toLocaleString("pt-BR");
  $p("blocked").textContent=Number(d.summary?.blockedUnits||0).toLocaleString("pt-BR");
  $p("expired").textContent=Number(d.summary?.expiredLots||0).toLocaleString("pt-BR");
  $p("batches").innerHTML=state.batches.length?state.batches.map(b=>'<article class="appointment-row"><b>'+esc(b.medication.name)+' · '+esc(b.medication.concentration||"")+'</b><p>Princípio ativo: '+esc(b.medication.activeIngredient||"—")+' · Unidade: '+esc(b.medication.unitOfMeasure||"—")+'</p><p>Fabricante: '+esc(b.manufacturer)+' · Lote: '+esc(b.batchNumber)+'</p><p>Validade: '+pharmacyDate(b.expiresAt)+' · Quantidade física: <b>'+b.quantityOnHand+'</b> · Reservado: <b>'+(b.reservedQuantity||0)+'</b> · Disponível: <b>'+(b.availableQuantity||0)+'</b> · '+esc(pharmacyStatusLabel(b.status))+'</p><div class="form-grid"><label>Alterar situação<select data-batch-status="'+b.id+'"><option value="">Manter situação</option><option value="AVAILABLE">Disponível</option><option value="QUARANTINE">Quarentena</option><option value="BLOCKED">Bloquear</option><option value="RECALLED">Recolhido</option></select></label><label>Registrar perda (unidades)<input type="number" min="1" max="'+Math.max(1,b.quantityOnHand)+'" data-loss-quantity="'+b.id+'" '+(b.quantityOnHand<1?'disabled':'')+'></label><label>Motivo da perda<input maxlength="500" data-loss-reason="'+b.id+'"></label><div class="walkin-search-action"><button type="button" class="button button-outline" data-loss-save="'+b.id+'" '+(b.quantityOnHand<1?'disabled':'')+'>Registrar perda</button></div></div></article>').join(""):'<p class="muted">Nenhum lote cadastrado nesta farmácia.</p>';
  if(!can("STOCK_ADJUST_REQUEST"))$p("batches").querySelectorAll("[data-batch-status],[data-loss-quantity],[data-loss-reason],[data-loss-save]").forEach(el=>el.disabled=true);
  const eligible=state.batches.filter(b=>b.status==="AVAILABLE"&&b.availableQuantity>0&&new Date(b.expiresAt)>new Date());
  const batchOptions='<option value="">Selecione o lote</option>'+eligible.map(b=>'<option value="'+b.id+'">'+esc(b.medication.name)+' · '+esc(b.batchNumber)+' · disponível '+b.availableQuantity+'</option>').join("");
  $p("transfer-batch").innerHTML=batchOptions;$p("reserve-batch").innerHTML=batchOptions;renderRequiredDocuments();
 }

 async function loadMovements(){
  const locationId=$p("location").value;if(!locationId)return;
  const d=await api("/api/admin/pharmacy/locations/"+locationId+"/movements?take=50");state.movements=d.movements||[];
  const labels={RECEIPT:"Entrada recebida",LOSS:"Perda",ADJUSTMENT:"Ajuste de inventário",TRANSFER_OUT:"Transferência enviada",TRANSFER_IN:"Transferência recebida",DISPENSE:"Dispensação",RESERVATION_HOLD:"Reserva",RESERVATION_RELEASE:"Liberação de reserva"};
  $p("movements").innerHTML=state.movements.length?state.movements.map(m=>'<article class="appointment-row"><b>'+esc(labels[m.movementType]||m.movementType)+' · '+esc(m.batch.medication.name)+'</b><p>Lote: '+esc(m.batch.batchNumber)+' · Quantidade: '+m.quantity+' · '+new Date(m.occurredAt).toLocaleString("pt-BR")+'</p><p>Responsável: '+esc(m.actor.name)+' · Documento: '+esc(m.documentReference||"Não informado")+'</p><p class="muted">'+esc(m.reason||"Sem observação")+'</p></article>').join(""):'<p class="muted">Nenhuma movimentação registrada.</p>';
 }

 async function loadPatientLookup(){
  const q=$p("patient-query").value.trim();if(q.length<3){toast("Digite pelo menos 3 caracteres ou o documento completo.","error");return}
  try{const d=await api("/api/pharmacy/locations/"+$p("location").value+"/patient-lookup?q="+encodeURIComponent(q));state.patients=d.patients||[];$p("patient-results").innerHTML='<option value="">Selecione o cidadão</option>'+state.patients.map(p=>'<option value="'+p.id+'">'+esc(p.name)+' · Nasc.: '+pharmacyDate(p.birthDate)+' · CPF ***'+esc(p.cpfLast4||"—")+' · CNS ***'+esc(p.susLast4||"—")+'</option>').join("");if(!state.patients.length)toast(d.message||"Nenhum cidadão encontrado.","error")}catch(e){toast(e.message,"error")}
 }


 async function loadAdminMedications(){
  const d=await api("/api/admin/pharmacy/medications");state.adminMedications=d.medications||[];$p("rule-medication").innerHTML='<option value="">Selecione o medicamento</option>'+state.adminMedications.map(m=>'<option value="'+m.id+'">'+esc(m.name)+' · '+esc(m.concentration||"")+'</option>').join("");
 }
 async function loadAdminRules(){
  const medicationId=$p("rule-medication").value,locationId=$p("location").value,program=$p("rule-program").value;if(!medicationId||!locationId)return;
  const d=await api("/api/admin/pharmacy/medications/"+medicationId+"/rules");const rule=(d.rules||[]).find(x=>x.pharmacyLocationId===locationId&&x.program===program);
  $p("rule-enabled").checked=Boolean(rule?.enabled);$p("rule-hours").value=rule?.reservationHours||48;$p("rule-documents").value=(rule?.requiredDocuments||[]).join(", ");$p("rule-reference").value=rule?.authorizationReference||"";$p("rule-authority").value=rule?.authorizationAuthority||"";$p("rule-from").value=rule?.validFrom?String(rule.validFrom).slice(0,10):"";$p("rule-until").value=rule?.validUntil?String(rule.validUntil).slice(0,10):"";$p("rule-cold").checked=Boolean(rule?.requiresColdChain);$p("rule-storage").checked=Boolean(rule?.storageConfirmed);$p("rule-notes").value=rule?.notes||"";
 }
 async function loadReservationRules(){
  const locationId=$p("location").value;if(!locationId)return;
  const d=await api("/api/admin/pharmacy/locations/"+locationId+"/reservation-rules");state.reservationRules=d.rules||[];renderRequiredDocuments();
 }
 function renderRequiredDocuments(){
  const batch=state.batches.find(x=>x.id===$p("reserve-batch").value),program=$p("reserve-program").value;
  const rule=batch&&state.reservationRules.find(x=>x.medicationId===batch.medicationId&&x.program===program);
  if(!batch){$p("required-documents").innerHTML='<p class="muted">Selecione um lote para consultar os documentos exigidos.</p>';return}
  if(!rule){$p("required-documents").innerHTML='<p class="form-error">Não há regra ativa para este medicamento e programa nesta farmácia.</p>';return}
  $p("required-documents").innerHTML='<p class="muted">Prazo de reserva configurado: '+rule.reservationHours+' hora(s). Documentos obrigatórios:</p>'+(rule.requiredDocuments.length?rule.requiredDocuments.map(doc=>'<label class="checkbox-label"><input type="checkbox" data-required-document value="'+esc(doc)+'"> '+esc(doc)+'</label>').join(""):'<p class="muted">Nenhum documento adicional cadastrado na regra. A conferência da receita, quando exigida, continua obrigatória.</p>');
 }
 const citizenRequestStatusLabels={REQUESTED:"Recebido",IN_REVIEW:"Em análise",WAITING_DOCUMENTS:"Aguardando documentos",APPROVED:"Aprovado e reservado",REJECTED:"Não aprovado",CANCELLED:"Cancelado",FULFILLED:"Concluído"};
 async function loadCitizenRequests(){
  const locationId=$p("location").value;if(!locationId)return;
  const d=await api("/api/admin/pharmacy/locations/"+locationId+"/citizen-requests");state.citizenRequests=d.requests||[];
  $p("citizen-requests").innerHTML=state.citizenRequests.length?state.citizenRequests.map(r=>{
   const pending=["REQUESTED","IN_REVIEW","WAITING_DOCUMENTS"].includes(r.status);
   const actions=r.status==="REQUESTED"?'<button type="button" class="button button-primary" data-citizen-request-action="IN_REVIEW" data-citizen-request="'+r.id+'">Iniciar análise</button><button type="button" class="button button-outline" data-citizen-request-action="WAITING_DOCUMENTS" data-citizen-request="'+r.id+'">Solicitar documentos</button><button type="button" class="button button-outline" data-citizen-request-action="REJECTED" data-citizen-request="'+r.id+'">Recusar</button>':r.status==="IN_REVIEW"?'<button type="button" class="button button-primary" data-citizen-request-prepare="'+r.id+'">Preparar reserva</button><button type="button" class="button button-outline" data-citizen-request-action="WAITING_DOCUMENTS" data-citizen-request="'+r.id+'">Solicitar documentos</button><button type="button" class="button button-outline" data-citizen-request-action="REJECTED" data-citizen-request="'+r.id+'">Recusar</button>':r.status==="WAITING_DOCUMENTS"?'<button type="button" class="button button-primary" data-citizen-request-action="IN_REVIEW" data-citizen-request="'+r.id+'">Retomar análise</button><button type="button" class="button button-outline" data-citizen-request-action="REJECTED" data-citizen-request="'+r.id+'">Recusar</button>':"";
   return '<article class="appointment-row"><div class="unit-admin-heading"><b>'+esc(r.patientRecord.name)+'</b><span class="staff-status-tag '+(pending?"is-active":"is-inactive")+'">'+esc(citizenRequestStatusLabels[r.status]||r.status)+'</span></div><p><b>Medicamento:</b> '+esc(r.medication.name)+' · '+esc(r.medication.concentration||"")+' · '+esc(r.medication.pharmaceuticalForm||"")+'</p><p><b>Quantidade:</b> '+r.requestedQuantity+' · <b>Programa:</b> '+esc(r.program)+'</p><p><b>Nascimento:</b> '+pharmacyDate(r.patientRecord.birthDate)+' · CPF ***'+esc(r.patientRecord.cpfLast4||"—")+' · CNS ***'+esc(r.patientRecord.susLast4||"—")+'</p><p><b>Receita:</b> '+esc(r.prescriptionReference||"Não informada")+'</p>'+(r.notes?'<p><b>Observação do cidadão:</b> '+esc(r.notes)+'</p>':'')+(r.reviewNotes?'<p class="location-note"><b>Última análise:</b> '+esc(r.reviewNotes)+(r.reviewedBy?' · '+esc(r.reviewedBy.name):"")+'</p>':'')+(actions?'<div class="walkin-search-action">'+actions+'</div>':'')+'</article>';
  }).join(""):'<p class="muted">Não há pedidos de cidadãos nesta farmácia.</p>';
 }
 async function loadReservations(){
  const locationId=$p("location").value;if(!locationId)return;
  const d=await api("/api/admin/pharmacy/locations/"+locationId+"/reservations");state.reservations=d.reservations||[];
  $p("reservations").innerHTML=state.reservations.length?state.reservations.map(r=>'<article class="appointment-row"><b>'+esc(r.patientRecord.name)+' · '+esc(r.batch.medication.name)+'</b><p>Lote '+esc(r.batch.batchNumber)+' · Quantidade: '+r.quantity+' · Programa: '+esc(r.program)+'</p><p>Reserva: '+esc(r.status)+' · Prazo: '+new Date(r.expiresAt).toLocaleString("pt-BR")+'</p><p>Receita: '+esc(r.prescriptionReference||"Não informada")+' · Criada por: '+esc(r.createdBy.name)+'</p>'+(r.status==="ACTIVE"?'<div class="walkin-search-action">'+(can("DISPENSE")?'<button type="button" class="button button-primary" data-reservation-dispense="'+r.id+'">Confirmar entrega</button>':'')+(can("TECHNICAL_REVIEW")?'<button type="button" class="button button-outline" data-reservation-release="'+r.id+'">Cancelar / liberar</button>':'')+'</div>':'')+'</article>').join(""):'<p class="muted">Nenhuma reserva registrada.</p>';
 }
 async function loadInventory(){
  const locationId=$p("location").value;if(!locationId)return;
  const d=await api("/api/admin/pharmacy/locations/"+locationId+"/inventory");state.sessions=d.sessions||[];
  $p("inventories").innerHTML=state.sessions.length?state.sessions.map(s=>'<article class="appointment-row"><b>Inventário · '+esc(({OPEN:"Aberto",COUNTING:"Em contagem",PENDING_APPROVAL:"Aguardando aprovação",APPROVED:"Aprovado",REJECTED:"Rejeitado",CANCELLED:"Cancelado"})[s.status]||s.status)+'</b><p>Iniciado por '+esc(s.createdBy?.name||"—")+' · '+pharmacyDate(s.createdAt)+' · '+(s.counts||[]).length+' lotes</p>'+(s.note?'<p>'+esc(s.note)+'</p>':'')+((s.status==="OPEN"||s.status==="COUNTING")?'<div class="staff-list">'+s.counts.map(q=>'<form class="pharmacy-count-form" data-session="'+s.id+'" data-count="'+q.id+'"><b>'+esc(q.batch.medication.name)+' · lote '+esc(q.batch.batchNumber)+'</b><p>Saldo registrado no início: '+q.expectedQuantity+'</p><div class="form-grid"><label>Quantidade contada<input name="countedQuantity" type="number" min="0" max="1000000" value="'+(q.countedQuantity??"")+'" required></label><label>Motivo da divergência<input name="discrepancyReason" maxlength="500" value="'+esc(q.discrepancyReason||"")+'"></label></div><button class="button button-outline" type="submit">Salvar contagem</button></form>').join("")+'</div><button type="button" class="button button-primary" data-inventory-submit="'+s.id+'">Enviar para aprovação</button>':'')+(s.status==="PENDING_APPROVAL"?'<p>Aguardando revisão de pessoa diferente de quem iniciou ou contou.</p><button type="button" class="button button-outline" data-inventory-review="'+s.id+'" data-decision="REJECT" '+(s.createdById===currentUser.id||s.counts.some(q=>q.countedById===currentUser.id)?"disabled":"")+'>Rejeitar inventário</button> <button type="button" class="button button-primary" data-inventory-review="'+s.id+'" data-decision="APPROVE" '+(s.createdById===currentUser.id||s.counts.some(q=>q.countedById===currentUser.id)?"disabled":"")+'>Aprovar inventário</button>':'')+(s.reviewNote?'<p>Revisão: '+esc(s.reviewNote)+'</p>':'')+'</article>').join(""):'<p class="muted">Nenhum inventário registrado.</p>';
  $p("inventories").querySelectorAll(".pharmacy-count-form button,[data-inventory-submit]").forEach(el=>el.disabled=!can("INVENTORY_COUNT"));
  $p("inventories").querySelectorAll("[data-inventory-review]").forEach(el=>el.disabled=!can("STOCK_ADJUST_APPROVE"));
 }
 async function loadTransfers(){
  const locationId=$p("location").value;if(!locationId)return;
  const d=await api("/api/admin/pharmacy/transfers?locationId="+encodeURIComponent(locationId));state.transfers=d.transfers||[];
  const names=new Map(state.locations.map(x=>[x.id,x.name]));
  const destinations=adminMode?state.locations.filter(x=>x.id!==locationId&&x.active&&x.habilitationStatus==="ACTIVE"):can("STOCK_TRANSFER_REQUEST")?((await api("/api/pharmacy/transfer-destinations?sourceLocationId="+encodeURIComponent(locationId))).locations||[]):[];
  $p("destination").innerHTML='<option value="">Selecione o destino</option>'+destinations.map(x=>'<option value="'+x.id+'">'+esc(x.name)+'</option>').join("");
  $p("transfers").innerHTML=state.transfers.length?state.transfers.map(t=>{const incident=t.incident;const incidentStatus=incident?({OPEN:"Ocorrência aberta",UNDER_REVIEW:"Ocorrência em análise",RESOLVED:"Ocorrência resolvida"}[incident.status]||incident.status):"";const incidentRows=incident?.reportedItems||[];return '<article class="appointment-row"><b>Transferência · '+esc(({REQUESTED:"Solicitada",APPROVED:"Aprovada",DISPATCHED:"Em trânsito",RECEIVED:"Recebida",REJECTED:"Rejeitada",CANCELLED:"Cancelada",INCIDENT:"Com ocorrência",RETURN_PENDING:"Devolução pendente"})[t.status]||t.status)+'</b><p>Origem: '+esc(t.sourceLocation.name)+' · Destino: '+esc(t.destinationLocation.name)+'</p><p>Solicitada em '+pharmacyDate(t.requestedAt)+' · Itens: '+t.items.length+'</p><ul>'+t.items.map(it=>'<li>'+esc(it.sourceBatch.medication.name)+' · lote '+esc(it.sourceBatch.batchNumber)+' · '+it.quantity+' unidades</li>').join("")+'</ul>'+(incident?'<section class="location-note"><b>'+esc(incidentStatus)+'</b><p>Tipo: '+esc(incident.incidentType)+' · Documento: '+esc(incident.documentReference)+'</p><p>'+esc(incident.details)+'</p><p>Registrada por: '+esc(incident.reportedBy?.name||"Profissional não identificado")+' · '+new Date(incident.createdAt).toLocaleString("pt-BR")+'</p><ul>'+incidentRows.map(x=>{const item=t.items.find(i=>i.id===x.itemId);return '<li>'+esc(item?.sourceBatch?.medication?.name||"Item")+' · enviado: '+x.dispatchedQuantity+' · conferido: '+x.receivedQuantity+' · condição: '+esc(x.condition)+'</li>'}).join("")+'</ul>'+(incident.status==="UNDER_REVIEW"?'<p>Em análise por: '+esc(incident.reviewedBy?.name||"Profissional")+' · '+esc(incident.reviewNote||"")+'</p>':'')+(incident.status==="OPEN"&&$p("location").value===t.destinationLocation.id&&can("STOCK_TRANSFER_RECEIVE")?'<button type="button" class="button button-primary" data-transfer-incident-review="'+t.id+'">Iniciar análise da ocorrência</button>':'')+(incident.status==="UNDER_REVIEW"&&$p("location").value===t.destinationLocation.id&&can("STOCK_TRANSFER_RECEIVE")?'<button type="button" class="button button-primary" data-transfer-incident-resolve="'+t.id+'">Registrar decisão da ocorrência</button>':'')+(incident.status==="RESOLVED"?'<p><b>Decisão registrada por:</b> '+esc(incident.resolvedBy?.name||"Profissional")+' · Documento: '+esc(incident.resolutionDocumentReference||"—")+'</p><p>'+esc(incident.resolutionNote||"")+'</p><ul>'+(incident.resolutionItems||[]).map(x=>'<li>Aceitos: '+x.acceptedQuantity+' · Quarentena: '+x.quarantineQuantity+' · Devolução: '+x.returnQuantity+' · Faltantes: '+x.missingQuantity+' · Excesso: '+(x.excessQuantity||0)+'</li>').join("")+'</ul>':'')+(incident.physicalReceipt?'<p><b>Conferência física:</b> '+esc(incident.physicalReceipt.confirmedBy?.name||"Profissional")+' · '+new Date(incident.physicalReceipt.confirmedAt).toLocaleString("pt-BR")+' · Documento: '+esc(incident.physicalReceipt.documentReference)+'</p>':'')+(incident.physicalReceipt&&$p("location").value===t.destinationLocation.id&&can("STOCK_ADJUST_APPROVE")?'<ul>'+incident.physicalReceipt.items.filter(x=>x.quarantineQuantity>0).map(x=>{const item=t.items.find(i=>i.id===x.itemId);return '<li>'+esc(item?.sourceBatch?.medication?.name||"Item")+' · quarentena registrada: '+x.quarantineQuantity+' <button type="button" class="button button-outline" data-transfer-quarantine-release="'+t.id+'" data-item-id="'+x.itemId+'">Liberar quarentena</button></li>'}).join("")+'</ul>':'')+(t.returnProcess?'<p><b>Devolução:</b> '+esc(({PENDING:"Aguardando despacho",DISPATCHED:"Em trânsito para a origem",RECEIVED:"Recebida na origem"})[t.returnProcess.status]||t.returnProcess.status)+'</p>'+(t.returnProcess.status==="PENDING"&&$p("location").value===t.destinationLocation.id&&can("STOCK_TRANSFER_APPROVE")?'<button type="button" class="button button-primary" data-transfer-return-dispatch="'+t.id+'">Despachar devolução</button>':'')+(t.returnProcess.status==="DISPATCHED"&&$p("location").value===t.sourceLocation.id&&can("STOCK_TRANSFER_RECEIVE")?'<button type="button" class="button button-primary" data-transfer-return-receive="'+t.id+'">Confirmar recebimento da devolução</button>':''):'')+(incident.status==="RESOLVED"&&!incident.physicalReceipt&&$p("location").value===t.destinationLocation.id&&can("STOCK_TRANSFER_RECEIVE")?'<button type="button" class="button button-primary" data-transfer-incident-physical="'+t.id+'">Confirmar destinação física</button>':'')+'<p class="muted">'+(incident.physicalReceipt?'Conferência física registrada. Quantidades em quarentena e devolução permanecem indisponíveis.':'Estoque de destino bloqueado. Nenhuma quantidade foi creditada.')+'</p></section>':'')+(t.status==="REQUESTED"?'<button type="button" class="button button-primary" data-transfer-review="'+t.id+'" data-decision="APPROVE" '+(t.requestedById===currentUser.id?"disabled":"") +'>Aprovar</button> <button type="button" class="button button-outline" data-transfer-review="'+t.id+'" data-decision="REJECT" '+(t.requestedById===currentUser.id?"disabled":"")+'>Rejeitar</button>'+(t.requestedById===currentUser.id?'<button type="button" class="button button-outline" data-transfer-cancel="'+t.id+'">Cancelar solicitação</button>':''):'')+(t.status==="APPROVED"?'<button type="button" class="button button-primary" data-transfer-dispatch="'+t.id+'" '+(t.approvedById===currentUser.id?"disabled":"")+'>Registrar despacho</button>':'')+(t.status==="DISPATCHED"?'<button type="button" class="button button-primary" data-transfer-receive="'+t.id+'" '+(t.dispatchedById===currentUser.id?"disabled":"")+'>Conferir recebimento</button> <button type="button" class="button button-outline" data-transfer-incident-report="'+t.id+'" '+($p("location").value!==t.destinationLocation.id||t.dispatchedById===currentUser.id?"disabled":"")+'>Registrar divergência</button>':'')+'</article>'}).join(""):'<p class="muted">Nenhuma transferência relacionada a esta farmácia.</p>';
  $p("transfers").querySelectorAll("[data-transfer-review],[data-transfer-dispatch]").forEach(el=>el.disabled=!can("STOCK_TRANSFER_APPROVE"));
  $p("transfers").querySelectorAll("[data-transfer-receive],[data-transfer-incident-report]").forEach(el=>el.disabled=!can("STOCK_TRANSFER_RECEIVE"));
 }
 async function loadPickupChanges(){
  const locationId=$p("location").value;if(!locationId)return;
  const d=await api("/api/admin/pharmacy/pickup-changes?locationId="+encodeURIComponent(locationId));
  state.pickupChanges=d.changes||[];
  const labels={REQUESTED:"Aguardando análise",APPROVED:"Aprovada — aguardando despacho",IN_TRANSIT:"Em trânsito",PENDING:"Pendente — ocorrência em resolução",COMPLETED:"Concluída",REJECTED:"Não aprovada",CANCELLED:"Cancelada"};
  $p("pickup-changes").innerHTML=state.pickupChanges.length?state.pickupChanges.map(x=>'<article class="appointment-row"><div class="dashboard-appointment-top"><b>'+esc(x.reservation.batch.medication.name)+' · '+esc(x.reservation.batch.medication.concentration||"")+'</b><span class="status-pill">'+esc(labels[x.status]||x.status)+'</span></div><p>Cidadão: '+esc(x.patientRecord.name)+' · CPF ***'+esc(x.patientRecord.cpfLast4||"—")+' · CNS ***'+esc(x.patientRecord.susLast4||"—")+'</p><p>Quantidade reservada: '+x.reservation.quantity+' · Lote: '+esc(x.reservation.batch.batchNumber)+'</p><p>Origem: '+esc(x.sourceLocation.name)+' · Destino: '+esc(x.destinationLocation.name)+'</p>'+(x.requestNote?'<p>Motivo: '+esc(x.requestNote)+'</p>':'')+(x.pendingReason?'<div class="location-note"><b>Pendência</b><p>'+esc(x.pendingReason)+'</p></div>':'')+(x.transfer?'<p>Transferência: '+esc(x.transfer.status)+'</p>':'')+(x.status==="REQUESTED"&&x.sourceLocationId===locationId&&can("STOCK_TRANSFER_APPROVE")?'<button type="button" class="button button-primary" data-pickup-change-approve="'+x.id+'">Aprovar e encaminhar transferência</button>':'')+(x.status==="PENDING"&&x.transfer?.status==="RECEIVED"&&x.destinationLocationId===locationId&&can("STOCK_TRANSFER_RECEIVE")?'<button type="button" class="button button-primary" data-pickup-change-complete="'+x.id+'">Revalidar e concluir mudança</button>':'')+'</article>').join(""):'<p class="muted">Nenhuma solicitação de mudança de retirada relacionada a esta farmácia.</p>';
 }
 async function loadAll(){
  const locationId=$p("location").value;if(!locationId)return;
  $p("message").textContent="Atualizando estoque e operações...";
  try{const canReadStock=["REPORT_VIEW","TECHNICAL_REVIEW","DISPENSE","STOCK_RECEIVE","INVENTORY_COUNT","STOCK_ADJUST_REQUEST","STOCK_ADJUST_APPROVE","STOCK_TRANSFER_REQUEST","STOCK_TRANSFER_APPROVE","STOCK_TRANSFER_RECEIVE"].some(can);await Promise.all([canReadStock?loadStock():Promise.resolve(),canReadStock?loadMovements():Promise.resolve(),(can("TECHNICAL_REVIEW")||can("DISPENSE"))?loadReservations():Promise.resolve(),can("TECHNICAL_REVIEW")?loadCitizenRequests():Promise.resolve(),can("TECHNICAL_REVIEW")?loadReservationRules():Promise.resolve(),adminMode?loadAdminMedications():Promise.resolve(),loadMedications(),can("INVENTORY_COUNT")||can("STOCK_ADJUST_APPROVE")?loadInventory():Promise.resolve(),can("STOCK_TRANSFER_REQUEST")||can("STOCK_TRANSFER_APPROVE")||can("STOCK_TRANSFER_RECEIVE")?loadTransfers():Promise.resolve(),(can("TECHNICAL_REVIEW")||can("STOCK_TRANSFER_APPROVE")||can("STOCK_TRANSFER_RECEIVE"))?loadPickupChanges():Promise.resolve()]);if(!canReadStock)$p("batches").innerHTML='<p class="muted">Seu perfil não possui permissão de consulta ao estoque deste estabelecimento.</p>';
   $p("rule-admin").hidden=!adminMode;$p("receipt").closest("section").hidden=!can("STOCK_RECEIVE");$p("reservation-form").closest("section").hidden=!(can("TECHNICAL_REVIEW")||can("DISPENSE"));$p("citizen-request-section").hidden=!can("TECHNICAL_REVIEW");$p("reservation-form").hidden=!can("TECHNICAL_REVIEW");$p("patient-query").closest(".form-grid").hidden=!can("TECHNICAL_REVIEW");$p("patient-results").closest("label").hidden=!can("TECHNICAL_REVIEW");$p("inventory-start").closest("section").hidden=!(can("INVENTORY_COUNT")||can("STOCK_ADJUST_APPROVE"));$p("inventory-start").hidden=!can("INVENTORY_COUNT");$p("transfer-form").hidden=!can("STOCK_TRANSFER_REQUEST");$p("destination").disabled=!can("STOCK_TRANSFER_REQUEST");
   $p("message").textContent="Dados atualizados. O saldo disponível já desconta as reservas ativas; o saldo físico só diminui quando a entrega é confirmada."}
  catch(e){$p("message").textContent=e.message}
 }
 $p("patient-search").addEventListener("click",loadPatientLookup);
 $p("rule-medication").addEventListener("change",loadAdminRules);$p("rule-program").addEventListener("change",loadAdminRules);
 $p("rule-form").addEventListener("submit",async e=>{
  e.preventDefault();const medicationId=$p("rule-medication").value,locationId=$p("location").value,program=$p("rule-program").value;
  const requiredDocuments=$p("rule-documents").value.split(",").map(x=>x.trim()).filter(Boolean);
  const body={enabled:$p("rule-enabled").checked,requiresColdChain:$p("rule-cold").checked,storageConfirmed:$p("rule-storage").checked,authorizationReference:$p("rule-reference").value.trim()||null,authorizationAuthority:$p("rule-authority").value.trim()||null,validFrom:$p("rule-from").value||null,validUntil:$p("rule-until").value||null,requiredDocuments,reservationHours:Number($p("rule-hours").value),notes:$p("rule-notes").value.trim()||null};
  try{const d=await api("/api/admin/pharmacy/medications/"+medicationId+"/rules/"+locationId+"/"+program,{method:"PUT",body:JSON.stringify(body)});toast(d.message);await loadAdminRules();await loadReservationRules()}catch(x){toast(x.message,"error")}
 });$p("reserve-batch").addEventListener("change",renderRequiredDocuments);$p("reserve-program").addEventListener("change",renderRequiredDocuments);
 $p("reservation-form").addEventListener("submit",async e=>{
  e.preventDefault();const patientRecordId=$p("patient-results").value,batchId=$p("reserve-batch").value,quantity=Number($p("reserve-quantity").value);
  if(!patientRecordId){toast("Selecione o cidadão após a busca.","error");return}
  if(!$p("reserve-docs").checked){toast("Confirme a conferência dos documentos.","error");return}
  try{const d=await api("/api/admin/pharmacy/locations/"+$p("location").value+"/reservations",{method:"POST",body:JSON.stringify({patientRecordId,batchId,quantity,program:$p("reserve-program").value,prescriptionReference:$p("reserve-prescription").value.trim()||null,documentsConfirmed:true,confirmedDocuments:[...$p("required-documents").querySelectorAll("[data-required-document]:checked")].map(x=>x.value),notes:$p("reserve-notes").value.trim()||null,citizenRequestId:e.currentTarget.dataset.citizenRequestId||null})});toast(d.message);e.currentTarget.reset();delete e.currentTarget.dataset.citizenRequestId;$p("patient-results").value="";await Promise.all([loadReservations(),loadStock(),loadCitizenRequests()])}catch(x){toast(x.message,"error")}
 });
 $p("citizen-requests").addEventListener("click",async e=>{
  const prepare=e.target.closest("[data-citizen-request-prepare]"),action=e.target.closest("[data-citizen-request-action]");
  if(action){
   const request=state.citizenRequests.find(x=>x.id===action.dataset.citizenRequest);if(!request)return;
   let note=prompt(action.dataset.citizenRequestAction==="WAITING_DOCUMENTS"?"Informe quais documentos precisam ser apresentados:":action.dataset.citizenRequestAction==="REJECTED"?"Informe a justificativa da recusa:": "Informe uma observação da análise (mínimo 5 caracteres):");
   if(!note||note.trim().length<5)return;
   try{const d=await api("/api/admin/pharmacy/citizen-requests/"+request.id+"/review",{method:"PATCH",body:JSON.stringify({status:action.dataset.citizenRequestAction,reviewNotes:note.trim()})});toast(d.message);await loadCitizenRequests()}catch(x){toast(x.message,"error")}return;
  }
  if(prepare){
   const request=state.citizenRequests.find(x=>x.id===prepare.dataset.citizenRequestPrepare);if(!request)return;
   const batches=state.batches.filter(b=>b.medicationId===request.medicationId&&b.status==="AVAILABLE"&&b.availableQuantity>0&&new Date(b.expiresAt)>new Date());
   if(!batches.length){toast("Não há lote disponível deste medicamento nesta farmácia. O pedido permanece em análise.","error");return}
   $p("patient-results").innerHTML='<option value="'+request.patientRecord.id+'">'+esc(request.patientRecord.name)+' · CPF ***'+esc(request.patientRecord.cpfLast4||"—")+' · CNS ***'+esc(request.patientRecord.susLast4||"—")+'</option>';
   $p("patient-results").value=request.patientRecord.id;
   $p("reserve-batch").innerHTML='<option value="">Selecione o lote</option>'+batches.map(b=>'<option value="'+b.id+'">'+esc(b.medication.name)+' · '+esc(b.batchNumber)+' · disponível '+b.availableQuantity+'</option>').join("");
   $p("reserve-quantity").value=request.requestedQuantity;$p("reserve-program").value=request.program;$p("reserve-prescription").value=request.prescriptionReference||"";
   $p("reservation-form").dataset.citizenRequestId=request.id;
   renderRequiredDocuments();
   $p("reservation-form").scrollIntoView({behavior:"smooth",block:"center"});
   toast("Confira o lote, os documentos e a quantidade antes de criar a reserva.");
  }
 });
 $p("reservations").addEventListener("click",async e=>{
  const dispense=e.target.closest("[data-reservation-dispense]"),release=e.target.closest("[data-reservation-release]");
  if(release){const reason=prompt("Informe o motivo do cancelamento/liberação (mínimo 5 caracteres):");if(!reason||reason.trim().length<5)return;try{const d=await api("/api/admin/pharmacy/reservations/"+release.dataset.reservationRelease+"/release",{method:"POST",body:JSON.stringify({reason:reason.trim()})});toast(d.message);await Promise.all([loadReservations(),loadStock()])}catch(x){toast(x.message,"error")}return}
  if(dispense){const reservation=state.reservations.find(x=>x.id===dispense.dataset.reservationDispense);if(!reservation)return;if(!confirm("Confirme que identificou presencialmente o cidadão "+reservation.patientRecord.name+" e que os documentos e a entrega física do medicamento foram conferidos. A confirmação dará baixa definitiva no estoque."))return;const documentReference=prompt("Referência do documento/receita (deixe vazio se não se aplica):",reservation.prescriptionReference||"");if(documentReference===null)return;try{const d=await api("/api/admin/pharmacy/reservations/"+reservation.id+"/dispense",{method:"POST",body:JSON.stringify({identityConfirmed:true,documentsConfirmed:true,documentReference:documentReference.trim()||null})});toast(d.message);await Promise.all([loadReservations(),loadStock(),loadMovements()])}catch(x){toast(x.message,"error")}}
 });
 $p("location").addEventListener("change",()=>{state.transferItems=[];state.patients=[];renderTransferCart();$p("patient-results").innerHTML='<option value="">Busque e selecione o cidadão</option>';loadAll()});$p("refresh").addEventListener("click",loadAll);
 $p("receipt").addEventListener("submit",async e=>{
  e.preventDefault();const form=e.currentTarget,fd=new FormData(form),body=Object.fromEntries(fd.entries());
  body.medicationId=$p("medication").value;body.quantity=Number(body.quantity);
  if(!body.manufacturedAt)delete body.manufacturedAt;
  try{const d=await api("/api/admin/pharmacy/locations/"+$p("location").value+"/stock/receipts",{method:"POST",body:JSON.stringify(body)});toast(d.message);form.reset();await loadAll()}catch(x){toast(x.message,"error")}
 });
 $p("batches").addEventListener("change",async e=>{
  const select=e.target.closest("[data-batch-status]");if(!select||!select.value)return;
  const reason=prompt("Informe o motivo da alteração de situação do lote (mínimo 5 caracteres):");if(!reason||reason.trim().length<5){select.value="";return}
  try{const d=await api("/api/admin/pharmacy/locations/"+$p("location").value+"/stock/batches/"+select.dataset.batchStatus+"/status",{method:"PATCH",body:JSON.stringify({status:select.value,reason:reason.trim()})});toast(d.message);await loadStock()}catch(x){toast(x.message,"error");select.value=""}
 });
 $p("batches").addEventListener("click",async e=>{
  const button=e.target.closest("[data-loss-save]");if(!button)return;
  const id=button.dataset.lossSave,quantity=Number($p("batches").querySelector('[data-loss-quantity="'+id+'"]').value),reason=$p("batches").querySelector('[data-loss-reason="'+id+'"]').value.trim();
  try{const d=await api("/api/admin/pharmacy/locations/"+$p("location").value+"/stock/batches/"+id+"/losses",{method:"POST",body:JSON.stringify({quantity,reason})});toast(d.message);await loadStock()}catch(x){toast(x.message,"error")}
 });
 $p("inventory-start").addEventListener("click",async()=>{
  try{const d=await api("/api/admin/pharmacy/locations/"+$p("location").value+"/inventory",{method:"POST",body:JSON.stringify({note:$p("inventory-note").value.trim()})});toast(d.message);$p("inventory-note").value="";await loadInventory()}catch(x){toast(x.message,"error")}
 });
 $p("inventories").addEventListener("submit",async e=>{
  const form=e.target.closest(".pharmacy-count-form");if(!form)return;e.preventDefault();
  const fd=new FormData(form),countedQuantity=Number(fd.get("countedQuantity")),discrepancyReason=String(fd.get("discrepancyReason")||"").trim();
  try{const d=await api("/api/admin/pharmacy/inventory/"+form.dataset.session+"/counts/"+form.dataset.count,{method:"PATCH",body:JSON.stringify({countedQuantity,discrepancyReason})});toast(d.message);await loadInventory()}catch(x){toast(x.message,"error")}
 });
 $p("inventories").addEventListener("click",async e=>{
  const submit=e.target.closest("[data-inventory-submit]"),review=e.target.closest("[data-inventory-review]");
  if(submit){try{const d=await api("/api/admin/pharmacy/inventory/"+submit.dataset.inventorySubmit+"/submit",{method:"POST",body:JSON.stringify({})});toast(d.message);await loadInventory()}catch(x){toast(x.message,"error")}}
   if(review){const note=prompt("Informe o motivo da decisão (mínimo 5 caracteres):");if(!note||note.trim().length<5)return;try{const d=await api("/api/admin/pharmacy/inventory/"+review.dataset.inventoryReview+"/review",{method:"POST",body:JSON.stringify({decision:review.dataset.decision,reviewNote:note.trim()})});toast(d.message);await loadInventory();await loadStock()}catch(x){toast(x.message,"error")}}
 });
 function renderTransferCart(){
  $p("transfer-cart").innerHTML=state.transferItems.length?state.transferItems.map((item,index)=>'<article class="appointment-row"><b>'+esc(item.name)+'</b><p>Lote '+esc(item.batchNumber)+' · '+item.quantity+' unidades</p><button type="button" class="button button-outline" data-transfer-remove="'+index+'">Remover</button></article>').join(""):'<p class="muted">Nenhum lote adicionado à transferência.</p>';
 }
 $p("transfer-add").addEventListener("click",()=>{
  const sourceBatchId=$p("transfer-batch").value,quantity=Number($p("transfer-quantity").value),batch=state.batches.find(x=>x.id===sourceBatchId);
  if(!batch||!Number.isInteger(quantity)||quantity<1||quantity>batch.quantityOnHand){toast("Selecione um lote disponível e informe uma quantidade válida.","error");return}
  if(state.transferItems.some(x=>x.sourceBatchId===sourceBatchId)){toast("Este lote já foi adicionado. Remova-o para alterar a quantidade.","error");return}
  state.transferItems.push({sourceBatchId,quantity,name:batch.medication.name,batchNumber:batch.batchNumber});renderTransferCart();$p("transfer-quantity").value="";$p("transfer-batch").value="";
 });
 $p("transfer-cart").addEventListener("click",e=>{
  const button=e.target.closest("[data-transfer-remove]");if(!button)return;state.transferItems.splice(Number(button.dataset.transferRemove),1);renderTransferCart();
 });
 $p("transfer-form").addEventListener("submit",async e=>{
  e.preventDefault();const destinationLocationId=$p("destination").value;
  if(!state.transferItems.length){toast("Adicione pelo menos um lote à transferência.","error");return}
  try{const d=await api("/api/admin/pharmacy/transfers",{method:"POST",body:JSON.stringify({sourceLocationId:$p("location").value,destinationLocationId,requestNote:$p("transfer-note").value.trim(),items:state.transferItems.map(({sourceBatchId,quantity})=>({sourceBatchId,quantity}))})});toast(d.message);state.transferItems=[];renderTransferCart();e.currentTarget.reset();await loadTransfers()}catch(x){toast(x.message,"error")}
 });
 $p("pickup-changes").addEventListener("click",async e=>{
  const approve=e.target.closest("[data-pickup-change-approve]"),complete=e.target.closest("[data-pickup-change-complete]");
  if(!approve&&!complete)return;
  if(approve){const note=prompt("Observação da aprovação (opcional):");if(note===null)return;approve.disabled=true;try{const d=await api("/api/admin/pharmacy/pickup-changes/"+encodeURIComponent(approve.dataset.pickupChangeApprove)+"/approve",{method:"POST",body:JSON.stringify({note:note.trim()||null})});toast(d.message);await Promise.all([loadPickupChanges(),loadTransfers()]);}catch(error){toast(error.message,"error");approve.disabled=false;}}
  if(complete){const note=prompt("Descreva como a pendência foi resolvida e a quantidade integral foi conferida (mínimo 10 caracteres):");if(!note||note.trim().length<10)return;complete.disabled=true;try{const d=await api("/api/admin/pharmacy/pickup-changes/"+encodeURIComponent(complete.dataset.pickupChangeComplete)+"/complete",{method:"POST",body:JSON.stringify({note:note.trim()})});toast(d.message);await loadAll();}catch(error){toast(error.message,"error");complete.disabled=false;}}
 });
 $p("transfers").addEventListener("click",async e=>{
  const review=e.target.closest("[data-transfer-review]"),dispatch=e.target.closest("[data-transfer-dispatch]"),receive=e.target.closest("[data-transfer-receive]"),cancel=e.target.closest("[data-transfer-cancel]"),incidentReview=e.target.closest("[data-transfer-incident-review]"),incidentResolve=e.target.closest("[data-transfer-incident-resolve]"),incidentReport=e.target.closest("[data-transfer-incident-report]"),incidentPhysical=e.target.closest("[data-transfer-incident-physical]"),returnDispatch=e.target.closest("[data-transfer-return-dispatch]"),returnReceive=e.target.closest("[data-transfer-return-receive]"),quarantineRelease=e.target.closest("[data-transfer-quarantine-release]");
  if(cancel){const reason=prompt("Informe a justificativa do cancelamento (mínimo 5 caracteres):");if(!reason||reason.trim().length<5)return;if(!confirm("Cancelar esta solicitação de transferência? Nenhum estoque será alterado."))return;try{const d=await api("/api/admin/pharmacy/transfers/"+cancel.dataset.transferCancel+"/cancel",{method:"POST",body:JSON.stringify({reason:reason.trim()})});toast(d.message);await loadTransfers()}catch(x){toast(x.message,"error")}}
  if(review){const note=prompt("Informe o motivo da decisão (mínimo 5 caracteres):");if(!note||note.trim().length<5)return;try{const d=await api("/api/admin/pharmacy/transfers/"+review.dataset.transferReview+"/approve",{method:"POST",body:JSON.stringify({decision:review.dataset.decision,note:note.trim()})});toast(d.message);await loadTransfers()}catch(x){toast(x.message,"error")}}
  if(dispatch){const documentReference=prompt("Informe o documento de despacho:");if(!documentReference?.trim())return;try{const d=await api("/api/admin/pharmacy/transfers/"+dispatch.dataset.transferDispatch+"/dispatch",{method:"POST",body:JSON.stringify({documentReference:documentReference.trim()})});toast(d.message);await loadAll()}catch(x){toast(x.message,"error")}}
  if(receive){const transfer=state.transfers.find(t=>t.id===receive.dataset.transferReceive);if(!transfer)return;const documentReference=prompt("Informe o documento de recebimento:");if(!documentReference?.trim())return;const items=[];for(const it of transfer.items){const raw=prompt("Informe a quantidade fisicamente conferida de "+it.sourceBatch.medication.name+" (lote "+it.sourceBatch.batchNumber+"). Quantidade enviada: "+it.quantity, String(it.quantity));if(raw===null)return;const receivedQuantity=Number(raw);if(!Number.isInteger(receivedQuantity)||receivedQuantity<1){toast("Informe uma quantidade inteira positiva.","error");return}items.push({itemId:it.id,receivedQuantity})}try{const d=await api("/api/admin/pharmacy/transfers/"+transfer.id+"/receive",{method:"POST",body:JSON.stringify({documentReference:documentReference.trim(),items})});toast(d.message);await loadAll()}catch(x){toast(x.message,"error")}}




   if(quarantineRelease){const transfer=state.transfers.find(t=>t.id===quarantineRelease.dataset.transferQuarantineRelease);if(!transfer?.incident?.physicalReceipt)return;const itemId=quarantineRelease.dataset.itemId;const physical=transfer.incident.physicalReceipt.items.find(x=>x.itemId===itemId);if(!physical)return;const raw=prompt("Quantidade a liberar da quarentena. Limite originalmente registrado: "+physical.quarantineQuantity,String(physical.quarantineQuantity));if(raw===null)return;if(!/^\\d+$/.test(raw.trim()))return toast("Informe uma quantidade inteira válida.","error");const quantity=Number(raw.trim());if(quantity<1)return toast("A quantidade deve ser maior que zero.","error");const documentReference=prompt("Referência do documento de liberação:");if(!documentReference?.trim())return;const reason=prompt("Justificativa técnica da liberação (mínimo 10 caracteres):");if(!reason||reason.trim().length<10)return;if(!confirm("Liberar esta quantidade da quarentena após a avaliação? A operação será auditada e não altera o saldo físico."))return;try{const d=await api("/api/admin/pharmacy/transfers/"+transfer.id+"/incident/quarantine-release",{method:"POST",body:JSON.stringify({itemId,quantity,documentReference:documentReference.trim(),reason:reason.trim()})});toast(d.message);await loadAll()}catch(x){toast(x.message,"error")}}
   if(returnDispatch){const transfer=state.transfers.find(t=>t.id===returnDispatch.dataset.transferReturnDispatch);if(!transfer?.returnProcess)return;const documentReference=prompt("Documento de despacho da devolução:");if(!documentReference?.trim())return;if(!confirm("Despachar os itens segregados para devolução? O estoque da origem só será creditado após o recebimento físico."))return;try{const d=await api("/api/admin/pharmacy/transfers/"+transfer.id+"/return/dispatch",{method:"POST",body:JSON.stringify({documentReference:documentReference.trim()})});toast(d.message);await loadTransfers()}catch(x){toast(x.message,"error")}}
   if(returnReceive){const transfer=state.transfers.find(t=>t.id===returnReceive.dataset.transferReturnReceive);if(!transfer?.returnProcess)return;const documentReference=prompt("Documento de recebimento da devolução na origem:");if(!documentReference?.trim())return;if(!confirm("Confirmar que os itens da devolução chegaram fisicamente à farmácia de origem?"))return;try{const d=await api("/api/admin/pharmacy/transfers/"+transfer.id+"/return/receive",{method:"POST",body:JSON.stringify({documentReference:documentReference.trim()})});toast(d.message);await loadTransfers()}catch(x){toast(x.message,"error")}}
   if(incidentPhysical){const transfer=state.transfers.find(t=>t.id===incidentPhysical.dataset.transferIncidentPhysical);if(!transfer?.incident?.resolutionItems)return;const resolution=transfer.incident.resolutionItems;const items=[];const askPhysical=(message,expected)=>{const raw=prompt(message,String(expected));if(raw===null)return null;if(!/^\\d+$/.test(raw.trim()))return NaN;return Number(raw.trim())};for(const it of transfer.items){const d=resolution.find(x=>x.itemId===it.id);if(!d){toast("Decisão da ocorrência incompleta.","error");return}const label=it.sourceBatch.medication.name+" · lote "+it.sourceBatch.batchNumber;const accepted=askPhysical(label+" · quantidade íntegra aceita:",d.acceptedQuantity);if(accepted===null)return;if(!Number.isInteger(accepted)||accepted<0)return toast("Quantidade aceita inválida.","error");const quarantine=askPhysical(label+" · quantidade em quarentena:",d.quarantineQuantity);if(quarantine===null)return;if(!Number.isInteger(quarantine)||quarantine<0)return toast("Quantidade em quarentena inválida.","error");const returned=askPhysical(label+" · quantidade separada para devolução:",d.returnQuantity);if(returned===null)return;if(!Number.isInteger(returned)||returned<0)return toast("Quantidade para devolução inválida.","error");const missing=askPhysical(label+" · quantidade faltante:",d.missingQuantity);if(missing===null)return;if(!Number.isInteger(missing)||missing<0)return toast("Quantidade faltante inválida.","error");items.push({itemId:it.id,acceptedQuantity:accepted,quarantineQuantity:quarantine,returnQuantity:returned,missingQuantity:missing})}const documentReference=prompt("Referência do documento da conferência física:");if(!documentReference?.trim())return;if(!confirm("Confirmar a destinação física conforme decisão aprovada? Os itens em quarentena e para devolução continuarão indisponíveis."))return;try{const d=await api("/api/admin/pharmacy/transfers/"+transfer.id+"/incident/physical-receipt",{method:"POST",body:JSON.stringify({documentReference:documentReference.trim(),items})});toast(d.message);await loadTransfers()}catch(x){toast(x.message,"error")}}
   if(incidentReport){const transfer=state.transfers.find(t=>t.id===incidentReport.dataset.transferIncidentReport);if(!transfer)return;const documentReference=prompt("Informe a referência do documento de conferência:");if(!documentReference?.trim())return;const incidentType=prompt("Tipo da ocorrência: QUANTITY_SHORTAGE, QUANTITY_EXCESS, DAMAGE, TEMPERATURE, EXPIRED, PACKAGING ou OTHER","QUANTITY_SHORTAGE");if(!["QUANTITY_SHORTAGE","QUANTITY_EXCESS","DAMAGE","TEMPERATURE","EXPIRED","PACKAGING","OTHER"].includes(incidentType))return;const details=prompt("Descreva a divergência observada (mínimo 10 caracteres):");if(!details||details.trim().length<10)return;const items=[];for(const it of transfer.items){const receivedRaw=prompt("Quantidade fisicamente recebida de "+it.sourceBatch.medication.name+" · lote "+it.sourceBatch.batchNumber+". Despachada: "+it.quantity,String(it.quantity));if(receivedRaw===null)return;const receivedQuantity=Number(receivedRaw);if(!Number.isInteger(receivedQuantity)||receivedQuantity<0||receivedQuantity>1000000){toast("Informe uma quantidade inteira válida.","error");return}if(receivedQuantity>it.quantity&&incidentType!=="QUANTITY_EXCESS"){toast("Quantidade acima do despacho exige o tipo de ocorrência QUANTITY_EXCESS.","error");return}const condition=prompt("Condição do item: INTACT, DAMAGED, EXPIRED, MISSING ou OTHER","INTACT");if(!["INTACT","DAMAGED","EXPIRED","MISSING","OTHER"].includes(condition))return;items.push({itemId:it.id,dispatchedQuantity:it.quantity,receivedQuantity,condition})}if(items.every(x=>x.receivedQuantity===x.dispatchedQuantity&&x.condition==="INTACT")){toast("Não foi identificada divergência. Use a conferência normal.","error");return}if(!confirm("Registrar a ocorrência? A transferência ficará bloqueada e nenhum item será lançado no estoque."))return;try{const d=await api("/api/admin/pharmacy/transfers/"+transfer.id+"/incident",{method:"POST",body:JSON.stringify({documentReference:documentReference.trim(),incidentType,details:details.trim(),items})});toast(d.message);await loadTransfers()}catch(x){toast(x.message,"error")}}
   if(incidentReview){const note=prompt("Registre a justificativa para iniciar a análise da ocorrência (mínimo 10 caracteres):");if(!note||note.trim().length<10)return;try{const d=await api("/api/admin/pharmacy/transfers/"+incidentReview.dataset.transferIncidentReview+"/incident/review",{method:"POST",body:JSON.stringify({note:note.trim()})});toast(d.message);await loadTransfers()}catch(x){toast(x.message,"error")}}
  if(incidentResolve){const transfer=state.transfers.find(t=>t.id===incidentResolve.dataset.transferIncidentResolve);if(!transfer?.incident)return;const reported=transfer.incident.reportedItems||[];const items=[];for(const it of transfer.items){const report=reported.find(x=>x.itemId===it.id);if(!report){toast("Dados da ocorrência incompletos.","error");return}const label=it.sourceBatch.medication.name+" · lote "+it.sourceBatch.batchNumber+" · enviado "+it.quantity+" · conferido "+report.receivedQuantity;const askQuantity=(message,initial)=>{const raw=prompt(message,String(initial));if(raw===null)return null;if(!/^\\d+$/.test(raw.trim()))return NaN;return Number(raw.trim())};const accepted=askQuantity(label+"\nQuantidade íntegra aceita:",report.condition==="INTACT"?Math.min(report.receivedQuantity,it.quantity):0);if(accepted===null)return;if(!Number.isInteger(accepted)||accepted<0)return toast("Informe uma quantidade inteira válida.","error");const quarantine=askQuantity("Quantidade recebida que ficará em quarentena:",report.condition==="INTACT"?Math.max(0,report.receivedQuantity-it.quantity):report.receivedQuantity);if(quarantine===null)return;if(!Number.isInteger(quarantine)||quarantine<0)return toast("Informe uma quantidade inteira válida.","error");const returned=askQuantity("Quantidade recebida separada para devolução:",0);if(returned===null)return;if(!Number.isInteger(returned)||returned<0)return toast("Informe uma quantidade inteira válida.","error");const missing=askQuantity("Quantidade não localizada (faltante):",Math.max(0,it.quantity-report.receivedQuantity));if(missing===null)return;if(!Number.isInteger(missing)||missing<0)return toast("Informe uma quantidade inteira válida.","error");items.push({itemId:it.id,acceptedQuantity:accepted,quarantineQuantity:quarantine,returnQuantity:returned,missingQuantity:missing})}const documentReference=prompt("Referência do documento da decisão:");if(!documentReference?.trim())return;const note=prompt("Justificativa da decisão (mínimo 20 caracteres):");if(!note||note.trim().length<20)return;if(!confirm("Registrar a decisão sem movimentar estoque? Nenhuma quantidade será creditada automaticamente."))return;try{const d=await api("/api/admin/pharmacy/transfers/"+transfer.id+"/incident/resolve",{method:"POST",body:JSON.stringify({documentReference:documentReference.trim(),note:note.trim(),items})});toast(d.message);await loadTransfers()}catch(x){toast(x.message,"error")}}
 });
 renderTransferCart();
 try{await loadLocations()}catch(e){$p("message").textContent=e.message}
}

function showAdminView(target){document.querySelectorAll("#admin-area .admin-view, #admin-view-vaccines").forEach(v=>v.hidden=v.id!=="admin-view-"+target);if(target==="units")setTimeout(()=>{ensureUnitMap();if(unitMap)unitMap.invalidateSize()},80);document.querySelectorAll("[data-admin-target]").forEach(a=>{const active=a.dataset.adminTarget===target;a.classList.toggle("active",active);if(active)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")});if(target==="periods")loadPeriodDoctors();if(target==="vaccines")loadCampaigns();if(target==="pharmacy"){loadPharmacyLocations();loadMedicationCatalog();loadRenameReference()}if(target==="stock"){mountPharmacyOperations("admin-pharmacy",true)}}
const adminMenuToggle=$("#admin-menu-toggle"),adminSidebar=$("#admin-sidebar"),adminBackdrop=$("#admin-menu-backdrop");
$("#coordinator-refresh")?.addEventListener("click",loadCoordinatorDashboard);

$("#admin-overview-refresh")?.addEventListener("click",async()=>{
 const button=$("#admin-overview-refresh");
 button.disabled=true;button.textContent="Atualizando...";
 try{await Promise.all([loadStaff(),loadAdminAppointments(),loadUnits()]);renderAdminOverview();toast("Indicadores atualizados.","success")}
 catch(error){toast(error.message,"error")}
 finally{button.disabled=false;button.textContent="Atualizar indicadores"}
});
document.querySelectorAll("[data-admin-target]").forEach(button=>{if(button.tagName!=="BUTTON"||!button.closest("#admin-view-overview"))return;button.addEventListener("click",()=>showAdminView(button.dataset.adminTarget))});

function closeAdminMenu({restoreFocus=true}={}){const wasOpen=adminSidebar?.classList.contains("open");adminSidebar?.classList.remove("open");adminBackdrop?.classList.remove("show");if(adminBackdrop)adminBackdrop.hidden=true;adminMenuToggle?.setAttribute("aria-expanded","false");if(adminMenuToggle){adminMenuToggle.innerHTML='<span aria-hidden="true">☰</span><span class="admin-menu-label">Menu</span>';adminMenuToggle.setAttribute("aria-label","Abrir menu administrativo");if(restoreFocus&&wasOpen)adminMenuToggle.focus()}}
if(adminMenuToggle&&adminSidebar){adminMenuToggle.onclick=()=>{const open=!adminSidebar.classList.contains("open");if(open){adminSidebar.classList.add("open");adminBackdrop.hidden=false;requestAnimationFrame(()=>{adminBackdrop.classList.add("show");adminSidebar.querySelector("[data-admin-target]")?.focus()});adminMenuToggle.setAttribute("aria-expanded","true");adminMenuToggle.innerHTML='<span aria-hidden="true">×</span><span class="admin-menu-label">Fechar</span>';adminMenuToggle.setAttribute("aria-label","Fechar menu administrativo")}else closeAdminMenu()};adminBackdrop.onclick=()=>closeAdminMenu();adminSidebar.querySelectorAll("[data-admin-target]").forEach(link=>link.addEventListener("click",e=>{e.preventDefault();showAdminView(link.dataset.adminTarget);closeAdminMenu({restoreFocus:false});history.replaceState(null,"",link.getAttribute("href"))}));document.addEventListener("keydown",e=>{if(!adminSidebar.classList.contains("open"))return;if(e.key==="Escape"){e.preventDefault();closeAdminMenu();return}if(e.key==="Tab"){const focusable=[...adminSidebar.querySelectorAll('a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el=>el.getClientRects().length);if(!focusable.length)return;const first=focusable[0],last=focusable[focusable.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}})}
$("#logout").onclick=async()=>{try{await api("/api/auth/logout",{method:"POST"})}finally{location.replace("/")}};
function saoPauloDateKey(value){
 const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(value));
 const part=type=>parts.find(item=>item.type===type)?.value||"";
 return part("year")+"-"+part("month")+"-"+part("day");
}
function renderAdminOverview(){
 const metrics=$("#admin-overview-metrics");
 if(!metrics)return;
 const activeUnits=adminUnits.filter(unit=>unit.active);
 const activeStaff=adminStaff.filter(person=>person.active);
 const doctors=activeStaff.filter(person=>person.role==="DOCTOR");
 const pending2fa=activeStaff.filter(person=>!person.twoFactorOn);
 const today=saoPauloDateKey(new Date());
 const todaysAppointments=adminAppointments.filter(item=>saoPauloDateKey(item.startsAt)===today);
 const scheduledToday=todaysAppointments.filter(item=>item.status==="SCHEDULED");
 const cards=[
  ["Unidades ativas",activeUnits.length,adminUnits.length+" cadastradas","building-2"],
  ["Profissionais ativos",activeStaff.length,doctors.length+" médicos","users"],
  ["Atendimentos hoje",scheduledToday.length,todaysAppointments.length+" registros na agenda","calendar-check"],
  ["2FA pendente",pending2fa.length,"Acessos ativos sem segundo fator","shield-alert"]
 ];
 metrics.innerHTML=cards.map(([label,value,note,icon])=>'<article class="admin-metric-card"><span class="admin-metric-icon" aria-hidden="true">'+({ "building-2":"▦",users:"♙","calendar-check":"▣","shield-alert":"◈"}[icon]||"•")+'</span><div><span>'+label+'</span><strong>'+value+'</strong><small>'+esc(note)+'</small></div></article>').join("");
 const unitAlerts=[];
 for(const unit of activeUnits){
  const reasons=[];
  if(!unit.operatingHours?.length)reasons.push("expediente não configurado");
  if(!(unit.doctors||[]).some(doctor=>doctor.active!==false))reasons.push("nenhum médico ativo vinculado");
  if(reasons.length)unitAlerts.push({name:unit.name,municipality:unit.municipality,reasons});
 }
 $("#admin-overview-unit-alerts").innerHTML=unitAlerts.length?unitAlerts.map(item=>'<article class="admin-overview-alert"><b>'+esc(item.name)+'</b><span>'+esc(item.municipality)+'</span><small>'+esc(item.reasons.join(" · "))+'</small></article>').join(""):'<p class="admin-overview-empty">Nenhuma pendência estrutural identificada nas unidades ativas.</p>';
 $("#admin-overview-security").innerHTML=pending2fa.length?pending2fa.slice(0,6).map(person=>'<article class="admin-overview-alert"><b>'+esc(person.name)+'</b><span>'+esc(({DOCTOR:"Médico",NURSE:"Enfermagem",RECEPTIONIST:"Recepção",PHARMACIST:"Farmácia",COORDINATOR:"Coordenação"}[person.role])||"Profissional")+'</span><small>Autenticação em duas etapas pendente</small></article>').join("")+(pending2fa.length>6?'<p class="muted">E mais '+(pending2fa.length-6)+' profissionais.</p>':""):'<p class="admin-overview-empty">Todos os profissionais ativos estão com 2FA habilitado.</p>';
 const time=value=>new Date(value).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",timeZone:"America/Sao_Paulo"});
 const agenda=scheduledToday.slice().sort((a,b)=>new Date(a.startsAt)-new Date(b.startsAt)).slice(0,8);
 $("#admin-overview-appointments").innerHTML=agenda.length?agenda.map(item=>'<article class="admin-overview-agenda-row"><b>'+time(item.startsAt)+'</b><span>'+esc(item.doctor||"Médico não informado")+'</span><small>'+esc(item.unit||"Unidade não informada")+'</small></article>').join(""):'<p class="admin-overview-empty">Não há atendimentos agendados para hoje.</p>';
}
function clinicalRecordFormMarkup(kind,id,complaint){
 return '<form class="doctor-clinical-form" data-doctor-record-kind="'+kind+'" data-doctor-record-id="'+id+'" hidden>'+
  '<h4>Registro clínico da consulta</h4>'+
  '<p class="muted">Revise os dados e registre somente informações avaliadas. Ao salvar, o registro será assinado e a consulta será concluída.</p>'+
  '<label>Queixa e histórico<textarea name="complaintHistory" rows="3" maxlength="4000" required>'+esc(complaint||"")+'</textarea></label>'+
  '<label>Avaliação médica<textarea name="evaluation" rows="4" maxlength="6000" required placeholder="Registre sua avaliação clínica."></textarea></label>'+
  '<label>Diagnóstico<textarea name="diagnosis" rows="3" maxlength="3000" placeholder="Preencha quando houver diagnóstico definido."></textarea></label>'+
  '<label>Conduta e orientações<textarea name="conduct" rows="3" maxlength="6000" required placeholder="Registre a conduta adotada e as orientações fornecidas."></textarea></label>'+
  '<div class="doctor-orders-grid">'+
   '<section class="doctor-order-section"><h5>Prescrições</h5><p class="muted">Um item por linha, com medicamento, concentração, dose, via, frequência e duração.</p><textarea name="prescriptions" rows="4" maxlength="1200" placeholder="Medicamento — dose — via — frequência — duração"></textarea></section>'+
   '<section class="doctor-order-section"><h5>Exames</h5><p class="muted">Um exame por linha, incluindo indicação quando aplicável.</p><textarea name="exams" rows="4" maxlength="1200" placeholder="Exame solicitado — indicação"></textarea></section>'+
   '<section class="doctor-order-section"><h5>Encaminhamentos</h5><p class="muted">Um encaminhamento por linha, com especialidade e motivo.</p><textarea name="referrals" rows="4" maxlength="1200" placeholder="Especialidade — motivo — destino"></textarea></section>'+
  '</div>'+
  '<div class="staff-person-actions"><button class="button button-primary" type="submit">Assinar registro e concluir consulta</button></div>'+
 '</form>';
}
async function loadDoctorAppointments(){
 const d=await api("/api/appointments");
 $("#doctor-appointments").innerHTML=d.appointments.length?d.appointments.map(a=>{
  const recordButton=a.status==="SCHEDULED"&&a.checkInStatus==="CALLED"?'<div class="staff-person-actions"><button class="button button-primary" type="button" data-doctor-toggle-appointment="'+a.id+'">Registrar consulta</button></div>'+clinicalRecordFormMarkup("appointment",a.id,""):a.status==="SCHEDULED"?'<p class="muted">'+(a.checkInStatus==="WAITING"?"Chegada confirmada. Aguardando a recepção chamar o cidadão.":"Aguardando confirmação de chegada e chamada pela recepção.")+'</p>':"";
  return '<article class="appointment-row doctor-appointment-card"><div class="reception-queue-person"><b>'+esc(a.patient?.name||"Paciente")+'</b><span class="reception-status">'+esc(a.status)+'</span></div><p>'+new Date(a.startsAt).toLocaleString("pt-BR")+' · '+esc(a.specialty)+' · '+esc(a.unit)+'</p><p>CPF: '+esc(a.patient?.cpf||"—")+' · Cartão SUS: '+esc(a.patient?.susCard||"—")+'</p><p>Telefone: '+esc(a.patient?.phone||"—")+'</p>'+recordButton+'</article>';
 }).join(""):"<p class='muted'>Nenhum atendimento vinculado à sua agenda.</p>";
}
async function loadDoctorUnits(){
 const select=$("#doctor-unit");
 if(!select)return;
 try{
  const {units}=await api("/api/doctor/units");
  select.innerHTML='<option value="">Selecione sua unidade</option>'+units.map(unit=>'<option value="'+unit.id+'">'+esc(unit.name)+' · '+esc(unit.municipality)+'</option>').join("");
  if(units.length===1)select.value=units[0].id;
  await loadDoctorEncounters();
 }catch(error){$("#doctor-encounters").innerHTML='<p class="form-error" role="alert">'+esc(error.message)+'</p>'}
}
async function loadDoctorEncounters(){
 const unitId=$("#doctor-unit")?.value||"",list=$("#doctor-encounters");
 if(!list)return;
 if(!unitId){list.innerHTML='<p class="muted">Selecione uma unidade vinculada para consultar a fila médica.</p>';return}
 list.innerHTML='<p class="muted">Carregando consultas...</p>';
 try{
  const {encounters}=await api("/api/doctor/encounters?"+new URLSearchParams({unitId}).toString());
  list.innerHTML=encounters.length?encounters.map(item=>{
   const patient=item.patientRecord||{},triage=item.triageRecords?.[0];
   const triageInfo=triage
    ?'<div class="location-note doctor-triage-summary"><b>Triagem de enfermagem · versão '+triage.version+'</b><p>'+esc(triage.symptoms||triage.notes||"Sem relato textual registrado.")+'</p><p>'+(triage.systolicBp!==null&&triage.systolicBp!==undefined?'PA '+triage.systolicBp+'/'+triage.diastolicBp+' mmHg · ':'')+(triage.temperatureC!==null&&triage.temperatureC!==undefined?'Temperatura '+triage.temperatureC+' °C · ':'')+(triage.weightKg!==null&&triage.weightKg!==undefined?'Peso '+triage.weightKg+' kg':'')+'</p><small>Registrada por '+esc(triage.recordedBy?.name||"Enfermagem")+' em '+new Date(triage.recordedAt).toLocaleString("pt-BR")+'</small></div>'
    :'<p class="muted">'+(item.triageDecision==="WAIVED"?"Triagem dispensada no fluxo da recepção.":"Não há registro de triagem disponível para esta consulta.")+'</p>';
   const action=item.status==="WAITING_FOR_SERVICE"
    ?'<div class="staff-person-actions"><button class="button button-primary" type="button" data-doctor-start="'+item.id+'">Iniciar consulta</button></div>'
    :clinicalRecordFormMarkup("encounter",item.id,item.reason);
   return '<article class="appointment-row doctor-encounter-card"><div class="reception-queue-person"><b>'+esc(patient.name||"Cidadão")+'</b><span class="reception-status">'+(item.status==="IN_SERVICE"?"Em consulta":"Aguardando médico")+'</span></div><p>'+new Date(item.arrivalAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+' · '+esc(patient.birthDate?new Date(patient.birthDate).toLocaleDateString("pt-BR"):"Nascimento não informado")+'</p><p><b>Motivo informado na recepção:</b> '+esc(item.reason)+'</p>'+triageInfo+(patient.id?'<div class="staff-person-actions"><button class="button button-outline" type="button" data-history-patient="'+patient.id+'">Consultar histórico clínico</button></div><div data-clinical-history hidden></div>':"")+action+'</article>';
  }).join(""):'<p class="muted">Nenhuma consulta aguardando atendimento nesta unidade.</p>';
 }catch(error){list.innerHTML='<p class="form-error" role="alert">'+esc(error.message)+'</p>'}
}
$("#doctor-unit")?.addEventListener("change",loadDoctorEncounters);
$("#doctor-refresh")?.addEventListener("click",loadDoctorEncounters);
$("#doctor-area")?.addEventListener("click",async event=>{
 const start=event.target.closest("[data-doctor-start]");
 if(start){
  start.disabled=true;
  try{const result=await api("/api/doctor/encounters/"+start.dataset.doctorStart+"/start",{method:"POST"});toast(result.message,"success");await loadDoctorEncounters()}
  catch(error){toast(error.message,"error");start.disabled=false}
  return;
 }
 const history=event.target.closest("[data-history-patient]");
 if(history){await openClinicalHistory(history,"DOCTOR",$("#doctor-unit")?.value||"");return}
 const toggle=event.target.closest("[data-doctor-toggle-appointment]");
 if(toggle){const form=toggle.closest("article")?.querySelector(".doctor-clinical-form");if(form){form.hidden=false;toggle.hidden=true;form.querySelector('[name="complaintHistory"]')?.focus()}}
});
$("#doctor-area")?.addEventListener("submit",async event=>{
 const form=event.target.closest("form.doctor-clinical-form");
 if(!form)return;
 event.preventDefault();
 const value=name=>form.elements[name].value.trim();
 const lines=name=>value(name).split(/\r?\n/).map(item=>item.trim()).filter(Boolean);
 const body={complaintHistory:value("complaintHistory"),evaluation:value("evaluation"),diagnosis:value("diagnosis"),conduct:value("conduct"),prescriptions:lines("prescriptions"),exams:lines("exams"),referrals:lines("referrals")};
 const kind=form.dataset.doctorRecordKind,id=form.dataset.doctorRecordId;
 const endpoint=kind==="encounter"?"/api/doctor/encounters/"+id+"/clinical-record":"/api/doctor/appointments/"+id+"/clinical-record";
 const button=form.querySelector('button[type="submit"]');
 if(button){button.disabled=true;button.textContent="Assinando registro..."}
 try{
  const result=await api(endpoint,{method:"POST",body:JSON.stringify(body)});
  toast(result.message,"success");
  if(kind==="encounter")await loadDoctorEncounters();else await loadDoctorAppointments();
 }catch(error){toast(error.message,"error");if(button){button.disabled=false;button.textContent="Assinar registro e concluir consulta"}}
});

async function loadAdminAppointments(){const d=await api("/api/appointments");adminAppointments=d.appointments;renderAdminOverview();$("#admin-appointments").innerHTML=d.appointments.map(a=>'<article class="appointment-row"><b>'+esc(a.patient?.name||"Paciente")+'</b><p>'+new Date(a.startsAt).toLocaleString("pt-BR")+' · '+esc(a.doctor)+' · '+esc(a.unit)+'</p><p>CPF: '+esc(a.patient?.cpf||"—")+' · Status: '+esc(a.status)+'</p></article>').join("")||"<p>Nenhum agendamento cadastrado.</p>"}
async function loadStaff(){const d=await api("/api/admin/staff");adminStaff=d.staff;renderAdminOverview();$("#staff-select").innerHTML='<option value="">Selecione</option>'+d.staff.map(x=>'<option value="'+x.id+'">'+esc(x.name)+' · '+esc(x.role)+' · 2FA: '+(x.twoFactorOn?"ativo":"pendente")+'</option>').join("");renderStaffControls();if($("#assignment-staff"))$("#assignment-staff").innerHTML='<option value="">Selecione um profissional</option>'+adminStaff.filter(x=>["NURSE","RECEPTIONIST","PHARMACIST","COORDINATOR"].includes(x.role)&&x.active).map(x=>'<option value="'+x.id+'">'+esc(x.name)+' · '+esc(x.role)+'</option>').join("")}
function renderStaffControls(){const list=$("#staff-list"),people=adminStaff.filter(x=>["DOCTOR","NURSE","RECEPTIONIST","PHARMACIST","COORDINATOR"].includes(x.role));list.innerHTML=people.length?people.map(x=>'<article class="appointment-row staff-person-card"><div class="staff-person-info"><b>'+esc(x.name)+'</b><p><span class="staff-role-tag">'+(({DOCTOR:"Médico",NURSE:"Enfermeiro(a)",RECEPTIONIST:"Recepcionista",PHARMACIST:"Farmacêutico(a)",COORDINATOR:"Coordenador(a)"}[x.role])||"Profissional")+'</span><span class="staff-status-tag '+(x.active?"is-active":"is-inactive")+'">'+(x.active?"Acesso ativo":"Acesso desativado")+'</span><span class="staff-2fa-tag">2FA: '+(x.twoFactorOn?"Ativo":"Pendente")+'</span></p>'+(x.role==="DOCTOR"?'<p><b>Especialidades:</b> '+(x.doctorSpecialties?.length?x.doctorSpecialties.map(s=>esc(s.name)+(s.isPrimary?' (principal)':'')).join(" · "):'Não cadastradas')+'</p>':'')+'</div><div class="staff-person-actions">'+(x.role==="DOCTOR"?'<button class="button button-outline" type="button" data-staff-specialties="'+x.id+'">Editar especialidades</button>':'')+'<button class="button '+(x.active?"button-outline":"button-primary")+'" type="button" data-staff-toggle="'+x.id+'" data-active="'+x.active+'">'+(x.active?"Desativar acesso":"Reativar acesso")+'</button></div></article>').join(""):'<p class="muted">Nenhum profissional cadastrado.</p>';list.querySelectorAll("[data-staff-specialties]").forEach(button=>button.onclick=async()=>{const person=adminStaff.find(x=>x.id===button.dataset.staffSpecialties);if(!person)return;const current=(person.doctorSpecialties||[]).map(s=>s.name).join(", ");const value=prompt("Informe as especialidades de "+person.name+", separadas por vírgula. A primeira será a principal.",current);if(value===null)return;const specialties=value.split(",").map(x=>x.trim()).filter(Boolean);try{const result=await api("/api/admin/staff/"+person.id+"/specialties",{method:"PATCH",body:JSON.stringify({specialties})});toast(result.message);await Promise.all([loadStaff(),loadDoctors()])}catch(error){toast(error.message,"error")}});list.querySelectorAll("[data-staff-toggle]").forEach(button=>button.onclick=async()=>{const activating=button.dataset.active!=="true",person=adminStaff.find(x=>x.id===button.dataset.staffToggle),action=activating?"reativar":"desativar";if(!confirm("Deseja "+action+" "+(person?.name||"este profissional")+"? "+(activating?"Confira a agenda antes de publicar novos horários.":"Novos agendamentos serão bloqueados. Consultas já marcadas e histórico serão preservados.")))return;try{const result=await api("/api/admin/staff/"+button.dataset.staffToggle+"/status",{method:"PATCH",body:JSON.stringify({active:activating})});toast(result.message);await Promise.all([loadStaff(),loadDoctors(),loadUnits()])}catch(error){toast(error.message,"error")}})}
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
async function loadUnits(){const d=await api("/api/admin/units");adminUnits=d.units;renderAdminOverview();if($("#pharmacy-health-unit"))$("#pharmacy-health-unit").innerHTML='<option value="">Não vinculada diretamente a uma unidade</option>'+adminUnits.map(u=>'<option value="'+u.id+'">'+esc(u.name)+' · '+esc(u.municipality)+(u.active?"":" · inativa")+'</option>').join("");if($("#new-unit"))$("#new-unit").innerHTML="<option value=\"\">Selecione a unidade</option>"+adminUnits.filter(u=>u.active).map(u=>"<option value=\""+u.id+"\">"+esc(u.name)+" · "+esc(u.municipality)+"</option>").join("");if($("#new-units"))$("#new-units").innerHTML=adminUnits.filter(u=>u.active).map(u=>"<option value=\""+u.id+"\">"+esc(u.name)+" · "+esc(u.municipality)+"</option>").join("");if($("#assignment-unit"))$("#assignment-unit").innerHTML='<option value="">Selecione uma unidade</option>'+adminUnits.map(u=>'<option value="'+u.id+'">'+esc(u.name)+' · '+esc(u.municipality)+'</option>').join("");if($("#assignment-staff"))$("#assignment-staff").innerHTML='<option value="">Selecione um profissional</option>'+adminStaff.filter(x=>["NURSE","RECEPTIONIST","PHARMACIST","COORDINATOR"].includes(x.role)&&x.active).map(x=>'<option value="'+x.id+'">'+esc(x.name)+' · '+esc(x.role)+'</option>').join("");$("#unit-list").innerHTML=adminUnits.length?adminUnits.map(u=>'<article class="appointment-row unit-admin-card"><div class="unit-admin-heading"><b>'+esc(u.name)+'</b><span class="staff-status-tag '+(u.active?'is-active':'is-inactive')+'">'+(u.active?'Disponível':'Inativa / em preparação')+'</span></div><p>'+esc(u.address)+' · '+esc(u.municipality)+'</p><p>Telefone: '+esc(u.phone||"Não informado")+' · Abrangência: '+esc(u.coverageArea||"Não definida")+'</p>'+unitCalendarSummary(u)+'<div class="unit-doctors-section"><b>Equipe vinculada</b><div class="unit-doctor-list">'+(u.staffMembers?.length?u.staffMembers.map(x=>'<div class="unit-doctor-row"><span class="unit-doctor-name">'+esc(x.user.name)+' · '+esc(x.user.role)+(x.user.active?"":" · inativo")+(x.user.twoFactorOn?" · 2FA ativo":" · 2FA pendente")+'</span><button class="button button-outline button-small" type="button" data-unassign-staff="'+u.id+'" data-unassign-user="'+x.user.id+'">Remover</button></div>').join(""):"<p class=\'muted\'>Nenhum profissional vinculado.</p>")+'</div></div><p><b>Localização:</b> '+(u.latitude!=null&&u.longitude!=null?u.latitude.toFixed(5)+', '+u.longitude.toFixed(5):'Não cadastrada')+'</p><button class="button button-outline" type="button" data-unit-edit-location="'+u.id+'">Editar dados/localização</button><div class="unit-doctors-section"><b>Médicos vinculados</b><div class="unit-doctor-list">'+(u.doctors.length?u.doctors.map(x=>'<div class="unit-doctor-row"><span class="unit-doctor-name">'+esc(x.name)+(x.active===false?' · profissional inativo':'')+'</span><button class="button button-outline button-small" type="button" data-unassign-unit="'+u.id+'" data-unassign-doctor="'+x.id+'">Remover desta unidade</button></div>').join(""):"<p class='muted'>Nenhum médico vinculado.</p>")+'</div></div><div class="unit-admin-actions"><button class="button '+(u.active?'button-outline':'button-primary')+'" type="button" data-unit-toggle="'+u.id+'" data-active="'+u.active+'">'+(u.active?'Desativar unidade':'Ativar unidade')+'</button></div></article>').join(""):"<p class='muted'>Nenhuma unidade cadastrada.</p>";const unitOptions='<option value="">Selecione uma unidade</option>'+adminUnits.map(u=>'<option value="'+u.id+'">'+esc(u.name)+' — '+esc(u.municipality)+'</option>').join("");$("#assignment-unit").innerHTML=unitOptions;$("#period-unit").innerHTML='<option value="">Selecione uma unidade ativa</option>'+adminUnits.filter(u=>u.active).map(u=>'<option value="'+u.id+'">'+esc(u.name)+' — '+esc(u.municipality)+'</option>').join("")+adminUnits.filter(u=>!u.active).map(u=>'<option value="" disabled>'+esc(u.name)+' — inativa (ative em Unidades)</option>').join("");loadPeriodDoctors();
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
$("#unit-list").querySelectorAll("[data-unit-toggle]").forEach(b=>b.onclick=async()=>{const activating=b.dataset.active!=="true",unit=adminUnits.find(x=>x.id===b.dataset.unitToggle);if(!confirm("Deseja "+(activating?"ativar ":"desativar ")+(unit?.name||"esta unidade")+"? "+(activating?"Confira os dados e os vínculos antes de disponibilizar a unidade.":"Novos agendamentos serão bloqueados. Consultas já marcadas e histórico serão preservados.")))return;try{const result=await api("/api/admin/units/"+b.dataset.unitToggle,{method:"PATCH",body:JSON.stringify({active:activating})});toast(result.message);await loadUnits()}catch(e){toast(e.message,"error")}});$("#unit-list").querySelectorAll("[data-unassign-unit]").forEach(b=>b.onclick=async()=>{const unit=adminUnits.find(x=>x.id===b.dataset.unassignUnit),doctor=unit?.doctors.find(x=>x.id===b.dataset.unassignDoctor);if(!confirm("Remover "+(doctor?.name||"este médico")+" apenas da unidade "+(unit?.name||"selecionada")+"? As consultas já marcadas serão preservadas."))return;try{const result=await api("/api/admin/units/"+b.dataset.unassignUnit+"/doctors/"+b.dataset.unassignDoctor,{method:"DELETE"});toast(result.message);await loadUnits()}catch(e){toast(e.message,"error")}})}


const medicationClassLabels={BASIC:"Básico",SPECIALIZED:"Especializado",CONTROLLED:"Controlado",OTHER:"Outro"};
const medicationOriginLabels={MUNICIPAL:"Cadastro municipal",RENAME:"Referência RENAME"};
let medicationCatalogItems=[];
function renderMedicationCatalog(){
 const list=$("#medication-catalog-list");if(!list)return;
 const query=($("#medication-catalog-search")?.value||"").trim().toLocaleLowerCase("pt-BR");
 const origin=$("#medication-catalog-origin-filter")?.value||"ALL";
 const filtered=medicationCatalogItems.filter(m=>{
  const originMatches=origin==="ALL"||m.catalogOrigin===origin;
  const searchable=[m.name,m.activeIngredient,m.concentration,m.pharmaceuticalForm,m.presentation,m.sourceEdition,m.fundingComponent,m.sourceKey].filter(Boolean).join(" ").toLocaleLowerCase("pt-BR");
  return originMatches&&(!query||searchable.includes(query));
 });
 const renameCount=medicationCatalogItems.filter(m=>m.catalogOrigin==="RENAME").length;
 const count=$("#medication-catalog-count");
 if(count)count.textContent=filtered.length+" resultado(s) exibido(s) · "+renameCount+" registro(s) de referência RENAME no catálogo. A origem RENAME não representa estoque ou disponibilidade.";
 list.innerHTML=filtered.length?filtered.map(m=>{
  const image=m.images?.[0],imageMarkup=image?'<img class="medication-card-image" src="/api/admin/pharmacy/medications/'+encodeURIComponent(m.id)+'/image" alt="'+esc(image.altText||("Imagem de "+m.name))+'" loading="lazy">':'<div class="medication-card-image medication-card-image-empty" role="img" aria-label="Imagem ainda não cadastrada"><span aria-hidden="true">＋</span><small>Imagem não cadastrada</small></div>';
  return '<article class="appointment-row staff-person-card medication-card"><div class="medication-card-visual">'+imageMarkup+'</div><div class="staff-person-info"><b>'+esc(m.name)+'</b><p>'+esc(m.activeIngredient)+' · '+esc(m.concentration)+' · '+esc(m.pharmaceuticalForm)+'</p><p>'+esc(m.presentation)+' · Unidade: '+esc(m.unitOfMeasure)+'</p><p><span class="staff-role-tag">'+esc(medicationClassLabels[m.classification]||m.classification)+'</span> <span class="staff-status-tag '+(m.active?"is-active":"is-inactive")+'">'+(m.active?"Ativo":"Inativo")+'</span> <span class="staff-role-tag">'+esc(medicationOriginLabels[m.catalogOrigin]||"Origem não identificada")+'</span></p>'+(m.catalogOrigin==="RENAME"?'<p class="muted">'+esc(m.sourceEdition||"Edição não informada")+(m.fundingComponent?" · "+esc(m.fundingComponent):"")+(m.sourceReference?" · Fonte: "+esc(m.sourceReference):"")+(m.sourceKey?" · Chave: "+esc(m.sourceKey):"")+"</p>":"")+'<p class="muted">Código: '+esc(m.code||"Não informado")+' · Regras por farmácia: '+(m._count?.pharmacyRules||0)+'</p></div><div class="medication-card-actions"><label class="button button-outline medication-image-picker" for="medication-image-'+esc(m.id)+'">'+(image?"Trocar imagem":"Adicionar imagem")+'</label><input id="medication-image-'+esc(m.id)+'" class="medication-image-input" type="file" accept="image/png,image/jpeg,image/webp" data-medication-image="'+esc(m.id)+'" aria-label="Selecionar imagem para '+esc(m.name)+'">'+(m.active?'<button class="button button-outline" type="button" data-medication-disable="'+esc(m.id)+'">Inativar</button>':'')+'</div></article>';
 }).join(""):'<p class="muted">'+(origin==="RENAME"?"Nenhum medicamento de referência RENAME foi cadastrado até o momento. A lista nacional ainda não foi importada para o Saúde Perto.":"Nenhum medicamento encontrado com esses filtros.")+'</p>';
 list.querySelectorAll("[data-medication-disable]").forEach(button=>button.onclick=async()=>{const item=medicationCatalogItems.find(x=>x.id===button.dataset.medicationDisable);if(!item||!confirm("Inativar "+item.name+"? O cadastro e as referências serão preservados."))return;try{const result=await api("/api/admin/pharmacy/medications/"+item.id,{method:"PATCH",body:JSON.stringify({active:false})});toast(result.message);await loadMedicationCatalog()}catch(e){toast(e.message,"error")}});
 list.querySelectorAll("[data-medication-image]").forEach(input=>input.addEventListener("change",async()=>{
  const file=input.files?.[0];if(!file)return;
  if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>5*1024*1024){toast("Escolha uma imagem PNG, JPG ou WebP de até 5 MB.","error");input.value="";return}
  try{const result=await api("/api/admin/pharmacy/medications/"+encodeURIComponent(input.dataset.medicationImage)+"/image",{method:"POST",headers:{"Content-Type":file.type},body:file});toast(result.message,"success");await loadMedicationCatalog()}catch(error){toast(error.message,"error")}finally{input.value=""}
 }));
}
async function loadMedicationCatalog(){
 const list=$("#medication-catalog-list");if(!list)return;
 list.innerHTML='<p class="muted">Carregando catálogo...</p>';
 try{const d=await api("/api/admin/pharmacy/medications");medicationCatalogItems=d.medications||[];renderMedicationCatalog()}
 catch(e){list.innerHTML='<p class="form-error">'+esc(e.message)+'</p>'}
}
$("#medication-catalog-search")?.addEventListener("input",renderMedicationCatalog);
$("#medication-catalog-origin-filter")?.addEventListener("change",renderMedicationCatalog);
let renameReferenceItems=[];
async function loadRenameReference(){
 const results=$("#rename-reference-results");if(!results)return;
 try{
  const q=encodeURIComponent($("#rename-reference-search")?.value?.trim()||"");
  const data=await api("/api/admin/pharmacy/rename-reference?q="+q);
  renameReferenceItems=data.items||[];
  renderRenameReference(data.total||0);
 }catch(e){results.innerHTML='<p class="form-error">'+esc(e.message)+'</p>'}
}
function renderRenameReference(total=renameReferenceItems.length){
 const results=$("#rename-reference-results"),status=$("#rename-reference-status");if(!results)return;
 if(status)status.textContent=total+" registro(s) encontrado(s) nesta consulta. Referência nacional não representa estoque, aquisição ou disponibilidade municipal.";
 results.innerHTML=renameReferenceItems.length?renameReferenceItems.map(item=>'<article class="appointment-row staff-person-card"><div class="staff-person-info"><b>'+esc(item.dcb)+'</b><p>'+esc(item.concentration)+' · '+esc(item.pharmaceuticalForm)+'</p><p><span class="staff-role-tag">'+esc(item.fundingComponent)+'</span> '+(item.fundingGroup?'<span class="staff-role-tag">'+esc(item.fundingGroup)+'</span>':"")+' <span class="staff-role-tag">Anexo '+esc(item.annex)+'</span></p><p class="muted">'+(item.atcCode?"ATC: "+esc(item.atcCode)+" · ":"")+esc(item.sourceEdition)+' · '+esc(item.sourceReference)+'</p></div></article>').join(""):'<p class="muted">Nenhum registro encontrado. A base RENAME ainda não foi carregada ou não há correspondência para a pesquisa.</p>';
}
$("#rename-reference-search")?.addEventListener("input",()=>{clearTimeout(renameSearchDebounce);renameSearchDebounce=setTimeout(loadRenameReference,250)});
let renameSearchDebounce;
function parseRenameCsv(text){
 const rows=[];let row=[],cell="",quoted=false,closedQuote=false;
 for(let i=0;i<text.length;i++){
  const c=text[i],n=text[i+1];
  if(quoted){
   if(c==='"'&&n==='"'){cell+='"';i++}
   else if(c==='"'){quoted=false;closedQuote=true}
   else cell+=c;
   continue;
  }
  if(c==='"'){
   if(cell.length||closedQuote)throw new Error("CSV inválido: aspas em posição inesperada.");
   quoted=true;
  }else if(c===","){row.push(cell);cell="";closedQuote=false}
  else if(c==="\n"||c==="\r"){
   if(c==="\r"&&n==="\n")i++;
   row.push(cell);
   if(row.some(v=>v.trim()))rows.push(row);
   row=[];cell="";closedQuote=false;
  }else{
   if(closedQuote&&!/\s/.test(c))throw new Error("CSV inválido: há conteúdo após o fechamento de aspas.");
   if(!closedQuote)cell+=c;
  }
 }
 if(quoted)throw new Error("CSV inválido: existe um campo com aspas não fechadas.");
 row.push(cell);if(row.some(v=>v.trim()))rows.push(row);
 if(rows.length<2)throw new Error("O CSV precisa conter cabeçalho e pelo menos um medicamento.");
 const headers=rows.shift().map(v=>v.trim().replace(/^\uFEFF/,""));
 const required=["sourceKey","dcb","concentration","pharmaceuticalForm","fundingComponent","annex","sourceEdition","sourceReference"];
 if(new Set(headers).size!==headers.length)throw new Error("CSV inválido: existem nomes de coluna repetidos.");
 if(required.some(k=>!headers.includes(k)))throw new Error("Cabeçalhos obrigatórios: "+required.join(", "));
 const allowedAnnexes=new Set(["I","II","III","V"]);
 return rows.map((cols,index)=>{
  if(cols.length!==headers.length)throw new Error("CSV inválido na linha "+(index+2)+": quantidade de colunas diferente do cabeçalho.");
  const record=Object.fromEntries(headers.map((k,i)=>[k,cols[i].trim()]));
  for(const key of required)if(!record[key])throw new Error("Campo obrigatório vazio na linha "+(index+2)+": "+key+".");
  if(!allowedAnnexes.has(record.annex))throw new Error("Anexo inválido na linha "+(index+2)+". Use I, II, III ou V; o Anexo IV contém insumos.");
  return record;
 });
}
$("#rename-reference-file")?.addEventListener("change",async event=>{
 const file=event.target.files?.[0];if(!file)return;
 const status=$("#rename-reference-status");
 try{
  if(file.size>2*1024*1024)throw new Error("O CSV deve ter no máximo 2 MB.");
  const records=parseRenameCsv(await file.text());
  if(records.length>2000)throw new Error("Importe no máximo 2.000 registros por arquivo.");
  if(status)status.textContent="Validando "+records.length+" registro(s) antes da importação...";
  const result=await api("/api/admin/pharmacy/rename-reference/import",{method:"POST",body:JSON.stringify({records})});
  toast(result.message,"success");
  if(status)status.textContent=result.message+" Incluídos: "+result.created+" · Atualizados: "+result.updated+".";
  await loadRenameReference();
 }catch(e){toast(e.message,"error");if(status)status.textContent=e.message}
 finally{event.target.value=""}
});
$("#med-classification")?.addEventListener("change",()=>{$("#med-controlled-wrap").hidden=$("#med-classification").value!=="CONTROLLED"});
function syncMedicationOriginFields(){const rename=$("#med-origin")?.value==="RENAME";["#med-source-edition-wrap","#med-funding-wrap","#med-source-key-wrap","#med-source-reference-wrap"].forEach(selector=>{if($(selector))$(selector).hidden=!rename});if($("#med-source-edition"))$("#med-source-edition").required=rename;if($("#med-source-reference"))$("#med-source-reference").required=rename}
$("#med-origin")?.addEventListener("change",syncMedicationOriginFields);syncMedicationOriginFields();
$("#medication-catalog-form")?.addEventListener("submit",async e=>{
 e.preventDefault();const message=$("#medication-catalog-message");message.textContent="";
 const classification=$("#med-classification").value;
 const body={code:$("#med-code").value.trim()||null,name:$("#med-name").value,activeIngredient:$("#med-ingredient").value,concentration:$("#med-concentration").value,pharmaceuticalForm:$("#med-form").value,presentation:$("#med-presentation").value,unitOfMeasure:$("#med-unit").value,classification,requiresPrescription:$("#med-prescription").checked,controlledCategory:classification==="CONTROLLED"?($("#med-controlled-category").value||null):null,storageInstructions:$("#med-storage").value||null,catalogOrigin:$("#med-origin").value,sourceEdition:$("#med-origin").value==="RENAME"?($("#med-source-edition").value.trim()||null):null,fundingComponent:$("#med-origin").value==="RENAME"?($("#med-funding").value.trim()||null):null,sourceKey:$("#med-origin").value==="RENAME"?($("#med-source-key").value.trim()||null):null,sourceReference:$("#med-origin").value==="RENAME"?($("#med-source-reference").value.trim()||null):null};
 try{const d=await api("/api/admin/pharmacy/medications",{method:"POST",body:JSON.stringify(body)});message.textContent=d.message;e.target.reset();$("#med-controlled-wrap").hidden=true;syncMedicationOriginFields();$("#med-prescription").checked=true;await loadMedicationCatalog()}catch(x){message.textContent=x.message}
});


const pharmacyPermissionLabels={COUNTER_INTAKE:"Recepção administrativa",DOCUMENT_VIEW:"Visualizar documentos",TECHNICAL_REVIEW:"Avaliação técnica",DISPENSE:"Dispensação",STOCK_RECEIVE:"Receber estoque",STOCK_TRANSFER_REQUEST:"Solicitar transferência",STOCK_TRANSFER_APPROVE:"Aprovar/despachar transferência",STOCK_TRANSFER_RECEIVE:"Conferir recebimento",STOCK_ADJUST_REQUEST:"Solicitar bloqueio/perda/ajuste",STOCK_ADJUST_APPROVE:"Aprovar ajustes",INVENTORY_COUNT:"Contagem de inventário",REPORT_VIEW:"Consultar saldos e relatórios",MANAGE_CATALOG:"Gerenciar catálogo",MANAGE_LOCAL_RULES:"Gerenciar regras locais"};
async function loadPharmacyPermissions(){
 const locationId=$("#pharmacy-permission-location")?.value,list=$("#pharmacy-permission-list");
 if(!list)return;
 if(!locationId){list.innerHTML='<p class="muted">Selecione uma farmácia para consultar.</p>';return}
 list.innerHTML='<p class="muted">Carregando permissões...</p>';
 try{
  const d=await api("/api/admin/pharmacy/locations/"+locationId+"/permissions"),now=Date.now();
  list.innerHTML=d.permissions.length?d.permissions.map(p=>{
   const expired=p.validUntil&&new Date(p.validUntil).getTime()<=now,revoked=Boolean(p.revokedAt),active=p.user.active&&!expired&&!revoked&&new Date(p.validFrom).getTime()<=now;
   const status=revoked?"Revogada":expired?"Expirada":active?"Vigente":"Não vigente";
   return '<article class="appointment-row staff-person-card"><div class="staff-person-info"><b>'+esc(p.user.name)+'</b><p>'+esc(p.user.role)+' · 2FA: '+(p.user.twoFactorOn?"Ativo":"Pendente")+'</p><p>'+esc(pharmacyPermissionLabels[p.permission]||p.permission)+' · <span class="staff-status-tag '+(active?"is-active":"is-inactive")+'">'+status+'</span></p><p class="muted">Motivo: '+esc(p.reason)+' · Concedida em '+new Date(p.createdAt).toLocaleDateString("pt-BR")+(p.validUntil?' · Validade: '+new Date(p.validUntil).toLocaleDateString("pt-BR"):" · Sem data final")+'</p></div><div class="staff-person-actions">'+(!revoked?'<button class="button button-outline" type="button" data-pharmacy-permission-revoke="'+p.id+'">Revogar</button>':'')+'</div></article>';
  }).join(""):'<p class="muted">Nenhuma permissão cadastrada para esta farmácia.</p>';
 }catch(e){list.innerHTML='<p class="form-error">'+esc(e.message)+'</p>'}
}
function updatePharmacyPermissionUsers(){
 const role=$("#pharmacy-permission-type")?.value,select=$("#pharmacy-permission-user");if(!select)return;
 const basic=["COUNTER_INTAKE","DOCUMENT_VIEW"].includes(role);
 const people=(adminStaff||[]).filter(x=>x.active&&(basic?["RECEPTIONIST","PHARMACIST"].includes(x.role):x.role==="PHARMACIST"));
 select.innerHTML='<option value="">Selecione um profissional</option>'+people.map(x=>'<option value="'+x.id+'">'+esc(x.name)+' · '+esc(x.role)+' · 2FA: '+(x.twoFactorOn?"ativo":"pendente")+'</option>').join("");
}
$("#pharmacy-permission-location")?.addEventListener("change",loadPharmacyPermissions);
$("#pharmacy-permission-type")?.addEventListener("change",updatePharmacyPermissionUsers);
$("#pharmacy-permission-form")?.addEventListener("submit",async e=>{
 e.preventDefault();const message=$("#pharmacy-permission-message");message.textContent="";
 const locationId=$("#pharmacy-permission-location").value,userId=$("#pharmacy-permission-user").value,validUntil=$("#pharmacy-permission-until").value,reason=$("#pharmacy-permission-reason").value.trim();
 try{
  if(!locationId||!userId)throw Error("Selecione a farmácia e o profissional.");
  const permission=$("#pharmacy-permission-type").value;
  const d=await api("/api/admin/pharmacy/locations/"+locationId+"/permissions",{method:"POST",body:JSON.stringify({userId,permission,validUntil:validUntil?new Date(validUntil+"T23:59:59-03:00").toISOString():undefined,reason})});
  message.textContent=d.message;e.target.reset();updatePharmacyPermissionUsers();await loadPharmacyPermissions();
 }catch(x){message.textContent=x.message}
});
$("#pharmacy-permission-list")?.addEventListener("click",async e=>{
 const button=e.target.closest("[data-pharmacy-permission-revoke]");if(!button)return;
 if(!confirm("Revogar esta permissão? O histórico será preservado."))return;
 try{const d=await api("/api/admin/pharmacy/permissions/"+button.dataset.pharmacyPermissionRevoke,{method:"DELETE"});toast(d.message);await loadPharmacyPermissions()}catch(x){toast(x.message,"error")}
});


function updatePharmacyRTProfessionals(){
 const select=$("#pharmacy-rt-professional");if(!select)return;
 const people=(adminStaff||[]).filter(x=>x.active&&x.role==="PHARMACIST"&&x.twoFactorOn);
 select.innerHTML='<option value="">Selecione um farmacêutico ativo com 2FA</option>'+people.map(x=>'<option value="'+x.id+'">'+esc(x.name)+' · 2FA ativo</option>').join("");
}
async function loadPharmacyTechnicalResponsibility(){
 const locationId=$("#pharmacy-rt-location")?.value,list=$("#pharmacy-rt-list");if(!list)return;
 if(!locationId){list.innerHTML='<p class="muted">Selecione uma farmácia para consultar.</p>';return}
 list.innerHTML='<p class="muted">Carregando designações...</p>';
 try{
  const d=await api("/api/admin/pharmacy/locations/"+locationId+"/technical-responsibility");
  const rows=d.appointments||[];
  list.innerHTML=rows.length?rows.map(a=>{
   const from=new Date(a.validFrom).toLocaleDateString("pt-BR"),until=a.validUntil?new Date(a.validUntil).toLocaleDateString("pt-BR"):"sem data final";
   const active=a.status==="ACTIVE";
   return '<article class="appointment-row"><div class="unit-admin-heading"><b>'+esc(a.professional?.name||"Profissional")+'</b><span class="staff-status-tag '+(active?"is-active":"is-inactive")+'">'+(active?"Ativo":esc(a.status))+'</span></div><p><b>Conselho:</b> '+esc(a.registrationCouncil)+' · <b>Inscrição:</b> '+esc(a.registrationNumber)+'</p><p><b>Vigência:</b> '+from+' até '+until+'</p><p><b>Documento:</b> <a href="/api/admin/pharmacy/technical-responsibilities/'+encodeURIComponent(a.id)+'/document" download>Baixar documento PDF</a></p><p><b>Designado por:</b> '+esc(a.appointedBy?.name||"Administração")+(a.endedAt?' · <b>Encerrado em:</b> '+new Date(a.endedAt).toLocaleString("pt-BR")+' · '+esc(a.endReason||""):"")+'</p>'+(active?'<button type="button" class="button button-outline button-small" data-pharmacy-rt-end="'+a.id+'">Encerrar designação</button>':"")+'</article>';
  }).join(""):'<p class="muted">Nenhuma designação registrada para esta farmácia.</p>';
 }catch(e){list.innerHTML='<p class="form-error">'+esc(e.message)+'</p>'}
}
$("#pharmacy-rt-location")?.addEventListener("change",()=>{const history=$("#pharmacy-rt-history-location");if(history)history.value=$("#pharmacy-rt-location").value;loadPharmacyTechnicalResponsibility()});
$("#pharmacy-rt-history-location")?.addEventListener("change",()=>{const formLocation=$("#pharmacy-rt-location");if(formLocation)formLocation.value=$("#pharmacy-rt-history-location").value;loadPharmacyTechnicalResponsibility()});
$("#pharmacy-rt-form")?.addEventListener("submit",async e=>{
 e.preventDefault();const message=$("#pharmacy-rt-message");message.textContent="";
 const locationId=$("#pharmacy-rt-location").value,from=$("#pharmacy-rt-from").value,until=$("#pharmacy-rt-until").value;
 try{
  if(!locationId)throw Error("Selecione a farmácia.");
  if(until&&until<=from)throw Error("O fim da vigência deve ser posterior ao início.");
  const toIso=v=>new Date(v+"T00:00:00-03:00").toISOString();
  const file=$("#pharmacy-rt-document").files[0];
  if(!file)throw Error("Selecione o PDF do ato de designação.");
  if(file.size>4*1024*1024)throw Error("O PDF deve ter no máximo 4 MB.");
  if(file.type!=="application/pdf"||!file.name.toLowerCase().endsWith(".pdf"))throw Error("Selecione um arquivo PDF válido.");
  const uploaded=await api("/api/admin/pharmacy/locations/"+locationId+"/technical-responsibility/document",{method:"POST",headers:{"Content-Type":"application/pdf"},body:file});
  try{
   const body={professionalUserId:$("#pharmacy-rt-professional").value,registrationCouncil:$("#pharmacy-rt-council").value,registrationNumber:$("#pharmacy-rt-registration").value,appointmentDocumentKey:uploaded.key,validFrom:toIso(from),validUntil:until?toIso(until):null};
   const d=await api("/api/admin/pharmacy/locations/"+locationId+"/technical-responsibility",{method:"POST",body:JSON.stringify(body)});
   message.textContent=d.message;e.target.reset();updatePharmacyRTProfessionals();await loadPharmacyTechnicalResponsibility();
  }catch(saveError){await api("/api/admin/pharmacy/locations/"+locationId+"/technical-responsibility/document",{method:"DELETE",body:JSON.stringify({key:uploaded.key})}).catch(()=>{});throw saveError}
 }catch(x){message.textContent=x.message}
});
$("#pharmacy-rt-list")?.addEventListener("click",async e=>{
 const button=e.target.closest("[data-pharmacy-rt-end]");if(!button)return;
 const reason=prompt("Informe o motivo formal do encerramento (mínimo de 10 caracteres):");if(reason===null)return;
 if(reason.trim().length<10){toast("O motivo precisa ter pelo menos 10 caracteres.","error");return}
 try{const d=await api("/api/admin/pharmacy/technical-responsibilities/"+button.dataset.pharmacyRtEnd+"/end",{method:"POST",body:JSON.stringify({reason:reason.trim()})});toast(d.message);await loadPharmacyTechnicalResponsibility()}catch(x){toast(x.message,"error")}
});
async function loadPharmacyLocations(){
 const list=$("#pharmacy-location-list");if(!list)return;
 list.innerHTML='<p class="muted">Carregando estabelecimentos...</p>';
 try{
  const d=await api("/api/admin/pharmacy/locations"),locations=d.locations||[];
  const permissionSelect=$("#pharmacy-permission-location");if(permissionSelect){const selected=permissionSelect.value;permissionSelect.innerHTML='<option value="">Selecione uma farmácia</option>'+locations.map(p=>'<option value="'+p.id+'">'+esc(p.name)+' · '+esc(p.code)+'</option>').join("");if(locations.some(p=>p.id===selected))permissionSelect.value=selected;else if(locations.length)permissionSelect.value=locations[0].id;}
  const rtSelect=$("#pharmacy-rt-location");
  let historySelect=$("#pharmacy-rt-history-location");
  // Keep the history filter available even if an older/stale page markup omitted it.
  if(!historySelect){
   const listNode=$("#pharmacy-rt-list");
   if(listNode){
    const grid=document.createElement("div");grid.className="form-grid";
    const label=document.createElement("label");label.textContent="Farmácia para consultar o histórico";
    historySelect=document.createElement("select");historySelect.id="pharmacy-rt-history-location";historySelect.required=true;
    label.appendChild(historySelect);grid.appendChild(label);listNode.parentNode.insertBefore(grid,listNode);
   }
  }
  const selected=rtSelect?.value||historySelect?.value||"";
  const options='<option value="">Selecione uma farmácia</option>'+locations.map(p=>'<option value="'+p.id+'">'+esc(p.name)+' · '+esc(p.code)+'</option>').join("");
  if(rtSelect){rtSelect.innerHTML=options;if(locations.some(p=>p.id===selected))rtSelect.value=selected;else if(locations.length)rtSelect.value=locations[0].id;}
  if(historySelect){historySelect.innerHTML=options;if(locations.some(p=>p.id===selected))historySelect.value=selected;else if(locations.length)historySelect.value=locations[0].id;}
  if(rtSelect&&historySelect&&rtSelect.value!==historySelect.value)historySelect.value=rtSelect.value;

  list.innerHTML=locations.length?locations.map(p=>{
   const statusLabel=({PENDING:"Pendente",ACTIVE:"Habilitada",SUSPENDED:"Suspensa",EXPIRED:"Vencida"})[p.habilitationStatus]||p.habilitationStatus;
   const statusClass=p.habilitationStatus==="ACTIVE"?"is-active":"is-inactive";
   const unit=p.healthUnit?esc(p.healthUnit.name)+" · "+esc(p.healthUnit.municipality):"Estabelecimento independente";
   const from=p.habilitatedFrom?new Date(p.habilitatedFrom).toISOString().slice(0,10):"",until=p.habilitatedUntil?new Date(p.habilitatedUntil).toISOString().slice(0,10):"";
   return '<article class="appointment-row unit-admin-card"><div class="unit-admin-heading"><b>'+esc(p.name)+'</b><span class="staff-status-tag '+statusClass+'">'+esc(statusLabel)+'</span></div><p><b>Código:</b> '+esc(p.code)+' · <b>Tipo:</b> '+esc(({CENTRAL:"Central",UNIT:"Unidade",SPECIALIZED:"Especializada"})[p.type]||p.type)+'</p><p>'+esc(p.municipality)+' · '+esc(p.address||"Endereço não informado")+'</p><p><b>Vínculo:</b> '+unit+(p.healthUnit&&!p.healthUnit.active?' · unidade inativa':'')+'</p><p><b>Habilitação:</b> '+esc(p.habilitationProtocol||"Sem protocolo")+' · '+esc(p.habilitationAuthority||"Sem autoridade emissora")+'</p><p><b>Vigência:</b> '+(from?new Date(from+"T00:00:00").toLocaleDateString("pt-BR"):"Não informada")+' até '+(until?new Date(until+"T00:00:00").toLocaleDateString("pt-BR"):"sem data final")+'</p><p class="muted">Permissões registradas: '+(p._count?.staffPermissions||0)+' · Designações RT históricas/ativas: '+(p._count?.technicalResponsibilities||0)+'</p><details><summary>Atualizar habilitação</summary><form class="pharmacy-habilitation-form" data-pharmacy-habilitation="'+p.id+'"><div class="form-grid"><label>Situação<select data-hab-status><option value="PENDING" '+(p.habilitationStatus==="PENDING"?"selected":"")+'>Pendente</option><option value="ACTIVE" '+(p.habilitationStatus==="ACTIVE"?"selected":"")+'>Habilitada</option><option value="SUSPENDED" '+(p.habilitationStatus==="SUSPENDED"?"selected":"")+'>Suspensa</option><option value="EXPIRED" '+(p.habilitationStatus==="EXPIRED"?"selected":"")+'>Vencida</option></select></label><label>Protocolo ou ato de habilitação<input data-hab-protocol maxlength="100" value="'+esc(p.habilitationProtocol||"")+'"></label><label>Autoridade emissora<input data-hab-authority maxlength="160" value="'+esc(p.habilitationAuthority||"")+'"></label><label>Início da vigência<input data-hab-from type="date" value="'+from+'"></label><label>Fim da vigência (opcional)<input data-hab-until type="date" value="'+until+'"></label><label>Observações<input data-hab-notes maxlength="500" value="'+esc(p.habilitationNotes||"")+'"></label></div><button class="button button-primary" type="submit">Salvar habilitação</button></form></details></article>';
  }).join(""):'<p class="muted">Nenhuma farmácia cadastrada. Cadastre o primeiro estabelecimento acima.</p>';
  // The establishments list is independent from staff, permission and RT panels.
  // A failure in one auxiliary panel must not replace a successfully loaded list with a false error.
  try{if(!adminStaff?.length)await loadStaff();updatePharmacyPermissionUsers();updatePharmacyRTProfessionals();}
  catch(auxError){console.error("Falha ao carregar profissionais auxiliares da farmácia:",auxError)}
  await Promise.allSettled([loadPharmacyPermissions(),loadPharmacyTechnicalResponsibility()]);
 }catch(e){list.innerHTML='<p class="form-error">'+esc(e.message)+'</p>'}
}
$("#pharmacy-location-form").onsubmit=async e=>{
 e.preventDefault();const message=$("#pharmacy-location-message");message.textContent="";
 try{
  const body={code:$("#pharmacy-code").value,name:$("#pharmacy-name").value,type:$("#pharmacy-type").value,municipality:$("#pharmacy-municipality").value,address:$("#pharmacy-address").value,healthUnitId:$("#pharmacy-health-unit").value||null};
  const d=await api("/api/admin/pharmacy/locations",{method:"POST",body:JSON.stringify(body)});
  message.textContent=d.message;e.target.reset();await loadPharmacyLocations();
 }catch(x){message.textContent=x.message+(x.requestId?" Referência: "+x.requestId:"")}
};
$("#pharmacy-location-list").addEventListener("submit",async e=>{
 const form=e.target.closest("[data-pharmacy-habilitation]");if(!form)return;e.preventDefault();
 const status=form.querySelector("[data-hab-status]").value,from=form.querySelector("[data-hab-from]").value,until=form.querySelector("[data-hab-until]").value;
 if(status==="ACTIVE"&&(!form.querySelector("[data-hab-protocol]").value.trim()||!form.querySelector("[data-hab-authority]").value.trim()||!from)){toast("Para habilitar, informe protocolo, autoridade emissora e início da vigência.","error");return}
 const toIso=v=>v?new Date(v+"T00:00:00-03:00").toISOString():null;
 try{
  const d=await api("/api/admin/pharmacy/locations/"+form.dataset.pharmacyHabilitation+"/habilitation",{method:"PATCH",body:JSON.stringify({status,protocol:form.querySelector("[data-hab-protocol]").value,authority:form.querySelector("[data-hab-authority]").value,validFrom:toIso(from),validUntil:toIso(until),notes:form.querySelector("[data-hab-notes]").value})});
  toast(d.message);await loadPharmacyLocations();
 }catch(x){toast(x.message,"error")}
});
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
$("#new-role").addEventListener("change",()=>{const role=$("#new-role").value,isDoctor=role==="DOCTOR",isReceptionist=role==="RECEPTIONIST",isPharmacist=role==="PHARMACIST";$("#new-specialties-wrap").hidden=!isDoctor;$("#new-specialties").required=isDoctor;$("#new-unit-wrap").hidden=!isReceptionist;$("#new-unit").required=isReceptionist;$("#new-units-wrap").hidden=!isPharmacist;$("#new-units").required=isPharmacist;});
$("#unit-list").addEventListener("click",e=>{const b=e.target.closest("[data-unit-edit-location]");if(!b)return;const u=adminUnits.find(x=>x.id===b.dataset.unitEditLocation);if(!u)return;$("#unit-latitude").value=u.latitude??"";$("#unit-longitude").value=u.longitude??"";ensureUnitMap();if(u.latitude!=null&&u.longitude!=null)setUnitCoordinates(u.latitude,u.longitude);else if(unitMarker){unitMap.removeLayer(unitMarker);unitMarker=null;}$("#unit-name").value=u.name;$("#unit-address").value=u.address;$("#unit-phone").value=u.phone||"";$("#unit-municipality").value=u.municipality;$("#unit-coverage").value=u.coverageArea||"";$("#unit-message").textContent="Editando "+u.name+". Atualize os dados e toque em Salvar alterações.";$("#unit-map-status").textContent=u.latitude!=null&&u.longitude!=null?"Localização atual carregada. Arraste o marcador ou toque no mapa para corrigir.":"Esta unidade ainda não tem um ponto no mapa. Busque o endereço para marcar.";$("#unit-form").dataset.editId=u.id;$("#unit-form-submit").textContent="Salvar alterações";$("#unit-form-cancel").hidden=false;$("#unit-form").scrollIntoView({behavior:"smooth",block:"start"})});
$("#unit-form-cancel").onclick=()=>{$("#unit-form").reset();if(unitMarker&&unitMap){unitMap.removeLayer(unitMarker);unitMarker=null;}$("#unit-map-status").textContent="Digite o endereço completo e toque em “Localizar endereço no mapa”.";delete $("#unit-form").dataset.editId;$("#unit-form-submit").textContent="Cadastrar unidade";$("#unit-form-cancel").hidden=true;$("#unit-message").textContent="Edição cancelada."};

$("#unit-form").onsubmit=async e=>{e.preventDefault();$("#unit-message").textContent="";try{const editId=e.target.dataset.editId,body={name:$("#unit-name").value,address:$("#unit-address").value,phone:$("#unit-phone").value,municipality:$("#unit-municipality").value,coverageArea:$("#unit-coverage").value,latitude:$("#unit-latitude").value===""?null:Number($("#unit-latitude").value),longitude:$("#unit-longitude").value===""?null:Number($("#unit-longitude").value)};const d=await api(editId?"/api/admin/units/"+editId:"/api/admin/units",{method:editId?"PATCH":"POST",body:JSON.stringify(body)});$("#unit-message").textContent=editId?"Unidade atualizada.":d.message;$("#unit-map-status").textContent="Unidade salva. Para cadastrar outra, informe o endereço e localize no mapa.";if(unitMarker&&unitMap){unitMap.removeLayer(unitMarker);unitMarker=null;}e.target.reset();delete e.target.dataset.editId;$("#unit-form-submit").textContent="Cadastrar unidade";$("#unit-form-cancel").hidden=true;await loadUnits()}catch(x){$("#unit-message").textContent=x.message}};
$("#unit-staff-assignment-form").onsubmit=async e=>{e.preventDefault();try{const unitId=$("#assignment-unit").value,userId=$("#assignment-staff").value;const d=await api("/api/admin/units/"+unitId+"/staff",{method:"POST",body:JSON.stringify({userId})});$("#unit-staff-assignment-message").textContent=d.message;await Promise.all([loadUnits(),loadStaff()])}catch(x){$("#unit-staff-assignment-message").textContent=x.message}};
$("#unit-list").addEventListener("click",async e=>{const b=e.target.closest("[data-unassign-staff]");if(!b)return;try{await api("/api/admin/units/"+b.dataset.unassignStaff+"/staff/"+b.dataset.unassignUser,{method:"DELETE"});await loadUnits()}catch(x){toast(x.message,"error")}});
$("#reception-service-requests").addEventListener("change",e=>{
 const select=e.target.closest("[data-proposal-period]");if(!select)return;
 const card=select.closest("[data-request-id]"),time=card?.querySelector("[data-proposal-time]"),option=select.selectedOptions?.[0];
 if(!time)return;
 time.disabled=!option?.value;time.value="";time.min=option?.dataset.start||"";time.max=option?.dataset.end||"";
});
$("#reception-service-requests").addEventListener("click",async e=>{
 const proposal=e.target.closest("[data-send-service-proposal]");
 const save=e.target.closest("[data-save-service-request]");
 if(proposal){
  const id=proposal.dataset.sendServiceProposal,card=proposal.closest("[data-request-id]"),periodSelect=card?.querySelector("[data-proposal-period]"),periodId=periodSelect?.value,time=card?.querySelector("[data-proposal-time]")?.value,selected=periodSelect?.selectedOptions?.[0],date=selected?.dataset.date,orientation=card?.querySelector("[data-request-orientation]")?.value||"";
  if(!periodId||!time||!date||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date)||!/^[0-9]{2}:[0-9]{2}$/.test(time)){toast("Selecione um período e horário válidos. Atualize os períodos se necessário.");return}
  proposal.disabled=true;
  try{const d=await api("/api/reception/service-requests/"+encodeURIComponent(id)+"/proposal",{method:"PATCH",body:JSON.stringify({periodScheduleId:periodId,proposedStartsAt:date+"T"+time+":00-03:00",orientation})});toast(d.message);await loadReceptionData()}
  catch(error){toast(error.message,"error");proposal.disabled=false}
 }
 if(save){
  const id=save.dataset.saveServiceRequest,card=save.closest("[data-request-id]"),status=card?.querySelector("[data-request-status]")?.value,orientation=card?.querySelector("[data-request-orientation]")?.value||"";
  if(!status)return;
  save.disabled=true;
  try{const d=await api("/api/reception/service-requests/"+encodeURIComponent(id),{method:"PATCH",body:JSON.stringify({status,orientation})});toast(d.message);await loadReceptionData()}
  catch(error){toast(error.message,"error");save.disabled=false}
 }
});
$("#reception-unit").addEventListener("change",loadReceptionData);$("#reception-refresh").addEventListener("click",loadReceptionData);
$("#reception-appointments").addEventListener("click",async e=>{const checkIn=e.target.closest("[data-reception-checkin]"),noShow=e.target.closest("[data-reception-no-show]");if(!checkIn&&!noShow)return;try{const unitId=$("#reception-unit").value;const d=checkIn?await api("/api/reception/check-in",{method:"POST",body:JSON.stringify({appointmentId:checkIn.dataset.receptionCheckin,unitId})}):await api("/api/reception/appointments/"+noShow.dataset.receptionNoShow+"/no-show",{method:"PATCH",body:JSON.stringify({unitId})});$("#reception-message").textContent=d.message;await loadReceptionData()}catch(x){$("#reception-message").textContent=x.message}});
$("#reception-queue").addEventListener("click",async e=>{const statusButton=e.target.closest("[data-reception-status]");if(!statusButton)return;try{const d=await api("/api/reception/check-ins/"+statusButton.dataset.receptionStatus+"/status",{method:"PATCH",body:JSON.stringify({status:statusButton.dataset.status})});$("#reception-message").textContent=d.message;await loadReceptionData()}catch(x){$("#reception-message").textContent=x.message}});
$("#staff-form").onsubmit=async e=>{e.preventDefault();$("#staff-error").textContent="";try{const password=$("#new-password").value,confirmation=$("#new-password-confirm").value;if(password!==confirmation)throw Error("As senhas não coincidem. Confira os dois campos.");const role=$("#new-role").value,specialties=$("#new-specialties").value.split(",").map(x=>x.trim()).filter(Boolean),unitId=$("#new-unit").value,unitIds=[...$("#new-units").selectedOptions].map(x=>x.value);if(role==="RECEPTIONIST"&&!unitId)throw Error("Selecione a unidade onde o recepcionista vai trabalhar.");if(role==="PHARMACIST"&&!unitIds.length)throw Error("Selecione ao menos uma unidade para o farmacêutico.");const d=await api("/api/admin/staff",{method:"POST",body:JSON.stringify({name:$("#new-name").value,email:$("#new-email").value,cpf:$("#new-cpf").value,phone:$("#new-phone").value,password,role,specialties,unitId:role==="RECEPTIONIST"?unitId:undefined,unitIds:role==="PHARMACIST"?unitIds:undefined})});toast(d.message);e.target.reset();$("#new-role").dispatchEvent(new Event("change"));await Promise.all([loadStaff(),loadDoctors(),loadUnits()])}catch(x){$("#staff-error").textContent=x.message}};
$("#setup-2fa").onclick=async()=>{try{const id=$("#staff-select").value;if(!id)throw Error("Selecione um profissional.");const d=await api("/api/admin/staff/"+id+"/2fa/setup",{method:"POST"});pending2faId=id;$("#twofa-key").hidden=false;$("#twofa-key").textContent="Chave de configuração: "+d.manualKey+" · Entregue ao profissional por canal seguro.";$("#confirm-2fa").hidden=false;$("#twofa-message").textContent=d.instructions}catch(x){$("#twofa-message").textContent=x.message}};
$("#confirm-2fa").onsubmit=async e=>{e.preventDefault();try{await api("/api/admin/staff/"+pending2faId+"/2fa/confirm",{method:"POST",body:JSON.stringify({otp:$("#twofa-code").value})});$("#twofa-message").textContent="2FA ativado com sucesso. Atualizando sua sessão...";$("#confirm-2fa").hidden=true;$("#twofa-key").hidden=true;setTimeout(()=>location.reload(),900)}catch(x){$("#twofa-message").textContent=x.message}};
$("#period-recurring").addEventListener("change",()=>{$("#period-weekdays").hidden=!$("#period-recurring").checked;$("#period-until").disabled=!$("#period-recurring").checked});
$("#period-until").disabled=true;
$("#period-form").onsubmit=async e=>{e.preventDefault();try{const date=$("#period-date").value,start=$("#period-start").value,end=$("#period-end").value;if(!date||!start||!end)throw Error("Informe a data e o intervalo.");const recurring=$("#period-recurring").checked;const selectedWeekday=new Date(date+"T12:00:00").getDay();const localISO=value=>new Date(date+"T"+value+":00").toISOString();const common={doctorId:$("#period-doctor").value,healthUnitId:$("#period-unit").value,period:$("#period-name").value,specialty:$("#period-specialty").value,capacity:Number($("#period-capacity").value)};let result;if(recurring){const weekdays=[...$("#period-weekdays").querySelectorAll('input[type="checkbox"]:checked')].map(x=>Number(x.value));if(!weekdays.length)throw Error("Selecione ao menos um dia da semana.");result=await api("/api/admin/recurring-periods",{method:"POST",body:JSON.stringify({...common,validFrom:date,validUntil:$("#period-until").value||null,weekdays,startsAtTime:start,endsAtTime:end})})}else{result=await api("/api/admin/period-schedules",{method:"POST",body:JSON.stringify({...common,date,startsAt:localISO(start),endsAt:localISO(end)})})}$("#period-message").textContent=result.message;e.target.reset();$("#period-start").value="07:00";$("#period-end").value="12:00";$("#period-capacity").value="20";$("#period-weekdays").hidden=true;$("#period-until").disabled=true;$("#period-specialty").innerHTML='<option value="">Selecione primeiro o médico</option>';$("#period-specialty").disabled=true;await loadPeriods()}catch(x){$("#period-message").textContent=x.message}};
let adminVaccines=[],adminEvents=[];async function fileAsData(file){if(!file)return undefined;if(file.size>3500000)throw Error("A imagem deve ter até 3,5 MB.");return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error("Não foi possível ler a imagem."));reader.readAsDataURL(file)})}function resetVaccine(){ $("#vaccine-form").reset();$("#vaccine-id").value="";$("#vaccine-form-title").textContent="Cadastrar vacina";$("#vaccine-image").value=""}async function loadCampaigns(){try{const [v,e]=await Promise.all([api("/api/admin/vaccines"),api("/api/admin/immunization-events")]);adminVaccines=v.vaccines;adminEvents=e.events;$("#vaccine-list-admin").innerHTML=adminVaccines.length?adminVaccines.map(x=>'<article class="appointment-row">'+(x.imageData?'<img class="campaign-image" src="'+x.imageData+'" alt="">':"")+'<b>'+esc(x.name)+'</b><p>'+esc(x.targetGroup)+' · '+(x.active?"Ativa":"Inativa")+"</p><button class=\"button button-outline\" type=\"button\" data-vaccine-edit=\""+x.id+"\">Editar</button><button class=\"button button-outline\" type=\"button\" data-vaccine-toggle=\""+x.id+"\" data-active=\""+x.active+"\">"+(x.active?"Desativar":"Reativar")+"</button></article>").join(""):"<p>Nenhuma vacina cadastrada.</p>";$("#event-list-admin").innerHTML=adminEvents.length?adminEvents.map(x=>'<article class="appointment-row">'+(x.imageData?'<img class="campaign-image" src="'+x.imageData+'" alt="">':"")+'<b>'+esc(x.title)+'</b><p>'+esc(x.unit)+' · '+new Date(x.startsAt).toLocaleDateString("pt-BR")+" a "+new Date(x.endsAt).toLocaleDateString("pt-BR")+" · "+(x.active?"Ativa":"Encerrada")+"</p><p>"+esc(x.description)+"</p>"+(x.active?'<button class="button button-outline" type="button" data-event-edit="'+x.id+'">Editar</button>':"")+('<button class="button button-outline" type="button" data-event-reuse="'+x.id+'">Reutilizar campanha</button>')+"</article>").join(""):"<p>Nenhuma campanha cadastrada.</p>";$("#vaccine-list-admin").querySelectorAll("[data-vaccine-edit]").forEach(b=>b.onclick=()=>{const x=adminVaccines.find(v=>v.id===b.dataset.vaccineEdit);$("#vaccine-id").value=x.id;$("#vaccine-name").value=x.name;$("#vaccine-description").value=x.description;$("#vaccine-target").value=x.targetGroup;$("#vaccine-doses").value=x.doses;$("#vaccine-form-title").textContent="Editar vacina";$("#vaccine-form").scrollIntoView({behavior:"smooth"})});$("#vaccine-list-admin").querySelectorAll("[data-vaccine-toggle]").forEach(b=>b.onclick=async()=>{try{await api("/api/vaccines/"+b.dataset.vaccineToggle,{method:"PATCH",body:JSON.stringify({active:b.dataset.active!=="true"})});await loadCampaigns()}catch(x){toast(x.message,"error")}});$("#event-list-admin").querySelectorAll("[data-event-edit]").forEach(b=>b.onclick=()=>{const x=adminEvents.find(v=>v.id===b.dataset.eventEdit);$("#event-id").value=x.id;$("#event-reuse-id").value="";$("#event-title").value=x.title;$("#event-description").value=x.description;$("#event-unit").value=x.unit;$("#event-start").value=x.startsAt.slice(0,16);$("#event-end").value=x.endsAt.slice(0,16);$("#event-form-title").textContent="Editar campanha";$("#event-form").scrollIntoView({behavior:"smooth"})});$("#event-list-admin").querySelectorAll("[data-event-reuse]").forEach(b=>b.onclick=()=>{const x=adminEvents.find(v=>v.id===b.dataset.eventReuse);$("#event-id").value="";$("#event-reuse-id").value=x.id;$("#event-title").value=x.title;$("#event-description").value=x.description;$("#event-unit").value=x.unit;$("#event-start").value="";$("#event-end").value="";$("#event-form-title").textContent="Criar nova edição da campanha";$("#event-form").scrollIntoView({behavior:"smooth"})})}catch(x){toast(x.message,"error")}}async function loadPeriods(){try{const [d,r]=await Promise.all([api("/api/admin/period-schedules"),api("/api/admin/recurring-periods")]);$("#recurring-period-list").innerHTML=r.schedules.length?'<h4>Repetições semanais cadastradas</h4>'+r.schedules.filter(x=>["MORNING","AFTERNOON"].includes(x.period)).map(x=>'<article class="appointment-row"><b>'+esc(x.doctor.name)+' · '+esc(x.healthUnit.name)+'</b><p>'+x.weekdays.map(n=>["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"][n]).join(", ")+' · '+esc(x.specialty)+' · '+esc(x.startsAtTime)+' às '+esc(x.endsAtTime)+'</p><p>'+x.capacity+' pacientes por dia · '+new Date(x.validFrom).toLocaleDateString("pt-BR",{timeZone:"UTC"})+(x.validUntil?' até '+new Date(x.validUntil).toLocaleDateString("pt-BR",{timeZone:"UTC"}):' sem data final')+'</p><button class="button button-outline" type="button" data-recurring-toggle="'+x.id+'" data-active="'+x.active+'">'+(x.active?"Desativar repetição":"Reativar repetição")+'</button></article>').join(""):"<p>Nenhuma repetição semanal cadastrada.</p>";$("#recurring-period-list").querySelectorAll("[data-recurring-toggle]").forEach(b=>b.onclick=async()=>{try{await api("/api/admin/recurring-periods/"+b.dataset.recurringToggle,{method:"PATCH",body:JSON.stringify({active:b.dataset.active!=="true"})});await loadPeriods()}catch(x){toast(x.message,"error")}});$("#period-list").innerHTML=d.schedules.length?d.schedules.filter(x=>["MORNING","AFTERNOON"].includes(x.period)).map(x=>'<article class="appointment-row"><b>'+esc(x.doctor.name)+' · '+esc(x.healthUnit.name)+'</b><p>'+new Date(x.date).toLocaleDateString("pt-BR",{timeZone:"UTC"})+" · "+({MORNING:"Manhã",AFTERNOON:"Tarde"}[x.period]||"")+" · "+esc(x.specialty)+"</p><p>"+new Date(x.startsAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+" às "+new Date(x.endsAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})+" · "+x.booked+"/"+x.capacity+" pacientes</p><button class=\"button button-outline\" type=\"button\" data-period-toggle=\""+x.id+"\" data-active=\""+x.active+"\">"+(x.active?"Desativar período":"Reativar período")+"</button></article>").join(""):"<p>Nenhum período cadastrado.</p>";$("#period-list").querySelectorAll("[data-period-toggle]").forEach(b=>b.onclick=async()=>{try{await api("/api/admin/period-schedules/"+b.dataset.periodToggle,{method:"PATCH",body:JSON.stringify({active:b.dataset.active!=="true"})});await loadPeriods()}catch(x){toast(x.message,"error")}})}catch(x){$("#period-message").textContent=x.message}}
$("#vaccine-form").onsubmit=async e=>{e.preventDefault();try{const id=$("#vaccine-id").value,image=await fileAsData($("#vaccine-image").files[0]),body={name:$("#vaccine-name").value,description:$("#vaccine-description").value,targetGroup:$("#vaccine-target").value,doses:$("#vaccine-doses").value};if(image!==undefined)body.imageData=image;const result=await api(id?"/api/vaccines/"+id:"/api/vaccines",{method:id?"PATCH":"POST",body:JSON.stringify(body)});$("#vaccine-message").textContent=id?"Vacina atualizada.":"Vacina cadastrada.";resetVaccine();await loadCampaigns()}catch(x){$("#vaccine-message").textContent=x.message}};$("#vaccine-reset").onclick=resetVaccine;$("#event-form").onsubmit=async e=>{e.preventDefault();try{const id=$("#event-id").value,reuse=$("#event-reuse-id").value,image=await fileAsData($("#event-image").files[0]),body={title:$("#event-title").value,description:$("#event-description").value,startsAt:new Date($("#event-start").value).toISOString(),endsAt:new Date($("#event-end").value).toISOString(),unit:$("#event-unit").value};if(image!==undefined)body.imageData=image;const url=reuse?"/api/immunization-events/"+reuse+"/reuse":id?"/api/immunization-events/"+id:"/api/immunization-events";const result=await api(url,{method:reuse?"POST":id?"PATCH":"POST",body:JSON.stringify(body)});$("#event-message").textContent=result.message||"Campanha salva.";$("#event-form").reset();$("#event-id").value="";$("#event-reuse-id").value="";$("#event-form-title").textContent="Cadastrar campanha";await loadCampaigns()}catch(x){$("#event-message").textContent=x.message}};$("#event-reset").onclick=()=>{$("#event-form").reset();$("#event-id").value="";$("#event-reuse-id").value="";$("#event-form-title").textContent="Cadastrar campanha"};
startAppLoading();init();