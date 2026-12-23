import { readAlicerceSource } from './source-fixtures.mjs';
import assert from 'node:assert/strict';
import '../assets/alicerce-finance-v2.js';
import '../assets/alicerce-gastos-editor.js';
const F=globalThis.AlicerceFinanceV2,E=globalThis.AlicerceGastosEditor;
const today='2026-12-21';
const valid=(c,s)=>({transporte:['mototaxi','uber'],moradia:['telefone','aluguel'],servicos:['impressao_copias','assinaturas_digitais'],trabalho:['software_assinaturas','outros'],beleza:['perfume','cosmeticos'],outros:['nao_identificado'],comida:['mercado'],viagens:['alimentacao']})[c]?.includes(s);
const base={id:'x',userId:'qa',tipo:'despesa',descricao:'Mototáxi',estabelecimento:'',valor:25,data:'2026-12-18',status:'pago',paymentStatus:'pago',dataPagamento:'2026-12-18',forma:'pix',categoria:'transporte',subcategoria:'uber'};
const store={userId:'qa',movements:[{...base}],installments:[],commitments:[],loans:[]};
const request=(extra={})=>({owner:store.userId,id:'x',signature:E.get(store,'x')?.signature,description:base.descricao,merchant:'',amount:'25.00',date:base.data,status:'pago',paidDate:base.dataPagamento,dueDate:'',method:'pix',category:'transporte',subcategory:'mototaxi',confirmed:true,...extra});
assert.deepEqual(E.specific('mototáxi',''),{c:'transporte',s:'mototaxi'});
assert.deepEqual(E.specific('Plano de celular','operadora'),{c:'moradia',s:'telefone'});
assert.deepEqual(E.specific('Plano TIM','chip'),{c:'moradia',s:'telefone'});
assert.deepEqual(E.specific('Assinatura GPT','','trabalho'),{c:'trabalho',s:'software_assinaturas'});
assert.deepEqual(E.specific('Assinatura GPT',''),{c:'servicos',s:'assinaturas_digitais'});
assert.deepEqual(E.specific('','MP * Xerox Exemplo'),{c:'servicos',s:'impressao_copias'});
assert.deepEqual(E.specific('Perfume',''),{c:'beleza',s:'perfume'});
assert.equal(E.specific('Presente perfume',''),null);
assert.equal(E.specific('Compra no débito','Cidade, PE'),null);
assert.equal(E.review({...base,subcategoria:'uber'},valid).label,'Sugestão de categoria');
assert.equal(E.review({...base,descricao:'Cidade, PE',estabelecimento:'Cidade, PE',categoria:'viagens',subcategoria:'alimentacao'},valid).label,'Conferir descrição');
assert.equal(E.review({...base,classificationConfirmed:false},valid).label,'A classificar');
const start=F.month(store,'2026-12',today);
assert.equal(start.paidCents,2500);
const plan=E.edit(store,request(),valid,today,()=>false);
assert.equal(plan.ok,true);
assert.equal(plan.patch.status,'pago');
assert.equal(plan.patch.naturezaFinanceira,undefined);
Object.assign(plan.record,plan.patch);
assert.equal(F.month(store,'2026-12',today).paidCents,2500);
assert.equal(E.review(store.movements[0],valid),null);
assert.equal(E.edit(store,request({signature:'stale'}),valid,today).ok,false);
assert.equal(E.remove(store,request({owner:'foreign'})).ok,false);
assert.equal(E.edit(store,request({amount:'0'}),valid,today).ok,false);
assert.equal(E.edit(store,request({paidDate:'2026-12-22'}),valid,today).ok,false);
assert.equal(E.edit(store,request({status:'pendente'}),valid,today).ok,false);
let updated=E.edit(store,request({amount:'30.50',description:'Corrida corrigida',merchant:'Cooperativa',method:'debito'}),valid,today);
assert.equal(updated.ok,true);
Object.assign(updated.record,updated.patch);
assert.equal(F.month(store,'2026-12',today).paidCents,3050);
assert.equal(updated.record.forma,'debito');
assert.equal(updated.record.estabelecimento,'Cooperativa');
const paid=E.edit(store,request({status:'pendente',dueDate:'2026-12-29',paidDate:'',amount:'30.50'}),valid,today);
assert.equal(paid.ok,true);
Object.assign(paid.record,paid.patch);
assert.equal(F.month(store,'2026-12',today).paidCents,0);
assert.equal(F.month(store,'2026-12',today).pendingCents,3050);
assert.equal(paid.record.dataPagamento,'');
const deletion=E.remove(store,request());
assert.equal(deletion.ok,true);
store.movements=store.movements.filter(r=>r!==deletion.record);
assert.equal(F.month(store,'2026-12',today).pendingCents,0);
assert.equal(E.remove(store,request()).ok,false);
// Legacy paid expense has no real payment date: category correction must not invent one.
store.movements=[{...base,dataPagamento:undefined}];
const legacy=E.edit(store,request({paidDate:''}),valid,today);
assert.equal(legacy.ok,true);
assert.equal(Object.hasOwn(legacy.patch,'dataPagamento'),false);
assert.equal(E.edit(store,request({paidDate:'',date:'2026-12-19'}),valid,today).ok,false);
assert.equal(E.edit(store,request({confirmed:false}),valid,today).patch.classificationConfirmed,false);
// Keep financial links intact and reject duplicates, wrong account and attached product total changes.
store.movements=[{...base,commitmentId:'c'}];assert.equal(E.get(store,'x'),null);
store.movements=[{...base}];store.installments=[{id:'i',cashMovementId:'x',userId:'qa'}];assert.equal(E.remove(store,request()).ok,false);
store.installments=[];store.movements=[{...base},{...base}];assert.equal(E.get(store,'x'),null);
store.movements=[{...base,userId:'foreign'}];assert.equal(E.get(store,'x'),null);
store.movements=[{...base,tipo:'transferencia'}];assert.equal(E.get(store,'x'),null);
store.movements=[{...base,analysis:{items:[{name:'Produto',total:25}]}}];
assert.equal(E.edit(store,request({amount:'26'}),valid,today).ok,false);
assert.equal(E.remove(store,request()).ok,true);
console.log('Expense editor: categories, review hints, correct totals, missing real paid date, linked/foreign/duplicate restrictions, confirmed deletion passed.');
assert.equal(E.review({...base,subcategoria:'mototaxi',dataPagamento:undefined},valid).label,'Data de pagamento a conferir');
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readAlicerceSource();
const begin=html.indexOf('const Repository={'),end=html.indexOf('  async cloudSet(uid,store,data){',begin);
assert.ok(begin>=0&&end>begin);
const ctx={localStorage:{setItem(){}},writes:[],gates:[]};vm.createContext(ctx);
vm.runInContext(html.slice(begin,end)+`async cloudSet(uid,store,data){writes.push(data);await new Promise(resolve=>gates.push(resolve));return {ok:true}}};globalThis.repo=Repository;`,ctx);
const original=[{id:'x',valor:1}];
const first=ctx.repo.set('qa','movements',original);
original[0].valor=2;
const second=ctx.repo.set('qa','movements',[]);
await new Promise(r=>setImmediate(r));
assert.equal(ctx.writes.length,1);assert.equal(ctx.writes[0][0].valor,1);
ctx.gates[0]();await first;await new Promise(r=>setImmediate(r));
assert.equal(ctx.writes.length,2);assert.equal(ctx.writes[1].length,0);
ctx.gates[1]();await second;
console.log('Movement sync: snapshots are immutable; delete is sent after the earlier update.');

