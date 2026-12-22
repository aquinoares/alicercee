/* Local receipt photo enhancement. No persistence, network, or receipt-specific coordinates. */
(function(root){
  'use strict';
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const median=a=>a.length?[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)]:0;
  function tiles(width,height){
    if(!(width>0&&height>0))return [];
    const side=Math.round(Math.min(width,height)*.36),step=Math.max(1,Math.round(side*.5));
    if(side<48)return [];
    const axis=n=>[...new Set([...Array.from({length:Math.floor((n-side)/step)+1},(_,i)=>i*step),n-side])];
    const xs=axis(width),ys=axis(height).sort((a,b)=>Math.abs((a+side/2)/height-.69)-Math.abs((b+side/2)/height-.69));
    const result=[];
    for(const y of ys)for(const x of xs)result.push({x,y,width:side,height:side,size:Math.min(1000,side*3)});
    return result.slice(0,72);
  }
  // Separable bicubic resampling (Catmull-Rom); preserves tiny QR modules.
  // Bounded intermediate grayscale buffer, shared by browser and tests.
  function resizeRegion(data,w,h,x,y,rw,rh,ow,oh){
    const weights=t=>[-.5*t+t*t-.5*t*t*t,1-2.5*t*t+1.5*t*t*t,.5*t+2*t*t-1.5*t*t*t,-.5*t*t+.5*t*t*t];
    const axis=(start,span,count,limit)=>{
      return Array.from({length:count},(_,i)=>{
        const f=start+(i+.5)*span/count-.5,b=Math.floor(f);
        return {idx:[-1,0,1,2].map(k=>clamp(b+k,0,limit-1)),v:weights(f-b)};
      });
    };
    const xx=axis(x,rw,ow,w),yy=axis(0,rh,oh,rh);
    const tmp=new Float32Array(rh*ow),out=new Uint8ClampedArray(ow*oh*4);
    for(let j=0;j<rh;j++)for(let i=0;i<ow;i++){
      const {idx,v}=xx[i];let sum=0;
      for(let k=0;k<4;k++){const p=((y+j)*w+idx[k])*4;sum+=(.299*data[p]+.587*data[p+1]+.114*data[p+2])*v[k];}
      tmp[j*ow+i]=clamp(sum,0,255);
    }
    for(let j=0;j<oh;j++){
      const {idx,v}=yy[j];
      for(let i=0;i<ow;i++){
        const z=tmp[idx[0]*ow+i]*v[0]+tmp[idx[1]*ow+i]*v[1]+tmp[idx[2]*ow+i]*v[2]+tmp[idx[3]*ow+i]*v[3],p=(j*ow+i)*4;
        out[p]=out[p+1]=out[p+2]=z;out[p+3]=255;
      }
    }
    return out;
  }
  async function scanTiles(data,w,h,reader,{cancel=()=>false,yieldFrame=()=>Promise.resolve(),maxMs=4500,clock=()=>Date.now()}={}){
    const start=clock();
    for(const [i,t] of tiles(w,h).entries()){
      if(cancel()||clock()-start>maxMs)return '';
      const px=resizeRegion(data,w,h,t.x,t.y,t.width,t.height,t.size,t.size);
      const qr=reader(px,t.size,t.size,{inversionAttempts:'attemptBoth'});
      if(qr?.data&&root.AlicerceNfceSP?.link(qr.data))return qr.data;
      if(i%2===1)await yieldFrame();
    }
    return '';
  }
  // Fit edges only when the image contains a sufficiently large, bright, neutral paper region.
  // If uncertain, return no geometry instead of cropping away evidence.
  function paperQuad(data,w,h){
    if(w<100||h<100)return null;
    const stride=Math.max(1,Math.floor(Math.max(w,h)/450)),rows=[],xs=[];
    const white=(x,y)=>{const i=(y*w+x)*4,r=data[i],g=data[i+1],b=data[i+2];return Math.min(r,g,b)>115&&Math.max(r,g,b)-Math.min(r,g,b)<27};
    for(let y=0;y<h;y+=stride){
      const good=[];
      for(let x=0;x<w;x+=stride)if(white(x,y))good.push(x);
      if(good.length>=Math.max(8,w/stride*.13)){
        const l=good[Math.floor(good.length*.025)],r=good[Math.floor(good.length*.975)];
        if(r-l>w*.12)rows.push({y,l,r});
      }
    }
    if(rows.length<Math.max(15,h/stride*.18))return null;
    const top=rows[0].y,bottom=rows.at(-1).y,span=bottom-top;
    const mid=rows.filter(r=>r.y>top+span*.18&&r.y<bottom-span*.18);
    if(!mid.length)return null;
    const left=median(mid.map(r=>r.l)),right=median(mid.map(r=>r.r)),width=right-left;
    if(width<w*.14||width>w*.97||span<width*1.15)return null;
    // Regression with median slope from band medians limits interference from dark print.
    const band=(a,b)=>mid.filter(r=>r.y>=top+span*a&&r.y<=top+span*b);
    const upper=band(.18,.36),lower=band(.64,.82);if(!upper.length||!lower.length)return null;
    const uy=median(upper.map(r=>r.y)),ly=median(lower.map(r=>r.y));
    const edge=k=>{const a=median(upper.map(r=>r[k])),b=median(lower.map(r=>r[k])),s=(b-a)/(ly-uy);return y=>a+s*(y-uy)};
    const L=edge('l'),R=edge('r');
    // Find top/bottom samples inside the estimated sheet, ignoring isolated white pixels.
    for(let q=.2;q<=.81;q+=.1){
      const x=Math.round(left+q*width),ys=[];
      for(let y=0;y<h;y+=stride)if(white(x,y))ys.push(y);
      if(ys.length>=span/stride*.30)xs.push({x,t:ys[Math.floor(ys.length*.012)],b:ys[Math.floor(ys.length*.985)]});
    }
    if(xs.length<5)return null;
    function horizontal(k){
      const slopes=[];for(let i=0;i<xs.length;i++)for(let j=i+1;j<xs.length;j++)slopes.push((xs[j][k]-xs[i][k])/(xs[j].x-xs[i].x));
      const s=median(slopes),b=median(xs.map(p=>p[k]-s*p.x));return x=>b+s*x;
    }
    const T=horizontal('t'),B=horizontal('b'),margin=Math.max(8,width*.055),vertical=Math.max(10,span*.035);
    const tl=[clamp(L(top)-margin,0,w-1),clamp(T(L(top))-vertical,0,h-1)];
    const tr=[clamp(R(top)+margin,0,w-1),clamp(T(R(top))-vertical,0,h-1)];
    const bl=[clamp(L(bottom)-margin,0,w-1),clamp(B(L(bottom))+vertical,0,h-1)];
    const br=[clamp(R(bottom)+margin,0,w-1),clamp(B(R(bottom))+vertical,0,h-1)];
    if(tr[0]-tl[0]<width*.65||br[0]-bl[0]<width*.65||bl[1]-tl[1]<span*.65||br[1]-tr[1]<span*.65)return null;
    return {tl,tr,bl,br};
  }
  function enhance(data,w,h,options={}){
    const quad=options.skipQuad?null:paperQuad(data,w,h);
    // Conservative fallback: entire frame, only modest upscaling and contrast.
    const {tl,tr,bl,br}=quad||{tl:[0,0],tr:[w-1,0],bl:[0,h-1],br:[w-1,h-1]};
    const width=(Math.hypot(tr[0]-tl[0],tr[1]-tl[1])+Math.hypot(br[0]-bl[0],br[1]-bl[1]))/2;
    const height=(Math.hypot(bl[0]-tl[0],bl[1]-tl[1])+Math.hypot(br[0]-tr[0],br[1]-tr[1]))/2;
    const scale=Math.min(3,Math.max(1,1000/width),3100/Math.max(width,height),Math.sqrt(3200000/(width*height)));
    const ow=Math.max(1,Math.round(width*scale)),oh=Math.max(1,Math.round(height*scale)),gray=new Uint8Array(ow*oh),hist=new Uint32Array(256);
    for(let y=0;y<oh;y++){
      const v=y/Math.max(1,oh-1),lx=tl[0]*(1-v)+bl[0]*v,ly=tl[1]*(1-v)+bl[1]*v,rx=tr[0]*(1-v)+br[0]*v,ry=tr[1]*(1-v)+br[1]*v;
      for(let x=0;x<ow;x++){
        const u=x/Math.max(1,ow-1),sx=clamp(lx*(1-u)+rx*u,0,w-1),sy=clamp(ly*(1-u)+ry*u,0,h-1);
        const xa=Math.floor(sx),ya=Math.floor(sy),xb=Math.min(w-1,xa+1),yb=Math.min(h-1,ya+1),dx=sx-xa,dy=sy-ya;
        const light=(xx,yy)=>{const k=(yy*w+xx)*4;return .299*data[k]+.587*data[k+1]+.114*data[k+2]};
        const g=Math.round((light(xa,ya)*(1-dx)+light(xb,ya)*dx)*(1-dy)+(light(xa,yb)*(1-dx)+light(xb,yb)*dx)*dy);
        gray[y*ow+x]=g;hist[g]++;
      }
    }
    let low=0,high=255,n=0;while(low<255&&(n+=hist[low])<gray.length*.01)low++;n=0;while(high>0&&(n+=hist[high])<gray.length*.015)high--;
    const out=new Uint8ClampedArray(gray.length*4),range=Math.max(45,high-low);
    for(let i=0;i<gray.length;i++){const v=clamp((gray[i]-low)*255/range,0,255);out[i*4]=out[i*4+1]=out[i*4+2]=v;out[i*4+3]=255;}
    return {data:out,width:ow,height:oh,quad};
  }
  // Rank only complete, internally consistent evidence. No "largest amount" heuristic.
  function readText(raw,qr){
    const parser=root.AlicerceDocumentsV2;
    const text=String(raw||'');
    let doc=parser?.parse(text)||null;
    if(qr&&(!doc||doc.kind!=='receipt'))doc=parser?.parse('DANFE NFC-e\n'+text)||null;
    const screen=root.AlicerceNfceSP?.screenshot(text)||null;
    const items=doc?.kind==='receipt'?(root.AlicerceConsumo?.parse(text)||[]):[];
    const total=items.reduce((sum,it)=>sum+Math.round(it.total*100),0);
    const expected=doc?.amountCents??(qr?.offline?qr.amountCents:null);
    const count=Number(text.match(/(?:qtde|qtd|quantidade)\.?\s+total\s+de\s+itens\s*[:.]?\s*(\d+)/i)?.[1]||0);
    const checked=items.length&&(!count||count===items.length)&&expected===total&&!doc?.conflict&&!doc?.dateConflict&&items.every(it=>it.unit&&it.unitPrice>0&&!/cpf|cnpj|@|\d{11}/i.test(it.name)&&Math.abs(it.quantity*it.unitPrice-it.total)<.021)?items:[];
    return {raw:text,doc,screen,items:checked};
  }
  function pickText(a,b,qr){
    if(!b)return a;
    if(a.doc&&a.doc.kind!=='receipt')return a;
    if(b.doc&&b.doc.kind!=='receipt'&&a.doc?.kind==='receipt')return a;
    const score=r=>!r?.doc?0:((r.doc.amountCents!=null?3:0)+(r.doc.date?2:0)+(r.doc.merchant?2:0)+(r.items?.length?8:0)+(r.screen?.items?.length?8:0)-(r.doc.conflict?5:0));
    const preferred=score(b)>score(a)?b:a;
    if(a.doc?.kind==='receipt'&&b.doc?.kind==='receipt'){
      const amountConflict=!!(a.doc.conflict||b.doc.conflict||a.doc.amountCents!=null&&b.doc.amountCents!=null&&a.doc.amountCents!==b.doc.amountCents);
      const dateConflict=!!(a.doc.dateConflict||b.doc.dateConflict||a.doc.date&&b.doc.date&&a.doc.date!==b.doc.date);
      if(amountConflict||dateConflict)return {...preferred,screen:null,items:[],doc:{...preferred.doc,amountCents:amountConflict?null:preferred.doc.amountCents,date:dateConflict?'':preferred.doc.date,conflict:amountConflict,dateConflict}};
    }
    return preferred;
  }
  async function enhanceFile(file){
    const url=URL.createObjectURL(file),image=new Image();
    try{
      await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=url});
      const factor=Math.min(1,1800/Math.max(image.naturalWidth,image.naturalHeight));
      const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*factor));canvas.height=Math.max(1,Math.round(image.naturalHeight*factor));
      const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return null;
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      const pixels=ctx.getImageData(0,0,canvas.width,canvas.height),result=enhance(pixels.data,pixels.width,pixels.height);
      canvas.width=result.width;canvas.height=result.height;
      ctx.putImageData(new ImageData(result.data,result.width,result.height),0,0);
      return await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    }finally{URL.revokeObjectURL(url)}
  }
  root.AlicerceReceiptVision=Object.freeze({tiles,resizeRegion,scanTiles,paperQuad,enhance,enhanceFile,readText,pickText});
})(globalThis);
