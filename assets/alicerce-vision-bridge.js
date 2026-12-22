/* Local receipt evidence. Never authorizes a payment or automatically saves a purchase. */
(function(g){
'use strict';
const units=['UN','KG','G','L','ML','PC','PCT','CX','LT'];
const clean=s=>String(s||'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim();
const safeName=s=>{const t=clean(s);return t.length<=120&&/[\p{L}]{2}/u.test(t)&&!/(?:CPF|CNPJ|CHAVE DE ACESSO|TELEFONE|ENDEREÇO|CONSUMIDOR|PROTOCOLO|@|\d{8,})/i.test(t)?t:'';};
const gtin=s=>{s=String(s||'');if(!/^(?:\d{8}|\d{12,14})$/.test(s))return false;let n=0;for(let i=s.length-2,j=0;i>=0;i--,j++)n+=Number(s[i])*(j%2?1:3);return (10-n%10)%10===Number(s.at(-1));};
const cents=n=>Number.isSafeInteger(n)&&n>0&&n<=100000000;
const fmt=n=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const num=s=>{const t=String(s??'').trim();return /^\d{1,7}(?:[.,]\d{1,6})?$/.test(t)?Number(t.replace(',','.')):NaN;};
function fromResult(r,q){
 if(!q?.offline||!r||r.fiscalKey!==q.key||r.date!==q.date||r.amountCents!==q.amountCents||!cents(q.amountCents)||r.reading?.status!=='prices-reconciled')return null;
 const rows=r.reading.rows;
 if(!Array.isArray(rows)||rows.length<2||rows.length>120||rows.some((v,i)=>v.number!==i+1||!cents(v.amountCents))||rows.reduce((s,v)=>s+v.amountCents,0)!==q.amountCents)return null;
 const evidence={date:q.date,totalCents:q.amountCents,rows:rows.map(v=>{
  const arithmetic=v.quantityEvidence==='arithmetic'&&Number.isFinite(v.quantity)&&v.quantity>0&&units.includes(v.unit)&&cents(v.unitPriceCents)&&Math.round(v.quantity*v.unitPriceCents)===v.amountCents;
  const hint=v.quantityHint;
  return {number:v.number,amountCents:v.amountCents,nameHint:safeName(v.labelHint),code:!v.codeConflict&&gtin(v.code)?v.code:'',quantity:arithmetic?v.quantity:null,unit:arithmetic?v.unit:'',unitPriceCents:arithmetic?v.unitPriceCents:null,quantityHint:!arithmetic&&Number.isFinite(hint?.quantity)&&hint.quantity>0&&units.includes(hint.unit)?hint.quantity+' '+hint.unit:''};
 })};
 return {key:q.key,date:q.date,amountCents:q.amountCents,merchant:safeName(r.merchantHint),items:[],discount:0,paper:true,localQr:true,conflict:false,visionEvidence:evidence};
}
function fields(row,form={}){
 const v=form[row.number]||{};
 return {name:v.name??row.nameHint,quantity:v.quantity??(row.quantity??''),unit:v.unit??row.unit,unitPrice:v.unitPrice??(row.unitPriceCents===null?'':(row.unitPriceCents/100).toFixed(2)),code:v.code??row.code};
}
function capture(e,read){
 const result={};
 for(const row of e.rows){const value={};for(const k of ['name','quantity','unit','unitPrice','code'])value[k]=read('vision-'+row.number+'-'+k)?.value??'';result[row.number]=value;}
 return result;
}
function review(e,form,amount,date){
 if(Math.round(amount*100)!==e.totalCents||date!==e.date)return {error:'A data ou o total mudou. Desmarque os produtos ou restaure os dados conciliados.'};
 const items=[];
 for(const row of e.rows){
  const f=form?.[row.number]||{},name=safeName(f.name),quantity=num(f.quantity),unit=String(f.unit||'').toUpperCase(),unitPrice=num(f.unitPrice),code=clean(f.code);
  if(!name||!Number.isFinite(quantity)||quantity<=0||quantity>100000||!units.includes(unit)||!Number.isFinite(unitPrice)||unitPrice<=0||Math.round(quantity*unitPrice*100)!==row.amountCents||(code&&!gtin(code)))return {error:'Confira nome, quantidade, unidade, preço unitário e código (se informado) do item '+row.number+'.'};
  items.push({name,quantity,unit,unitPrice,total:row.amountCents/100,code});
 }
 if(items.length!==e.rows.length||items.reduce((s,v)=>s+Math.round(v.total*100),0)!==e.totalCents)return {error:'Os produtos não conciliam com o total.'};
 return {items};
}
function render(e,form,checked,esc){
 let h='<p class="ag-note">Alícia recuperou '+e.rows.length+' linhas de produtos e conciliou '+fmt(e.totalCents)+' com o QR. Os nomes são sugestões. Nenhum gasto foi salvo.</p><details><summary>Conferir '+e.rows.length+' produtos</summary><p class="ocr-hint">Corrija nomes e quantidades conforme a nota. Para salvar só o total, deixe a opção de incluir produtos desmarcada.</p>';
 for(const row of e.rows){
  const f=fields(row,form),id='vision-'+row.number+'-',input=(k,label,mode='text')=>'<label>'+label+'<input id="'+id+k+'" inputmode="'+mode+'" maxlength="'+(k==='name'?120:20)+'" value="'+esc(f[k])+'" autocomplete="off"></label>';
  h+='<div style="border-top:1px solid var(--border, #334155);padding:10px 0"><div class="nfce-row"><span>Item '+row.number+'</span><b>'+fmt(row.amountCents)+'</b></div>'+input('name','Produto (conferir)')+'<div class="ocr-pair">'+input('quantity','Quantidade','decimal')+'<label>Unidade<select id="'+id+'unit"><option value="">Selecione</option>'+units.map(u=>'<option'+(u===f.unit?' selected':'')+'>'+u+'</option>').join('')+'</select></label></div>';
  if(row.quantityHint)h+='<p class="ocr-hint">Quantidade sugerida: '+esc(row.quantityHint)+' · confira na nota.</p>';
  h+='<div class="ocr-pair">'+input('unitPrice','Preço unitário (R$)','decimal')+input('code','Código (opcional)','numeric')+'</div></div>';
 }
 h+='</details><label style="display:flex;align-items:center;gap:8px;margin:12px 0"><input style="width:18px;height:18px" type="checkbox" id="vision-items" '+(checked?'checked':'')+'> Conferi todos os produtos. Incluir nas pastas de consumo.</label>';
 return h;
}
function answerDraft(d,question){
 const e=d?.visionEvidence;if(!e)return '';
 const t=clean(question).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 if(!/\b(nota|comprovante|cupom|produtos?|itens|compras?|comprei|quantidades?|conferir|leitura|total|valor)\b/.test(t))return '';
 if(/^(?:alicia[, ]+)?(?:salv|cadastr|regist|apag|exclu|alter|corrig|pag|parcel|lanc)\w*/.test(t))return '';
 if(/\b(outras?|historico|semana|mes|ontem|ano|meus gastos)\b/.test(t))return '';
 const qty=e.rows.filter(r=>r.quantity!==null).length,codes=e.rows.filter(r=>r.code).length;
 let out='Nesta nota, o total lido do QR é '+fmt(e.totalCents)+' em '+e.date.split('-').reverse().join('/')+'. São '+e.rows.length+' linhas conciliadas (não necessariamente '+e.rows.length+' unidades), '+qty+' quantidades conciliadas e '+codes+' códigos com dígito verificador válido.';
 if(/\b(produtos?|itens|comprei|lista|quais)\b/.test(t))out+='\n'+e.rows.map(r=>'Item '+r.number+' — '+(r.nameHint||'nome a conferir')+' · '+fmt(r.amountCents)).join('\n');
 return out+'\nOs nomes ainda precisam de conferência. Pagamento e autorização fiscal não estão confirmados; a compra ainda não foi salva.';
}
g.AlicerceVisionBridge=Object.freeze({fromResult,capture,review,render,answerDraft});
})(typeof window!=='undefined'?window:globalThis);
