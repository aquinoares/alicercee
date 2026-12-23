// Local auxiliary recognition. Ocrs code/model by Robert Knight, adapted to
// use the existing ONNX Runtime. Model license CC BY-SA 4.0, unmodified weights.
// UVDoc model by PaddlePaddle; ONNX export by Monkt, Apache-2.0.
export const AUX_MODELS={
 uvdoc:{file:'uvdoc-3f5ec09f.onnx',sha:'3f5ec09f1c6c5947ae7cc8db93ed7dd6dd2d164d3d99a6a70387c98848cfb00c',size:31684112,url:'https://huggingface.co/monkt/paddleocr-onnx/resolve/e1943cc/preprocessing/doc-unwarping/UVDoc.onnx'},
 ocrs:{file:'ocrs-rec-3774cdfe.onnx',sha:'3774cdfe8ba082a17c181d5ab0698f3ff2fd0def07cd2b9134faec9b1a191919',size:9713787,url:'https://huggingface.co/robertknight/ocrs/resolve/df0edd170279ab971b53e094c627255a87e1a503/text-rec-checkpoint-s52qdbqt.onnx'}
};
// Alphabet as published by the model author. Label zero is the CTC blank.
export const OCRS_ALPHABET=' 0123456789!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~EABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export function validImage(image,max=3200000){
 return !!image&&Number.isInteger(image.width)&&Number.isInteger(image.height)&&image.width>0&&image.height>0&&image.width*image.height<=max&&image.data?.length===image.width*image.height*4;
}
export function uvInput(image){
 if(!validImage(image))throw Error('Imagem UVDoc inválida');
 const {width:w,height:h,data}=image,n=w*h,buffer=new Float32Array(n*3);
 // PaddleX WarpRunnerPredictor uses normalized BGR CHW.
 for(let p=0;p<n;p++){buffer[p]=data[p*4+2]/255;buffer[n+p]=data[p*4+1]/255;buffer[n*2+p]=data[p*4]/255;}
 return {data:buffer,dims:[1,3,h,w]};
}
export function uvOutput(tensor,w,h){
 if(tensor.dims.join(',')!==[1,3,h,w].join(',')||tensor.data.length!==w*h*3)throw Error('Formato UVDoc inesperado');
 const n=w*h,output=new Uint8ClampedArray(n*4),a=tensor.data;
 for(let p=0;p<n;p++){if(!Number.isFinite(a[p])||!Number.isFinite(a[p+n])||!Number.isFinite(a[p+2*n]))throw Error('Imagem UVDoc inválida');
 output[p*4]=a[p+2*n]*255;output[p*4+1]=a[p+n]*255;output[p*4+2]=a[p]*255;output[p*4+3]=255;}
 return {width:w,height:h,data:output};
}
export function ocrsInput(image){
 if(!validImage(image,100000))throw Error('Recorte Ocrs inválido');
 const h=64,w=clamp(Math.round(h*image.width/image.height),16,1200),out=new Float32Array(w*h);
 // Bilinear luminance interpolation; model expects grayscale [-.5,.5].
 const gray=(x,y)=>{const i=(y*image.width+x)*4;return (image.data[i]*.299+image.data[i+1]*.587+image.data[i+2]*.114)/255-.5;};
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const sx=clamp((x+.5)*image.width/w-.5,0,image.width-1),sy=clamp((y+.5)*image.height/h-.5,0,image.height-1);
  const x0=Math.floor(sx),y0=Math.floor(sy),x1=Math.min(x0+1,image.width-1),y1=Math.min(y0+1,image.height-1),fx=sx-x0,fy=sy-y0;
  out[y*w+x]=(gray(x0,y0)*(1-fx)+gray(x1,y0)*fx)*(1-fy)+(gray(x0,y1)*(1-fx)+gray(x1,y1)*fx)*fy;
 }
 return {data:out,dims:[1,1,h,w]};
}
export function ctcDecode(tensor){
 const [steps,batch,classes]=tensor.dims;
 if(batch!==1||classes!==OCRS_ALPHABET.length+1||!Number.isInteger(steps)||steps<1||steps>1500||tensor.data.length!==steps*classes)throw Error('Formato Ocrs inesperado');
 let text='',prev=0,min=1;
 for(let i=0;i<steps;i++){
  let best=0,score=-Infinity;
  for(let j=0;j<classes;j++){const v=tensor.data[i*classes+j];if(!Number.isFinite(v))throw Error('Ocrs retornou valores inválidos');if(v>score){best=j;score=v;}}
  if(best!==0&&best!==prev){text+=OCRS_ALPHABET[best-1];min=Math.min(min,Math.exp(Math.min(0,score)));}
  prev=best;
 }
 return {text:text.trim(),score:text.trim()?min:0};
}
export async function fetchCheckedModel(key,base,fetcher=fetch){
 const model=AUX_MODELS[key];if(!model)throw Error('Modelo auxiliar não permitido');
 const origin=new URL(base);if(typeof location!=='undefined'&&origin.origin!==location.origin)throw Error('Origem inválida');
 const url=new URL('models/'+model.file,origin).href;
 let cache=null;try{cache=await caches.open('alicerce-auxiliary-v1')}catch{}
 let response=cache?await cache.match(url):null,wasCached=!!response;
 if(!response)response=await fetcher(url,{credentials:'omit',redirect:'error',cache:'force-cache'});
 if(!response.ok)throw Error('Modelo auxiliar indisponível');
 const buffer=await response.arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),x=>x.toString(16).padStart(2,'0')).join('');
 if(buffer.byteLength!==model.size||hash!==model.sha){if(cache)await cache.delete(url);throw Error('Integridade do modelo auxiliar inválida');}
 if(cache&&!wasCached)try{await cache.put(url,new Response(buffer,{headers:{'Content-Type':'application/octet-stream'}}));}catch{}
 return new Uint8Array(buffer);
}
