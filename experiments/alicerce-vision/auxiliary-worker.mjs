import * as ort from 'onnxruntime-web/wasm';
import {validImage,uvInput,uvOutput,ocrsInput,ctcDecode,fetchCheckedModel} from './auxiliary-models.mjs';
const sessions=new Map();
async function session(key,base){
 if(!sessions.has(key)){
  ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths=new URL('runtime/',base).href;
  sessions.set(key,fetchCheckedModel(key,base).then(bytes=>ort.InferenceSession.create(bytes,{executionProviders:['wasm'],graphOptimizationLevel:'all'})).catch(e=>{sessions.delete(key);throw e;}));
 }
 return sessions.get(key);
}
async function run(s,input){
 const result=await s.run({[s.inputNames[0]]:new ort.Tensor('float32',input.data,input.dims)});
 return result[s.outputNames[0]];
}
self.onmessage=async({data:m})=>{
 try{
  if(m.kind==='uvdoc'){
   const image={width:m.width,height:m.height,data:new Uint8ClampedArray(m.pixels)};
   // Protect low-memory mobile browsers: the input is intentionally bounded.
   if(!validImage(image,1600000)||Math.max(image.width,image.height)>1800)throw Error('Imagem muito grande para correção local');
   const s=await session('uvdoc',m.base),out=uvOutput(await run(s,uvInput(image)),image.width,image.height);
   self.postMessage({id:m.id,width:out.width,height:out.height,pixels:out.data.buffer},[out.data.buffer]);
  }else if(m.kind==='ocrs'){
   if(!Array.isArray(m.crops)||m.crops.length>6)throw Error('Recortes auxiliares inválidos');
   const s=await session('ocrs',m.base),results=[];
   for(const c of m.crops)results.push(ctcDecode(await run(s,ocrsInput({width:c.width,height:c.height,data:new Uint8ClampedArray(c.pixels)}))));
   self.postMessage({id:m.id,results});
  }
 }catch(e){self.postMessage({id:m.id,error:String(e?.message||e)});}
};
