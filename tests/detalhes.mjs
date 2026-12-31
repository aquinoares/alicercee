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
});test('Resumo e avançado usam o mesmo total, sem duplicar atrasos',()=>{
 const s={userId:'a',movements:[{...base,id:'a',valor:100},{...base,id:'b',valor:30,status:'pendente'},{...base,id:'c',valor:65,data:'2026-11-03'}]};
 const simple=api.panel(s,day);
 assert.equal(simple.match(/data-month=/g).length,6);
 for(const theme of ['azul','grafite','claro']){
  const html=api.panel(s,day,'2026-12','area',{advanced:true,theme,filter:'late'});
  assert.ok(html.includes('data-theme-ax="'+theme+'"'));
  assert.equal(html.match(/data-month=/g).length,12);
  assert.match(html,/130,00/);assert.match(html,/100% vs. nov/);
  assert.match(html,/77%/);assert.match(html,/97,50/);
  assert.equal(html.match(/data-open=/g).length,1);
 }
 assert.doesNotMatch(api.panel({userId:'a'},day),/NaN|Infinity/);
});
test('Abre lançamentos do grupo em janela independente e mantém descrição segura',()=>{
 const s={userId:'a',movements:[{...base,id:1,descricao:'<teste>'}]};
 win.Store=s;win.Clock={today:()=>day};
 let opened=false;const dialog={setAttribute(){},showModal(){opened=true}};
 win.document={createElement:()=>dialog};
 const box={contains:()=>true,append(){},dataset:{owner:'a',period:'2026-12',key:'area',filtered:'total'}};
 api.act({type:'click',target:{closest:()=>({dataset:{open:'0'},closest:()=>null})}},box);
 assert.ok(opened);assert.ok(dialog.innerHTML.includes('Ajustar contexto'));assert.doesNotMatch(dialog.innerHTML,/<teste>/);
});

test('Área escolhida prevalece e a Alícia distingue trabalho, casa e pessoal',()=>{
 const s={userId:'a',movements:[
  {...base,id:1,descricao:'Aluguel para trabalhar fora de casa',categoria:'moradia',valor:480},
  {...base,id:2,descricao:'Aluguel da casa',valor:850},
  {...base,id:3,descricao:'Almoço no trabalho',valor:23},
  {...base,id:4,descricao:'Compra no débito',categoria:'moradia',spendingContext:{area:'Pessoal',reason:'Higiene e cuidados pessoais'},valor:35},
  {...base,id:5,descricao:'Almoço fora de casa',categoria:'moradia',valor:19}
 ]};
 const rows=api.report(s,day);
 assert.equal(rows[0].area,'Trabalho');assert.equal(rows[0].reason,'Aluguel para trabalhar fora');
 assert.equal(rows[3].area,'Pessoal');assert.notEqual(rows[3].reason,'Conta da casa');assert.equal(rows[4].area,'');
 assert.match(api.answer(s,day,'Quanto gastei para trabalhar fora de casa?'),/503,00/);
 assert.match(api.answer(s,day,'Quanto gastei comigo?'),/35,00/);
 assert.match(api.answer(s,day,'Quanto gastei com a casa?'),/850,00/);
});
test('Parcelas de trabalho e dívida pessoal não entram em casa',()=>{
 const s={userId:'a',installments:[{...base,id:1,tipo:'cartao',compraId:'c',parcelas:2,parcelaAtual:1,status:'pendente',spendingContext:{area:'Trabalho',reason:'Uniforme ou EPI'}}],
 commitments:[{...base,id:2,tipo:'conta',status:'pendente',valor:121,spendingContext:{area:'Pessoal',reason:'Dívida pessoal'}}]};
 assert.match(api.answer(s,day,'Quais minhas dívidas pessoais?'),/121,00/);
 assert.match(api.answer(s,day,'Quanto devo de trabalho?'),/50,00/);
 assert.ok(api.report(s,day).every(x=>x.area!=='Casa'));
});
test('Campos adaptam motivos e preservam seleções antigas',()=>{
 const html=api.fields({spendingContext:{area:'Pessoal',reason:'Consumo cotidiano'}});
 assert.match(html,/Cabelo e estética/);assert.match(html,/Consumo cotidiano" selected/);
 assert.doesNotMatch(html,/Conta da casa/);
 const reason={value:'Conta da casa'},hint={};
 api.changeArea({value:'Trabalho',closest:()=>({querySelector:q=>q.includes('reason')?reason:hint,querySelectorAll:()=>[]})});
 assert.match(reason.innerHTML,/Transporte para o trabalho/);assert.doesNotMatch(reason.innerHTML,/Conta da casa/);
});
test('Pessoal hoje soma só pagamentos próprios e exibe categorias e detalhes',()=>{
 const item={...base,data:day,categoria:'comida',subcategoria:'bebidas',spendingContext:{area:'Pessoal'},descricao:'Edilson suco',valor:5};
 const s={userId:'a',movements:[{...item,id:1},{...item,id:2,descricao:'Propriá banho',categoria:'outros',subcategoria:'nao_identificado',valor:10},
 ...['Casa','Família','Trabalho','Ajuda a terceiros'].map((area,id)=>({...item,id:id+3,valor:100,spendingContext:{area}})),
 {...item,id:7,data:'2026-12-29'},{...item,id:8,descricao:'Corte de cabelo do meu filho',spendingContext:{}},
 {...item,id:9,status:'pendente'}]};
 const answer=api.answer(s,day,'Quanto gastei comigo hoje?');
 assert.match(answer,/15,00/);assert.match(answer,/Alimentação › Bebidas/);assert.match(answer,/Banho/);
 assert.match(api.panel(s,day),/Pessoal hoje/);
 win.Store=s;win.Clock={today:()=>day};
 const dialog={setAttribute(){},showModal(){}};
 win.document={createElement:()=>dialog};
 api.act({type:'click',target:{closest:()=>({dataset:{personal:'1'},closest:()=>null})}},{contains:()=>true,append(){},dataset:{owner:'a',period:'2026-12',key:'area',filtered:'total'}});
 assert.match(dialog.innerHTML,/ax-cats/);assert.match(dialog.innerHTML,/Alimentação › Bebidas/);assert.match(dialog.innerHTML,/Categoria a confirmar/);assert.doesNotMatch(dialog.innerHTML,/29\/12|100,00/);
});
test('Detalhe livre preserva a descrição e escapa HTML',()=>{
 const spendingContext=api.read({querySelectorAll:()=>[{dataset:{acx:'note'},value:'  <suco>  '}]});
 assert.equal(spendingContext.note,'<suco>');assert.doesNotMatch(api.fields({spendingContext}),/<suco>/);
});
