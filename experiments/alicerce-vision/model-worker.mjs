import {PaddleOCR} from '@paddleocr/paddleocr-js';
import cvModule from '@techstark/opencv-js';
const version='alicerce-vision-v1-ppocrv5';
let pending=null;
const models={
  det:{path:'models/ppocrv5-det-78105604.tar',sha:'781056046c9ed77a15c94681605db6a0f62317c2e9cce6931c71da2478d4bc30'},
  rec:{path:'models/ppocrv5-latin-0fd86341.tar',sha:'0fd8634124d871d25492311da077517ba3b4277ea67a0dec9e46ce537978c7cb'}
};
async function start(base){
  const origin=new URL(base);
  if(origin.origin!==location.origin)throw Error('Origem do modelo inválida');
  const urls=Object.fromEntries(Object.entries(models).map(([k,v])=>[k,new URL(v.path,origin).href]));
  const allow=new Map(Object.entries(models).map(([k,v])=>[urls[k],v.sha]));
  const modelFetch=async input=>{
    const url=new URL(typeof input==='string'?input:input.url,origin).href,expected=allow.get(url);
    if(!expected)throw Error('Recurso de visão não permitido');
    let cache=null;
    try{cache=await caches.open(version)}catch{}
    let response=cache?await cache.match(url):null;
    const fromCache=!!response;
    if(!response)response=await fetch(url,{credentials:'omit',cache:'force-cache',redirect:'error'});
    if(!response.ok)throw Error('Modelo indisponível: '+response.status);
    const data=await response.arrayBuffer();
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
    if(hash!==expected){if(cache)await cache.delete(url);throw Error('Integridade do modelo inválida');}
    if(cache&&!fromCache){try{await cache.put(url,new Response(data,{headers:{'Content-Type':'application/x-tar'}}));}catch{}}
    return new Response(data);
  };
  const ocr=await PaddleOCR.create({textDetectionModelName:'PP-OCRv5_mobile_det',textDetectionModelAsset:{url:urls.det},textRecognitionModelName:'latin_PP-OCRv5_mobile_rec',textRecognitionModelAsset:{url:urls.rec},textRecognitionBatchSize:4,fetch:modelFetch,worker:false,ortOptions:{backend:'wasm',numThreads:1,wasmPaths:new URL('runtime/',origin).href,simd:true}});
  // This OpenCV release exports an initialized module with a self-resolving
  // thenable; only await a real Promise, not the module itself.
  const cv=cvModule instanceof Promise?await cvModule:cvModule;
  if(!cv?.Mat){await ocr.dispose();throw Error('Visão computacional indisponível');}
  return {ocr,cv};
}
self.onmessage=async({data:m})=>{
  if(m.type!=='predict'&&m.type!=='details')return;
  let mat;
  try{
    if(!pending)pending=start(m.base).catch(e=>{pending=null;throw e});
    const {ocr,cv}=await pending;
    if(m.type==='details'){
      // Pinned SDK 0.4.2 exposes this recognizer on its runner. If that
      // implementation changes, retain the first-pass result.
      if(typeof ocr.recModel?.predict!=='function')throw Error('Leitura localizada indisponível');
      if(!Array.isArray(m.crops)||m.crops.length>12)throw Error('Regiões inválidas');
      const mats=[];
      try{
        for(const c of m.crops){
          if(!Number.isInteger(c.width)||!Number.isInteger(c.height)||c.width*c.height>100000||c.pixels.byteLength!==c.width*c.height*4)throw Error('Recorte inválido');
          mats.push(cv.matFromArray(c.height,c.width,cv.CV_8UC4,new Uint8Array(c.pixels)));
        }
        const results=await ocr.recModel.predict(cv,mats,{batchSize:4});
        self.postMessage({id:m.id,results});
      }finally{mats.forEach(x=>x.delete())}
      return;
    }
    if(!Number.isInteger(m.width)||!Number.isInteger(m.height)||m.width*m.height>3200000||m.pixels.byteLength!==m.width*m.height*4)throw Error('Imagem inválida');
    mat=cv.matFromArray(m.height,m.width,cv.CV_8UC4,new Uint8Array(m.pixels));
    const [r]=await ocr.predict(mat,{textDetLimitSideLen:1536,textDetLimitType:'max',textDetMaxSideLimit:2048,textRecScoreThresh:.35,textDetThresh:.25,textDetBoxThresh:.45});
    self.postMessage({id:m.id,items:r.items,metrics:r.metrics});
  }catch(e){self.postMessage({id:m.id,error:String(e?.message||e)});}
  finally{mat?.delete();}
};
