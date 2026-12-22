import jsQR from 'jsqr';
import '../../assets/nfce-sp.js';
import '../../assets/alicerce-receipt-vision.js';
import {bands,offsetItems,priceEvidence,deduplicate} from './spatial-receipt.mjs';
import {detailPlan,retryPlan,cropDetail,reconcileDetails} from './detail-receipt.mjs';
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
    worker.postMessage({...payload,id,base:new URL('../',import.meta.url).href},transfer);
  });
}
function request(pixels,w,h){return requestMessage({type:'predict',width:w,height:h,pixels:pixels.buffer},[pixels.buffer]);}
async function readDetails(image,items,reading,onProgress,cancelled){
 const plan=detailPlan(items,reading,image.width,image.height);
 if(!plan.length)return reconcileDetails(reading,[]);
 const results=[];const start=performance.now();
 async function run(specs,budget,label){
  const began=performance.now();let count=0;
  for(let i=0;i<specs.length;i+=12){
   if(cancelled?.()||performance.now()-began>budget||performance.now()-start>68000)break;
   const batch=specs.slice(i,i+12),crops=batch.map(spec=>{const c=cropDetail(image,spec);return {width:c.width,height:c.height,pixels:c.data.buffer};});
   onProgress(label+' · '+Math.round(i/specs.length*100)+'%');
   const response=await requestMessage({type:'details',crops},crops.map(c=>c.pixels));
   response.results.forEach((r,j)=>results.push({...batch[j],...r}));count+=response.results.length;
  }
  return count;
 }
 let first=0,retried=0,retry=[];
 try{
   first=await run(plan,48000,'Refinando produtos');
   const initial=reconcileDetails(reading,results);
   if(!cancelled?.()&&performance.now()-start<55000){
     retry=retryPlan(initial,plan,image.width,image.height);
     if(retry.length)retried=await run(retry,20000,'Conferindo quantidades');
   }
 }catch{/* retain complete observations even if the targeted retry fails */}
 return {...reconcileDetails(reading,results),detailStatus:first===plan.length&&retried===retry.length?'completed':'partial',retryCrops:retried};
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
export async function analyze(file,onProgress=()=>{},options={}){
  if(!file||file.size>12*1024*1024||!['image/jpeg','image/webp','image/png','image/bmp'].includes(file.type))throw Error('Selecione uma imagem JPG, PNG ou WebP de até 12 MB.');
  const check=()=>{if(options.cancelled?.())throw Error("Leitura cancelada.");};
  check();
  const start=performance.now();
  const bitmap=await createImageBitmap(file);let original;
  try{original=imagePixels(bitmap);}finally{bitmap.close()}
  onProgress('Identificando QR Code…');
  const direct=jsQR(original.data,original.width,original.height,{inversionAttempts:'attemptBoth'});
  const raw=N.link(direct?.data)?direct.data:await V.scanTiles(original.data,original.width,original.height,jsQR,{yieldFrame:()=>new Promise(r=>setTimeout(r,0))});
  const qr=N.link(raw);
  check();
  if(options.requireOffline&&!qr?.offline)return null;
  const prepared=V.enhance(original.data,original.width,original.height);
  const plan=bands(prepared.width,prepared.height).slice(0,8);
  let items=[],reading={status:'incomplete',rows:[]},passes=0,modelMs=0;
  for(const band of plan){
    check();
    onProgress(passes===0?'Preparando motor visual local…':'Lendo região '+(passes+1)+' de '+plan.length+'…');
    const pixels=tilePixels(prepared,band);
    const res=await request(pixels,band.width,band.height);
    items.push(...offsetItems(res.items,band.x,band.y));passes++;modelMs+=res.metrics.totalMs;
    reading=priceEvidence(items,prepared.width,qr?.offline?qr.amountCents:null);
    if(reading.status==='prices-reconciled')break;
  }
  if(reading.status==='prices-reconciled'){
    try{reading=await readDetails(prepared,items,reading,onProgress,options.cancelled)}catch{reading={...reading,detailStatus:'unavailable'};}
  }
  check();
  const firstPrice=reading.rows?.[0]?.priceBox;
  const upper=firstPrice?Math.min(...firstPrice.map(p=>p[1])):0;
  const header=deduplicate(items).filter(v=>v.b<upper&&v.score>=.78&&/\b(?:com[eé]rcio|g[eê]neros|aliment[ií]cios|mercad\w*|padaria|farm[aá]cia|restaurante|loja|atacad\w*)\b/i.test(v.text)&&!/\b(?:cpf|cnpj|rua|avenida|cep|telefone|consumidor)\b|@|\d{5,}/i.test(v.text)&&v.text.length<=100).sort((a,b)=>a.y-b.y||b.score-a.score);
  const merchantHint=header[0]?.text||'';
  return {merchantHint,fiscalKey:qr?.key||"",date:qr?.offline?qr.date:'',amountCents:qr?.offline?qr.amountCents:null,reading,regions:items.length,passes,modelMs:Math.round(modelMs),elapsedMs:Math.round(performance.now()-start)};
}

export function dispose(){worker?.terminate();worker=null;}
