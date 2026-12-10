const $ = (selector) => document.querySelector(selector);
let currentUser = null;
const SELECTED_UNIT_STORAGE_KEY = "saude-perto:selected-unit";
let selectedUnit = (() => {
  try { return localStorage.getItem(SELECTED_UNIT_STORAGE_KEY) || ""; }
  catch { return ""; }
})();

function saveSelectedUnit(unitId) {
  selectedUnit = unitId || "";
  try {
    if (selectedUnit) localStorage.setItem(SELECTED_UNIT_STORAGE_KEY, selectedUnit);
    else localStorage.removeItem(SELECTED_UNIT_STORAGE_KEY);
  } catch {
    // A seleção continua válida nesta página mesmo se o navegador bloquear o armazenamento.
  }
}
let scheduleSlots = [];
let redirectToRequestsAfterLogin = false;

function setAuthenticatedUser(user) {
  currentUser = user || null;
  const loginButton = $("#login-open");
  const logoutButton = $("#logout-button");
  const mobileLogin = $("#mobile-login");

  const isPatient = Boolean(currentUser && currentUser.role === "PATIENT");
  const requestsPanel = $("#patient-requests-panel");
  if (requestsPanel) requestsPanel.hidden = !isPatient;
  loginButton.hidden = Boolean(currentUser);
  logoutButton.hidden = !currentUser;
  $("#mobile-dashboard-link").hidden = !isPatient;
  $("#mobile-profile-link").hidden = !isPatient;
  $("#mobile-history-link").hidden = !isPatient;
  $("#mobile-appointments-link").hidden = !isPatient;
  $("#mobile-login").hidden = Boolean(currentUser);
  $("#register-open-top").hidden = Boolean(currentUser);
  $("#mobile-register").hidden = Boolean(currentUser);
  $("#mobile-logout").hidden = !currentUser;
  if (mobileLogin) {
    mobileLogin.innerHTML = currentUser
      ? '<i data-lucide="user-round"></i>Minha conta'
      : '<i data-lucide="user-round"></i>Entrar na minha conta';
    if (window.lucide) window.lucide.createIcons();
  }
}

async function restoreSession() {
  try {
    const session = await api("/api/auth/me");
    if (session.user.role !== "PATIENT") {
      window.location.href = "/staff.html";
      return;
    }
    setAuthenticatedUser(session.user);
    loadPatientServiceRequests();
    loadPharmacyCitizenRequests();
  } catch {
    setAuthenticatedUser(null);
  }
}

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
function finishOperation(error){
 operationCount=Math.max(0,operationCount-1);
 if(operationCount>0)return;
 showOperationStatus(error?"Não foi possível concluir. Confira a mensagem na tela.":"Concluído com sucesso.",error?"error":"success");
 operationHideTimer=setTimeout(()=>{if(operationCount===0){const node=document.querySelector("#operation-status");node?.classList.remove("is-visible")}},1800);
}

