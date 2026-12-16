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
  function money(value, label, zero = false) {
    if (!Number.isSafeInteger(value) || value < (zero ? 0 : 1) || value > 999999999) fail("Revisa el importe de " + label + ".");
    return value;
  }
  function payments(t) { return [...(t.previousPayments || []), ...(t.payment ? [t.payment] : [])]; }
  function received(t) { return payments(t).reduce((sum, p) => sum + (p.voided ? 0 : p.amount), 0); }
  function balance(t) { return t.price - received(t); }
  function cashSummary(state,session) {
    const totals=Object.fromEntries(methods.map(method=>[method,0]));
    let voided=0, count=0;
    for(const ticket of state.tickets) {
      for(const payment of payments(ticket)) {
        if(payment.session!==session)continue;
        if(payment.voided)voided+=payment.amount;
        else{totals[payment.method]+=payment.amount;count++;}
      }
    }
    const expenses=state.expenses.reduce((sum,e)=>sum+(e.session===session&&!e.voided?e.amount:0),0);
    return {totals,voided,count,expenses,netCash:totals.Efectivo-expenses};
  }
  function cashTotal(state) {
    return state.cash?cashSummary(state,state.cash.id).netCash:0;
  }
  const initialServices = [
    ["Certificación de firmas","Operaciones",4000],["Legalización de fotocopias","Operaciones",1500],
    ["Legalización de libros","Operaciones",8500],["Transferencia vehicular","Legal",34000],
    ["Compraventa","Legal",62000],["Poder amplio y general","Legal",28000]
  ];
  function initial() {
    return {tickets:[],services:initialServices.map(([name,area,price],idx)=>({id:"S"+(idx+1),name,area,price,active:true})),
      nextTicket:1001,nextReceipt:1,cash:null,closures:[],orders:[],expenses:[],documents:[],registry:[],visits:[],audit:[],alerts:[],clients:[]};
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
    const {now,id,digest}=meta;
    const log = (t,label) => t.history.push({date:now,label,user});
    const save = (list,record) => {list.unshift(record);return record;};
    const ticket = permitted => scope(get(state.tickets,payload.id,"el trámite"),role,permitted);
    const serviceAreas = role==="operaciones" ? ["Operaciones"] : role==="legal" ? ["Legal"] : areas;
    let result={};
    switch(command){
      case "ticket.create": {
        allowed(role,caseRoles);
        const s=get(state.services,payload.service,"el servicio");
        if (!s.active || !serviceAreas.includes(s.area)) fail("Ese servicio no está disponible para tu área.");
        const client=payload.clientId ? get(state.clients,payload.clientId,"la ficha del cliente") : null;
        if(client && !client.active) fail("La ficha del cliente está inactiva.");
        const t=save(state.tickets,{id:state.nextTicket++,client:client?.name || text(payload.client,"el cliente",100),clientId:client?.id || null,area:s.area,service:s.name,price:s.price,
          stage:0,created:now,payment:null,participants:[],notes:text(payload.notes,"las notas",500,true),history:[],instrument:null});
        log(t,"Trámite creado");
        result={id:t.id,area:t.area};
        break;
      }
      case "ticket.participant": {
        const t=ticket(caseRoles);
        if(t.stage>=3) fail("Devuelve el trámite a revisión para corregir sus participantes.");
        const name=text(payload.name,"el nombre",100);
        const relation=choice(payload.relation,["Solicitante","Interviniente","Representante","Testigo"],"la calidad del participante");
        if(t.participants.some(p=>p.name.toLowerCase()===name.toLowerCase()&&p.role===relation)) fail("El participante ya figura con esa calidad.");
        t.participants.push({id,name,role:relation});
        log(t,"Participante añadido");
        break;
      }
      case "ticket.participant.remove": {
        const t=ticket(caseRoles);
        if(t.stage>=3) fail("Devuelve el trámite a revisión para corregir sus participantes.");
        const p=get(t.participants,payload.participant,"el participante");
        t.participants=t.participants.filter(item=>item.id!==p.id);
        if(!t.participants.length)t.stage=0;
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
      case "ticket.advance": {
        const t=ticket(caseRoles);
        if(t.stage===4 || !t.participants.length) fail("El avance requiere un trámite abierto con participantes.");
        if(t.stage===3) {
          allowed(role,all);
          if(balance(t)!==0) fail("Queda saldo por cobrar.");
          const completed=state.documents.some(d=>d.ticketId===t.id && d.state==="Aprobado");
          if(!completed) fail("Aprueba un documento interno antes del cierre.");
          t.instrument=text(payload.instrument,"la referencia de instrumento",55,t.area==="Operaciones");
          if(t.instrument && state.tickets.some(other=>other.id!==t.id&&other.instrument===t.instrument)) fail("La referencia de instrumento ya existe.");
        }
        t.stage++;
        log(t,"Etapa: "+stages[t.stage]);
        break;
      }
      case "ticket.return": {
        const t=ticket(caseRoles);
        if(![2,3].includes(t.stage)) fail("Solo se puede devolver desde revisión o firma.");
        t.stage=1;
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
        const receipt="R001-"+String(state.nextReceipt++).padStart(6,"0");
        if(t.payment)(t.previousPayments ||= []).push(t.payment);
        t.payment={receipt,method,date:now,amount,session:state.cash.id,orderId:order?.id ?? null,reference:ref,user};
        if(order)Object.assign(order,{state:"Emitida",receipt,amount});
        else if(!balance(t)) for(const o of state.orders) if(o.ticketId===t.id&&o.state==="Pendiente") Object.assign(o,{state:"Pagada en Caja",receipt,amount});
        log(t,"Cobro registrado · "+receipt);
        result={receipt};
        break;
      }
      case "cash.void": {
        const t=ticket(cashRoles);
        const payment=payments(t).find(p=>p.receipt===payload.receipt);
        if(!payment || payment.voided || payment.session!==state.cash?.id) fail("La anulación requiere la caja de origen abierta y un comprobante vigente.");
        if(t.stage===4) fail("Solicita el procedimiento de rectificación del expediente concluido.");
        const reason=text(payload.reason,"el motivo",150);
        Object.assign(payment,{voided:true,reason,voidDate:now,voidBy:user});
        state.orders.filter(o=>o.receipt===payment.receipt).forEach(o=>{o.state="Anulada";});
        log(t,"Cobro anulado · "+payment.receipt);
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
        Object.assign(service,{name,area,price:money(payload.price,"tarifa",true)});
        if(!payload.id)state.services.push(service);
        result={id:service.id};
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
        d.title=text(payload.title,"el título",120);
        d.body=text(payload.body,"el contenido",10000);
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
  const api={initial,act,byId,payments,received,balance,cashTotal,cashSummary,activePublication,stages,methods,roles};
  if(typeof module==="object"&&module.exports)module.exports=api;
  else root.Notarial=api;
})(globalThis);
