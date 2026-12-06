const $=s=>document.querySelector(s);
async function api(url,options={}){const r=await fetch(url,{...options,credentials:"same-origin",headers:{"Content-Type":"application/json",...(options.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||"Não foi possível concluir.");return d}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function toast(m){const e=$("#toast");e.textContent=m;e.classList.add("show");setTimeout(()=>e.classList.remove("show"),3000)}
function statusLabel(s){return ({RECEIVED:"Recebida",IN_REVIEW:"Em análise",AWAITING_PATIENT:"Aguardando você",REFERRED:"Encaminhada",RESOLVED:"Resolvida",CLOSED:"Encerrada"})[s]||s}
async function loadRequests(){
 const box=$("#account-requests");box.innerHTML='<p class="muted">Carregando solicitações...</p>';
 try{const r=await api("/api/patient/service-requests");box.innerHTML=r.requests.length?r.requests.map(x=>'<article class="dashboard-appointment"><div class="dashboard-appointment-top"><b>'+esc(({CONSULTATION:"Consulta ou avaliação",VACCINATION:"Vacinação",GUIDANCE:"Orientação sobre serviços"})[x.category]||x.category)+'</b><span class="status-pill">'+esc(x.statusLabel||statusLabel(x.status))+'</span></div><p><i data-lucide="map-pin"></i>'+esc(x.healthUnit?.name||"Unidade de saúde")+'</p><p>'+esc(x.description)+'</p>'+(x.orientation?'<div class="location-note"><b>Orientação da unidade</b><p>'+esc(x.orientation)+'</p></div>':'<small class="muted">A unidade ainda não enviou uma orientação.</small>')+'<small>Enviada em '+esc(new Date(x.createdAt).toLocaleString("pt-BR"))+'</small></article>').join(""):'<div class="dashboard-empty"><i data-lucide="clipboard-list"></i><p>Você ainda não enviou solicitações.</p><small>Quando precisar, use “Fazer uma solicitação”.</small></div>';if(window.lucide)lucide.createIcons()}catch(e){box.innerHTML='<p class="form-error">'+esc(e.message)+'</p>'}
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
async function load(){await Promise.all([loadRequests(),loadAppointments()])}
async function init(){try{const s=await api("/api/auth/me");if(s.user.role!=="PATIENT"){location.href="/staff.html";return}$("#account-name").textContent=s.user.name||"cidadão";$("#account-email").textContent=s.user.email||"—";$("#account-cpf").textContent=s.user.cpf||"—";$("#account-sus").textContent=s.user.susCard||"Não informado";$("#account-phone").textContent=s.user.phone||"—";["#account-email","#account-cpf","#account-sus","#account-phone"].forEach(selector=>$(selector).classList.remove("skeleton-text"));await load()}catch{location.href="/?login=required"}}
$("#account-refresh").addEventListener("click",loadAppointments);
$("#requests-refresh").addEventListener("click",loadRequests);
$("#account-logout").addEventListener("click",async()=>{try{await api("/api/auth/logout",{method:"POST"});location.href="/"}catch(e){toast(e.message)}});
if(window.lucide)lucide.createIcons();init();
