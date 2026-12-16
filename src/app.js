"use strict";
const $ = (selector, root = document) => root.querySelector(selector);
const shapes = {
  home:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  ticket:'<path d="M3 7h18v4a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4z"/><path d="M14 7v11" stroke-dasharray="2 2"/>',
  folder:'<path d="M3 7V5h6l2 2h10v13H3z"/>',
  cash:'<rect x="3" y="6" width="18" height="13" rx="2"/><circle cx="12" cy="12.5" r="2.4"/><path d="M6 10h1m10 5h1"/>',
  receipt:'<path d="M5 3l2 2 2-2 3 2 3-2 2 2 2-2v18l-2-2-2 2-3-2-3 2-2-2-2 2zM8 9h8m-8 4h8"/>',
  chart:'<path d="M4 4v16h16M8 15v-4m5 4V7m5 8V9"/>',
  settings:'<path d="M4 6h16M4 12h16M4 18h16"/><path d="M8 4v4m8 2v4m-5 2v4" stroke-width="3"/>',
  grid:'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16M9 9v11"/>',
  people:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v2"/>',
  building:'<path d="m3 8 9-5 9 5M4 21h16M5 18h14M8 9v8m4-8v8m4-8v8"/>',
  search:'<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  back:'<path d="M20 12H5m6-6-6 6 6 6"/>',
  clock:'<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  check:'<path d="m5 12 4 4 10-10"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  download:'<path d="M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4"/>',
  eye:'<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/>',
  edit:'<path d="m5 15 10-10 4 4-10 10H5zM13 7l4 4"/>',
};
function icon(name) {
  return '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + shapes[name] + '</svg>';
}
document.querySelectorAll("[data-icon]").forEach(el => el.innerHTML = icon(el.dataset.icon));
const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
const normalize = value => String(value ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const soles = cents => new Intl.NumberFormat("es-PE", {style:"currency",currency:"PEN"}).format(cents / 100);
const dateText = date => new Intl.DateTimeFormat("es-PE", {day:"2-digit",month:"short",year:"numeric",timeZone:"America/Lima"}).format(new Date(date));
const now = () => new Date().toISOString();
const today = () => new Intl.DateTimeFormat("en-CA", {timeZone:"America/Lima",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const {stages,balance,payments,received,chargeBalances,operationGroup,receiptGroups,cashTotal}=Notarial;
let account=null,revision=0,publicOrigin=null,db=Notarial.initial();
let busy=false;
const roleIn=(...roles)=>roles.includes(account?.role);
const canCash=()=>roleIn("administrador","notario","caja");
const canApprove=()=>roleIn("administrador","notario");
const canReviewLegal=()=>roleIn(...Notarial.legalRoles);
const canEditTicket=()=>roleIn("administrador","notario","operaciones","legal");
const canArchive=()=>roleIn("administrador","notario","legal","archivo");
async function api(path, data) {
  const response=await fetch("/api/"+path,data===undefined?{}:{
    method:"POST",headers:{"Content-Type":"application/json","X-Notaria-Request":"1"},body:JSON.stringify(data)
  });
  const reply=await response.json();
  if(!response.ok){
    if(response.status===409&&reply.state){
      sync(reply);
      if(dialog.open)dialog.close();
      render();
      toast(reply.error);
    }
    if(response.status===401&&path!=="login"){account=null;if(dialog.open)dialog.close();loginScreen();}
    throw new Error(reply.error||"La operación no pudo completarse.");
  }
  return reply;
}
function sync(reply) {
  db=reply.state;revision=reply.revision;account=reply.account;publicOrigin=reply.publicOrigin;
}
async function perform(command,payload={}){
  const reply=await api("command",{command,payload,revision});
  sync(reply);
  return reply.result;
}
const groups = [
  ["GENERAL",[["inicio","Inicio","home"]]],
  ["TRABAJO NOTARIAL",[["operaciones","Operaciones","ticket"],["legal","Legal y Kardex","folder"],["caja","Caja","cash"],["cobranzas","Cobranzas","receipt"]]],
  ["DOCUMENTOS Y ARCHIVO",[["documentos","Documentos","receipt"],["cnl","CNL","check"],["uif","UIF / RO","receipt"],["registros","Registros Públicos","building"],["visita","Visita Notarial","folder"]]],
  ["GESTIÓN",[["gestion","Gestión","chart"],["alertas","Alertas","clock"],["reportes","Reportes","chart"],["administracion","Administración","people"],["mantenimiento","Mantenimiento","settings"],["auditoria","Auditoría","clock"],["modulos","Catálogo de módulos","grid"]]]
];
const labels = Object.fromEntries(groups.flatMap(([,items]) => items.map(([path,label]) => [path,label])));
const ticketCode = id => "TK-" + id;
const caseCode = ticket => ticket.area === "Legal" ? "K-" + ticket.id : ticket.groupSize>1?"TR-"+ticket.id:ticketCode(ticket.id);
const groupRef = id => '<a class="text-link" href="#operaciones/ticket-'+id+'">'+ticketCode(id)+'</a>';
const orderCode = order => "OC-" + order.id;
const paid = ticket => balance(ticket)===0;
const statusBadge = (text,tone="") => '<span class="badge '+tone+'">'+esc(text)+'</span>';
const paymentBadge = ticket => paid(ticket) ? statusBadge("Pagado","good") : statusBadge(received(ticket)>0?"Pago parcial":"Pendiente");
const stageBadge = ticket => statusBadge(stages[ticket.stage], ticket.stage === 4 ? "good" : "neutral");
const due = balance;
const navTo = hash => { if (location.hash === "#"+hash) render(); else location.hash = hash; };
const btn = (text,action,arg="",glyph="",style="outline") => '<button type="button" class="button '+style+'" data-action="'+action+'" data-arg="'+esc(arg)+'">'+(glyph ? icon(glyph) : "")+esc(text)+'</button>';
const link = (text,hash,glyph="",style="outline") => '<a class="button '+style+'" href="#'+hash+'">'+(glyph ? icon(glyph) : "")+esc(text)+'</a>';
const heading = (title, description, action="") => '<div class="heading"><div><h1>'+title+'</h1><p>'+description+'</p></div>'+action+'</div>';
const panel = (title,body,action="") => '<section class="panel"><div class="panel-title"><h2>'+title+'</h2>'+action+'</div>'+body+'</section>';
const table = (heads,items,empty="Sin registros para mostrar.") => '<div class="table-wrap"><table><thead><tr>'+heads.map(item=>"<th scope='col'>"+item+"</th>").join("")+'</tr></thead><tbody>'+(items.length ? items.map(row=>'<tr>'+row.map(cell=>'<td>'+cell+'</td>').join("")+'</tr>').join("") : '<tr><td class="empty" colspan="'+heads.length+'">'+esc(empty)+'</td></tr>')+'</tbody></table></div>';
const detailLink = ticket => '<a class="icon-button" href="#'+(ticket.area==="Legal" ? "legal" : "operaciones")+'/'+ticket.id+'" aria-label="Ver '+caseCode(ticket)+'">'+icon("eye")+'</a>';
const selectOptions = (list,value) => list.map(item => '<option value="'+esc(item[0])+'" '+(String(item[0])===String(value) ? "selected" : "")+'>'+esc(item[1])+'</option>').join("");
let fieldIndex = 0;
function field(label, controls, full=false) {
  const id = "field-" + ++fieldIndex;
  const control = controls.replace(/^<(input|select|textarea)\b/, '<$1 id="'+id+'"');
  return '<div class="field'+(full?" full":"")+'"><label for="'+id+'">'+esc(label)+'</label>'+control+'</div>';
}
const input = (name, type="text", options="required") => '<input name="'+name+'" type="'+type+'" '+options+'>';
const select = (name, values, value) => '<select name="'+name+'">'+selectOptions(values,value)+'</select>';
let toastTimer;
function toast(message) {
  $("#toast").textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("#toast").textContent = ""; }, 4800);
}
function tabs(base,items,current) {
  return '<nav class="tabs" aria-label="Vistas">'+items.map(([path,title]) =>
    '<a href="#'+base+'/'+path+'" '+(path===current?'aria-current="page"':'')+'>'+title+'</a>').join("")+'</nav>';
}
function metric(title,value,glyph) {
  return '<div class="metric"><span class="metric-icon">'+icon(glyph)+'</span><div><strong>'+value+'</strong><span>'+title+'</span></div></div>';
}
function quick(title,desc,hash,glyph) {
  return '<a class="quick-link" href="#'+hash+'">'+icon(glyph)+'<span><strong>'+title+'</strong><small>'+desc+'</small></span><span class="arrow">'+icon("arrow")+'</span></a>';
}
function ticketTable(tickets,area="") {
  return table([area==="Legal" ? "Kardex" : "Referencia","Cliente y servicio","Etapa","Pago","Importe",""],tickets.map(ticket => [
    detailRef(ticket)+(ticket.groupSize>1?'<small><a class="text-link" href="#operaciones/ticket-'+ticket.groupId+'">'+ticketCode(ticket.groupId)+'</a></small>':""),
    esc(ticket.client)+'<small>'+esc(ticket.service)+'</small>',stageBadge(ticket),paymentBadge(ticket),soles(ticket.price),detailLink(ticket)
  ]),"No se encontraron trámites.");
}
function home() {
  const date = new Intl.DateTimeFormat("es-PE",{dateStyle:"full",timeZone:"America/Lima"}).format(new Date());
  return '<section class="hero"><div><div class="eyebrow">'+esc(date)+'</div><h1>Panel notarial</h1><p>Consulta el avance de los trámites y atiende los pendientes de tu sede.</p><div class="hero-actions">'
    +((access("operaciones")&&canEditTicket())?btn("Nuevo ticket","ticket","Operaciones","plus","primary"):"")+(canCash()?link("Ver pendientes de pago","caja/pendientes","arrow"):"")+'</div></div></section>'
    +'<div class="metrics">'+metric("Trámites en curso",db.tickets.filter(t=>t.stage<4).length,"folder")
    +metric("Pendientes de pago",db.tickets.filter(t=>!paid(t)).length,"clock")
    +metric("Recaudación registrada",soles(db.tickets.reduce((sum,t)=>sum+received(t),0)),"cash")
    +metric("Kardex registrados",db.tickets.filter(t=>t.area==="Legal").length,"receipt")+'</div>'
    +'<div class="dashboard-grid">'+panel("Trámites recientes",'<div class="recent-table">'+ticketTable(db.tickets.slice(0,5))+'</div>',(access('operaciones')?'<a class="text-link" href="#operaciones">Ver operaciones →</a>':''))
    +panel("Accesos rápidos",'<div class="quick-list">'+(access("legal")?quick("Legal y Kardex","Expedientes protocolares","legal","folder"):"")
    +(canCash()?quick("Movimientos de Caja","Cobros y comprobantes internos","caja/movimientos","cash"):"")
    +quick("Reportes","Trámites, servicios y recaudación","reportes","chart")+'</div>')+'</div>';
}
function filterBar(search, extra="") {
  return '<div class="filters"><input data-filter="query" type="search" aria-label="Buscar en esta vista" placeholder="'+search+'">'+extra+'</div><div id="results"></div>';
}
function dateFields(from="",to=""){
  return field("Desde",'<input type="date" data-filter="from" value="'+esc(from)+'">')
    +field("Hasta",'<input type="date" data-filter="to" value="'+esc(to)+'">');
}
function proceedings(area) {
  return heading(area==="Legal"?"Legal y Kardex":"Operaciones",area==="Legal"
    ?"Consulta expedientes protocolares, participantes y avance del kardex."
    :"Registra tickets extraprotocolares y sigue el avance de cada trámite.",
    canEditTicket()?btn(area==="Legal"?"Nuevo kardex":"Nuevo ticket","ticket",area,"plus","primary"):"")
    +(area==="Legal"?tabs("legal",[["bandeja","Bandeja"],["cronologico","Índice cronológico"],["alfabetico","Índice alfabético"]],"bandeja"):"")
    +panel("Bandeja de trámites",filterBar("Buscar referencia, cliente o servicio",
      field("Etapa",'<select data-filter="stage">'+selectOptions([["","Todas"],...stages.map((stage,i)=>[i,stage])],"")+'</select>')+
      field("Pago",'<select data-filter="payment">'+selectOptions([["","Todos"],["pending","Pendiente"],["paid","Pagado"]],"")+'</select>')+dateFields()));
}
function legalIndex(view){
  return heading(view==="cronologico"?"Índice cronológico":"Índice alfabético",
    "Consulta las escrituras concluidas con fecha e instrumento registrados.",btn("Exportar índice","indexCsv","","download"))
    +tabs("legal",[["bandeja","Bandeja"],["cronologico","Índice cronológico"],["alfabetico","Índice alfabético"]],view)
    +panel("Escrituras inscritas en el índice",filterBar("Buscar instrumento, cliente o kardex",dateFields()
      +field("Registro",'<select data-filter="record">'+selectOptions([["","Todos"],...Notarial.records.Legal.map(r=>[r,r])],"")+'</select>')));
}
let indexSelection=[];
function legalIndexResult(items,filter,view){
  const numeric=(a,b)=>a.localeCompare(b,"es",{numeric:true});
  indexSelection=items.filter(t=>t.area==="Legal"&&t.stage===4&&t.instrument&&t.act?.date
    &&(!filter("from")||t.act.date>=filter("from"))&&(!filter("to")||t.act.date<=filter("to"))
    &&(!filter("record")||t.record===filter("record")))
    .sort((a,b)=>(view==="alfabetico"?numeric(a.client,b.client):a.act.date.localeCompare(b.act.date))
      ||numeric(a.instrument,b.instrument)||a.id-b.id);
  return table(["Fecha","Instrumento","Kardex","Registro","Cliente","Servicio"],indexSelection.map(t=>[
    t.act.date,esc(t.instrument),detailRef(t),esc(t.record||"—"),esc(t.client),esc(t.service)
  ]));
}
function groupedTicket(id){
  const list=operationGroup(db,id).sort((a,b)=>a.id-b.id);
  if(!list.length)return heading("Ticket no encontrado","Comprueba la referencia.",link("Volver","operaciones","back"));
  const sums=list.reduce((total,t)=>({price:total.price+t.price,due:total.due+due(t)}),{price:0,due:0});
  const byService=new Map();
  for(const t of list){
    const totals=byService.get(t.service)||{count:0,price:0,due:0};
    totals.count++;totals.price+=t.price;totals.due+=due(t);
    byService.set(t.service,totals);
  }
  const collect=canCash()&&list.length>1&&sums.due>0?btn("Cobrar ticket","payGroup",id,"cash","primary"):"";
  return heading(ticketCode(id),esc(list[0].client)+(list[0].reference?" · "+esc(list[0].reference):""),'<div class="actions">'+link("Volver a Operaciones","operaciones","back")+collect+'</div>')
    +'<div class="metrics">'+metric("Trámites",list.length,"folder")+metric("Importe total",soles(sums.price),"cash")+metric("Saldo total",soles(sums.due),"receipt")+'</div>'
    +panel("Liquidación por servicio",table(["Servicio","Trámites","Importe","Saldo"],Array.from(byService,([name,row])=>[esc(name),row.count,soles(row.price),soles(row.due)])))
    +panel("Trámites del ticket",ticketTable(list))
    +(canCash()&&list.some(t=>payments(t).length)?panel("Historial de cobros",movementTable(null,list)):"");
}
function actPanel(t){
  if(t.area!=="Legal"||!roleIn("administrador","notario","legal"))return "";
  return panel("Datos de escritura y valor declarado",'<dl><dt>Registro</dt><dd>'+esc(t.record||"Sin registro")
    +'</dd><dt>Fecha de escritura</dt><dd>'+esc(t.act?.date||"Pendiente")+'</dd><dt>Valor del acto</dt><dd>'
    +(t.act?.value!=null?esc(t.act.currency)+" "+(t.act.value/100).toFixed(2):"Sin valor declarado")+'</dd></dl>',
    t.cnl?.send==="Confirmado"?"":btn("Editar datos del acto","actData",t.id,"edit"));
}
function editAct(id){
  const t=byId(db.tickets,id);
  if(!t)return;
  modal("Datos del acto",field("Registro",select("record",Notarial.records.Legal.map(r=>[r,r]),t.record),true)
    +field("Fecha de escritura",input("actDate","date",'required max="'+today()+'" value="'+esc(t.act?.date)+'"'),true)
    +field("Moneda del acto",select("currency",[["","Sin declarar"],["PEN","PEN"],["USD","USD"]],t.act?.currency||""))
    +field("Valor declarado",input("value","number",'min="0" max="9999999.99" step="0.01" value="'+esc(t.act?.value!=null?t.act.value/100:"")+'"')),
    async data=>{
      await perform("ticket.actData",{id,record:data.get("record"),actDate:data.get("actDate"),currency:data.get("currency"),
        value:data.get("value")===""?null:amount(data,"value")});
    });
}
function cnlScreen(){
  const validation=[["","Todos"],["Pendiente","Pendiente"],["Listo","Listo"],["Con observaciones","Con observaciones"]];
  const sending=[["","Todos"],["Por transmitir","Por transmitir"],["Confirmado","Confirmado"],["Rechazado","Rechazado"]];
  const drop=(key,list)=>'<select data-filter="'+key+'">'+selectOptions(list,"")+'</select>';
  return heading("Bandeja CNL","Prevalida kardex y registra constancias de envíos realizados por el canal correspondiente.",btn("Exportar bandeja","cnlCsv","","download"))
    +'<p class="notice">La validación interna comprueba los datos disponibles en el portal. Los resultados externos se registran manualmente.</p>'
    +panel("Kardex para validación",filterBar("Buscar kardex, instrumento o servicio",field("Registro",drop("record",[["","Todos"],...Notarial.records.Legal.map(r=>[r,r])]))
      +field("Validación",drop("validation",validation))+field("Envío",drop("send",sending))
      +field("Desde",'<input type="date" data-filter="from">')+field("Hasta",'<input type="date" data-filter="to">')),
      btn("Validar selección","cnlValidate","","check","primary"));
}
let cnlSelection=[];
function cnlResults(items,filter){
  cnlSelection=items.filter(t=>t.area==="Legal"
    &&(!filter("from")||(t.act?.date||Notarial.day(t.created))>=filter("from"))
    &&(!filter("to")||(t.act?.date||Notarial.day(t.created))<=filter("to"))
    &&(!filter("record")||filter("record")===t.record)
    &&(!filter("validation")||filter("validation")===Notarial.cnlStatus(t))
    &&(!filter("send")||filter("send")===(t.cnl?.send||"Por transmitir")));
  const entries=cnlSelection.map(t=>[
    t.cnl?.send==="Confirmado"?"—":'<input type="checkbox" data-cnl-id="'+t.id+'" aria-label="Seleccionar '+caseCode(t)+'">',
    detailRef(t)+'<small>'+esc(t.instrument||"Sin instrumento")+'</small>',
    esc(t.record||"—")+'<small>'+esc(t.service)+'</small>',esc(t.act?.date||"—"),
    statusBadge(Notarial.cnlStatus(t),t.cnl?.validation==="Listo"?"good":"neutral")+(t.cnl?.issues||[]).map(issue=>'<small>'+esc(issue)+'</small>').join(""),
    statusBadge(t.cnl?.send||"Por transmitir",t.cnl?.send==="Confirmado"?"good":t.cnl?.send==="Rechazado"?"bad":"neutral")
      +(t.cnl?.result?'<small>'+esc(t.cnl.result.reference||t.cnl.result.note)+'</small>':""),
    canApprove()&&t.cnl?.validation==="Listo"&&t.cnl.send!=="Confirmado"?btn("Registrar resultado","cnlResult",t.id):"—"
  ]);
  return '<div class="metrics">'+metric("Kardex",entries.length,"folder")
    +metric("Listos",cnlSelection.filter(t=>t.cnl?.validation==="Listo").length,"check")
    +metric("Con observaciones",cnlSelection.filter(t=>t.cnl?.validation==="Con observaciones").length,"clock")
    +metric("Confirmados",cnlSelection.filter(t=>t.cnl?.send==="Confirmado").length,"receipt")+'</div>'
    +table(["","Kardex","Registro y servicio","Fecha escritura","Validación","Envío","Acción"],entries);
}
function cnlResultModal(id){
  modal("Registrar resultado externo",field("Resultado",select("status",[["Confirmado","Confirmado"],["Rechazado","Rechazado"]]),true)
    +field("Referencia externa",input("reference","text",'maxlength="100"'),true)
    +field("Motivo si hubo rechazo",input("note","text",'maxlength="180"'),true),async data=>{
      await perform("cnl.result",{id,...Object.fromEntries(data)});
    });
}
function uifScreen(id){
  const batch=byId(db.uifBatches,id);
  if(!batch)return heading("Lotes UIF / RO","Prepara una revisión interna de kardex según el periodo, el tipo de cambio y el monto mínimo.",btn("Preparar lote","uifPrepare","","plus","primary"))
    +'<p class="notice">La selección usa el valor declarado del acto. Los honorarios y cobros de Caja se registran aparte.</p>'
    +panel("Lotes preparados",table(["Periodo","S/ por USD","Umbral USD","Actos","Observados","Estado",""],db.uifBatches.map(b=>[
      b.start+" a "+b.end,(b.rate/10000).toFixed(4),(b.threshold/100).toFixed(2),b.lines.length,b.missing.length,statusBadge(b.state,b.state==="Revisado"?"good":"neutral"),
      link("Ver lote","uif/"+b.id,"eye")
    ])));
  const reference=id=>{const t=byId(db.tickets,id);return t?detailRef(t):"K-"+id;};
  return heading("Lote UIF / RO",batch.start+" a "+batch.end+" · "+batch.state,link("Volver a lotes","uif","back"))
    +'<p class="notice">Archivo de revisión interna. Los actos sin datos se listan para su corrección en Legal.</p>'
    +panel("Actos en el lote",table(["Kardex","Instrumento","Fecha","Servicio","Valor declarado","Equiv. USD"],batch.lines.map(row=>[
      reference(row.id),esc(row.instrument),row.date,esc(row.service),row.currency+" "+(row.value/100).toFixed(2),(row.usd/100).toFixed(2)
    ])),btn("Descargar revisión CSV","uifCsv",batch.id,"download")
      +(batch.state==="En revisión"&&!batch.missing.length&&batch.lines.length?btn("Marcar revisado","uifReview",batch.id,"check"):""))
    +panel("Actos con datos por completar",table(["Kardex","Observación"],batch.missing.map(row=>[reference(row.id),esc(row.reason)])));
}
function prepareUif(){
  modal("Preparar lote UIF / RO",field("Fecha inicial",input("start","date",'required value="'+today().slice(0,8)+'01"'))
    +field("Fecha final",input("end","date",'required value="'+today()+'"'))
    +field("Soles por USD",input("rate","number",'required min="0.0001" max="1000" step="0.0001"'))
    +field("Monto mínimo USD",moneyInput("threshold")),async data=>{
      const result=await perform("uif.prepare",{start:data.get("start"),end:data.get("end"),rate:Math.round(Number(data.get("rate"))*10000),threshold:amount(data,"threshold")});
      return {path:"uif/"+result.id};
    },"Preparar");
}
function exportUif(id){
  const b=byId(db.uifBatches,id);
  if(!b)return;
  saveCsv([["Estado","Kardex","Fecha","Registro","Instrumento","Servicio","Moneda","Valor","Equiv. USD","Observación"],
    ...b.lines.map(row=>["Incluido","K-"+row.id,row.date,row.record,row.instrument,row.service,row.currency,(row.value/100).toFixed(2),(row.usd/100).toFixed(2),""]),
    ...b.missing.map(row=>["Por completar","K-"+row.id,"","","","","","","",row.reason])],"revision-uif-"+b.start+"-"+b.end);
}

function ticketDetail(ticket) {
  const back = ticket.area==="Legal"?"legal":"operaciones";
  const active=ticket.stage<4;
  return heading(caseCode(ticket),esc(ticket.service)+" · "+esc(ticket.client),link("Volver a la bandeja",back,"back"))
    +'<div class="detail-grid">'+panel("Ficha del trámite",'<dl><dt>Referencia de ticket</dt><dd>'+(ticket.groupSize>1?link(ticketCode(ticket.groupId),"operaciones/ticket-"+ticket.groupId):ticketCode(ticket.groupId??ticket.id))+'</dd><dt>Ingreso</dt><dd>'+dateText(ticket.created)+'</dd><dt>Registro</dt><dd>'+esc(ticket.record||"Sin registro")+'</dd><dt>Referencia</dt><dd>'+esc(ticket.reference||"—")+'</dd><dt>Etapa</dt><dd>'+stageBadge(ticket)+'</dd><dt>Instrumento</dt><dd>'+esc(ticket.instrument || "Pendiente")+'</dd><dt>Notas</dt><dd>'+esc(ticket.notes || "Sin notas")+'</dd></dl><div class="actions">'
      +(active&&canEditTicket()&&(ticket.stage!==3||canApprove())?btn("Avanzar a "+stages[ticket.stage+1],"advance",ticket.id,"arrow","primary"):"")
      +(active&&canEditTicket()?btn("Editar notas","notes",ticket.id,"edit"):"")
      +(canEditTicket()&&[2,3].includes(ticket.stage)?btn("Devolver para corrección","return",ticket.id):"")+'</div>')
    +panel("Liquidación y Caja",'<dl><dt>Importe</dt><dd>'+soles(ticket.price)+'</dd><dt>Cobrado</dt><dd>'+soles(received(ticket))+'</dd><dt>Saldo</dt><dd>'+soles(due(ticket))+'</dd><dt>Estado de pago</dt><dd>'+paymentBadge(ticket)+'</dd></dl>'
      +(canCash()&&due(ticket)>0?(ticket.groupSize>1?btn("Cobrar ticket","payGroup",ticket.groupId,"cash","primary")
        :btn("Registrar cobro","pay",ticket.id,"cash","primary")):""))+'</div>'
    +actPanel(ticket)
    +(ticket.charges?.length?panel("Conceptos de la liquidación",chargeTable(ticket.charges)):"")
    +(ticket.area==="Legal"&&canReviewLegal()?legalNotesPanel(ticket):"")
    +panel("Participantes",table(["Nombre","Calidad",""],ticket.participants.map(item=>[esc(item.name),esc(item.role),ticket.stage<3&&canEditTicket()?btn("Retirar","participantRemove",ticket.id+"|"+item.id):""]),"No hay participantes visibles."),ticket.stage<3&&canEditTicket()?btn("Añadir participante","participant",ticket.id,"plus"):"")
    +panel("Documentos internos",docTable(db.documents.filter(d=>d.ticketId===ticket.id)),active&&(canEditTicket()||canArchive())?btn("Nuevo documento","document",ticket.id,"plus"):"")
    +(ticket.area==="Legal"&&ticket.stage===4&&canArchive()?panel("Despacho registral",registryTable(db.registry.filter(r=>r.ticketId===ticket.id)),btn("Preparar despacho","registry",ticket.id,"plus")):"")
    +panel("Alertas del trámite",alertsTable(db.alerts.filter(a=>a.ticketId===ticket.id)),active?btn("Nueva alerta","alert",ticket.id,"plus"):"")
    +panel("Historial",'<ol class="timeline">'+ticket.history.slice().reverse().map(event=>'<li>'+esc(event.label)+'<small>'+dateText(event.date)+' · '+esc(event.user)+'</small></li>').join("")+'</ol>');
}
function legalNotesPanel(ticket){
  const notes=ticket.legalNotes||[];
  const list=(title,items,inactive=false)=>'<details class="legal-note-list" '+(inactive?"":"open")+'><summary>'+title+' ('+items.length+')</summary>'
    +(items.length?items.map(note=>'<article class="legal-note"><div class="actions">'
      +statusBadge(note.type,note.type==="Urgente"?"bad":"neutral")
      +'<span class="muted">'+esc(note.user)+' · '+dateText(note.date)+'</span></div>'
      +'<p>'+esc(note.detail)+'</p>'
      +(inactive?'<small>Desactivada por '+esc(note.deactivatedBy)+' · '+dateText(note.deactivated)+' · '+esc(note.reason)+'</small>'
        :ticket.stage<4&&(note.user===account.user||canApprove())?btn("Desactivar nota","legalNoteDeactivate",ticket.id+"|"+note.id):"")
      +'</article>').join(""):'<p class="muted">Sin notas en esta vista.</p>')+'</details>';
  return panel("Notas legales",list("Activas",notes.filter(note=>!note.deactivated))
    +list("Desactivadas",notes.filter(note=>note.deactivated),true),
    ticket.stage<4?btn("Nueva nota legal","legalNote",ticket.id,"plus"):"");
}
function cash(view) {
  if(view?.startsWith("R001-"))return receiptView(view);
  if(view?.startsWith("cierre-"))return closureView(view.slice(7));
  const status=db.cash ? "Caja abierta" : "Caja cerrada";
  const controls=db.cash ? btn("Registrar egreso","expense","","cash")+btn("Cerrar caja","cashClose","","cash") : btn("Abrir caja","cashOpen","","cash","primary");
  const body = view==="movimientos" ? movementTable()+'<h3>Egresos</h3>'+table(["Fecha","Concepto","Importe"],db.expenses.map(e=>[dateText(e.date),esc(e.reason),soles(e.amount)]))
    : view==="cierres" ? table(["Fecha","Fondo inicial","Efectivo neto","Efectivo esperado","Efectivo contado","Diferencia",""],db.closures.map(c=>[dateText(c.closed),soles(c.fund),soles(c.cashTotal),soles(c.fund+c.cashTotal),soles(c.count),soles(c.count-c.fund-c.cashTotal),link("Ver cierre","caja/cierre-"+c.id,"eye")]))
    : filterBar("Buscar ticket, kardex, cliente o servicio",dateFields());
  return heading("Caja","Apertura, cobros, movimientos y arqueo de la sesión.",controls)
    +'<div class="notice"><strong>'+status+'</strong>'+(db.cash ? ' · Fondo inicial '+soles(db.cash.fund) : '')+'</div>'
    +tabs("caja",[["pendientes","Pendientes de pago"],["movimientos","Movimientos"],["cierres","Cierres"]],view)
    +panel(view==="movimientos"?"Movimientos de Caja":view==="cierres"?"Cierres de Caja":"Pendientes de pago",body);
}
function closureView(id) {
  const c=byId(db.closures,id);
  if(!c)return heading("Cierre no encontrado","Selecciona un cierre de Caja.",link("Volver","caja/cierres","back"));
  const summary=c.summary||Notarial.cashSummary(db,c.id);
  const expected=c.fund+c.cashTotal, difference=c.count-expected;
  const detail=table(["Concepto","Importe"],[
    ["Fondo inicial",soles(c.fund)],["Cobros vigentes en efectivo",soles(summary.totals.Efectivo)],
    ["Egresos en efectivo",soles(summary.expenses)],["Efectivo esperado",soles(expected)],["Efectivo contado",soles(c.count)],
    ["Diferencia",soles(difference)],["Comprobantes anulados",soles(summary.voided)]
  ]);
  return heading("Cierre de Caja",dateText(c.closed)+" · Cerrado por "+esc(c.closedBy),link("Volver a cierres","caja/cierres","back"))
    +'<div class="detail-grid">'+panel("Arqueo",detail+(c.note?'<p class="notice">Justificación: '+esc(c.note)+'</p>':""))
    +panel("Cierre por forma de pago",table(["Forma","Cobros vigentes"],Object.entries(summary.totals).map(([k,v])=>[esc(k),soles(v)]))
      +'<p>Comprobantes vigentes: '+summary.count+'</p>')+'</div>'
    +panel("Comprobantes de la sesión",movementTable(c.id),'<div class="actions">'+btn("Exportar cierre","exportClosure",c.id,"download")+btn("Imprimir cierre","print","","receipt")+'</div>');
}

function receiptView(number) {
  const entries=receiptGroups(db,{receipt:number}).get(number);
  if(!entries)return heading("Comprobante interno no encontrado","Comprueba la numeración en Movimientos de Caja.",link("Movimientos","caja/movimientos","back"));
  const {payment}=entries[0];
  const total=receiptTotal(entries);
  const status=statusBadge(payment.voided?"Anulado":"Vigente",payment.voided?"bad":"good");
  const rows=entries.sort((a,b)=>a.ticket.id-b.ticket.id).flatMap(({ticket,payment})=>{
    if(!payment.allocations)return [[detailRef(ticket),esc(ticket.service),soles(payment.amount)]];
    const charges=chargeBalances(ticket);
    return payment.allocations.map(({line,amount})=>[
      detailRef(ticket),esc(charges[line].name)+'<small>'+esc(ticket.service)+'</small>',soles(amount)
    ]);
  });
  return heading(esc(number),"Comprobante de control interno · "+dateText(payment.date),link("Movimientos","caja/movimientos","back"))
    +panel("Detalle del cobro",'<p class="notice">Control de caja de la sede. Sin validez como comprobante electrónico tributario.</p>'
      +'<dl class="receipt-summary"><dt>Cliente</dt><dd>'+esc(entries[0].ticket.client)+'</dd>'
      +(payment.groupId?'<dt>Ticket</dt><dd>'+groupRef(payment.groupId)+'</dd>':"")
      +'<dt>Forma de pago</dt><dd>'+esc(payment.method)+'</dd><dt>Estado</dt><dd>'+status+'</dd></dl>'
      +(payment.reference?'<p class="receipt-note">Referencia de pago: '+esc(payment.reference)+'</p>':"")
      +(payment.voided?'<p class="receipt-note">Motivo de anulación: '+esc(payment.reason)+'</p>':"")
      +table(["Trámite","Concepto o servicio","Importe"],[...rows,["","<strong>Total</strong>","<strong>"+soles(total)+"</strong>"]]),
      btn("Imprimir ficha","print","","receipt"));
}
const receiptTotal = entries => entries.reduce((sum,{payment})=>sum+payment.amount,0);
function movementTable(sessionId=null,tickets=db.tickets) {
  const groups=Array.from(receiptGroups({tickets},{session:sessionId})).sort(([a],[b])=>b.localeCompare(a,"es",{numeric:true}));
  return table(["Comprobante","Ticket","Forma de pago","Importe","Estado","Acción"],groups.map(([number,entries])=>{
    const {ticket,payment}=entries[0];
    const canVoid=payment.session===db.cash?.id&&entries.every(entry=>entry.ticket.stage<4);
    return [
      '<a class="text-link" href="#caja/'+esc(number)+'">'+esc(number)+'</a>',
      payment.groupId?groupRef(payment.groupId)+'<small>'+entries.length+(entries.length===1?' trámite':' trámites')+'</small>':detailRef(ticket),
      esc(payment.method),soles(receiptTotal(entries)),
      payment.voided ? statusBadge("Anulado","bad") : statusBadge("Vigente","good"),
      payment.voided ? esc(payment.reason) : (canVoid?btn("Anular","void",ticket.id+"|"+number):"—")
    ];
  }));
}
function detailRef(ticket) {
  return '<a class="text-link" href="#'+(ticket.area==="Legal"?"legal":"operaciones")+'/'+ticket.id+'">'+caseCode(ticket)+'</a>';
}
function collections(view) {
  const nav=tabs("cobranzas",[["ordenes","Órdenes a comprobante"],["estados","Estado de cuenta"]],view);
  if (view==="estados") {
    return heading("Cobranzas","Consulta los saldos y cobros por cliente.")+nav
      +panel("Estado de cuenta",filterBar("Buscar cliente"));
  }
  return heading("Cobranzas","Prepara órdenes sobre tickets pendientes y conviértelas en registros de Caja.",
    btn("Nueva orden","order","","plus","primary"))+nav
    +panel("Órdenes de cobranza",table(["Orden","Referencia","Cliente","Importe","Estado","Acción"],db.orders.map(order=>{
      const ticket=db.tickets.find(t=>t.id===order.ticketId);
      return [orderCode(order),detailRef(ticket),esc(ticket.client),soles(order.amount ?? payments(ticket).find(p=>p.receipt===order.receipt)?.amount ?? due(ticket)),statusBadge(order.state,order.state==="Emitida"?"good":"neutral"),
        order.state==="Pendiente" ? btn("Convertir","convert",order.id,"receipt")+btn("Cancelar","orderCancel",order.id) : esc(order.receipt || "—")];
    })));
}
function reportNav(view){
  if(roleIn("caja"))return "";
  const options=[["operativo","Operativo"],["qr","Documentos Digitales QR"]];
  if(canReviewLegal())options.splice(1,0,["pendientes-escriturar","Pendientes de escriturar"]);
  return tabs("reportes",options,view);
}
function writingReport(){
  const current=today();
  const users=Array.from(new Set(Notarial.pendingWriting(db).map(row=>row.user))).sort((a,b)=>a.localeCompare(b,"es"));
  return heading("Pendientes de escriturar","Consulta los kárdex con minuta interna o parte de trabajo vigente que siguen sin instrumento.")
    +reportNav("pendientes-escriturar")
    +panel("Filtros",'<div id="writing-filters" class="filters"><input data-filter="query" type="search" aria-label="Buscar por servicio, usuario o kárdex" placeholder="Servicio, usuario o kárdex">'
      +field("Usuario",'<select data-filter="user">'+selectOptions([["","Todos los usuarios"],...users.map(user=>[user,user])],"")+'</select>')
      +dateFields(current.slice(0,8)+"01",current)+btn("Limpiar filtros","writingReset")+'</div>')
    +'<div class="actions writing-modes" role="group" aria-label="Vista del reporte">'
    +'<button type="button" class="button outline" aria-pressed="true" data-action="writingMode" data-arg="data">Datos</button>'
    +'<button type="button" class="button outline" aria-pressed="false" data-action="writingMode" data-arg="charts">Gráficos</button></div><div id="results"></div>';
}
function writingResults(value){
  const start=value("from"),end=value("to"),user=value("user"),query=normalize(value("query").trim());
  if(start&&end&&start>end)return '<p class="notice">La fecha Desde debe ser anterior o igual a Hasta.</p>';
  const rows=Notarial.pendingWriting(db).filter(row=>{
    const date=Notarial.day(row.date);
    return (!start||date>=start)&&(!end||date<=end)&&(!user||row.user===user)
      &&normalize([caseCode(row.ticket),"K"+row.ticket.id,row.ticket.service,row.user].join(" ")).includes(query);
  });
  const users=new Set(rows.map(row=>row.user)),services=new Set(rows.map(row=>row.ticket.service));
  const metrics='<div class="metrics">'+metric("Pendientes",rows.length,"clock")+metric("Usuarios",users.size,"people")
    +metric("Servicios",services.size,"folder")+'</div>';
  if($('[data-action="writingMode"][aria-pressed="true"]').dataset.arg==="data"){
    const dateTime=new Intl.DateTimeFormat("es-PE",{dateStyle:"short",timeStyle:"short",timeZone:"America/Lima"});
    return metrics+panel("Resultado del reporte",table(["Kárdex","Registro","Servicio","Etapa actual","Fecha del documento","Usuario"],
      rows.map(({ticket,date,user})=>[detailRef(ticket),esc(ticket.record||"—"),esc(ticket.service),stageBadge(ticket),
        dateTime.format(new Date(date)),esc(user)]),"No hay kárdex pendientes con estos filtros."));
  }
  if(!rows.length)return metrics+'<p class="empty">No hay kárdex pendientes con estos filtros.</p>';
  return metrics+panel("Evolución diaria de pendientes",writingBars(rows,row=>Notarial.day(row.date),true))
    +'<div class="detail-grid">'+panel("Servicios con mayor pendiente",writingBars(rows,row=>row.ticket.service))
    +panel("Usuarios con mayor pendiente",writingBars(rows,row=>row.user))+'</div>'
    +panel("Pendientes por registro",writingBars(rows,row=>row.ticket.record||"Sin registro"));
}
function writingBars(rows,key,chronological=false){
  const counts=new Map();
  for(const row of rows){
    const label=key(row);
    counts.set(label,(counts.get(label)||0)+1);
  }
  const sorted=Array.from(counts).sort(([name,a],[other,b])=>chronological?name.localeCompare(other):b-a||name.localeCompare(other,"es"));
  const max=sorted.reduce((largest,[,count])=>Math.max(largest,count),1);
  return '<ul class="writing-bars">'+sorted.map(([label,count])=>'<li><span>'+esc(label)+'</span>'
    +'<meter aria-hidden="true" min="0" max="'+max+'" value="'+count+'"></meter><strong>'+count+'</strong></li>').join("")+'</ul>';
}
function reports(view) {
  if(view==="qr"&&!roleIn("caja"))return qrReport();
  if(view==="pendientes-escriturar"&&canReviewLegal())return writingReport();
  return heading("Reportes","Consulta las operaciones registradas y exporta los resultados.",
    btn("Exportar CSV","export","","download","primary"))
    +reportNav("operativo")
    +panel("Ticket vs comprobante",filterBar("Buscar ticket, kardex o cliente",
      field("Desde",'<input type="date" data-filter="from">')+field("Hasta",'<input type="date" data-filter="to">')
      +field("Área",'<select data-filter="area">'+selectOptions([["","Todas"],["Legal","Legal"],["Operaciones","Operaciones"]],"")+'</select>')))
    +panel("Resumen por servicio",'<div id="report-summary"></div>');
}
function conceptsScreen(){
  return heading("Conceptos liquidables","Configura los cargos que se pueden añadir a las tarifas de los servicios.",btn("Nuevo concepto","concept","","plus","primary"))
    +maintenanceTabs("conceptos")+panel("Catálogo de conceptos",table(["Concepto","Tipo","Cantidad","Inclusión","Estado",""],
      db.concepts.map(c=>[esc(c.name),esc(c.type),c.editable?"Editable":"Fija",c.optional?"Opcional":"Obligatoria",
        statusBadge(c.active?"Activo":"Inactivo",c.active?"good":"neutral"),
        '<div class="actions">'+btn("Editar","concept",c.id,"edit")+btn(c.active?"Desactivar":"Activar","conceptToggle",c.id)+'</div>'])));
}
function editConcept(id){
  const c=byId(db.concepts,id);
  modal(c?"Editar concepto":"Nuevo concepto",
    field("Nombre del concepto",input("name","text",'required maxlength="100" value="'+esc(c?.name)+'"'),true)+
    field("Tipo",select("type",Notarial.conceptTypes.map(type=>[type,type]),c?.type))+
    field("Cantidad",select("editable",[["no","Fija"],["yes","Editable"]],c?.editable?"yes":"no"))+
    field("Inclusión",select("optional",[["no","Obligatoria"],["yes","Opcional"]],c?.optional?"yes":"no")),
    async data=>{await perform("concept.save",{id,name:data.get("name"),type:data.get("type"),editable:data.get("editable")==="yes",optional:data.get("optional")==="yes"});});
}
function editTariff(id){
  const service=byId(db.services,id);
  if(!service)return;
  const active=db.concepts.filter(c=>c.active);
  if(!active.length&&!service.tariffConcepts?.length){toast("Crea un concepto activo en Mantenimiento.");return;}
  const checkedFields=active.map(c=>{
    const assigned=byId(service.tariffConcepts||[],c.id);
    return '<fieldset class="field full tariff-fields"><legend>'+esc(c.name)+'</legend>'
      +field("Agregar "+c.name,'<input name="enabled-'+c.id+'" type="checkbox" '+(assigned?"checked":"")+'>')
      +field("Precio unitario en soles",moneyInput("price-"+c.id,assigned?assigned.price/100:0))
      +field("Cantidad inicial",input("qty-"+c.id,"number",'required min="1" max="100000" step="1" value="'+(assigned?.defaultQuantity??1)+'"'))
      +'</fieldset>';
  }).join("");
  modal("Conceptos de la tarifa",'<p class="notice field full">Servicio: '+esc(service.name)+' · Tarifa base '+soles(service.price)+'. Los conceptos seleccionados se añaden a la tarifa base.</p>'
    +checkedFields,async data=>{
      const concepts=active.filter(c=>data.has("enabled-"+c.id)).map(c=>({id:c.id,price:amount(data,"price-"+c.id),defaultQuantity:Number(data.get("qty-"+c.id))}));
      await perform("service.tariff",{id,concepts});
    },"Guardar tarifa");
}
function recordsScreen(){
  const items=Object.entries(Notarial.records).flatMap(([area,list])=>list.map(record=>{
    const rule=Notarial.registerRule(db,{area,record});
    return [esc(area),esc(record),rule?.automatic?"Automática al concluir":"Manual",esc(rule?.prefix||"—"),
      rule?.automatic&&rule.annual?"Anual":"—",btn("Configurar","register",area+"|"+record,"edit")];
  }));
  return heading("Registros por notaría","Configura la numeración de instrumentos por registro de la sede.")+maintenanceTabs("registros")
    +panel("Registros de Operaciones y Legal",table(["Área","Registro","Numeración","Prefijo","Reinicio",""],items));
}
function editRegister(arg){
  const [area,record]=arg.split("|");
  const rule=Notarial.registerRule(db,{area,record});
  modal("Configurar registro",
    '<p class="notice field full">'+esc(area)+" · "+esc(record)+'</p>'+
    field("Numeración",select("automatic",[["no","Manual"],["yes","Automática"]],rule?.automatic?"yes":"no"),true)+
    field("Prefijo",input("prefix","text",'maxlength="12" value="'+esc(rule?.prefix)+'"'))+
    field("Reinicio",select("annual",[["no","Continuo"],["yes","Por año"]],rule?.annual?"yes":"no")),
    async data=>{await perform("register.configure",{area,record,prefix:data.get("prefix"),automatic:data.get("automatic")==="yes",annual:data.get("annual")==="yes"});});
}
function chargeTable(items){
  return table(["Concepto","Tipo","Cantidad","Unitario","Importe"],items.map(item=>[
    esc(item.name),esc(item.type),item.quantity,soles(item.unit),soles(item.total)
  ]));
}

function maintenanceTabs(current){
  return tabs("mantenimiento",[["servicios","Servicios"],["conceptos","Conceptos"],["registros","Registros por notaría"]],current);
}
function maintenance(view) {
  if(view==="conceptos")return conceptsScreen();
  if(view==="registros")return recordsScreen();
  return heading("Mantenimiento","Administra los servicios y las tarifas de referencia para nuevos trámites.",
    btn("Nuevo servicio","service","","plus","primary"))
    +maintenanceTabs("servicios")
    +panel("Catálogo de servicios",table(["Servicio","Área","Registro","Tarifa por trámite","Estado","Acciones"],db.services.map(service=>[
      esc(service.name),esc(service.area),esc(Notarial.serviceRecord(service)||"Sin configurar"),soles(service.price),statusBadge(service.active?"Activo":"Inactivo",service.active?"good":"neutral"),
      '<div class="actions">'+btn("Editar","service",service.id,"edit")+btn("Tarifas","serviceTariff",service.id)+btn(service.active?"Desactivar":"Activar","toggleService",service.id)+'</div>'
    ])))+panel("Usuarios de la sede",table(["Usuario","Perfil","Estado",""],(db.users||[]).map(user=>[
      esc(user.user),esc(user.role),statusBadge(user.active?"Activo":"Inactivo",user.active?"good":"neutral"),
      user.user!==account.user?btn(user.active?"Desactivar":"Activar","userToggle",user.user):""
    ])),btn("Nuevo usuario","user","","plus"));
}
function coverage() {
  return heading("Catálogo de módulos","Revisa las opciones de referencia y el alcance operativo de esta versión.")
    +panel("Inventario funcional",filterBar("Buscar módulo u opción",
      field("Cobertura",'<select data-filter="coverage"><option value="">Toda</option><option value="mapped">Módulos con funciones iniciales</option><option value="pending">Pendientes de implementación</option></select>')));
}
const implementedOptions={
  "Operaciones":["Crear ticket","Plataforma"],
  "Legal":["Crear ticket","Plataforma","Consulta"],
  "Caja":["Cobrar","Apertura caja","Pendientes de pago","Trans. generales","Mov. caja anulados","Egresos","Cuadre resumen caja","Cierre x forma de pago"],
  "Cobranzas":["Convertir ordenes a comprobante","Estado de cuenta"],
  "Mantenimiento":["Usuarios","Servicios","Logs","Conceptos","Registros por notaria"],
  "Registros Publicos":["Despacho registral pendientes","Despacho registral solicitudes","Reporte RR. PP."],
  "Visita Notarial":["Reporte Cronologico","Reporte Alfabetico","Cartas notariales","Libros","Viajes","Poderes"],
  "Reportes":["Servicio Resumen","Ticket vs Comprobante","Pendientes escriturar","Documentos Digitales QR"],
  "Administración":["Clientes"],
  "Alertas":["Alertas Notariales","Ingresar Alertas"],
  "Gestion":["Concluidas","Por Servicio","Saldo Recibo","Reporte Produccion"],
  "CNL":["Reporte CNL"],
  "UIF":["Reporte UIF"]
};
const modules = {
  "Operaciones":"operaciones","Legal":"legal","Caja":"caja","Cobranzas":"cobranzas","Mantenimiento":"mantenimiento","Reportes":"reportes","Visita Notarial":"visita","Administración":"administracion","Alertas":"alertas","Gestion":"gestion","CNL":"cnl","UIF":"uif","RO / UIF":"uif","Registros Publicos":"registros"
};
function coverageResults() {
  const query=normalize($('[data-filter="query"]').value);
  const mode=$('[data-filter="coverage"]').value;
  return CATALOG.filter(root=> !mode || (mode==="mapped")===Boolean(modules[root.name])).map(root=>{
    const children=root.options.filter(name=> normalize(root.name+" "+name).includes(query));
    if (!children.length && !normalize(root.name).includes(query)) return "";
    const path=modules[root.name];
    return '<details class="quick-link" '+(query?"open":"")+'><summary><strong>'+esc(root.name)+'</strong> · '+root.options.length+' opciones &nbsp; '+statusBadge(path?"Implementación parcial":"Pendiente",path?"good":"neutral")+'</summary>'
      +(path&&access(path)?'<p><a class="text-link" href="#'+path+'">Abrir módulo inicial →</a></p>':"")
      +'<ul>'+children.map(name=>{
        const local=(implementedOptions[root.name]||[]).some(option=>normalize(option)===normalize(name));
        return '<li>'+esc(name)+' · '+statusBadge(local?"Flujo local disponible":"Pendiente",local?"good":"neutral")+'</li>';
      }).join("")+'</ul></details>';
  }).join("") || '<div class="empty">No se encontraron módulos u opciones.</div>';
}
let reportSelection=[];
let route;
function filtered() {
  const value = name => $('[data-filter="'+name+'"]')?.value || "";
  if(route.module==="reportes"&&route.view==="pendientes-escriturar"&&canReviewLegal())return writingResults(value);
  const query=normalize(value("query"));
  const contains=ticket=>normalize([ticketCode(ticket.groupId??ticket.id),caseCode(ticket),ticket.client,ticket.service,ticket.instrument,ticket.reference,...payments(ticket).map(p=>p.receipt)].join(" ")).includes(query);
  const base=db.tickets.filter(contains);
  const localDate = date => new Intl.DateTimeFormat("en-CA",{timeZone:"America/Lima",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(date));
  const byPeriod=()=>base.filter(ticket=>(!value("area") || value("area")===ticket.area)
    && (!value("from") || localDate(ticket.created)>=value("from"))
    && (!value("to") || localDate(ticket.created)<=value("to")));
  switch(route.module) {
    case "operaciones": case "legal": {
      const area=route.module==="legal"?"Legal":"Operaciones";
      if(area==="Legal"&&["cronologico","alfabetico"].includes(route.view))return legalIndexResult(base,value,route.view);
      return ticketTable(byPeriod().filter(ticket=>ticket.area===area
        && (value("stage")==="" || ticket.stage===Number(value("stage")))
        && (!value("payment") || paid(ticket)===(value("payment")==="paid"))),area);
    }
    case "caja": {
      const groupIds=new Set();
      const rows=[];
      for(const t of byPeriod()){
        if(t.groupSize>1){
          if(groupIds.has(t.groupId))continue;
          groupIds.add(t.groupId);
          const items=operationGroup(db,t.groupId);
          const pending=items.filter(ticket=>!paid(ticket));
          if(pending.length)rows.push([groupRef(t.groupId),esc(t.client)+'<small>'+pending.length+' de '+items.length+
            ' trámites con saldo</small>',dateText(t.created),soles(pending.reduce((sum,ticket)=>sum+due(ticket),0)),btn("Cobrar","payGroup",t.groupId,"cash")]);
        }else if(!paid(t)){
          rows.push([detailRef(t),esc(t.client)+'<small>'+esc(t.service)+'</small>',dateText(t.created),soles(due(t)),btn("Cobrar","pay",t.id,"cash")]);
        }
      }
      return table(["Referencia","Cliente y servicio","Fecha de ingreso","Saldo","Acción"],rows,"No hay pagos pendientes con estos filtros.");
    }
    case "cobranzas": {
      const sums=new Map();
      for (const ticket of db.tickets.filter(t=>normalize(t.client).includes(query))) {
        const customer=normalize(ticket.client);
        const row=sums.get(customer) || {name:ticket.client,count:0,billed:0,due:0};
        row.count++; row.billed+=ticket.price; row.due+=due(ticket); sums.set(customer,row);
      }
      return table(["Cliente","Trámites","Importe","Cobrado","Saldo"],Array.from(sums.values(),row=>[
        esc(row.name),row.count,soles(row.billed),soles(row.billed-row.due),soles(row.due)
      ]));
    }
    case "cnl": return cnlResults(base,value);
    case "administracion": return clientsResult(query);
    case "gestion": return managementResult(byPeriod(),route.view);
    case "reportes": {
      reportSelection=byPeriod();
      const summary=new Map();
      for(const ticket of reportSelection){
        const row=summary.get(ticket.service) || {count:0,paid:0,due:0};
        row.count++; row.paid+=ticket.price-due(ticket); row.due+=due(ticket); summary.set(ticket.service,row);
      }
      $("#report-summary").innerHTML=table(["Servicio","Trámites","Cobrado","Pendiente"],Array.from(summary,([name,r])=>[esc(name),r.count,soles(r.paid),soles(r.due)]));
      return table(["Referencia","Cliente","Servicio","Comprobante interno","Pago","Importe"],reportSelection.map(ticket=>[
        detailRef(ticket),esc(ticket.client),esc(ticket.service),esc(payments(ticket).filter(p=>!p.voided).map(p=>p.receipt).join(", ") || "—"),paymentBadge(ticket),soles(ticket.price)
      ]));
    }
    default: return coverageResults();
  }
}
function updateResults() {
  const target=$("#results");
  if(target) target.innerHTML=filtered();
}
function access(module){
  if(!account)return false;
  if(["inicio","reportes","modulos"].includes(module))return true;
  if(module==="mantenimiento")return roleIn("administrador");
  if(module==="administracion"||module==="uif")return canApprove();
  if(module==="cnl")return roleIn("administrador","notario","legal");
  if(module==="gestion"||module==="alertas")return true;
  if(module==="auditoria")return canApprove();
  if(module==="operaciones")return roleIn("administrador","notario","operaciones","caja","archivo");
  if(module==="legal")return roleIn("administrador","notario","legal","caja","archivo");
  if(module==="caja"||module==="cobranzas")return canCash();
  if(module==="documentos")return !roleIn("caja");
  return canArchive();
}
function render() {
  if(!account)return loginScreen();
  $("body").classList.remove("login");
  $(".sidebar-footer").innerHTML='<span class="avatar">TZ</span><div><strong>'+esc(account.user)+'</strong><small>'+esc(account.role)+'</small></div>'+btn("Salir","logout");

  const [path,sub]=(location.hash.slice(1)||"inicio").split("/");
  const module=labels[path]&&access(path)?path:"inicio";
  const defaults={caja:"pendientes",cobranzas:"ordenes"};
  const allowed={caja:["pendientes","movimientos","cierres"],cobranzas:["ordenes","estados"]};
  const receipt=module==="caja" && /^(?:R001-\d+|cierre-[a-f0-9-]+)$/.test(sub||"");
  const view=allowed[module] && !allowed[module].includes(sub) && !receipt ? defaults[module] : sub;
  route={module,view};
  $("#nav").innerHTML=groups.map(([label,items])=>'<div class="nav-label">'+label+'</div>'+items.filter(([href])=>access(href)).map(([href,text,glyph])=>
    '<a class="nav-link" href="#'+href+'" '+(module===href?'aria-current="page"':'')+'>'+icon(glyph)+text+'</a>').join("")).join("");
  $("#crumb").innerHTML='Gestión notarial <span aria-hidden="true">/</span> <strong>'+labels[module]+'</strong>';
  let content;
  if (module==="operaciones" || module==="legal") {
    const area=module==="legal"?"Legal":"Operaciones";
    const ticket=db.tickets.find(t=>t.id===Number(view)&&t.area===area);
    if(module==="legal"&&["cronologico","alfabetico"].includes(view)) content=legalIndex(view);
    else if(module==="operaciones"&&/^ticket-\d+$/.test(view||"")) content=groupedTicket(Number(view.slice(7)));
    else content=view && view!=="bandeja" ? (ticket ? ticketDetail(ticket) : heading("Trámite no encontrado","Comprueba la referencia en la bandeja.",link("Volver",module,"back"))) : proceedings(area);
  } else {
    content={inicio:home,caja:cash,cobranzas:collections,reportes:reports,mantenimiento:maintenance,modulos:coverage,documentos:documents,registros:registry,visita:visits,auditoria:audit,administracion:adminScreen,alertas:alertsScreen,gestion:management,cnl:cnlScreen,uif:uifScreen}[module](view);
  }
  $("#main").innerHTML=content;
  updateResults();
}
const dialog=$("#dialog");
const error = message => { throw new Error(message); };
function modal(title,body,submit=null,label="Guardar") {
  dialog.innerHTML='<div class="dialog-title"><h2 id="dialog-title">'+title+'</h2><button class="icon-button" type="button" data-action="close" aria-label="Cerrar">'+icon("close")+'</button></div>'
    +(submit?'<form id="dialog-form"><div class="form-grid">'+body+'</div><p class="form-error" role="alert"></p><div class="form-actions">'
      +btn("Cancelar","close")+'<button type="submit" class="button primary">'+label+'</button></div></form>':body);
  if(!dialog.open)dialog.showModal();
  if(submit)$("#dialog-form").addEventListener("submit",async event=>{
    event.preventDefault();
    const form=event.currentTarget;
    if(busy)return;
    busy=true;
    const submitButton=form.querySelector('button[type="submit"]');
    submitButton.disabled=true;
    try{
      const next=await submit(new FormData(form)) || {};
      if(dialog.open)dialog.close();
      if(next.path)navTo(next.path);else render();
      toast(next.message || "Cambios guardados.");
    }catch(e){
      if(dialog.open)$(".form-error",form).textContent=e.message;
    }finally{
      busy=false;
      submitButton.disabled=false;
    }
  });
}
function amount(data,key) {
  const raw=String(data.get(key)).trim();
  if(!/^\d{1,7}(\.\d{1,2})?$/.test(raw)) error("Indica un importe válido con hasta dos decimales.");
  return Math.round(Number(raw)*100);
}
function required(data,key,label) {
  const value=String(data.get(key) || "").trim();
  if(!value) error("Completa "+label+".");
  return value;
}
const moneyInput = (name,value="") => input(name,"number",'required min="0" max="9999999" step="0.01" '+(value===""?"":'value="'+value+'"'));
const byId=(items,id)=>items.find(item=>String(item.id)===String(id));
function loginScreen(message="") {
  $("body").classList.add("login");
  $("#nav").innerHTML="";
  $("#main").innerHTML='<section class="panel login-card"><h1>Portal notarial</h1><p class="muted">Ingresa con una cuenta de la sede.</p><form id="sign-in">'
    +field("Usuario",input("username","text",'required autocomplete="username" maxlength="40"'),true)
    +field("Contraseña",input("password","password",'required autocomplete="current-password" maxlength="128"'),true)
    +'<p class="form-error" role="alert">'+esc(message)+'</p><button class="button primary" type="submit">Ingresar</button></form></section>';
  $("#sign-in").addEventListener("submit",async event=>{
    event.preventDefault();
    const form=event.currentTarget,data=new FormData(form),button=form.querySelector("button");
    button.disabled=true;
    try{
      sync(await api("login",{user:String(data.get("username")).trim(),password:data.get("password")}));
      render();
    }catch(e){$(".form-error",form).textContent=e.message;}
    finally{button.disabled=false;}
  });
}
function createTicket(area) {
  const clients=(db.clients||[]).filter(c=>c.active);
  const available=db.services.filter(s=>s.active&&s.area===area&&Notarial.serviceRecord(s)&&Notarial.tariffConcepts(db,s).every(item=>item.concept?.active));
  if(!available.length){modal("Servicios disponibles",'<p class="notice">Comprueba que el servicio tenga registro configurado y conceptos activos en Mantenimiento.</p>');return;}
  const options=available.map(s=>[s.id,s.name+" · "+soles(s.price)]);
  const row=optional=>'<div class="ticket-service-row field full">'+
    field("Servicio",select("service",optional?[["","Seleccionar servicio"],...options]:options,""))+
    (area==="Operaciones"?field("Cantidad de trámites",input("quantity","number",'required value="1" min="1" max="20" step="1"')):"")
    +(optional?btn("Quitar servicio","removeService"):"")+'<div class="ticket-concepts"></div></div>';
  modal(area==="Legal"?"Nuevo kardex":"Nuevo ticket",
    (clients.length?field("Ficha de cliente",select("clientId",[["","Registrar nombre manualmente"],...clients.map(c=>[c.id,c.name])],""),true):"")
      +(clients.length?'<details class="field full"><summary>Buscar cliente por documento</summary>'
        +'<div class="ticket-service-row">'+field("Tipo de documento",select("lookupType",Notarial.documentTypes.map(value=>[value,value]),"DNI"))
        +field("Número de documento",input("lookupNumber","text",'maxlength="30"'))
        +'<button type="button" class="button outline" id="lookup-client">'+icon("search")+'Buscar ficha</button></div>'
        +'<p id="lookup-message" role="status" aria-live="polite"></p></details>':"")
      +field("Cliente",input("client","text",'maxlength="100" autocomplete="off" '+(clients.length?"":"required")),true)
      +field("Referencia interna",input("reference","text",'maxlength="80"'),true)
      +'<div id="ticket-services" class="field full">'+row(false)+'</div>'
      +(area==="Operaciones"?'<div class="field full"><button type="button" class="button outline" id="add-ticket-service">'+icon("plus")+'Añadir servicio</button></div>':"")
      +'<p id="ticket-estimate" class="notice field full"></p>'
      +field("Notas",'<textarea name="notes" rows="3" maxlength="500"></textarea>',true),
    async data=>{
      const items=Array.from(services.children,el=>{
        const service=$('select[name="service"]',el).value;
        const quantity=Number($('input[name="quantity"]',el)?.value??1);
        const concepts=Object.fromEntries(Array.from(el.querySelectorAll("[data-concept-line]"),line=>[
          line.dataset.conceptLine,$('[data-include]',line)?.checked===false?0:Number($('[data-qty]',line).value)
        ]));
        return {service,quantity,concepts};
      }).filter(item=>item.service);
      const result=await perform("ticket.create",{clientId:data.get("clientId"),client:String(data.get("client")),
        items,reference:data.get("reference"),notes:String(data.get("notes"))});
      const path=result.area==="Legal"?"legal/"+result.id:result.total>1?"operaciones/ticket-"+result.id:"operaciones/"+result.id;
      return {path,message:result.total>1?"Ticket y sus trámites registrados.":"Trámite registrado."};
    },"Crear trámite");
  const services=$("#ticket-services",dialog);
  const updateConcepts=row=>{
    const selected=byId(available,$('select[name="service"]',row).value);
    const lines=selected?Notarial.tariffConcepts(db,selected):[];
    $(".ticket-concepts",row).innerHTML=lines.length?
      '<details open><summary>Conceptos por trámite</summary>'+lines.map(({id,concept,price,defaultQuantity})=>
        '<div class="ticket-concept-line" data-concept-line="'+id+'" data-unit="'+price+'"><span>'+esc(concept.name)+'</span><span>'+soles(price)+'</span>'
        +field("Cantidad de "+concept.name,input("concept-qty","number",'required min="1" max="100000" step="1" data-qty value="'+defaultQuantity+'" '+(concept.editable?"":"readonly")))
        +(concept.optional?field("Incluir "+concept.name,'<input type="checkbox" data-include checked>'):"")+'</div>').join("")+'</details>':"";
  };
  const recalc=()=>{
    let total=0;
    for(const el of services.children){
      const s=byId(available,$('select',el).value);
      const qty=$('input[name="quantity"]',el);
      if(qty){
        qty.max=(s?.multiple??true)?"20":"1";
        if(qty.max==="1"&&Number(qty.value)>1)qty.value=1;
      }
      const extras=Array.from(el.querySelectorAll("[data-concept-line]")).reduce((total,line)=>
        total+($('[data-include]',line)?.checked===false?0:Number(line.dataset.unit)*Number($('[data-qty]',line).value)),0);
      total+=((s?.price||0)+extras)*Number(qty?.value??1);
    }
    $("#ticket-estimate",dialog).textContent="Estimación de liquidación: "+soles(total);
  };
  updateConcepts(services.firstElementChild);
  $("#add-ticket-service",dialog)?.addEventListener("click",()=>{
    if(services.children.length<12)services.insertAdjacentHTML("beforeend",row(true));
    recalc();
  });
  services.addEventListener("input",event=>{
    if(event.target.matches('select[name="service"]'))updateConcepts(event.target.closest(".ticket-service-row"));
    recalc();
  });
  services.addEventListener("click",event=>{
    const remove=event.target.closest('[data-action="removeService"]');
    if(remove){remove.closest(".ticket-service-row").remove();recalc();}
  });
  $("#lookup-client",dialog)?.addEventListener("click",async event=>{
    const button=event.currentTarget,form=button.form;
    const message=$("#lookup-message",form);
    button.disabled=true;
    try{
      const {client}=await api("client-by-document",{
        documentType:form.elements.lookupType.value,documentNumber:form.elements.lookupNumber.value
      });
      if(!form.isConnected)return;
      if(client){
        const select=form.elements.clientId;
        if(!Array.from(select.options).some(item=>item.value===client.id))select.add(new Option(client.name,client.id));
        select.value=client.id;
        message.textContent="Ficha seleccionada: "+client.name;
      }else message.textContent="No se encontró una ficha activa para ese documento.";
    }catch(e){if(form.isConnected)message.textContent=e.message;}
    finally{button.disabled=false;}
  });
  recalc();
}
function opening() {
  modal("Abrir caja",field("Fondo inicial en soles",moneyInput("fund",0),true),async data=>{
    await perform("cash.open",{fund:amount(data,"fund")});
    return {message:"Caja abierta."};
  },"Abrir caja");
}
function closeCash() {
  if(!db.cash)return;
  modal("Cerrar caja",'<p class="notice field full">Efectivo esperado: '+soles(db.cash.fund+cashTotal(db))+'</p>'
    +field("Efectivo contado en soles",moneyInput("count"),true)+field("Justificación si hay diferencia",input("note","text",'maxlength="200"'),true),async data=>{
    await perform("cash.close",{count:amount(data,"count"),note:String(data.get("note"))});
    return {path:"caja/cierres",message:"Cierre registrado."};
  },"Confirmar cierre");
}
function payTicket(id,orderId){
  const ticket=byId(db.tickets,id);
  if(!ticket||paid(ticket)){toast("El trámite no tiene saldo disponible.");return;}
  if(!db.cash){modal("Caja cerrada",'<p class="notice">Abre caja antes de registrar el pago.</p>'+btn("Abrir caja","cashOpen","","cash","primary"));return;}
  modal(orderId?"Convertir orden a comprobante":"Registrar cobro",
    '<p class="notice field full">'+caseCode(ticket)+' · Saldo '+soles(due(ticket))+'</p>'
    +field("Importe en soles",moneyInput("amount",due(ticket)/100))+field("Forma de pago",select("method",Notarial.methods.map(m=>[m,m])))
    +field("Referencia para transferencia o tarjeta",input("reference","text",'maxlength="100"'),true),
    async data=>{
      const result=await perform("cash.payment",{id,orderId,amount:amount(data,"amount"),method:data.get("method"),reference:String(data.get("reference"))});
      return {message:"Comprobante interno "+result.receipt+" registrado."};
    },"Registrar pago");
}
function payGroup(id){
  const tickets=operationGroup(db,id).sort((a,b)=>a.id-b.id);
  if(tickets.length<2||tickets.every(paid)){toast("El ticket no tiene saldo disponible.");return;}
  if(!db.cash){modal("Caja cerrada",'<p class="notice">Abre caja antes de registrar el pago.</p>'+btn("Abrir caja","cashOpen","","cash","primary"));return;}
  const formTickets=tickets.map(ticket=>({ticket,lines:chargeBalances(ticket).map(charge=>({
    ...charge,key:ticket.id+"-"+charge.line
  }))}));
  const rows=formTickets.flatMap(({ticket,lines})=>lines.filter(line=>line.total>0).map(line=>{
    const label=line.name+" en "+caseCode(ticket);
    const available=line.due>0;
    return [
      available?input("use-"+line.key,"checkbox",'checked aria-label="'+esc("Cobrar "+label)+'"'):"—",
      caseCode(ticket)+'<small>'+esc(ticket.service)+'</small>',esc(line.name),
      soles(line.total),soles(line.paid),
      available?input("amount-"+line.key,"number",'required min="0.01" max="'+(line.due/100).toFixed(2)
        +'" step="0.01" value="'+(line.due/100).toFixed(2)+'" aria-label="'+esc("Monto de "+label)+'"'):soles(0)
    ];
  }));
  modal("Cobrar ticket "+ticketCode(id),
    '<div class="field full group-charge-list">'+table(["Cobrar","Trámite","Concepto","Presupuesto","Pagado","Monto (S/)"],rows)+'</div>'
    +'<p class="notice field full">Total a pagar <strong id="group-charge-total" aria-live="polite"></strong></p>'
    +field("Forma de pago",select("method",Notarial.methods.map(m=>[m,m])))
    +field("Referencia para transferencia o tarjeta",input("reference","text",'maxlength="100"')),
    async data=>{
      const items=formTickets.map(({ticket,lines})=>({id:ticket.id,allocations:lines.filter(line=>data.has("use-"+line.key))
        .map(line=>({line:line.line,amount:amount(data,"amount-"+line.key)}))})).filter(item=>item.allocations.length);
      if(!items.length)error("Selecciona al menos un concepto a cobrar.");
      const result=await perform("cash.groupPayment",{id,items,method:data.get("method"),reference:String(data.get("reference"))});
      return {path:"caja/"+result.receipt,message:"Comprobante interno "+result.receipt+" registrado."};
    },"Registrar pago");
  const form=$("#dialog-form",dialog);
  const updateTotal=()=>{
    let total=0;
    for(const check of form.querySelectorAll('input[name^="use-"]')){
      const amountInput=form.elements.namedItem("amount-"+check.name.slice(4));
      amountInput.disabled=!check.checked;
      if(check.checked&&amountInput.validity.valid)total+=Math.round(amountInput.valueAsNumber*100);
    }
    $("#group-charge-total",form).textContent=soles(total);
  };
  form.addEventListener("input",updateTotal);
  updateTotal();
}
function reasonModal(title, command, payload, label="Confirmar", explanation="") {
  modal(title,(explanation?'<p class="notice field full">'+esc(explanation)+'</p>':"")
    +field("Motivo",input("reason","text",'required maxlength="150"'),true),async data=>{
    await perform(command,{...payload,reason:required(data,"reason","el motivo")});
  },label);
}
function createOrder(){
  const pending=db.tickets.filter(t=>!paid(t)&&!db.orders.some(o=>o.ticketId===t.id&&o.state==="Pendiente"));
  if(!pending.length){toast("No hay tickets pendientes disponibles para una orden.");return;}
  modal("Nueva orden de cobranza",field("Referencia pendiente",select("ticket",pending.map(t=>[t.id,caseCode(t)+" · "+t.client+" · "+soles(due(t))])),true),
    async data=>{await perform("order.create",{id:data.get("ticket")});},"Crear orden");
}
function editService(id){
  const existing=byId(db.services,id);
  const buildRecords=area=>[["","Sin configurar"],...Notarial.records[area].map(r=>[r,r])];
  modal(existing?"Editar servicio":"Nuevo servicio",
    field("Nombre",input("name","text",'required maxlength="100" value="'+esc(existing?.name)+'"'),true)
      +field("Área",select("area",[["Operaciones","Operaciones"],["Legal","Legal"]],existing?.area))
      +field("Tarifa en soles",moneyInput("price",existing ? existing.price/100 : ""))
      +field("Registro del servicio",select("record",buildRecords(existing?.area||"Operaciones"),existing?Notarial.serviceRecord(existing):""),true)
      +field("Varios trámites por línea",select("multiple",[["yes","Permitidos"],["no","Solo uno"]],(existing?.multiple??true)?"yes":"no"),true),
    async data=>{await perform("service.save",{id,name:data.get("name"),area:data.get("area"),price:amount(data,"price"),
      record:data.get("record"),multiple:data.get("multiple")==="yes"});});
  $('select[name="area"]',dialog).addEventListener("change",event=>{
    $('select[name="record"]',dialog).innerHTML=selectOptions(buildRecords(event.currentTarget.value),"");
  });
}
function updateTicket(action,id){
  const ticket=byId(db.tickets,id);
  if(!ticket)return;
  if(action==="participant"){
    modal("Añadir participante",field("Nombre",input("name","text",'required maxlength="100"'),true)
      +field("Calidad",select("relation",["Solicitante","Interviniente","Representante","Testigo"].map(role=>[role,role])),true),
      async data=>{await perform("ticket.participant",{id,name:data.get("name"),relation:data.get("relation")});},"Añadir");
  }else if(action==="notes"){
    modal("Editar notas",field("Notas",'<textarea name="notes" rows="4" maxlength="500">'+esc(ticket.notes)+'</textarea>',true),
      async data=>{await perform("ticket.notes",{id,notes:data.get("notes")});});
  }else if(action==="return"){
    reasonModal("Devolver trámite","ticket.return",{id},"Devolver");
  }else if(ticket.stage===3){
    const automatic=Notarial.registerRule(db,ticket)?.automatic;
    modal("Concluir trámite",'<p class="notice field full">El cierre requiere saldo liquidado y documento interno aprobado.'
      +(automatic?' El número de instrumento se asignará con la serie configurada para el registro.':' Registra la referencia del instrumento cuando corresponda.')+'</p>'
      +(automatic?"":field("Referencia de instrumento",input("instrument","text",'maxlength="55" '+(ticket.area==="Legal"?"required":"")),true)),
      async data=>{await perform("ticket.advance",{id,instrument:String(data.get("instrument")??"")});},"Concluir");
  }else{
    execute("ticket.advance",{id});
  }
}
function docTable(documents) {
  return table(["Documento","Trámite","Versión","Estado","Acciones"],documents.map(d=>{
    const t=byId(db.tickets,d.ticketId);
    return [esc(d.title)+'<small>'+esc(d.kind)+'</small>',t?detailRef(t):"—","v"+d.version,
      statusBadge(d.state,d.state==="Aprobado"?"good":"neutral"),
      '<div class="actions">'+btn("Ver","documentView",d.id,"eye")
      +(d.state==="Borrador"&&t?.stage<4?btn("Editar","documentEdit",d.id,"edit"):"")
      +(canApprove()&&d.state==="Borrador"?btn("Aprobar","documentApprove",d.id):"")
      +(canApprove()&&t?.stage<4&&["Borrador","Aprobado"].includes(d.state)?btn("Retirar","documentWithdraw",d.id):"")+'</div>'];
  }));
}
function qrPublication(doc){
  const pub=Notarial.activePublication(doc);
  if(!pub&&(!canApprove()||doc.state!=="Aprobado")&&!(doc.publications||[]).length)return "";
  const url=pub?(publicOrigin || window.location.origin)+"/verificar/"+pub.token:"";
  const qr=pub?'<div class="qr-card"><img alt="Código QR para verificar esta versión" width="168" height="168" src="/codigo-qr/'+esc(pub.token)+'"><div>'
    +'<p>'+statusBadge("En línea","good")+' · Publicado el '+dateText(pub.published)+'</p>'
    +'<p>Consultas web registradas: '+pub.visits+'</p><a class="text-link qr-url" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(url)+'</a>'
    +(!publicOrigin?'<p class="muted">Modo local. Para escanear desde otra red configura el origen HTTPS de la sede.</p>':"")+'</div></div>':"";
  const controls=canApprove()?pub?btn("Revocar enlace","documentUnpublish",doc.id):
    doc.state==="Aprobado"?btn("Publicar enlace QR","documentPublish",doc.id,"plus","primary"):"":"";
  const history=(doc.publications||[]).filter(entry=>entry.revoked);
  return panel("Verificación documental",qr+(history.length?table(["Publicado","Revocado","Motivo","Consultas web"],history.map(entry=>[
    dateText(entry.published),dateText(entry.revoked),esc(entry.reason),entry.visits
  ])):""),controls);
}
function qrReport(){
  const all=db.documents.flatMap(doc=>(doc.publications||[]).map(pub=>({doc,pub,active:!pub.revoked&&doc.state==="Aprobado"})));
  const tableRows=all.map(({doc,pub,active})=>{
    const ticket=byId(db.tickets,doc.ticketId);
    return [esc(doc.kind)+' · v'+doc.version,ticket?detailRef(ticket):"—",dateText(pub.published),
      statusBadge(active?"En línea":"Inactivo",active?"good":"neutral"),pub.visits,link("Abrir ficha","documentos/"+doc.id,"eye")];
  });
  return heading("Documentos Digitales QR","Audita publicaciones y consultas de verificación por versión.",btn("Actualizar","refresh","","clock"))
    +reportNav("qr")
    +'<div class="metrics">'+metric("Versiones aprobadas",db.documents.filter(d=>d.state==="Aprobado").length,"receipt")
    +metric("Enlaces en línea",all.filter(r=>r.active).length,"check")
    +metric("Enlaces inactivos",all.filter(r=>!r.active).length,"clock")
    +metric("Consultas web",all.reduce((total,r)=>total+r.pub.visits,0),"eye")+'</div>'
    +panel("Historial de publicación",table(["Versión","Trámite","Publicación","Estado","Consultas",""],tableRows));
}

function documents(view){
  const d=byId(db.documents,view);
  if(d){
    const t=byId(db.tickets,d.ticketId);
    return heading(esc(d.title),esc(d.kind)+" · Versión "+d.version+" · "+esc(d.state),link("Volver","documentos","back"))
      +panel("Contenido",'<div class="document-content"><p class="notice">Registro interno · '+esc(t?caseCode(t):"")+(d.approvedBy?' · Aprobado por '+esc(d.approvedBy):'')+'</p>'+(d.fingerprint?'<p class="notice">Huella SHA-256 de la versión aprobada<br><code style="overflow-wrap:anywhere">'+esc(d.fingerprint)+'</code></p>':'')+'<div class="document-text">'+esc(d.body)+'</div></div>',btn("Imprimir ficha","print","","receipt"))+qrPublication(d);
  }
  return heading("Documentos","Redacta, revisa y conserva versiones de documentos internos.",btn("Nuevo documento","document","","plus","primary"))
    +panel("Archivo interno",docTable(db.documents));
}
function createDocument(id){
  const available=db.tickets.filter(t=>t.stage<4&&!roleIn("caja"));
  if(!available.length){toast("Crea un trámite abierto antes de preparar el documento.");return;}
  modal("Nuevo documento interno",
    field("Trámite",select("ticket",available.map(t=>[t.id,caseCode(t)+" · "+t.client]),id),true)
      +field("Tipo",select("kind",["Minuta interna","Constancia interna","Parte de trabajo","Certificación de trabajo"].map(t=>[t,t])),true)
      +field("Título",input("title","text",'required maxlength="120"'),true)
      +field("Contenido",'<textarea name="body" required maxlength="10000" rows="8"></textarea>',true),
    async data=>{
      const result=await perform("document.create",{id:data.get("ticket"),kind:data.get("kind"),title:data.get("title"),body:data.get("body")});
      return {path:"documentos/"+result.id};
    },"Crear borrador");
}
function registryTable(items){
  return table(["Kardex","Oficina","Referencia externa","Estado","Acciones"],items.map(r=>[
    detailRef(byId(db.tickets,r.ticketId)),esc(r.office),esc(r.externalRef||"—"),statusBadge(r.state,r.state==="Inscrito"?"good":"neutral"),
    '<div class="actions">'+btn("Historial","registryHistory",r.id,"clock")
      +(["Preparado","Presentado","Observado"].includes(r.state)?btn("Actualizar","registryUpdate",r.id):"")+'</div>'
  ]));
}
function registry(){
  return heading("Registros Públicos","Prepara la salida y registra manualmente las respuestas de SUNARP para cada kardex.",
    btn("Preparar despacho","registry","","plus","primary"))+panel("Seguimiento de despachos",registryTable(db.registry));
}
function createRegistry(id){
  const available=db.tickets.filter(t=>t.area==="Legal"&&t.stage===4&&t.instrument&&
    !db.registry.some(r=>r.ticketId===t.id&&!["Inscrito","Cerrado"].includes(r.state)));
  if(!available.length){toast("No hay kardex concluidos disponibles para despacho.");return;}
  modal("Preparar despacho",field("Kardex",select("ticket",available.map(t=>[t.id,caseCode(t)+" · "+t.instrument]),id),true)
    +field("Oficina registral",input("office","text",'required maxlength="100"'),true),
    async data=>{await perform("registry.create",{id:data.get("ticket"),office:data.get("office")});return {path:"registros"};},"Preparar");
}
function updateRegistry(id){
  const item=byId(db.registry,id);
  const choices={"Preparado":["Presentado","Cerrado"],"Presentado":["Observado","Inscrito"],"Observado":["Presentado","Cerrado"]};
  if(!choices[item?.state])return;
  modal("Actualizar despacho",field("Estado",select("stage",choices[item.state].map(t=>[t,t])),true)
    +field("Referencia externa",input("reference","text",'maxlength="80" value="'+esc(item.externalRef)+'"'),true)
    +field("Observación",input("note","text",'maxlength="200"'),true),async data=>{
      await perform("registry.update",{id,state:data.get("stage"),reference:data.get("reference"),note:data.get("note")});
    });
}
function visits(view){
  const mode=view==="alfabetico"?"alfabetico":"cronologico";
  const list=db.visits.slice().sort((a,b)=>mode==="alfabetico"?a.name.localeCompare(b.name,"es"):b.date.localeCompare(a.date));
  return heading("Visita Notarial","Registra y consulta asientos de cartas, libros, viajes y poderes.",btn("Nuevo asiento","visit","","plus","primary"))
    +tabs("visita",[["cronologico","Cronológico"],["alfabetico","Alfabético"]],mode)
    +panel("Libro interno de asientos",table(["Referencia","Fecha","Tipo","Solicitante","Asunto"],list.map(v=>[
      esc(v.reference),esc(v.date),esc(v.kind),esc(v.name),esc(v.subject)])));
}
function adminScreen(){
  const editable=canApprove();
  return heading("Administración","Mantén fichas de clientes reutilizables en nuevos trámites.",
    editable?btn("Nuevo cliente","client","","plus","primary"):"")
    +panel("Directorio de clientes",filterBar("Buscar nombre o referencia"));
}
function clientsResult(query){
  const matching=db.clients.filter(c=>normalize(c.name+" "+c.reference).includes(query));
  return table(["Cliente","Tipo","Referencia interna","Contacto","Trámites vinculados","Estado","Acciones"],matching.map(c=>[
    esc(c.name),esc(c.personType||"—"),esc(c.reference||"—"),esc(c.contact||"—"),db.tickets.filter(t=>t.clientId===c.id).length,
    statusBadge(c.active?"Activo":"Inactivo",c.active?"good":"neutral"),
    '<div class="actions">'+btn("Editar","client",c.id,"edit")+btn(c.active?"Desactivar":"Activar","clientToggle",c.id)+'</div>'
  ]));
}
function editClient(id){
  const client=byId(db.clients,id);
  modal(client?"Editar ficha de cliente":"Nuevo cliente",
    field("Nombre o razón social",input("name","text",'required maxlength="100" value="'+esc(client?.name)+'"'),true)
      +field("Tipo de persona",select("personType",Notarial.personTypes.map(value=>[value,value]),client?.personType||"Natural"),true)
      +field("Tipo de documento",select("documentType",[["","Sin documentar"],...Notarial.documentTypes.map(value=>[value,value])],client?.document?.type||""))
      +field("Número de documento",input("documentNumber","text",'maxlength="30" value="'+esc(client?.document?.number)+'"'))
      +field("Dirección",input("address","text",'maxlength="180" value="'+esc(client?.address)+'"'),true)
      +field("Ubigeo",input("ubigeo","text",'inputmode="numeric" maxlength="6" value="'+esc(client?.ubigeo)+'"'))
      +field("Correo",input("email","email",'maxlength="120" value="'+esc(client?.email)+'"'))
      +field("Referencia interna",input("reference","text",'maxlength="60" value="'+esc(client?.reference)+'"'),true)
      +field("Contacto",input("contact","text",'maxlength="120" value="'+esc(client?.contact)+'"'),true),
    async data=>{await perform("client.save",{id,...Object.fromEntries(data)});},"Guardar ficha");
}
function alertsScreen(view){
  const mode=["pendientes","vencidas","resueltas"].includes(view)?view:"pendientes";
  const selection=db.alerts.filter(a=>mode==="resueltas"?a.status==="Resuelta":a.status==="Pendiente"&&(mode!=="vencidas"||a.due<today()));
  return heading("Alertas notariales","Controla los recordatorios y registra cómo se resolvieron.",btn("Nueva alerta","alert","","plus","primary"))
    +tabs("alertas",[["pendientes","Pendientes"],["vencidas","Vencidas"],["resueltas","Resueltas"]],mode)
    +panel("Alertas "+mode,alertsTable(selection));
}
function alertsTable(items){
  return table(["Fecha límite","Trámite","Asunto","Prioridad","Estado","Acción"],items.slice().sort((a,b)=>a.due.localeCompare(b.due)).map(a=>[
    esc(a.due),detailRef(byId(db.tickets,a.ticketId)),esc(a.label)+(a.note?'<small>'+esc(a.note)+' · '+esc(a.resolvedBy)+'</small>':""),
    statusBadge(a.priority,a.priority==="Alta"?"bad":"neutral"),
    statusBadge(a.status==="Pendiente"&&a.due<today()?"Vencida":a.status,a.status==="Resuelta"?"good":a.due<today()?"bad":"neutral"),
    a.status==="Pendiente"?btn("Resolver","alertResolve",a.id,"check"):"—"
  ]));
}
function createAlert(id){
  const tickets=db.tickets.filter(t=>t.stage<4);
  if(!tickets.length){toast("No hay trámites abiertos para registrar alertas.");return;}
  modal("Nueva alerta",
    field("Trámite",select("ticket",tickets.map(t=>[t.id,caseCode(t)+" · "+t.client]),id),true)
      +field("Asunto",input("label","text",'required maxlength="140"'),true)
      +field("Fecha límite",input("due","date",'required value="'+today()+'"'))
      +field("Prioridad",select("priority",[["Normal","Normal"],["Alta","Alta"]],"Normal")),
    async data=>{
      await perform("alert.create",{id:data.get("ticket"),label:data.get("label"),due:data.get("due"),priority:data.get("priority")});
      return {path:"alertas/pendientes"};
    },"Crear alerta");
}
function resolveAlert(id){
  modal("Resolver alerta",field("Respuesta",input("note","text",'required maxlength="180"'),true),async data=>{
    await perform("alert.resolve",{id,note:data.get("note")});
  },"Marcar resuelta");
}
function management(view){
  const mode=["resumen","concluidos","saldos"].includes(view)?view:"resumen";
  return heading("Gestión","Sigue la producción de la sede y los saldos de los trámites visibles para tu perfil.")
    +tabs("gestion",[["resumen","Producción"],["concluidos","Concluidos"],["saldos","Saldos pendientes"]],mode)
    +panel(mode==="concluidos"?"Trámites concluidos":mode==="saldos"?"Saldos pendientes":"Producción por servicio",filterBar("Buscar cliente, referencia o servicio",
      field("Desde",'<input type="date" data-filter="from">')+field("Hasta",'<input type="date" data-filter="to">')+
      field("Área",'<select data-filter="area">'+selectOptions([["","Todas"],["Legal","Legal"],["Operaciones","Operaciones"]],"")+'</select>')));
}
function managementResult(items,mode){
  if(mode==="concluidos")return ticketTable(items.filter(t=>t.stage===4));
  if(mode==="saldos")return table(["Referencia","Cliente","Importe","Cobrado","Saldo"],items.filter(t=>due(t)>0).map(t=>[
    detailRef(t),esc(t.client),soles(t.price),soles(received(t)),soles(due(t))
  ]));
  const grouped=new Map();
  for(const t of items) {
    const key=t.area+" / "+t.service;
    const r=grouped.get(key)||{name:t.service,area:t.area,total:0,closed:0,paid:0,due:0};
    r.total++;r.closed+=Number(t.stage===4);r.paid+=received(t);r.due+=due(t);
    grouped.set(key,r);
  }
  return table(["Área","Servicio","Trámites","Concluidos","Cobrado","Saldo"],Array.from(grouped.values(),r=>[
    esc(r.area),esc(r.name),r.total,r.closed,soles(r.paid),soles(r.due)
  ]));
}
function audit(){
  return heading("Auditoría","Consulta los cambios registrados por usuario y fecha.")
    +panel("Bitácora",table(["Fecha y hora","Usuario","Perfil","Operación","Referencia"],db.audit.map(a=>[
      esc(new Date(a.date).toLocaleString("es-PE",{timeZone:"America/Lima"})),esc(a.user),esc(a.role),esc(a.command),esc(a.resource)])));
}
async function execute(command,payload={}){
  if(busy)return;
  busy=true;
  try{await perform(command,payload);render();toast("Cambio registrado.");}
  catch(e){toast(e.message);}
  finally{busy=false;}
}

function exportClosure(id){
  const c=byId(db.closures,id);
  if(!c)return;
  const summary=c.summary||Notarial.cashSummary(db,c.id);
  saveCsv([["Concepto","Valor"],["Fecha y hora",c.closed],["Usuario",c.closedBy],
    ["Fondo inicial",c.fund/100],...Object.entries(summary.totals).map(([method,amount])=>[method,amount/100]),
    ["Egresos",summary.expenses/100],["Anulaciones",summary.voided/100],
    ["Efectivo esperado",(c.fund+c.cashTotal)/100],["Efectivo contado",c.count/100],["Diferencia",(c.count-c.fund-c.cashTotal)/100],
    ["Justificación",c.note]],"cierre-notarial-"+id);
}
function exportCsv() {
  saveCsv([["Referencia","Cliente","Servicio","Comprobante interno","Importe en soles","Estado"],
    ...reportSelection.map(t=>[caseCode(t),t.client,t.service,payments(t).filter(p=>!p.voided).map(p=>p.receipt).join(", "),(t.price/100).toFixed(2),paid(t)?"Pagado":received(t)>0?"Pago parcial":"Pendiente"])],
    "reporte-notarial-"+today());
}
function saveCsv(lines,basename){
  const encode = value => {
    const str=String(value ?? "");
    const safe=/^[\s]*[=+\-@]/.test(str)?"'"+str:str;
    return '"'+safe.replaceAll('"','""')+'"';
  };
  const url=URL.createObjectURL(new Blob(["\uFEFF",lines.map(row=>row.map(encode).join(";")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
  const anchor=document.createElement("a");
  anchor.href=url;anchor.download=basename+".csv";anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  toast("Reporte exportado.");
}
function search() {
  modal("Buscar ticket o kardex",'<input type="search" id="search-all" aria-label="Buscar ticket, kardex o cliente" placeholder="Número, cliente o servicio" style="width:100%"><div id="search-results"></div>');
  const el=$("#search-all");
  const update=()=>{
    const query=normalize(el.value.trim());
    const found=query?db.tickets.filter(t=>normalize(caseCode(t)+" "+ticketCode(t.groupId??t.id)+" "+t.client+" "+t.service).includes(query)).slice(0,12):[];
    $("#search-results").innerHTML=found.map(t=>'<a class="result-link" href="#'+(t.area==="Legal"?"legal":"operaciones")+'/'+t.id+'"><strong>'+caseCode(t)+'</strong> · '+esc(t.client)+'<br><small>'+esc(t.service)+'</small></a>').join("")
      || '<p class="empty">'+(query?"No se encontraron coincidencias.":"Escribe para buscar en Operaciones y Legal.")+'</p>';
  };
  el.addEventListener("input",update);
  update(); el.focus();
}
function toggleNav(open) {
  $("#sidebar").classList.toggle("open",open);
  $("#menu-toggle").setAttribute("aria-expanded",String(open));
  $("#menu-toggle").setAttribute("aria-label",open?"Cerrar menú":"Abrir menú");
}
document.addEventListener("click",event=>{
  const action=event.target.closest("[data-action]");
  if(action){
    const arg=action.dataset.arg;
    switch(action.dataset.action){
      case "close":dialog.close();break;
      case "ticket":createTicket(arg);break;
      case "actData":editAct(arg);break;
      case "cnlValidate":{
        const ids=Array.from(document.querySelectorAll("[data-cnl-id]:checked"),item=>item.dataset.cnlId);
        if(ids.length)execute("cnl.validate",{ids});else toast("Selecciona al menos un kardex.");
        break;
      }
      case "cnlCsv":saveCsv([["Kardex","Instrumento","Registro","Escritura","Validación","Observaciones","Envío","Referencia externa"],
        ...cnlSelection.map(t=>[caseCode(t),t.instrument,t.record,t.act?.date,Notarial.cnlStatus(t),(t.cnl?.issues||[]).join(" / "),
          t.cnl?.send||"Por transmitir",t.cnl?.result?.reference])],"bandeja-cnl-"+today());break;
      case "cnlResult":cnlResultModal(arg);break;
      case "uifPrepare":prepareUif();break;
      case "uifReview":execute("uif.review",{id:arg});break;
      case "uifCsv":exportUif(arg);break;
      case "client":editClient(arg);break;
      case "clientToggle":
        modal("Cambiar estado del cliente",'<p class="notice field full">Las fichas históricas mantienen su referencia original.</p>',
          async()=>{await perform("client.toggle",{id:arg});},"Confirmar");break;
      case "alert":createAlert(arg);break;
      case "alertResolve":resolveAlert(arg);break;
      case "cashOpen":opening();break;
      case "cashClose":closeCash();break;
      case "writingMode":
        action.parentElement.querySelectorAll("button").forEach(button=>button.setAttribute("aria-pressed",String(button===action)));
        updateResults();
        break;
      case "writingReset":
        action.parentElement.querySelectorAll("[data-filter]").forEach(control=>{
          if(control.tagName==="SELECT")control.selectedIndex=0;
          else control.value=control.defaultValue;
        });
        updateResults();
        break;
      case "pay":payTicket(arg);break;
      case "payGroup":payGroup(arg);break;
      case "void":{
        const [id,receipt]=arg.split("|");
        const entries=receiptGroups(db,{receipt}).get(receipt);
        reasonModal("Anular comprobante interno","cash.void",{id,receipt},"Anular",
          entries?.[0]?.payment.groupId?"La anulación revierte todos los importes de este comprobante y restablece el saldo de sus conceptos.":"");break;
      }
      case "expense":
        modal("Registrar egreso",field("Concepto",input("reason","text",'required maxlength="180"'),true)+field("Importe en soles",moneyInput("amount"),true),
          async data=>{await perform("cash.expense",{reason:data.get("reason"),amount:amount(data,"amount")});},"Registrar");break;
      case "order":createOrder();break;
      case "orderCancel":reasonModal("Cancelar orden","order.cancel",{id:arg},"Cancelar orden");break;
      case "convert":{
        const order=byId(db.orders,arg);
        if(order?.state==="Pendiente")payTicket(order.ticketId,order.id);
        break;
      }
      case "advance":case "participant":case "notes":case "return":updateTicket(action.dataset.action,arg);break;
      case "legalNote":
        modal("Nueva nota legal",field("Tipo",select("type",Notarial.legalNoteTypes.map(type=>[type,type])),true)
          +field("Detalle",'<textarea name="detail" rows="5" required maxlength="2000"></textarea>',true),
          async data=>{await perform("legalNote.create",{id:arg,type:data.get("type"),detail:data.get("detail")});},"Guardar nota");
        break;
      case "legalNoteDeactivate":{
        const [id,note]=arg.split("|");
        reasonModal("Desactivar nota legal","legalNote.deactivate",{id,note},"Desactivar nota");
        break;
      }
      case "participantRemove":{
        const [id,participant]=arg.split("|");
        modal("Retirar participante",'<p class="notice field full">Se registrará el retiro en el historial.</p>',
          async()=>{await perform("ticket.participant.remove",{id,participant});},"Retirar");break;
      }
      case "service":editService(arg);break;
      case "serviceTariff":editTariff(arg);break;
      case "concept":editConcept(arg);break;
      case "conceptToggle":execute("concept.toggle",{id:arg});break;
      case "register":editRegister(arg);break;
      case "toggleService":execute("service.toggle",{id:arg});break;
      case "document":createDocument(arg);break;
      case "documentView":navTo("documentos/"+arg);break;
      case "documentEdit": {
        const d=byId(db.documents,arg);
        if(d?.state==="Borrador")modal("Editar borrador",
          field("Título",input("title","text",'required maxlength="120" value="'+esc(d.title)+'"'),true)
          +field("Contenido",'<textarea name="body" required maxlength="10000" rows="8">'+esc(d.body)+'</textarea>',true),
          async data=>{await perform("document.edit",{id:arg,title:data.get("title"),body:data.get("body")});});
        break;
      }
      case "documentApprove":
        modal("Aprobar documento interno",'<p class="notice field full">La aprobación queda registrada en el historial del trámite.</p>',
          async()=>{await perform("document.approve",{id:arg});},"Aprobar");break;
      case "documentPublish":
        modal("Habilitar la verificación QR",'<p class="notice field full">Cualquier persona con el enlace podrá consultar el tipo de documento, la versión, la fecha de publicación y la huella. El contenido y los datos del expediente permanecen en la sesión de la sede.</p>',
          async()=>{await perform("document.publish",{id:arg});},"Publicar enlace QR");break;
      case "documentUnpublish":
        reasonModal("Revocar enlace de verificación","document.unpublish",{id:arg},"Revocar enlace");break;
      case "documentWithdraw":reasonModal("Retirar documento","document.withdraw",{id:arg},"Retirar");break;
      case "registry":createRegistry(arg);break;
      case "registryUpdate":updateRegistry(arg);break;
      case "registryHistory":{
        const r=byId(db.registry,arg);
        if(r)modal("Historial de despacho",'<ol class="timeline">'+r.history.map(h=>'<li>'+esc(h.label)+' · '+esc(h.note||"")+'<small>'+dateText(h.date)+' · '+esc(h.user)+'</small></li>').join("")+'</ol>');
        break;
      }
      case "visit":
        modal("Nuevo asiento",field("Tipo",select("kind",["Cartas notariales","Libros","Viajes","Poderes"].map(t=>[t,t])))
          +field("Fecha",input("date","date",'required value="'+today()+'"'))
          +field("Referencia",input("reference","text",'required maxlength="80"'))
          +field("Solicitante",input("name","text",'required maxlength="100"'))
          +field("Asunto",input("subject","text",'required maxlength="120"'),true),
          async data=>{await perform("visit.create",Object.fromEntries(data));},"Registrar asiento");break;
      case "user":
        modal("Nuevo usuario",field("Usuario",input("user","text",'required maxlength="40" autocomplete="off"'),true)
          +field("Perfil",select("role",Notarial.roles.map(role=>[role,role])),true)
          +field("Contraseña inicial",input("password","password",'required minlength="12" maxlength="128" autocomplete="new-password"'),true),
          async data=>{await perform("user.add",Object.fromEntries(data));},"Crear usuario");break;
      case "userToggle":
        modal("Cambiar acceso del usuario",'<p class="notice field full">'+esc(arg)+'</p>',
          async()=>{await perform("user.toggle",{user:arg});},"Confirmar");break;
      case "logout":
        api("logout",{}).then(()=>{account=null;db=Notarial.initial();loginScreen();}).catch(e=>toast(e.message));break;
      case "indexCsv":saveCsv([["Fecha","Instrumento","Kardex","Registro","Cliente","Servicio"],
        ...indexSelection.map(t=>[t.act.date,t.instrument,caseCode(t),t.record,t.client,t.service])],"indice-escrituras-"+route.view);break;
      case "export":exportCsv();break;
      case "exportClosure":exportClosure(arg);break;
      case "refresh":refresh();break;
      case "print":window.print();break;
    }
  }
  if(event.target.closest(".result-link") && dialog.open)dialog.close();
  if(account&&event.target.closest("#global-search"))search();
  if(event.target.closest("#menu-toggle")){toggleNav(!$("#sidebar").classList.contains("open"));return;}
  if(!event.target.closest("#sidebar") || event.target.closest("#sidebar a"))toggleNav(false);
});

dialog.addEventListener("close",()=>{if(!dialog.open)dialog.replaceChildren();});
document.addEventListener("keydown",event=>{
  if((event.ctrlKey||event.metaKey) && event.key.toLowerCase()==="k"){
    event.preventDefault();
    if(!dialog.open) search();
  }
  if(event.key==="Escape") toggleNav(false);
});
document.addEventListener("input",event=>{if(event.target.matches("[data-filter]")) updateResults();});
window.addEventListener("hashchange",render);

async function refresh(){
  try{
    sync(await api("state"));
    render();
  }catch(e){
    if(!account)loginScreen(e.message.startsWith("Inicia sesión")?"":e.message);
    else toast(e.message);
  }
}
setInterval(()=>{
  if(account&&!dialog.open&&!busy&&document.visibilityState==="visible"&&!document.activeElement?.matches("input,select,textarea")){
    const currentAccount=account;
    api("state").then(reply=>{
      if(account?.user===currentAccount.user && !dialog.open && !busy && reply.revision>revision){sync(reply);render();}
    }).catch(()=>{});
  }
},12000);
refresh();
