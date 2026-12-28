// Piloto de conversa. Sem acesso a tabelas, ferramentas ou lançamentos.
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  const fail=status=>res.status(status).json({ok:false});
  if(req.method!=='POST')return fail(405);
  const {GROQ_API_KEY,ALICIA_PILOT_UID}=process.env;
  const token=req.headers.authorization;
  if(!ALICIA_PILOT_UID||!/^Bearer [^\s]+$/.test(token||''))return fail(401);
  const text=req.body?.message;
  if(typeof text!=='string'||!text.trim()||text.length>1400)return fail(400);
  try{
    const auth=await fetch('https://hwmpwvbvgiqotdzkmgwh.supabase.co/auth/v1/user',{
      headers:{apikey:'sb_publishable_T0pRU5KLKhMgVQodovOOjQ_FB4fCMgl',Authorization:token},signal:AbortSignal.timeout(4500)
    });
    if(!auth.ok||(await auth.json()).id!==ALICIA_PILOT_UID)return fail(403);
    if(!GROQ_API_KEY)return fail(503);
    const complex=text.length>280||/planej|estrat|prioriz|anal[ií]s|compare|d[ií]vid|quitar|parcel|renegoci|simul/i.test(text);
    const model=complex?'openai/gpt-oss-120b':'openai/gpt-oss-20b';
    const response=await fetch('https://api.groq.com/openai/v1/chat/completions',{
      method:'POST',signal:AbortSignal.timeout(15000),
      headers:{Authorization:'Bearer '+GROQ_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({model,reasoning_effort:'low',max_completion_tokens:1200,messages:[
        {role:'system',content:'Você é Alicia, assistente de educação financeira do Alicerce. Responda brevemente em português brasileiro, texto simples. Só conhece a mensagem atual. Não tem acesso à conta, não executa ações nem afirma que registrou algo. Não presuma saldo ou pagamentos. Pergunte se faltar informação. Nunca solicite dados identificáveis, credenciais ou documentos.'},
        {role:'user',content:text}
      ]})
    });
    if(!response.ok)return fail(response.status===429?429:502);
    const choice=(await response.json()).choices?.[0];
    const answer=choice?.message?.content;
    if(choice?.finish_reason!=='stop'||typeof answer!=='string'||!answer.trim())return fail(502);
    return res.status(200).json({answer:answer.trim(),model});
  }catch{return fail(502)}
}
