"use strict";
const assert=require("node:assert/strict");
const test=require("node:test");
const domain=require("../src/domain.js");

function fixture(){
  const state=domain.initial();
  let sequence=0;
  function act(command,payload,role="administrador"){
    const id="event-"+ ++sequence;
    return domain.act(state,command,payload,{user:"pruebas",role},{id,now:"2026-12-16T15:00:00Z"});
  }
  const {id:conceptId}=act("concept.save",{name:"Concepto adicional",type:"Notarial",editable:true,optional:false});
  act("service.tariff",{id:"S1",concepts:[{id:conceptId,price:1000,defaultQuantity:1}]});
  const create=()=>act("ticket.create",{client:"Cliente de prueba",notes:"",items:[{service:"S1",quantity:2}]}).id;
  const id=create();
  const [first,second]=domain.operationGroup(state,id).sort((a,b)=>a.id-b.id);
  const entry=(ticket,amounts)=>({id:ticket.id,allocations:amounts.map(([line,amount])=>({line,amount}))});
  return {state,act,create,id,first,second,entry};
}

test("cobra varios trámites y conserva saldos, órdenes y arqueo por comprobante",()=>{
  const {state,act,id,first,second,entry}=fixture();
  act("cash.open",{fund:1000},"caja");
  const session=state.cash.id;
  act("cash.payment",{id:first.id,method:"Efectivo",reference:"",amount:1000},"caja");
  act("order.create",{id:first.id},"caja");
  act("order.create",{id:second.id},"caja");
  const {receipt}=act("cash.groupPayment",{id,method:"Transferencia",reference:"REF-QA",items:[
    entry(first,[[0,2000],[1,1000]]),entry(second,[[0,4000],[1,1000]])
  ]},"caja");

  assert.equal(receipt,"R001-000002");
  assert.equal(domain.receiptGroups(state,{receipt}).get(receipt).length,2);
  assert.equal(domain.balance(first),1000);
  assert.equal(domain.balance(second),0);
  assert.deepEqual(domain.chargeBalances(first).map(({paid,due})=>[paid,due]),[[3000,1000],[1000,0]]);
  assert.equal(state.orders.find(o=>o.ticketId===first.id).state,"Pendiente");
  assert.equal(state.orders.find(o=>o.ticketId===second.id).state,"Pagada en Caja");
  assert.equal(state.audit[0].resource,receipt);
  assert.deepEqual(domain.cashSummary(state,session),{
    totals:{Efectivo:1000,Transferencia:8000,Tarjeta:0},voided:0,count:2,expenses:0,netCash:1000
  });

  const remaining=act("cash.groupPayment",{id,method:"Efectivo",reference:"",items:[entry(first,[[0,1000]])]},"caja");
  assert.equal(domain.balance(first),0);
  assert.equal(first.payment.receipt,remaining.receipt);
  act("cash.void",{id:first.id,receipt,reason:"Corrección de prueba"},"caja");
  assert.equal(domain.balance(first),3000);
  assert.equal(domain.balance(second),5000);
  assert.equal(state.orders.find(o=>o.ticketId===second.id).state,"Anulada");
  assert.ok(domain.receiptGroups(state,{receipt}).get(receipt).every(({payment})=>payment.voided));
  assert.equal(state.audit[0].resource,receipt);
  act("cash.close",{count:3000,note:""},"caja");
  assert.deepEqual(state.closures[0].summary,{
    totals:{Efectivo:2000,Transferencia:0,Tarjeta:0},voided:8000,count:2,expenses:0,netCash:2000
  });
  assert.throws(()=>act("cash.void",{id:first.id,receipt:remaining.receipt,reason:"Caja cerrada"},"caja"),/caja de origen/);
});

test("rechaza el cobro completo si una asignación, referencia o perfil es inválido",()=>{
  const {state,act,id,first,second,entry,create}=fixture();
  const otherId=create();
  const input={id,method:"Efectivo",reference:"",items:[entry(first,[[0,1200]])]};
  assert.throws(()=>act("cash.groupPayment",input,"caja"),/Abre caja/);
  act("cash.open",{fund:0});
  const unchanged=structuredClone(state);
  const cases=[
    [{...input,items:[]},"caja",/Selecciona/],
    [{...input,method:"Tarjeta"},"caja",/referencia/],
    [{...input,items:[...input.items,entry(first,[[1,500]])]},"caja",/una sola vez/],
    [{...input,items:[...input.items,entry(second,[[0,4001]])]},"caja",/excede/],
    [{...input,items:[entry(second,[[0,100],[0,500]])]},"caja",/conceptos/],
    [{...input,items:[entry(second,[[1,0]])]},"caja",/importe/],
    [{...input,items:[entry(second,[[-1,10]])]},"caja",/conceptos/],
    [{...input,items:[...input.items,entry({id:otherId},[[0,500]])]},"caja",/en este ticket/],
    [input,"operaciones",/perfil/]
  ];
  for(const [payload,role,error] of cases){
    assert.throws(()=>act("cash.groupPayment",payload,role),error);
    assert.deepEqual(state,unchanged);
  }
});

test("protege la anulación completa y admite tickets previos sin desglose",()=>{
  const {state,act,id,first,second,entry}=fixture();
  delete first.charges;
  act("cash.open",{fund:0},"caja");
  const {receipt}=act("cash.groupPayment",{id,method:"Efectivo",reference:"",items:[
    entry(first,[[0,5000]]),entry(second,[[0,4000],[1,1000]])
  ]},"caja");
  assert.equal(domain.chargeBalances(first)[0].due,0);
  second.stage=4;
  assert.throws(()=>act("cash.void",{id:first.id,receipt,reason:"Rectificación de prueba"},"caja"),/concluido/);
  assert.deepEqual([domain.balance(first),domain.balance(second)],[0,0]);
  assert.equal(domain.cashSummary(state,state.cash.id).count,1);
  assert.equal(domain.cashSummary(state,state.cash.id).totals.Efectivo,10000);
});
