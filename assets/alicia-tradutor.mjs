// Only fixed read-only questions can reach local handlers. Never execute model text.
const questions=[
  'Resumo financeiro','Previsão 7 dias','Previsão 30 dias','Previsão 90 dias',
  'Quanto devo?','Quais contas estão atrasadas?','Quais contas já paguei?',
  'Quais contas esqueci?','Quais são minhas contas fixas?','Quais contas mudaram de valor?',
  'O que preciso conferir?','Quais são meus padrões de consumo?','O que mudou nos meus gastos?',
  'Onde gastei mais?','Onde gastei menos?'
];
export async function translate(text,query,store,ai){
  const ctx=query&&typeof query==='object'?query:undefined;
  query=!!query;
  const engine=window.AliciaDebtFollowup,day=engine.today();
  const uid=store.userId,history=ai._messages;
  const current=()=>day===engine.today()&&uid===store.userId&&store.screen==='assistente'&&history===ai._messages;
  if(!uid||!current()||!text.trim()||text.length>1400||/@|https?:|www\.|(?:\d[ .()\/-]*){9}|\b(?:senha|cpf|cnpj|token|cvv|ag[eê]ncia|rg|cep|chave pix|password|c[oó]digo de acesso)\b/i.test(text))return null;
  if(query&&(text.length<5||['_paymentReview','_pendingPaymentCheck','_pendingExpenseEdit','_pendingExpenseDraft','_billReview','_documentDraftV2','_pendingDebtDraft','_pendingAppointmentDraft','_pendingFinancialReview','_pendingBenefitPurchase','_settleDraft'].some(k=>ai[k])))return null;
  const key='alicia:groq:'+uid,now=Date.now();
  // Browser-side safety budget. No message content stored.
  const calls=JSON.parse(localStorage.getItem(key)||'[]').filter(t=>t>now-86400000);
  if(calls.length>=30){if(query)return 'Limite local de interpretações atingido. Tente “Resumo financeiro”.';return null;}
  const {data}=await window.alicerceSupabase.auth.getSession();
  if(!current()||data?.session?.user?.id!==uid)return null;
  const headers={'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token};
  const pilot=await fetch('/api/alicia-groq',{method:'POST',headers,body:JSON.stringify({pilot:true}),signal:AbortSignal.timeout(6500)});
  if(!pilot.ok||!(await pilot.json()).pilot||!current())return null;
  localStorage.setItem(key,JSON.stringify([...calls,now]));
  const response=await fetch('/api/alicia-groq',{method:'POST',headers,body:JSON.stringify({message:text,query,context:ctx}),signal:AbortSignal.timeout(23000)});
  if(!response.ok)return query?'Interpretação indisponível. Tente “Resumo financeiro” ou “Quanto devo?”.':null;
  const r=await response.json();
  if(!current())return null;
  if(!query)return r;
  const clarify='Quais contas e qual período você quer consultar?';
  if(r.choice&&ctx?.accounts)return window.AlicerceConversa.resolve(ai,store,day,ctx,r.choice,engine.monthOffset,engine.formatMoney)||clarify;
  if(ctx?.days&&['sem_entradas','mesmo_prazo'].includes(r.forecast)){
    ai._horizonOwner=uid;ai._horizonDay=day;ai._horizonDays=ctx.days;
    return engine.handleMessage(ai,r.forecast==='sem_entradas'?'E se não receber nada?':'E em '+ctx.days+' dias?');
  }
  if(ctx&&r.route===-1){
    if(ctx.accounts)window.AlicerceConversa.resolve(ai,store,day,ctx,{subject:'manter',period:'manter',status:'manter'},engine.monthOffset,engine.formatMoney);
    if(ctx.days){ai._horizonOwner=uid;ai._horizonDay=day;ai._horizonDays=ctx.days;}
    return ctx.accounts?clarify:'Quer mudar o prazo da previsão ou simular sem novas entradas?';
  }
  if(!Number.isInteger(r.route)||!questions[r.route])return 'Não consegui identificar uma consulta segura. Pergunte sobre uma conta, seus hábitos ou a previsão dos próximos 30 dias.';
  const question=questions[r.route],context={};
  const answer=window.AliciaDebtFollowup.handleMessage(context,question);
  if(typeof answer!=='string'||!answer)return null;
  if(context._horizonOwner===uid){
    ai._hypothesis=0;ai._horizonOwner=uid;ai._horizonDay=context._horizonDay;ai._horizonDays=context._horizonDays;
  }
  return question+'\n'+answer;
}
