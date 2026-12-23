import assert from 'node:assert/strict';
import {readFile,readdir,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const runtime='ort-wasm-simd-threaded.wasm';
const source=await readFile(join('node_modules/onnxruntime-web/dist',runtime));
const expected=digest(source);
const canonical=join('dist/runtime',runtime);
assert.equal(digest(await readFile(canonical)),expected,'Canonical runtime is byte-identical to the pinned dependency');
assert.equal(digest(await readFile('dist/runtime/ort-wasm-simd-threaded.mjs')),
  digest(await readFile('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs')),'Runtime JS companion intact');
async function files(dir){
  const entries=await readdir(dir,{withFileTypes:true});
  return (await Promise.all(entries.map(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]))).flat();
}
const paths=await files('dist');
const copies=[];
for(const file of paths.filter(f=>f.endsWith('.wasm'))){
  if((await stat(file)).size===source.length&&digest(await readFile(file))===expected)copies.push(file);
}
assert.deepEqual(copies,[canonical],'Deploy exactly one copy of the shared inference runtime');
const chunks=await Promise.all(paths.filter(f=>f.startsWith('dist/assets/')&&f.endsWith('.js')).map(async f=>[f,await readFile(f,'utf8')]));
assert.ok(chunks.some(([,js])=>js.includes('../runtime/'+runtime)),'Bundled fallbacks reference the shared runtime');
assert.ok(chunks.every(([,js])=>!(/ort-wasm-simd-threaded-[\w-]+\.wasm/.test(js))),'No generated chunk references a deleted duplicate');
console.log('Shared WASM verified: one byte-identical '+source.length+' byte runtime, runtime companion and fallback URLs intact.');