// Simplification: hide the dedicated Card tab and drawer entry, not its ledger.
const navFrom=html.indexOf('function renderBottomNav(){'),navTo=html.indexOf('/* ALICERCE_LEGAL_CENTER_V1 */',navFrom);
const menuFrom=html.indexOf('function renderMenu(){'),menuTo=html.indexOf('function toggleMenu()',menuFrom);
const gastosFrom=html.indexOf('function renderGastos(){'),gastosTo=html.indexOf('/* ALICERCE_GASTOS_RECOVERY_V2',gastosFrom);
const panel={innerHTML:''};
const navStore={userId:'qa',lang:'pt',screen:'gastos',screenData:{gastosView:'debts'},movements:[],cards:[],installments:[]};
const navContext=vm.createContext({Store:navStore,t:x=>x,icon:()=>'',esc:String,aliciaOrb:()=>'',fmtMoney:String,
  document:{getElementById:()=>panel},window:{},alicerceAdminPermitido:()=>false,alicerceAdminSincronizarEmail:()=>{},
  Clock:{now:()=>new Date('2026-12-22T12:00:00'),today:()=>'2026-12-22'},Interpreter:{catDisplay:x=>x},
  AliciaDebtFollowup:{workspaceDebtSummary:()=>'<section>Todas as dívidas</section>'},
  alicerceObrigacoesEmAberto:()=>[]});
