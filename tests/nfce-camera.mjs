import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import '../assets/nfce-sp.js';
import {url} from './fixtures/nfce-sp.mjs';

const source=readFileSync(new URL('../assets/nfce-camera.js',import.meta.url),'utf8');

async function scenario({answers,transient=false,changeOwner=false}){
  const frames=[],timers=new Map(),calls=[],events=new Map();
  let timerID=0,stopped=0,removed=0,submitted=0,shutter={disabled:true};
  const store={userId:'synthetic',screen:'assistente'},status={textContent:''};
  const video={videoWidth:1920,videoHeight:1080,readyState:2,play:async()=>{}};
  const canvas={width:0,height:0,getContext(){return {
    drawImage(...args){frames.push(args.slice(1));},
    getImageData(){return {data:new Uint8ClampedArray(4),width:canvas.width,height:canvas.height};}
  }},toBlob(cb){cb({type:'image/jpeg'});}};
  const buttons={'header button':{},'footer button':shutter};
  const dialog={querySelector(sel){return sel==='video'?video:sel==='p'?status:buttons[sel]},showModal(){},close(){},remove(){removed++}};
  const track={stop(){stopped++}};
  const stream={getTracks:()=>[track],getVideoTracks:()=>[track]};
  const document={hidden:false,body:{append(){}},createElement(tag){return tag==='canvas'?canvas:dialog},
    addEventListener(k,fn){events.set(k,fn)},removeEventListener(k){events.delete(k)}};
  const window={AlicerceNfceSP:globalThis.AlicerceNfceSP,addEventListener(){},removeEventListener(){}};
  const context=vm.createContext({document,window,Store:store,navigator:{mediaDevices:{getUserMedia:async()=>stream}},
    setTimeout(fn){timers.set(++timerID,fn);return timerID;},clearTimeout(id){timers.delete(id)},
    setInterval(){return ++timerID;},clearInterval(){}});
  vm.runInContext(source,context);
  let attempt=0;
  window.AlicerceCamera.open({owner:'synthetic',read:async()=>((data,w,h,options)=>{
    calls.push([w,h,options.inversionAttempts]);
    if(transient&&attempt++===0)throw Error('transient canvas');
    return {data:answers.shift()};
  }),submit(blob,qr){submitted++;assert.equal(blob.type,'image/jpeg');assert.equal(qr,url)},
  fallback(){assert.fail('Unexpected fallback');}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(shutter.disabled,false);
  if(changeOwner){
    store.userId='other';
    document.hidden=true;
    events.get('visibilitychange')();
  }
  for(let i=0;i<5&&timers.size;i++){
    const [id,fn]=timers.entries().next().value;
    timers.delete(id);fn();
  }
  if(!changeOwner){
    assert.deepEqual(calls[0],[960,540,'attemptBoth']);
    assert.deepEqual(calls[1],[800,800,'attemptBoth']);
    assert.deepEqual(frames[0],[0,0,1920,1080,0,0,960,540]);
    assert.equal(submitted,1);
  }else assert.equal(submitted,0);
  assert.equal(stopped,1);
  assert.equal(removed,1);
  assert.equal(timers.size,0);
}
await scenario({answers:['https://example.com/not-fiscal',url]});
await scenario({answers:[url],transient:true});
await scenario({answers:['https://example.com/not-fiscal'],changeOwner:true});
console.log('NFC-e camera: full frame, crop, transient error, account change OK');
