import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as dinero from 'dinero.js';
globalThis.dinerojs=dinero;
await import('../assets/alicerce-finance-v2.js');
const F=globalThis.AlicerceFinanceV2;
const require=createRequire(import.meta.url);
const sandbox={};
const browserBundle=require.resolve('rrule').replace(/rrule\.js$/,'rrule.min.js');
runInNewContext(readFileSync(browserBundle,'utf8'),sandbox);
runInNewContext(readFileSync(new URL('../assets/alicerce-recurrence.js',import.meta.url),'utf8'),sandbox);
const R=sandbox.AlicerceRecurrence;
const dates=(...args)=>Array.from(R.dates(...args));
assert.deepEqual(dates('2026-01-31','mensal',4),['2026-01-31','2026-02-28','2026-03-31','2026-04-30']);
assert.deepEqual(dates('2024-02-29','anual',5),['2024-02-29','2025-02-28','2026-02-28','2027-02-28','2028-02-29']);
assert.equal(R.occurs('2026-01-31','mensal','2026-02-28'),true);
assert.equal(R.occurs('2026-01-31','mensal','2026-02-27'),false);
assert.deepEqual(dates('2026-12-30','semanal',3),['2026-12-30','2027-01-06','2027-01-13']);
const today='2026-12-03';
const amount=fc.integer({min:1,max:1000000});
fc.assert(fc.property(fc.array(fc.tuple(amount,fc.constantFrom('pago','pendente','indefinido')),{maxLength:80}),values=>{
  const movements=values.map(([c,status],i)=>({id:'r'+i,tipo:'despesa',valor:c/100,status,data:today}));
  const st={userId:'u',movements};
  const p=F.month(st,'2026-12',today);
  assert.equal(p.paidCents+p.pendingCents+p.unknownCents,values.reduce((s,[c])=>s+c,0));
  assert.equal(F.cash(st,today).outCents,p.paidCents);
  assert.equal(F.month({userId:'u',movements:movements.slice().reverse()},'2026-12',today).pendingCents,p.pendingCents);
}),{numRuns:1000,seed:20261203});
fc.assert(fc.property(amount,fc.integer({min:1,max:999999}), (total,n)=>{
  const part=1+(n%total), st={userId:'u',movements:[{id:'b',tipo:'despesa',valor:total/100,status:'pendente',data:today}]};
  const p=F.planPayment(st,{source:'movement',id:'b',amount:part/100,date:today,token:'one'},today);
  assert.equal(p.ok,true);st.movements.push({...p.movement,id:'payment'});
  assert.equal(F.month(st,'2026-12',today).pendingCents,total-part);
  assert.equal(F.cash(st,today).outCents,part);
}),{numRuns:1000,seed:20261204});
fc.assert(fc.property(fc.integer({min:2020,max:2040}),fc.integer({min:1,max:12}),fc.integer({min:1,max:31}),fc.integer({min:1,max:24}),(y,m,d,n)=>{
  const last=(year,month)=>new Date(Date.UTC(year,month,0)).getUTCDate();
  const start=y+'-'+String(m).padStart(2,'0')+'-'+String(Math.min(d,last(y,m))).padStart(2,'0');
  const actual=dates(start,'mensal',n);
  assert.equal(actual.length,n);
  for(let i=0;i<n;i++){
    const dt=new Date(Date.UTC(y,m-1+i,1)),year=dt.getUTCFullYear(),month=dt.getUTCMonth()+1;
    const expected=year+'-'+String(month).padStart(2,'0')+'-'+String(Math.min(Number(start.slice(-2)),last(year,month))).padStart(2,'0');
    assert.equal(actual[i],expected);
  }
}),{numRuns:500,seed:20261205});
console.log('Fast-check: 2500 property-based scenarios and RRule calendar fixtures passed.');

assert.equal(F.moneyLibrary,'dinero.js@2.0.2');
assert.deepEqual(F.allocateCents(10000,3),[3334,3333,3333]);
assert.deepEqual(F.allocateCents(2,3),[]);
assert.deepEqual(F.allocateCents(5,5),[1,1,1,1,1]);
assert.throws(()=>F.addCents(Number.MAX_SAFE_INTEGER,1),RangeError);
assert.equal(F.subtractCents(100,250),-150);
// Verify the same browser bundle shipped with the app, not just Node imports.
const moneySandbox={};
runInNewContext(readFileSync(new URL('../assets/vendor/dinero.min.js',import.meta.url),'utf8'),moneySandbox);
runInNewContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),moneySandbox);
const browserMoney=moneySandbox.AlicerceFinanceV2;
assert.equal(browserMoney.moneyLibrary,'dinero.js@2.0.2');
assert.deepEqual(Array.from(browserMoney.allocateCents(10000,3)),[3334,3333,3333]);
fc.assert(fc.property(fc.integer({min:1,max:100000000}),fc.integer({min:1,max:120}),(value,n)=>{
  const count=Math.min(value,n),parts=F.allocateCents(value,count);
  assert.equal(parts.length,count);
  assert.equal(parts.reduce((s,x)=>s+x,0),value);
  assert.ok(parts.every(x=>Number.isSafeInteger(x)&&x>0));
  assert.ok(Math.max(...parts)-Math.min(...parts)<=1);
  assert.equal(F.subtractCents(value,parts[0]),value-parts[0]);
  assert.deepEqual(Array.from(browserMoney.allocateCents(value,count)),parts);
}),{numRuns:1000,seed:20261206});
console.log('Dinero.js 2.0.2: 1000 generated monetary allocation scenarios and browser integration passed.');
