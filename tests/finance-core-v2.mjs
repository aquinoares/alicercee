import assert from 'node:assert/strict';
import * as dinero from 'dinero.js';
globalThis.dinerojs=dinero;
await import('../assets/alicerce-category-catalog.js');
await import('../assets/alicerce-finance-v2.js');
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

const cashStore={userId:'u',movements:[
 m('income',250,'pago',{tipo:'receita',data:day}),
 m('late-paid',60,'pago',{data:'2026-11-15',dataPagamento:day}),
 m('open-bill',50,'pendente',{data:day}),
 m('future-paid',500,'pago',{data:'2026-12-20'}),
 m('foreign',900,'pago',{userId:'v',data:day}),
 m('income',250,'pago',{tipo:'receita',data:day}),
 m('transfer-in',10,'recebido',{tipo:'transferencia',direction:'entrada',data:day}),
 m('conflict',99,'pago',{paymentStatus:'pendente',data:day})
],installments:[{id:'card-paid',tipo:'cartao',valor:30,status:'pago',data:day},{id:'receivable',tipo:'receber',valor:15,status:'pendente',data:day}],commitments:[{id:'appointment',tipo:'compromisso',status:'pendente',data:day}]};
const balance=F.cash(cashStore,day);
assert.equal(balance.inCents,26000);assert.equal(balance.outCents,6000);assert.equal(balance.netCents,20000);
const calendar=F.calendar(cashStore,day,day);
assert.equal(calendar.entradas,260);assert.equal(calendar.saidas,60);assert.equal(calendar.resultado,200);
assert.equal(calendar.events.filter(r=>r.tipo==='quitacao').length,1);
assert.equal(calendar.events.filter(r=>r.tipo==='receber').length,1);
assert.equal(calendar.events.filter(r=>r.tipo==='confirmar').length,1);
assert.equal(calendar.events.filter(r=>r.id==='open-bill'&&r.status==='pendente').length,1);
assert.equal(calendar.events.filter(r=>r.id==='foreign'||r.id==='future-paid').length,0);
assert.equal(F.calendar(cashStore,day,'2026-11-15').saidas,0);
const projection=F.monthlyProjection(cashStore,2026,12,day);
assert.equal(projection.total,50);assert.equal(projection.pago,90);assert.equal(projection.aConfirmar,599);
for(let i=1;i<=300;i++){
 const data={userId:'u',movements:Array.from({length:20},(_,j)=>m('cash-'+j,((i*31+j*19)%5000)/100,j%3===0?'pendente':'pago',{tipo:j%2===0?'receita':'despesa',data:day}))};
 const b=F.cash(data,day),c=F.calendar(data,day,day);
 assert.equal(b.inCents-b.outCents,b.netCents);
 assert.equal(Math.round(c.resultado*100),b.netCents);
 assert.equal(F.monthlyProjection(data,2026,12,day).total,F.month(data,'2026-12',day).pendingCents/100);
}
console.log('Cash and calendar: fixtures + 300 generated integration scenarios passed.');