async function api(url, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const mutating = ["POST", "PATCH", "PUT", "DELETE"].includes(method);
  // O agendamento já exibe uma confirmação específica no formulário; evita um segundo aviso global.
  const isAppointmentSubmission = method === "POST" && String(url).split("?")[0] === "/api/appointments";
  const trackOperation = mutating && !String(url).startsWith("/api/auth/") && !isAppointmentSubmission;
  if (trackOperation) startOperation(method);
  try {
    const response = await fetch(url, {
      ...options,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...(options.headers || {}) }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Não foi possível concluir a solicitação.");
    if (trackOperation) finishOperation(false);
    return data;
  } catch (error) {
    if (trackOperation) finishOperation(true);
    throw error;
  }
}

function toast(message) {
  const element = $("#toast");
  element.textContent = message;
  element.classList.add("show");
  window.setTimeout(() => element.classList.remove("show"), 3200);
}

function openDialog(selector) { $(selector).showModal(); }
 
async function loadPatientServiceRequests(){
 const panel=$("#patient-requests-panel"),list=$("#patient-service-requests");
 if(!panel||!list||currentUser?.role!=="PATIENT")return;
 panel.hidden=false;
 list.innerHTML='<p class="muted">Carregando suas solicitações...</p>';
 try{
  const {requests}=await api("/api/patient/service-requests");
  const item=requests[0];
  const labels={CONSULTATION:"Consulta ou avaliação",VACCINATION:"Vacinação",GUIDANCE:"Orientação sobre serviços"};
  const status=item?(item.statusLabel||item.status):"";
  const proposal=item?.proposedPeriodSchedule,appointment=item?.appointment;
  const proposalInfo=item?.status==="PROPOSAL_SENT"&&proposal?'<div class="location-note"><b>Proposta da unidade</b><p>'+escapeHtml(item.proposedDoctor?.name||"Médico")+' · '+new Date(item.proposedStartsAt||proposal.startsAt).toLocaleString("pt-BR")+'</p><p>Responda até '+new Date(item.responseDeadlineAt).toLocaleString("pt-BR")+'</p></div>':item?.status==="CONFIRMED"&&appointment?'<div class="location-note"><b>Atendimento confirmado</b><p>'+escapeHtml(appointment.doctor?.name||"Médico")+' · '+new Date(appointment.startsAt).toLocaleString("pt-BR")+'</p></div>':"";
  list.innerHTML=item?'<article class="appointment-row"><div class="reception-queue-person"><b>'+escapeHtml(labels[item.category]||item.category)+'</b><span class="reception-status">'+escapeHtml(status)+'</span></div><p><b>Unidade:</b> '+escapeHtml(item.healthUnit.name)+' · '+escapeHtml(item.healthUnit.municipality)+'</p><p>'+escapeHtml(item.description)+'</p>'+proposalInfo+(item.orientation?'<div class="location-note"><b>Orientação da unidade</b><p>'+escapeHtml(item.orientation)+'</p></div>':'<p class="muted">A unidade ainda não enviou uma orientação.</p>')+'<small>Enviada em '+new Date(item.createdAt).toLocaleString("pt-BR")+'</small><p><a class="link-button" href="/conta.html#solicitacoes">Acompanhar todas as solicitações</a></p></article>':'<p class="muted">Você ainda não enviou solicitações de atendimento.</p>';
 }catch(error){list.innerHTML='<p class="form-error">'+escapeHtml(error.message)+'</p>';}
}
async function openCitizenRequest(){
 if(currentUser?.role!=="PATIENT"){openDialog("#auth-dialog");return;}
 const select=$("#citizen-request-unit");
 select.innerHTML='<option value="">Carregando unidades...</option>';
 try{
  const {units}=await api("/api/units");
  select.innerHTML=units.length?'<option value="">Selecione uma unidade</option>'+units.map(unit=>'<option value="'+unit.id+'">'+escapeHtml(unit.name+" — "+unit.municipality)+'</option>').join(""):'<option value="">Nenhuma unidade ativa disponível</option>';
  if(selectedUnit&&units.some(unit=>unit.id===selectedUnit))select.value=selectedUnit;
  if(!units.length)throw new Error("Não há unidades ativas disponíveis neste momento.");
  $("#citizen-request-error").textContent="";
  openDialog("#citizen-request-dialog");
 }catch(error){toast(error.message);}
}

let pharmacyCitizenCatalog=[];
const pharmacyRequestStatusLabels={REQUESTED:"Recebido — aguardando análise",IN_REVIEW:"Em análise",WAITING_DOCUMENTS:"Aguardando documentos",APPROVED:"Aprovado e reservado",REJECTED:"Não aprovado",CANCELLED:"Cancelado",FULFILLED:"Concluído"};
async function loadPharmacyCitizenRequests(){
 const list=$("#pharmacy-citizen-requests");if(!list||currentUser?.role!=="PATIENT")return;
 list.innerHTML='<p class="muted">Carregando seus pedidos...</p>';
 try{
  const {requests}=await api("/api/patient/pharmacy-requests");
  list.innerHTML=requests.length?requests.map(item=>'<article class="appointment-row"><div class="reception-queue-person"><b>'+escapeHtml(item.medication.name+' · '+item.medication.concentration)+'</b><span class="reception-status">'+escapeHtml(pharmacyRequestStatusLabels[item.status]||item.status)+'</span></div><p><b>Farmácia:</b> '+escapeHtml(item.pharmacyLocation.name)+' · '+escapeHtml(item.pharmacyLocation.municipality)+'</p><p><b>Quantidade solicitada:</b> '+item.requestedQuantity+'</p><p><b>Pedido em:</b> '+new Date(item.createdAt).toLocaleString("pt-BR")+'</p>'+(item.reviewNotes?'<div class="location-note"><b>Atualização da farmácia</b><p>'+escapeHtml(item.reviewNotes)+'</p></div>':'')+(["REQUESTED","WAITING_DOCUMENTS"].includes(item.status)?'<button class="button button-outline" type="button" data-cancel-pharmacy-request="'+item.id+'">Cancelar pedido</button>':'')+'</article>').join(""):'<p class="muted">Você ainda não possui pedidos de medicamentos.</p>';
 }catch(error){list.innerHTML='<p class="form-error">'+escapeHtml(error.message)+'</p>';}
}
async function openPharmacyRequest(){
 if(currentUser?.role!=="PATIENT"){openDialog("#auth-dialog");toast("Entre na sua conta de cidadão para solicitar medicamentos.");return;}
 const select=$("#pharmacy-citizen-item");select.innerHTML='<option value="">Consultando farmácias habilitadas...</option>';
 $("#pharmacy-citizen-error").textContent="";
 try{
  const {catalog}=await api("/api/pharmacy/catalog");pharmacyCitizenCatalog=catalog||[];
  select.innerHTML=pharmacyCitizenCatalog.length?'<option value="">Selecione o medicamento e a farmácia</option>'+pharmacyCitizenCatalog.map((item,index)=>'<option value="'+index+'">'+escapeHtml(item.medication.name+' · '+item.medication.concentration+' — '+item.pharmacyLocation.name+' ('+item.program+')'+(item.availability==="WAITING_STOCK"?" — sem estoque; pedido ficará pendente":""))+'</option>').join(""):'<option value="">Nenhum medicamento disponível para solicitação</option>';
  await loadPharmacyCitizenRequests();openDialog("#pharmacy-request-dialog");
 }catch(error){select.innerHTML='<option value="">Não foi possível carregar o catálogo</option>';toast(error.message);}
}
$("#pharmacy-request-open")?.addEventListener("click",openPharmacyRequest);
$("#pharmacy-requests-refresh")?.addEventListener("click",loadPharmacyCitizenRequests);
$("#pharmacy-citizen-form")?.addEventListener("submit",async event=>{
 event.preventDefault();const form=event.currentTarget,button=event.submitter||form.querySelector('[type="submit"]'),restore=beginButtonLoading(button,"Enviando...");
 $("#pharmacy-citizen-error").textContent="";
 try{
  const selectedIndex=$("#pharmacy-citizen-item").value;
  if(selectedIndex==="")throw new Error("Selecione um medicamento e uma farmácia.");
  const selected=pharmacyCitizenCatalog[Number(selectedIndex)];
  if(!selected)throw new Error("A opção selecionada não está mais disponível. Atualize o catálogo.");
  const result=await api("/api/patient/pharmacy-requests",{method:"POST",body:JSON.stringify({medicationId:selected.medication.id,pharmacyLocationId:selected.pharmacyLocation.id,program:selected.program,quantity:Number($("#pharmacy-citizen-quantity").value),prescriptionReference:$("#pharmacy-citizen-prescription").value.trim()||null,notes:$("#pharmacy-citizen-notes").value.trim()||null})});
  form.reset();$("#pharmacy-citizen-quantity").value="1";toast(result.message);await loadPharmacyCitizenRequests();
 }catch(error){$("#pharmacy-citizen-error").textContent=error.message;}
 finally{restore();}
});
$("#pharmacy-citizen-requests")?.addEventListener("click",async event=>{
 const button=event.target.closest("[data-cancel-pharmacy-request]");if(!button)return;
 const id=button.dataset.cancelPharmacyRequest;button.disabled=true;
 try{const result=await api("/api/patient/pharmacy-requests/"+id+"/cancel",{method:"PATCH",body:"{}"});toast(result.message);await loadPharmacyCitizenRequests();}
 catch(error){toast(error.message,"error");button.disabled=false;}
});
$("#request-open")?.addEventListener("click",openCitizenRequest);
$("#service-request-open")?.addEventListener("click",openCitizenRequest);
$("#requests-refresh")?.addEventListener("click",loadPatientServiceRequests);
$("#track-requests-open")?.addEventListener("click", () => {
  if (currentUser?.role === "PATIENT") {
    window.location.href = "/conta.html#solicitacoes";
    return;
  }
  if (currentUser && currentUser.role !== "PATIENT") {
    window.location.href = "/staff.html";
    return;
  }
  redirectToRequestsAfterLogin = true;
  openDialog("#auth-dialog");
});
$("#citizen-request-form")?.addEventListener("submit",async event=>{
 event.preventDefault();
 const form=event.currentTarget;
 const button=event.submitter||form.querySelector('[type="submit"]');
 const restore=beginButtonLoading(button,"Enviando...");
 $("#citizen-request-error").textContent="";
 try{
  const unitId=$("#citizen-request-unit").value;
  saveSelectedUnit(unitId);
  const result=await api("/api/patient/service-requests",{method:"POST",body:JSON.stringify({healthUnitId:unitId,category:$("#citizen-request-category").value,description:$("#citizen-request-description").value})});
  form.reset();
  closeDialog("#citizen-request-dialog");
  toast(result.message);
  await loadPatientServiceRequests();
  $("#patient-requests-panel").scrollIntoView({behavior:"smooth",block:"start"});
 }catch(error){$("#citizen-request-error").textContent=error.message;}
 finally{restore();}
});

function closeDialog(selector) { $(selector).close(); }

function beginButtonLoading(button, label) {
  if (!button) return () => {};
  const originalHTML = button.innerHTML;
  const wasDisabled = button.disabled;
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  button.innerHTML = '<span class="button-spinner" aria-hidden="true"></span><span>' + label + '</span>';
  return () => {
    button.innerHTML = originalHTML;
    button.disabled = wasDisabled;
    button.removeAttribute("aria-busy");
  };
}

function initScrollReveal() {
  const selectors = [
    ".hero-copy", ".hero-art", ".trust-strip > div",
    ".section-heading", ".service-card", ".vaccine-card",
    ".calendar-panel", ".info-section > div", ".event-item"
  ];
  const elements = document.querySelectorAll(selectors.join(","));
  if (!("IntersectionObserver" in window)) return;

  const observer = new IntersectionObserver((entries, currentObserver) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-visible");
      currentObserver.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -35px 0px" });

  elements.forEach((element, index) => {
    if (element.dataset.revealReady === "true") return;
    element.dataset.revealReady = "true";
    element.classList.add("scroll-reveal");
    element.style.setProperty("--reveal-delay", Math.min(index % 4, 3) * 85 + "ms");
    observer.observe(element);
  });
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => button.closest("dialog").close());
});

