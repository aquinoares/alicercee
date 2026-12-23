import {defineConfig} from 'vite';
import {resolve} from 'node:path';
const alias=[{find:/^onnxruntime-web$/,replacement:'onnxruntime-web/wasm'}];
// Both explicit wasmPaths in the workers and the bundler's default fallback
// reference the same physical WASM asset. The rest keep hashed names.
const assetFileNames=asset=>{
  const names=asset.names?.length?asset.names:[asset.name];
  return names.some(name=>name?.endsWith('ort-wasm-simd-threaded.wasm'))?
    'runtime/ort-wasm-simd-threaded.wasm':'assets/[name]-[hash][extname]';
};
export default defineConfig({
  base:'./',resolve:{alias},
  worker:{
    format:'es',
    rollupOptions:{output:{entryFileNames:'assets/[name]-[hash].js',assetFileNames}},
    plugins:()=>[{name:'ort-wasm-alias',resolveId(source){if(source==='onnxruntime-web')return this.resolve('onnxruntime-web/wasm',undefined,{skipSelf:true})}}]
  },
  build:{target:'es2022',sourcemap:false,rollupOptions:{
    input:{index:resolve('index.html'),'vision-engine':resolve('vision-engine.mjs')},
    output:{assetFileNames,entryFileNames:chunk=>chunk.name==='vision-engine'?'assets/vision-engine.js':'assets/[name]-[hash].js'}
  }}
});
