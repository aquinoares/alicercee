import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const engine=readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8');
const day='2026-12-23';
const clone=x=>JSON.parse(JSON.stringify(x));

function harness(source=html){
  const context=vm.createContext({Clock:{today:()=>day},occursOn:(c,d)=>c.data===d,reminderDone:(c,d)=>(c.feitos||[]).includes(d)});
  context.window=context;
  vm.runInContext(readFileSync(new URL('../assets/alicerce-category-catalog.js',import.meta.url),'utf8'),context);
  vm.runInContext(engine,context);
  const normalizeStart=source.indexOf('function normalizeAlicerMovementAnalysis('),normalizeEnd=source.indexOf('/* =============================================================\n   SECTION 8:',normalizeStart);
  vm.runInContext(source.slice(normalizeStart,normalizeEnd),context);
  const start=source.indexOf('const Store={');
  const end=source.indexOf('\n};',start)+3;
  const coreStart=source.indexOf('function alicerceRequireFinanceCore(){');
  const obligationsStart=source.indexOf('function alicerceObrigacoesEmAberto(store){');
  const obligationsEnd=source.indexOf('function alicerceAbrirGastoCompromisso(',obligationsStart);
  vm.runInContext((coreStart===-1?'':source.slice(coreStart,start))+source.slice(start,end)+'\n'+source.slice(obligationsStart,obligationsEnd)+'\nglobalThis.store=Store;',context);
  const s=context.store;
  s.userId='u';s.save=()=>{context.writes=(context.writes||0)+1;};
  return {s,core:context.AlicerceFinanceV2,context};
}
const row=(id,tipo,valor,status,extra={})=>({id,tipo,valor,status,data:day,userId:'u',...extra});
function fixture(s){
  s.movements=[row('income','receita',500,'recebido'),row('food','despesa',80,'pago'),row('part','despesa',10,'pago',{installmentId:'card'}),row('foreign','despesa',999,'pago',{userId:'v'}),row('future','despesa',70,'pago',{data:'2027-01-01'}),row('open','despesa',40,'pendente'),row('incomePending','receita',120,'pendente')];
  s.installments=[row('card','cartao',60,'pendente'),row('debt','pagar',50,'pendente',{loanId:'loan'}),row('receivable','receber',30,'pendente',{loanId:'lent'})];
  s.loans=[{id:'loan',tipo:'peguei'},{id:'lent',tipo:'emprestei'}];
  s.commitments=[row('rent','compromisso',100,'pendente'),row('reminder','lembrete',0,'pendente'),row('reminder','lembrete',0,'pendente'),row('other-reminder','lembrete',0,'pendente',{userId:'v'})];
  s.settings={};
}
test('saldo, projeção, calendário e obrigações usam uma única fonte V2, sem gravar os dados',()=>{
  const {s,core,context}=harness();fixture(s);
  const before=clone(s);
  const motor=s.getMotorFinanceiro();
  assert.equal(motor.disponivel,410);
  assert.equal(motor.aReceber,150);
  assert.equal(motor.aPagar,50);
  assert.equal(motor.totalComprometido,240);
  assert.equal(motor.position.openCents,24000);
  assert.equal(motor.saldoInformado,false);
  assert.deepEqual(clone(s.getMonthlyProjection(2026,12)),clone(core.monthlyProjection(s,2026,12,day)));
  const calendar=s.getCalendarData(day);
  const base=core.calendar(s,day,day);
  assert.equal(calendar.entradas,500);
  assert.equal(calendar.saidas,90);
  assert.equal(calendar.resultado,410);
  assert.deepEqual(clone(calendar.events.filter(e=>e.tipo!=='lembrete')),clone(base.events));
  assert.equal(calendar.events.filter(e=>e.tipo==='lembrete').length,1);
  const obligations=context.alicerceObrigacoesEmAberto(s);
  assert.equal(obligations.reduce((n,x)=>n+x.amountCents,0),24000);
  assert.deepEqual(clone(s),before);
  assert.equal(context.writes,undefined);
});
test('referência V1 antiga continua interpretada pelo algoritmo original, sem migração automática',()=>{
  const {s,context}=harness();fixture(s);
  const legacyNet=s.getCashNetCents(1);
  assert.equal(legacyNet,-58900);
  s.settings.cashBalanceReferenceV1={amountCents:10000,baselineCents:legacyNet,motorVersion:1,date:day};
  assert.equal(s.getMotorFinanceiro().disponivel,100);
  s.movements.push(row('later','despesa',25,'pago'));
  assert.equal(s.getMotorFinanceiro().disponivel,75);
  assert.equal(s.settings.cashBalanceReferenceV1.motorVersion,1);
  assert.equal(context.writes,undefined);
  assert.equal(s.setCashBalanceReference('150,25'),true);
  assert.equal(s.settings.cashBalanceReferenceV1.motorVersion,2);
  assert.equal(s.getMotorFinanceiro().disponivel,150.25);
  assert.equal(context.writes,1);
});
test('referência V2 reutiliza o saldo calculado e permanece correta após pagamento',()=>{
  const {s,context}=harness();fixture(s);
  let calls=0;
  const original=s.getCashNetCents;
  s.getCashNetCents=function(...args){calls++;return original.apply(this,args);};
  assert.equal(s.setCashBalanceReference('300'),true);
  calls=0;
  assert.equal(s.getMotorFinanceiro().disponivel,300);
  assert.equal(calls,1);
  s.movements.push(row('new','despesa',25,'pago'));
  assert.equal(s.getMotorFinanceiro().disponivel,275);
  assert.equal(context.writes,1);
});
test('sem o motor obrigatório não exibe cálculo legado divergente nem grava referência de saldo',()=>{
  const {s,context}=harness();fixture(s);
  const before=clone(s);
  vm.runInContext("window.AlicerceFinanceV2=undefined",context);
  for(const fn of [()=>s.getMotorFinanceiro(),()=>s.getMonthlyProjection(2026,12),()=>s.getCalendarData(day),()=>context.alicerceObrigacoesEmAberto(s)]){
    assert.throws(fn,/Motor financeiro indisponível/);
  }
  assert.equal(s.setCashBalanceReference('300'),false);
  assert.deepEqual(clone(s),before);
  assert.equal(context.writes,undefined);
  assert.equal(s.getCashNetCents(1),-58900);
});

