// Targeted second pass for numbered NFC-e rows. Geometry comes from the observed
// ordinals and price boxes; no fixed merchant, catalog, or receipt-specific values.
import {deduplicate} from './spatial-receipt.mjs';
const median=a=>a.length?[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)]:null;
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export const validGTIN=code=>/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(code)&&(10-[...code.slice(0,-1)].reverse().reduce((s,c,i)=>s+Number(c)*(i%2?1:3),0)%10)%10===Number(code.at(-1));
export function detailPlan(items,reading,width,height){
 if(reading.status!=='prices-reconciled'||reading.rows.length<2||reading.rows.length>30)return [];
 const regions=deduplicate(items);
 const anchors=new Map();
 for(const r of regions){
  const match=r.text.match(/^(\d{3})(?:\s|$)/);
  if(!match||r.l>width*.22||r.score<.8)continue;
  const n=Number(match[1]);if(n<1||n>reading.rows.length)continue;
  const prev=anchors.get(n);
  if(!prev||r.score>prev.score)anchors.set(n,r);
 }
 const pairs=[...anchors].sort((a,b)=>a[0]-b[0]);
 if(pairs.length<Math.max(2,Math.ceil(reading.rows.length*.6)))return [];
 const gap=median(pairs.slice(1).map(([n,a],i)=>(a.y-pairs[i][1].y)/(n-pairs[i][0])));
 if(!(gap>12&&gap<width*.18))return [];
 // Require at least two explicit valid retail codes for this column model.
 const codeBoxes=regions.filter(r=>/^\d{12,14}$/.test(r.text)&&validGTIN(r.text)&&r.score>=.8&&r.l>width*.05&&r.r<width*.65)
  .map(r=>({r,match:pairs.map(([n,a])=>({n,a,d:Math.abs(r.y-a.y)})).sort((a,b)=>a.d-b.d)[0]}))
  .filter(({match,r})=>match.d<gap*.48&&r.l>match.a.l+width*.025&&r.l<match.a.l+width*.22);
 if(codeBoxes.length<2)return [];
 const codeStart=median(codeBoxes.map(({r,match})=>r.l-match.a.l));
 const codeEnd=median(codeBoxes.map(({r,match})=>r.r-match.a.l));
 if(!(codeEnd>codeStart+width*.09&&codeEnd<width*.5))return [];
 const specs=[];
 for(const row of reading.rows){
  const n=row.number,priceX=mean(row.priceBox.map(p=>p[0])),priceY=mean(row.priceBox.map(p=>p[1]));
  let anchor=anchors.get(n),observed=!!anchor;
  // Never certify a crop without an observed ordinal.
  if(!anchor){const [k,a]=pairs.reduce((best,p)=>Math.abs(p[0]-n)<Math.abs(best[0]-n)?p:best);anchor={...a,y:a.y+(n-k)*gap};}
  const x=anchor.l,y=anchor.y;
  const next=anchors.get(n+1),localGap=next?clamp(next.y-y,gap*.7,gap*1.45):gap;
  const coarse=clamp((priceY-y-localGap*.46)/(priceX-x),-.16,.16);
  const ax=x+Math.min(anchor.r-x,width*.047)/2;
  // Text boxes themselves reveal the local slant, especially when a fold
  // means the total-price column is not aligned with the description.
  const evidence=regions.filter(r=>r.score>=.75&&r.x>ax+width*.07&&r.x<priceX-width*.1&&Math.abs(r.y-y)<gap*.85&&(
    /^\d{8,14}$/.test(r.text)||(/[A-ZÀ-Ü]{2,}/i.test(r.text)&&!/^\d|^UN$|^X$/i.test(r.text))
  ));
  let slope=coarse,best=-Infinity;
  for(let k=-16;k<=12;k++){
   const c=k/100;if(Math.abs(c-coarse)>.075)continue;
   const inliers=evidence.filter(r=>Math.abs(r.y-y-c*(r.x-ax))<=gap*.22);
   // Avoid counting multiple overlapping OCR fragments as extra votes.
   const bins=new Set(inliers.map(r=>Math.floor((r.x-ax)/(width*.075))));
   const score=bins.size+inliers.reduce((sum,r)=>sum+r.score*(1-Math.abs(r.y-y-c*(r.x-ax))/(gap*.22)),0)*.12-Math.abs(c-coarse)*2;
   if(score>best){best=score;slope=c;}
  }
  if(best<=0||!observed)slope=coarse;
  const rowY=u=>y+slope*(u-ax);
  const codeL=x+codeStart-width*.009,codeR=x+codeEnd+width*.006;
  const nameL=codeR-width*.01,nameR=Math.min(priceX-width*.12,x+width*.64);
  const qtyL=codeL,qtyR=Math.min(codeR,codeL+width*.15);
  const unitL=codeR-width*.015,unitR=Math.min(nameR,unitL+width*.12);
  const fields=[['code',codeL,codeR,0],['name',nameL,nameR,0],['quantity',qtyL,qtyR,localGap*.49],['unitPrice',unitL,unitR,localGap*.49]];
  if(!observed)fields.unshift(['ordinal',x-width*.008,x+width*.055,0]);
  for(const [field,l,r,down] of fields){
   if(r<=l||l<0||r>width)continue;
   const center=(l+r)/2,cy=rowY(center)+down;
   if(cy-gap<0||cy+gap>height)continue;
   for(const variant of field==='code'||field==='ordinal'?[0,.13,-.10]:[0,.13,.24])specs.push({number:n,field,observed,l,r,cy:cy+variant*gap,slope,h:gap*.58,variant});
  }
 }
 return specs;
}
// Do not spend the same number of recognition calls on every field.
// Retain two geometrically distinct reads in the initial pass, and defer
// the third name/code crop until the first results are insufficient.
export function primaryPlan(plan){
 return (Array.isArray(plan)?plan:[]).filter(p=>p.field==='ordinal'||(p.field==='code'?p.variant!==-.10:p.variant!==.24));
}
export function deferredIdentityPlan(initial,plan){
 if(initial.status!=='prices-reconciled')return [];
 return plan.filter(p=>{
  const row=initial.rows.find(r=>r.number===p.number);
  return !!row&&((p.field==='code'&&p.variant===-.10&&(!row.code||row.codeConflict))||
    (p.field==='name'&&p.variant===.24&&!(row.labelScore>=.85)));
 });
}
// A tighter second crop uses the same observed row geometry but less ink
// from adjacent printed lines. Only unresolved quantities are retried.
export function retryPlan(initial,plan,width,height,observations=null){
 if(initial.status!=='prices-reconciled'||!Array.isArray(plan))return [];
 const specs=[];
 for(const row of initial.rows){
  if(row.quantity!==null)continue;
  const a=plan.find(p=>p.number===row.number&&p.field==='quantity'&&p.variant===0);
  const b=plan.find(p=>p.number===row.number&&p.field==='unitPrice'&&p.variant===0);
  if(!a||!b)continue;
  const gap=a.h/.58;
  for(const [offset,ratio] of [[.03,.40],[.03,.47],[-.06,.54],[.12,.54],[.21,.54]]){
   const l=a.l-width*.005,r=a.l+width*.134,cy=a.cy+gap*offset;
   if(l>=0&&r<=width&&cy-gap>=0&&cy+gap<=height)specs.push({...a,field:'quantity',l,r,h:gap*ratio,cy,variant:offset,retry:true});
  }
  const priceObs=Array.isArray(observations)?observations.filter(v=>v.number===row.number&&v.field==='unitPrice'):[];
  const price=choose(priceObs,parseUnitPrice,.77);
  const stable=price.value!==null&&new Set(priceObs.filter(x=>x.score>=.85&&parseUnitPrice(x.text)===price.value).map(x=>x.variant)).size>=2;
  if(!stable)for(const offset of [-.04,.06,.16]){
   const l=b.l-width*.008,r=b.r-width*.008,cy=b.cy+gap*offset;
   if(l>=0&&r<=width&&cy-gap>=0&&cy+gap<=height)specs.push({...b,field:'unitPrice',l,r,h:gap*.42,cy,variant:offset,retry:true});
  }
 }
 return specs.slice(0,180);
}
// For a three-decimal quantity whose numeric prefix was actually read but
// whose unit resembles 0N, scan number and unit independently. Do not
// produce a split candidate for an absent quantity or a guessed unit.
export function splitPlan(initial,plan,observations,width,height,stage=0){
 if(initial.status!=='prices-reconciled'||!Array.isArray(observations))return [];
 const specs=[];
 const dy=stage===0?.04:.14,ratio=stage===0?.48:.54;
 for(const row of initial.rows){
  if(row.quantity!==null)continue;
  const a=plan.find(p=>p.number===row.number&&p.field==='quantity'&&p.variant===0);
  if(!a)continue;
  const found=observations.filter(o=>o.number===row.number&&o.field==='quantity'&&o.score>=.82&&parseQuantityHint(o.text));
  if(!found.length)continue;
  // Crop positions are fractions of the *detected quantity column*, not
  // absolute pixels, and are accepted only with corroborating full text.
  const span=a.r-a.l,gap=a.h/.58;
  const make=(field,l,r,variant)=>{
   const cy=a.cy+gap*dy+a.slope*((l+r-a.l-a.r)/2);
   if(l>=0&&r<=width&&cy-gap>=0&&cy+gap<=height)specs.push({...a,field,l,r,cy,h:gap*ratio,variant,splitStage:stage});
  };
  for(const end of [.49,.53,.57])make('quantityNumber',a.l-span*.04,a.l+span*end,end);
  for(const shift of [.02,.06])make('quantityUnit',a.l+span*(.49+shift),a.l+span*(.77+shift),shift);
 }
 return specs.slice(0,100);
}
export function cropDetail(image,spec){
 const width=Math.max(1,Math.round(spec.r-spec.l)),height=Math.max(1,Math.round(spec.h)),out=new Uint8ClampedArray(width*height*4);
 const center=(spec.l+spec.r)/2;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const sx=clamp(Math.round(spec.l+x),0,image.width-1),sy=clamp(Math.round(spec.cy+(y-height/2)+spec.slope*(sx-center)),0,image.height-1),src=(sy*image.width+sx)*4,dst=(y*width+x)*4;
  out[dst]=image.data[src];out[dst+1]=image.data[src+1];out[dst+2]=image.data[src+2];out[dst+3]=255;
 }
 return {width,height,data:out};
}