document.querySelectorAll("[data-password-toggle]").forEach((button) => {
  button.addEventListener("click", () => {
    const input = document.getElementById(button.dataset.passwordToggle);
    if (!input) return;
    const showing = input.type === "password";
    input.type = showing ? "text" : "password";
    button.setAttribute("aria-label", showing ? "Ocultar senha" : "Mostrar senha");
    button.setAttribute("aria-pressed", String(showing));
    button.innerHTML = showing
      ? '<i data-lucide="eye-off"></i>'
      : '<i data-lucide="eye"></i>';
    if (window.lucide) window.lucide.createIcons();
  });
});

$("#font-toggle").addEventListener("click", () => {
  document.body.classList.toggle("large-text");
});

$("#login-open").addEventListener("click", () => openDialog("#auth-dialog"));
$("#mobile-logout").addEventListener("click", async () => {
  document.getElementById("menu-mobile-close")?.click();
  try { await api("/api/auth/logout", {method:"POST"}); setAuthenticatedUser(null); toast("Você saiu da sua conta."); }
  catch (error) { toast(error.message); }
});

function openRegisterDialog() {
  if (currentUser) return;
  openDialog("#register-dialog");
}
$("#register-open-top").addEventListener("click", openRegisterDialog);
$("#hero-register-open").addEventListener("click", openRegisterDialog);
$("#mobile-register").addEventListener("click", () => {
  document.getElementById("menu-mobile-close")?.click();
  openRegisterDialog();
});
$("#login-from-register").addEventListener("click", () => {
  closeDialog("#register-dialog");
  openDialog("#auth-dialog");
});

