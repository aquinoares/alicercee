import { readAlicerceSource } from './source-fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const load=name=>readFileSync(new URL('../assets/'+name,import.meta.url),'utf8');
const scope={};scope.window=scope;
vm.runInNewContext(load('alicerce-finance-v2.js'),scope);
vm.runInNewContext(load('alicerce-gastos-editor.js'),scope);
vm.runInNewContext(load('alicia-edicao-chat.js'),scope);
const editor=scope.AlicerceEdicaoChat,F=scope.AlicerceFinanceV2;
const today='2026-12-22';
const valid=(c,s)=>c==='outros'&&s==='nao_identificado'||c==='familia'&&s==='pais';
const original={id:'gasto',userId:'a',tipo:'despesa',status:'pago',paymentStatus:'pago',valor:50,forma:'pix',data:'2026-11-23',dataPagamento:'2026-11-23',categoria:'familia',subcategoria:'pais',descricao:'Ajuda familiar'};
const storeFor=(row={...original})=>({userId:'a',movements:[row],installments:[],commitments:[],loans:[],cards:[]});
const plan=(s,d,card=false)=>editor.plan(s,d,valid,today,()=>false,card);

test('interpreta pagamento, valor e data usando a mesma validação do editor de Gastos, sem editar o original',()=>{
  const s=storeFor(),row=s.movements[0],draft=editor.start(s,row);
  Object.assign(draft.next,editor.changes('Foi ontem, em dinheiro, valor R$ 42,50, mas lancei no Pix',()=> '2026-11-22'));
  const checked=plan(s,draft);
  assert.equal(checked.ok,true);
  assert.equal(checked.record,row);
  assert.equal(checked.patch.valor,42.50);
  assert.equal(checked.patch.data,'2026-11-22');
  assert.equal(checked.patch.dataPagamento,'2026-11-22');
  assert.equal(checked.patch.forma,'dinheiro');
  assert.equal(Object.hasOwn(checked.patch,'categoria'),false);
  assert.deepEqual(row,original);
  const changed={...row,...checked.patch};
  assert.equal(F.cash({...s,movements:[changed]},today).outCents,4250);
  assert.equal(F.cash({...s,movements:[changed]},today,'2026-11-22').outCents,4250);
});

test('rejeita mudança de conta, correção desatualizada, IDs duplicados e vínculos em ambos os sentidos',()=>{
  const s=storeFor(),row=s.movements[0],d=editor.start(s,row);d.next.method='dinheiro';
  assert.equal(plan({...s,userId:'b'},d).ok,false);
  assert.equal(plan({...s,movements:[{...row,valor:60}]},d).ok,false);
  assert.equal(plan({...s,movements:[{...row,descricao:'Alterada'}]},d).ok,false);
  assert.equal(plan({...s,installments:[{id:'p',cashMovementId:'gasto'}]},d).ok,false);
  assert.equal(plan({...s,movements:[row,{...row}]},d).ok,false);
  assert.equal(editor.start(s,{...row}),null);
  const linked=storeFor({...row,commitmentId:'conta'});assert.equal(editor.start(linked,linked.movements[0]),null);
  assert.equal(plan(s,{...d,next:{...d.next,date:'2026-02-30'}}).ok,false);
  assert.equal(plan(s,{...d,next:{...d.next,date:'2027-01-02'}}).ok,false);
  assert.equal(plan(s,{...d,next:{...d.next,amount:1000001}}).ok,false);
  assert.ok(editor.changes('Foi no cartão, mas lancei no Pix',()=> '').error);
  const conflicting=storeFor({...row,paymentMethod:'dinheiro'});
  assert.equal(editor.start(conflicting,conflicting.movements[0]),null);
  const invalid=storeFor({...row,data:'2026-02-30',dataPagamento:''});
  assert.equal(plan(invalid,editor.start(invalid,invalid.movements[0]),true).ok,false);
  const paidDebt=storeFor({...row,dataVencimento:'2026-11-23',naturezaFinanceira:'divida'});
  assert.equal(plan(paidDebt,editor.start(paidDebt,paidDebt.movements[0]),true).ok,false);
});