navContext.window.AliciaDebtFollowup=navContext.AliciaDebtFollowup;
vm.runInContext(readFileSync(new URL('../assets/alicerce-category-catalog.js',import.meta.url),'utf8'),navContext);
vm.runInContext(html.slice(navFrom,navTo)+html.slice(menuFrom,menuTo)+html.slice(gastosFrom,gastosTo),navContext);
const nav=navContext.renderBottomNav();assert.deepEqual([...nav.matchAll(/onclick="go\('([^']+)'\)"/g)].map(m=>m[1]),['home','gastos','emprestimos','calendario']);
navContext.renderMenu();assert.doesNotMatch(panel.innerHTML,/go\('cartoes'\)/);assert.match(panel.innerHTML,/go\('gastos'\)/);
assert.doesNotMatch(navContext.renderGastos(),/data-card-history/);
navStore.cards=[{id:'foreign',userId:'another-account'}];assert.doesNotMatch(navContext.renderGastos(),/data-card-history/);
navStore.cards=[{id:'existing',userId:'qa',nome:'Teste'}];const cardBefore=JSON.stringify(navStore);assert.match(navContext.renderGastos(),/data-card-history/);assert.equal(JSON.stringify(navStore),cardBefore);
navStore.cards=[];navStore.installments=[{id:'legacy',userId:'qa',tipo:'cartao',status:'pendente',valor:40,data:'2026-11-10'}];const installmentBefore=JSON.stringify(navStore);assert.match(navContext.renderGastos(),/data-card-history/);assert.equal(JSON.stringify(navStore),installmentBefore);
assert.match(html,/case 'cartoes':return renderCartoes\(\)/);
assert.match(html,/Compra no crédito salva na fatura\.'\);\s*go\('gastos',\{gastosView:'debts'\}\)/);
console.log('Simplified navigation: no dedicated Card tab or drawer, legacy own-account access in debts, card ledger untouched.');

// Consolidated manual entry inside Alicia, with old card URLs opening a contextual Gastos view.
const launchFrom=html.indexOf('function renderAliciaLaunches('),launchTo=html.indexOf('/* =============================================================\n   ALICERCE IA — camada estatistica',launchFrom);
const routeFrom=html.indexOf('function alicerceCanonicalRoute('),routeTo=html.indexOf('/* =============================================================\n   SECTION 13:',routeFrom);
const cardActionsFrom=html.indexOf('function cc2ToggleOlho('),cardActionsTo=html.indexOf('function cc2CartaoAtualId(',cardActionsFrom);
assert.ok(launchFrom>=0&&launchTo>launchFrom&&routeFrom>=0&&routeTo>routeFrom);
let renders=0,toolsPresent=false;
const menu={scrollTop:10},summary={scrollIntoView(){}},tools={open:false,querySelector:s=>s==='summary'?summary:menu},manual={open:false};
const newStore={lang:'pt',userId:'qa',screen:'home',screenData:null};
const newContext=vm.createContext({Store:newStore,t:x=>x,esc:String,icon:()=>'',aliciaOrb:()=>'',window:{},
  AlicerceIA:{_resetUser(){},_messages:[],_welcomeTypingStarted:true,mensagemAbertura:()=> 'Bem-vindo',renderRevisaoGastosV2:()=>'',_voiceEnabled:()=>false},
  document:{getElementById:id=>toolsPresent?(id==='alicia-chat-tools'?tools:id==='alicia-manual-launches'?manual:null):null},
  clearAllTimers(){},render(){renders++},Clock:{today:()=> '2026-12-22'},cc2CartaoAtualId:()=> 'card-1'});
vm.runInContext(html.slice(launchFrom,launchTo)+html.slice(routeFrom,routeTo)+html.slice(cardActionsFrom,cardActionsTo),newContext);
const launchRoutes=['addGasto','addEntrada','addEmprestimo','addCompromisso','addLembrete','rendaExtra','financiamento','consorcio','insurance'];
const closedChat=newContext.renderAssistente();
assert.match(closedChat,/id="alicia-chat-tools" onkeydown/);
assert.match(closedChat,/id="alicia-manual-launches" class="alicia-manual-launches"><summary>/);
assert.deepEqual([...closedChat.matchAll(/data-launch-route="([^"]+)"/g)].map(m=>m[1]),launchRoutes);
assert.match(closedChat,/id="alicerce-assistant-camera"/);assert.match(closedChat,/id="alicerce-assistant-gallery"/);
newContext.go('add');
assert.equal(newStore.screen,'assistente');assert.equal(newStore.screenData.openLaunchMenu,true);
const openChat=newContext.renderAssistente();assert.match(openChat,/id="alicia-chat-tools" open/);assert.match(openChat,/id="alicia-manual-launches" class="alicia-manual-launches" open/);
assert.equal(newStore.screenData.openLaunchMenu,undefined);
toolsPresent=true;const beforeRenders=renders;
newContext.go('add');assert.equal(renders,beforeRenders);assert.equal(tools.open,true);assert.equal(manual.open,true);assert.equal(menu.scrollTop,0);
for(const name of launchRoutes){newContext.go(name);assert.equal(newStore.screen,name);}
newContext.go('cartoes',{cardId:'card-1',ym:'2026-12'});
assert.equal(newStore.screen,'gastos');assert.equal(newStore.screenData.gastosView,'cardHistory');assert.equal(newStore.screenData.cardId,'card-1');
newContext.cc2ChangeMonth(1);assert.equal(newStore.screenData.ym,'2027-01');assert.equal(newStore.screenData.gastosView,'cardHistory');
navContext.renderCartoes=()=>'<section>Card statement detail</section>';
navStore.screenData={gastosView:'cardHistory'};assert.match(navContext.renderGastos(),/Card statement detail/);
assert.match(html,/function renderAdd\(\)\{return renderAssistente\(true\);\}/);
console.log('Unified Alicia launch menu: all 9 manual paths, camera, old add links, no same-chat rerender, card history remains in Gastos across months.');

// Natural-language transactions: same writers as the manual screens; no save before confirmation.
const intentCore=vm.createContext({console,Clock:{today:()=> '2026-12-22'},window:{}});
vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),intentCore);
vm.runInContext(readFileSync(new URL('../assets/alicia-intent-router.js',import.meta.url),'utf8'),intentCore);
vm.runInContext(readFileSync(new URL('../assets/alicia-debt-followup.js',import.meta.url),'utf8'),intentCore);
const core=intentCore.window.AlicerceFinanceV2,router=intentCore.window.AliciaIntentRouter,dates=intentCore.window.AliciaDebtFollowup;
let seq=0;
const ledger={userId:'qa',lang:'pt',loans:[],movements:[],installments:[],saves:0,save(){this.saves++;},addMovement(m){const row={...m,id:'r'+(++seq),userId:this.userId};this.movements.push(row);this.save();return row;}};
const schedule=(start,i)=>{const [y,m,d]=start.split('-').map(Number),date=new Date(Date.UTC(y,m+i,0));date.setUTCDate(Math.min(d,date.getUTCDate()));return date.toISOString().slice(0,10);};
const words={duzentos:200,trezentos:300,cinquenta:50};
const deps={core,today:()=> '2026-12-22',parseDate:dates.parseDate,numberWords:x=>Object.hasOwn(words,x.trim())?words[x.trim()]:null,formatMoney:v=>'R$ '+v.toFixed(2),registerLoan:d=>router.registerLoan(ledger,core,d,'2026-12-22',()=> 'r'+(++seq),schedule),registerIncome:d=>router.registerIncome(ledger,core,d,'2026-12-22')};
const assistant={};
const ask=x=>router.handle(assistant,x,ledger,deps);
assert.match(ask('Emprestei dinheiro'),/emprestou dinheiro/);assert.match(ask('200'),/Com quem/);assert.match(ask('João'),/primeira devolução/);
assert.match(ask('dia 30'),/Empréstimo a receber/);assert.equal(ledger.saves,0);
assert.match(ask('confirmar'),/Empréstimo registrado/);assert.equal(ledger.saves,1);assert.equal(ledger.loans[0].tipo,'emprestei');
assert.equal(ledger.movements[0].tipo,'transferencia');assert.equal(ledger.movements[0].direction,'saida');assert.equal(ledger.movements[0].data,'2026-12-22');
assert.equal(ledger.installments[0].tipo,'receber');assert.equal(ledger.installments[0].data,'2026-12-30');assert.equal(ledger.installments[0].valor,200);assert.equal(ledger.installments[0].loanId,ledger.loans[0].id);
assert.equal(ask('confirmar'),null);assert.equal(ledger.saves,1);
assert.match(ask('Peguei R$ 300 emprestado da Maria ontem em 3 parcelas, vou pagar dia 30'),/Empréstimo a pagar/);
assert.equal(ledger.saves,1);assert.match(ask('sim'),/registrado/);assert.equal(ledger.loans[1].tipo,'peguei');
assert.equal(ledger.movements[1].direction,'entrada');assert.equal(ledger.movements[1].data,'2026-12-21');assert.equal(ledger.installments[1].tipo,'pagar');
assert.deepEqual(ledger.installments.slice(1).map(r=>Math.round(r.valor*100)),[10000,10000,10000]);
assert.deepEqual(ledger.installments.slice(1).map(r=>r.data),['2026-12-30','2027-01-30','2027-02-28']);
assert.match(ask('Recebi R$ 150 de renda extra ontem'),/Renda extra/);assert.equal(ledger.saves,2);assert.match(ask('confirmar'),/Entrada registrada/);
assert.equal(ledger.movements[2].tipo,'receita');assert.equal(ledger.movements[2].incomeKind,'extra');assert.equal(ledger.movements[2].dataPagamento,'2026-12-21');
assert.match(ask('Recebi 50 do João'),/origem/);assert.match(ask('devolução de empréstimo'),/não é uma receita/);assert.equal(ledger.saves,3);
assert.match(ask('Recebi R$ 150 de renda extra ontem'),/Renda extra/);assert.match(ask('confirmar'),/mesmos dados/);assert.equal(ledger.saves,3);
assert.match(ask('Registre um empréstimo'),/emprestou dinheiro a alguém ou pegou/);assert.match(ask('peguei emprestado'),/valor total/);assert.match(ask('cancelar'),/cancelado/);
assert.equal(router.infer('Quanto emprestei para João?',deps),null);
assert.equal(router.infer('Não emprestei dinheiro',deps),null);
assert.equal(router.infer('Vou emprestar 100 amanhã',deps),null);
assert.equal(router.infer('Paguei R$ 50 de aluguel',deps),null);
assert.equal(router.infer('Comprei no cartão emprestado',deps),null);
assert.equal(router.infer('Emprestei duzentos reais para Ana ontem',deps).amountCents,20000);
assert.equal(router.infer('Emprestei R$ 200 para Ana em 2026-12-20',deps).transactionDate,'2026-12-20');
assert.match(ask('Recebi R$ 40 de volta do João'),/não uma nova receita/);
assert.match(ask('Ganhei R$ 70 fazendo um bico'),/Renda extra/);ledger.userId='segunda';assert.equal(ask('confirmar'),null);assert.equal(ledger.saves,3);ledger.userId='qa';
assistant._pendingExpenseDraft={};assert.match(ask('Emprestei dinheiro'),/outro lançamento/);assistant._pendingExpenseDraft=null;
assert.match(html,/AliciaIntentRouter\?\.registerLoan\(Store/);assert.match(html,/AliciaIntentRouter\?\.registerIncome\(Store/);
assert.match(html,/this\._pendingIntentLaunch=null/);
console.log('Intent router: loans in both directions, exact installments, cash vs due dates, received income, ambiguity, duplicate and user-switch guards.');

// Reminder and confirmation stay in the same conversation; reminder is never a financial commitment.
ledger.commitments=[];ledger.addCommitment=function(r){const row={...r,id:'r'+(++seq),userId:this.userId};this.commitments.push(row);this.save();return row;};deps.parseTime=dates.parseTime;
assert.match(ask('Me lembre de pagar a internet dia 30 às 15h'),/Lembrete/);
assert.equal(ledger.saves,3);assert.match(ask('confirmar'),/Lembrete registrado/);
assert.equal(ledger.commitments[0].tipo,'lembrete');assert.equal(ledger.commitments[0].valor,null);assert.equal(ledger.commitments[0].data,'2026-12-30');assert.equal(ledger.commitments[0].hora,'15:00');
assert.match(ask('Me lembre de pagar a internet todo mês'),/recorrente/);
assert.equal(ledger.saves,4);
// Exercise the real debt-wrapper entry point to ensure the new command arrives before generic debt parsing.
const wrappedAssistant={_userId:'qa',_messages:[],_resetUser(){this._userId=ledger.userId;},enviarMensagem:async()=> 'original'};
intentCore.Store=ledger;intentCore.AlicerceIA=wrappedAssistant;intentCore.alicerceRegistrarEmprestimo=deps.registerLoan;intentCore.alicerceRegistrarEntrada=deps.registerIncome;
assert.equal(dates.install(),true);
assert.match(await wrappedAssistant.enviarMensagem('Alícia, emprestei dinheiro'),/emprestou dinheiro/);
assert.match(await wrappedAssistant.enviarMensagem('cancelar'),/cancelado/);
assert.equal(ledger.saves,4);
wrappedAssistant._documentDraftV2={};assert.equal(await wrappedAssistant.enviarMensagem('Recebi R$ 200 de salário'),'original');assert.equal(ledger.saves,4);
console.log('Reminder and real conversation wrapper: no debt from reminder, explicit approval, OCR draft isolation.');
assert.equal(router.infer('Emprestei meu cartão para João',deps),null);
assert.equal(router.infer('Paguei R$ 100 do empréstimo',deps).kind,'settlement');
assert.equal(router.infer('Fiz um empréstimo de R$ 200',deps).direction,'');
assert.equal(router.infer('Emprestei R$ 200 para o João ontem',deps).person,'João');

// Fixed contracts: shared writers, exact values and dates, explicit approval, no fabricated history.
vm.runInContext(readFileSync(new URL('../assets/alicia-contract-actions.js',import.meta.url),'utf8'),intentCore);
const contracts=intentCore.window.AliciaContractActions;
const cs={userId:'qa',lang:'pt',financing:[],consortium:[],insurance:[],installments:[],movements:[],cards:[{id:'c',userId:'qa',nome:'Azul',fechamento:20,vencimento:27}],saves:0,save(){this.saves++;}};
const uidC=()=> 'c'+(++seq);
const cardFuncAt=html.indexOf('function vencimentoCompraCartao(');
vm.runInContext(html.slice(cardFuncAt,html.indexOf('function salvarGastoCreditoCartao(',cardFuncAt)),intentCore);
const cardSchedule=intentCore.vencimentoCompraCartao;
const ch={...deps,cards:()=>cs.cards.filter(c=>c.userId===cs.userId),registerContract:d=>contracts.registerContract(cs,core,d,uidC,schedule),registerPolicy:d=>contracts.registerPolicy(cs,core,d,'2026-12-22',uidC,schedule,cardSchedule)};
const ca={},send=x=>router.handle(ca,x,cs,ch);
const finText='Financiei uma moto, valor financiado R$ 12.000, banco Nubank, em 24 parcelas de R$ 700, próximo vencimento dia 30, 2 parcelas pagas.';
assert.equal(router.infer('Comprei uma moto financiada',ch).kind,'financing');
assert.match(send(finText),/Confirma/);assert.equal(cs.saves,0);
assert.match(send('confirmar'),/registrad/i);assert.equal(cs.saves,1);
assert.equal(cs.financing[0].bem,'moto');assert.equal(cs.financing[0].valorFinanciado,12000);
assert.equal(cs.installments.length,22);assert.equal(cs.installments[0].parcelaAtual,3);assert.equal(cs.installments[0].data,'2026-12-30');assert.equal(cs.installments[21].parcelaAtual,24);assert.equal(cs.installments[21].valor,700);assert.equal(cs.movements.length,0);
assert.match(send(finText),/Confirma/);send('confirmar');assert.equal(cs.saves,1);
assert.match(send('Entrei num consórcio'),/administradora/);assert.match(send('Grupo Alfa'),/carta de crédito/);assert.match(send('30 mil'),/valor de cada parcela/);assert.match(send('600'),/total de parcelas/);assert.match(send('60'),/já foram pagas/);assert.match(send('0'),/próximo vencimento/);assert.match(send('dia 30'),/Confirma/);assert.match(send('confirmar'),/registrad/i);assert.equal(cs.saves,2);assert.equal(cs.installments.length,82);assert.equal(cs.consortium[0].valorCarta,30000);assert.equal(cs.movements.length,0);
assert.match(send('Contratei seguro da moto, seguradora Norte, prêmio total R$ 150, início 01/01/2027, fim 01/01/2028, paguei à vista no Pix, data do pagamento 20/12/2026'),/Confirma/);
assert.equal(cs.saves,2);assert.match(send('confirmar'),/registrad/i);assert.equal(cs.saves,3);assert.equal(cs.insurance[0].inicioVigencia,'2027-01-01');assert.equal(cs.movements[0].data,'2026-12-20');assert.equal(cs.movements[0].status,'pago');
assert.match(send('Contratei seguro da moto'),/seguradora/);assert.match(send('Seguradora Sul'),/prêmio/);assert.match(send('100'),/início da cobertura/);assert.match(send('01/01/2027'),/final da cobertura/);assert.match(send('01/01/2028'),/Como o seguro/);assert.match(send('cartão de crédito'),/Qual cartão/);assert.match(send('Azul'),/data a compra/);assert.match(send('22/12/2026'),/total de parcelas/);assert.match(send('3'),/já foram pagas/);assert.match(send('0'),/Confirma/);assert.match(send('confirmar'),/registrad/i);
assert.deepEqual(cs.installments.slice(-3).map(r=>Math.round(r.valor*100)),[3334,3333,3333]);assert.equal(cs.movements.length,1);assert.equal(cs.saves,4);assert.deepEqual(cs.installments.slice(-3).map(r=>r.data),['2027-01-27','2027-02-27','2027-03-27']);
const pd={kind:'insurance',asset:'Carro',provider:'Leste',principalCents:10000,installments:3,paidCount:1,nextDue:'2027-01-31',startDate:'2026-12-01',endDate:'2027-12-01',paymentMode:'parcelado'};
assert.ok(ch.registerPolicy(pd));assert.deepEqual(cs.movements.slice(-2).map(r=>r.data),['2027-01-31','2027-02-28']);assert.deepEqual(cs.movements.slice(-2).map(r=>r.parcelaAtual),[2,3]);assert.ok(cs.movements.slice(-2).every(r=>r.status==='pendente'&&r.valor===33.33));
assert.equal(ch.registerPolicy(pd),null);
assert.equal(ch.registerPolicy({...pd,asset:'Outro carro',paymentMode:'a_vista',paymentDate:'2027-01-01'}),null);
assert.equal(ch.registerPolicy({...pd,asset:'Outro carro',paymentMode:'cartao',cardId:'foreign',purchaseDate:'2026-12-22'}),null);
assert.equal(cs.saves,5);
assert.equal(router.infer('Financiei uma moto em parcelas variáveis',ch).kind,'contractUnsupported');
assert.equal(router.infer('Contratei seguro de vida',ch).kind,'contractUnsupported');
assert.equal(router.infer('Quanto custa um financiamento?',ch),null);
assert.equal(router.infer('Vou financiar uma moto',ch),null);
assert.equal(router.infer('Paguei a parcela do financiamento',ch)?.kind==='financing',false);
wrappedAssistant._documentDraftV2=null;intentCore.Store=cs;intentCore.alicerceRegistrarContrato=ch.registerContract;intentCore.alicerceRegistrarSeguro=ch.registerPolicy;
assert.match(await wrappedAssistant.enviarMensagem('Financiei uma moto'),/banco ou instituição/);assert.match(await wrappedAssistant.enviarMensagem('cancelar'),/cancelado/);assert.equal(cs.saves,5);
console.log('Shared fixed-contract writers: remaining obligations, confirmed original payment date, exact insurance cents, duplicate protection, unsupported and inquiry guards, conversation entry.');

// Record context: exercise the actual installed chat wrapper with account-scoped live records.
vm.runInContext(readFileSync(new URL('../assets/alicia-record-context.js',import.meta.url),'utf8'),intentCore);
const ctxLedger={
  userId:'qa',lang:'pt',saves:0,save(){this.saves++;},cards:[],insurance:[],consortium:[],
  financing:[{id:'fin',userId:'qa',bem:'Moto',instituicao:'Banco',valorFinanciado:12000,totalParcelas:3,parcelasPagasInformadas:2,situacao:'ativo'}],
  loans:[{id:'lj',userId:'qa',pessoa:'João',tipo:'emprestei',valorTotal:200,parcelas:2,status:'ativo'},{id:'foreign',userId:'outro',pessoa:'Segredo',tipo:'emprestei',valorTotal:999,parcelas:1}],
  movements:[
    {id:'mercado',userId:'qa',tipo:'despesa',descricao:'Mercado Paraná',estabelecimento:'Paraná',valor:99.93,data:'2026-12-20',status:'pago',categoria:'comida',subcategoria:'supermercado',forma:'debito'},
    {id:'internet',userId:'qa',tipo:'despesa',descricao:'Internet Fibra',valor:80,data:'2026-12-30',dataVencimento:'2026-12-30',status:'pendente',naturezaFinanceira:'divida'},
    {id:'foreign-m',userId:'outro',tipo:'despesa',descricao:'Compra Segredo',valor:1000,data:'2026-12-22',status:'pago'}
  ],
  commitments:[
    {id:'energia1',userId:'qa',tipo:'conta',descricao:'Energia',valor:120,data:'2026-12-25',status:'pendente'},
    {id:'energia2',userId:'qa',tipo:'conta',descricao:'Energia',valor:155,data:'2027-01-25',status:'pendente'},
    {id:'agua',userId:'qa',tipo:'conta',descricao:'Água',valor:50,data:'2026-12-30',status:'pendente'}
  ],
  installments:[
    {id:'l1',userId:'qa',loanId:'lj',tipo:'receber',descricao:'João',valor:100,data:'2026-12-20',parcelaAtual:1,parcelas:2,status:'pago',dataPagamento:'2026-12-20'},
    {id:'l2',userId:'qa',loanId:'lj',tipo:'receber',descricao:'João',valor:100,data:'2027-01-20',parcelaAtual:2,parcelas:2,status:'pendente'},
    {id:'f3',userId:'qa',financingId:'fin',tipo:'financiamento',descricao:'Financiamento: Moto',valor:700,data:'2027-01-30',parcelaAtual:3,parcelas:3,status:'pendente'},
    {id:'card1',userId:'qa',tipo:'cartao',descricao:'Loja X',compraId:'purchase1',cardId:'c1',valor:40,dataCompra:'2026-12-20',data:'2027-01-30',parcelaAtual:1,parcelas:2,status:'pendente'},
    {id:'card2',userId:'qa',tipo:'cartao',descricao:'Loja X',compraId:'purchase1',cardId:'c1',valor:40,dataCompra:'2026-12-20',data:'2027-02-28',parcelaAtual:2,parcelas:2,status:'pendente'}
  ],
  addMovement(m){const row={...m,id:'context-'+(++seq),userId:this.userId};this.movements.push(row);this.save();return row;}
};
intentCore.Store=ctxLedger;
const chat=async msg=>String(await wrappedAssistant.enviarMensagem(msg));
assert.match(await chat('Me mostre a conta da internet'),/Internet Fibra.*80[,.]00/s);
assert.match(await chat('E quando vence?'),/30\/12\/2026/);
assert.match(await chat('Paguei essa conta ontem'),/Confirma registrar o pagamento integral em 21\/12\/2026/);
assert.equal(ctxLedger.saves,0);
assert.match(await chat('Paguei a energia também'),/Responda confirmar/);
assert.equal(ctxLedger.saves,0);
assert.match(await chat('confirmar'),/Pagamento de Internet Fibra registrado/);
assert.equal(ctxLedger.saves,1);assert.equal(ctxLedger.movements.length,3);assert.equal(ctxLedger.movements[1].dataPagamento,'2026-12-21');assert.equal(ctxLedger.movements[1].dataVencimento,'2026-12-30');
assert.match(await chat('Paguei a internet ontem'),/Não registrei outro pagamento/);assert.equal(ctxLedger.saves,1);
assert.match(await chat('Me mostre a compra do Mercado Paraná'),/99[,.]93/);
assert.match(await chat('E a categoria?'),/comida \/ supermercado/);
assert.match(await chat('Qual foi a forma de pagamento?'),/debito/);
assert.match(await chat('Me mostre a compra da Loja X'),/80[,.]00.*não confirma quitação/s);
assert.match(await chat('Quanto falta do empréstimo do João?'),/1 parcela\(s\) em aberto.*100[,.]00/s);
assert.match(await chat('E quando vence?'),/20\/01\/2027/);
assert.match(await chat('Quanto falta do financiamento da moto?'),/700[,.]00 de parcelas restantes/);
assert.match(await chat('Me mostre a conta de energia'),/Encontrei 2 lançamentos/);
assert.match(await chat('2'),/155[,.]00/);
assert.match(await chat('Paguei essa conta'),/Em que dia/);
assert.match(await chat('ontem'),/Confirma/);
ctxLedger.commitments[1].valor=160;
assert.match(await chat('confirmar'),/conta mudou/);assert.equal(ctxLedger.saves,1);
assert.match(await chat('Me mostre a conta de energia de R$ 120'),/120[,.]00/);
assert.match(await chat('Paguei essa conta ontem'),/Confirma/);
assert.match(await chat('cancelar'),/Nenhum registro/);assert.equal(ctxLedger.saves,1);
ctxLedger.movements.push({id:'water-payment',userId:'qa',tipo:'despesa',descricao:'Água',valor:50,data:'2026-12-21',status:'pago'});
assert.match(await chat('Paguei a conta de água ontem'),/Confirma/);
assert.match(await chat('confirmar'),/pode corresponder/);assert.equal(ctxLedger.saves,1);assert.equal(ctxLedger.commitments[2].status,'pendente');
assert.match(await chat('Me mostre o empréstimo Segredo'),/Não encontrei/);
assert.match(await chat('Me mostre a compra Segredo'),/Não encontrei/);
assert.match(await chat('Me mostre a conta da internet'),/Internet Fibra/);
ctxLedger.userId='outro';assert.doesNotMatch(await chat('E quando vence?'),/Internet Fibra|30\/12\/2026/);assert.equal(wrappedAssistant._recordContext,null);assert.equal(ctxLedger.saves,1);ctxLedger.userId='qa';
assert.match(await chat('Me mostre a conta da internet'),/Internet Fibra/);
wrappedAssistant._documentDraftV2={};assert.equal(await chat('Paguei essa conta ontem'),'original');wrappedAssistant._documentDraftV2=null;
assert.equal(ctxLedger.saves,1);
assert.match(await chat('Paguei essa conta ontem'),/Qual lançamento/);
console.log('Context: account isolation, real wrapper, named records, ambiguity, card purchase grouping, confirmed payment, changed records, and duplicate reconciliation.');
assert.match(await chat('Me mostre a conta de energia de 25/12/2026'),/120[,.]00/);
assert.match(await chat('Essa conta está paga?'),/Em aberto/);
assert.match(await chat('Quando vence essa conta?'),/25\/12\/2026/);
wrappedAssistant._recordContext.at-=11*60*1000;
assert.match(await chat('Paguei essa conta ontem'),/Qual lançamento/);
assert.equal(ctxLedger.saves,1);
assert.match(await chat('Me mostre o financiamento da moto'),/700[,.]00/);
ctxLedger.installments.splice(ctxLedger.installments.findIndex(r=>r.id==='f3'),1);
assert.match(await chat('Quanto falta?'),/histórico de parcelas completo/);
assert.equal(ctxLedger.saves,1);

// Conversational corrections use the real editor validator and the same persistence function as the form.
vm.runInContext(readFileSync(new URL('../assets/alicerce-gastos-editor.js',import.meta.url),'utf8'),intentCore);
vm.runInContext(readFileSync(new URL('../assets/alicia-expense-correction.js',import.meta.url),'utf8'),intentCore);
vm.runInContext(readFileSync(new URL('../assets/alicerce-category-catalog.js',import.meta.url),'utf8'),intentCore);
vm.runInContext('const ALICERCE_CATEGORIES=window.AlicerceCategoryCatalog.categories;function alicerClassificationPairIsValid(c,s){return window.AlicerceCategoryCatalog.validPair(c,s);}const Interpreter={catDisplay:c=>ALICERCE_CATEGORIES[c]?.name||c,subDisplay:s=>s.replace(/_/g," ")};',intentCore);
const writerStart=html.indexOf('function alicercePersistirGastoV3('),writerEnd=html.indexOf('function alicerceSalvarGastoV3(',writerStart);
intentCore.ALICERCE_CATEGORIES=vm.runInContext('ALICERCE_CATEGORIES',intentCore);intentCore.Interpreter=vm.runInContext('Interpreter',intentCore);
const persisted=[];
intentCore.Repository={set(owner,collection,rows){persisted.push(JSON.parse(JSON.stringify({owner,collection,rows})));return Promise.resolve({ok:true});}};
intentCore.showToast=()=>{};
vm.runInContext(html.slice(writerStart,writerEnd),intentCore);
const cc={id:'corrida',userId:'qa',tipo:'despesa',descricao:'Mototáxi Centro',estabelecimento:'Cooperativa',valor:7,data:'2026-12-20',dataPagamento:'2026-12-20',status:'pago',paymentStatus:'pago',categoria:'transporte',subcategoria:'uber',forma:'pix',classificationConfirmed:true,otherMetadata:{keep:true}};
ctxLedger.movements.push(cc);
const countBefore=ctxLedger.movements.length;
assert.match(await chat('Corrija a categoria do gasto de mototáxi centro para Mototáxi'),/Transporte.*uber → Transporte.*mototaxi/s);
assert.equal(cc.subcategoria,'uber');assert.equal(persisted.length,0);
assert.match(await chat('confirmar'),/Gasto corrigido/);
assert.equal(cc.subcategoria,'mototaxi');assert.equal(cc.categoria,'transporte');assert.equal(cc.valor,7);assert.equal(cc.dataPagamento,'2026-12-20');assert.equal(persisted.length,1);
assert.equal(ctxLedger.movements.length,countBefore);assert.deepEqual(cc.otherMetadata,{keep:true});
assert.match(await chat('Corrija o valor da compra Mototáxi Centro para R$ 8,50'),/7[,.]00 → .*8[,.]50/);
assert.equal(cc.valor,7);assert.equal(persisted.length,1);
assert.match(await chat('confirmar'),/8[,.]50/);assert.equal(cc.valor,8.5);assert.equal(persisted.length,2);
assert.match(await chat('Me mostre a compra Mototáxi Centro'),/8[,.]50/);
assert.match(await chat('Mude a forma de pagamento dessa compra para débito'),/Pix → Débito/);
assert.match(await chat('confirmar'),/Gasto corrigido/);assert.equal(cc.forma,'debito');assert.equal(persisted.length,3);
assert.match(await chat('Corrija a data de pagamento da compra Mototáxi Centro para ontem'),/20\/12\/2026 → 21\/12\/2026/);
assert.match(await chat('confirmar'),/Gasto corrigido/);assert.equal(cc.dataPagamento,'2026-12-21');assert.equal(cc.data,'2026-12-20');assert.equal(persisted.length,4);
assert.match(await chat('Mude a categoria da compra Mototáxi Centro para Alimentação'),/Qual subcategoria de Alimentação/);
assert.match(await chat('padaria'),/Transporte.*mototaxi → Alimentação.*padaria/s);
assert.match(await chat('cancelar'),/Nenhum registro/);assert.equal(cc.categoria,'transporte');assert.equal(persisted.length,4);
assert.match(await chat('Corrija o valor do gasto Mototáxi Centro para 10'),/Confirma/);
cc.valor=9;
assert.match(await chat('confirmar'),/lançamento mudou/i);assert.equal(cc.valor,9);assert.equal(persisted.length,4);
assert.match(await chat('Corrija a forma de pagamento do gasto Mototáxi Centro para cartão de crédito'),/Crédito cria parcelas/);
assert.equal(cc.forma,'debito');assert.equal(persisted.length,4);
assert.match(await chat('Corrija a data de pagamento do gasto Mototáxi Centro para 25/12/2026'),/data futura/);
assert.equal(persisted.length,4);
ctxLedger.movements.push({id:'nota-revisada',userId:'qa',tipo:'despesa',descricao:'Nota Revisada',valor:20,data:'2026-12-20',dataPagamento:'2026-12-20',status:'pago',categoria:'comida',subcategoria:'mercado',analysis:{items:[{name:'item',total:20}]}});
assert.match(await chat('Corrija o valor da compra Nota Revisada para R$ 22'),/produtos conferidos/);
assert.match(await chat('Corrija o valor da compra Loja X para R$ 100'),/vinculado/);
assert.equal(persisted.length,4);
ctxLedger.movements.push({id:'internet2',userId:'qa',tipo:'despesa',descricao:'Internet Fibra',valor:90,data:'2027-01-30',dataVencimento:'2027-01-30',status:'pendente',categoria:'moradia',subcategoria:'internet',naturezaFinanceira:'divida'});
assert.match(await chat('Corrija o valor da conta Internet Fibra para R$ 92'),/Encontrei 2 lançamentos/);
assert.match(await chat('2'),/90[,.]00 → .*92[,.]00/);
assert.match(await chat('confirmar'),/Gasto corrigido/);assert.equal(ctxLedger.movements.at(-1).valor,92);assert.equal(persisted.length,5);
assert.match(await chat('Corrija o vencimento da conta Internet Fibra para 31/01/2027'),/Encontrei 2 lançamentos/);
assert.match(await chat('2'),/30\/01\/2027 → 31\/01\/2027/);
assert.match(await chat('confirmar'),/Gasto corrigido/);assert.equal(ctxLedger.movements.at(-1).dataVencimento,'2027-01-31');assert.equal(ctxLedger.movements.at(-1).data,'2027-01-31');assert.equal(persisted.length,6);
assert.match(await chat('Corrija o valor da compra Mototáxi Centro para 12'),/Confirma/);
ctxLedger.userId='outro';const changedAccount=await chat('confirmar');assert.doesNotMatch(changedAccount,/Gasto corrigido/);assert.equal(cc.valor,9);assert.equal(persisted.length,6);ctxLedger.userId='qa';
assert.match(await chat('Me mostre a compra Mototáxi Centro'),/9[,.]00/);
assert.match(await chat('Na verdade foi R$ 9,50'),/9[,.]00 → .*9[,.]50/);
assert.match(await chat('confirmar'),/Gasto corrigido/);assert.equal(cc.valor,9.5);assert.equal(persisted.length,7);
assert.equal(persisted.every(x=>x.owner==='qa'&&x.collection==='movements'),true);
console.log('Natural correction: shared editor and writer, amounts, validated category hierarchy, real dates, methods, explicit confirmation, linked/receipt restrictions, ambiguity, stale account and records.');
assert.match(await chat('Corrija a categoria do gasto Mototáxi Centro para manutenção'),/Qual classificação/);
assert.match(await chat('cancelar'),/Nenhum registro/);
assert.match(await chat('Corrija a data do lançamento do gasto Mototáxi Centro para 01/01/2027'),/futuro/);
assert.equal(cc.data,'2026-12-20');
assert.match(await chat('Corrija a data de pagamento do gasto Mototáxi Centro para 01/01'),/DD\/MM\/AAAA/);
assert.match(await chat('cancelar'),/Nenhum registro/);
assert.equal(persisted.length,7);

// Conservative cleanup: keep the effective selector, route old correction links
// to the current ledger, and never reuse a confirmation after clearing the chat.
assert.equal([...html.matchAll(/function selectGastoCardType\(/g)].length,1);
assert.doesNotMatch(html,/\brenderGastoCorrection\s*\(/);
assert.doesNotMatch(html,/\bfunction (?:renderAlicerceSplash|renderCartoesActionsOutside)\s*\(/);
newContext.go('gastoCorrection',{month:12,year:2026,movementId:'expense-1',gastosView:'cardHistory'});
assert.equal(newStore.screen,'gastos');
assert.equal(newStore.screenData.gastosView,'month');
assert.equal(newStore.screenData.month,12);
assert.equal(newStore.screenData.movementId,'expense-1');

const selectorStart=html.indexOf('function selectGastoCardType(');
const selectorEnd=html.indexOf('function selectGastoInstallment(',selectorStart);
const fields=Object.fromEntries(['gasto-card-credit','gasto-card-debit','gasto-credit-installments','ag-installments'].map(id=>[id,{style:{},value:'3'}]));
const selectorStore={screenData:{installments:3,installment:true}};
let impacts=0;
const selectorContext=vm.createContext({Store:selectorStore,document:{getElementById:id=>fields[id]},alicercePurchaseImpactUpdate(){impacts++;}});
vm.runInContext(html.slice(selectorStart,selectorEnd),selectorContext);
selectorContext.selectGastoCardType('credito');
assert.equal(selectorStore.screenData.installments,3);
assert.equal(fields['gasto-credit-installments'].style.display,'block');
selectorContext.selectGastoCardType('debito');
assert.equal(selectorStore.screenData.installments,1);
assert.equal(selectorStore.screenData.installment,false);
assert.equal(fields['ag-installments'].value,'1');
assert.equal(fields['gasto-credit-installments'].style.display,'none');
assert.equal(impacts,2);
selectorContext.selectGastoCardType('invalid');
assert.equal(impacts,2);

const clearStart=html.indexOf('AlicerceIA.limparConversa=function(){');
const clearEnd=html.indexOf('\n};',clearStart)+3;
const transient=['_recordContext','_planningTurn','_billReview','_pendingPaymentCheck','_paymentReview','_pendingDebtDraft','_pendingAppointmentDraft','_pendingExpenseEdit','_pendingIntentLaunch','_spendingConversation'];
const clearAssistant={_messages:[{text:'Confirma?'}],_documentDraftV2:{id:'receipt-draft'},pararAudio(){}};
for(const key of transient)clearAssistant[key]={stage:'confirm',owner:'qa'};
const savedStore={userId:'qa',lang:'pt',movements:[{id:'saved',valor:100,status:'pendente'}],save(){throw new Error('Clearing chat must not persist financial changes');}};
const savedSnapshot=JSON.stringify(savedStore.movements);
let confirmClear=false,clearRenders=0,clearToasts=0;
const clearContext=vm.createContext({AlicerceIA:clearAssistant,Store:savedStore,window:{confirm:()=>confirmClear,localStorage:{getItem:()=>null}},console,render(){clearRenders++;},showToast(){clearToasts++;}});
vm.runInContext(html.slice(clearStart,clearEnd),clearContext);
clearAssistant.limparConversa();
assert.ok(clearAssistant._documentDraftV2);
assert.ok(clearAssistant._recordContext);
assert.equal(clearRenders,0);
confirmClear=true;
clearAssistant.limparConversa();
for(const key of transient)assert.equal(clearAssistant[key],null,key);
assert.equal(clearAssistant._documentDraftV2,null);
assert.equal(clearAssistant._messages.length,0);
assert.equal(JSON.stringify(savedStore.movements),savedSnapshot);
assert.equal(clearRenders,1);
assert.equal(clearToasts,1);
console.log('Safe cleanup: legacy correction route, one active card selector, cancelled draft preservation, full transient confirmation reset, saved records intact.');