$("#logout-button").addEventListener("click", async () => {
  try {
    await api("/api/auth/logout", { method: "POST" });
    setAuthenticatedUser(null);
    toast("Você saiu da sua conta.");
  } catch (error) {
    toast(error.message);
  }
});
$("#schedule-open")?.addEventListener("click", startSchedule);
$("#service-schedule")?.addEventListener("click", startSchedule);

$("#register-open").addEventListener("click", () => {
  closeDialog("#auth-dialog");
  openDialog("#register-dialog");
});

let scheduleOpening = false;

async function startSchedule(event) {
  if (scheduleOpening) return;
  scheduleOpening = true;
  const restoreButton = beginButtonLoading(event.currentTarget, "Preparando...");
  try {
    try {
      await api("/api/auth/me");
    } catch {
      openDialog("#auth-dialog");
      return;
    }
    restoreButton();
    const restoreSearchButton = beginButtonLoading(event.currentTarget, "Buscando horários...");
    try {
      await loadScheduleData();
      openDialog("#schedule-dialog");
    } finally {
      restoreSearchButton();
    }
  } catch (error) {
    toast("Não foi possível carregar os horários. " + error.message);
  } finally {
    restoreButton();
    scheduleOpening = false;
  }
}

$("#auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("#auth-error").textContent = "";
  const restoreButton = beginButtonLoading(
    event.submitter || $("#auth-form").querySelector('[type="submit"]'),
    "Entrando..."
  );
  try {
    const session = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: $("#auth-email").value,
        password: $("#auth-password").value,
        otp: $("#auth-otp").value || undefined
      })
    });
    if (session.requiresTwoFactor) {
      $("#otp-wrap").hidden = false;
      $("#auth-otp").required = true;
      $("#auth-error").textContent = session.message;
      $("#auth-otp").focus();
      return;
    }
    closeDialog("#auth-dialog");
    if (session.user.role !== "PATIENT") {
      window.location.href = "/staff.html";
      return;
    }
    window.location.href = redirectToRequestsAfterLogin ? "/conta.html#solicitacoes" : "/";
  } catch (error) {
    $("#auth-error").textContent = error.message;
    if (error.message.includes("Código de autenticação em duas etapas")) {
      $("#otp-wrap").hidden = false;
      $("#auth-otp").required = true;
      $("#auth-otp").focus();
    }
  } finally {
    restoreButton();
  }
});

