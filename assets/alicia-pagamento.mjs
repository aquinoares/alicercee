// A tradução só sugere uma referência. Valores e decisões ficam no dispositivo.
export async function payment(ctx,raw){
  const {ai,store,core,normalize,parseDate,today,money,date,active}=ctx;
  const owner=store.userId,day=today(),n=normalize(raw);
  const stop='Nada foi registrado.';
  const valid=()=>owner&&owner===store.userId&&day===today()&&active();
  const summary=r=>r.name+' · '+money(r.cents/100)+' · vencimento '+date(r.due);
  const list=()=>core.snapshot(store,day).rows.filter(r=>r.status==='pendente'&&r.id&&r.dueDate)
    .map(r=>({source:r.obligationSource,id:r.id,name:r.descricao,cents:r.amountCents,due:r.dueDate}));
  let state=ai._settleDraft;
  ai._settleDraft=null;
  if(!valid())return stop;
  if(state&&(state.owner!==owner||state.day!==day||Date.now()>state.until))return 'Consulta expirada. '+stop;
  if(state&&/^(cancelar|cancela|nao|sair|pare|depois)$/.test(n))return stop;
  function ask(msg){ai._settleDraft=state;return msg+' Diga “cancelar” para sair.'}
  if(!state){
    const text=raw.replace(/^\/ia\s+/i,'');
    if(/[?]/.test(text)||/\b(nao|talvez|amanha|acho|vou|pretendo|se|quero|quanto|recebi|metade|desconto|juros)\b/.test(n))return 'Preciso do valor efetivamente pago. '+stop;
    const nums=text.replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{4})?\b/g,'').match(/\d+(?:[.,]\d+)*/g)||[];
    if(nums.length!==1||!/^\d{1,7}(?:[,.]\d{1,2})?$/.test(nums[0]))return 'Informe um pagamento por vez, com valor e data. '+stop;
    const amount=core.cents(nums[0].replace(',','.'));
    if(!amount)return stop;
    let hint=normalize(text);
    if(/^\/ia\s/i.test(raw)||!/\b(paguei|quitei|abati)\b/.test(n)){
      const r=await ai.traduzirCompra(text,true);
      if(!valid()||r?.intent!=='settlement'||r.amount!==nums[0])return 'Não confirmei a interpretação. Tente “Paguei 50 da dívida de internet hoje”. '+stop;
      if(r.item&&text.includes(r.item))hint=normalize(r.item);
    }
    const ignore=/^(?:a|o|da|do|de|das|dos|conta|divida|parcela|boleto|pagamento|fatura|com|para|meu|minha)$/;
    const rows=list(),matches=rows.filter(r=>normalize(r.name).split(' ').some(w=>w.length>=3&&!ignore.test(w)&&(' '+hint+' ').includes(' '+w+' ')));
    const options=matches.length?matches:rows;
    if(!options.length)return 'Não encontrei conta em aberto com vencimento. Confira em Gastos. '+stop;
    if(options.length>6)return 'Há várias contas. Informe o nome da conta junto do pagamento. '+stop;
    const dateText=text.replace(/\b\d+[.]\d{1,2}\b/g,' ');
    const when=/\b(hoje|ontem|anteontem)\b/.test(n)||/\d\/\d/.test(text)?parseDate(dateText):'';
    state={owner,day,until:Date.now()+300000,amount,options,when};
    if(!matches.length||options.length>1)return ask('Qual conta recebeu o pagamento de '+money(amount/100)+'? Responda com o número.\n'+options.map((r,i)=>(i+1)+'. '+summary(r)).join('\n'));
    state.target=options[0];
  }else if(!state.target){
    if(!/^[1-6]$/.test(n)||!state.options[Number(n)-1])return ask('Escolha um número da lista.');
    state.target=state.options[Number(n)-1];
  }else if(!state.when){
    if(/[?]/.test(raw)||/\b(nao|acho|talvez|paguei|valor|reais)\b/.test(n))return ask('Informe só a data ou cancele para corrigir o valor.');
    state.when=parseDate(raw);
  }
  const r=state.target;
  const target=core.paymentTarget(store,r.source,r.id,day)?.row;
  if(!target||target.amountCents!==r.cents||target.dueDate!==r.due||target.descricao!==r.name)return 'Confira a conta em Gastos. '+stop;
  if(state.amount>r.cents)return 'O pagamento supera o restante de '+money(r.cents/100)+'. '+stop;
  if(!state.when||state.when>day){state.when='';return ask('Quando você pagou '+money(state.amount/100)+' de '+r.name+'? Informe hoje, ontem ou a data.')}
  const req={source:r.source,id:r.id,amount:state.amount/100,date:state.when,token:'chat:'+JSON.stringify([r.source,r.id,state.amount,state.when])};
  const plan=core.planPayment(store,req,day);
  if(!plan.ok||core.paymentCandidates(store,r.source,r.id,day).some(c=>c.amountCents===state.amount))
    return 'Pode haver um pagamento já registrado. Confira em Gastos → Registrar pagamento. '+stop;
  if(!state.ready){
    state.ready=true;
    return ask(summary(r)+'\nPagamento em '+date(state.when)+' de '+money(req.amount)+'. Restará '+money(plan.remainingCents/100)+'. Para salvar, escreva “confirmar pagamento”.');
  }
  if(raw.trim().toLowerCase()!=='confirmar pagamento')return ask('Para salvar, escreva “confirmar pagamento”.');
  if(!valid()||!store.addMovement(plan.movement))return 'Não foi possível registrar. Confira Gastos.';
  return r.name+' · '+money(req.amount)+' pagos em '+date(state.when)+'. '+(plan.remainingCents?'Restam '+money(plan.remainingCents/100)+'.':'Conta quitada.');
}
