import '../assets/nfce-sp.js';
const auth='https://hwmpwvbvgiqotdzkmgwh.supabase.co/auth/v1/user';
const apikey='sb_publishable_T0pRU5KLKhMgVQodovOOjQ_FB4fCMgl';
const limits=new Map();
export default async function nfce(req,res){
  res.setHeader('Cache-Control','private, no-store');
  const fail=code=>res.status(code).json({available:false});
  if(req.method!=='POST')return fail(405);
  if(!req.headers['content-type']?.startsWith('application/json'))return fail(415);
  const qr=globalThis.AlicerceNfceSP.link(req.body?.url);
  if(!qr)return fail(400);
  const authorization=req.headers.authorization;
  if(!/^Bearer [\w.-]{20,4096}$/.test(authorization||''))return fail(401);
  try{
    const check=await fetch(auth,{headers:{authorization,apikey},redirect:'error',signal:AbortSignal.timeout(3000)});
    if(!check.ok)return fail(401);
    const {id}=await check.json();
    if(!id)return fail(401);
    const now=Date.now();
    for(const [k,v] of limits)if(v.until<=now)limits.delete(k);
    if(!limits.has(id))limits.set(id,{until:now+60000,count:0});
    if(++limits.get(id).count>10)return fail(429);
    // Never forward credentials, redirects or arbitrary URLs to the fiscal portal.
    const response=await fetch(qr.url,{redirect:'error',signal:AbortSignal.timeout(6500),headers:{Accept:'text/html'}});
    if(response.status===403)return res.status(502).json({available:false,reason:'portal_rejected'});
    if(!response.ok||!response.headers.get('content-type')?.includes('text/html'))return fail(502);
    let size=0;
    const chunks=[];
    for await(const chunk of response.body){
      size+=chunk.length;
      if(size>1500000)return fail(413);
      chunks.push(chunk);
    }
    const bytes=Buffer.concat(chunks);
    const html=bytes.toString('utf8');
    if(globalThis.AlicerceNfceSP.rejected(html))return res.status(502).json({available:false,reason:'portal_rejected'});
    const text=globalThis.AlicerceNfceSP.plain(html.includes('\uFFFD')?bytes.toString('latin1'):html);
    const note=globalThis.AlicerceNfceSP.parse(text,qr.key);
    if(!note||!globalThis.AlicerceNfceSP.matchesOffline(note,qr))return fail(422);
    return res.status(200).json(note);
  }catch{return fail(502)}
}
