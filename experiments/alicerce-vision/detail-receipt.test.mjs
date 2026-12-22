import test from 'node:test';
import assert from 'node:assert/strict';
import {detailPlan,retryPlan,cropDetail,reconcileDetails,validGTIN} from './detail-receipt.mjs';
const reading={status:'prices-reconciled',rows:[{number:1,amountCents:600,code:'',labelHint:'',quantity:null,verified:false},{number:2,amountCents:389,code:'',labelHint:'',quantity:null,verified:false}],sumCents:989};
const obs=(number,field,text,score=.95,observed=true)=>({number,field,text,score,observed});
test('reconciles observed code, quantity and unit price only, never marks product verified',()=>{
 const r=reconcileDetails(reading,[obs(1,'code','7891079000229'),obs(1,'quantity','2,000UN x'),obs(1,'unitPrice','3,00'),obs(1,'name','PRODUTO A'),obs(2,'name','PRODUTO B')]);
 assert.equal(r.codesRead,1);assert.equal(r.quantitiesReconciled,1);assert.equal(r.rows[0].quantity,2);assert.equal(r.rows[0].unitPriceCents,300);
 assert.equal(r.rows[1].code,'');assert.equal(r.rows[1].quantity,null);assert.ok(r.rows.every(v=>!v.verified));
});
test('does not infer quantity from total, correct a wrong digit or transfer repeated code',()=>{
 const r=reconcileDetails(reading,[obs(1,'code','7891879000229'),obs(1,'quantity','1.0000N x'),obs(1,'unitPrice','6,00'),obs(2,'code','7891079000229')]);
 assert.equal(r.rows[0].code,'');assert.equal(r.rows[0].quantity,null);assert.equal(r.rows[1].quantity,null);
 assert.equal(validGTIN('7891879000229'),false);
});
test('rejects competing valid GTINs and competing quantity or price candidates',()=>{
 const r=reconcileDetails(reading,[obs(1,'code','7891079000229'),obs(1,'code','7891150059924'),obs(1,'quantity','2,000UN'),obs(1,'quantity','1,000UN'),obs(1,'unitPrice','3,00'),obs(2,'quantity','1,000UN'),obs(2,'unitPrice','3,89'),obs(2,'unitPrice','3,88')]);
 assert.equal(r.rows[0].code,'');assert.equal(r.rows[0].quantity,null);assert.equal(r.rows[1].quantity,null);assert.ok(r.rows.every(v=>v.detailConflict));
});
test('requires ordinal evidence for localized data; missing anchor resolved only by a matching ordinal crop',()=>{
 let r=reconcileDetails(reading,[obs(1,'code','7891079000229',.95,false),obs(1,'quantity','2,000UN',.95,false),obs(1,'unitPrice','3,00',.95,false)]);
 assert.equal(r.rows[0].code,'');assert.equal(r.rows[0].quantity,null);
 r=reconcileDetails(reading,[obs(1,'ordinal','001',.95,false),obs(1,'code','7891079000229',.95,false)]);
 assert.equal(r.rows[0].code,'7891079000229');
});
test('row geometry is gated by reconciled totals and actual code-column evidence; crops bounded',()=>{
 assert.deepEqual(detailPlan([],{status:'incomplete',rows:[]},1000,2000),[]);
 const c=cropDetail({data:new Uint8ClampedArray(100*100*4).fill(120),width:100,height:100},{l:5,r:25,h:10,cy:50,slope:.1});
 assert.equal(c.data.length,20*10*4);assert.equal(c.data[3],255);
});
test('OCR confusion 0N is displayed only as a suggestion when arithmetic agrees',()=>{
 const r=reconcileDetails(reading,[obs(1,'quantity','2.0000N x'),obs(1,'unitPrice','3,00'),obs(2,'quantity','1.000UN.x.'),obs(2,'unitPrice','3,89')]);
 assert.equal(r.rows[0].quantity,null);assert.deepEqual(r.rows[0].quantityHint,{quantity:2,unit:'UN',unitPriceCents:300});
 assert.equal(r.rows[1].quantity,1);
});

test('targeted retry only crops unresolved rows and requires newly observed matching quantity and price',()=>{
 const first=reconcileDetails(reading,[obs(1,'quantity','2,000UN'),obs(1,'unitPrice','3,00'),obs(2,'quantity','1.0000N x'),obs(2,'unitPrice','3,89')]);
 const plan=[1,2].flatMap(number=>['quantity','unitPrice'].map((field,i)=>({number,field,observed:true,l:100+i*150,r:230+i*150,cy:200+number*50,slope:0,h:29,variant:0})));
 const retry=retryPlan(first,plan,1000,1000);
 assert.ok(retry.length>0&&retry.every(r=>r.number===2&&r.retry&&r.h<29));
 const second=reconcileDetails(reading,[obs(1,'quantity','2,000UN'),obs(1,'unitPrice','3,00'),obs(2,'quantity','1.0000N x'),obs(2,'unitPrice','3,89'),{...retry[0],text:'1.000UN x',score:.88}]);
 assert.equal(second.quantitiesReconciled,2);
 const conflict=reconcileDetails(reading,[obs(2,'quantity','1.000UN x'),obs(2,'unitPrice','3.89'),obs(2,'unitPrice','3.88')]);
 assert.equal(conflict.rows[1].quantity,null);
});
