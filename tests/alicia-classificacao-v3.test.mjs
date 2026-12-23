import { readAlicerceSource } from './source-fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import '../assets/alicerce-gastos-editor.js';
import '../assets/alicerce-classification-rules.js';
import '../assets/alicerce-category-catalog.js';
import '../assets/alicerce-finance-v2.js';
import '../assets/alicerce-documents-v2.js';

const html=readAlicerceSource();
const extract=(start,end)=>{
  const i=html.indexOf(start),j=html.indexOf(end,i+start.length);
  assert.ok(i>=0&&j>i, start);
  return html.slice(i,j);
};
function runtime(){
  const Store={userId:'qa',learning:{},movements:[],commitments:[],save(){},_uid:()=>Math.random().toString(36)};
  const window={AlicerceCategoryCatalog:globalThis.AlicerceCategoryCatalog,AlicerceGastosEditor:globalThis.AlicerceGastosEditor,AlicerceRulesV2:globalThis.AlicerceRulesV2,AlicerceFinanceV2:globalThis.AlicerceFinanceV2,AlicerceDocumentsV2:globalThis.AlicerceDocumentsV2};
  const ctx=vm.createContext({window,Store,t:x=>x,document:{getElementById:()=>null},render(){},showToast(){},AlicerceIA:{_validarQRNfce:()=>null,_enqueueDocumentoV2(d){this.draft=d;return true;},_scrollReviewV2(){},_messages:[]}});
  vm.runInContext(extract('const ALICERCE_CATEGORIES = window.','/* =============================================================\n   SECTION 10: SECURITY'),ctx);
  vm.runInContext(extract('function alicerceDocumentoOCRSuspeito(','/* ALICERCE_GASTOS_STATUS_V1'),ctx);
  vm.runInContext('Object.assign(Store,({'+extract('  learnCorrection(estab,cat,sub,item){','\n};\n')+'}));',ctx);
  vm.runInContext('globalThis.api={ALICERCE_CATEGORIES,ALICERCE_MERCHANT_ALIASES,Interpreter,alicerClassificationPairIsValid,alicerClassificarDespesaV3,alicerClassificarCompromisso};',ctx);
  return {ctx,Store,window,...ctx.api};
}
const pair=x=>x?[x.category,x.subcategory]:null;
test('classificador compartilhado respeita catálogo de produção e português cotidiano',()=>{
  const {alicerClassificarDespesaV3: classify,alicerClassificationPairIsValid:valid}=runtime();
  for(const [item,merchant,context,c,s] of [
    ['mototaxi','','','transporte','mototaxi'],['moto táxi','','','transporte','mototaxi'],
    ['MP * XeroxIdAbob','','','servicos','impressao_copias'],['','MP * XeroxIdAbob','','servicos','impressao_copias'],
    ['Ajuda para minha mãe','','','familia','pais'],['Ajuda para meu irmão','','','familia','irmaos'],
    ['ChatGPT','','trabalho','trabalho','software_assinaturas'],['ChatGPT','','','servicos','assinaturas_digitais'],
    ['Compra','Uber Eats','','comida','delivery'],['Compra','Uber','','transporte','uber'],
    ['Corrida 99 Taxi','','','transporte','99'],['Corte de cabelo','','','beleza','cabelo'],
    ['Manicure','','','beleza','unhas'],['Barbearia','','','beleza','barbearia'],
    ['Recarga de celular','','','moradia','telefone'],['Conta de aluguel','','','moradia','aluguel'],
    ['Pagamento: Aluguel','','','moradia','aluguel']
  ]){
    const found=classify({item,merchant,context});
    assert.deepEqual(pair(found),[c,s],item+' '+merchant+' '+context);
    assert.equal(valid(found.category,found.subcategory),true);
  }
  for(const [item,merchant] of [['Mãe',''],['Milagres, BA',''],['Compra','Milagres, BA'],['Compra','Shopee'],['Pagamento Pix','Pessoa desconhecida'],['Empréstimo para minha mãe','']]){
    assert.equal(classify({item,merchant}),null,item+' '+merchant);
  }
});
test('correção permanece isolada por comerciante e item, e não aprende compra genérica',()=>{
  const {Store,alicerClassificarDespesaV3:classify}=runtime();
  assert.equal(Store.learnCorrection('Loja','comida','mercado','Compra no débito'),false);
  assert.equal(Store.learnCorrection('Loja','outros','nao_identificado','Shampoo'),false);
  Store.learning['loja::compra']={categoria:'comida',subcategoria:'mercado'};
  assert.equal(classify({item:'compra',merchant:'Loja'}),null);
  assert.equal(Store.learnCorrection('Carrefour Express','comida','mercado','Shampoo'),true);
  assert.deepEqual(pair(classify({item:'Shampoo',merchant:'Carrefour'})),['comida','mercado']);
  assert.deepEqual(pair(classify({item:'Detergente',merchant:'Carrefour'})),['casa_dia_a_dia','produtos_limpeza']);
  assert.deepEqual(pair(classify({item:'Shampoo',merchant:'Outra loja'})),['beleza','cosmeticos']);
});
test('extrato de Uber, mototáxi e alimentação soma apenas o par solicitado',()=>{
  const {ctx}=runtime();
  vm.runInContext('globalThis.query=({'+extract('  _matchedRows:function(question,rows){','  responder:function(question){')+'});',ctx);
  ctx.query._norm=globalThis.AlicerceRulesV2?x=>String(x||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''):null;
  const rows=[{categoria:'transporte',subcategoria:'uber',valor:10},{categoria:'transporte',subcategoria:'mototaxi',valor:7},{categoria:'transporte',subcategoria:'combustivel',valor:60},{categoria:'comida',subcategoria:'delivery',descricao:'Uber Eats',valor:20}];
  const sum=q=>ctx.query._matchedRows(q,rows).reduce((n,r)=>n+r.valor,0);
  assert.equal(sum('Quanto gastei com Uber?'),10);
  assert.equal(sum('Quanto gastei de mototáxi?'),7);
  assert.equal(sum('Quanto gastei com Uber Eats?'),20);
  assert.equal(sum('Quanto gastei com transporte?'),77);
});
test('compromisso sem finalidade fica a classificar e não altera valor, data ou pagamento',()=>{
  const {alicerClassificarCompromisso,alicerClassificationPairIsValid:valid,window,ctx,Store}=runtime();
  const row={id:'a',tipo:'compromisso',descricao:'Mãe',valor:366.67,data:'2026-12-20',status:'pendente'};
  const before={...row};
  alicerClassificarCompromisso(row);
  for(const key of Object.keys(before))assert.equal(row[key],before[key]);
  assert.equal(row.subcategoria,'nao_identificado');
  assert.equal(window.AlicerceGastosEditor.review({...row,obligationSource:'commitment'},valid).label,'A classificar');
  const rent=alicerClassificarCompromisso({...before,descricao:'Aluguel'});
  assert.equal(rent.categoria,'moradia');assert.equal(rent.subcategoria,'aluguel');
  Store.commitments=[row];
  vm.runInContext(extract('function alicerceCompromissoCategoriaRecord(','function changeGastosWorkspace('),ctx);
  const btn={dataset:{id:'a',owner:'qa',oldCat:'outros',oldSub:'nao_identificado'},closest:()=>({querySelector:s=>({value:s==='.ag-edit-cat'?'familia':'pais'})})};
  ctx.alicerceSalvarCategoriaCompromisso(btn);
  assert.equal(row.categoria,'familia');assert.equal(row.subcategoria,'pais');
  for(const key of Object.keys(before))assert.equal(row[key],before[key]);
  assert.equal(ctx.alicerceCompromissoCategoriaRecord('a','other'),null);
  Store.movements=[{commitmentId:'a'}];
  assert.equal(ctx.alicerceCompromissoCategoriaRecord('a','qa'),null);
});
test('revisão do mototáxi sugere uma classificação realmente salvável',()=>{
  const {window,alicerClassificationPairIsValid:valid}=runtime();
  const row={tipo:'despesa',descricao:'mototaxi',categoria:'transporte',subcategoria:'uber',status:'pago',dataPagamento:'2026-12-21'};
  const review=window.AlicerceGastosEditor.review(row,valid);
  assert.equal(review.label,'Sugestão de categoria');
  assert.equal(valid(review.suggestion.c,review.suggestion.s),true);
});
test('OCR usa o mesmo motor para comprovante de débito e recusa recebimento',()=>{
  const {ctx}=runtime();
  vm.runInContext(extract('AlicerceIA._mostrarDocumentoV2=function','AlicerceIA._mostrarLeituraDocumento=function'),ctx);
  const raw='COMPROVANTE DE VENDA\nVIA CLIENTE\nCARTÃO DE DÉBITO\nEstabelecimento: MP * Xerox Exemplo\nValor: R$ 4,50\nData: 21/12/2026\nTransação aprovada';
  assert.equal(ctx.AlicerceIA._mostrarDocumentoV2(raw,''),true);
  const d=ctx.AlicerceIA.draft;
  assert.equal(d.category,'servicos');assert.equal(d.subcategory,'impressao_copias');
  assert.equal(d.amountCents,450);assert.equal(d.date,'2026-12-21');assert.equal(d.paymentSuggested,true);
  ctx.AlicerceIA.draft=null;ctx.AlicerceIA._documentNoticeV2=()=>{};
  assert.equal(ctx.AlicerceIA._mostrarDocumentoV2(raw.replace('aprovada','recusada'),''),true);
  assert.equal(ctx.AlicerceIA.draft,null);
});
const walletLocationFixture=(header='Milagres, BA',total='23.00')=>'R$ 23.00\n'+header+'\n12/20/26, 12:21PM\nEstado: Aprovado\nBanco Mastercard Débito\nTotal R$ '+total;
test('cidade de um comprovante Wallet fica separada, inclusive com vendedor e OCR quebrado',()=>{
  const D=globalThis.AlicerceDocumentsV2;
  const city=D.parse(walletLocationFixture());
  assert.deepEqual([city.merchant,city.location,city.category,city.amountCents,city.date,city.state],['','Milagres, BA','',2300,'2026-12-20','completed']);
  for(const header of ['MP * Xerox, Milagres, BA','MP * Xerox,\nMilagres, BA','MP * Xerox, Milagres - BA']){
    const doc=D.parse(walletLocationFixture(header));
    assert.equal(doc.merchant,'MP * Xerox');assert.equal(doc.location,'Milagres, BA');
  }
  assert.equal(D.parse(walletLocationFixture('Milagres, BA','24.00')).conflict,true);
  assert.equal(D.parse(walletLocationFixture('Milagres, BA','24.00')).amountCents,null);
  const slip='COMPROVANTE DE VENDA\nCARTÃO DE DÉBITO\nEstabelecimento: Milagres, BA\nValor: R$ 23,00\nData: 20/12/2026\nTransação aprovada';
  assert.equal(D.parse(slip).location,'Milagres, BA');assert.equal(D.parse(slip).merchant,'');
  const marketplace=D.parse(slip.replace('Milagres, BA','Mercado Livre, Milagres, BA'));
  assert.equal(marketplace.merchant,'Mercado Livre');assert.equal(marketplace.category,'');
});
test('salvar comprovante da cidade sem vendedor não inventa compra nem altera quitação',()=>{
  const {ctx,Store}=runtime();
  vm.runInContext(extract('AlicerceIA._mostrarDocumentoV2=function','AlicerceIA._mostrarLeituraDocumento=function'),ctx);
  vm.runInContext(extract('AlicerceIA.confirmacaoDireta=function','AlicerceIA.reclassificarDocumentoV2=function'),ctx);
  vm.runInContext(extract('AlicerceIA.salvarDocumentoV2=function','AlicerceIA._responderOcrIndeterminado=function'),ctx);
  ctx.Clock={today:()=> '2026-12-22'};ctx.esc=x=>String(x);ctx.fmtMoney=x=>'R$ '+x;ctx.fmtDate=x=>x;
  Store.addMovement=m=>{Store.movements.push(m);return {...m,id:'new'};};
  ctx.AlicerceIA._documentNoticeV2=()=>{};ctx.AlicerceIA._nextDocumentoV2=()=>{ctx.AlicerceIA._documentDraftV2=null;};
  ctx.AlicerceIA._mostrarDocumentoV2(walletLocationFixture(),'');
  const draft=ctx.AlicerceIA.draft;
  ctx.AlicerceIA._documentDraftV2=draft;
  const rendered=ctx.AlicerceIA.renderDocumentoV2();
  assert.match(rendered,/Localização do pagamento/);assert.match(rendered,/Milagres, BA/);assert.match(rendered,/Compra no débito/);
  const inputs={'ocr-v2-amount':{value:'23.00'},'ocr-v2-date':{value:'2026-12-20'},'ocr-v2-description':{value:'Compra no débito'},'ocr-v2-merchant':{value:''},'ocr-v2-location':{value:'Milagres, BA'},'ocr-v2-category':{value:'outros'},'ocr-v2-subcategory':{value:'nao_identificado'},'ocr-v2-confirm':{checked:true}};
  ctx.document.getElementById=id=>inputs[id]||null;
  ctx.AlicerceIA.salvarDocumentoV2({disabled:false});
  assert.equal(Store.movements.length,1);const row=Store.movements[0];
  assert.deepEqual([row.descricao,row.estabelecimento,row.documentLocation,row.categoria,row.subcategoria,row.valor,row.status,row.dataPagamento,row.forma],['Compra no débito','','Milagres, BA','outros','nao_identificado',23,'pago','2026-12-20','debito']);
});
test('correção da cidade antiga exige registro próprio e só modifica metadados',()=>{
  const {Store,window,alicerClassificationPairIsValid:valid}=runtime(),E=window.AlicerceGastosEditor,F=window.AlicerceFinanceV2;
  const row={id:'old',userId:'qa',tipo:'despesa',descricao:'Milagres, BA',estabelecimento:'Milagres, BA',local:'Milagres, BA',categoria:'viagens',subcategoria:'alimentacao',forma:'debito',valor:23,data:'2026-12-20',dataPagamento:'2026-12-20',status:'pago',paymentStatus:'pago',classificationConfirmed:true,source:'ocr-v2'};
  Store.movements=[row];const before=F.month(Store,'2026-12','2026-12-22').paidCents;
  const req={id:'old',owner:'qa',signature:E.get(Store,'old').signature};
  assert.equal(E.repairLocation(Store,{...req,owner:'other'},valid).ok,false);
  const result=E.repairLocation(Store,req,valid);assert.equal(result.ok,true);
  assert.deepEqual(Object.keys(result.patch).filter(k=>['valor','status','paymentStatus','data','dataPagamento','forma'].includes(k)),[]);
  Object.assign(row,result.patch);
  assert.equal(row.documentLocation,'Milagres, BA');assert.equal(row.estabelecimento,'');assert.equal(row.descricao,'Compra no débito');assert.equal(row.categoria,'outros');
  assert.equal(F.month(Store,'2026-12','2026-12-22').paidCents,before);
  assert.equal(E.repairLocation(Store,req,valid).ok,false);
  assert.equal(E.review(row,valid).label,'A classificar');
});
test('confirma sugestão de categoria sem exigir nova data de pagamento ou gerar movimento',()=>{
  const {Store,window,alicerClassificationPairIsValid:valid}=runtime(),E=window.AlicerceGastosEditor;
  const r={id:'mototaxi',userId:'qa',tipo:'despesa',descricao:'mototaxi',categoria:'transporte',subcategoria:'uber',valor:7,forma:'pix',status:'pago',data:'2026-12-21'};
  Store.movements=[r];
  const req={id:r.id,owner:'qa',signature:E.get(Store,r.id).signature,category:'transporte',subcategory:'mototaxi'};
  assert.equal(E.confirmSuggestion(Store,{...req,subcategory:'99'},valid).ok,false);
  const plan=E.confirmSuggestion(Store,req,valid);assert.equal(plan.ok,true);
  Object.assign(r,plan.patch);
  assert.equal(r.subcategoria,'mototaxi');assert.equal(r.dataPagamento,undefined);assert.equal(r.status,'pago');assert.equal(Store.movements.length,1);
  assert.equal(E.review(r,valid).label,'Data de pagamento a conferir');
  assert.equal(E.review({...r,classificationConfirmed:false,dataPagamento:r.data},valid),null); // good deterministic evidence need not ask again
});
test('memória não aprende cidade nem histórico OCR antigo e reconhece apenas descritor confirmado',()=>{
  const {Store,alicerClassificarDespesaV3:classify}=runtime();
  assert.equal(Store.learnCorrection('Milagres, BA','viagens','alimentacao','Milagres, BA'),false);
  assert.equal(Store.learnCorrection('Lanchonete','comida','lanchonete','Milagres - BA'),false);
  Store.movements=Array.from({length:3},(_,i)=>({id:String(i),userId:'qa',tipo:'despesa',descricao:'Loja Exemplo',estabelecimento:'Loja Exemplo',categoria:'viagens',subcategoria:'alimentacao',source:'ocr-v2',classificationConfirmed:true,status:'pago'}));
  assert.equal(classify({item:'Loja Exemplo',merchant:'Loja Exemplo'}),null);
  assert.equal(Store.learnCorrection('Loja Exemplo','servicos','impressao_copias','Loja Exemplo'),true);
  assert.deepEqual(pair(classify({item:'',merchant:'Loja Exemplo'})),['servicos','impressao_copias']);
  assert.deepEqual(pair(classify({item:'Shampoo',merchant:'Loja Exemplo'})),['beleza','cosmeticos']);
  assert.equal(classify({item:'Café, BA',merchant:''}),null);
});
test('consulta de local usa cidade registrada e não categoria ou nome semelhante',()=>{
  const {ctx}=runtime();
  vm.runInContext(extract('AlicerceIA._knownLocationRows=function','AlicerceIA._detectRecurring=function'),ctx);
  ctx.AlicerceIA._norm=x=>String(x||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  const rows=[{documentLocation:'Milagres, BA',valor:23},{documentLocation:'Milagres, CE',valor:7},{local:'Milagres Comércio',valor:99},{categoria:'viagens',valor:13}];
  assert.equal(ctx.AlicerceIA._knownLocationRows('Quanto gastei em Milagres, BA?',rows).rows.reduce((n,r)=>n+r.valor,0),23);
  assert.equal(ctx.AlicerceIA._knownLocationRows('Quanto gastei em Milagres?',rows).locations.length,2);
  assert.equal(ctx.AlicerceIA._knownLocationRows('Quanto gastei com Uber em Milagres?',rows),null);
});
test('gasto manual reavalia as entradas no momento de salvar, evitando categoria de um texto anterior',async()=>{
  const {ctx,Store}=runtime();
  const fields={'gm-desc':{value:'Descrição não identificada'},'gm-val':{value:'23'},'gm-date':{value:'2026-12-20'},'gm-payment-status':{value:'pago'},'gm-method':{value:'debito'},'gm-due':{value:''},'gm-cat':{value:'viagens'},'gm-sub':{value:'alimentacao'},'gm-estab':{value:'Milagres, BA'},'gm-save':{disabled:false}};
  ctx.document.getElementById=id=>fields[id]||null;
  Store.screen='gastos';Store.addMovement=m=>(Store.movements.push(m),{...m,id:'manual'});ctx.Clock={today:()=> '2026-12-22'};
  ctx.fmtMoney=x=>'R$ '+x;ctx.today=()=> '2026-12-22';ctx.go=()=>{};
  vm.runInContext('var manualGastoClassificationTouched=false;'+extract('function gastoManualPaymentDetails(','function updateGastoManualPayment()')+extract('async function saveManualGasto(){','function renderAddEntrada(){'),ctx);
  await ctx.saveManualGasto();
  assert.equal(Store.movements.length,1);
  assert.equal(Store.movements[0].categoria,'outros');assert.equal(Store.movements[0].subcategoria,'nao_identificado');
  assert.equal(Store.movements[0].valor,23);assert.equal(Store.movements[0].dataPagamento,'2026-12-20');
  assert.equal(Store.movements[0].documentLocation,'Milagres, BA');assert.equal(Store.movements[0].estabelecimento,'');
});
test('1000 valores sintéticos em comprovantes com cidade não alteram centavos nem inventam estabelecimento',()=>{
  const D=globalThis.AlicerceDocumentsV2,fmt=c=>(c/100).toFixed(2);
  let seed=20261222;
  for(let i=0;i<1000;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const cents=1+seed%100000000,amount=fmt(cents);
    const raw=walletLocationFixture('Milagres, BA',amount).replace('R$ 23.00','R$ '+amount);
    const doc=D.parse(raw);
    assert.equal(doc.amountCents,cents);assert.equal(doc.location,'Milagres, BA');assert.equal(doc.merchant,'');assert.equal(doc.category,'');
  }
});

test('descritores bancários reconhecíveis sem confundir intermediário e bandeira com finalidade',()=>{
  const {alicerClassificarDespesaV3:classify,Store,alicerClassificationPairIsValid:valid}=runtime();
  for(const [name,c,s] of [
    ['UBER *TRIP','transporte','uber'],['99APP','transporte','99'],['99*FOOD','comida','delivery'],
    ['SUMUP*XEROXIDLABOB','servicos','impressao_copias'],['MP * MOTOTAX','transporte','mototaxi'],
    ['PAG*NETFLIX.COM','lazer','streaming'],['GOOGLE*YOUTUBE PREMIUM','lazer','streaming'],
    ['IFOOD * RESTAURANTE EXEMPLO','comida','delivery']
  ]){
    const hint=classify({item:'Compra no débito',merchant:name});
    assert.deepEqual(pair(hint),[c,s],name);assert.equal(valid(hint.category,hint.subcategory),true);
  }
  for(const name of ['MP','MERCADO PAGO','APPLE.COM/BILL','GOOGLE*PLAY','99PAY','IFOOD BENEFICIOS','SUMUP*LOJA EXEMPLO','Milagres, BA']){
    assert.equal(classify({item:'Compra no débito',merchant:name}),null,name);
  }
  assert.deepEqual(pair(classify({item:'Shampoo',merchant:'MP * Xerox Exemplo'})),['beleza','cosmeticos']);
  assert.equal(Store.learnCorrection('MERCADO PAGO','comida','mercado','Compras do mês'),false);
});
test('múltiplas finalidades ficam para decisão do usuário, sem classificar pela primeira palavra',()=>{
  const {window,Store,alicerClassificarDespesaV3:classify,alicerClassificationPairIsValid:valid}=runtime();
  const E=window.AlicerceGastosEditor;
  for(const item of ['Gasolina e lanche','Mototáxi + almoço','Aluguel; energia','Shampoo e arroz']){
    assert.equal(E.mixedPurpose(item),true,item);
    assert.equal(classify({item,merchant:'Loja Exemplo'}),null,item);
    assert.equal(Store.learnCorrection('Loja Exemplo','comida','mercado',item),false,item);
    const row={tipo:'despesa',descricao:item,categoria:'comida',subcategoria:'mercado',data:'2026-12-21',status:'pago',valor:25};
    const review=E.review(row,valid);assert.equal(review.kind,'mixed');assert.equal(review.suggestion,null);
  }
  assert.equal(E.mixedPurpose('Arroz e feijão'),false);
  assert.equal(E.mixedPurpose('Impressão e cópias'),false);
  assert.deepEqual(E.receiptPurposes([{name:'Arroz 1kg'},{name:'Shampoo 300ml'},{name:'Suco'},{name:'Gasolina',suggested:true}],valid),['comida','beleza']);
});
test('lote revisa somente gastos independentes, selecionados e atuais; nenhum valor ou data muda',()=>{
  const {Store,window,alicerClassificationPairIsValid:valid}=runtime(),E=window.AlicerceGastosEditor,F=window.AlicerceFinanceV2;
  const base={userId:'qa',tipo:'despesa',data:'2026-12-20',dataPagamento:'2026-12-20',status:'pago',paymentStatus:'pago',forma:'debito',valor:23};
  const city={...base,id:'city',descricao:'Milagres, BA',estabelecimento:'Milagres, BA',categoria:'viagens',subcategoria:'alimentacao'};
  const moto={...base,id:'moto',descricao:'MP * MOTOTAXI',categoria:'transporte',subcategoria:'uber',valor:7};
  const mixed={...base,id:'mixed',descricao:'Gasolina e lanche',categoria:'outros',subcategoria:'nao_identificado'};
  const linked={...moto,id:'linked',commitmentId:'d1'};
  const other={...moto,id:'other',userId:'other'};
  Store.movements=[city,moto,mixed,linked,other];
  const snapshot=JSON.stringify(Store.movements),before=F.month(Store,'2026-12','2026-12-22').paidCents;
  const candidates=E.batchPreview(Store,Store.movements.map(r=>r.id),valid,()=>false);
  assert.deepEqual(candidates.map(r=>r.kind),['location','category']);
  assert.equal(JSON.stringify(Store.movements),snapshot);
  const requests=candidates.map(r=>({...r.request,kind:r.kind}));
  assert.equal(E.batchPlan(Store,[requests[0],{...requests[1],subcategory:'99'}],valid).ok,false);
  assert.equal(E.batchPlan(Store,[requests[0],requests[0]],valid).ok,false);
  assert.equal(JSON.stringify(Store.movements),snapshot);
  moto.valor=8;
  assert.equal(E.batchPlan(Store,requests,valid).ok,false);
  assert.equal(city.categoria,'viagens');
  moto.valor=7;
  const plan=E.batchPlan(Store,requests,valid);assert.equal(plan.ok,true);
  for(const p of plan.plans)Object.assign(p.record,p.patch);
  assert.equal(city.documentLocation,'Milagres, BA');assert.equal(city.categoria,'outros');
  assert.equal(moto.subcategoria,'mototaxi');
  assert.equal(linked.subcategoria,'uber');assert.equal(other.subcategoria,'uber');assert.equal(mixed.categoria,'outros');
  assert.equal(F.month(Store,'2026-12','2026-12-22').paidCents,before);
  assert.equal(E.batchPlan(Store,requests,valid).ok,false);
});
test('confirmação visual de lote é explícita e não gera nova movimentação',()=>{
  const {ctx,Store,window}=runtime();
  const row={id:'qa-1',userId:'qa',tipo:'despesa',descricao:'UBER *TRIP',categoria:'outros',subcategoria:'nao_identificado',status:'pago',valor:19,data:'2026-12-20',dataPagamento:'2026-12-20'};
  Store.movements=[row];ctx.fmtMoney=n=>'R$ '+n;ctx.Interpreter=ctx.api.Interpreter;
  let writes=0;ctx.alicercePersistirGastoV3=()=>writes++;
  vm.runInContext(extract('function alicerceGastosLoteHTML(','function alicerceGastoEditorStatus('),ctx);
  const html=ctx.alicerceGastosLoteHTML([{...row,obligationSource:'movement'}],String,n=>'R$ '+n);
  assert.match(html,/Revisar sugestões do mês/);assert.match(html,/Aplicar selecionadas \(0\)/);assert.doesNotMatch(html,/type="checkbox"[^>]*\bchecked\b/);
  const candidate=window.AlicerceGastosEditor.batchPreview(Store,[row.id],ctx.api.alicerClassificationPairIsValid)[0];
  const panel={querySelectorAll:()=>[{dataset:{...candidate.request,kind:candidate.kind,cat:candidate.request.category,sub:candidate.request.subcategory}}],querySelector:()=>({textContent:''})};
  ctx.alicerceGastosLoteAplicar({closest:()=>panel,disabled:false});
  assert.equal(writes,1);assert.equal(Store.movements.length,1);assert.equal(row.subcategoria,'uber');assert.equal(row.valor,19);
});

test('decisão compartilhada prevalece sobre classificação antiga, inclusive quando não há evidência',()=>{
  const {ctx}=runtime();
  const apply=vm.runInContext('alicerAplicarClassificacaoCompartilhada',ctx);
  for(const input of [
    {item:'gasolina e lanche',merchant:''},
    {item:'Milagres, BA',merchant:''},
    {item:'Compra',merchant:'Shopee'}
  ]){
    const old={amount:23,categoria:'viagens',subcategoria:'alimentacao',confidence:'high',confidenceScore:0.99,confidence_score:0.99};
    assert.equal(apply(old,input),old);
    assert.equal(old.amount,23);
    assert.equal(old.categoria,'');
    assert.equal(old.subcategoria,'');
    assert.equal(old.confidence,'low');
    assert.equal(old.source,'unclassified');
    assert.equal(old.confidenceScore,undefined);
    assert.equal(old.confidence_score,undefined);
  }
  const draft=apply({amount:7,categoria:'transporte',subcategoria:'uber'},{item:'mototaxi',merchant:''});
  assert.equal(draft.categoria,'transporte');assert.equal(draft.subcategoria,'mototaxi');
  assert.equal(draft.amount,7);
  const chat=extract('if(ALICIA_KNOWLEDGE_CLASSIFIER_ENABLED&&!expenseCommand.familyCategory){','if(Store.userId!==actionOwner)return;');
  assert.match(chat,/alicerAplicarClassificacaoCompartilhada\(interpretation/);
  assert.match(chat,/else if\(!ALICIA_KNOWLEDGE_CLASSIFIER_ENABLED&&/);
  assert.match(html,/alicerAplicarClassificacaoCompartilhada\(result,\{item:item,merchant:local/);
});

test('benchmark bancário: sem produto identificado, não elevar a confiança; perfume tem subcategoria própria',()=>{
  const {ctx,Interpreter,alicerClassificarDespesaV3:classify}=runtime();
  ctx.Clock={now:()=>new Date('2026-12-23T12:00:00Z')};
  const bank=JSON.parse(fs.readFileSync(new URL('./fixtures/bank-description-benchmark-ptbr.json',import.meta.url),'utf8'));
  for(const example of bank){
    const actual=Interpreter.interpretLocal(example.text);
    for(const field of ['merchant','amount','item','categoria','subcategoria','confidence'])
      assert.equal(actual?.[field]??null,example[field],example.id+' '+field);
  }
  const benchmark=JSON.parse(fs.readFileSync(new URL('./fixtures/classification-benchmark-ptbr.json',import.meta.url),'utf8'));
  for(const example of benchmark){
    const actual=Interpreter.interpretLocal(example.text);
    assert.equal(actual?.categoria+'/'+actual?.subcategoria,example.categoria+'/'+example.subcategoria,example.id);
  }
  assert.equal(classify({item:'Compra',merchant:'iFood'}).confidence,'medium');
  assert.equal(classify({item:'mototaxi'}).confidence,'high');
});

test('falha de consulta fiscal preserva dados lidos, informa a origem e exige conferência',()=>{
  const {ctx,Store}=runtime();
  vm.runInContext(extract('AlicerceIA._mostrarDocumentoV2=function','AlicerceIA._mostrarLeituraDocumento=function'),ctx);
  vm.runInContext(extract('AlicerceIA.confirmacaoDireta=function','AlicerceIA.reclassificarDocumentoV2=function'),ctx);
  ctx.Clock={today:()=> '2026-12-23'};ctx.esc=String;ctx.fmtMoney=String;
  assert.equal(ctx.AlicerceIA._mostrarDocumentoV2('DANFE NFC-e Mercado\nTotal 22,50','',true),true);
  const d=ctx.AlicerceIA.draft;ctx.AlicerceIA._documentDraftV2=d;
  assert.equal(d.amountCents,2250);assert.equal(d.date,'');assert.equal(d.portalUnavailable,true);
  const view=ctx.AlicerceIA.renderDocumentoV2();
  assert.match(view,/Consulta à SEFAZ indisponível/);
  assert.match(view,/id="ocr-v2-confirm"/);
  assert.equal(Store.movements.length,0);
});
