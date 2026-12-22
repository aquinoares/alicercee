import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import '../assets/alicerce-vision-bridge.js';
const B=globalThis.AlicerceVisionBridge;
const qr={key:'synthetic',offline:true,date:'2026-11-17',amountCents:1299};
const result={fiscalKey:qr.key,date:qr.date,amountCents:1299,merchantHint:'Mercado Exemplo',reading:{status:'prices-reconciled',rows:[
 {number:1,amountCents:900,labelHint:'Leite',code:'7891000100103',quantity:2,unit:'UN',unitPriceCents:450,quantityEvidence:'arithmetic'},
 {number:2,amountCents:399,labelHint:'Lámen',quantity:1,unit:'UN',unitPriceCents:399,quantityEvidence:'unresolved',quantityHint:{quantity:1,unit:'UN'}}
]}};
const note=B.fromResult(result,qr);
assert.equal(note.merchant,'Mercado Exemplo');
assert.deepEqual(note.items,[]);
assert.equal(note.visionEvidence.rows[0].quantity,2);
assert.equal(note.visionEvidence.rows[1].quantity,null);
assert.equal(note.visionEvidence.rows[1].quantityHint,'1 UN');
assert.equal(note.paymentSuggested,undefined);
assert.equal(B.fromResult(result,{...qr,key:'other'}),null);
assert.equal(B.fromResult(result,{...qr,date:'2026-11-18'}),null);
assert.equal(B.fromResult(result,{...qr,offline:false}),null);
assert.equal(B.fromResult({...result,reading:{...result.reading,rows:[result.reading.rows[0],{...result.reading.rows[1],amountCents:398}]}},qr),null);
assert.equal(B.fromResult({...result,merchantHint:'CPF 12345678900'},qr).merchant,'');
const e=note.visionEvidence;
const form={1:{name:'Leite',quantity:'2',unit:'UN',unitPrice:'4,50',code:''},2:{name:'Lámen',quantity:'1',unit:'UN',unitPrice:'3,99',code:''}};
assert.equal(B.review(e,form,12.99,qr.date).items.length,2);
assert.equal(B.review(e,form,12.99,qr.date).items.reduce((s,it)=>s+Math.round(it.total*100),0),1299);
assert.ok(B.review(e,{...form,2:{...form[2],quantity:''}},12.99,qr.date).error);
assert.ok(B.review(e,{...form,2:{...form[2],quantity:'2'}},12.99,qr.date).error);
assert.ok(B.review(e,{...form,2:{...form[2],name:'CPF 12345678900'}},12.99,qr.date).error);
assert.ok(B.review(e,{...form,2:{...form[2],code:'00000001'}},12.99,qr.date).error);
assert.ok(B.review(e,form,13,qr.date).error);
assert.ok(B.review(e,form,12.99,'2026-11-18').error);
assert.match(B.answerDraft({visionEvidence:e},'O que comprei nesta nota?'),/Leite/);
assert.match(B.answerDraft({visionEvidence:e},'Qual o total desta nota?'),/12,99/);
assert.equal(B.answerDraft({visionEvidence:e},'Salve esta nota'), '');
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
const html=B.render(e,{},false,esc);
assert.match(html,/id="vision-2-quantity"[^>]+value=""/);
assert.match(html,/id="vision-items" > /);
const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const fn=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end));
const scripts=[...source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(v=>!/(?:\bsrc=|type=["']application\/(?:ld\+)?json)/i.test(v[1]));
for(const [_,attrs,script] of scripts)if(!/type=["']module/i.test(attrs))new vm.Script(script);
assert.match(fn('AlicerceIA.processarFoto=','function renderConferenciaEdicao'),/engine\.analyze[\s\S]*fromResult[\s\S]*revisarFiscal\(note,fiscal,ownerId\)/);
assert.match(fn('AlicerceIA.revisarFiscal=','AlicerceIA._mostrarDocumentoV2='),/visionEvidence:note\.visionEvidence/);
assert.match(fn('AlicerceIA.salvarDocumentoV2=','AlicerceIA._responderOcrIndeterminado='),/AlicerceVisionBridge\.review[\s\S]*items:visionItems\.length\?visionItems[\s\S]*Store\.addMovement\(payload\)/);
console.log('Vision integration: independent reconciliation, user confirmation, protected product persistence, draft Q&A, inline script syntax OK');

// Lexical interpretation keeps the original OCR and never inserts a missing GTIN.
assert.equal(B.expandProduct('NISSIN LAMEN GAL CAIPI').name,'NISSIN LÁMEN SABOR GALINHA CAIPIRA');
assert.equal(B.expandProduct('PRODUTO XYZ'),null);
assert.equal(B.expandProduct('CPF 12345678900'),null);
const checkDigit=s=>s+(10-[...s].reverse().reduce((n,d,i)=>n+Number(d)*(i%2?1:3),0)%10)%10;
const code=checkDigit('789000000001'),other=checkDigit('789000000002');
const example=[
 {number:1,code,labelHint:'NISSIN LAMEN GAL CAIPI',labelScore:.97},
 {number:2,code,labelHint:'NISSIN LANEH GAL CAIPI',labelScore:.92},
 {number:3,code:'',labelHint:'NISSIN LAMEM GAL CAIPI',labelScore:.92},
 {number:4,code:'',labelHint:'NISSIN LAMEN GAL CAIPI',labelScore:.89},
 {number:5,code:other,labelHint:'NISSIN LANEH GAL CAIPI',labelScore:.9},
 {number:6,code:'',codeConflict:true,labelHint:'NISSIN LANEH GAL CAIPI',labelScore:.9},
 {number:7,code:'',labelHint:'NISSIN LANEH CARNE',labelScore:.9}
];
const semantic=B.interpretRows(example,[],'user');
assert.equal(semantic[1].source,'repeated-code');
assert.equal(semantic[2].source,'similar-text');assert.equal(semantic[2].code,'');
assert.equal(semantic[4].source,'ocr');assert.equal(semantic[5].source,'ocr');assert.equal(semantic[6].source,'ocr');
assert.equal(semantic[1].raw,example[1].labelHint);
const movement=(userId,name,nameReviewed=true,status='pago')=>({userId,tipo:'despesa',status,source:'ocr-v2',analysis:{items:[{name,code,nameReviewed}]}});
const unknown=[{number:1,code,labelHint:'PR0D X',labelScore:.9}];
assert.equal(B.interpretRows(unknown,[movement('user','Leite integral 1 L')],'user')[0].name,'Leite integral 1 L');
assert.equal(B.interpretRows(unknown,[movement('other','Leite integral 1 L')],'user')[0].source,'ocr');
assert.equal(B.interpretRows(unknown,[movement('user','Leite integral 1 L',false)],'user')[0].source,'ocr');
assert.equal(B.interpretRows(unknown,[movement('user','Leite integral 1 L',true,'cancelado')],'user')[0].source,'ocr');
assert.equal(B.interpretRows(unknown,[movement('user','Leite integral 1 L'),movement('user','Leite desnatado 1 L')],'user')[0].source,'ocr');
assert.equal(B.interpretRows([{number:1,code,codeConflict:true,labelHint:'PR0D X',labelScore:.9}], [movement('user','Leite integral 1 L')],'user')[0].source,'ocr');
assert.equal(B.interpretRows([{number:1,code,labelHint:'ARROZ 5 KG',labelScore:.96}], [movement('user','Feijão 1 KG')],'user')[0].name,'ARROZ 5 KG');
const reviewed=B.review(e,form,12.99,qr.date);
assert.ok(reviewed.items.every(x=>x.nameReviewed===true));
const normalization=fn('function normalizeAlicerMovementAnalysis(value){','function alicerceIsConsumptionRecord(record){');
const normalizeContext=vm.createContext({});vm.runInContext(normalization,normalizeContext);
const normalized=normalizeContext.normalizeAlicerMovementAnalysis({items:reviewed.items});
assert.ok(normalized.items.every(x=>x.nameReviewed===true));
assert.equal(normalizeContext.normalizeAlicerMovementAnalysis({items:[{name:'Leite',nameReviewed:false}]}).items[0].nameReviewed,undefined);
const hinted={...result,reading:{...result.reading,rows:[result.reading.rows[0],{...result.reading.rows[1],quantityHint:{quantity:1,unit:'UN',unitPriceCents:399}}]}};
const hintedDraft=B.fromResult(hinted,qr);
assert.equal(hintedDraft.visionEvidence.rows[1].quantity,null);
assert.match(B.render(hintedDraft.visionEvidence,{},false,esc),/id="vision-2-quantity"[^>]+value="1"/);
assert.match(B.render(hintedDraft.visionEvidence,{},false,esc),/não validada/);
assert.match(B.render(hintedDraft.visionEvidence,{},false,esc),/id="vision-items" > /);
assert.equal(B.fromResult({...hinted,reading:{...hinted.reading,rows:[hinted.reading.rows[0],{...hinted.reading.rows[1],detailConflict:true}]}},qr).visionEvidence.rows[1].suggested,null);
console.log('Product interpretation: exact abbreviations, repeated text, code conflict, isolated reviewed history, and unconfirmed quantity suggestions OK');

// Independent partial fields assist correction, never count as a complete quantity.
const originalRow=result.reading.rows[1];
const resultWithPartial=partial=>({...result,reading:{...result.reading,rows:[result.reading.rows[0],{...originalRow,quantityHint:null,ordinalObserved:true,quantityConflict:false,unitPriceConflict:false,...partial}]}});
const priceDraft=B.fromResult(resultWithPartial({partialUnitPriceCents:399}),qr);
assert.equal(priceDraft.visionEvidence.rows[1].quantity,null);
const priceHTML=B.render(priceDraft.visionEvidence,{},false,esc);
assert.match(priceHTML,/id="vision-2-quantity"[^>]+value=""/);
assert.match(priceHTML,/id="vision-2-unitPrice"[^>]+value="3.99"/);
assert.match(priceHTML,/Ainda não conciliado/);
const quantityDraft=B.fromResult(resultWithPartial({partialQuantity:{quantity:1,unit:'UN'},unitPriceConflict:true}),qr);
const quantityHTML=B.render(quantityDraft.visionEvidence,{},false,esc);
assert.match(quantityHTML,/id="vision-2-quantity"[^>]+value="1"/);
assert.match(quantityHTML,/id="vision-2-unitPrice"[^>]+value=""/);
assert.equal(B.fromResult(resultWithPartial({partialUnitPriceCents:399,unitPriceConflict:true}),qr).visionEvidence.rows[1].partialPrice,null);
assert.equal(B.fromResult(resultWithPartial({partialQuantity:{quantity:2,unit:'UN'},partialUnitPriceCents:399}),qr).visionEvidence.rows[1].partialQuantity,null);
assert.ok(B.review(quantityDraft.visionEvidence,{...form,2:{...form[2],unitPrice:''}},12.99,qr.date).error);
console.log('Partial evidence: no inferred prices or quantities, no save until complete review, conflicting fields remain blank');

assert.match(B.answerDraft(quantityDraft,'O que falta conferir na nota?'),/item 2 \(preço unitário\)/);

// The external product catalog never looks up a fiscal key, a name or an
// invalid barcode and only returns a suggestion for the same exact code.
const publicCode='3274080005003';
assert.equal(B.catalogCode('123456789'), '');
assert.equal(B.catalogCode('00000000'), '');
assert.equal(B.catalogResult(publicCode,{code:'00000000',product:{product_name:'Wrong'}}),null);
assert.equal(B.catalogResult(publicCode,{code:publicCode,product:{product_name:'Example',product_name_pt:'Produto teste'}}).name,'Produto teste');
assert.equal(B.catalogResult(publicCode,{code:publicCode,product:{product_name:'CPF 12345678900'}}),null);
let queried=0;
assert.equal(await B.lookupCatalog('invalid',async()=>{queried++;}),null);
assert.equal(queried,0);
const catalogProduct=await B.lookupCatalog(publicCode,async(url,init)=>{
 queried++;const u=new URL(url);assert.equal(u.origin,'https://world.openfoodfacts.org');assert.ok(u.pathname.endsWith('/'+publicCode+'.json'));
 assert.equal(init.credentials,'omit');assert.equal(init.referrerPolicy,'no-referrer');assert.equal(init.body,undefined);
 return {ok:true,json:async()=>({code:publicCode,product:{product_name_pt:'Produto fictício de teste'}})};
});
assert.equal(catalogProduct.name,'Produto fictício de teste');assert.equal(queried,1);
assert.match(B.render(e,{},false,esc),/data-vision-catalog="1"/);
const alternateDraft=B.fromResult(resultWithPartial({auxiliaryHints:{quantity:'1,000 UN',unitPrice:'3,99',code:'invalid',name:'CPF 12345678900'}}),qr);
assert.equal(alternateDraft.visionEvidence.rows[1].quantity,null);
assert.equal(alternateDraft.visionEvidence.rows[1].auxiliaryHints.code,undefined);
assert.match(B.render(alternateDraft.visionEvidence,{},false,esc),/Ocrs · sugestão independente/);
assert.match(B.render(alternateDraft.visionEvidence,{},false,esc),/id="vision-2-quantity"[^>]+value=""/);
console.log('Auxiliary catalog and Ocrs: review-only evidence, exact code, mocked read-only lookup, invalid or sensitive fields rejected.');
