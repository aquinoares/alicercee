/* Conversation state for spending queries. It contains only the subject and period. */
(function(root){
  "use strict";

  var SUBJECTS=[
    {id:"market",label:"Mercado",pattern:/^(?:mercado|supermercado|atacado|atacadao|feira|compras de casa)$/},
    {id:"snack",label:"Lanches",pattern:/^(?:lanche|lanches)$/},
    {id:"bar",label:"Bar",pattern:/^(?:bar|bares)$/},
    {id:"pharmacy",label:"Farmácia",pattern:/^(?:farmacia|remedios?|medicamentos?)$/,subcategories:["farmacia","medicamentos"]},
    {id:"restaurants",label:"Restaurantes",pattern:/^(?:restaurante|restaurantes)$/,subcategories:["restaurante"]},
    {id:"delivery",label:"Delivery",pattern:/^(?:delivery|ifood|i food)$/,subcategories:["delivery"]},
    {id:"fuel",label:"Combustível",pattern:/^(?:combustivel|gasolina)$/,subcategories:["combustivel"]},
    {id:"food",label:"Alimentação",pattern:/^(?:alimentacao|comida)$/},
    {id:"transport",label:"Transporte",pattern:/^(?:transporte|corridas)$/},
    {id:"children",label:"Filhos",pattern:/^(?:(?:meu|minha|meus|minhas) )?filh[oa]s?$/},
    {id:"partner",label:"Esposa ou marido",pattern:/^(?:(?:meu|minha) )?(?:esposa|marido|companheira|companheiro)$/},
    {id:"family",label:"Família",pattern:/^(?:familia|minha familia)$/},
    {id:"pluxee",label:"Sodexo/Pluxee",pattern:/^(?:(?:meu|o) )?(?:sodexo|pluxee)$/},
    {id:"solides",label:"Sólides",pattern:/^(?:(?:meu|o) )?solides$/},
    {id:"benefit",label:"Vale-alimentação",pattern:/^(?:vale alimentacao|beneficios?)$/}
  ];
  var PERIOD=/\b(?:(?:no |do )?mes (?:passado|anterior)|(?:no |do )?mes atual|(?:este|esse|neste|nesse|deste|desse) mes|(?:na |da )?semana passada|(?:esta|nesta|nessa|essa) semana|(?:nos )?ultimos (?:7|sete) dias|(?:nos )?ultimos (?:3|tres) meses|(?:no )?trimestre|anteontem|ontem|hoje)\b/;

  function normalize(value){
    return String(value||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"")
      .replace(/[^a-z0-9]+/g," ").trim()
      .replace(/^(?:alicia\s+)?(?:(?:me fala|me diz|me diga|me conta|queria saber)\s+)(?=quanto\b)/,"")
      .replace(/^alicia\s+/,"");
  }

  function canonicalPeriod(value){
    if(/mes (?:passado|anterior)/.test(value))return "mes passado";
    if(/semana passada/.test(value))return "semana passada";
    if(/semana/.test(value))return "esta semana";
    if(/(?:7|sete) dias/.test(value))return "ultimos 7 dias";
    if(/(?:3|tres) meses|trimestre/.test(value))return "ultimos 3 meses";
    return /^(?:anteontem|ontem|hoje)$/.test(value)?value:"este mes";
  }

  function extract(value){
    var match=value.match(PERIOD);
    var other=match?value.slice(0,match.index)+" "+value.slice(match.index+match[0].length):value;
    var subjectText=other.replace(/\s+/g," ").trim()
      .replace(/^(?:so|apenas)\s+/,"")
      .replace(/^(?:(?:com|no|na|em|pelo|pela|para|pra|pro|de|do|da)\s+)+/,"");
    var subject=SUBJECTS.find(function(entry){return entry.pattern.test(subjectText);});
    return {period:match?canonicalPeriod(match[0]):"",subject:subject,hasText:!!subjectText};
  }

  function benefitSubject(subject){
    return subject==="pluxee"||subject==="solides"||subject==="benefit";
  }

  function spendingQuery(q){
    var direct=q.match(/^quanto\s+(?:eu\s+)?(?:gastei|paguei|dei|mandei|deixei|saiu|foi gasto)\b\s*(.*)$/);
    if(!direct)return null;
    var parts=extract(direct[1]);
    if(parts.hasText&&!parts.subject)return null;
    if(/^quanto (?:eu )?(?:paguei|dei|mandei)\b/.test(q)&&!parts.subject)return null;
    return {kind:"spending",subject:parts.subject?parts.subject.id:"total",period:parts.period||"este mes"};
  }

  function turn(input,state){
    var q=normalize(input);
    var base=state&&state.current;
    if(/^(?:e )?(?:compare|compara|comparar) (?:os dois|esses dois|os periodos)$/.test(q)){
      var previous=state&&state.previous;
      if(base&&previous&&base.kind==="spending"&&previous.kind==="spending"&&base.subject===previous.subject&&(base.marketOnly===true)===(previous.marketOnly===true)&&base.period!==previous.period)
        return {compare:[previous,base]};
      return {prompt:"Quais períodos você quer comparar? Por exemplo, pergunte quanto gastou neste mês e depois diga “E no mês passado?”."};
    }

    var direct=spendingQuery(q);
    if(direct)return {query:direct};
    var isFollowUp=/^e(?:\s|$)/.test(q);
    var suffix=q.replace(/^e\s+/,"");
    var parts=extract(suffix);
    if(!(isFollowUp||parts.period&&!parts.hasText))return null;
    if(parts.hasText&&!parts.subject)return null;
    if(!base)return {prompt:"Qual gasto você quer consultar? Pode dizer, por exemplo, “Quanto gastei no mercado este mês?”."};
    if(base.kind==="market"){
      if(parts.period&&!parts.subject)return {query:{kind:"market",question:base.question,period:parts.period}};
      if(!parts.subject)return null;
    }
    var subject=parts.subject?parts.subject.id:base.subject;
    var marketOnly=parts.subject?benefitSubject(subject)&&(base.kind==="market"||base.subject==="market")&&/^(?:so|apenas)\b/.test(suffix):base.marketOnly===true;
    return {query:{kind:"spending",subject:subject,period:parts.period||base.period,marketOnly:marketOnly}};
  }

  function remember(state,query){
    if(!state||!state.current)return {current:query,previous:null};
    var current=state.current;
    if(current.kind===query.kind&&current.subject===query.subject&&current.period===query.period&&current.question===query.question&&(current.marketOnly===true)===(query.marketOnly===true))return state;
    return {current:query,previous:current};
  }

  function marketQuery(input){
    var q=normalize(input);
    var match=q.match(PERIOD);
    var without=match?q.replace(PERIOD," ").replace(/\s+/g," ").trim():q;
    return {kind:"market",question:without,period:match?canonicalPeriod(match[0]):"este mes"};
  }

  function spending(query,range,rows,wallets){
    var subject=query.subject;
    var descriptor=SUBJECTS.find(function(entry){return entry.id===subject;});
    var label=descriptor?descriptor.label:"Despesas registradas";
    var inside=function(value){return /^\d{4}-\d{2}-\d{2}$/.test(value)&&value>=range.start&&value<=range.end;};
    var market=/\b(?:mercado|supermercado|atacado|atacadao|feira|hortifruti)\b/;
    if(benefitSubject(subject)){
      var eligible=wallets.filter(function(wallet){return subject==="benefit"||wallet.provider===subject;});
      var entries=eligible.flatMap(function(wallet){return wallet.entries||[];}).filter(function(entry){
        return entry&&entry.kind==="debit"&&inside(String(entry.date||""))
          &&(!query.marketOnly||market.test(normalize([entry.subcategory,entry.merchant,entry.description].join(" "))));
      });
      return {label:query.marketOnly?"Mercado com "+label:label,total:sum(entries,"amount"),count:entries.length,missingWallet:!eligible.length};
    }
    var selected=rows.filter(function(row){
      if(!row||!inside(String(row.dataCompra||row.data||"")))return false;
      var category=row.categoria;
      var sub=row.subcategoria;
      if(subject==="total")return true;
      if(descriptor&&descriptor.subcategories)return descriptor.subcategories.includes(sub);
      if(subject==="market")return market.test(normalize([sub,row.local,row.descricao].join(" ")));
      if(subject==="snack")return category==="comida"&&sub==="lanchonete";
      if(subject==="bar")return category==="comida"&&sub==="bar";
      if(subject==="food")return category==="comida";
      if(subject==="transport")return category==="transporte";
      return category==="familia"&&(subject==="family"||sub===(subject==="children"?"filhos":"esposa_marido"));
    });
    return {label:label,total:sum(selected,"valor"),count:selected.length};
  }

  function sum(records,key){
    return Math.round(records.reduce(function(total,row){
      var amount=Number(row[key]);
      return total+(Number.isFinite(amount)&&amount>0?amount:0);
    },0)*100)/100;
  }
  // A follow-up carries filters only. Re-read the reconciled ledger on each turn.
  const bills=[
    ['Aluguel',/\b(?:aluguel|alugueis|aluguel residencial|locacao residencial)\b/],
    ['Internet',/\b(?:internet|intenert|intenret|intenrt|intener|itenert|inernet|interet|internett|intenet|interent|interne|internte|internt|wifi|wi fi|banda larga)\b/],
    ['Energia',/\b(?:energia(?: eletrica)?|luz|eletricidade)\b/],
    ['Água',/\b(?:agua|saneamento)\b/],
    ['Condomínio',/\bcondominio\b/],
    ['Telefone',/\b(?:telefone|celular|telefonia)\b/],
    ['Gás',/\bgas\b/],
    ['Escola',/\b(?:escola|mensalidade escolar)\b/],
    ['Plano de saúde',/\b(?:plano de saude|convenio medico)\b/]
  ];
  function billQuery(ai,store,q,day,offset,money){
    const last=ai._billTopic;
    ai._billTopic=null;
    if(!store.userId||store.lang!=='pt'||!root.AlicerceFinanceV2)return null;
    const prior=last&&last.uid===store.userId&&last.day===day&&last.thread===ai._messages?last:null;
    const month=day.slice(0,7);
    const period=q.match(/\b(?:(?:no |do |desse |deste )?mes (?:passado|anterior|atual|que vem|seguinte)|(?:deste|desse|neste|nesse|este|esse|ultimo|proximo) mes)\b/);
    const key=period?offset(month,/passado|anterior|ultimo/.test(period[0])?-1:/proximo|vem|seguinte/.test(period[0])?1:0):prior&&/^e |^so |^apenas /.test(q)?prior.key:month;
    const text=q.replace(period?.[0]||'',' ').trim().replace(/^e(?: |$)/,'').replace(/^(?:quanto (?:eu )?(?:paguei|gastei|devo|foi|deu)|qual o valor|so|apenas|mostra|me mostra)\b/,'').trim();
    let ids,filter='';
    if(prior&&(!text&&(period||/quanto (?:eu )?(?:paguei|devo|gastei)$/.test(q))||/^(?:os dois|as duas|separado|separados|cada um|quanto paguei|pagos?|pagas?|pendentes?|em aberto|falta pagar|quanto falta pagar)$/.test(text))){
      ids=prior.ids;
      filter=/paguei|gastei|pag[oa]s?$/.test(q)?'pago':/pendente|aberto|falta pagar|devo/.test(q)?'pendente':period?prior.filter:'';
    }else{
      if(!text)return null;
      const parts=text.split(/ e /).map(x=>x.replace(/^(?:(?:de|do|da|no|na|com|o|a|conta) )+/,''));
      ids=[...new Set(parts.map(x=>bills.findIndex(([,re])=>re.exec(x)?.[0]===x)))];
      if(ids.includes(-1)){
        if(parts.length===2&&ids.length===2&&parts.every(x=>/^[a-z]{3,24}$/.test(x))){
          return 'Reconheci '+bills[ids.find(i=>i>=0)][0]+'. Qual é a outra conta? Repita os dois nomes para consultar o total.';
        }
        return null;
      }
      if(!ids.length||ids.length>5)return null;
      filter=/quanto (?:eu )?(?:paguei|gastei)/.test(q)?'pago':/quanto (?:eu )?devo/.test(q)?'pendente':'';
    }
    return showBills(ai,store,day,ids,key,filter,money);
  }
  function showBills(ai,store,day,ids,key,filter,money){
    ai._billTopic={uid:store.userId,thread:ai._messages,day,key,ids,filter};
    ai._horizonOwner=null;ai._spendingConversation=null;
    const links=new Map();
    for(const [field,rows] of [['commitmentId',store.commitments],['obligationMovementId',store.movements],['installmentId',store.installments]]){
      for(const r of rows||[])if(r?.id&&(!r.userId||r.userId===store.userId))links.set(field+r.id,r.descricao);
    }
    const groups=new Map(ids.map(id=>[id,[]])),combined=[];
    for(const row of root.AlicerceFinanceV2.snapshot(store,day).rows){
      if(row.periodDate?.slice(0,7)!==key||filter&&row.status!==filter)continue;
      const linked=['commitmentId','obligationMovementId','installmentId'].map(k=>row[k]&&links.get(k+row[k])).find(Boolean);
      const label=normalize([linked,row.descricao].join(' '));
      const detail=normalize([row.subcategoria,row.estabelecimento].join(' '));
      const explicit=bills.some(([,re])=>re.test(label));
      const hits=ids.filter(id=>bills[id][1].test(explicit?label:detail));
      if(hits.length===1)groups.get(hits[0]).push(row);
      else if(hits.length>1)combined.push(row);
    }
    const totals=rows=>[['pago','pago'],['pendente','em aberto'],['indefinido','a confirmar']].map(([status,label])=>{
      const cents=rows.reduce((n,r)=>n+(r.status===status?r.amountCents:0),0);
      return cents?money(cents/100)+' '+label:'';
    }).filter(Boolean).join(' · ')||'sem registro nesse período';
    const title=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(key+'-01T12:00:00Z'));
    const lines=[title+(filter==='pago'?' · pagamentos':filter?' · em aberto':' · pagamentos e vencimentos')];
    for(const [id,rows] of groups)lines.push(bills[id][0]+' · '+(!rows.length&&combined.length?'sem lançamento individual':totals(rows)));
    if(combined.length)lines.push('Lançamentos conjuntos · '+totals(combined));
    const all=[...groups.values()].flat().concat(combined);
    if(ids.length>1&&all.length)lines.push('Total encontrado · '+totals(all));
    return lines.join('\n');
  }
  function topic(ai,store,day){
    const t=ai._billTopic;
    if(t&&t.uid===store.userId&&t.day===day&&t.thread===ai._messages)
      return {accounts:t.ids.map(i=>bills[i][0]),month:t.key,status:t.filter||'todos'};
    if(ai._horizonOwner===store.userId&&ai._horizonDay===day&&[7,30,90].includes(ai._horizonDays))
      return {days:ai._horizonDays};
  }
  function resolve(ai,store,day,ctx,choice,offset,money){
    const {subject,period,status}=choice;
    if(!ctx.accounts||!['todos','pago','pendente','manter'].includes(status))return;
    const names=subject==='manter'?ctx.accounts:[subject];
    if(!names.every(n=>ctx.accounts.includes(n)))return;
    const ids=names.map(n=>bills.findIndex(b=>b[0]===n));
    const month=day.slice(0,7);
    const key=new Map([['manter',ctx.month],['atual',month],['passado',offset(month,-1)],['proximo',offset(month,1)],['anterior',offset(ctx.month,-1)],['seguinte',offset(ctx.month,1)]]).get(period);
    if(!key||ids.includes(-1))return;
    return showBills(ai,store,day,ids,key,(status==='manter'?ctx.status:status).replace('todos',''),money);
  }
  async function continuation(ai,store,message,ctx){
    const q=normalize(message);
    if(!ctx||!ai.traduzirCompra||store.lang!=='pt'||!q||/\b(?:registre|anote|cadastre|apague|exclua|corrija|comprei|recebi|adicione|transferi|agende)\b/.test(q))return;
    if(!/^(?:e |dess|daquel|del[ae]s|d[oa]s |s[oó] |apenas |agora |volta |mostr|me |faz |quero |quanto |qual |tem |como |sera |o que )/.test(q)&&!message.includes('?'))return;
    if(turn(message,ai._spendingConversation)?.query||/^(?:quanto (?:eu )?gastei|meu saldo|qual (?:e )?meu saldo|me mostra o grafico)\b/.test(q))return;
    return await ai.traduzirCompra(message,false,ctx)||'Não consegui interpretar a continuação. Pode repetir a pergunta com o assunto e o período?';
  }
  root.AlicerceConversa={topic,resolve,continuation,billQuery,turn:turn,remember:remember,marketQuery:marketQuery,spending:spending};
})(typeof window!=="undefined"?window:globalThis);