$("#register-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("#register-error").textContent = "";
  const restoreButton = beginButtonLoading(
    event.submitter || $("#register-form").querySelector('[type="submit"]'),
    "Criando conta..."
  );
  try {
    const result = await api("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: $("#reg-name").value,
        email: $("#reg-email").value,
        cpf: $("#reg-cpf").value,
        phone: $("#reg-phone").value,
        susCard: $("#reg-sus").value,
        password: $("#reg-password").value,
        privacyNoticeAccepted: $("#privacy-accepted").checked
      })
    });
    closeDialog("#register-dialog");
    toast(result.message);
    openDialog("#auth-dialog");
  } catch (error) {
    $("#register-error").textContent = error.message;
  } finally {
    restoreButton();
  }
});

$("#reg-cpf").addEventListener("input", (event) => {
  let value = event.target.value.replace(/\D/g, "").slice(0, 11);
  value = value.replace(/(\d{3})(\d)/, "$1.$2");
  value = value.replace(/(\d{3})(\d)/, "$1.$2");
  value = value.replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  event.target.value = value;
});

function nextCitizenServiceDates(){
  const localToday=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const cursor=new Date(localToday+"T00:00:00.000Z"),dates=[];
  for(let offset=0;dates.length<14&&offset<14;offset++){
    const day=new Date(cursor);day.setUTCDate(cursor.getUTCDate()+offset);
    dates.push(day.toISOString().slice(0,10));
  }
  return dates;
}

