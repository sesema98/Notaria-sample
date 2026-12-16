"use strict";
const assert=require("node:assert/strict");
const {createHash}=require("node:crypto");
const test=require("node:test");
const domain=require("../src/domain.js");

function setup(){
  const state=domain.initial();
  let sequence=0;
  const digest=value=>createHash("sha256").update(value).digest("hex");
  const act=(command,payload,{role="administrador",user="admin",now="2026-12-16T15:00:00Z"}={})=>
    domain.act(state,command,payload,{role,user},{id:"event-"+ ++sequence,now,digest});
  const create=(service="S5")=>act("ticket.create",{client:"Cliente de prueba",notes:"",service}).id;
  const saveDoc=(ticketId,kind,actor)=>act("document.create",{id:ticketId,kind,title:"Prueba",body:"Contenido de prueba"},actor).id;
  return {state,act,create,saveDoc};
}

test("el reporte usa un documento vigente por kárdex y la fecha del último guardado",()=>{
  const {state,act,create,saveDoc}=setup();
  const open=create(), another=create(), concluded=create(), numbered=create(), auxiliary=create(), withdrawn=create(), operations=create("S1");
  const first=saveDoc(open,"Minuta interna",{now:"2026-12-14T15:00:00Z"});
  const actor={role:"legal",user:"revisor",now:"2026-12-15T01:30:00Z"};
  act("document.edit",{id:first,title:"Prueba revisada",body:"Contenido de prueba revisado"},actor);
  saveDoc(open,"Parte de trabajo",{now:"2026-12-14T23:00:00Z"});
  saveDoc(another,"Parte de trabajo",{user:"autor",now:"2026-12-14T17:00:00Z"});
  saveDoc(concluded,"Minuta interna");
  saveDoc(numbered,"Minuta interna");
  saveDoc(auxiliary,"Constancia interna");
  const withdrawnDoc=saveDoc(withdrawn,"Minuta interna");
  saveDoc(operations,"Minuta interna");
  act("document.withdraw",{id:withdrawnDoc,reason:"Documento de prueba"});
  domain.byId(state.tickets,concluded).stage=4;
  domain.byId(state.tickets,numbered).instrument="PRUEBA-01";
  assert.deepEqual(domain.pendingWriting(state).map(({ticket,date,user})=>[ticket.id,date,user]),[
    [open,actor.now,"revisor"],[another,"2026-12-14T17:00:00Z","autor"]
  ]);
  assert.equal(domain.day(actor.now),"2026-12-14");
});

test("las notas se registran y desactivan en el expediente con historial y permisos",()=>{
  const {state,act,create}=setup();
  const id=create(),operations=create("S1");
  const legal={role:"legal",user:"autor"};
  const otherLegal={role:"legal",user:"colega"};
  const payload={id,type:"Urgente",detail:"Nota de prueba"};
  assert.throws(()=>act("legalNote.create",payload,{role:"caja",user:"caja"}),/perfil/);
  assert.throws(()=>act("legalNote.create",{...payload,id:operations}),/kárdex abierto/);
  assert.throws(()=>act("legalNote.create",{...payload,detail:" "},legal),/detalle/);
  assert.throws(()=>act("legalNote.create",{...payload,type:"Nota externa"},legal),/tipo de nota/);
  const {id:noteId}=act("legalNote.create",payload,legal);
  const ticket=domain.byId(state.tickets,id);
  const deactivate={id,note:noteId,reason:"Motivo de prueba"};
  assert.throws(()=>act("legalNote.deactivate",deactivate,otherLegal),/autor/);
  assert.throws(()=>act("legalNote.deactivate",{...deactivate,reason:""},legal),/motivo/);
  assert.equal(ticket.legalNotes[0].deactivated,undefined);
  act("legalNote.deactivate",deactivate,legal);
  assert.deepEqual(ticket.legalNotes[0],{
    id:noteId,type:"Urgente",detail:"Nota de prueba",user:legal.user,date:"2026-12-16T15:00:00Z",
    deactivated:"2026-12-16T15:00:00Z",deactivatedBy:legal.user,reason:deactivate.reason
  });
  assert.throws(()=>act("legalNote.deactivate",deactivate,legal),/ya está desactivada/);
  assert.deepEqual(ticket.history.slice(-2).map(event=>event.label),["Nota legal registrada","Nota legal desactivada"]);
  assert.equal(state.audit[0].resource,noteId);
  ticket.stage=4;
  assert.throws(()=>act("legalNote.create",payload,legal),/kárdex abierto/);
});
