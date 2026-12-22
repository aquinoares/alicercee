import {defineConfig} from 'vite';
import {resolve} from 'node:path';
const alias=[{find:/^onnxruntime-web$/,replacement:'onnxruntime-web/wasm'}];
export default defineConfig({base:'./',resolve:{alias},worker:{format:'es',rollupOptions:{output:{entryFileNames:'assets/[name]-[hash].js'}},plugins:()=>[{name:'ort-wasm-alias',resolveId(source){if(source==='onnxruntime-web')return this.resolve('onnxruntime-web/wasm',undefined,{skipSelf:true})}}]},build:{target:'es2022',sourcemap:false,rollupOptions:{input:{index:resolve('index.html'),'vision-engine':resolve('vision-engine.mjs')},output:{entryFileNames:chunk=>chunk.name==='vision-engine'?'assets/vision-engine.js':'assets/[name]-[hash].js'}}}});
