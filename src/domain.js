"use strict";
(function (root) {
  const stages = ["Ingreso de participantes", "Datos completos", "Para revisión", "Para firma", "Concluido"];
  const areas = ["Operaciones", "Legal"];
  const methods = ["Efectivo", "Transferencia", "Tarjeta"];
  const roles = ["administrador", "notario", "operaciones", "legal", "caja", "archivo"];
  const all = roles.slice(0, 2);
  const caseRoles = [...all, "operaciones", "legal"];
  const cashRoles = [...all, "caja"];
  const archiveRoles = [...all, "legal", "archivo"];
  const legalRoles = [...all, "legal"];
  const legalNoteTypes = ["Nota interna", "Urgente"];
  const byId = (items, id) => items.find(item => String(item.id) === String(id));
  const fail = message => { throw new Error(message); };
  const get = (items, id, name) => byId(items, id) || fail("No se encontró " + name + ".");
  const date = (text, name) => {
    if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) fail("Indica " + name + ".");
    const parsed = new Date(text + "T00:00:00Z");
    if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== text) fail("Fecha inválida.");
    return text;
  };
  function text(value, label, max = 150, optional = false) {
    if (typeof value !== "string") fail("Completa " + label + ".");
    const clean = value.trim();
    if ((!optional && !clean) || clean.length > max) fail("Revisa " + label + " (máximo " + max + " caracteres).");
    return clean;
  }
  const choice = (value, options, name) => options.includes(value) ? value : fail("Selecciona " + name + ".");
  const personTypes=["Natural","Jurídica"];
  const documentTypes=["DNI","CE","Pasaporte","RUC","Otro"];
  function clientDocument(kind,number){
    const type=choice(kind,documentTypes,"el tipo de documento");
    const value=text(number,"el número de documento",30).toUpperCase();
    if(!/^[A-Z0-9][A-Z0-9.-]{1,29}$/.test(value))fail("El número admite letras, números, guion y punto.");
    return {type,number:value};
  }
  function money(value, label, zero = false) {
    if (!Number.isSafeInteger(value) || value < (zero ? 0 : 1) || value > 999999999) fail("Revisa el importe de " + label + ".");
    return value;
  }
  function payments(t) { return [...(t.previousPayments || []), ...(t.payment ? [t.payment] : [])]; }
  function received(t) { return payments(t).reduce((sum, p) => sum + (p.voided ? 0 : p.amount), 0); }
  function balance(t) { return t.price - received(t); }
  function chargeBalances(ticket) {
    const charges=ticket.charges?.length ? ticket.charges : [{name:"Tarifa base",total:ticket.price}];
    const lines=charges.map((charge,line)=>({...charge,line,paid:0,due:charge.total}));
    let unapplied=0;
    for(const payment of payments(ticket)){
      if(payment.voided)continue;
      if(!payment.allocations){unapplied+=payment.amount;continue;}
      for(const {line,amount} of payment.allocations){
        lines[line].paid+=amount;
        lines[line].due-=amount;
      }
    }
    // Historical payments have only a total. Assign it in tariff order after reserving explicit allocations.
    for(const line of lines){
      const share=Math.min(unapplied,line.due);
      line.paid+=share;
      line.due-=share;
      unapplied-=share;
    }
    return lines;
  }
  function operationGroup(state,id) {
    return state.tickets.filter(t=>t.area==="Operaciones"&&String(t.groupId??t.id)===String(id));
  }
  function receiptGroups(state,{session,receipt}={}) {
    const groups=new Map();
    for(const ticket of state.tickets){
      for(const payment of payments(ticket)){
        if(session!=null&&payment.session!==session || receipt!=null&&payment.receipt!==receipt)continue;
        const entries=groups.get(payment.receipt)??[];
        entries.push({ticket,payment});
        groups.set(payment.receipt,entries);
      }
    }
    return groups;
  }
  function cashSummary(state,session) {
    const totals=Object.fromEntries(methods.map(method=>[method,0]));
    let voided=0,count=0;
    for(const entries of receiptGroups(state,{session}).values()){
      const {payment}=entries[0];
      const total=entries.reduce((sum,entry)=>sum+entry.payment.amount,0);
      if(payment.voided)voided+=total;
      else{totals[payment.method]+=total;count++;}
    }
    const expenses=state.expenses.reduce((sum,e)=>sum+(e.session===session&&!e.voided?e.amount:0),0);
    return {totals,voided,count,expenses,netCash:totals.Efectivo-expenses};
  }
  function cashTotal(state) {
    return state.cash?cashSummary(state,state.cash.id).netCash:0;
  }
  const records={
    Operaciones:["Extraprotocolar","Libros","Cartas notariales","Autorizaciones de viaje"],
    Legal:["Escrituras públicas","Vehiculares","No contenciosos","Casos especiales"]
  };
  const initialServices = [
    ["Certificación de firmas","Operaciones",4000,"Extraprotocolar"],
    ["Legalización de fotocopias","Operaciones",1500,"Extraprotocolar"],
    ["Legalización de libros","Operaciones",8500,"Libros"],
    ["Transferencia vehicular","Legal",34000,"Vehiculares"],
    ["Compraventa","Legal",62000,"Escrituras públicas"],
    ["Poder amplio y general","Legal",28000,"Escrituras públicas"]
  ];
  function serviceRecord(service) {
    if(service.record!==undefined)return service.record;
    const known=initialServices.find(([name,area])=>name===service.name&&area===service.area);
    return known?.[3]||"";
  }
  const conceptTypes=["Notarial","Registral"];
  function tariffConcepts(state,service){
    return (service.tariffConcepts||[]).map(item=>({...item,concept:byId(state.concepts||[],item.id)}));
  }
  function quantity(value,optional=false){
    if(!Number.isSafeInteger(value)||value<(optional?0:1)||value>100000)fail("Revisa la cantidad del concepto.");
    return value;
  }
  function liquidation(state,service,overrides){
    if(!overrides||typeof overrides!=="object"||Array.isArray(overrides))fail("Revisa las cantidades de la liquidación.");
    const configured=tariffConcepts(state,service);
    if(Object.keys(overrides).some(id=>!configured.some(line=>line.id===id)))fail("Uno de los conceptos no pertenece al servicio.");
    return [{name:"Tarifa base",type:"Notarial",quantity:1,unit:service.price,total:service.price},
      ...configured.map(({id,concept,price,defaultQuantity})=>{
        if(!concept?.active)fail("Revisa los conceptos inactivos vinculados a "+service.name+".");
        const count=quantity(overrides[id]??defaultQuantity,concept.optional);
        if(!concept.editable&&count!==defaultQuantity&&!(concept.optional&&count===0))fail("La cantidad de "+concept.name+" es fija.");
        return {id,name:concept.name,type:concept.type,quantity:count,unit:price,total:count*price};
      })];
  }
  const registerKey=(area,record)=>area+"/"+record;
  function registerRule(state,ticket){
    return state.registerRules?.[registerKey(ticket.area,ticket.record)];
  }
  function allocateInstrument(state,ticket,now,rule){
    const year=rule.annual?(ticket.act?.date||day(now)).slice(0,4):"";
    const key=registerKey(ticket.area,ticket.record)+"/"+rule.prefix+"/"+year;
    let counter=state.instrumentCounters[key]||0;
    let instrument;
    do {
      counter++;
      instrument=[rule.prefix,year,String(counter).padStart(5,"0")].filter(Boolean).join("-");
    } while(state.tickets.some(t=>t.instrument===instrument));
    state.instrumentCounters[key]=counter;
    return instrument;
  }
  function day(value) {
    return new Intl.DateTimeFormat("en-CA",{timeZone:"America/Lima",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value));
  }
  function pendingWriting(state) {
    const latest=new Map();
    for(const doc of state.documents){
      if(!["Minuta interna","Parte de trabajo"].includes(doc.kind)||!["Borrador","Aprobado"].includes(doc.state))continue;
      const date=doc.savedAt??doc.created;
      const current=latest.get(doc.ticketId);
      if(!current||date>current.date)latest.set(doc.ticketId,{date,user:doc.savedBy??doc.user});
    }
    return state.tickets
      .filter(ticket=>ticket.area==="Legal"&&ticket.stage!==4&&!ticket.instrument&&latest.has(ticket.id))
      .map(ticket=>({ticket,...latest.get(ticket.id)}))
      .sort((a,b)=>b.date.localeCompare(a.date)||b.ticket.id-a.ticket.id);
  }
  function cnlStatus(t) {
    return t.cnl?.validation || "Pendiente";
  }
  function invalidateCnl(t) {
    if(t.cnl?.validation && t.cnl.send!=="Confirmado") {
      t.cnl.validation="Pendiente";
      t.cnl.issues=[];
    }
  }
  function initial() {
    return {tickets:[],services:initialServices.map(([name,area,price,record],idx)=>({id:"S"+(idx+1),name,area,price,record,multiple:area==="Operaciones",active:true})),
      nextTicket:1001,nextReceipt:1,cash:null,closures:[],orders:[],expenses:[],documents:[],registry:[],visits:[],audit:[],alerts:[],clients:[],uifBatches:[],concepts:[],registerRules:{},instrumentCounters:{}};
  }
  const allowed = (role, list) => { if (!list.includes(role)) fail("Tu perfil no permite esta acción."); };
  function scope(ticket,role, permitted) {
    allowed(role,permitted);
    if (role==="operaciones" && ticket.area!=="Operaciones" || role==="legal" && ticket.area!=="Legal") fail("El expediente pertenece a otra área.");
    return ticket;
  }
  function activePublication(doc) {
    return (doc.publications||[]).find(p=>!p.revoked);
  }
  function endPublication(doc,now,user,reason) {
    const current=activePublication(doc);
    if(current)Object.assign(current,{revoked:now,revokedBy:user,reason});
  }
  function act(state, command, payload, actor, meta) {
    const {role,user}=actor;
    state.alerts ??= [];
    state.clients ??= [];
    state.uifBatches ??= [];
    state.concepts ??= [];
    state.registerRules ??= {};
    state.instrumentCounters ??= {};
    const {now,id,digest}=meta;
    const log = (t,label) => t.history.push({date:now,label,user});
    const save = (list,record) => {list.unshift(record);return record;};
    const ticket = permitted => scope(get(state.tickets,payload.id,"el trámite"),role,permitted);
    const serviceAreas = role==="operaciones" ? ["Operaciones"] : role==="legal" ? ["Legal"] : areas;
    const nextReceipt = () => "R001-"+String(state.nextReceipt++).padStart(6,"0");
    const recordPayment = (t,payment,order=null) => {
      if(t.payment)(t.previousPayments ||= []).push(t.payment);
      t.payment=payment;
      const {receipt,amount}=payment;
      if(order)Object.assign(order,{state:"Emitida",receipt,amount});
      else if(!balance(t)) for(const o of state.orders) if(o.ticketId===t.id&&o.state==="Pendiente") Object.assign(o,{state:"Pagada en Caja",receipt,amount});
      log(t,"Cobro registrado · "+receipt);
    };
    let result={};
    switch(command){
      case "ticket.create": {
        allowed(role,caseRoles);
        const items=payload.items??[{service:payload.service,quantity:1}];
        if(!Array.isArray(items)||!items.length||items.length>12)fail("Agrega entre uno y doce servicios.");
        const seen=new Set();
        const lines=items.map(item=>{
          if(!item||typeof item!=="object")fail("El servicio no es válido.");
          const service=get(state.services,item.service,"el servicio");
          const record=serviceRecord(service);
          if(!service.active||!serviceAreas.includes(service.area))fail("Ese servicio no está disponible para tu área.");
          if(!record||!records[service.area].includes(record))fail("Configura el registro de "+service.name+" en Mantenimiento.");
          if(seen.has(service.id))fail("Agrupa las cantidades en una sola línea por servicio.");
          seen.add(service.id);
          const quantity=item.quantity;
          if(!Number.isSafeInteger(quantity)||quantity<1||quantity>20)fail("Indica una cantidad de 1 a 20 trámites.");
          if(quantity>1&&(service.multiple??service.area==="Operaciones")!==true)fail("El servicio no permite crear varios trámites en una línea.");
          const charges=liquidation(state,service,item.concepts??{});
          const price=money(charges.reduce((total,line)=>total+line.total,0),"liquidación del servicio",true);
          return {service,quantity,record,charges,price};
        });
        const area=lines[0].service.area;
        const total=lines.reduce((sum,line)=>sum+line.quantity,0);
        if(lines.some(line=>line.service.area!==area)||area==="Legal"&&total!==1||total>40)fail("El alta múltiple admite hasta cuarenta trámites de Operaciones.");
        const client=payload.clientId ? get(state.clients,payload.clientId,"la ficha del cliente") : null;
        if(client && !client.active) fail("La ficha del cliente está inactiva.");
        const name=client?.name || text(payload.client,"el cliente",100);
        const notes=text(payload.notes,"las notas",500,true);
        const reference=text(payload.reference??"","la referencia",80,true).toUpperCase();
        const groupId=state.nextTicket;
        let position=0;
        for(const {service,quantity,record,charges,price} of lines){
          for(let i=0;i<quantity;i++){
            const t=save(state.tickets,{id:state.nextTicket++,groupId,groupSize:total,position:++position,client:name,clientId:client?.id || null,
              area,service:service.name,serviceId:service.id,record,reference,owner:user,price,charges,
              stage:0,created:now,payment:null,participants:[],notes,history:[],instrument:null});
            log(t,"Trámite creado");
          }
        }
        result={id:groupId,area,total};
        break;
      }
      case "ticket.participant": {
        const t=ticket(caseRoles);
        if(t.stage>=3) fail("Devuelve el trámite a revisión para corregir sus participantes.");
        const name=text(payload.name,"el nombre",100);
        const relation=choice(payload.relation,["Solicitante","Interviniente","Representante","Testigo"],"la calidad del participante");
        if(t.participants.some(p=>p.name.toLowerCase()===name.toLowerCase()&&p.role===relation)) fail("El participante ya figura con esa calidad.");
        t.participants.push({id,name,role:relation});
        invalidateCnl(t);
        log(t,"Participante añadido");
        break;
      }
      case "ticket.participant.remove": {
        const t=ticket(caseRoles);
        if(t.stage>=3) fail("Devuelve el trámite a revisión para corregir sus participantes.");
        const p=get(t.participants,payload.participant,"el participante");
        t.participants=t.participants.filter(item=>item.id!==p.id);
        if(!t.participants.length)t.stage=0;
        invalidateCnl(t);
        log(t,"Participante retirado");
        break;
      }
      case "ticket.notes": {
        const t=ticket(caseRoles);
        if(t.stage===4) fail("El trámite está concluido.");
        t.notes=text(payload.notes,"las notas",500,true);
        log(t,"Notas actualizadas");
        break;
      }
      case "legalNote.create":
      case "legalNote.deactivate": {
        const t=ticket(legalRoles);
        if(t.area!=="Legal"||t.stage===4)fail("Las notas se pueden registrar o desactivar en un kárdex abierto.");
        if(command==="legalNote.create"){
          const type=choice(payload.type,legalNoteTypes,"el tipo de nota");
          const detail=text(payload.detail,"el detalle",2000);
          save(t.legalNotes??=[],{id,type,detail,user,date:now});
          log(t,"Nota legal registrada");
          result={id};
        }else{
          const note=get(t.legalNotes||[],payload.note,"la nota legal");
          if(note.deactivated)fail("La nota ya está desactivada.");
          if(note.user!==user&&!all.includes(role))fail("Solo el autor o un perfil supervisor puede desactivar la nota.");
          const reason=text(payload.reason,"el motivo",150);
          Object.assign(note,{deactivated:now,deactivatedBy:user,reason});
          log(t,"Nota legal desactivada");
          result={id:note.id};
        }
        break;
      }
      case "ticket.advance": {
        const t=ticket(caseRoles);
        if(t.stage===4 || !t.participants.length) fail("El avance requiere un trámite abierto con participantes.");
        if(t.stage===3) {
          allowed(role,all);
          if(balance(t)!==0) fail("Queda saldo por cobrar.");
          const completed=state.documents.some(d=>d.ticketId===t.id && d.state==="Aprobado");
          if(!completed) fail("Aprueba un documento interno antes del cierre.");
          const numbering=registerRule(state,t);
          t.instrument=numbering?.automatic?allocateInstrument(state,t,now,numbering)
            :text(payload.instrument,"la referencia de instrumento",55,t.area==="Operaciones");
          if(t.instrument && state.tickets.some(other=>other.id!==t.id&&other.instrument===t.instrument)) fail("La referencia de instrumento ya existe.");
        }
        t.stage++;
        invalidateCnl(t);
        log(t,"Etapa: "+stages[t.stage]);
        break;
      }
      case "ticket.return": {
        const t=ticket(caseRoles);
        if(![2,3].includes(t.stage)) fail("Solo se puede devolver desde revisión o firma.");
        t.stage=1;
        invalidateCnl(t);
        log(t,"Devuelto: "+text(payload.reason,"el motivo",160));
        break;
      }
      case "cash.open": {
        allowed(role,cashRoles);
        if(state.cash) fail("Ya hay una caja abierta.");
        state.cash={id,fund:money(payload.fund,"apertura",true),opened:now,user};
        break;
      }
      case "cash.close": {
        allowed(role,cashRoles);
        if(!state.cash) fail("La caja ya está cerrada.");
        const count=money(payload.count,"arqueo",true);
        const summary=cashSummary(state,state.cash.id);
        const total=summary.netCash;
        const difference=count-state.cash.fund-total;
        const note=text(payload.note,"la justificación del descuadre",200,difference===0);
        save(state.closures,{...state.cash,closed:now,closedBy:user,cashTotal:total,summary,count,note});
        state.cash=null;
        break;
      }
      case "cash.expense": {
        allowed(role,cashRoles);
        if(!state.cash) fail("Abre una caja para registrar el egreso.");
        const amount=money(payload.amount,"egreso");
        if(amount>state.cash.fund+cashTotal(state)) fail("El egreso excede el efectivo de esta caja.");
        save(state.expenses,{id,amount,reason:text(payload.reason,"el concepto",180),date:now,session:state.cash.id,user});
        break;
      }
      case "cash.payment": {
        const t=ticket(cashRoles);
        if(!state.cash || balance(t)<=0) fail("Se requiere caja abierta y saldo pendiente.");
        const amount=money(payload.amount,"pago");
        if(amount>balance(t)) fail("El importe excede el saldo.");
        const order=payload.orderId ? get(state.orders,payload.orderId,"la orden") : null;
        if(order && (order.ticketId!==t.id || order.state!=="Pendiente" || amount!==balance(t))) fail("La conversión requiere una orden pendiente y cobrar el saldo completo.");
        const method=choice(payload.method,methods,"la forma de pago");
        const ref=text(payload.reference,"la referencia bancaria",100,method==="Efectivo");
        const receipt=nextReceipt();
        recordPayment(t,{receipt,method,date:now,amount,session:state.cash.id,orderId:order?.id ?? null,reference:ref,user},order);
        result={receipt};
        break;
      }
      case "cash.groupPayment": {
        allowed(role,cashRoles);
        if(!state.cash)fail("Abre caja antes de registrar el pago.");
        const group=operationGroup(state,payload.id);
        if(group.length<2)fail("No se encontró un ticket agrupado de Operaciones.");
        const method=choice(payload.method,methods,"la forma de pago");
        const reference=text(payload.reference,"la referencia bancaria",100,method==="Efectivo");
        if(!Array.isArray(payload.items)||!payload.items.length||payload.items.length>group.length)fail("Selecciona los trámites y conceptos a cobrar.");
        const selected=new Set();
        const items=payload.items.map(item=>{
          if(!item||typeof item!=="object")fail("Revisa el trámite seleccionado.");
          const t=get(group,item.id,"el trámite en este ticket");
          if(selected.has(t.id))fail("Cada trámite puede aparecer una sola vez.");
          selected.add(t.id);
          const lines=chargeBalances(t);
          if(!Array.isArray(item.allocations)||!item.allocations.length||item.allocations.length>lines.length)fail("Selecciona los conceptos a cobrar.");
          const seen=new Set();
          const allocations=item.allocations.map(allocation=>{
            const line=allocation?.line;
            if(!Number.isInteger(line)||!lines[line]||seen.has(line))fail("Revisa los conceptos seleccionados.");
            seen.add(line);
            const amount=money(allocation.amount,"el concepto");
            if(amount>lines[line].due)fail("El importe excede el saldo del concepto.");
            return {line,amount};
          });
          return {t,allocations,amount:allocations.reduce((sum,line)=>sum+line.amount,0)};
        });
        const receipt=nextReceipt();
        const common={receipt,method,reference,date:now,session:state.cash.id,groupId:group[0].groupId,orderId:null,user};
        for(const {t,amount,allocations} of items)recordPayment(t,{...common,amount,allocations});
        result={receipt};
        break;
      }
      case "cash.void": {
        const t=ticket(cashRoles);
        const receipt=text(payload.receipt,"el comprobante",40);
        const entries=receiptGroups(state,{receipt}).get(receipt);
        if(!entries?.some(entry=>entry.ticket===t)||entries.some(({payment})=>payment.voided||payment.session!==state.cash?.id))fail("La anulación requiere la caja de origen abierta y un comprobante vigente.");
        if(entries.some(({ticket})=>ticket.stage===4))fail("Solicita el procedimiento de rectificación del expediente concluido.");
        const reason=text(payload.reason,"el motivo",150);
        for(const {ticket,payment} of entries){
          Object.assign(payment,{voided:true,reason,voidDate:now,voidBy:user});
          log(ticket,"Cobro anulado · "+receipt);
        }
        state.orders.filter(o=>o.receipt===receipt).forEach(o=>{o.state="Anulada";});
        result={receipt};
        break;
      }
      case "order.create": {
        const t=ticket(cashRoles);
        if(balance(t)===0 || state.orders.some(o=>o.ticketId===t.id&&o.state==="Pendiente")) fail("El ticket está pagado o ya tiene una orden pendiente.");
        save(state.orders,{id:1001+state.orders.length,ticketId:t.id,state:"Pendiente",date:now,user});
        log(t,"Orden de cobranza creada");
        break;
      }
      case "order.cancel": {
        allowed(role,cashRoles);
        const order=get(state.orders,payload.id,"la orden");
        if(order.state!=="Pendiente") fail("Solo se pueden cancelar las órdenes pendientes.");
        order.state="Cancelada";
        log(get(state.tickets,order.ticketId,"el trámite"),"Orden cancelada · "+text(payload.reason,"el motivo",150));
        break;
      }
      case "service.save": {
        allowed(role,["administrador"]);
        const name=text(payload.name,"el nombre",100),area=choice(payload.area,areas,"el área");
        if(state.services.some(s=>s.id!==payload.id && s.area===area && s.name.toLowerCase()===name.toLowerCase())) fail("El servicio ya existe en esa área.");
        const service=payload.id ? get(state.services,payload.id,"el servicio") : {id:"S"+(state.services.length+1),active:true};
        const previousRecord=service.area===area?serviceRecord(service):"";
        const record=payload.record===undefined?previousRecord:text(payload.record,"el registro",60,true);
        if(record)choice(record,records[area],"un registro del área");
        if(payload.multiple!==undefined&&typeof payload.multiple!=="boolean")fail("La configuración de varios trámites no es válida.");
        Object.assign(service,{name,area,record,multiple:area==="Operaciones"&&(payload.multiple??service.multiple??true),
          price:money(payload.price,"tarifa",true)});
        if(!payload.id)state.services.push(service);
        result={id:service.id};
        break;
      }
      case "concept.save": {
        allowed(role,["administrador"]);
        const name=text(payload.name,"el nombre del concepto",100);
        const type=choice(payload.type,conceptTypes,"el tipo de concepto");
        if(state.concepts.some(c=>c.id!==payload.id&&c.name.toLowerCase()===name.toLowerCase()&&c.type===type))fail("El concepto ya existe.");
        if(typeof payload.editable!=="boolean"||typeof payload.optional!=="boolean")fail("Configura las opciones del concepto.");
        const concept=payload.id ? get(state.concepts,payload.id,"el concepto") : {id,active:true};
        Object.assign(concept,{name,type,editable:payload.editable,optional:payload.optional});
        if(!payload.id)state.concepts.unshift(concept);
        result={id:concept.id};
        break;
      }
      case "concept.toggle": {
        allowed(role,["administrador"]);
        const concept=get(state.concepts,payload.id,"el concepto");
        concept.active=!concept.active;
        break;
      }
      case "service.tariff": {
        allowed(role,["administrador"]);
        const service=get(state.services,payload.id,"el servicio");
        if(!Array.isArray(payload.concepts)||payload.concepts.length>40)fail("Revisa la lista de conceptos.");
        const seen=new Set();
        service.tariffConcepts=payload.concepts.map(item=>{
          if(!item||typeof item!=="object")fail("La línea del concepto no es válida.");
          const concept=get(state.concepts,item.id,"el concepto");
          if(!concept.active||seen.has(concept.id))fail("Elige conceptos activos distintos.");
          seen.add(concept.id);
          return {id:concept.id,price:money(item.price,"tarifa unitaria",true),defaultQuantity:quantity(item.defaultQuantity)};
        });
        break;
      }
      case "register.configure": {
        allowed(role,["administrador"]);
        const area=choice(payload.area,areas,"el área");
        const record=choice(payload.record,records[area],"el registro notarial");
        const prefix=text(payload.prefix,"el prefijo",12,!payload.automatic).toUpperCase();
        if(prefix&&!/^[A-Z][A-Z0-9]{0,11}$/.test(prefix))fail("El prefijo empieza con una letra y admite letras y números.");
        if(typeof payload.automatic!=="boolean"||typeof payload.annual!=="boolean")fail("Selecciona el modo de numeración y reinicio.");
        const key=registerKey(area,record);
        if(payload.automatic&&Object.entries(state.registerRules).some(([other,rule])=>other!==key&&rule.automatic&&rule.prefix===prefix))fail("El prefijo automático debe ser distinto por registro.");
        state.registerRules[key]={automatic:payload.automatic,annual:payload.annual,prefix};
        result={id:key};
        break;
      }
      case "service.toggle":
        allowed(role,["administrador"]);
        {const s=get(state.services,payload.id,"el servicio");s.active=!s.active;}
        break;
      case "document.create": {
        const t=ticket([...caseRoles,"archivo"]);
        if(t.stage===4) fail("El trámite está concluido.");
        const kind=choice(payload.kind,["Minuta interna","Constancia interna","Parte de trabajo","Certificación de trabajo"],"el tipo documental");
        const title=text(payload.title,"el título",120);
        const body=text(payload.body,"el contenido",10000);
        const prior=state.documents.filter(d=>d.ticketId===t.id&&d.kind===kind);
        if(prior.some(d=>d.state==="Borrador")) fail("Ya existe un borrador de este tipo para el trámite.");
        save(state.documents,{id,ticketId:t.id,kind,title,body,version:prior.length+1,state:"Borrador",created:now,user});
        log(t,"Borrador documental creado");
        result={id};
        break;
      }
      case "document.edit": {
        const d=get(state.documents,payload.id,"el documento");
        const t=scope(get(state.tickets,d.ticketId,"el trámite"),role,[...caseRoles,"archivo"]);
        if(d.state!=="Borrador"||t.stage===4)fail("Solo se puede editar un borrador de un trámite abierto.");
        const title=text(payload.title,"el título",120),body=text(payload.body,"el contenido",10000);
        Object.assign(d,{title,body,savedAt:now,savedBy:user});
        log(t,"Borrador documental editado");
        break;
      }
      case "document.approve":
      case "document.withdraw": {
        allowed(role,all);
        const d=get(state.documents,payload.id,"el documento");
        const t=get(state.tickets,d.ticketId,"el trámite");
        if(command==="document.approve"){
          if(d.state!=="Borrador" || t.stage<2 || t.stage===4) fail("El expediente debe estar en revisión o firma y el documento en borrador.");
          const previous=state.documents.find(item=>item.ticketId===d.ticketId&&item.kind===d.kind&&item.state==="Aprobado");
          if(previous){
            Object.assign(previous,{state:"Sustituido",withdrawn:now});
            endPublication(previous,now,user,"Versión sustituida");
          }
          const fingerprint=digest(JSON.stringify([d.id,d.ticketId,d.kind,d.title,d.body,d.version,now,user]));
          Object.assign(d,{state:"Aprobado",approved:now,approvedBy:user,fingerprint});
        }else{
          if(!["Borrador","Aprobado"].includes(d.state) || t.stage===4) fail("El documento no admite retiro en su estado actual.");
          Object.assign(d,{state:"Retirado",withdrawn:now,reason:text(payload.reason,"el motivo",180)});
          endPublication(d,now,user,"Documento retirado");
        }
        invalidateCnl(t);
        log(t,"Documento "+d.state.toLowerCase()+" · "+d.kind+" v"+d.version);
        break;
      }
      case "document.publish":
      case "document.unpublish": {
        allowed(role,all);
        const d=get(state.documents,payload.id,"el documento");
        const t=get(state.tickets,d.ticketId,"el trámite");
        if(command==="document.publish"){
          if(d.state!=="Aprobado"||!d.fingerprint)fail("Solo se puede publicar una versión aprobada con huella.");
          if(activePublication(d))fail("El documento ya tiene una publicación activa.");
          const token=id.replaceAll("-","");
          (d.publications ||= []).push({token,published:now,publishedBy:user});
          log(t,"Verificación QR habilitada · "+d.kind+" v"+d.version);
        }else{
          if(!activePublication(d))fail("La publicación ya está revocada.");
          endPublication(d,now,user,text(payload.reason,"el motivo",160));
          log(t,"Verificación QR revocada · "+d.kind+" v"+d.version);
        }
        result={id:d.id};
        break;
      }
      case "ticket.actData": {
        const t=ticket(archiveRoles);
        if(t.area!=="Legal")fail("Los datos del acto corresponden a un kardex legal.");
        if(!caseRoles.includes(role))fail("Tu perfil no puede modificar el acto.");
        if(t.cnl?.send==="Confirmado")fail("El acto tiene una confirmación externa registrada.");
        const record=choice(payload.record,records.Legal,"el registro notarial");
        const actDate=date(payload.actDate,"la fecha de escritura");
        if(actDate>day(now))fail("La fecha de escritura no puede estar en el futuro.");
        const currency=payload.currency??"";
        const value=payload.value??null;
        if(currency!==""||value!==null){
          choice(currency,["PEN","USD"],"la moneda del acto");
          money(value,"valor declarado del acto",true);
        }
        t.record=record;
        t.act={date:actDate,currency,value};
        invalidateCnl(t);
        log(t,"Datos del acto actualizados");
        break;
      }
      case "cnl.validate": {
        allowed(role,[...all,"legal"]);
        if(!Array.isArray(payload.ids)||!payload.ids.length||payload.ids.length>100)fail("Selecciona entre uno y cien kardex.");
        for(const ticketId of new Set(payload.ids.map(String))){
          const t=scope(get(state.tickets,ticketId,"el kardex"),role,[...all,"legal"]);
          if(t.area!=="Legal"||t.cnl?.send==="Confirmado")fail("Selecciona kardex legales aún sin confirmación externa.");
          const issues=[];
          if(!records.Legal.includes(t.record))issues.push("Sin registro notarial");
          if(!t.act?.date)issues.push("Sin fecha de escritura");
          if(!t.instrument)issues.push("Sin instrumento");
          if(!t.participants.length)issues.push("Sin participantes");
          if(!state.documents.some(d=>d.ticketId===t.id&&d.state==="Aprobado"))issues.push("Sin documento aprobado");
          t.cnl={...t.cnl,validation:issues.length?"Con observaciones":"Listo",issues,checkedAt:now,checkedBy:user,
            send:t.cnl?.send||"Por transmitir"};
          log(t,"Prevalidación CNL · "+t.cnl.validation);
        }
        break;
      }
      case "cnl.result": {
        const t=ticket(all);
        if(t.area!=="Legal"||t.cnl?.validation!=="Listo"||t.cnl.send==="Confirmado")fail("El kardex requiere una validación interna vigente.");
        const status=choice(payload.status,["Confirmado","Rechazado"],"el resultado");
        const reference=text(payload.reference,"la constancia o referencia externa",100,status==="Rechazado");
        const note=text(payload.note,"el motivo del rechazo",180,status==="Confirmado");
        const event={status,reference,note,at:now,user};
        t.cnl={...t.cnl,send:status,result:event,history:[...(t.cnl.history||[]),event]};
        log(t,"Resultado CNL registrado manualmente · "+status);
        break;
      }
      case "uif.prepare": {
        allowed(role,all);
        const start=date(payload.start,"la fecha inicial"),end=date(payload.end,"la fecha final");
        if(start>end)fail("La fecha inicial debe ser anterior o igual a la final.");
        const threshold=money(payload.threshold,"umbral en USD",true);
        const rate=payload.rate;
        if(!Number.isSafeInteger(rate)||rate<1||rate>10000000)fail("Indica un tipo de cambio mayor que cero, con hasta cuatro decimales.");
        const lines=[],missing=[];
        for(const t of state.tickets){
          if(t.area!=="Legal"||t.stage!==4)continue;
          if(!t.act?.date){
            const candidate=day(t.created);
            if(candidate>=start&&candidate<=end)missing.push({id:t.id,reason:"Sin fecha de escritura"});
            continue;
          }
          if(t.act.date<start||t.act.date>end)continue;
          if(!["PEN","USD"].includes(t.act.currency)||!Number.isSafeInteger(t.act.value)){
            missing.push({id:t.id,reason:"Sin valor declarado del acto"});
            continue;
          }
          const usd=t.act.currency==="USD"?t.act.value:Math.round(t.act.value*10000/rate);
          const qualifies=t.act.currency==="USD"?t.act.value>=threshold:BigInt(t.act.value)*10000n>=BigInt(threshold)*BigInt(rate);
          if(qualifies)lines.push({id:t.id,record:t.record,instrument:t.instrument,service:t.service,date:t.act.date,
            currency:t.act.currency,value:t.act.value,usd});
        }
        save(state.uifBatches,{id,start,end,rate,threshold,lines,missing,state:"En revisión",created:now,user});
        result={id};
        break;
      }
      case "uif.review": {
        allowed(role,all);
        const batch=get(state.uifBatches,payload.id,"el lote");
        if(batch.state!=="En revisión")fail("El lote ya está revisado.");
        if(batch.missing.length)fail("Completa los expedientes observados y prepara un lote nuevo.");
        if(!batch.lines.length)fail("El lote no contiene actos que cumplan el filtro.");
        batch.reviewed=now;
        batch.reviewedBy=user;
        batch.state="Revisado";
        break;
      }
      case "registry.create": {
        const t=ticket(archiveRoles);
        if(t.area!=="Legal" || t.stage!==4 || !t.instrument) fail("El despacho requiere un kardex legal concluido con instrumento.");
        if(state.registry.some(r=>r.ticketId===t.id&&!["Inscrito","Cerrado"].includes(r.state))) fail("Ya hay un despacho abierto para el kardex.");
        save(state.registry,{id,ticketId:t.id,office:text(payload.office,"la oficina registral",100),
          state:"Preparado",history:[{date:now,user,label:"Preparado"}],created:now});
        log(t,"Despacho registral interno preparado");
        break;
      }
      case "registry.update": {
        allowed(role,archiveRoles);
        const r=get(state.registry,payload.id,"el despacho");
        const transitions={"Preparado":["Presentado","Cerrado"],"Presentado":["Observado","Inscrito"],"Observado":["Presentado","Cerrado"]};
        const status=choice(payload.state,transitions[r.state]||[],"el siguiente estado");
        const note=text(payload.note,"la observación",200,["Presentado","Inscrito"].includes(status));
        if(["Presentado","Inscrito"].includes(status)) r.externalRef=text(payload.reference,"la referencia externa",80);
        r.state=status;
        r.history.push({date:now,user,label:status,note});
        log(get(state.tickets,r.ticketId,"el trámite"),"Despacho registrado · "+status);
        break;
      }
      case "client.save": {
        allowed(role,all);
        const name=text(payload.name,"el nombre del cliente",100);
        const reference=text(payload.reference,"la referencia interna",60,true);
        const contact=text(payload.contact,"el contacto",120,true);
        if(reference && state.clients.some(c=>c.id!==payload.id && c.reference.toLowerCase()===reference.toLowerCase())) fail("La referencia interna ya está en uso.");
        const client=payload.id ? get(state.clients,payload.id,"el cliente") : {id,active:true,created:now};
        if(payload.personType!==undefined){
          const personType=choice(payload.personType,personTypes,"el tipo de persona");
          const document=payload.documentType||payload.documentNumber?clientDocument(payload.documentType,payload.documentNumber):null;
          if(document&&state.clients.some(c=>c.id!==client.id&&c.document?.type===document.type&&c.document.number===document.number))fail("Ya existe una ficha con ese documento.");
          const address=text(payload.address??"","la dirección",180,true);
          const ubigeo=text(payload.ubigeo??"","el ubigeo",30,true);
          if(ubigeo&&!/^\d{6}$/.test(ubigeo))fail("El ubigeo debe contener seis dígitos.");
          const email=text(payload.email??"","el correo",120,true);
          if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail("Revisa el correo electrónico.");
          Object.assign(client,{personType,document,address,ubigeo,email});
        }
        Object.assign(client,{name,reference,contact,updated:now});
        if(!payload.id)state.clients.unshift(client);
        result={id:client.id};
        break;
      }
      case "client.toggle": {
        allowed(role,all);
        const client=get(state.clients,payload.id,"el cliente");
        client.active=!client.active;
        break;
      }
      case "alert.create": {
        const t=ticket([...caseRoles,"archivo","caja"]);
        if(t.stage===4)fail("El trámite está concluido.");
        const label=text(payload.label,"el asunto",140);
        const priority=choice(payload.priority,["Normal","Alta"],"la prioridad");
        const due=date(payload.due,"la fecha límite");
        if(state.alerts.some(a=>a.ticketId===t.id&&a.status==="Pendiente"&&a.label.toLowerCase()===label.toLowerCase())) fail("Ya existe una alerta pendiente con ese asunto.");
        save(state.alerts,{id,ticketId:t.id,label,priority,due,status:"Pendiente",created:now,user});
        log(t,"Alerta creada · "+label);
        result={id};
        break;
      }
      case "alert.resolve": {
        const alert=get(state.alerts,payload.id,"la alerta");
        const t=scope(get(state.tickets,alert.ticketId,"el trámite"),role,[...caseRoles,"archivo","caja"]);
        if(alert.status!=="Pendiente")fail("La alerta ya se resolvió.");
        const note=text(payload.note,"la respuesta",180);
        Object.assign(alert,{status:"Resuelta",note,resolved:now,resolvedBy:user});
        log(t,"Alerta resuelta · "+alert.label);
        break;
      }
      case "visit.create": {
        allowed(role,archiveRoles);
        const kind=choice(payload.kind,["Cartas notariales","Libros","Viajes","Poderes"],"el tipo de asiento");
        const reference=text(payload.reference,"la referencia",80);
        if(state.visits.some(v=>v.kind===kind&&v.reference===reference)) fail("La referencia ya existe para este tipo.");
        save(state.visits,{id,kind,reference,subject:text(payload.subject,"el asunto",120),
          name:text(payload.name,"el solicitante",100),date:date(payload.date,"la fecha de asiento"),user});
        break;
      }
      default: fail("Operación no reconocida.");
    }
    state.audit.unshift({id,date:now,user,role,command,resource:String(result.id ?? result.receipt ?? payload.id ?? "")});
    return result;
  }
  const api={initial,act,byId,payments,received,balance,chargeBalances,operationGroup,receiptGroups,cashTotal,cashSummary,activePublication,pendingWriting,legalRoles,legalNoteTypes,records,serviceRecord,cnlStatus,day,conceptTypes,tariffConcepts,registerRule,clientDocument,personTypes,documentTypes,stages,methods,roles};
  if(typeof module==="object"&&module.exports)module.exports=api;
  else root.Notarial=api;
})(globalThis);