test('bloqueia total e data de nota com itens, data de pagamento separada e status inconsistente',()=>{
  const s=storeFor({...original,analysis:{items:[{name:'Produto'}]}});
  const d=editor.start(s,s.movements[0]);d.next.amount=51;
  assert.equal(plan(s,d).ok,false);
  d.next.amount=50;d.next.date='2026-11-22';
  assert.equal(plan(s,d).ok,false);
  const separate=storeFor({...original,dataPagamento:'2026-11-24'});
  const ds=editor.start(separate,separate.movements[0]);ds.next.date='2026-11-22';
  assert.equal(plan(separate,ds).ok,false);
  const inconsistent=storeFor({...original,paymentStatus:'pendente'});
  assert.equal(editor.start(inconsistent,inconsistent.movements[0]),null);
});

const html=readAlicerceSource();
function harness(row={...original},cards=[{id:'n',nome:'Banco A'},{id:'b',nome:'Banco B',fechamento:20,vencimento:10}]){
  const store={...storeFor(row),cards,_uid:()=> 'token',saves:0,
    addInstallment(i){this.installments.push(i);return i;},save(){this.saves++;}};
  const responses=[],writes=[];
  const assistant={_resetUser(){},_norm:s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim(),
    _responderNoChat(t){responses.push(t);},_entenderMovimentacao(){return null;},_extractExpenseDate:()=> '2026-11-22'};
  const ctx={AlicerceIA:assistant,window:scope,Store:store,fmtMoney:String,formatDateBR:String,
    alicerClassificationPairIsValid:valid,alicerceDocumentoOCRSuspeito:()=>false,Clock:{today:()=>today},
    Repository:{set(owner,key,rows){writes.push({owner,key,rows:JSON.parse(JSON.stringify(rows))});return Promise.resolve({ok:true});}},showToast(){}};
  vm.runInNewContext(readFileSync(new URL('../assets/alicia-expense-chat-controller.js',import.meta.url),'utf8')+'\nalicerceInstallExpenseChatController(AlicerceIA);',ctx);
  vm.runInNewContext(html.slice(html.indexOf('function alicercePersistirGastoV3('),html.indexOf('function alicerceSalvarGastoV3(')),ctx);
  vm.runInNewContext(html.slice(html.indexOf('function vencimentoCompraCartao'),html.indexOf('function salvarGastoCreditoCartao')),ctx);
  return {store,assistant,responses,writes,row};
}

test('correção natural aplica somente uma vez pelo gravador comum, depois de confirmação',()=>{
  const h=harness();
  assert.ok(h.assistant._tratarEdicao('Foi ontem, em dinheiro, valor R$ 42,50',h.row));
  assert.equal(h.row.valor,50);assert.equal(h.writes.length,0);
  h.assistant.confirmarEdicao('token');h.assistant.confirmarEdicao('token');
  assert.equal(h.row.valor,42.50);assert.equal(h.row.forma,'dinheiro');assert.equal(h.row.dataPagamento,'2026-11-22');
  assert.equal(h.store.movements.length,1);assert.equal(h.writes.length,1);assert.equal(h.writes[0].owner,'a');
  assert.equal(h.row.categoria,'familia');
});

