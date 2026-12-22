// Alicerce Vision experimental evidence layer. Does not create or save expenses.
// OCR regions include four image-space vertices. Reconcile a column only against
// an independently decoded total; never fill a missing price by subtraction.
const cents=text=>{
  const m=String(text||'').trim().match(/^(\d{1,7})[,.](\d{2})$/);
  return m?Number(m[1])*100+Number(m[2]):null;
};
const median=a=>a.length?[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)]:0;
const bounds=poly=>{
  if(!Array.isArray(poly)||poly.length!==4||poly.some(p=>!Array.isArray(p)||p.length<2||!p.every(Number.isFinite)))return null;
  const xs=poly.map(p=>p[0]),ys=poly.map(p=>p[1]);
  return {l:Math.min(...xs),r:Math.max(...xs),t:Math.min(...ys),b:Math.max(...ys),x:(Math.min(...xs)+Math.max(...xs))/2,y:(Math.min(...ys)+Math.max(...ys))/2};
};
export function bands(w,h){
  const height=Math.max(1,Math.round(w*.78)),step=Math.max(1,Math.round(w*.60)),out=[];
  for(let y=0;y<h;y+=step){out.push({x:0,y,width:w,height:Math.min(height,h-y)});if(y+height>=h)break;}
  return out;
}
export function offsetItems(items,x=0,y=0){
  return (Array.isArray(items)?items:[]).map(item=>({...item,poly:item.poly.map(([a,b])=>[a+x,b+y])}));
}
export function deduplicate(items){
  const ready=[];
  for(const item of items||[]){
    const box=bounds(item.poly),text=String(item.text||'').trim();
    if(!box||!text||!Number.isFinite(item.score))continue;
    const next={...item,...box,text};
    // In overlapping bands, preserve independently recognized fragments, but don't
    // count identical values on the same physical line more than once.
    const index=ready.findIndex(v=>v.text.replace(/\s+/g,' ')===text.replace(/\s+/g,' ')&&Math.abs(v.y-box.y)<=Math.max(5,Math.min(v.b-v.t,box.b-box.t)*.7)&&Math.abs(v.x-box.x)<=Math.max(8,Math.min(v.r-v.l,box.r-box.l)*.6));
    if(index<0)ready.push(next);else if(next.score>ready[index].score)ready[index]=next;
  }
  return ready;
}
function anchorNumber(v,width){
  const m=v.text.match(/^(\d{3})(?:\s|$)/);
  return m&&v.l<width*.22&&v.score>=.72&&Number(m[1])>=1&&Number(m[1])<=120?Number(m[1]):null;
}
function validGTIN(code){
  if(!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(code))return false;
  const a=[...code.slice(0,-1)].reverse().reduce((s,n,i)=>s+Number(n)*(i%2?1:3),0);
  return (10-a%10)%10===Number(code.at(-1));
}
export function priceEvidence(items,width,expectedCents){
  if(!Number.isSafeInteger(expectedCents)||expectedCents<=0||!Number.isFinite(width)||width<=0)return {status:'no-independent-total',rows:[]};
  const regions=deduplicate(items);
  const candidates=regions.map(v=>({...v,cents:cents(v.text)})).filter(v=>v.cents!==null&&v.cents>0&&v.cents<=expectedCents&&v.x>=width*.66&&v.score>=.8);
  if(candidates.length<2)return {status:'incomplete',rows:[]};
  // Pick horizontal clusters, then collapse repeated observations of the same
  // physical price row. Refuse conflicting observations instead of selecting
  // the one that merely makes a sum fit.
  const columns=[];
  for(const item of candidates.sort((a,b)=>a.x-b.x)){
    let col=columns.find(c=>Math.abs(c.x-item.x)<=width*.04);
    if(!col)columns.push(col={x:item.x,items:[]});col.items.push(item);col.x=median(col.items.map(v=>v.x));
  }
  const matches=[];
  for(const col of columns){
    const ys=[];
    for(const v of col.items.sort((a,b)=>a.y-b.y)){
      let group=ys.find(g=>Math.abs(g.y-v.y)<=Math.max(5,Math.min(g.height,v.b-v.t)*.8));
      if(!group)ys.push(group={y:v.y,height:v.b-v.t,entries:[]});group.entries.push(v);
    }
    const prices=ys.map(g=>{
      const values=[...new Set(g.entries.map(v=>v.cents))];
      return values.length===1?g.entries.sort((a,b)=>b.score-a.score)[0]:{...g,cents:null};
    });
    for(let a=0;a<prices.length;a++){
      let sum=0;
      for(let b=a;b<prices.length&&b-a<120;b++){
        if(prices[b].cents===null)break;sum+=prices[b].cents;
        if(sum===expectedCents&&b>a){
          const run=prices.slice(a,b+1),gap=median(run.slice(1).map((r,i)=>r.y-run[i].y));
          if(gap<=0)break;
          const start=run[0].y-gap,end=run.at(-1).y+gap;
          const anchors=new Map();
          for(const r of regions){
            const order=anchorNumber(r,width);
            if(!order||order>run.length||r.y<start||r.y>end)continue;
            // Ordered row-number evidence must align near the corresponding amount.
            if(Math.abs(r.y-run[order-1].y)>gap*1.1)continue;
            const prev=anchors.get(order);if(!prev||r.score>prev.score)anchors.set(order,r);
          }
          const support=anchors.size;
          // A matching subtotal alone isn't enough: require the last ordinal and
          // at least 60% of the numbered rows. Missing names remain provisional.
          if(anchors.has(run.length)&&support>=Math.max(2,Math.ceil(run.length*.6)))matches.push({run,anchors,support,gap});
        }
        if(sum>=expectedCents)break;
      }
    }
  }
  if(!matches.length)return {status:'incomplete',rows:[]};
  // If independent sequences give different prices, leave them unresolved.
  const patterns=new Set(matches.map(m=>m.run.map(v=>v.cents).join(',')));
  if(patterns.size!==1)return {status:'ambiguous',rows:[]};
  const best=matches.sort((a,b)=>b.support-a.support)[0];
  const rows=best.run.map((price,index)=>{
    const number=index+1,anchor=best.anchors.get(number),y=anchor?.y??price.y;
    // Preserve only raw OCR fragments near each observed row. These are hints,
    // not normalized product labels or verified item quantities.
    const nearby=regions.filter(v=>v.score>=.72&&v.l>width*.08&&v.r<price.l-width*.025&&Math.abs(v.y-y)<=Math.max(9,best.gap*.41)&&/[\p{L}]/u.test(v.text)&&!/^\d+[,.]?\d*\s*(?:UN|KG|LT|L|PC|CX|PCT)\s*[xX×]?$/.test(v.text)).sort((a,b)=>a.l-b.l||b.score-a.score);
    const texts=[];
    for(const v of nearby){
      const value=v.text.replace(/^\s*\d{3}\s+/,'').replace(/^\s*\d{8,14}\s+/,'').trim();
      if(value&&/[\p{L}]/u.test(value)&&!texts.some(t=>t.includes(value)||value.includes(t)))texts.push(value);
    }
    const observedCodes=[...new Set(regions.filter(v=>Math.abs(v.y-y)<=Math.max(8,best.gap*.36)&&v.l>width*.08&&v.r<price.l).flatMap(v=>v.text.match(/\b\d{8,14}\b/g)||[]).filter(validGTIN))];
    return {number,amountCents:price.cents,priceScore:price.score,priceBox:price.poly,labelHint:texts.join(' ').slice(0,120),code:observedCodes.length===1?observedCodes[0]:'',quantity:null,verified:false};
  });
  return {status:'prices-reconciled',rows,sumCents:rows.reduce((s,r)=>s+r.amountCents,0),anchors:best.support,expectedCents,verifiedItems:0};
}
