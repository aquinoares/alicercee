import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
const VERSION="2026-11-27-v1"; // Existing consent-event version, separate from privacy notice.
async function addressHash(email:string){const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(email.trim().toLowerCase()));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");}
const ORIGINS=new Set(["https://alicerce-swart.vercel.app"]);
Deno.serve(async(req)=>{
  const origin=req.headers.get("origin");
  const headers:Record<string,string>={"Content-Type":"application/json; charset=utf-8","Cache-Control":"private, no-store","Vary":"Origin","X-Content-Type-Options":"nosniff"};
  if(origin&&ORIGINS.has(origin)){headers["Access-Control-Allow-Origin"]=origin;headers["Access-Control-Allow-Methods"]="POST, OPTIONS";headers["Access-Control-Allow-Headers"]="authorization, apikey, content-type, x-client-info";}
  const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
  if(origin&&!ORIGINS.has(origin))return json({error:"Origem não autorizada."},403);
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST")return json({error:"Método não permitido."},405);
  const bearer=req.headers.get("Authorization")||"";
  if(!bearer.startsWith("Bearer "))return json({error:"Sessão necessária."},401);
  const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_ANON_KEY"),secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!key||!secret)return json({error:"Preferências indisponíveis."},503);
  const auth=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:bearer}}});
  const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  try{
    const {data,error}=await auth.auth.getUser(bearer.slice(7).trim());
    if(error||!data.user)return json({error:"Sessão inválida."},401);
    const user=data.user;
    const raw=await req.text();
    if(raw.length>1000)return json({error:"Pedido inválido."},400);
    let body;try{body=JSON.parse(raw);}catch{return json({error:"Pedido inválido."},400);}
    if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Pedido inválido."},400);
    const hash=user.email&&user.email_confirmed_at?await addressHash(user.email):null;
    const latest=()=>admin.from("marketing_email_consent_events").select("granted,policy_version,recorded_at,address_hash").eq("user_id",user.id).order("id",{ascending:false}).limit(1).maybeSingle();
    if(body.action==="get"){const r=await latest();if(r.error)return json({error:"Não foi possível consultar a preferência."},503);return json({granted:r.data?.granted===true&&r.data?.policy_version===VERSION&&!!hash&&r.data?.address_hash===hash,recordedAt:r.data?.recorded_at||null,emailVerified:!!user.email_confirmed_at});}
    if(body.action!=="set"||typeof body.granted!=="boolean"||Object.keys(body).some(k=>!["action","granted"].includes(k)))return json({error:"Preferência inválida."},400);
    if(body.granted&&(!user.email||!user.email_confirmed_at))return json({error:"Confirme seu e-mail antes de autorizar campanhas."},409);
    // The user's identity, consent version and timestamp are determined server-side.
    const result=await admin.from("marketing_email_consent_events").insert({user_id:user.id,granted:body.granted,policy_version:VERSION,address_hash:body.granted?hash:null}).select("granted,recorded_at").single();
    if(result.error||!result.data)return json({error:"Não foi possível registrar a preferência."},503);
    return json({granted:result.data.granted,recordedAt:result.data.recorded_at,emailVerified:!!user.email_confirmed_at});
  }catch{return json({error:"Serviço indisponível. Tente novamente."},503);}
});
