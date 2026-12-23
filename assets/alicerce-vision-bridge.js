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
// Exact abbreviation expansions only. No guessed brands, weights, flavors or GTINs.
const norm=s=>clean(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
function expandProduct(value){
 const raw=safeName(value);if(!raw)return null;
 let t=norm(raw),kind='';
 // These are language rules, not a catalog of this customer's purchases.
 if(/\b(?:LAMEN|MAC(?:ARRAO)? INST(?:ANTANEO)?)\b/.test(t)){
   kind='alimentacao';
   t=t.replace(/\b(?:LAMEN|MAC(?:ARRAO)? INST(?:ANTANEO)?)\b/g,'LÁMEN')
     .replace(/\bGAL CAIP(?:I|IRA)?\b/g,'SABOR GALINHA CAIPIRA')
     .replace(/\bGAL(?:INHA)?\b(?! CAIPIRA)/g,'GALINHA');
 }else if(/^SABON(?:ETE)?(?=\s|LUX\b)/.test(t)||/^SABONLUX/.test(t)){
   kind='higiene';t=t.replace(/^SABON(?:ETE)?\s*/,'SABONETE ');
 }else if(/^SH[. ]+(?:HEAD\s*SHOULDER(?:S)?|HEAD\s*&\s*SHOULDERS)\b/.test(t)){
   kind='higiene';t=t.replace(/^SH[. ]+/,'SHAMPOO ').replace(/HEAD\s*SHOULDER(?:S)?\b/,'HEAD & SHOULDERS');
 }else if(/^(?:IOG|I0G)\s/.test(t)){
   kind='alimentacao';t=t.replace(/^(?:IOG|I0G)\s/,'IOGURTE ');
 }else if(/^REQ\s+CREM\b/.test(t)){
   kind='alimentacao';t=t.replace(/^REQ\s+CREM\b/,'REQUEIJÃO CREMOSO');
 }else if(/^PAO\b/.test(t)){
   kind='alimentacao';t=t.replace(/^PAO\b/,'PÃO');
 }else if(/^DET\s+LIQ\b/.test(t)){
   kind='limpeza';t=t.replace(/^DET\s+LIQ\b/,'DETERGENTE LÍQUIDO');
 }else if(/^DESOD\s/.test(t)){
   kind='higiene';t=t.replace(/^DESOD\s/,'DESODORANTE ');
 }else return null;
 return {name:t,kind,changed:norm(raw)!==norm(t)||raw!==t};
}
function printedType(s){
 const n=norm(s);
 const types=[['lamen',/\b(?:LAMEN|MACARRAO|MAC INST)\b/],['leite',/\bLEITE\b/],['iogurte',/\b(?:IOGURTE|IOG|I0G)\b/],['pao',/\bPAO\b/],['arroz',/\bARROZ\b/],['feijao',/\bFEIJAO\b/],['requeijao',/\b(?:REQUEIJAO|REQ CREM)\b/],['sabonete',/\bSABONETE\b|^SABON/],['shampoo',/\bSHAMPOO\b/],['detergente',/\bDETERGENTE\b/],['desodorante',/\bDESODORANTE\b/],['refrigerante',/\bREFRIGERANTE\b/]];
 return types.find(([,pattern])=>pattern.test(n))?.[0]||'';
}
function catalog(movements,owner){
 const found=new Map();
 if(!owner)return found;
 for(const m of Array.isArray(movements)?movements:[]){
  if(!m||String(m.userId)!==String(owner)||m.tipo!=='despesa'||(m.status==='cancelado'||m.paymentStatus==='cancelado')||!['nfce-sp','ocr-v2'].includes(m.source))continue;
  for(const it of m.analysis?.items||[]){
   const name=safeName(it.name),code=String(it.code||'');
   // Only names explicitly confirmed in this new review flow are eligible.
   if(it.nameReviewed!==true||!name||!gtin(code))continue;
   const names=found.get(code)||new Map();names.set(norm(name),name);found.set(code,names);
  }
 }
 return new Map([...found].filter(([,names])=>names.size===1).map(([code,names])=>[code,[...names.values()][0]]));
}
function samePrintedType(text,anchor){
 const a=norm(text).split(' '),b=norm(anchor).split(' ');
 if(a.length!==b.length||a.length<3||a.length>12)return false;
 let different=0;
 for(let i=0;i<a.length;i++){
  if(a[i]===b[i])continue;
  if(++different>1||!['LAMEN','IOG','SABON','CREM','REQ'].includes(b[i])||a[i].length!==b[i].length)return false;
  let count=0;
  for(let j=0;j<a[i].length;j++){
   if(a[i][j]===b[i][j])continue;
   if(++count>2||!['MNH','O0','I1L','E3','B8'].some(group=>group.includes(a[i][j])&&group.includes(b[i][j])))return false;
  }
  if(!count)return false;
 }
 return different===1;
}
function interpretRows(rows,movements,owner){
 const memory=catalog(movements,owner);
 const result=rows.map(row=>{
  const code=!row.codeConflict&&gtin(row.code)?row.code:'',raw=safeName(row.labelHint);
  const candidates=[{text:raw,score:row.labelScore??.68},...(Array.isArray(row.labelCandidates)?row.labelCandidates.slice(0,4):[])].filter(v=>v&&Number.isFinite(v.score)&&v.score>=.78&&safeName(v.text));
  const semantic=candidates.map(v=>({...v,expanded:expandProduct(v.text)})).filter(v=>v.expanded);
  const kinds=new Set(semantic.map(v=>v.expanded.kind)),names=new Map(semantic.map(v=>[norm(v.expanded.name),v.expanded]));
  // If multiple exact expansions disagree, retain the original rather than guessing.
  const exactRaw=expandProduct(raw);
  const direct=kinds.size===1?(names.size===1?[...names.values()][0]:exactRaw&&semantic.some(v=>norm(v.text)===norm(raw))?exactRaw:null):null;
  return {number:row.number,code,raw,name:direct?.name||raw,kind:direct?.kind||'',source:direct?'abbreviation':'ocr',codeConflict:!!row.codeConflict,ambiguous:kinds.size>1||names.size>1,semantic};
 });
 const groups=new Map();
 for(const r of result)if(r.code){const group=groups.get(r.code)||[];group.push(r);groups.set(r.code,group);}
 for(const [code,group] of groups){
  const variants=new Map();
  for(const r of group)if(!r.ambiguous)for(const s of r.semantic){
    const k=norm(s.expanded.name),v=variants.get(k)||{name:s.expanded.name,kind:s.expanded.kind,rows:new Set()};
    v.rows.add(r.number);variants.set(k,v);
  }
  // Repetition alone is not identification: require independently read valid codes
  // and the same explicit language evidence in at least two different rows.
  if(group.length>1&&variants.size===1&&!group.some(r=>r.ambiguous)){
    const v=[...variants.values()][0];
    if(v.rows.size>=2)for(const r of group)if(r.source==='ocr'){r.name=v.name;r.kind=v.kind;r.source='repeated-code';}
  }
  // One very clear same-code anchor is sufficient for a *suggestion* only
  // when other printed tokens also agree and the difference is a known OCR glyph confusion.
  if(variants.size===1&&!group.some(r=>r.ambiguous)){
    const anchor=group.flatMap(r=>r.semantic).filter(v=>v.score>=.9).sort((a,b)=>b.score-a.score)[0];
    if(anchor)for(const r of group)if(r.source==='ocr'&&samePrintedType(r.raw,anchor.text)){
      r.name=anchor.expanded.name;r.kind=anchor.expanded.kind;r.source='repeated-code';
    }
  }
  const remembered=memory.get(code);
  if(remembered)for(const r of group){
    if(r.ambiguous)continue;
    // Preserve clear conflicting printed evidence; memory is always a suggestion.
    if(r.source!=='ocr'&&norm(r.name)!==norm(remembered))continue;
    const printed=printedType(r.raw),historical=printedType(remembered);
    if(printed&&historical&&printed!==historical)continue;
    r.name=remembered;r.source='confirmed-history';
  }
 }
 // A row without a readable code may still receive a text-only suggestion,
 // but only if two different rows independently contain the same clear description.
 // Never assign a barcode or guess a weight/flavor.
 const textAnchors=new Map();
 for(const r of result)if(!r.ambiguous)for(const v of r.semantic.filter(x=>x.score>=.85)){
  const k=norm(v.text),entry=textAnchors.get(k)||{...v,rows:new Set(),codes:new Set()};
  entry.rows.add(r.number);if(r.code)entry.codes.add(r.code);textAnchors.set(k,entry);
 }
 for(const r of result)if(r.source==='ocr'&&!r.ambiguous&&!r.code&&!r.codeConflict){
  const matches=[...textAnchors.values()].filter(v=>v.rows.size>=2&&v.codes.size<=1&&samePrintedType(r.raw,v.text));
  if(matches.length===1){r.name=matches[0].expanded.name;r.kind=matches[0].expanded.kind;r.source='similar-text';}
 }
 return result.map(({semantic,ambiguous,...r})=>r);
}
function fromResult(r,q,movements=[],owner=""){
 if(!q?.offline||!r||r.fiscalKey!==q.key||r.date!==q.date||r.amountCents!==q.amountCents||!cents(q.amountCents)||r.reading?.status!=='prices-reconciled')return null;
 const rows=r.reading.rows;
 if(!Array.isArray(rows)||rows.length<2||rows.length>120||rows.some((v,i)=>v.number!==i+1||!cents(v.amountCents))||rows.reduce((s,v)=>s+v.amountCents,0)!==q.amountCents)return null;
 const understood=interpretRows(rows,movements,owner);
 const evidence={date:q.date,totalCents:q.amountCents,rows:rows.map((v,i)=>{
  const arithmetic=v.quantityEvidence==='arithmetic'&&Number.isFinite(v.quantity)&&v.quantity>0&&units.includes(v.unit)&&cents(v.unitPriceCents)&&Math.round(v.quantity*v.unitPriceCents)===v.amountCents;
  const hint=v.quantityHint;
  const suggested=!arithmetic&&!v.detailConflict&&Number.isFinite(hint?.quantity)&&hint.quantity>0&&units.includes(hint.unit)&&cents(hint.unitPriceCents)&&Math.round(hint.quantity*hint.unitPriceCents)===v.amountCents?{quantity:hint.quantity,unit:hint.unit,unitPriceCents:hint.unitPriceCents}:null;
  // A separately observed, uncontested field can assist manual review,
  // but never changes the reconciled status or the row amount.
  const pq=v.partialQuantity;
  let partialQuantity=!arithmetic&&v.ordinalObserved===true&&v.quantityConflict===false&&Number.isFinite(pq?.quantity)&&pq.quantity>0&&pq.quantity<=100000&&units.includes(pq.unit)?{quantity:pq.quantity,unit:pq.unit}:null;
  let partialPrice=!arithmetic&&v.ordinalObserved===true&&v.unitPriceConflict===false&&cents(v.partialUnitPriceCents)?v.partialUnitPriceCents:null;
  if(partialQuantity&&partialPrice!==null&&Math.round(partialQuantity.quantity*partialPrice)!==v.amountCents){partialQuantity=null;partialPrice=null;}
  const auxiliaryHints={};
  if(v.ordinalObserved===true&&v.auxiliaryHints&&typeof v.auxiliaryHints==='object'){
    for(const field of ['name','code','quantity','unitPrice']){const hint=clean(v.auxiliaryHints[field]);if(!hint||hint.length>100)continue;
    if(field==='name'&&safeName(hint)||field==='code'&&gtin(hint)||field==='quantity'&&/^\d{1,4}(?:[.,]\d{1,3})?\s*(?:UN|KG|G|LT|L|ML|PC|PCT|CX)\s*[Xx.]?$/i.test(hint)||field==='unitPrice'&&/^\d{1,7}[.,]\d{2}$/.test(hint))auxiliaryHints[field]=hint;}
  }
  return {number:v.number,amountCents:v.amountCents,auxiliaryHints,nameHint:understood[i].name,rawName:understood[i].raw,nameSource:understood[i].source,code:understood[i].code,quantity:arithmetic?v.quantity:null,unit:arithmetic?v.unit:'',unitPriceCents:arithmetic?v.unitPriceCents:null,suggested,partialQuantity,partialPrice,quantitySource:arithmetic&&v.quantitySource==='split-crops'?'split-crops':'',quantityHint:!arithmetic&&Number.isFinite(hint?.quantity)&&hint.quantity>0&&units.includes(hint.unit)?hint.quantity+' '+hint.unit:''};
 })};
 return {key:q.key,date:q.date,amountCents:q.amountCents,merchant:safeName(r.merchantHint),items:[],discount:0,paper:true,localQr:true,conflict:false,visionEvidence:evidence};
}
// Read-only public catalog: optional, one exact barcode per user gesture.
const catalogEndpoint='https://world.openfoodfacts.org';
const catalogCache=new Map();
let catalogBusy=false,lastCatalogRequest=0;
function catalogCode(value){const code=clean(value);return gtin(code)&&!/^(?:0+|1+)$/.test(code)?code:'';}
function catalogResult(code,data){
 code=catalogCode(code);
 if(!code||!data||String(data.code??data.product?.code??'')!==code||data.status===0||!data.product)return null;
 const product=data.product,name=safeName(product.product_name_pt)||safeName(product.product_name);
 return name?{code,name,source:'Open Food Facts'}:null;
}
async function lookupCatalog(value,fetcher=g.fetch?.bind(g)){
 const code=catalogCode(value);
 if(!code||!fetcher)return null;
 if(catalogCache.has(code))return catalogCache.get(code);
 if(catalogBusy||Date.now()-lastCatalogRequest<1500)throw Error('Aguarde antes de consultar outro código.');
 catalogBusy=true;lastCatalogRequest=Date.now();
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{
  const url=new URL('/api/v3.6/product/'+code+'.json',catalogEndpoint);
  url.searchParams.set('fields','code,product_name,product_name_pt');
  url.searchParams.set('app_name','Alicerce');url.searchParams.set('app_version','1.0');
  const response=await fetcher(url.href,{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal,headers:{'Accept':'application/json','User-Agent':'Alicerce/1.0 (https://alicerce-swart.vercel.app/)'}});
  if(response.status===404)return null;
  if(!response.ok)throw Error('Catálogo temporariamente indisponível.');
  const result=catalogResult(code,await response.json());
  if(result){if(catalogCache.size>=30)catalogCache.delete(catalogCache.keys().next().value);catalogCache.set(code,result);}
  return result;
 }finally{clearTimeout(timer);catalogBusy=false;}
}
function catalogClick(event){
 const button=event.target?.closest?.('[data-vision-catalog]');if(!button||button.disabled)return;
 const box=button.closest('#ocr-v2-review'),n=Number(button.dataset.visionCatalog);
 if(!box||!Number.isInteger(n)||n<1||n>120)return;
 const codeField=g.document.getElementById('vision-'+n+'-code'),nameField=g.document.getElementById('vision-'+n+'-name'),status=g.document.getElementById('vision-'+n+'-catalog-status');
 if(!codeField||!nameField||!status||!box.contains(codeField)||!box.contains(nameField))return;
 const code=catalogCode(codeField.value);status.replaceChildren();
 if(!code){status.textContent='Confira um código de barras válido primeiro.';return;}
 // Consent is tied to a concrete data transfer; no automatic/bulk lookups.
 if(!g.confirm('Consultar o código '+code+' no Open Food Facts? Apenas o código e os dados técnicos da conexão serão enviados, não a foto, valores ou dados da sua conta.'))return;
 button.disabled=true;status.textContent='Consultando catálogo…';
 const current=()=>button.isConnected&&box.isConnected&&codeField.isConnected&&nameField.isConnected&&g.document.getElementById(codeField.id)===codeField&&catalogCode(codeField.value)===code;
 lookupCatalog(code).then(product=>{
  if(!current())return;
  status.replaceChildren();
  if(!product){status.textContent='Produto não encontrado no catálogo. Confira na nota.';return;}
  status.append(g.document.createTextNode('Sugestão do Open Food Facts (ODbL): '+product.name+' '));
  const apply=g.document.createElement('button');apply.type='button';apply.className='ag-btn';apply.textContent='Usar nome';
  apply.addEventListener('click',()=>{if(!current())return;nameField.value=product.name;const confirmed=g.document.getElementById('vision-items');if(confirmed)confirmed.checked=false;status.textContent='Nome sugerido preenchido; confira antes de salvar.';});
  status.append(apply);
 }).catch(()=>{
  if(!current())return;status.replaceChildren();status.append(g.document.createTextNode('Catálogo indisponível. '));
  const link=g.document.createElement('a');link.href=catalogEndpoint+'/product/'+code;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Consultar diretamente';status.append(link);
 }).finally(()=>{if(button.isConnected)button.disabled=false;});
}
if(typeof g.document?.addEventListener==='function')g.document.addEventListener('click',catalogClick);
function fields(row,form={}){
 const v=form[row.number]||{};
 const price=row.unitPriceCents??row.suggested?.unitPriceCents??row.partialPrice??null;
 return {name:v.name??row.nameHint,quantity:v.quantity??(row.quantity??row.suggested?.quantity??row.partialQuantity?.quantity??''),unit:v.unit??(row.unit||row.suggested?.unit||row.partialQuantity?.unit||''),unitPrice:v.unitPrice??(price===null?'':(price/100).toFixed(2)),code:v.code??row.code};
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
  items.push({name,quantity,unit,unitPrice,total:row.amountCents/100,code,nameReviewed:true});
 }
 if(items.length!==e.rows.length||items.reduce((s,v)=>s+Math.round(v.total*100),0)!==e.totalCents)return {error:'Os produtos não conciliam com o total.'};
 return {items};
}
function render(e,form,checked,esc){
 const reconciled=e.rows.filter(r=>r.quantity!==null).length;
 let h='<p class="ag-note">Alícia recuperou '+e.rows.length+' linhas e conciliou '+fmt(e.totalCents)+' com o QR. '+reconciled+' quantidades conciliadas; confira os demais campos. Nenhum gasto foi salvo.</p><details><summary>Conferir '+e.rows.length+' produtos</summary><p class="ocr-hint">Corrija nomes e quantidades conforme a nota. Para salvar só o total, deixe a opção de incluir produtos desmarcada.</p>';
 for(const row of e.rows){
  const f=fields(row,form),id='vision-'+row.number+'-',input=(k,label,mode='text')=>'<label>'+label+'<input id="'+id+k+'" inputmode="'+mode+'" maxlength="'+(k==='name'?120:20)+'" value="'+esc(f[k])+'" autocomplete="off"></label>';
  h+='<div style="border-top:1px solid var(--border, #334155);padding:10px 0"><div class="nfce-row"><span>Item '+row.number+'</span><b>'+fmt(row.amountCents)+'</b></div>'+input('name','Produto (conferir)')+'<div class="ocr-pair">'+input('quantity','Quantidade','decimal')+'<label>Unidade<select id="'+id+'unit"><option value="">Selecione</option>'+units.map(u=>'<option'+(u===f.unit?' selected':'')+'>'+u+'</option>').join('')+'</select></label></div>';
  if(row.nameSource&&row.nameSource!=='ocr')h+='<p class="ocr-hint">'+(row.nameSource==='confirmed-history'?'Nome sugerido pelo seu histórico':row.nameSource==='repeated-code'?'Nome sugerido pelo código repetido nesta nota':row.nameSource==='similar-text'?'Nome sugerido por trechos semelhantes nesta nota':'Abreviação interpretada')+(row.rawName&&row.rawName!==row.nameHint?' · Lido: '+esc(row.rawName):'')+'</p>';
  if(row.quantityHint)h+='<p class="ocr-hint">Quantidade sugerida: '+esc(row.quantityHint)+' · '+(row.suggested?'preenchida para sua conferência, não validada':'confira na nota')+'.</p>';
  if(!row.suggested&&row.quantity===null&&(row.partialQuantity||row.partialPrice!==null&&row.partialPrice!==undefined))h+='<p class="ocr-hint">'+(row.partialQuantity?'Quantidade e unidade lidas: confira o preço.':'Preço unitário lido: confira a quantidade e unidade.')+' Ainda não conciliado.</p>';
  h+='<div class="ocr-pair">'+input('unitPrice','Preço unitário (R$)','decimal')+input('code','Código (opcional)','numeric')+'</div>';
  const hints=row.auxiliaryHints||{},labels={name:'nome',code:'código',quantity:'quantidade',unitPrice:'preço'};
  const independent=Object.keys(labels).filter(k=>hints[k]&&(k==='quantity'||k==='unitPrice'?row.quantity===null:k==='code'?!row.code:true)).map(k=>labels[k]+': '+hints[k]);
  if(independent.length)h+='<p class="ocr-hint">Ocrs · sugestão independente: '+esc(independent.join(' · '))+' (conferir na nota).</p>';
  h+='<button type="button" class="ag-btn" data-vision-catalog="'+row.number+'">Consultar produto</button><p class="ocr-hint" id="'+id+'catalog-status" role="status"></p></div>';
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
 const qty=e.rows.filter(r=>r.quantity!==null).length,codes=e.rows.filter(r=>r.code).length,interpreted=e.rows.filter(r=>r.nameSource&&r.nameSource!=='ocr').length;
 let out='Nesta nota, o total lido do QR é '+fmt(e.totalCents)+' em '+e.date.split('-').reverse().join('/')+'. São '+e.rows.length+' linhas conciliadas (não necessariamente '+e.rows.length+' unidades), '+qty+' quantidades conciliadas e '+codes+' códigos com dígito verificador válido. '+interpreted+' nomes têm interpretação ou sugestão do histórico.';
 if(/\b(falta|faltam|pendentes?|incomplet[oa]s?|conferir|revisar)\b/.test(t)){
  const pending=e.rows.filter(r=>r.quantity===null);
  if(pending.length)out+='\nQuantidades ou preços a conferir: '+pending.map(r=>'item '+r.number+(r.suggested?' (sugestão a conferir)':r.partialQuantity?' (preço unitário)':r.partialPrice!==null&&r.partialPrice!==undefined?' (quantidade e unidade)':' (quantidade, unidade e preço)')).join('; ')+'.';
  else out+='\nTodas as quantidades e preços unitários conciliam; ainda confira os nomes.';
 }else if(/\b(produtos?|itens|comprei|lista|quais)\b/.test(t))out+='\n'+e.rows.map(r=>'Item '+r.number+' — '+(r.nameHint||'nome a conferir')+' · '+fmt(r.amountCents)).join('\n');
 return out+'\nOs nomes ainda precisam de conferência. Pagamento e autorização fiscal não estão confirmados; a compra ainda não foi salva.';
}
g.AlicerceVisionBridge=Object.freeze({fromResult,capture,review,render,answerDraft,expandProduct,interpretRows,catalog,catalogCode,catalogResult,lookupCatalog});
})(typeof window!=='undefined'?window:globalThis);
