import assert from 'node:assert/strict';
import '../assets/alicerce-finance-v2.js';
const F=globalThis.AlicerceFinanceV2;
const day='2026-12-03';
const m=(id,valor,status,extra={})=>({id,tipo:'despesa',valor,status,data:'2026-12-01',userId:'u',...extra});
const store={userId:'u',movements:[m('paid',100,'pago'),m('open',80,'pendente'),m('unknown',20,undefined),m('other',999,'pago',{userId:'v'}),m('paid',100,'pago'),m('cancel',55,'cancelado')],installments:[{id:'card',tipo:'cartao',valor:50,status:'pendente',data:'2026-12-12'},{id:'in',tipo:'receber',valor:999,status:'pendente',data:'2026-12-12'}],commitments:[{id:'rent',tipo:'compromisso',valor:400,status:'pendente',data:'2026-12-30'},{id:'reminder',tipo:'lembrete',valor:999,status:'pendente',data:day}]};
const before=JSON.stringify(store);
const a=F.month(store,'2026-12',day);
assert.equal(a.paidCents,10000);assert.equal(a.pendingCents,53000);assert.equal(a.unknownCents,2000);assert.equal(a.overdueCents,8000);assert.equal(JSON.stringify(store),before);
assert.equal(F.cents(1.005),101);assert.equal(F.cents(10.075),1008);assert.equal(F.cents(0.1+0.2),30);assert.equal(F.cents(-1),null);assert.equal(F.date('2026-02-30'),'');
assert.equal(F.status({status:'pago',paymentStatus:'pendente'}),'indefinido');
const link={userId:'u',movements:[m('part',30,'pago',{installmentId:'c'})],installments:[{id:'c',tipo:'cartao',valor:100,status:'pendente',data:day}]};
assert.equal(F.month(link,'2026-12',day).pendingCents,7000);
link.movements[0].valor=100;assert.equal(F.month(link,'2026-12',day).pendingCents,0);assert.equal(F.month(link,'2026-12',day).paidCents,10000);
const timing={userId:'u',movements:[m('late',70,'pago',{data:'2026-11-15',dataPagamento:'2026-12-02'}),m('future',40,'pago',{data:'2026-12-20'})]};
assert.equal(F.month(timing,'2026-12',day).paidCents,7000);assert.equal(F.month(timing,'2026-12',day).unknownCents,4000);
assert.equal(F.projection(store,'2026-12',day).length,12);assert.equal(F.projection(store,'2026-12',day)[1].ym,'2027-01');
for(let i=1;i<=300;i++){
 const records=Array.from({length:20},(_,j)=>m('r'+j,((i*17+j*13)%10000)/100,j%3===0?'pago':j%3===1?'pendente':undefined));
 const snapshot=F.month({userId:'u',movements:records},'2026-12',day);
 const total=records.reduce((n,r)=>n+F.cents(r.valor),0);
 assert.equal(snapshot.paidCents+snapshot.pendingCents+snapshot.unknownCents,total);
 const reversed=F.month({userId:'u',movements:records.slice().reverse()},'2026-12',day);
 assert.equal(snapshot.paidCents,reversed.paidCents);assert.equal(snapshot.pendingCents,reversed.pendingCents);
}
console.log('Finance V2: deterministic fixtures + 300 generated scenarios passed.');
