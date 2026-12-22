/* Alicerce — arquivo de consumo por pastas. Observações não movimentam saldo. */
(function(){
'use strict';
var categories=[
['alimentacao','Alimentação'],['limpeza','Limpeza'],['higiene','Higiene pessoal'],
['saude','Saúde'],['casa','Casa'],['pets','Animais'],['outros','Outros']
];
function clean(s){return String(s||'').replace(/\s+/g,' ').trim().slice(0,120)}
function norm(s){return clean(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()}
function num(s){var v=String(s||'').trim().replace(/R\$/gi,'').replace(/\s/g,'');if(!/^\d{1,3}(?:\.\d{3})*,\d{2}$|^\d+,\d{2}$/.test(v))return null;return Number(v.replace(/\./g,'').replace(',','.'))}
function money(n){return Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}
function folder(name){
var v=norm(name);
if(/sabao|detergente|desinfetante|amaciante|agua sanitaria|esponja|limpador|multiuso|alvejante/.test(v))return 'limpeza';
if(/shampoo|sabonete|creme dental|escova dental|desodorante|absorvente|papel higienico|condicionador/.test(v))return 'higiene';
if(/remedio|medicamento|vitamina|farmacia|curativo/.test(v))return 'saude';
if(/racao|areia gato|petisco pet/.test(v))return 'pets';
if(/lampada|pilha|bateria|utensilio|pano de prato/.test(v))return 'casa';
if(/arroz|feijao|farinha|farofa|leite|cafe|acucar|carne|frango|biscoito|bisc |pao|macarrao|lamen|hortifruti|abacate|oleo|ovo|iogurte|queijo|manteiga|fruta|banana|tomate|batata|refrigerante|suco|agua mineral/.test(v))return 'alimentacao';
return 'outros';
}
function key(){return 'consumptionReceiptsV1'}
function archived(){
if(typeof Store==='undefined'||!Store.userId)return [];
var v=Store.settings&&Store.settings[key()];
return Array.isArray(v)?v.filter(function(x){return x&&x.ownerId===String(Store.userId)}):[];
}
function records(){
  const notes=archived();
  if(typeof Store==='undefined'||!Store.userId)return notes;
  for(const m of Store.movements||[]){
    if(m?.userId!==Store.userId||!['nfce-sp','ocr-v2'].includes(m.source)||m.status==='cancelado'||!m.analysis?.items?.length)continue;
    notes.push({id:m.id,ledgerMovementId:m.id,date:m.data,total:m.valor,merchant:m.estabelecimento,
      items:m.analysis.items.map(it=>({...it,folder:folder(it.name)}))});
  }
  return notes;
}
// Thermal DANFE format: item/order + barcode + description on one line,
// quantity / unit / unit price / optional tax flag / line total on the next.
// Require all numbered rows, a declared item count and quantity×price agreement.
function thermalItems(lines){
  const countLine=lines.find(l=>/^(?:qtde|qtd|quantidade)\.?\s+total\s+de\s+itens\s*[:.]?\s*\d+$/i.test(norm(l)));
  if(!countLine)return [];
  const count=Number(countLine.match(/\d+$/)?.[0]),out=[];
  if(!Number.isInteger(count)||count<1||count>120)return [];
  const valuePattern='(?:\\d{1,3}(?:\\.\\d{3})+|\\d+)[,.]\\d{2}';
  const rowPattern=new RegExp('^(\\d{1,3})\\s+(\\d{4,14})\\s+(.+?)(?:\\s+('+valuePattern+'))?$','u');
  const detailPattern=new RegExp('^(\\d+(?:[,.]\\d{1,3})?)\\s*(UN|KG|LT|L|PC|CX|PCT)\\s*[xX×]\\s*('+valuePattern+')(?:\\s+[A-Z]{1,3}\\d{0,2})?(?:\\s+('+valuePattern+'))?$','i');
  const cents=v=>v?(v.includes(',')?num(v):/^\d+\.\d{2}$/.test(v)?Number(v):null):null;
  for(let i=0;i<lines.length;i++){
    const m=lines[i].match(rowPattern);if(!m)continue;
    const [,order,code,name,headerTotal]=m,detail=(lines[i+1]||'').match(detailPattern);
    if(Number(order)!==out.length+1||!detail||!/[\p{L}]/u.test(name)||name.length<3||name.length>115||/cpf|cnpj|@|\d{11}/i.test(name))return [];
    const quantity=Number(detail[1].replace(',','.')),unit=detail[2].toUpperCase(),unitPrice=cents(detail[3]),a=cents(headerTotal),b=cents(detail[4]);
    if(a!==null&&b!==null&&Math.abs(a-b)>.001)return [];
    const total=a??b;
    if(!Number.isFinite(quantity)||quantity<=0||quantity>10000||!(unitPrice>0)||!(total>0)||Math.abs(quantity*unitPrice-total)>.011)return [];
    out.push({name:clean(name),code,quantity,total,unit,unitPrice,folder:folder(name)});i++;
  }
  return out.length===count?out:[];
}
function parse(raw){
var lines=String(raw||'').replace(/\r/g,'').split('\n').map(function(line){return line.trim().replace(/\s+/g,' ')}).filter(Boolean);
var items=thermalItems(lines);
if(items.length)return items;
for(var i=0;i<lines.length;i++){
var title=lines[i],n=norm(title);
if(/^(qtde|qtd|vl\.|valor|total|documento|cnpj|cpf|chave|tributos|pagamento|troco|desconto|subtotal|consumidor)/.test(n))continue;
// Cupom impresso: código, descrição, quantidade, unidade, preço e total.
var printed=title.match(/^(?:\d{1,14}\s+)?(.+?\p{L}.*?)\s+(\d+(?:,\d{1,3})?)\s*(?:UN|KG|LT|L|PC|CX|PCT)\s+(?:[xX]\s*)?(\d[\d.]*,\d{2})\s+(\d[\d.]*,\d{2})$/iu);
var quantity,total;
if(printed){
title=printed[1];
quantity=[null,printed[2]];
total=[null,printed[4]];
var expected=Number(printed[2].replace(',','.'))*num(printed[3]);
if(Math.abs(expected-num(printed[4]))>0.011)continue;
}else{
var inline=title.match(/^(.+?)\s+(?=\b(?:qtde|qtd)[.:\s])/i);
if(inline)title=inline[1].trim();
var start=i+(inline?0:1);
var detail=inline?lines[start].slice(title.length):lines[start]||'';
quantity=detail.match(/^\s*(?:qtde|qtd)[.:\s]*([\d.,]+)/i);
if(!quantity)continue;
for(var j=start+1;j<lines.length&&j<=start+7;j++){
var field=lines[j];
if(!/^(?:un\s*[:.]|(?:vl\.?|valor)\s*(?:unit|total)|(?:R\$\s*)?[\d.]+,\d{2}$)/i.test(field))break;
detail+=' '+field;
}
total=detail.match(/(?:vl\.?\s*total|valor\s*total)\s*[:R$\s]*([\d.]+,\d{2})(?!\d)/i);
}
if(!total||!/\p{L}/u.test(title)||title.length<4||title.length>115)continue;
var desc=clean(title.replace(/\s*\((?:c[oó]digo|cod)\s*[:.]?\s*\d+\s*\)/i,''));
var value=num(total[1]);
var qt=quantity?Number(quantity[1].replace(',','.')):1;
if(!value||!Number.isFinite(qt)||qt<=0||qt>10000)continue;
if(/nota fiscal|supermercado|cnpj|documento|tributo|informac|emitid|consumidor|chave de acesso/i.test(norm(desc)))continue;
var unit=printed?printed[0].match(/\d\s*(UN|KG|LT|L|PC|CX|PCT)\s+(?:[xX]\s*)?[\d.]+,\d{2}\s+[\d.]+,\d{2}$/i):detail.match(/\bun\s*:\s*([a-z]{1,6})/i);
items.push({name:desc,quantity:qt,total:value,folder:folder(desc),unit:unit?unit[1].toUpperCase():'',unitPrice:printed?num(printed[3]):value/qt});
if(items.length>=120)break;
}
return items;
}
function escape(s){return String(s||'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function dialog(title,inner){
var old=document.getElementById('al-consumo-overlay');if(old)old.remove();
var el=document.createElement('div');el.id='al-consumo-overlay';el.style='position:fixed;inset:0;background:rgba(0,0,0,.82);z-index:10000;overflow:auto;padding:20px 12px;box-sizing:border-box';
el.innerHTML='<section role="dialog" aria-modal="true" aria-label="'+escape(title)+'" style="max-width:540px;margin:auto;background:var(--surface);color:var(--text);border:1px solid var(--line);border-radius:20px;padding:17px"><h2 style="font-size:19px;margin:0 0 12px">'+escape(title)+'</h2>'+inner+'<button type="button" class="btn btn-secondary mt-3" id="al-consumo-close">Fechar</button></section>';
document.body.appendChild(el);el.querySelector('#al-consumo-close').onclick=function(){el.remove()};
return el;
}
function review(raw,receipt){
var ownerId=String(Store.userId||'');if(!ownerId)return;
var parsed=parse(raw);
var body='<p class="text-muted text-sm">Revise produto, quantidade, valor total e pasta. Nada será lançado no banco ou no saldo.</p>';
body+='<p class="text-sm">Itens reconhecidos: <strong>'+parsed.length+'</strong> · Soma dos itens: <strong>'+money(parsed.reduce(function(sum,item){return sum+item.total},0))+'</strong>. Você pode corrigir as linhas antes de arquivar.</p>';
body+='<label for="al-consumo-lines" class="form-label">Um produto por linha: nome | quantidade | total</label>';
body+='<textarea id="al-consumo-lines" rows="9" style="width:100%;font-size:14px;min-height:180px">'+escape(parsed.map(function(x){return x.name+' | '+x.quantity+' | '+x.total.toFixed(2).replace('.',',')}).join('\n'))+'</textarea>';
body+='<p class="text-muted text-sm">Se nenhum item foi lido, a nota pode ser arquivada sem produtos. O total da compra é independente da soma de itens quando houver descontos.</p>';
body+='<button type="button" class="btn btn-primary btn-block mt-3" id="al-consumo-save">Confirmar e arquivar nota</button>';
var el=dialog('Produtos da nota · revisão',body);
el.querySelector('#al-consumo-save').onclick=function(){
if(!Store.userId||String(Store.userId)!==ownerId){el.remove();alert('A conta mudou. Leia o documento novamente.');return}
var lines=el.querySelector('#al-consumo-lines').value.split('\n').map(function(x){return x.trim()}).filter(Boolean);
var list=[],bad=0;
lines.forEach(function(line){
var parts=line.split('|').map(function(x){return x.trim()});
var q=Number((parts[1]||'').replace(',','.')),value=num(parts[2]||'');
if(parts.length!==3||!parts[0]||parts[0].length>120||/\b(?:cpf|cnpj|chave de acesso|endereco|telefone|consumidor)\b/i.test(norm(parts[0]))||/\d{3}\.\d{3}\.\d{3}-\d{2}|\d{11,}/.test(parts[0])||!Number.isFinite(q)||q<=0||!value||value<=0){bad++;return}
list.push({name:clean(parts[0]),quantity:q,total:value,folder:folder(parts[0])});
});
if(bad){alert('Corrija as linhas inválidas antes de arquivar.');return}
if(!list.length&&!confirm('Arquivar somente os dados gerais da nota, sem produtos?'))return;
var keyFiscal=String(receipt&&receipt.fiscalKey||'');
var prev=archived();
if(keyFiscal&&prev.some(function(x){return x.fiscalKey===keyFiscal})){alert('Esta chave fiscal já foi arquivada nesta conta.');return}
var total=num(receipt&&receipt.total)||null;
var note={id:'nota-'+Date.now()+'-'+Math.random().toString(36).slice(2,8),ownerId:String(Store.userId),createdAt:new Date().toISOString(),date:clean(receipt&&receipt.date),merchant:clean(receipt&&receipt.merchant),fiscalKey:keyFiscal,total:total,items:list,ledgerMovementId:null};
Store.settings=Store.settings||{};
Store.settings[key()]=prev.concat(note);
Store.save();
el.remove();
if(window.AlicerceIA&&Array.isArray(AlicerceIA._messages)){
var answer='Arquivei a nota com '+list.length+' produtos organizados em pastas. O arquivo de consumo não altera seu saldo nem cria despesa. Posso analisar seus preços por produto.';
AlicerceIA._messages.push({role:'assistant',text:answer});
AlicerceIA._answer=answer;
AlicerceIA._receiptOCR='';
if(typeof render==='function')render();
}
};
}
function receiptDate(value){
var raw=String(value||'');
var iso=raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
var br=raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
var date=iso?raw:br?br[3]+'-'+br[2].padStart(2,'0')+'-'+br[1].padStart(2,'0'):'';
var instant=date?new Date(date+'T12:00:00Z'):null;
return instant&&!isNaN(instant.getTime())&&instant.toISOString().slice(0,10)===date?date:'';
}
function summary(question){
var data=records(),items=[];
data.forEach(function(r){(r.items||[]).forEach(function(it){items.push({name:it.name,folder:it.folder||folder(it.name),total:Number(it.total)||0,quantity:Number(it.quantity)||1,date:receiptDate(r.date),receiptId:r.id||data.indexOf(r),merchant:r.merchant})})});
if(!data.length)return 'Ainda não existem notas arquivadas. Envie a foto de uma nota à Alícia para começar seu histórico de produtos.';
var q=norm(question),group=q.match(/alimentacao|limpeza|higiene|saude|casa|pets|outros/);
var target=group?group[0]:null;
var filtered=target?items.filter(function(x){return x.folder===target}):items;
var sum=filtered.reduce(function(a,x){return a+x.total},0);
var response='Arquivo de consumo: '+data.length+' notas, '+items.length+' produtos cadastrados. '+(target?'Pasta '+target+': ':'Produtos extraídos: ')+filtered.length+' itens, '+money(sum)+' em itens. Esse valor não representa necessariamente o gasto bancário.';
var by={};filtered.forEach(function(x){by[x.folder]=(by[x.folder]||0)+x.total});
var ranked=Object.keys(by).sort(function(a,b){return by[b]-by[a]}).slice(0,5);
if(ranked.length)response+='\nPastas: '+ranked.map(function(k){return (categories.find(function(c){return c[0]===k})||[k,k])[1]+' '+money(by[k])}).join(' · ')+'.';
if(/preco|aumento|barato|caro|produto|compare|comparar/.test(q)){
var words=function(value){return norm(value).match(/[a-z0-9]+/g)||[]};
var ignored=new Set(['compare','comparar','preco','precos','aumento','barato','caro','produto','produtos','o','a','do','da','de','os','das','dos','em','no','na','quanto','custou','custa','pastas','consumo','historico','minhas','meus','nas','nos']);
var targetWords=words(question).filter(function(word){return !ignored.has(word)});
var products=Object.create(null);
items.forEach(function(item){
var name=words(item.name).join(' ');
if(!item.date||!targetWords.length||!targetWords.every(function(word){return name.split(' ').includes(word)}))return;
var notes=products[name]||(products[name]=new Map());
var entry=notes.get(item.receiptId)||{name:item.name,date:item.date,total:0,quantity:0};
entry.total+=item.total;entry.quantity+=item.quantity;notes.set(item.receiptId,entry);
});
var variants=Object.keys(products);
var matching=variants.length===1?Array.from(products[variants[0]].values()).sort(function(a,b){return a.date.localeCompare(b.date)}):[];
if(variants.length>1)response+='\nEncontrei mais de uma versão desse produto. Informe também a marca ou o tamanho da embalagem.';
if(matching.length>=2){var a=matching[matching.length-2],b=matching[matching.length-1];response+='\n'+b.name+': últimas duas ocorrências, '+money(a.total/a.quantity)+' e '+money(b.total/b.quantity)+' por unidade informada. Confira embalagens e quantidades antes de comparar.'}
else response+='\nPara comparar preços, preciso de ao menos duas ocorrências do mesmo produto com unidades equivalentes.';
}
return response;
}
function increases(start,end){
var grouped=new Map();
records().forEach(function(note){
var date=receiptDate(note.date);
if(!date||date>end)return;
var products=new Map();
(note.items||[]).forEach(function(item){
var key=norm(item.name), quantity=Number(item.quantity), total=Number(item.total);
if(!key||!Number.isFinite(quantity)||quantity<=0||!Number.isFinite(total)||total<=0)return;
var row=products.get(key)||{name:item.name,date:date,total:0,quantity:0};
row.total+=total;
row.quantity+=quantity;
products.set(key,row);
});
products.forEach(function(row,key){
var daily=grouped.get(key)||new Map();
var day=daily.get(date)||{name:row.name,date:date,total:0,quantity:0};
day.total+=row.total;
day.quantity+=row.quantity;
daily.set(date,day);
grouped.set(key,daily);
});
});
var changes=[];
var comparable=0;
grouped.forEach(function(daily){
var dates=Array.from(daily.keys()).sort();
if(dates.length<2||dates[dates.length-1]<start)return;
var latest=daily.get(dates[dates.length-1]);
var prior=daily.get(dates[dates.length-2]);
var current=latest.total/latest.quantity;
var previous=prior.total/prior.quantity;
var delta=Math.round((current-previous)*100)/100;
comparable++;
if(delta>=0.01)changes.push({name:latest.name,previous:previous,current:current,delta:delta,date:latest.date,previousDate:prior.date});
});
changes.sort(function(a,b){return b.delta-a.delta||a.name.localeCompare(b.name);});
return {comparable:comparable,items:changes.slice(0,3)};
}
function open(){
var data=records();
var html='<p class="text-muted text-sm">Arquivo privado da conta. As pastas não alteram seu saldo bancário.</p>';
if(!data.length)html+='<p>Sem notas arquivadas. Envie uma foto de nota à Alícia.</p>';
categories.forEach(function(cat){
var rows=[];data.forEach(function(r){(r.items||[]).forEach(function(x){if(x.folder===cat[0])rows.push({item:x,receipt:r})})});
var sum=rows.reduce(function(a,x){return a+x.item.total},0);
html+='<details style="border:1px solid var(--line);border-radius:12px;padding:10px;margin:8px 0"><summary><strong>'+escape(cat[1])+'</strong> · '+rows.length+' itens · '+money(sum)+'</summary>';
rows.slice(-60).reverse().forEach(function(x){html+='<div style="border-top:1px solid var(--line);padding:8px 0;font-size:12px"><strong>'+escape(x.item.name)+'</strong><div>'+escape(x.item.quantity)+' '+escape(x.item.unit||'un.')+' · '+money(x.item.total)+' · '+escape(x.receipt.merchant||'Local não identificado')+'</div></div>'});
html+='</details>';
});
html+='<details><summary>Notas arquivadas ('+data.length+')</summary>';
data.slice().reverse().slice(0,50).forEach(function(r){html+='<p class="text-sm">'+escape(r.merchant||'Estabelecimento não identificado')+' · '+escape(r.date||'Data não identificada')+' · '+(r.total===null?'Sem total':money(r.total))+' · '+r.items.length+' produtos</p>'});
html+='</details>';
dialog('Minhas pastas de consumo',html);
}
window.AlicerceConsumo={parse:parse,review:review,open:open,summary:summary,records:records,increases:increases};
})();