import { mkdirSync, copyFileSync, existsSync, readdirSync, cpSync } from 'node:fs';
import { join } from 'node:path';
const source='node_modules/rrule';
const output='assets/vendor';
mkdirSync(output,{recursive:true});
copyFileSync('node_modules/jsqr/dist/jsQR.js',join(output,'jsQR.js'));
copyFileSync('node_modules/jsqr/LICENSE',join(output,'jsQR-LICENSE.txt'));
const bundle=join(source,'dist/es5/rrule.min.js');
if(!existsSync(bundle))throw new Error('Pinned RRule browser bundle not found');
copyFileSync(bundle,join(output,'rrule.min.js'));
const license=readdirSync(source).find(n=>/^licen[cs]e(?:\..*)?$/i.test(n));
if(!license)throw new Error('RRule license missing');
copyFileSync(join(source,license),join(output,'rrule-LICENSE.txt'));
console.log('RRule browser bundle and license copied to local assets.');
const dineroSource='node_modules/dinero.js';
const dineroBundle=join(dineroSource,'dist/umd/index.production.js');
if(!existsSync(dineroBundle))throw new Error('Pinned Dinero browser bundle missing');
copyFileSync(dineroBundle,join(output,'dinero.min.js'));
const dineroLicense=readdirSync(dineroSource).find(n=>/^licen[cs]e(?:\..*)?$/i.test(n));
if(dineroLicense)copyFileSync(join(dineroSource,dineroLicense),join(output,'dinero-LICENSE.txt'));
if(!existsSync(join(output,'dinero-LICENSE.txt')))throw new Error('Dinero license missing');
console.log('Dinero 2.0.2 browser bundle and license copied to local assets.');

// OCR engine and Portuguese model, all served by this deployment.
const ocrOutput=join(output,'ocr'),coreOutput=join(ocrOutput,'core'),langOutput=join(ocrOutput,'lang');
mkdirSync(coreOutput,{recursive:true});mkdirSync(langOutput,{recursive:true});
for(const file of ['tesseract.min.js','worker.min.js'])copyFileSync(join('node_modules/tesseract.js/dist',file),join(ocrOutput,file));
const coreSource='node_modules/tesseract.js-core';
const coreFiles=readdirSync(coreSource).filter(n=>/^tesseract-core.*\.(?:wasm|wasm\.js)$/.test(n));
if(!coreFiles.length)throw new Error('OCR WASM files missing');
for(const file of coreFiles)copyFileSync(join(coreSource,file),join(coreOutput,file));
const langSource='node_modules/@tesseract.js-data/por';
const model=join(langSource,'4.0.0_best_int','por.traineddata.gz');
if(!existsSync(model))throw new Error('Portuguese OCR model missing');
copyFileSync(model,join(langOutput,'por.traineddata.gz'));
for(const [source,target] of [['node_modules/tesseract.js','Tesseract-LICENSE.txt'],[coreSource,'Tesseract-core-LICENSE.txt'],[langSource,'Tesseract-por-LICENSE.txt']]){
 const file=readdirSync(source).find(n=>/^licen[cs]e(?:\..*)?$/i.test(n));
 if(file)copyFileSync(join(source,file),join(ocrOutput,target));
 else if(!existsSync(join(ocrOutput,target)))throw new Error('Missing OCR license: '+target);
}
console.log('Tesseract 7 + WASM + Portuguese model bundled for local browser processing.');

// Only publish the application's static files, never source tests or database scripts.
const tslibLicense=readdirSync('node_modules/tslib').find(n=>/^license(?:\..*)?$/i.test(n));
if(tslibLicense)copyFileSync(join('node_modules/tslib',tslibLicense),join(output,'tslib-LICENSE.txt'));
mkdirSync('public',{recursive:true});
for(const file of ['index.html','manifest.webmanifest'])copyFileSync(file,join('public',file));
for(const dir of ['assets','icons','videos'])cpSync(dir,join('public',dir),{recursive:true});
console.log('Static public directory generated with application assets and bundled dependencies.');