test('categorias inválidas não viram grupos de análise; aliases históricos e totais são preservados sem regravar',()=>{
  const {s,core,context}=harness();
  const catalog=context.AlicerceCategoryCatalog;
  assert.equal(Object.isFrozen(catalog.categories.comida.subs),true);
  assert.equal(catalog.validPair('transporte','mototaxi'),true);
  assert.equal(catalog.validPair('viagens','mercado'),false);
  assert.equal(catalog.validPair('__proto__','outros'),false);
  assert.equal(catalog.validPair('constructor','outros'),false);
  assert.deepEqual(clone(catalog.resolve('alimentacao','lanche')),{category:'comida',subcategory:'lanchonete',needsReview:true,reason:'legacy_alias'});
  s.movements=[
    row('wrong','despesa',23,'pago',{categoria:'viagens',subcategoria:'mercado'}),
    row('missing','despesa',7,'pago',{categoria:'transporte'}),
    row('legacy','despesa',30,'pago',{categoria:'alimentacao',subcategoria:'lanche'}),
    row('valid','despesa',11,'pago',{categoria:'transporte',subcategoria:'mototaxi'}),
    row('prototype','despesa',5,'pago',{categoria:'__proto__',subcategoria:'outros'}),
    row('invalid2','despesa',13,'pago',{data:'2026-12-22',categoria:'viagens',subcategoria:'mercado'}),
    row('invalid3','despesa',17,'pago',{data:'2026-12-21',categoria:'viagens',subcategoria:'mercado'}),
    row('legacy2','despesa',20,'pago',{data:'2026-12-22',categoria:'alimentacao',subcategoria:'lanche'}),
    row('legacy3','despesa',10,'pago',{data:'2026-12-21',categoria:'alimentacao',subcategoria:'lanche'})
  ];
  const before=clone(s);
  const totals=s.getSpendingAnalysis(12,2026);
  assert.equal(totals.outros.subs.nao_identificado,58);
  assert.equal(totals.comida.subs.lanchonete,60);
  assert.equal(totals.transporte.subs.mototaxi,11);
  assert.equal(totals.transporte.subs.outros,7);
  assert.equal(Object.values(totals).reduce((n,g)=>n+g.total,0),136);
  assert.deepEqual(clone(s.getMotorFinanceiro().gastos.categorias),clone(totals));
  assert.equal(s.getMotorFinanceiro().disponivel,-136);
  const analysis=s.getAnalysisEntries();
  assert.ok(analysis.every(r=>catalog.validPair(r.categoria,r.subcategoria)));
  assert.equal(analysis.find(r=>r.id==='wrong').categoria,'outros');
  assert.equal(analysis.find(r=>r.id==='legacy').subcategoria,'lanchonete');
  assert.equal(core.month(s,'2026-12',day).paidCents,13600);
  assert.deepEqual(clone(core.behavior(s,day).patterns.map(p=>[p.category,p.subcategory,p.count])),[['comida','lanchonete',3]]);
  assert.deepEqual(clone(s),before);
  assert.equal(context.writes,undefined);
  assert.ok(html.indexOf('/assets/alicerce-category-catalog.js')<html.indexOf('/assets/alicerce-finance-v2.js'));
});