const reconcile={userId:'u',movements:[m('bill',300,'pendente',{descricao:'Aluguel',data:day}),m('existing',100,'pago',{descricao:'Aluguel',data:day})]};
assert.equal(F.paymentCandidates(reconcile,'movement','bill',day)[0].id,'existing');
const attach=F.planPayment(reconcile,{source:'movement',id:'bill',existingId:'existing'},day);
assert.equal(attach.ok,true);assert.equal(attach.remainingCents,20000);
Object.assign(reconcile.movements[1],attach.patch);
assert.equal(F.cash(reconcile,day).outCents,10000);
assert.equal(F.month(reconcile,'2026-12',day).pendingCents,20000);
assert.equal(F.planPayment(reconcile,{source:'movement',id:'bill',existingId:'existing'},day).ok,false);
assert.equal(F.planPayment(reconcile,{source:'movement',id:'bill',amount:201,date:day,token:'over'},day).error,'overpayment');
assert.equal(F.planPayment(reconcile,{source:'movement',id:'bill',amount:20,date:'2026-12-04',token:'future'},day).ok,false);
const settle=F.planPayment(reconcile,{source:'movement',id:'bill',amount:200,date:day,token:'settle'},day);
assert.equal(settle.ok,true);
reconcile.movements.push({...settle.movement,id:'settled'});
assert.equal(F.month(reconcile,'2026-12',day).pendingCents,0);
assert.equal(F.cash(reconcile,day).outCents,30000);
assert.equal(F.month(reconcile,'2026-12',day).paidCents,30000);
assert.equal(F.planPayment(reconcile,{source:'movement',id:'bill',amount:200,date:day,token:'settle'},day).ok,false);
const unlink=F.planUnlink(reconcile,'settled');assert.equal(unlink.ok,true);
delete reconcile.movements[2][unlink.field];delete reconcile.movements[2].reconciliationV2;
assert.equal(F.month(reconcile,'2026-12',day).pendingCents,20000);assert.equal(F.cash(reconcile,day).outCents,30000);
assert.equal(F.planUnlink(reconcile,'settled').ok,false);
const ownCard={userId:'u',movements:[],installments:[{id:'p',tipo:'cartao',compraId:'p1',valor:100,status:'pendente',data:day},{id:'loan',tipo:'cartao',valor:100,status:'pendente',data:day,loanId:'loan'}],commitments:[{id:'bill',tipo:'compromisso',valor:100,status:'pendente',data:day,userId:'v'}]};
assert.equal(F.planPayment(ownCard,{source:'installment',id:'loan',amount:50,date:day,token:'loan'},day).ok,false);
assert.equal(F.planPayment(ownCard,{source:'commitment',id:'bill',amount:50,date:day,token:'foreign'},day).ok,false);
const cardPayment=F.planPayment(ownCard,{source:'installment',id:'p',amount:40,date:day,token:'first'},day);
assert.equal(cardPayment.ok,true);ownCard.movements.push({...cardPayment.movement,id:'paid'});
assert.equal(F.planPayment(ownCard,{source:'installment',id:'p',amount:40,date:day,token:'first'},day).error,'duplicate-payment');
for(let i=1;i<=300;i++){
 const amount=1000+i,part=1+(i*13)%amount;
 const st={userId:'u',movements:[m('b',amount/100,'pendente',{data:day})]};
 const p=F.planPayment(st,{source:'movement',id:'b',amount:part/100,date:day,token:'first'},day);
 assert.equal(p.ok,true);st.movements.push({...p.movement,id:'a'});
 const summary=F.month(st,'2026-12',day);
 assert.equal(summary.paidCents+summary.pendingCents,amount);
 assert.equal(F.cash(st,day).outCents,part);
 assert.equal(summary.pendingCents,amount-part);
 const final=F.planPayment(st,{source:'movement',id:'b',amount:(amount-part)/100,date:day,token:'last'},day);
 assert.equal(final.ok,true);st.movements.push({...final.movement,id:'z'});
 assert.equal(F.month(st,'2026-12',day).pendingCents,0);
 assert.equal(F.cash(st,day).outCents,amount);
}
console.log('Reconciliation: fixtures + 300 generated partial/full payment scenarios passed.');

const debts={userId:'u',commitments:[{id:'r',tipo:'conta',valor:100,data:day,status:'pendente'},{id:'old',tipo:'conta',valor:80,data:day,status:'concluido',paymentStatus:'pago'}],movements:[m('part',40,'pago',{commitmentId:'r',paymentMethod:'pix'}),m('foreign',60,'pago',{commitmentId:'r',userId:'v'}),m('future',60,'pago',{commitmentId:'r',data:'2026-12-10'})]};
const debtBefore=JSON.stringify(debts);
const debtState=F.debtPaymentState(debts,'commitment','r',day);
assert.equal(debtState.remainingCents,6000);assert.equal(debtState.paidCents,4000);assert.equal(debtState.payments[0].method,'pix');
assert.equal(F.debtPaymentState(debts,'commitment','old',day).paidDate,'');
assert.equal(F.debtPaymentState(debts,'commitment','old',day).status,'pago');
assert.equal(JSON.stringify(debts),debtBefore);
debts.movements.push(m('finish',60,'pago',{commitmentId:'r',data:day}));
assert.equal(F.debtPaymentState(debts,'commitment','r',day).status,'pago');
assert.equal(F.debtPaymentState(debts,'commitment','r',day).remainingCents,0);
console.log('Debt lifecycle: linked payments, unknown payment dates and ownership.');

