import test from 'node:test';
import assert from 'node:assert/strict';
import {bands,offsetItems,priceEvidence} from './spatial-receipt.mjs';
const item=(text,x,y,width=80,score=.96)=>({text,score,poly:[[x,y],[x+width,y],[x+width,y+15],[x,y+15]]});
const fixture=[
  item('001',30,80,28),item('100 SAL',100,80,80),item('5,20',870,82,45),
  item('002',30,120,28),item('SABONETE',100,120,80),item('3.40',872,123,45),
  item('003',30,160,28),item('SUCO',100,160,80),item('9,10',870,162,45),
  item('17,70',870,200,45)
];
test('all observed prices reconcile independently with QR; labels and quantities remain unverified',()=>{
  const r=priceEvidence([...fixture,...offsetItems([item('3.40',872,3,45)],0,120)],1000,1770);
  assert.equal(r.status,'prices-reconciled');assert.equal(r.rows.length,3);
  assert.deepEqual(r.rows.map(x=>x.amountCents),[520,340,910]);
  assert.equal(r.sumCents,1770);assert.ok(r.rows.every(x=>x.quantity===null&&!x.verified));
});
test('refuse wrong QR, missing amount, conflicting price, no anchors and no independent total',()=>{
  assert.equal(priceEvidence(fixture,1000,1771).status,'incomplete');
  assert.equal(priceEvidence(fixture.filter(x=>x.text!=='3.40'),1000,1770).status,'incomplete');
  assert.equal(priceEvidence([...fixture,item('3,41',870,123,45)],1000,1770).status,'incomplete');
  assert.equal(priceEvidence(fixture.filter(x=>!/^00\d$/.test(x.text)),1000,1770).status,'incomplete');
  assert.equal(priceEvidence(fixture,1000,null).status,'no-independent-total');
});
test('band plan covers full height without gaps',()=>{
 const b=bands(1000,2704);assert.equal(b[0].y,0);assert.equal(b.at(-1).y+b.at(-1).height,2704);
 assert.ok(b.slice(1).every((x,i)=>x.y<b[i].y+b[i].height));
});