const gtinCandidate=text=>{
 // Strip only a short suffix from neighboring print; never fix a digit to
 // force a checksum. Multiple valid competing codes cause a conflict.
 const m=String(text).trim().match(/^(\d{13})(?:\s*[A-Z*°]|\s+\d)?$/i);
 if(m&&validGTIN(m[1]))return m[1];
 const clean=String(text).trim();return validGTIN(clean)?clean:null;
};
const parseQuantity=text=>{
 // A printed decimal and an explicit unit are mandatory. No inferred
 // quantity based on the final amount or repeated item prices.
 const m=String(text).toUpperCase().trim().match(/^(\d{1,4})(?:[., ](\d{1,3}))?\s*(UN|KG|G|LT|L|ML|PC|PCT|CX)\s*\.?\s*[X×]?\.*$/);
 if(!m)return null;
 const quantity=Number(m[1]+(m[2]?'.'+m[2]:''));
 return quantity>0&&quantity<=100000?{quantity,unit:m[3]}:null;
};
const parseQuantityHint=text=>{
 const clean=String(text).toUpperCase().trim();
 // 0N sometimes resembles UN on thermal paper. This is a review-only
 // interpretation of an explicitly observed fixed three-decimal number.
 const m=clean.match(/^(\d{1,4}[.,]\d{3})0N\s*\.?\s*[X×]?\.*$/);
 return m?parseQuantity(m[1]+'UN'):null;
};
const parseUnitPrice=text=>{
 const m=String(text).trim().match(/^["*°]?\s*(\d{1,7})[,.](\d{2})\s*[".*°]*$/);
 return m?Number(m[1])*100+Number(m[2]):null;
};
const choose=(obs,parse,min=.8)=>{
 const valid=obs.filter(x=>x.score>=min).map(x=>({value:parse(x.text),score:x.score,text:x.text})).filter(x=>x.value!==null);
 const values=new Map();for(const v of valid){const key=JSON.stringify(v.value),last=values.get(key);if(!last||v.score>last.score)values.set(key,v);}
 if(values.size!==1)return {value:null,conflict:values.size>1};
 return {value:[...values.values()][0].value,conflict:false};
};
const parseNumberPart=t=>{
 const m=String(t||'').trim().match(/^(\d{1,4})[.,](\d{3})$/);
 if(!m)return null;
 const value=Number(m[1]+'.'+m[2]);return value>0&&value<=100000?value:null;
};
const parseUnitPart=t=>String(t||'').trim().toUpperCase().match(/^(UN|KG|G|LT|L|ML|PC|PCT|CX)\.?$/)?.[1]||null;
function splitQuantity(found){
 const candidates=[];
 for(const stage of [0,1]){
  const parts=found.filter(v=>v.splitStage===stage);
  const nums=parts.filter(v=>v.field==='quantityNumber'),units=parts.filter(v=>v.field==='quantityUnit');
  const num=choose(nums,parseNumberPart,.88),unit=choose(units,parseUnitPart,.78);
  if(num.value===null||unit.value!== 'UN')continue;
  const n=nums.filter(v=>v.score>=.88&&parseNumberPart(v.text)===num.value);
  const u=units.filter(v=>v.score>=.78&&parseUnitPart(v.text)===unit.value);
  if(new Set(n.map(v=>v.variant)).size<2||new Set(u.map(v=>v.variant)).size<2||!n.some(v=>v.score>=.92)||!u.some(v=>v.score>=.86))continue;
  // Independent full-line numeric evidence anchors the split to the same
  // quantity. No selection based on the expected line total.
  const hinted=found.filter(v=>v.field==='quantity'&&v.score>=.82).map(v=>parseQuantityHint(v.text)).filter(Boolean);
  const distinct=new Set(hinted.map(v=>v.quantity));
  if(distinct.size!==1||!distinct.has(num.value))continue;
  candidates.push({quantity:num.value,unit:'UN'});
 }
 const unique=new Map(candidates.map(v=>[JSON.stringify(v),v]));
 return unique.size===1?[...unique.values()][0]:null;
}
const label=text=>String(text||'').replace(/[\u0000-\u001f]/g,' ').trim().replace(/\s+/g,' ').slice(0,100);
export function reconcileDetails(reading,observations){
 if(reading.status!=='prices-reconciled')return reading;
 const rows=reading.rows.map(row=>{
  const found=observations.filter(x=>x.number===row.number),by=field=>found.filter(x=>x.field===field);
  const ordinal=found.some(x=>x.observed)||by('ordinal').some(x=>x.score>=.86&&x.text.trim()===String(row.number).padStart(3,'0'));
  // The earlier spatial pass is independent evidence when it already captured
  // a complete valid code; it is never used to copy a code from another row.
  const code=choose([...by('code'),...(row.code?[{text:row.code,score:.85}]:[])],gtinCandidate,.85);
  const directQty=choose(by('quantity'),parseQuantity,.78),split=splitQuantity(found),unitPrice=choose(by('unitPrice'),parseUnitPrice,.77);
  const splitDisagrees=!!(directQty.value&&split&&(directQty.value.quantity!==split.quantity||directQty.value.unit!==split.unit));
  const qty={value:directQty.conflict||splitDisagrees?null:(directQty.value||split),conflict:directQty.conflict||splitDisagrees};
  const checked=ordinal&&qty.value&&unitPrice.value!==null&&Math.round(qty.value.quantity*unitPrice.value)===row.amountCents;
  // Explicit, uncontested fields remain useful to the review even if the
  // complete multiplication cannot be validated. They never create items.
  const partialQuantity=!checked&&ordinal&&!qty.conflict&&qty.value?qty.value:null;
  const partialUnitPriceCents=!checked&&ordinal&&!unitPrice.conflict&&unitPrice.value!==null&&by('unitPrice').some(v=>v.score>=.85&&parseUnitPrice(v.text)===unitPrice.value)?unitPrice.value:null;
  const hint=choose(by('quantity'),parseQuantityHint,.82);
  const quantityHint=!checked&&ordinal&&!qty.conflict&&!qty.value&&hint.value&&unitPrice.value!==null&&Math.round(hint.value.quantity*unitPrice.value)===row.amountCents?{...hint.value,unitPriceCents:unitPrice.value}:null;
  const labels=by('name').filter(x=>x.score>=.68&&/[\p{L}]{3}/u.test(x.text)&&!/^(?:\d{1,4}[,.]\d{2})|TOTAL|CNPJ|CPF/i.test(x.text)).sort((a,b)=>b.score-a.score);
  return {...row,labelHint:label(labels[0]?.text||row.labelHint),labelSource:labels.length?'recorte':'ocr',labelScore:labels[0]?.score??null,
   labelCandidates:[...new Map(labels.map(x=>[label(x.text),{text:label(x.text),score:x.score}])).values()].slice(0,4),
   code:ordinal?(code.value||''):'',codeCandidate:ordinal?'':code.value||'',codeConflict:code.conflict,
   quantity:checked?qty.value.quantity:null,unit:checked?qty.value.unit:'',unitPriceCents:checked?unitPrice.value:null,
   quantityHint,partialQuantity,partialUnitPriceCents,quantitySource:checked?(directQty.value?'full-crop':'split-crops'):'unresolved',quantityEvidence:checked?'arithmetic':'unresolved',quantityConflict:qty.conflict,unitPriceConflict:unitPrice.conflict,detailConflict:qty.conflict||unitPrice.conflict||code.conflict,
   ordinalObserved:ordinal,verified:false};
 });
 // For repeated *independently* read codes, show a common observed label as
 // a suggestion only, without replacing the raw crop text or asserting identity.
 const groups=new Map();
 for(const row of rows)if(row.code){let a=groups.get(row.code);if(!a)groups.set(row.code,a=[]);a.push(row);}
 for(const group of groups.values()){
  if(group.length<2)continue;
  const best=group.filter(r=>r.labelHint&&r.labelScore>=.8).sort((a,b)=>b.labelScore-a.labelScore)[0];
  if(best)for(const r of group)r.groupLabelHint=best.labelHint;
 }
 return {...reading,rows,detailStatus:observations.length?'completed':'not-supported',codesRead:rows.filter(r=>r.code).length,quantitiesReconciled:rows.filter(r=>r.quantityEvidence==='arithmetic').length,descriptionsRead:rows.filter(r=>r.labelSource==='recorte').length};
}
