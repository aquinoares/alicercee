import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {AUX_MODELS} from './auxiliary-models.mjs';
const base='https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/';
const models=[
 ['PP-OCRv5_mobile_det_onnx_infer.tar','ppocrv5-det-78105604.tar','781056046c9ed77a15c94681605db6a0f62317c2e9cce6931c71da2478d4bc30'],
 ['latin_PP-OCRv5_mobile_rec_onnx_infer.tar','ppocrv5-latin-0fd86341.tar','0fd8634124d871d25492311da077517ba3b4277ea67a0dec9e46ce537978c7cb']
];
await mkdir('public/models',{recursive:true});await mkdir('public/runtime',{recursive:true});
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
for(const [source,file,sha] of models){
 const target=resolve('public/models',file);
 let current;try{current=await readFile(target)}catch{}
 if(current&&digest(current)===sha){console.log('Verified local asset',file);continue;}
 const temp=target+'.part';
 // Public model artifacts only, never user data. Fail closed on hash mismatch.
 execFileSync('curl',['--fail','--silent','--show-error','--location','--max-time','120','--retry','2',base+source,'--output',temp],{stdio:'inherit'});
 const bytes=await readFile(temp);
 if(digest(bytes)!==sha)throw Error('Model asset changed: '+source);
 await writeFile(target,bytes);
 const {unlink}=await import('node:fs/promises');await unlink(temp);
 console.log('Verified model',file,bytes.length,'bytes');
}
for(const name of ['ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm']){
 await copyFile(resolve('node_modules/onnxruntime-web/dist',name),resolve('public/runtime',name));
}

// Auxiliary models remain separate and byte-identical to their published
// versions. They are downloaded by the browser only if used.
for(const model of Object.values(AUX_MODELS)){
 const target=resolve('public/models',model.file);
 let existing;try{existing=await readFile(target)}catch{}
 if(existing&&existing.length===model.size&&digest(existing)===model.sha){console.log('Verified optional model',model.file);continue;}
 const temp=target+'.part';
 execFileSync('curl',['--fail','--silent','--show-error','--location','--max-time','150','--retry','2',model.url,'--output',temp],{stdio:'inherit'});
 const bytes=await readFile(temp);
 if(bytes.length!==model.size||digest(bytes)!==model.sha)throw Error('Optional model asset changed: '+model.file);
 await writeFile(target,bytes);
 const {unlink}=await import('node:fs/promises');await unlink(temp);
}
await mkdir('public/licenses',{recursive:true});
await copyFile(resolve('node_modules/scanic/LICENSE'),resolve('public/licenses/Scanic-MIT.txt'));
await writeFile(resolve('public/licenses/auxiliary-models.txt'),`Scanic 1.8.0 by marquaye (MIT): https://github.com/marquaye/scanic
UVDoc by PaddlePaddle, ONNX export by Monkt (Apache-2.0): https://huggingface.co/monkt/paddleocr-onnx/tree/e1943cc
Ocrs recognition model text-rec-checkpoint-s52qdbqt by Robert Knight (CC BY-SA 4.0): https://huggingface.co/robertknight/ocrs/tree/df0edd170279ab971b53e094c627255a87e1a503
License: https://creativecommons.org/licenses/by-sa/4.0/
The model weights are unmodified. The Alicerce adapter preprocesses and decodes inputs/outputs; model weights are separate from app code.
Open Food Facts: product data (ODbL): https://world.openfoodfacts.org/terms-of-use
`);