async function loadScheduleData() {
  $("#schedule-error").textContent="";
  const dateInput=$("#schedule-date");
  const serviceDates=nextCitizenServiceDates();
  dateInput.min=serviceDates[0];
  dateInput.max=serviceDates[serviceDates.length-1];
  if(!serviceDates.includes(dateInput.value))dateInput.value=serviceDates[0];

  $("#schedule-unit").innerHTML='<option value="">Carregando unidades...</option>';
  $("#unit-select").innerHTML='<option value="">Carregando unidades...</option>';
  const {units}=await api("/api/units");
  window.healthUnits=units;
  const options=units.length?'<option value="">Selecione uma unidade</option>'+units.map(u=>'<option value="'+u.id+'">'+escapeHtml(u.name+" — "+u.municipality)+'</option>').join(""):'<option value="">Nenhuma unidade ativa cadastrada</option>';
  $("#schedule-unit").innerHTML=options;
  $("#unit-select").innerHTML=options;
  if(selectedUnit&&units.some(u=>u.id===selectedUnit)){
    $("#schedule-unit").value=selectedUnit;
    $("#unit-select").value=selectedUnit;
    $("#unit-label").textContent=$("#unit-select").selectedOptions[0]?.textContent||"Unidade selecionada";
    await updateSpecialties();
  }else{
    saveSelectedUnit("");
    $("#schedule-specialty").innerHTML='<option value="">Selecione primeiro a unidade</option>';
    $("#doctor").innerHTML='<option value="">Selecione primeiro a especialidade</option>';
    $("#schedule-specialty").disabled=true;
    $("#doctor").disabled=true;
    $("#period-schedule").value="";
    $("#doctor-hours-section").hidden=true;
    $("#period-options").innerHTML="";
  }
}
let availablePeriods=[];
async function fetchPeriods(){
 const unitId=$("#schedule-unit").value,date=$("#schedule-date").value;
 if(!unitId)return [];
 const query=new URLSearchParams({unitId});
 if(date)query.set("date",date);
 const result=await api("/api/period-schedules?"+query.toString());
 return result.schedules;
}
function setScheduleAvailabilityMessage(message){
 const note=$("#schedule-availability-note");
 if(!note)return;
 note.textContent=message||"";
 note.hidden=!message;
}
async function updateSpecialties(){
 const unitId=$("#schedule-unit").value;
 setScheduleAvailabilityMessage("");
 if(!unitId){$("#schedule-specialty").disabled=true;return;}
 try{
  availablePeriods=await fetchPeriods();
  const values=[...new Set(availablePeriods.map(x=>x.specialty))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
  $("#schedule-specialty").innerHTML=values.length?'<option value="">Selecione uma especialidade</option>'+values.map(v=>'<option value="'+escapeHtml(v)+'">'+escapeHtml(v)+'</option>').join(""):'<option value="">Nenhuma especialidade nesta data</option>';
  $("#schedule-specialty").disabled=!values.length;
  $("#doctor").disabled=true;$("#doctor").innerHTML='<option value="">Selecione primeiro a especialidade</option>';
  $("#period-schedule").value="";
  $("#doctor-hours-section").hidden=true;
  $("#period-options").innerHTML="";
  if(!availablePeriods.length){
   setScheduleAvailabilityMessage("Não há atendimento programado para esta data. Consulte a unidade para verificar os próximos dias disponíveis.");
  }
 }catch(e){$("#schedule-error").textContent=e.message;}
}
async function updateDoctors(){
 const specialty=$("#schedule-specialty").value;
 const doctors=new Map(availablePeriods.filter(x=>x.specialty===specialty).map(x=>[x.doctor.id,x.doctor.name]));
 $("#doctor").innerHTML=doctors.size?'<option value="">Selecione um profissional</option>'+[...doctors].sort((a,b)=>a[1].localeCompare(b[1],"pt-BR")).map(([id,n])=>'<option value="'+id+'">'+escapeHtml(n)+'</option>').join(""):'<option value="">Nenhum médico disponível</option>';
 $("#doctor").disabled=!doctors.size;
 await loadPeriodOptions();
}
async function loadPeriodOptions(){
 const doctorId=$("#doctor").value,specialty=$("#schedule-specialty").value;
 const section=$("#doctor-hours-section"),container=$("#period-options"),selected=$("#period-schedule");
 selected.value="";
 container.innerHTML="";
 if(!doctorId){section.hidden=true;return;}
 section.hidden=false;
 const rows=availablePeriods
  .filter(x=>x.doctor.id===doctorId&&x.specialty===specialty&&["MORNING","AFTERNOON"].includes(x.period))
  .sort((a,b)=>new Date(a.startsAt)-new Date(b.startsAt));
 if(!rows.length){
  container.innerHTML='<p class="muted">Este profissional não possui horários disponíveis nesta data.</p>';
  return;
 }
 const periodLabels={MORNING:"Manhã",AFTERNOON:"Tarde"};
 const renderPeriod=x=>{
  const start=new Date(x.startsAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
  const end=new Date(x.endsAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
  return '<span class="period-option-main"><b>'+escapeHtml(periodLabels[x.period]||x.period)+'</b><strong>'+start+' às '+end+'</strong></span><span class="period-option-vacancies">'+x.remaining+' vaga(s)</span>';
 };
 if(rows.length===1){
  const only=rows[0];
  selected.value=only.id;
  container.innerHTML='<div class="period-option is-selected" aria-label="Período selecionado automaticamente">'+renderPeriod(only)+'<small class="period-auto-note">Selecionado automaticamente</small></div>';
  return;
 }
 container.innerHTML=rows.map(x=>'<button type="button" class="period-option" data-period-schedule-id="'+x.id+'" aria-pressed="false">'+renderPeriod(x)+'</button>').join("");
 container.querySelectorAll("[data-period-schedule-id]").forEach(button=>{
  button.addEventListener("click",()=>{
   selected.value=button.dataset.periodScheduleId;
   container.querySelectorAll(".period-option").forEach(item=>{
    const active=item===button;
    item.classList.toggle("is-selected",active);
    if(item.tagName==="BUTTON")item.setAttribute("aria-pressed",String(active));
   });
   $("#schedule-error").textContent="";
  });
 });
}
$("#schedule-unit").addEventListener("change",() => {
  if ($("#schedule-unit").value) saveSelectedUnit($("#schedule-unit").value);
  updateSpecialties();
});
$("#schedule-specialty").addEventListener("change",updateDoctors);
$("#doctor").addEventListener("change",loadPeriodOptions);
$("#schedule-date").addEventListener("change",async()=>{const dates=nextCitizenServiceDates();if(!dates.includes($("#schedule-date").value)){$("#schedule-date").value=dates[0];$("#schedule-error").textContent="Selecione uma data dentro dos próximos 14 dias.";return;}await updateSpecialties();});
$("#unit-open").addEventListener("click",async()=>{
  try { await loadScheduleData(); openDialog("#unit-dialog"); }
  catch(error) { toast(error.message); }
});
$("#unit-form").addEventListener("submit",event=>{
  event.preventDefault();
  if(!$("#unit-select").value)return;
  saveSelectedUnit($("#unit-select").value);
  $("#unit-label").textContent=$("#unit-select").selectedOptions[0]?.textContent||"Unidade selecionada";
  $("#unit-dialog").close();
});
$("#unit-geolocation").addEventListener("click",()=>{
  const button=$("#unit-geolocation"),status=$("#unit-location-status");
  if(!navigator.geolocation){status.textContent="Este navegador não oferece localização. Escolha a unidade manualmente.";return;}
  button.disabled=true;status.textContent="Aguardando sua autorização no navegador...";
  navigator.geolocation.getCurrentPosition(
    pos=>{const latitude=pos.coords.latitude,longitude=pos.coords.longitude;const rad=v=>v*Math.PI/180;const distance=u=>{if(u.latitude==null||u.longitude==null)return Infinity;const dLat=rad(u.latitude-latitude),dLon=rad(u.longitude-longitude),a=Math.sin(dLat/2)**2+Math.cos(rad(latitude))*Math.cos(rad(u.latitude))*Math.sin(dLon/2)**2;return 6371*2*Math.asin(Math.sqrt(a));};const units=[...(window.healthUnits||[])].sort((a,b)=>distance(a)-distance(b));const options=units.map(u=>{const km=distance(u),label=u.name+" — "+u.municipality+(Number.isFinite(km)?" · "+(km<1?Math.round(km*1000)+" m":km.toFixed(1)+" km"):" · distância indisponível");return '<option value="'+u.id+'">'+escapeHtml(label)+'</option>'}).join("");$("#unit-select").innerHTML='<option value="">Selecione uma unidade</option>'+options;$("#schedule-unit").innerHTML='<option value="">Selecione uma unidade</option>'+options;const nearest=units.find(u=>Number.isFinite(distance(u)));if(nearest){saveSelectedUnit(nearest.id);$("#unit-select").value=nearest.id;$("#schedule-unit").value=nearest.id;$("#unit-label").textContent=nearest.name+" — "+nearest.municipality;status.textContent="Unidades ordenadas pela distância. A mais próxima foi selecionada; você pode escolher outra.";updateSpecialties();}else{status.textContent="Localização obtida, mas as unidades ainda não têm coordenadas cadastradas. Escolha manualmente ou peça ao ADM para atualizar os locais.";}button.disabled=false;},
    error=>{status.textContent=error.code===1?"Permissão não concedida. Você pode escolher a unidade manualmente.":"Não foi possível obter a localização. Escolha a unidade manualmente.";button.disabled=false;},
    {enableHighAccuracy:false,timeout:10000,maximumAge:60000}
  );
});

$("#schedule-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("#schedule-error").textContent = "";
  const restoreButton = beginButtonLoading(
    event.submitter || $("#schedule-form").querySelector('[type="submit"]'),
    "Agendando..."
  );
  try {
    if (!$("#period-schedule").value) throw new Error("Escolha manhã ou tarde para continuar.");
    await api("/api/appointments", {
      method: "POST",
      body: JSON.stringify({ periodScheduleId: $("#period-schedule").value })
    });
    closeDialog("#schedule-dialog");
    toast("Agendamento registrado.");
  } catch (error) {
    $("#schedule-error").textContent = error.message;
  } finally {
    restoreButton();
  }
});

async function loadAppointments(openAfterLoad = true) {
  if (!currentUser) { openDialog("#auth-dialog"); return; }
  try {
    const result = await api("/api/appointments");
    $("#appointments-list").innerHTML = result.appointments.length
      ? result.appointments.map((item) => appointmentCard(item,item.status === "SCHEDULED")).join("")
      : "<p>Você ainda não possui agendamentos.</p>";
    bindCancelButtons($("#appointments-list"), async () => {
      await loadAppointments(false);
    });
    if (window.lucide) window.lucide.createIcons();
    if (openAfterLoad) openDialog("#appointments-dialog");
  } catch (error) { toast(error.message); }
}

async function loadVaccines() {
  try {
    const result = await api("/api/vaccines");
    $("#vaccine-list").innerHTML = result.vaccines.length
      ? result.vaccines.map(vaccine =>
        '<article class="vaccine-card">' + (vaccine.imageData ? '<img class="campaign-image" src="' + vaccine.imageData + '" alt="Imagem informativa de ' + escapeHtml(vaccine.name) + '">' : '') +
        '<h3>' + escapeHtml(vaccine.name) + '</h3><p>' + escapeHtml(vaccine.description) + '</p><p><b>Indicação:</b> ' +
        escapeHtml(vaccine.targetGroup) + '</p><p><b>Doses:</b> ' + escapeHtml(vaccine.doses) + '</p></article>'
      ).join("")
      : '<p class="muted">Vacinas ainda não cadastradas pela unidade.</p>';
    $("#calendar-list").innerHTML = result.calendar.length
      ? result.calendar.map(event =>
        '<div class="event-item">' + (event.imageData ? '<img class="campaign-image" src="' + event.imageData + '" alt="Imagem da campanha ' + escapeHtml(event.title) + '">' : '') +
        '<b>' + escapeHtml(event.title) + '</b><small>' + new Date(event.startsAt).toLocaleDateString("pt-BR") + ' a ' +
        (event.endsAt ? new Date(event.endsAt).toLocaleDateString("pt-BR") : 'data não informada') + ' · ' +
        escapeHtml(event.unit) + '</small><p>' + escapeHtml(event.description) + '</p></div>'
      ).join("")
      : '<p class="muted">Nenhuma campanha ativa neste momento. Consulte sua unidade.</p>';
    initScrollReveal();
  } catch {
    $("#vaccine-list").textContent = "Não foi possível carregar as informações.";
  }
}


/* Navegação mobile e compactação do cabeçalho */
(() => {
  const toggle = document.getElementById("menu-mobile-toggle");
  const close = document.getElementById("menu-mobile-close");
  const menu = document.getElementById("menu-mobile");
  const overlay = document.getElementById("mobile-overlay");
  const header = document.querySelector(".topbar");

  if (header) {
    let scheduled = false;
    const updateHeader = () => {
      header.classList.toggle("menu-rolado", window.scrollY > 70);
      scheduled = false;
    };
    window.addEventListener("scroll", () => {
      if (!scheduled) {
        window.requestAnimationFrame(updateHeader);
        scheduled = true;
      }
    }, { passive: true });
    updateHeader();
  }

  if (!toggle || !menu || !overlay) return;

  function openMenu() {
    document.body.classList.add("mobile-menu-open");
    menu.inert = false;
    overlay.setAttribute("aria-hidden", "false");
    toggle.setAttribute("aria-expanded", "true");
    toggle.setAttribute("aria-label", "Fechar menu");
    close?.focus();
  }

  function closeMenu() {
    document.body.classList.remove("mobile-menu-open");
    menu.inert = true;
    overlay.setAttribute("aria-hidden", "true");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Abrir menu");
    toggle.focus();
  }

  toggle.addEventListener("click", () => {
    document.body.classList.contains("mobile-menu-open") ? closeMenu() : openMenu();
  });
  close?.addEventListener("click", closeMenu);
  overlay.addEventListener("click", closeMenu);

  menu.querySelectorAll("a").forEach(link => link.addEventListener("click", closeMenu));

  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && document.body.classList.contains("mobile-menu-open")) {
      closeMenu();
    }
  });

  document.getElementById("mobile-login")?.addEventListener("click", () => {
    closeMenu();
    document.getElementById("login-open")?.click();
  });

  document.getElementById("mobile-font")?.addEventListener("click", () => {
    document.getElementById("font-toggle")?.click();
  });
})();

