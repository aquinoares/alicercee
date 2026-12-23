import {test} from 'node:test';
import assert from 'node:assert/strict';
import {uvInput,uvOutput,ocrsInput,ctcDecode,OCRS_ALPHABET} from './auxiliary-models.mjs';
import {acceptableScan,attachAuxiliary,auxiliaryPlan,candidate} from './auxiliary-vision.mjs';
const img={width:1,height:1,data:new Uint8ClampedArray([255,128,0,255])};
test('UVDoc converts BGR CHW and restores RGBA without guessing pixel values',()=>{
 const input=uvInput(img);assert.deepEqual(input.dims,[1,3,1,1]);
 assert.equal(input.data[0],0);assert.equal(input.data[2],1);
 assert.deepEqual([...uvOutput(input,1,1).data],[255,128,0,255]);
 assert.throws(()=>uvOutput({dims:[1,3,1,1],data:[NaN,0,1]},1,1));
 assert.throws(()=>uvInput({...img,width:10000}));
});
test('Ocrs uses 64-pixel height, grayscale normalization and collapses CTC repeats',()=>{
 assert.equal(OCRS_ALPHABET.length,96);
 const i=ocrsInput(img);assert.deepEqual(i.dims,[1,1,64,64]);
 const labels=[1+OCRS_ALPHABET.indexOf('1'),1+OCRS_ALPHABET.indexOf('1'),0,1+OCRS_ALPHABET.indexOf('1')];
 const raw=new Float32Array(labels.length*97).fill(-20);labels.forEach((v,n)=>raw[n*97+v]=-.01);
 const result=ctcDecode({dims:[labels.length,1,97],data:raw});assert.equal(result.text,'11');assert.ok(result.score>.9);
 assert.throws(()=>ctcDecode({dims:[2,1,12],data:new Float32Array(24)}));
});
test('rejects logo-like or invalid crop and accepts plausible document',()=>{
 const image={width:600,height:1000,data:new Uint8ClampedArray(600*1000*4)};
 const crop={width:300,height:820,data:new Uint8ClampedArray(300*820*4)};
 assert.ok(acceptableScan(image,{success:true,isValid:true,confidence:.8,output:crop}));
 assert.equal(acceptableScan(image,{success:true,isValid:false,confidence:.8,output:crop}),false);
 assert.equal(acceptableScan(image,{success:true,isValid:true,confidence:.4,output:crop}),false);
 assert.equal(acceptableScan(image,{success:true,isValid:true,confidence:.8,output:{width:80,height:80,data:new Uint8ClampedArray(80*80*4)}}),false);
});
test('independent results are review-only, never replace validated values, conflict stays unresolved',()=>{
 const reading={status:'prices-reconciled',sumCents:900,rows:[{number:1,amountCents:900,ordinalObserved:true,quantity:null,code:'',labelScore:.4},{number:2,amountCents:900,ordinalObserved:true,quantity:1,code:'7891000100103',labelScore:.93,unitPriceCents:900}]};
 const observation=(number,field,text,score=.99)=>({number,field,text,score});
 const result=attachAuxiliary(reading,[observation(1,'quantity','1,000 UN'),observation(1,'unitPrice','9,00'),observation(1,'code','7891000100103'),observation(2,'quantity','2 UN'),observation(2,'name','ARROZ'),observation(1,'name','LEITE'),observation(1,'name','ARROZ')]);
 assert.equal(result.rows[0].quantity,null);assert.equal(result.rows[0].amountCents,900);
 assert.equal(result.rows[0].auxiliaryHints.quantity,'1,000 UN');assert.equal(result.rows[0].auxiliaryHints.name,undefined);
 assert.equal(result.rows[1].auxiliaryHints,undefined);assert.equal(candidate('code','7891000100104'),'');
 assert.equal(candidate('name','CPF 12345678900'),'');
 assert.equal(auxiliaryPlan([{number:1,field:'quantity',observed:true,variant:0},{number:2,field:'quantity',observed:true,variant:0}],reading).length,1);
});
