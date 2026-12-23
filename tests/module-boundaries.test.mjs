import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const assets=['alicerce-gastos-page.js','alicerce-financial-vision.js','alicia-expense-chat-controller.js'];
const load=name=>readFileSync(new URL('../assets/'+name,import.meta.url),'utf8');
test('módulos clássicos carregam antes do script principal, sem antecipar a inicialização',()=>{
  const main=html.indexOf('<script>function formatDateBR');
  assert.ok(main>0);
  const ctx=vm.createContext({});
  for(const name of assets){
    const tag='<script src="assets/'+name+'"></script>';
    assert.equal(html.split(tag).length,2);
    assert.ok(html.indexOf(tag)<main);
    vm.runInContext(load(name),ctx,{filename:name});
  }
  const mainSource=html.slice(main+8,html.indexOf('</script>',main));
  assert.doesNotThrow(()=>new vm.Script(mainSource));
  for(const [symbol,installer] of [['renderGastos','alicerceInstallGastosEvents()'],['renderVisao','alicerceInstallVisionDashboard(AlicerceIA)'],['getVisaoFinanceira','alicerceInstallExpenseChatController(AlicerceIA)']]){
    assert.equal(typeof ctx[symbol],'function');
    assert.ok(!mainSource.includes('function '+symbol+'('));
    assert.ok(mainSource.includes(installer+';'));
  }
});
test('Gastos, Visão e Alícia compartilham o mesmo Store inicializado depois dos módulos',()=>{
  const events=[];const ctx=vm.createContext({events,document:{addEventListener:(name,fn)=>events.push([name,fn])},window:{addEventListener:(name,fn)=>events.push([name,fn])}});
  for(const name of assets)vm.runInContext(load(name),ctx);
  vm.runInContext(`
    const Store={userId:'owner',getMotorFinanceiro(){return {disponivel:321,saldoInformado:true,position:{monthlyCommitments:12345},compromissos:{cartao:60}}},getMonthlyProjection(){return {total:200}}};
    const Clock={now:()=>new Date('2026-12-22T12:00:00Z')};
    const AlicerceIA={};
    alicerceInstallExpenseChatController(AlicerceIA);
    alicerceInstallGastosEvents();
    alicerceInstallVisionDashboard(AlicerceIA);
    globalThis.result=getVisaoFinanceira();
    globalThis.api=[typeof AlicerceIA._tratarEdicao,typeof AlicerceIA.confirmarEdicao,typeof AlicerceIA.cancelarEdicao,typeof AlicerceIA.renderDashboard,typeof AlicerceIA.perguntarDashboard];
  `,ctx);
  assert.equal(ctx.result.disponivel,321);
  assert.equal(ctx.result.custosFixos,123.45);
  assert.equal(ctx.result.mesAtual,200);
  assert.deepEqual(Array.from(ctx.api),Array(5).fill('function'));
  assert.deepEqual(events.map(e=>e[0]),['visibilitychange','pageshow']);
});
