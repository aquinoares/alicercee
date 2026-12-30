import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const win={};win.window=win;
for(const name of ['alicerce-finance-v2','detalhes'])vm.runInNewContext(readFileSync(new URL('../assets/'+name+'.js',import.meta.url),'utf8'),win);
const api=win.AlicerceDetalhes,day='2026-12-30';
const base={tipo:'despesa',data:'2026-12-01',status:'pago',valor:50,descricao:'Mercado',subcategoria:'mercado'};
test('Compra ambígua, escolha explícita e isolamento',()=>{
 const s={userId:'a',movements:[{...base,id:1},{...base,id:2,userId:'b'},{...base,id:3,descricao:'Leite que faltou na feira de casa',spendingContext:{area:'Casa'}}]};
 const rows=api.report(s,day);assert.equal(rows.length,2);assert.equal(rows[0].reason,'');assert.equal(rows[1].reason,'Faltou na feira');
 assert.match(api.answer(s,day,'Quanto gastei com o que faltou na feira?'),/50,00/);
 assert.match(api.answer(s,day,'Lista da próxima feira'),/Leite/);
 assert.equal(api.answer(s,day,'Paguei aluguel hoje'),null);
 assert.match(api.panel(s,day),/A classificar/);
});
test('Pagamento parcial herda contexto sem somar duas vezes',()=>{
 const s={userId:'a',commitments:[{...base,id:'r',tipo:'conta',descricao:'Aluguel',status:'pendente',valor:800}],movements:[{...base,id:'p',commitmentId:'r',valor:300}]};
 const rows=api.report(s,day);assert.equal(rows.length,2);assert.equal(rows.reduce((n,x)=>n+x.amountCents,0),80000);
 assert.ok(rows.every(x=>x.area==='Casa'&&x.cycle==='Fixa mensal'));
 assert.match(api.answer(s,day,'Quanto gastei em casa?'),/300,00.*500,00/);
 s.movements[0].valor=800;assert.equal(api.report(s,day).length,1);
});
test('Histórico sugere contexto, sem alterar o cadastro ou inventar o motivo',()=>{
 const s={userId:'a',movements:['09','10','11','12'].map((m,i)=>({...base,data:'2026-'+m+'-01',id:i+1,spendingContext:i<3?{area:'Família'}:{}}))};
 const before=JSON.stringify(s),[r]=api.report(s,day);
 assert.equal(r.area,'Família');assert.equal(r.reason,'');assert.ok(r.suggested.includes('area'));assert.equal(JSON.stringify(s),before);
});
test('Cartão mostra só a parcela do mês e escapa a descrição',()=>{
 const s={userId:'a',installments:['11','12'].map((m,i)=>({...base,tipo:'cartao',id:i+1,compraId:'c',descricao:'<abc>',parcelas:2,parcelaAtual:i+1,data:'2026-'+m+'-10'}))};
 assert.equal(api.report(s,day).length,1);assert.doesNotMatch(api.panel(s,day),/<abc>/);
});