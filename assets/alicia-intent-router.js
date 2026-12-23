/* Local conversational actions: loan principal and received income, shared with manual entry.
 * No remote model, no persistence before explicit confirmation. */
(function(root){
  'use strict';
  const fold=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const clean=v=>String(v||'').replace(/\s+/g,' ').replace(/^[\s,.;:!?-]+|[\s,.;:!?-]+$/g,'').trim().slice(0,180);
  const norm=v=>fold(v).replace(/[^a-z0-9]+/g,' ').trim();
  const owns=(store,row)=>row&&(!row.userId||String(row.userId)===String(store.userId));
  const MAX=1000000000; // R$ 10 million, in cents
  const positive=n=>Number.isSafeInteger(n)&&n>0&&n<=MAX;
  const validDate=(core,v)=>typeof v==='string'&&v.length===10&&core.date(v)===v;
  function moneyText(v){
    const raw=String(v||'').trim();
    if(!/^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$|^\d+\.\d{1,2}$/.test(raw))return null;
    const n=raw.includes(',')?Number(raw.replace(/\./g,'').replace(',','.')):/^\d{1,3}(?:\.\d{3})+$/.test(raw)?Number(raw.replace(/\./g,'')):Number(raw);
    const c=Math.round(n*100);return positive(c)?c:null;
  }
  const dateToken=/\b(?:20\d{2}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|(?:no )?dia \d{1,2}(?: de [a-zçãé]+(?: de 20\d{2})?)?|(?:depois de )?amanh[aã]|anteontem|ontem|hoje|em \d+ dias?)\b/gi;
  const countToken=/\b(?:em\s+)?(\d{1,3})\s*(?:parcelas?|vezes|x)\b/gi;
  const cashToken=/(?:R\$\s*([\d.]+(?:,\d{1,2})?)|\b([\d.]+(?:,\d{1,2})?)\s*reais?\b)/gi;
  function amount(raw, numberWords, allowBare=false){
    if(/(?:^|\s)[-−]\s*(?:R\$\s*)?\d/.test(raw))return null;
    const matches=[...raw.matchAll(cashToken)];
    if(matches.length===1)return moneyText(matches[0][1]||matches[0][2]);
    if(matches.length>1)return null;
    const without=raw.replace(dateToken,' ').replace(countToken,' ');
    const candidates=[...without.matchAll(/\b\d+(?:[.,]\d+)*\b/g)];
    if(candidates.length===1&&allowBare)return moneyText(candidates[0][0]);
    if(candidates.length)return null;
    const word=fold(without).match(/\b([a-z ]+?)\s+reais?\b/);
    if(word&&numberWords){
      const parts=word[1].trim().split(/\s+/);
      for(let i=0;i<parts.length;i++){const n=numberWords(parts.slice(i).join(' '));if(positive(Math.round(n*100))&&n!==null)return Math.round(n*100);}
    }
    if(allowBare&&numberWords){const n=numberWords(without);if(n!==null&&positive(Math.round(n*100)))return Math.round(n*100);}
    return null;
  }
  function dueDay(text, helpers){
    const direct=helpers.parseDate(text);
    if(direct)return direct;
    const m=fold(text).match(/^(?:no )?(?:dia )?(\d{1,2})$/)||fold(text).match(/\bdia\s+(\d{1,2})(?![\d/])\b/);
    if(!m)return '';
    const reference=helpers.today(),d=Number(m[1]);
    if(d<1||d>31)return '';
    for(let i=0;i<2;i++){
      const [y,mo]=reference.split('-').map(Number),p=new Date(Date.UTC(y,mo-1+i,1));
      const candidate=p.toISOString().slice(0,7)+'-'+String(d).padStart(2,'0');
      if(candidate>=reference&&validDate(helpers.core,candidate))return candidate;
    }
    return '';
  }
  function infer(raw, h){
    const original=clean(raw).replace(/^al[ií]cia[\s,:]+/i,'').replace(/^(?:eu )/i,'');
    const n=norm(original);
    if(!n||/\?$/.test(String(raw).trim())||/^(?:quanto|qual|quais|quando|como|onde|quem|por que|me mostra|me diz|me diga|se|nao|ainda nao|vou|pretendo|quero saber)\b/.test(n))return null;
    if(/\b(?:cartao|credito|debito) emprestad[oa]\b/.test(n)||/^emprestei (?:o |meu |um )?cartao\b/.test(n)||/\b(?:nao cheguei a|ainda nao transferi|ainda nao recebi|nao aconteceu)\b/.test(n))return null;
    const contract=root.AliciaContractActions?.infer(raw,h);
    if(contract)return contract;
    // Settlements, refunds, transfers and sales conversions are not new income or loans.
    if(/^(?:paguei|quitei)\b/.test(n)&&/\bemprestim[oa]s?\b/.test(n))return {kind:'settlement'};
    if(/^(?:recebi|ganhei|caiu|entrou|paguei|quitei)\b/.test(n)&&/\b(?:de volta|reembols\w*|estorno|devolu\w*|devolveu|quitacao|parcela do emprestimo|paguei (?:o |um )?emprestimo|quitei (?:o |um )?emprestimo|minha (?:outra )?conta|meu (?:outro )?banco|vale alimentacao)\b/.test(n))return {kind:'settlement'};
    const intent=n.replace(/^(?:anote|anota|registre|registra|cadastra|cadastre|adicione|adiciona|lance|lanca)(?: que)?\s+/,'');
    const reminder=intent.match(/^(?:me (?:lembre|lembra|avise|avisa)|(?:crie|criar|registre|registrar|anote|anotar) (?:um )?lembrete|(?:um )?lembrete)\b/);
    if(reminder&&!/\bantes\b/.test(intent)){
      if(/\b(?:todo dia|todos os dias|toda semana|todo mes|mensal|semanal|diariamente)\b/.test(intent))return {kind:'recurringReminder'};
      const desc=clean(original.replace(/^(?:me (?:lembre|lembra|avise|avisa)|(?:(?:crie|criar|registre|registrar|anote|anotar)\s+)?(?:um )?lembrete)(?:\s+(?:de|para|pra))?\s*/i,'').replace(dateToken,' ').replace(/(?:às|\bas)\s*\d{1,2}(?::\d{2}|h\d{0,2})?(?:\s+da (?:tarde|noite|manha))?|\b\d{1,2}h\d{0,2}\b/gi,' ').replace(/\s+(?:no|em|para|pra)$/i,''));
      return {kind:'reminder',description:desc,reminderDate:dueDay(original,h),time:h.parseTime?h.parseTime(original):''};
    }
    const out=/^(?:emprestei\b|dei\b.*\bemprestad[oa]\b)/.test(intent);
    const incoming=/^(?:(?:peguei|tomei|recebi)\b.*\bemprestad[oa]\b|(?:peguei|tomei|contratei)\s+(?:um )?emprestimo\b|[a-z ]{2,80} me emprestou\b)/.test(intent);
    const ambiguous=/^fiz (?:um )?emprestimo\b/.test(intent)||/^(?:(?:um|novo) )?emprestimo\b/.test(intent)&&/^(?:anote|anota|registre|registra|cadastre|cadastra|adicione|adiciona|lance|lanca)\b/.test(n);
    if(out||incoming||ambiguous){
      const split=original.match(/\b(?:para (?:me )?(?:pagar|devolver)|(?:vai |vou )?(?:me )?devolver|(?:vai |vou )?(?:me )?pagar|vencimento|vence|primeira parcela)\b/i);
      const head=split?original.slice(0,split.index):original;
      const tail=split?original.slice(split.index):'';
      const count=[...original.matchAll(countToken)];
      const number=count.length===1?Number(count[0][1]):count.length>1||/\bparcelad[oa]\b|\bparcelas\b/i.test(original)?null:1;
      let person='';
      if(incoming&&/\bme emprestou\b/i.test(head))person=clean(head.split(/\bme emprestou\b/i)[0].replace(/^(?:anote|registre)(?: que)?\s+/i,''));
      else{
        const rx=out?/\b(?:para|pra|pro|a|ao)\s+(.+)$/i:/\b(?:de|do|da|com)\s+(.+)$/i;
        const m=head.match(rx);
        if(m)person=clean(m[1].replace(dateToken,' ').replace(countToken,' ').replace(cashToken,' ').replace(/\b(?:em|no|na|por)\s+(?:pix|dinheiro|transfer[eê]ncia)\b/gi,' ').replace(/\b(?:emprestad[oa]|dinheiro|reais?)\b/gi,' '));
      }
      person=clean(person.replace(/^(?:o|a)\s+/i,'').replace(/[,;]\s*(?:ele|ela|eu)\s*$/i,''));
      if(!/[a-zÀ-ÿ]/i.test(person)||/^(?:mim|minha conta|meu banco)$/i.test(person))person='';
      const transferDate=h.parseDate(head.replace(cashToken,' '))||(/\bdia\s+\d/.test(fold(head))?'':h.today());
      return {kind:'loan',direction:out?'emprestei':incoming?'peguei':'',person,amountCents:amount(head,h.numberWords,true),transactionDate:transferDate<=h.today()?transferDate:'',dueDate:tail?dueDay(tail,h):'',installments:Number.isInteger(number)&&number>=1&&number<=120?number:null,method:/\bpix\b/.test(n)?'pix':/\bem dinheiro\b|\bem especie\b/.test(n)?'dinheiro':''};
    }
    if(/^(?:recebi|ganhei|caiu|entrou)\b/.test(intent)){
      if(/\b(?:emprest\w*|devolu\w*|estorno|reembolso|transferencia entre|minha conta|meu banco)\b/.test(intent))return {kind:'settlement'};
      const extra=/\b(?:renda extra|trabalho extra|servico extra|freela(?:nce)?|bico)\b/.test(intent);
      let desc=clean(original.replace(/^(?:(?:anote|registre|cadastre|adicione|lance)(?: que)?\s+)?(?:recebi|ganhei|caiu|entrou)\s*/i,'').replace(cashToken,' ').replace(dateToken,' ').replace(/\b\d+(?:[.,]\d+)*\b/g,' ').replace(/^(?:de|do|da|por|com|em|um|uma)\s+/i,'').replace(/\b(?:via|no|em|por)\s+(?:pix|dinheiro)\b/gi,' '));
      if(!/[a-zÀ-ÿ]/.test(desc)||/^(?:dinheiro|pix|reais|valor|na conta)$/i.test(desc))desc='';
      if(!/\b(?:salario|renda|servico|trabalho|bico|freela\w*|venda|comissao|bonus|premio|gorjeta|presente|doacao|honorario|pro labore)\b/.test(intent))desc='';
      if(extra&&!desc)desc='Renda extra';
      const dt=h.parseDate(original.replace(cashToken,' '))||(/\bdia\s+\d/.test(fold(original))?'':h.today());
      return {kind:'income',description:desc,extra,amountCents:amount(original,h.numberWords,true),transactionDate:dt<=h.today()?dt:''};
    }
    return null;
  }
  function next(d){
    if(root.AliciaContractActions?.isKind(d.kind))return root.AliciaContractActions.next(d);
    if(d.kind==='reminder')return !d.description?'reminderText':!d.reminderDate?'reminderDate':'confirm';
    if(d.kind==='loan'&&!d.direction)return 'direction';
    if(!positive(d.amountCents))return 'amountCents';
    if(d.kind==='loan'&&!d.person)return 'person';
    if(d.kind==='income'&&!d.description)return 'description';
    if(!d.transactionDate)return 'transactionDate';
    if(d.kind==='loan'&&!d.dueDate)return 'dueDate';
    if(d.kind==='loan'&&(!Number.isInteger(d.installments)||d.installments<1||d.installments>120||d.installments>d.amountCents))return 'installments';
    return 'confirm';
  }
  const questions={
    reminderText:'O que você quer que eu lembre?',
    reminderDate:'Para qual dia? Informe amanhã ou uma data de vencimento.',
    direction:'Você emprestou dinheiro a alguém ou pegou dinheiro emprestado?',
    amountCents:'Qual foi o valor total em reais?',
    person:'Com quem foi o empréstimo?',
    description:'Qual foi a origem desse dinheiro? Por exemplo, salário ou serviço extra. Se foi devolução, transferência própria ou empréstimo, me diga isso para não registrar como receita.',
    transactionDate:'Em qual data o dinheiro realmente entrou ou saiu? Informe hoje, ontem ou a data completa.',
    dueDate:'Quando será a primeira devolução ou pagamento? Informe o vencimento, por exemplo dia 30 ou 30/01/2027.',
    installments:'Em quantas parcelas será devolvido? Informe de 1 a 120.'
  };
  function prompt(d,h){return root.AliciaContractActions?.isKind(d.kind)?root.AliciaContractActions.question(d,h):questions[next(d)];}
  function summary(d,h){
    if(root.AliciaContractActions?.isKind(d.kind))return root.AliciaContractActions.summary(d,h);
    const date=v=>v.split('-').reverse().join('/');
    const money=v=>h.formatMoney(v/100);
    if(d.kind==='reminder')return 'Lembrete · '+d.description+'\nData: '+date(d.reminderDate)+(d.time?' às '+d.time:' · sem horário')+'\nSerá um lembrete na agenda, sem gerar dívida nem pagamento. Confirma? Responda confirmar ou cancelar.';
    if(d.kind==='loan')return (d.direction==='emprestei'?'Empréstimo a receber':'Empréstimo a pagar')+' · '+d.person+'\nValor total: '+money(d.amountCents)+'\nDinheiro '+(d.direction==='emprestei'?'entregue':'recebido')+': '+date(d.transactionDate)+'\nPrimeiro vencimento: '+date(d.dueDate)+'\n'+d.installments+' parcela(s). O valor principal não será classificado como receita ou despesa.\nConfirma? Responda confirmar ou cancelar.';
    return (d.extra?'Renda extra':'Entrada recebida')+' · '+d.description+'\n'+money(d.amountCents)+' em '+date(d.transactionDate)+'\nNenhuma dívida será quitada automaticamente. Confirma? Responda confirmar ou cancelar.';
  }
  function reply(d,raw,h){
    const n=norm(raw),field=next(d);
    if(root.AliciaContractActions?.isKind(d.kind)){root.AliciaContractActions.reply(d,raw,h);return '';}
    if(field==='reminderText'){if(/[a-zÀ-ÿ]/.test(raw)&&!/^(?:sim|nao|confirmar)$/.test(n))d.description=clean(raw);}
    else if(field==='reminderDate'){const date=dueDay(raw,h);if(date&&date>=h.today()){d.reminderDate=date;d.time=h.parseTime?.(raw)||d.time||'';}}
    else if(field==='direction'){
      if(/\b(?:emprestei|dei|a receber)\b/.test(n))d.direction='emprestei';
      else if(/\b(?:peguei|recebi|tomei|a pagar)\b/.test(n))d.direction='peguei';
    }else if(field==='amountCents')d.amountCents=amount(raw,h.numberWords,true);
    else if(field==='person'){
      const value=clean(raw.replace(/^(?:para|pra|pro|ao|do|da|de|com)\s+/i,''));
      if(/[a-zÀ-ÿ]/.test(value)&&!/[0-9?]/.test(value)&&!/^\b(?:sim|nao|confirmar|hoje|ontem|amanha)\b$/i.test(value))d.person=value;
    }else if(field==='description'){
      if(/\b(?:devolu\w*|devolveu|reembolso|estorno|emprest\w*|minha conta|meu banco|transferencia)\b/.test(n))return 'settlement';
      if(/[a-zÀ-ÿ]/.test(raw)&&!/[?]/.test(raw)&&!/^(?:sim|nao|confirmar)$/.test(n)){d.description=clean(raw);d.extra=/\b(?:renda extra|trabalho extra|servico extra|freela(?:nce)?|bico)\b/.test(n);}
    }else if(field==='transactionDate'){const date=h.parseDate(raw);if(date&&date<=h.today())d.transactionDate=date;}
    else if(field==='dueDate'){const date=dueDay(raw,h);if(date&&date>=d.transactionDate)d.dueDate=date;}
    else if(field==='installments'){
      const m=n.match(/^(?:em )?(\d{1,3})(?: parcelas?| vezes| x)?$/);const count=m&&Number(m[1]);if(count>=1&&count<=120&&count<=d.amountCents)d.installments=count;
    }
    return '';
  }
  // Same writer used by the manual loan form and Alicia. Build every linked row before a single save.
  function registerLoan(store,core,data,today,uid,schedule){
    const {direction,person,amountCents,transactionDate,dueDate,installments}=data;
    if(!core||!store.userId||!['emprestei','peguei'].includes(direction)||!clean(person)||!positive(amountCents)||!validDate(core,transactionDate)||transactionDate>today||!validDate(core,dueDate)||dueDate<transactionDate)return null;
    const parts=core.allocateCents(amountCents,installments);
    if(!parts.length)return null;
    if(!['loans','movements','installments'].every(k=>Array.isArray(store[k])))return null;
    const userId=store.userId,id=uid(),now=new Date().toISOString(),out=direction==='emprestei',name=clean(person);
    const loan={id,userId,tipo:direction,pessoa:name,valorTotal:amountCents/100,parcelas:installments,valorParcela:parts[0]/100,forma:['pix','dinheiro','transferencia'].includes(data.method)?data.method:'',dataInicio:transactionDate,primeiroVencimento:dueDate,status:'ativo'};
    const move={id:uid(),userId,tipo:'transferencia',direction:out?'saida':'entrada',descricao:(out?'Emprestei':'Peguei emprestado')+' - '+name,valor:amountCents/100,data:transactionDate,dataPagamento:transactionDate,status:'pago',loanId:id,createdAt:now};
    const rows=parts.map((c,i)=>({id:uid(),userId,loanId:id,tipo:out?'receber':'pagar',descricao:name,parcelaAtual:i+1,parcelas:installments,valor:c/100,data:schedule(dueDate,i),status:'pendente'}));
    if(rows.some(r=>!validDate(core,r.data)))return null;
    store.loans.push(loan);store.movements.push(move);store.installments.push(...rows);
    store.save();
    return loan;
  }
  function registerIncome(store,core,data,today){
    if(!core||!store.userId||!clean(data.description)||!positive(data.amountCents)||!validDate(core,data.transactionDate)||data.transactionDate>today)return null;
    return store.addMovement({tipo:'receita',descricao:clean(data.description),valor:data.amountCents/100,data:data.transactionDate,dataPagamento:data.transactionDate,status:'pago',categoria:'renda',subcategoria:'outras',...(data.extra?{incomeKind:'extra'}:{})});
  }
  function registerReminder(store,core,data,today){
    if(!core||!store.userId||!clean(data.description)||!validDate(core,data.reminderDate)||data.reminderDate<today||data.time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(data.time))return null;
    return store.addCommitment({tipo:'lembrete',descricao:clean(data.description),valor:null,data:data.reminderDate,hora:data.time||'',status:'pendente',repeticao:'nenhuma',avisos:data.time?[0]:[],feitos:[],origem:'alicia'});
  }
  function hasOtherDraft(a){return !!(a._documentDraftV2||a._pendingExpenseDraft||a._pendingExpenseEdit||a._pendingFinancialReview||a._pendingBenefitPurchase||a._pendingDebtDraft||a._pendingAppointmentDraft||a._pendingPaymentCheck||a._paymentReview||a._billReview);}
  function handle(a,raw,store,h){
    if(store.lang!=='pt'||!h.core)return null;
    let d=a._pendingIntentLaunch;
    if(d&&d.owner!==String(store.userId)){a._pendingIntentLaunch=null;d=null;}
    if(d){
      const n=norm(raw);
      if(/^(?:cancelar|cancela|nao|desisti|deixa pra la|esquece)$/.test(n)){a._pendingIntentLaunch=null;return 'Lançamento cancelado. Nenhum registro foi alterado.';}
      if(hasOtherDraft(a))return 'Conclua ou descarte o outro lançamento em revisão antes de confirmar este.';
      if(next(d)==='confirm'&&/^(?:sim|confirmar|confirmo|pode salvar|salvar|sim confirmo)$/.test(n)){
        if(!store.userId||d.owner!==String(store.userId)){a._pendingIntentLaunch=null;return 'A conta mudou. Nenhum lançamento foi confirmado.';}
        // Reject exact recent/manual duplicates rather than double-recording principal/receipts.
        const isContract=root.AliciaContractActions?.isKind(d.kind);
        const duplicate=isContract?root.AliciaContractActions.duplicate(store,h.core,d):d.kind==='reminder'?(store.commitments||[]).some(r=>owns(store,r)&&r.tipo==='lembrete'&&norm(r.descricao)===norm(d.description)&&r.data===d.reminderDate&&String(r.hora||'')===String(d.time||'')):d.kind==='loan'?(store.loans||[]).some(r=>owns(store,r)&&r.tipo===d.direction&&norm(r.pessoa)===norm(d.person)&&h.core.cents(r.valorTotal)===d.amountCents&&r.dataInicio===d.transactionDate):(store.movements||[]).some(r=>owns(store,r)&&r.tipo==='receita'&&norm(r.descricao)===norm(d.description)&&h.core.cents(r.valor)===d.amountCents&&r.data===d.transactionDate);
        a._pendingIntentLaunch=null;
        if(duplicate)return 'Encontrei um lançamento com os mesmos dados. Não criei outro. Confira o histórico antes de registrar novamente.';
        const saved=isContract?(d.kind==='insurance'?h.registerPolicy?.(d):h.registerContract?.(d)):d.kind==='reminder'?registerReminder(store,h.core,d,h.today()):d.kind==='loan'?h.registerLoan(d):h.registerIncome(d);
        if(isContract)return saved?(d.kind==='insurance'?'Seguro registrado com as movimentações ou parcelas vinculadas.':'Contrato registrado com as parcelas em aberto vinculadas a Gastos. Nenhum pagamento antigo foi recriado.'):'Não registrei o contrato. Confira os dados e o histórico: pode haver um lançamento semelhante ou um vencimento inválido.';
        return saved?(d.kind==='reminder'?'Lembrete registrado no Calendário. Os avisos funcionam na central de alertas do aplicativo.':d.kind==='loan'?'Empréstimo registrado em Empréstimos, com movimentação no caixa e parcelas vinculadas.':'Entrada registrada. O histórico financeiro e o saldo foram atualizados.'):'Não consegui confirmar o lançamento. Confira os dados e tente novamente.';
      }
      if(next(d)==='confirm')return 'Confira os dados abaixo. Para mudar alguma informação, cancele e descreva o lançamento novamente.\n'+summary(d,h);
      if(next(d)!=='direction'&&infer(raw,h)&&!/^\b(?:emprestei|peguei|recebi)\b$/i.test(raw))return 'Já estou preparando um lançamento. Conclua ou diga cancelar antes de começar outro.';
      if(reply(d,raw,h)==='settlement'){a._pendingIntentLaunch=null;return 'Isso não é uma receita nova. Confira o empréstimo, reembolso ou transferência original; nenhum valor foi salvo.';}
      return next(d)==='confirm'?summary(d,h):prompt(d,h);
    }
    const found=infer(raw,h);
    if(!found)return null;
    if(hasOtherDraft(a))return 'Há outro lançamento em revisão. Conclua ou cancele antes de iniciar este novo registro.';
    if(found.kind==='contractUnsupported')return root.AliciaContractActions.unsupportedMessage(found.reason);
    if(found.kind==='recurringReminder')return 'Entendi que é um lembrete recorrente. Use Lembrete no menu + para definir repetição e avisos; não salvei um lembrete único por engano.';
    if(found.kind==='settlement')return 'Isso parece uma devolução, pagamento ou transferência, não uma nova receita. Confira a movimentação original em Gastos ou Empréstimos; nada foi salvo.';
    if(!store.userId)return 'Entre na sua conta para registrar esse lançamento.';
    if(found.kind==='loan'&&found.dueDate&&found.dueDate<found.transactionDate)found.dueDate='';
    if(found.kind==='reminder'&&found.reminderDate<h.today())found.reminderDate='';
    a._pendingIntentLaunch={...found,owner:String(store.userId)};
    const contractLabel={financing:'um financiamento',consortium:'um consórcio',insurance:'um seguro de veículo'};
    const intro=contractLabel[found.kind]?'Entendi: vamos registrar '+contractLabel[found.kind]+'. ':found.kind==='reminder'?'Entendi: você quer criar um lembrete. ':found.kind==='loan'?(found.direction==='emprestei'?'Entendi: você emprestou dinheiro. ':found.direction==='peguei'?'Entendi: você pegou dinheiro emprestado. ':'Entendi que é um empréstimo. '):'Entendi que você recebeu dinheiro. ';
    return intro+(next(found)==='confirm'?summary(found,h):prompt(found,h));
  }
  root.AliciaIntentRouter=Object.freeze({infer,handle,next,registerLoan,registerIncome,registerReminder});
})(typeof window!=='undefined'?window:globalThis);