const vision={userId:'u',movements:[m('bill',500,'pendente',{data:'2026-12-01'}),m('part',200,'pago',{obligationMovementId:'bill',data:day}),m('unknown',80,undefined,{data:day}),m('foreign',900,'pendente',{userId:'other'}),m('income',700,'pago',{tipo:'receita',data:day})],installments:[{id:'card',tipo:'cartao',valor:100,status:'pendente',data:'2026-12-20'}],commitments:[{id:'future',tipo:'conta',valor:250,status:'pendente',data:'2027-01-15'},{id:'undated',tipo:'conta',valor:50,status:'pendente'}]};
const beforeVision=JSON.stringify(vision);
const dash=F.dashboard(vision,day);
assert.equal(dash.openCents,70000);
assert.equal(dash.overdueCents,30000);
assert.equal(dash.currentCents,10000);
assert.equal(dash.futureCents,25000);
assert.equal(dash.undatedCents,5000);
assert.equal(dash.unknownCents,8000);
assert.equal(dash.incomingCents,70000);
assert.equal(dash.outgoingCents,20000);
assert.equal(dash.months.length,12);
assert.equal(dash.months[0].pendingCents,10000);
assert.equal(dash.months[1].pendingCents,25000);
assert.equal(dash.openCents,dash.overdueCents+dash.currentCents+dash.futureCents+dash.undatedCents);
assert.equal(JSON.stringify(vision),beforeVision);
assert.equal(F.dashboard({userId:'u'},day).openCents,0);
assert.equal(F.dashboard({},day),null);
console.log('Dashboard V3: balances, partial payments, unknown dates, forecast and ownership.');

const instinct={userId:'u',movements:[
m('food',800,'pago',{analysis:{expenseProfile:{source:'user_confirmed',nature:'essential'}}}),
m('optional',900,'pago',{analysis:{expenseProfile:{source:'user_confirmed',nature:'discretionary'}}}),
m('unknown-spend',300,'pago'),m('bill',300,'pendente',{data:'2026-12-02'}),m('bill2',150,'pendente',{data:'2026-12-08'}),
m('part',100,'pago',{obligationMovementId:'bill'}),m('unknown-debt',80,undefined),m('foreign',999,'pago',{userId:'v'}),
m('extra',300,'pago',{tipo:'receita',incomeKind:'extra'}),m('other-income',500,'pago',{tipo:'receita'}),
m('transfer',1000,'pago',{tipo:'transferencia',direction:'saida'})],extraIncome:[{id:'legacy',valor:300,status:'pendente',data:day}]};
const beforeInstinct=JSON.stringify(instinct), awareness=F.awareness(instinct,day);
assert.equal(awareness.openCents,35000);assert.equal(awareness.overdueCents,20000);
assert.equal(awareness.spentCents,210000);assert.equal(awareness.debtPaymentsCents,10000);
assert.equal(awareness.essentialCents,80000);assert.equal(awareness.discretionaryCents,90000);assert.equal(awareness.unclassifiedCents,30000);
assert.equal(awareness.unknownDebtCents,8000);assert.equal(awareness.extraIncomeCents,30000);
const rec=F.recovery(instinct,day,30000);
assert.equal(rec.fullCount,1);assert.equal(rec.allocations[0].allocationCents,20000);assert.equal(rec.allocations[1].allocationCents,10000);assert.equal(rec.remainingCents,0);
assert.equal(F.recovery(instinct,day,50000).remainingCents,15000);
assert.equal(F.recovery(instinct,day,-1),null);
assert.equal(JSON.stringify(instinct),beforeInstinct);
console.log('Instinto Superior: separate actual expenses, debt balances, confirmed context and recovery simulations.');

