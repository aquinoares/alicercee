import {validImage} from './auxiliary-models.mjs';
import {cropDetail,validGTIN} from './detail-receipt.mjs';
let worker=null,seq=0;
const base=()=>new URL('../',import.meta.url).href;
function request(kind,payload,transfer,timeout){
 if(!worker)worker=new Worker(new URL('./auxiliary-worker.mjs',import.meta.url),{type:'module'});
 const current=worker,id=++seq;
 return new Promise((resolve,reject)=>{
  const clean=()=>{clearTimeout(timer);current.removeEventListener('message',message);current.removeEventListener('error',error);};
  const timer=setTimeout(()=>{clean();disposeAuxiliary();reject(Error('Tempo limite da leitura auxiliar'));},timeout);
  const message=e=>{if(e.data.id!==id)return;clean();e.data.error?reject(Error(e.data.error)):resolve(e.data);};
  const error=()=>{clean();disposeAuxiliary();reject(Error('Leitura auxiliar indisponível'));};
  current.addEventListener('message',message);current.addEventListener('error',error);
  current.postMessage({id,kind,base:base(),...payload},transfer);
 });
}
export function disposeAuxiliary(){worker?.terminate();worker=null;}
export function acceptableScan(image,result){
 if(!result?.success||result.isValid!==true||!(result.confidence>=.55)||!validImage(result.output))return false;
 const a=result.output;
 // Avoid treating a single rectangular logo or QR box as an entire receipt.
 const area=a.width*a.height/(image.width*image.height),ratio=a.height/a.width;
 return area>=.09&&area<=1.3&&ratio>=1.1&&ratio<=12&&a.width>=160&&a.height>=300;
}
export async function scanReceipt(image){
 // Only classical detector: no external CDN or secondary ML assets.
 const {scanDocument}=await import('scanic');
 const detected=await scanDocument(new ImageData(image.data,image.width,image.height),{mode:'extract',output:'imagedata',detector:'classical',maxProcessingDimension:1200,minDetectionConfidence:.55,maxDocumentAspectRatio:12});
 return {image:acceptableScan(image,detected)?detected.output:null,confidence:detected.confidence??null};
}
export async function unwarpReceipt(image){
 if(!validImage(image,1600000))return null;
 const pixels=image.data.slice().buffer;
 const r=await request('uvdoc',{width:image.width,height:image.height,pixels},[pixels],35000);
 return {width:r.width,height:r.height,data:new Uint8ClampedArray(r.pixels)};
}
// Independent evidence: never replace a reconciled field or manufacture a
// checksum. A competing valid barcode is only shown as a review suggestion.
export function auxiliaryPlan(plan,reading){
 if(reading?.status!=='prices-reconciled')return [];
 const targets=[];
 for(const row of reading.rows){
  if(row.ordinalObserved!==true)continue;
  const fields=[];
  if(!row.code||row.codeConflict)fields.push('code');
  if(row.quantity===null){fields.push('quantity');if(!row.partialUnitPriceCents)fields.push('unitPrice');}
  if(!row.labelHint||!(row.labelScore>=.85))fields.push('name');
  for(const field of fields){
   const spec=plan.find(p=>p.number===row.number&&p.field===field&&p.variant===0&&p.observed);
   if(spec)targets.push(spec);
  }
 }
 return targets.slice(0,18);
}
export function candidate(field,value){
 const text=String(value||'').trim().replace(/\s+/g,' ');
 if(!text||text.length>100||/[\u0000-\u001f]/.test(text))return '';
 if(field==='code')return validGTIN(text)?text:'';
 if(field==='quantity')return /^\d{1,4}(?:[.,]\d{1,3})?\s*(?:UN|KG|G|LT|L|ML|PC|PCT|CX)\s*[Xx.]?$/.test(text.toUpperCase())?text:'';
 if(field==='unitPrice')return /^\d{1,7}[.,]\d{2}$/.test(text)?text:'';
 if(field==='name')return /[A-Za-z]{3}/.test(text)&&!/(?:CPF|CNPJ|TOTAL|CHAVE|@|\d{8,})/i.test(text)?text:'';
 return '';
}
export function attachAuxiliary(reading,observations){
 if(reading?.status!=='prices-reconciled')return reading;
 let count=0;
 const rows=reading.rows.map(row=>{
  if(row.ordinalObserved!==true)return row;
  const hints={};
  for(const field of ['code','quantity','unitPrice','name']){
   if(field==='code'&&row.code&&!row.codeConflict||field==='quantity'&&row.quantity!==null||field==='unitPrice'&&(row.unitPriceCents!=null||row.partialUnitPriceCents!=null)||field==='name'&&row.labelScore>=.85)continue;
   const values=new Set(observations.filter(o=>o.number===row.number&&o.field===field&&o.score>=.65).map(o=>candidate(field,o.text)).filter(Boolean));
   if(values.size===1){hints[field]=[...values][0];count++;}
  }
  return Object.keys(hints).length?{...row,auxiliaryHints:hints}:row;
 });
 return {...reading,rows,auxiliaryCount:count};
}
export async function confirmLocally(image,plan,reading,onProgress,cancelled){
 const specs=auxiliaryPlan(plan,reading),observations=[],start=performance.now();
 try{
  for(let i=0;i<specs.length;i+=6){
   if(cancelled?.()||performance.now()-start>23000)break;
   const batch=specs.slice(i,i+6),crops=batch.map(spec=>{const c=cropDetail(image,spec);return {width:c.width,height:c.height,pixels:c.data.buffer};});
   onProgress('Conferindo campos com Ocrs…');
   const r=await request('ocrs',{crops},crops.map(c=>c.pixels),25000);
   r.results.forEach((o,j)=>observations.push({...batch[j],...o}));
  }
 }catch{/* Keep the evidence already obtained. */}
 finally{disposeAuxiliary();}
 return attachAuxiliary(reading,observations);
}
