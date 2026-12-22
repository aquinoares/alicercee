import jsQR from 'jsqr';
import '../../assets/nfce-sp.js';
import '../../assets/alicerce-receipt-vision.js';
import {bands,offsetItems,priceEvidence} from './spatial-receipt.mjs';
import {detailPlan,cropDetail,reconcileDetails} from './detail-receipt.mjs';
const V=globalThis.AlicerceReceiptVision,N=globalThis.AlicerceNfceSP;
let worker=null,sequence=0;
function requestMessage(payload,transfer){
  if(!worker)worker=new Worker(new URL('./model-worker.mjs',import.meta.url),{type:'module'});
  const id=++sequence;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{cleanup();worker?.terminate();worker=null;reject(Error('O leitor excedeu o tempo de leitura.'));},90000);
    const cleanup=()=>{clearTimeout(timer);worker?.removeEventListener('message',message);worker?.removeEventListener('error',error);};
    const message=e=>{if(e.data.id!==id)return;cleanup();e.data.error?reject(Error(e.data.error)):resolve(e.data);};
    const error=e=>{cleanup();reject(Error(e.message||'Falha no leitor'));};
    worker.addEventListener('message',message);worker.addEventListener('error',error);
    worker.postMessage({...payload,id,base:new URL('./',location.href).href},transfer);
  });
}
function request(pixels,w,h){return requestMessage({type:'predict',width:w,height:h,pixels:pixels.buffer},[pixels.buffer]);}
async function readDetails(image,items,reading,onProgress){
 const plan=detailPlan(items,reading,image.width,image.height);
 if(!plan.length)return reconcileDetails(reading,[]);
 const results=[];const start=performance.now();
 for(let i=0;i<plan.length;i+=12){
  if(performance.now()-start>50000)break;
  const specs=plan.slice(i,i+12),crops=specs.map(spec=>{const c=cropDetail(image,spec);return {width:c.width,height:c.height,pixels:c.data.buffer};});
  onProgress('Refinando produtos · '+Math.round(i/plan.length*100)+'%');
  const response=await requestMessage({type:'details',crops},crops.map(c=>c.pixels));
  response.results.forEach((r,j)=>results.push({...specs[j],...r}));
 }
 return {...reconcileDetails(reading,results),detailStatus:results.length===plan.length?'completed':'partial'};
}
function imagePixels(img){
  const w=img.width,h=img.height,scale=Math.min(1,1800/Math.max(w,h));
  const canvas=document.createElement('canvas');canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,canvas.width,canvas.height);
  return ctx.getImageData(0,0,canvas.width,canvas.height);
}
function tilePixels(prepared,b){
  const out=new Uint8ClampedArray(b.width*b.height*4);
  for(let j=0;j<b.height;j++)out.set(prepared.data.subarray(((b.y+j)*prepared.width+b.x)*4,((b.y+j)*prepared.width+b.x+b.width)*4),j*b.width*4);
  return out;
}
export async function analyze(file,onProgress=()=>{}){
  if(!file||file.size>12*1024*1024||!['image/jpeg','image/webp','image/png','image/bmp'].includes(file.type))throw Error('Selecione uma imagem JPG, PNG ou WebP de até 12 MB.');
  const start=performance.now();
  const bitmap=await createImageBitmap(file);let original;
  try{original=imagePixels(bitmap);}finally{bitmap.close()}
  onProgress('Identificando QR Code…');
  const direct=jsQR(original.data,original.width,original.height,{inversionAttempts:'attemptBoth'});
  const raw=N.link(direct?.data)?direct.data:await V.scanTiles(original.data,original.width,original.height,jsQR,{yieldFrame:()=>new Promise(r=>setTimeout(r,0))});
  const qr=N.link(raw);
  const prepared=V.enhance(original.data,original.width,original.height);
  const plan=bands(prepared.width,prepared.height).slice(0,8);
  let items=[],reading={status:'incomplete',rows:[]},passes=0,modelMs=0;
  for(const band of plan){
    onProgress(passes===0?'Preparando motor visual local…':'Lendo região '+(passes+1)+' de '+plan.length+'…');
    const pixels=tilePixels(prepared,band);
    const res=await request(pixels,band.width,band.height);
    items.push(...offsetItems(res.items,band.x,band.y));passes++;modelMs+=res.metrics.totalMs;
    reading=priceEvidence(items,prepared.width,qr?.offline?qr.amountCents:null);
    if(reading.status==='prices-reconciled')break;
  }
  if(reading.status==='prices-reconciled'){
    try{reading=await readDetails(prepared,items,reading,onProgress)}catch{reading={...reading,detailStatus:'unavailable'};}
  }
  return {date:qr?.offline?qr.date:'',amountCents:qr?.offline?qr.amountCents:null,reading,regions:items.length,passes,modelMs:Math.round(modelMs),elapsedMs:Math.round(performance.now()-start)};
}
const input=document.querySelector('#file'),status=document.querySelector('#status'),output=document.querySelector('#output'),clear=document.querySelector('#clear');
const money=cents=>Number.isInteger(cents)?(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'Não confirmado';
let running=false;
input.addEventListener('change',async()=>{
 if(running||!input.files?.length)return;
 running=true;input.disabled=true;clear.disabled=true;output.replaceChildren();status.textContent='Iniciando…';delete window.__visionResult;delete window.__visionError;
 try{
  const r=await analyze(input.files[0],t=>status.textContent=t);
  // Test hook exposes only the result of this local read; no storage or upload.
  window.__visionResult=r;
  const title=document.createElement('h2');title.textContent=r.reading.status==='prices-reconciled'?'Valores conciliados':'Dados a conferir';output.append(title);
  const p=document.createElement('p');p.textContent='QR: '+money(r.amountCents)+(r.date?' · '+r.date.split('-').reverse().join('/'):'')+' · '+r.passes+' regiões';output.append(p);
  const note=document.createElement('p');note.className='warning';note.textContent='Descrições são sugestões de OCR. Quantidades conciliadas passaram pela conferência aritmética. Sugestões e campos pendentes precisam de revisão. Códigos passam pelo dígito verificador. Nenhum gasto é salvo.';output.append(note);
  if(r.reading.detailStatus){const d=document.createElement('p');d.textContent=(r.reading.codesRead||0)+' códigos lidos · '+(r.reading.quantitiesReconciled||0)+' quantidades conciliadas · '+(r.reading.descriptionsRead||0)+' descrições refinadas';output.append(d);if(r.reading.detailStatus!=='completed'){const w=document.createElement('small');w.textContent='Leitura detalhada '+(r.reading.detailStatus==='partial'?'parcial':'indisponível para esta nota')+'. Os valores da primeira leitura foram preservados.';output.append(w);}}
  for(const line of r.reading.rows){
   const row=document.createElement('div');row.className='receipt-row';
   const left=document.createElement('div'),main=document.createElement('strong'),hint=document.createElement('small');
   main.textContent='Item '+String(line.number).padStart(2,'0');hint.textContent=line.labelHint||'Descrição não confirmada';left.append(main,hint);
   const details=document.createElement('small');details.textContent=[line.code?'GTIN '+line.code:'Código a conferir',line.quantity!==null?line.quantity.toLocaleString('pt-BR')+' '+line.unit+' × '+money(line.unitPriceCents):line.quantityHint?'Qtd. sugerida: '+line.quantityHint.quantity.toLocaleString('pt-BR')+' '+line.quantityHint.unit+' (conferir)':'Qtd. a conferir'].join(' · ');left.append(details);
   const amount=document.createElement('b');amount.textContent=money(line.amountCents);row.append(left,amount);output.append(row);
  }
  status.textContent='Leitura concluída · '+(r.elapsedMs/1000).toFixed(1)+' s · '+r.regions+' regiões detectadas';
 }catch(e){status.textContent='Leitura indisponível: '+e.message;window.__visionError=e.message;}
 finally{running=false;input.disabled=false;clear.disabled=false;input.value='';}
});
clear.addEventListener('click',()=>{output.replaceChildren();delete window.__visionResult;delete window.__visionError;status.textContent='Selecione um comprovante.';worker?.terminate();worker=null;});