const impactStore={userId:'u',movements:[m('one',150,'pendente',{data:day}),m('two',150,'pendente',{data:'2026-12-10'})]};
const beforeImpact=JSON.stringify(impactStore);
const purchase=F.purchaseImpact(impactStore,day,{amount:50,mode:'cash',date:day,balanceCents:30000});
assert.equal(purchase.balanceAfterCents,25000);assert.equal(purchase.beforeCount,2);assert.equal(purchase.afterCount,1);assert.equal(purchase.lostCount,1);
assert.equal(F.purchaseImpact(impactStore,day,{amount:50,mode:'cash',date:'2026-12-01',balanceCents:30000}).balanceAfterCents,null);
assert.equal(F.purchaseImpact(impactStore,day,{amount:50,mode:'cash',date:day}).balanceAfterCents,null);
const creditImpact=F.purchaseImpact(impactStore,day,{amount:50,mode:'credit',date:day,balanceCents:30000});
assert.equal(creditImpact.projectedOpenCents,35000);assert.equal(creditImpact.balanceAfterCents,null);
assert.equal(F.purchaseImpact(impactStore,day,{amount:50,mode:'pending',date:day}).projectedOpenCents,35000);
assert.equal(F.purchaseImpact(impactStore,day,{amount:50,mode:'benefit',date:day,balanceCents:30000}).alternatives,null);
assert.equal(F.purchaseImpact(impactStore,day,{amount:0,mode:'cash'}),null);
assert.equal(JSON.stringify(impactStore),beforeImpact);
console.log('Purchase impact: no double subtraction for past expenses, credit and benefit isolation, read-only simulation.');

const confirmedFlexible={expenseProfile:{source:'user_confirmed',nature:'discretionary',flexibility:'high',commitment:'non_contractual'}};
const habits={userId:'u',movements:[
m('h1',20,'pago',{data:'2026-12-01',categoria:'alimentacao',subcategoria:'lanche',analysis:confirmedFlexible}),
m('h2',30,'pago',{data:'2026-12-02',categoria:'alimentacao',subcategoria:'lanche',analysis:confirmedFlexible}),
m('h3',50,'pago',{data:'2026-12-03',categoria:'alimentacao',subcategoria:'lanche'}),
m('h4',10,'pago',{data:'2026-11-08'}),m('h5',10,'pago',{data:'2026-11-09'}),m('h6',20,'pago',{data:'2026-11-10'}),
m('duplicate',900,'pago',{data:'2026-12-02',userId:'other'}),
m('h2',30,'pago',{data:'2026-12-02',categoria:'alimentacao',subcategoria:'lanche'}),
m('linked',100,'pago',{data:'2026-12-03',commitmentId:'bill'}),
m('open',50,'pendente',{data:'2026-12-03'}),m('future',999,'pago',{data:'2026-12-04'})]};
const habitsBefore=JSON.stringify(habits), bh=F.behavior(habits,day);
assert.equal(bh.totalCents,10000);assert.equal(bh.previousCents,4000);assert.equal(bh.changePercent,150);
assert.equal(bh.flexibleCents,5000);assert.equal(bh.unclassifiedCents,5000);assert.equal(bh.patterns[0].count,3);assert.equal(bh.patterns[0].days,3);
assert.equal(bh.opportunity.fullCount,1);
assert.equal(F.behavior({userId:'u'},day).changePercent,null);
assert.equal(JSON.stringify(habits),habitsBefore);
console.log('Behavioral memory: equal periods, distinct days, confirmed flexibility and isolation.');

const reviewStore={userId:'u',movements:[m('known',700,'pago',{data:'2026-12-01'}),m('open',100,'pendente'),m('other',999,'pago',{userId:'v'}),m('transfer',500,'pago',{tipo:'transferencia',direction:'saida'}),m('future',200,'pago',{data:'2026-12-04'})],settings:{spendingReviewV1:{userId:'u',start:'2026-11-20',end:day,amountCents:200000}}};
const reviewBefore=JSON.stringify(reviewStore);
let review=F.spendingReview(reviewStore,day);
assert.equal(review.recordedCents,70000);assert.equal(review.unexplainedCents,130000);assert.equal(JSON.stringify(reviewStore),reviewBefore);
reviewStore.movements.push(m('remembered',200,'pago',{data:'2026-12-02'}));
assert.equal(F.spendingReview(reviewStore,day).unexplainedCents,110000);
assert.equal(F.spendingReview(reviewStore,day,{userId:'v',start:'2026-12-01',end:day,amountCents:10000}),null);
assert.equal(F.spendingReview(reviewStore,day,{userId:'u',start:'2026-12-01',end:'2026-12-04',amountCents:10000}),null);
assert.equal(F.spendingReview(reviewStore,day,{userId:'u',start:'2026-12-01',end:day,amountCents:10000}).excessCents,80000);
console.log('Forgotten spending review: isolated, recalculated and excluded from ledger.');