test('corrige Pix para cartão próprio só após escolher, confirmar e validar o estado financeiro',()=>{
  for(const type of ['credito','debito']){
    const h=harness({...original,descricao:'Assinatura GPT',paymentMethod:'pix',pagamento:'pix'});
    assert.ok(h.assistant._tratarEdicao('opa, foi no cartao',h.row));
    h.assistant._tratarEdicao('2');h.assistant._tratarEdicao(type);
    assert.equal(h.store.movements[0].forma,'pix');
    h.assistant.confirmarEdicao('token');h.assistant.confirmarEdicao('token');
    assert.equal(h.store.movements.length+h.store.installments.length,1);
    const corrected=(type==='credito'?h.store.installments:h.store.movements)[0];
    assert.equal(corrected.cardId,'b');assert.equal(corrected.valor,50);assert.equal(corrected.dataCompra||corrected.data,h.row.data);
    if(type==='credito'){
      assert.equal(corrected.data,'2027-01-10');
      assert.equal(corrected.status,'pendente');assert.equal(corrected.paymentStatus,'pendente');assert.equal(corrected.dataPagamento,'');
      assert.equal(F.status(corrected),'pendente');
    }else{
      assert.equal(corrected.forma,'cartao');assert.equal(corrected.pagamento,'');assert.equal(h.writes.length,1);
    }
  }
});

test('não remove original se fatura já existe ou o cartão mudou durante a conferência',()=>{
  for(const scenario of ['duplicate','cardChanged','staleExpense']){
    const h=harness();
    h.assistant._tratarEdicao('opa, foi no cartao',h.row);h.assistant._tratarEdicao('2');h.assistant._tratarEdicao('credito');
    if(scenario==='duplicate')h.store.installments.push({id:'correcao-gasto',compraId:'correcao-gasto'});
    if(scenario==='cardChanged')h.store.cards[1].vencimento=11;
    if(scenario==='staleExpense')h.row.valor=60;
    h.assistant.confirmarEdicao('token');
    assert.equal(h.store.movements.length,1);assert.equal(h.store.movements[0].forma,'pix');
    assert.equal(h.store.installments.length,scenario==='duplicate'?1:0);assert.equal(h.writes.length,0);
  }
});

test('não usa cartão de outra conta nem converte documento com produtos para fatura',()=>{
  const foreign=harness({...original},[{id:'x',nome:'Outro',userId:'b'}]);
  foreign.assistant._tratarEdicao('foi no cartao',foreign.row);
  assert.equal(foreign.assistant._pendingExpenseEdit,null);
  const receipt=harness({...original,analysis:{items:[{name:'Produto'}]}});
  receipt.assistant._tratarEdicao('foi no cartao',receipt.row);receipt.assistant._tratarEdicao('2');
  receipt.assistant._tratarEdicao('credito');receipt.assistant.confirmarEdicao('token');
  assert.equal(receipt.store.movements.length,1);assert.equal(receipt.store.installments.length,0);
  assert.equal(receipt.writes.length,0);
});

test('localiza e prepara correção de despesa antiga sem categoria; não seleciona registros de outra conta',()=>{
  const row={id:'padaria',tipo:'despesa',status:'pago',valor:50,forma:'pix',data:'2026-11-22',descricao:'Padaria Central'};
  const h=harness(row);
  vm.runInNewContext(html.slice(html.indexOf('AlicerceIA._entenderMovimentacao=function'),html.indexOf('AlicerceIA._responderNoChat=function')),{Store:h.store,AlicerceIA:h.assistant,fmtMoney:String,formatDateBR:String});
  h.store.movements.push({...row,id:'other',userId:'other'});
  const message='Corrige o gasto da Padaria Central. Foi em dinheiro, mas lancei no Pix';
  const found=h.assistant._entenderMovimentacao(message);
  assert.equal(found.movementId,row.id);
  assert.equal(h.assistant._tratarEdicao(message,row),true);
  assert.equal(h.assistant._pendingExpenseEdit.token,'token');
  assert.equal(row.forma,'pix');
  const ctx={Store:h.store,AlicerceIA:h.assistant,esc:String};
  vm.runInNewContext(html.slice(html.indexOf('function renderConferenciaEdicao('),html.indexOf('function renderAcaoDaConversa(')),ctx);
  assert.match(ctx.renderConferenciaEdicao('token'),/Confirmar correção/);
  assert.equal(ctx.renderConferenciaEdicao('old'),'');
  h.store.userId='other';assert.equal(ctx.renderConferenciaEdicao('token'),'');
});