if (window.lucide) window.lucide.createIcons();
initScrollReveal();
restoreSession();
if (new URLSearchParams(window.location.search).get("login") === "required") openDialog("#auth-dialog");
loadVaccines();


/* Instalação do Saúde Perto como aplicativo (PWA) */
(() => {
  const banner = document.getElementById("pwa-install-banner");
  const installButton = document.getElementById("pwa-install-button");
  const dismissButton = document.getElementById("pwa-install-dismiss");
  const helpDialog = document.getElementById("pwa-install-help");
  const helpInstructions = document.getElementById("pwa-help-instructions");
  if (!banner || !installButton || !dismissButton || !helpDialog || !helpInstructions) return;

  const DISMISSED_KEY = "saude-perto:pwa-prompt-dismissed-until";
  const INSTALLED_KEY = "saude-perto:pwa-installed";
  const DISMISS_FOR = 7 * 24 * 60 * 60 * 1000;
  let deferredPrompt = null;

  const isInstalled = () => window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    window.navigator.standalone === true;

  const isMobile = () => window.matchMedia("(max-width: 760px)").matches ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  const wasInstalled = () => {
    try { return localStorage.getItem(INSTALLED_KEY) === "1"; }
    catch { return false; }
  };

  const wasDismissed = () => {
    try { return Number(localStorage.getItem(DISMISSED_KEY) || 0) > Date.now(); }
    catch { return false; }
  };

  const hideBanner = () => { banner.hidden = true; };

  const showBanner = () => {
    if (!isInstalled() && !wasInstalled() && isMobile() && !wasDismissed()) banner.hidden = false;
  };

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    installButton.textContent = "Instalar";
    showBanner();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    hideBanner();
    try { localStorage.setItem(INSTALLED_KEY, "1"); localStorage.removeItem(DISMISSED_KEY); } catch {}
  });

  dismissButton.addEventListener("click", () => {
    try { localStorage.setItem(DISMISSED_KEY, String(Date.now() + DISMISS_FOR)); } catch {}
    hideBanner();
  });

  installButton.addEventListener("click", async () => {
    if (isInstalled()) { hideBanner(); return; }
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice && choice.outcome === "accepted") hideBanner();
      deferredPrompt = null;
      return;
    }

    const isAppleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    helpInstructions.innerHTML = isAppleMobile
      ? "<p>1. Abra este site no Safari.</p><p>2. Toque no botão <b>Compartilhar</b>.</p><p>3. Escolha <b>Adicionar à Tela de Início</b> e confirme em <b>Adicionar</b>.</p>"
      : "<p>1. Abra o menu do navegador (⋮).</p><p>2. Toque em <b>Instalar aplicativo</b> ou <b>Adicionar à tela inicial</b>.</p><p>3. Confirme a instalação. O ícone aparecerá com o nome <b>Saúde Perto</b>.</p>";
    if (typeof helpDialog.showModal === "function") helpDialog.showModal();
    else window.alert(helpInstructions.textContent);
  });

  if ("serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/service-worker.js", { scope: "/" }).catch(() => {});
    }, { once: true });
  }

  if (isInstalled()) {
    try { localStorage.setItem(INSTALLED_KEY, "1"); } catch {}
    hideBanner();
  }

  if (!isInstalled() && !wasInstalled() && !wasDismissed()) {
    window.setTimeout(showBanner, 1200);
  }
})();
