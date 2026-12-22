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
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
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
