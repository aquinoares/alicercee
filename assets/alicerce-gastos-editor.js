/* Gastos: independent expense corrections, guarded removal and contextual category hints.
   Reads only the active account's in-memory records. No storage or network calls. */
(function(root){
  'use strict';
  const list=(s,k)=>Array.isArray(s?.[k])?s[k]:[];
  const own=(s,r)=>!!r&&(!r.userId||String(r.userId)===String(s.userId));
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const date=s=>{const a=String(s||'');return /^\d{4}-\d{2}-\d{2}$/.test(a)&&Number.isFinite(Date.parse(a+'T00:00:00Z'))&&new Date(a+'T00:00:00Z').toISOString().slice(0,10)===a?a:'';};
  const methods=['pix','dinheiro','debito','transferencia','boleto','outro'];
  const linkKeys=['obligationMovementId','installmentId','commitmentId','loanId','cardId','compraId','financingId','financiamentoId','consorcioId','consortiumId','insuranceId','benefitWalletId','benefitId','benefitCardId','cashMovementId','expenseMovementId','settlementId','paymentMovementId','fromCard','reconciliationV2','quickSettlement','personId','familyCategoryId'];
  const reverseKeys=['movementId','obligationMovementId','cashMovementId','expenseMovementId','settlementId','paymentMovementId','linkedMovementId','sourceMovementId','paidMovementId'];
  const collections=['movements','installments','commitments','loans','cards','financing','consortium','insurance','plans'];
  function state(r){
    if(root.AlicerceFinanceV2?.status)return root.AlicerceFinanceV2.status(r);
    const a=r?.status,b=r?.paymentStatus;
    if(['cancelado','excluido','concluido'].includes(a))return 'encerrado';
    const n=v=>v==='pago'||v==='recebido'?'pago':v==='pendente'||v==='aberto'?'pendente':'';
    return n(a)&&n(b)&&n(a)!==n(b)?'indefinido':n(a)||n(b)||'indefinido';
  }
  function target(store,id){
    if(!store?.userId||!id)return null;
    const rows=list(store,'movements').filter(r=>own(store,r)&&String(r.id)===String(id));
    if(rows.length!==1||rows[0].tipo!=='despesa'||state(rows[0])==='encerrado')return null;
    return rows[0];
  }
  function linked(store,r){
    if(!r||linkKeys.some(k=>!!r[k]))return true;
    const id=String(r.id);
    return collections.some(k=>list(store,k).some(x=>x!==r&&own(store,x)&&reverseKeys.some(f=>x[f]&&String(x[f])===id)));
  }
  // Stale-form guard; not an authorization mechanism. Does not expose document contents in markup.
  function signature(store,r){
    const value=JSON.stringify([String(store.userId||''),r,linked(store,r)]);let h=2166136261;
    for(let i=0;i<value.length;i++){h^=value.charCodeAt(i);h=Math.imul(h,16777619);}
    return value.length.toString(36)+'-'+(h>>>0).toString(36);
  }
  function get(store,id){
    const r=target(store,id);if(!r||linked(store,r))return null;
    return {record:r,signature:signature(store,r),status:state(r)};
  }
  function guarded(store,input){
    const r=get(store,input?.id);
    if(!r)return {ok:false,error:'Este gasto está vinculado a outro registro ou não está disponível. Corrija na origem, sem duplicar pagamentos.'};
    if(String(input.owner||'')!==String(store.userId)||input.signature!==r.signature)return {ok:false,error:'O lançamento mudou. Abra a correção novamente.'};
    return {ok:true,...r};
  }
  const err=error=>({ok:false,error});
  function edit(store,input,validPair,today,isSuspicious){
    const p=guarded(store,input);if(!p.ok)return p;
    const raw=p.record;
    const description=String(input.description||'').trim(),merchant=String(input.merchant||'').trim();
    const location=input.location===undefined?String(raw.documentLocation||''):String(input.location||'').trim();
    const amount=root.AlicerceFinanceV2?.cents?root.AlicerceFinanceV2.cents(input.amount):Math.round(Number(input.amount)*100);
    const status=input.status,ref=date(input.date),due=date(input.dueDate),paid=date(input.paidDate);
    const category=String(input.category||''),subcategory=String(input.subcategory||''),method=String(input.method||'');
    if(!description||description.length>120||merchant.length>100||isSuspicious?.(description)||isSuspicious?.(merchant))return err('Use uma descrição curta e um estabelecimento válido, sem colar a nota inteira.');
    if(location&&!isCityOnly(location))return err('Localização: informe apenas cidade e UF, como Milagres, BA.');
    if(isCityOnly(description)||isCityOnly(merchant))return err('A cidade deve ficar no campo Localização.');
    if(!Number.isSafeInteger(amount)||amount<=0||amount>100000000)return err('Informe um valor válido maior que zero.');
    if(!ref)return err('Informe a data real do lançamento.');
    if(!['pago','pendente','indefinido'].includes(status))return err('Selecione a situação do pagamento.');
    if(input.dueDate&&!due||input.paidDate&&!paid)return err('Confira as datas informadas.');
    if(status==='pendente'&&!due)return err('Informe o vencimento da conta em aberto.');
    if(status==='pago'){
      if(!paid&&(p.status!=='pago'||date(raw.dataPagamento)||raw.data!==ref))return err('Informe a data real do pagamento.');
      if((paid||ref)>today)return err('Pagamento não pode ter data futura.');
    }
    const existingMethod=String(raw.pagamento||raw.formaPagamento||raw.metodoPagamento||raw.paymentMethod||raw.forma||'');
    if(method&&!methods.includes(method)&&method!==existingMethod)return err('Confira a forma de pagamento.');
    if(!validPair(category,subcategory))return err('Selecione a categoria e a subcategoria ou Outros · A classificar.');
    if(raw.analysis?.items?.length&&amount!==Math.round(Number(raw.valor)*100))return err('Esta compra tem produtos conferidos. Corrija o comprovante na origem para preservar a soma dos itens.');
    const patch={descricao:description,estabelecimento:merchant,valor:amount/100,data:status==='pendente'?due:ref,status,paymentStatus:status,categoria:category,subcategoria:subcategory,classificationConfirmed:!!input.confirmed&&(category!=='outros'||subcategory!=='nao_identificado')};
    patch.classificationReviewKey=patch.classificationConfirmed?reviewKey(description,merchant,category,subcategory):'';
    patch.classificationSource=patch.classificationConfirmed?'user-confirmed':'unconfirmed';
    if(input.location!==undefined)patch.documentLocation=location;
    if(Object.prototype.hasOwnProperty.call(raw,'local'))patch.local=merchant;
    // Category is independent of payment and whether this record is an obligation.
    if(status==='pendente'||due){patch.dataVencimento=due;patch.vencimentoOriginal=due;patch.naturezaFinanceira='divida';}
    else if(raw.dataVencimento||raw.vencimentoOriginal){patch.dataVencimento='';patch.vencimentoOriginal='';if(raw.naturezaFinanceira==='divida')patch.naturezaFinanceira='';}
    if(status==='pago'){
      if(paid)patch.dataPagamento=paid;
      else if(!raw.dataPagamento)delete patch.dataPagamento; // legacy paid item: do not invent actual payment date
    }else{patch.dataPagamento='';patch.paidAt='';patch.paid_at='';}
    if(status!=='pago'||method!==existingMethod){
      patch.forma=status==='pago'?method:'';
      for(const key of ['pagamento','formaPagamento','metodoPagamento','paymentMethod'])if(Object.prototype.hasOwnProperty.call(raw,key))patch[key]='';
    }
    return {ok:true,record:raw,patch};
  }
  function remove(store,input){const p=guarded(store,input);return p.ok?{ok:true,record:p.record,status:p.status}:p;}
  // Statement descriptors are evidence only. A payment intermediary by itself is never a merchant.
  function bankDescriptor(value){
    const raw=String(value||'').trim();
    if(!raw||locationParts(raw).location)return '';
    const n=norm(raw.replace(/^(?:(?:mp|mercado\s*pago|pagseguro|pagbank|sum\s*up|stone|ton|picpay|pag|pg|ec|cielo|rede)\s*[*:]\s*)+/i,''));
    if(/^(?:mp|mercado pago|pagseguro|pagbank|sum up|sumup|stone|ton|picpay|pag|pg|ec|cielo|rede|ifd|google|google play|apple com bill|apple bill|99pay|99 pay)$/.test(n))return '';
    if(/^(?:i\s*food|rappi|uber|99)\b/.test(n)&&/\b(?:beneficios?|wallet|saldo|recarga|cash|pay)\b/.test(n))return '';
    return n;
  }
  function ambiguousBankDescriptor(value){return !!String(value||'').trim()&&!locationParts(value).location&&!bankDescriptor(value);}
  function bankHint(value){
    const n=bankDescriptor(value);if(!n||/\b(?:beneficios?|wallet|saldo|recarga|estorno|reembolso|pay)\b/.test(n))return null;
    if(/^(?:uber\s*eats|ubereats|99\s*food)(?:\s|$)/.test(n))return {c:'comida',s:'delivery'};
    if(/^(?:uber\s*trip|uber\s*do\s*brasil|uber)$/.test(n))return {c:'transporte',s:'uber'};
    if(/^(?:uber\s*trip|uber\s*do\s*brasil)\s+\d+$/.test(n))return {c:'transporte',s:'uber'};
    if(/^(?:99\s*(?:app|pop|taxi|corrida))(?:\s+\d+)?$/.test(n))return {c:'transporte',s:'99'};
    if(/^(?:moto\s*taxi|mototaxi|mototax)(?:\s|$)/.test(n))return {c:'transporte',s:'mototaxi'};
    if(/^(?:i\s*food|ifd\s+ifood|rappi)(?:\s|$)/.test(n))return {c:'comida',s:'delivery'};
    if(/^(?:netflix(?:\s+com)?|spotify(?:\s+premium)?|google\s+youtube(?:\s+premium)?|youtube\s+premium)$/.test(n))return {c:'lazer',s:'streaming'};
    if(/^(?:xerox\w*|copiadora|fotocopiadora|impressao\s+e\s+copias)(?:\s|$)/.test(n))return {c:'servicos',s:'impressao_copias'};
    return null;
  }
  function purposeHint(value){
    const specific=specificSingle(value,'');if(specific)return specific;
    const n=norm(value);
    const rules=[
      [/\b(?:gasolina|etanol|diesel|combustivel|abastecimento)\b/,'transporte','combustivel'],
      [/\b(?:lanche|hamburguer|pastel|sanduiche|coxinha)\b/,'comida','lanchonete'],
      [/\b(?:almoco|jantar|refeicao|restaurante)\b/,'comida','restaurante'],
      [/\b(?:mercado|supermercado|arroz|feijao|macarrao|lamen|leite|iogurte|requeijao|ovos?)\b/,'comida','mercado'],
      [/\b(?:pao|padaria)\b/,'comida','padaria'],
      [/\b(?:cafe|refrigerante|suco|agua mineral)\b/,'comida','bebidas'],
      [/\b(?:remedio|medicamento|dipirona|paracetamol)\b/,'saude','medicamentos'],
      [/\b(?:energia eletrica|conta de luz|energia)\b/,'moradia','energia'],
      [/\b(?:internet|banda larga)\b/,'moradia','internet'],
      [/\b(?:camiseta|roupas?|calca)\b/,'vestuario','roupas'],
      [/\b(?:shampoo|sabonete|creme hidratante|desodorante|condicionador)\b/,'beleza','cosmeticos']
    ];
    const found=rules.find(r=>r[0].test(n));return found?{c:found[1],s:found[2]}:null;
  }
  function mixedPurpose(description,context){
    // Only independent segments with recognizable, different purposes. Never infer item amounts.
    const raw=[description,context].filter(Boolean).join(' ; ');
    if(!raw||locationParts(raw).location)return false;
    const pieces=raw.split(/\s+(?:e|mais|junto com)\s+|\s*\+\s*|\s*;\s*|\s*\|\s*|\s*,\s*|\s+\/\s+/i).filter(Boolean);
    if(pieces.length<2)return false;
    const pairs=new Set(pieces.map(purposeHint).filter(Boolean).map(p=>p.c+'/'+p.s));
    return pairs.size>1;
  }
  function receiptPurposes(items,validPair){
    const categories=new Set();
    for(const item of Array.isArray(items)?items:[]){
      if(!item||item.suggested||!String(item.name||'').trim())continue;
      const hint=purposeHint(item.name);
      if(hint&&validPair(hint.c,hint.s))categories.add(hint.c);
    }
    return [...categories];
  }
  function specific(description,merchant,currentCategory,context){
    if(mixedPurpose(description,context))return null;
    return specificSingle(description,merchant,currentCategory,context);
  }
  function specificSingle(description,merchant,currentCategory,context){
    const a=norm(description),b=norm(merchant),purpose=norm(context);
    const generic=/^(?:|compra(?: no debito)?|pagamento(?: pix)?|despesa(?: via pix)?|gasto|corrida|produto|servico)$/;
    const merchantOnly=generic.test(a)||bankDescriptor(description)===bankDescriptor(merchant);
    const both=a+' '+(merchantOnly?b:'');
    const bank=bankHint(description)||(merchantOnly?bankHint(merchant):null);
    if(bank)return bank;
    if(/\b(?:uber eats|ubereats)\b/.test(both))return {c:'comida',s:'delivery'};
    if(/\b99\s*(?:app|pop|taxi)\b/.test(both))return {c:'transporte',s:'99'};
    if(/^(?:corrida (?:de |do |da )?)?uber(?: trip| do brasil)?$/.test(a)||/^(?:uber|uber trip|uber do brasil)$/.test(b)&&/^(?:|compra|pagamento|corrida)$/.test(a))return {c:'transporte',s:'uber'};
    if(/\b(?:ajuda|doacao|dei|doei|mesada)\b/.test(a+' '+purpose)&&!/\b(?:emprest\w*|reembolso|devolu\w*|recebi|voltar)\b/.test(a+' '+purpose)){
      if(/\b(?:mae|pai|pais)\b/.test(a+' '+purpose))return {c:'familia',s:'pais'};
      if(/\b(?:irma|irmao|irmaos)\b/.test(a+' '+purpose))return {c:'familia',s:'irmaos'};
      if(/\b(?:filha|filho|filhos)\b/.test(a+' '+purpose))return {c:'familia',s:'filhos'};
      if(/\b(?:esposa|marido|companheira|companheiro)\b/.test(a+' '+purpose))return {c:'familia',s:'esposa_marido'};
    }
    if(/^(?:(?:pagamento|conta|mensalidade) (?:de |do |da )?)?aluguel(?: (?:da casa|do apartamento|residencial))?$/.test(a))return {c:'moradia',s:'aluguel'};
    if(/\b(?:moto\s*taxi|mototaxi)\b/.test(both))return {c:'transporte',s:'mototaxi'};
    if(/\b(?:plano|recarga|chip|conta)\b/.test(a)&&/\b(?:tim|claro|vivo|oi|celular|telefon[eia])\b/.test(a+' '+b))return {c:'moradia',s:'telefone'};
    if(/\b(?:chat\s*gpt|gpt|openai)\b/.test(both)&&(/\b(?:assinatura|plano|mensalidade|chat\s*gpt|openai)\b/.test(both))){
      return currentCategory==='trabalho'||/\b(?:trabalho|profissional|empresa)\b/.test(a+' '+purpose)?{c:'trabalho',s:'software_assinaturas'}:{c:'servicos',s:'assinaturas_digitais'};
    }
    if(/\b(?:xerox\w*|fotocopia|fotocopias|impressao|copias impressas)\b/.test(both))return {c:'servicos',s:'impressao_copias'};
    if(/\bperfumes?\b/.test(a)&&!/\b(?:presente|revenda|trabalho)\b/.test(a))return {c:'beleza',s:'perfume'};
    if(/\b(?:barbearia|corte de cabelo masculino)\b/.test(a)||/\bbarbearia\b/.test(b)&&generic.test(a))return {c:'beleza',s:'barbearia'};
    if(/\b(?:corte de cabelo|cabeleireiro)\b/.test(a))return {c:'beleza',s:'cabelo'};
    if(/\b(?:manicure|pedicure|unhas?)\b/.test(a))return {c:'beleza',s:'unhas'};
    return null;
  }
  function reviewKey(description,merchant,c,s){
    const value=[norm(description),norm(merchant),String(c||''),String(s||'')].join('|');let hash=2166136261;
    for(let i=0;i<value.length;i++){hash^=value.charCodeAt(i);hash=Math.imul(hash,16777619);}
    return (hash>>>0).toString(36);
  }
  const city=/^[\p{L}][\p{L} .’'-]{1,59}\s*(?:,|\s+-)\s*(?:AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/iu;
  function isCityOnly(value){return city.test(String(value||'').trim());}
  function locationParts(value){
    const raw=String(value||'').trim();
    if(root.AlicerceDocumentsV2?.splitLocation)return root.AlicerceDocumentsV2.splitLocation(raw);
    return isCityOnly(raw)?{merchant:'',location:raw}:{merchant:raw,location:''};
  }
  function locationRepair(row,validPair){
    if(!row||row.tipo!=='despesa')return null;
    const desc=String(row.descricao||'').trim(),merchant=String(row.estabelecimento||row.local||'').trim();
    const d=locationParts(desc),m=locationParts(merchant),existing=String(row.documentLocation||'').trim();
    const locations=[d.location,m.location,existing].filter(Boolean);
    if(!d.location&&!m.location)return null;
    if(new Set(locations.map(norm)).size!==1)return null; // do not overwrite conflicting locations
    const method=norm(row.forma||row.pagamento||row.formaPagamento||row.metodoPagamento||row.paymentMethod);
    const generic=/^(?:|compra(?: no debito)?|pagamento(?: pix)?|despesa|gasto)$/;
    const description=(d.location?d.merchant:desc)||(method==='debito'?'Compra no débito':method==='pix'?'Pagamento Pix':'Despesa');
    const seller=m.merchant,confirmed=row.classificationConfirmed===true&&row.classificationReviewKey===reviewKey(desc,merchant,row.categoria,row.subcategoria);
    // Only reset the old inferred category when there is no evidence of a purchase or confirmed correction.
    const unknown=generic.test(norm(description))&&!seller&&!confirmed;
    const patch={descricao:description,estabelecimento:seller,documentLocation:locations[0]};
    if(Object.hasOwn(row,'local'))patch.local=seller;
    if(unknown||!validPair(row.categoria,row.subcategoria)){
      Object.assign(patch,{categoria:'outros',subcategoria:'nao_identificado',classificationConfirmed:false,classificationReviewKey:'',classificationSource:'unclassified'});
    }else if(confirmed){
      patch.classificationReviewKey=reviewKey(description,seller,row.categoria,row.subcategoria);
    }
    return patch;
  }
  function review(row,validPair){
    if(!row)return null;
    const commitment=row.obligationSource==='commitment'&&row.tipo==='compromisso'&&!row.expenseMovementId&&!row.personId;
    if(!commitment&&(row.tipo!=='despesa'||row.obligationSource&&row.obligationSource!=='movement'))return null;
    const c=row.categoria,s=row.subcategoria,desc=String(row.descricao||'').trim(),merchant=String(row.estabelecimento||row.local||'').trim();
    // Location must be separated even on previously "confirmed" legacy OCR records.
    if(locationParts(desc).location||locationParts(merchant).location)return {label:'Conferir descrição',kind:'location',suggestion:null};
    const confirmed=row.classificationConfirmed===true&&row.classificationReviewKey===reviewKey(desc,merchant,c,s);
    if(!confirmed&&mixedPurpose(desc,row.purpose||row.finalidade))return {label:'Mais de uma finalidade',kind:'mixed',suggestion:null};
    const proposed=specific(desc,merchant,c),suggestion=proposed&&validPair(proposed.c,proposed.s)?proposed:null;
    const exact=suggestion&&c===suggestion.c&&s===suggestion.s;
    if(!validPair(c,s)||c==='outros'&&s==='nao_identificado'||row.classificationConfirmed===false&&!exact)return {label:'A classificar',suggestion};
    if(!confirmed&&!exact&&/^(compra no debito|pagamento pix|despesa|compra|gasto)$/.test(norm(desc)))return {label:'Conferir descrição',suggestion};
    if(suggestion&&!exact&&!confirmed)return {label:'Sugestão de categoria',suggestion};
    if(!commitment&&state(row)==='pago'&&!date(row.dataPagamento||row.paidAt||row.paid_at))return {label:'Data de pagamento a conferir',suggestion:null};
    return null;
  }
  function repairLocation(store,input,validPair){
    const p=guarded(store,input);if(!p.ok)return p;
    const patch=locationRepair(p.record,validPair);
    return patch?{ok:true,record:p.record,patch}:err('Não há uma localização segura para separar. Use Editar gasto.');
  }
  function confirmSuggestion(store,input,validPair){
    const p=guarded(store,input);if(!p.ok)return p;
    const row=p.record,proposed=review(row,validPair)?.suggestion;
    if(!proposed||proposed.c!==input.category||proposed.s!==input.subcategory)return err('A sugestão mudou. Abra a correção novamente.');
    return {ok:true,record:row,patch:{categoria:proposed.c,subcategoria:proposed.s,classificationConfirmed:true,classificationSource:'user-confirmed',classificationReviewKey:reviewKey(row.descricao,row.estabelecimento||row.local,proposed.c,proposed.s)}};
  }
  const metadataOnly=new Set(['descricao','estabelecimento','local','documentLocation','categoria','subcategoria','classificationConfirmed','classificationReviewKey','classificationSource']);
  function batchCandidate(store,id,validPair,isSuspicious){
    const found=get(store,id);if(!found)return null;
    const r=found.record,desc=String(r.descricao||''),merchant=String(r.estabelecimento||r.local||'');
    if(isSuspicious?.(desc)||isSuspicious?.(merchant)||desc.length>120||merchant.length>100)return null;
    const info=review(r,validPair);if(!info)return null;
    const request={id:String(r.id),owner:String(store.userId),signature:found.signature};
    let plan,kind;
    if(info.kind==='location'){
      kind='location';plan=repairLocation(store,request,validPair);
    }else if(info.suggestion&&(r.categoria!==info.suggestion.c||r.subcategoria!==info.suggestion.s)){
      kind='category';request.category=info.suggestion.c;request.subcategory=info.suggestion.s;
      plan=confirmSuggestion(store,request,validPair);
    }else return null;
    if(!plan.ok||!Object.keys(plan.patch).every(k=>metadataOnly.has(k)))return null;
    return {kind,request,patch:plan.patch,description:desc||'Gasto',date:String(r.data||''),amount:r.valor,oldCategory:r.categoria||'outros',oldSubcategory:r.subcategoria||'nao_identificado'};
  }
  function batchPreview(store,ids,validPair,isSuspicious,limit=50){
    const unique=[...new Set((ids||[]).map(String))],byId=new Map(list(store,'movements').filter(r=>own(store,r)&&r.tipo==='despesa').map(r=>[String(r.id),r]));const rows=[];
    for(const id of unique){
      const row=byId.get(id),info=review(row,validPair);
      if(!info||info.kind!=='location'&&!info.suggestion)continue;
      const candidate=batchCandidate(store,id,validPair,isSuspicious);
      if(candidate)rows.push(candidate);
      if(rows.length>=Math.min(50,Math.max(1,limit)))break;
    }
    return rows;
  }
  function batchPlan(store,requests,validPair,isSuspicious){
    if(!store?.userId||!Array.isArray(requests)||!requests.length||requests.length>50)return err('Selecione de 1 a 50 sugestões.');
    if(new Set(requests.map(r=>String(r.id))).size!==requests.length)return err('Seleção duplicada. Abra a revisão novamente.');
    const plans=[];
    for(const request of requests){
      const found=batchCandidate(store,request.id,validPair,isSuspicious);
      if(!found||String(request.owner)!==String(store.userId)||request.signature!==found.request.signature||request.kind!==found.kind||
        request.kind==='category'&&(request.category!==found.request.category||request.subcategory!==found.request.subcategory))return err('Uma das sugestões mudou. Nenhuma correção foi aplicada. Abra a revisão novamente.');
      const current=get(store,request.id);
      if(!current||current.signature!==request.signature)return err('Um lançamento mudou. Nenhuma correção foi aplicada.');
      plans.push({record:current.record,patch:found.patch});
    }
    return {ok:true,plans};
  }
  // Remoção de uma única obrigação. Revalidar vínculos e versão após a confirmação.
  const debtLists={movement:'movements',commitment:'commitments',installment:'installments'};
  function debtTarget(store,source,id){
    if(!store.userId||!id||!Object.hasOwn(debtLists,source))return null;
    if(source==='movement')return get(store,id)?.record||null;
    const matches=list(store,debtLists[source]).filter(r=>own(store,r)&&String(r.id)===String(id));
    if(matches.length!==1)return null;
    const r=matches[0],card=source==='installment'&&r.tipo==='cartao'&&r.compraId;
    if(state(r)==='encerrado'||r.tipo==='lembrete'||r.recebido||r.paidMovementId||r.linkedMovementId||
       (source==='installment'&&!card&&r.tipo!=='pagar')||
       linkKeys.some(k=>r[k]&&!(card&&k==='compraId')))return null;
    const field=source==='commitment'?'commitmentId':'installmentId';
    if(collections.some(k=>list(store,k).some(x=>x!==r&&own(store,x)&&String(x[field]||'')===String(id))))return null;
    return r;
  }
  function debtButton(store,source,id,escape){
    const r=debtTarget(store,source,id);
    if(!r)return '';
    const label=source==='installment'&&Number(r.parcelas)>1?'Apagar esta parcela':'Apagar dívida';
    return '<button type="button" class="btn btn-secondary btn-sm ag-delete-gasto" style="color:var(--negative);margin-top:10px" data-source="'+source+'" data-id="'+escape(String(id))+'" data-owner="'+escape(String(store.userId))+'" data-version="'+signature(store,r)+'" onclick="AliciaDebtFollowup.deleteDebt(this)">'+label+'</button>';
  }
  function deleteDebt(store,btn,confirm){
    const {source,id,owner,version}=btn.dataset;
    const current=()=>{
      const r=debtTarget(store,source,id);
      return r&&String(store.userId)===owner&&signature(store,r)===version?r:null;
    };
    const r=current();
    if(!r)return false;
    const part=source==='installment'&&Number(r.parcelas)>1?'somente a parcela '+r.parcelaAtual+' de '+r.parcelas+' de ':'';
    const amount=Number(r.valor).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
    const when=String(r.dataVencimento||r.data||'').split('-').reverse().join('/');
    if(!confirm('Apagar '+part+String(r.descricao||'esta dívida').slice(0,100)+' — '+amount+' · '+when+'? Os totais serão recalculados.'))return null;
    if(current()!==r)return false;
    const key=debtLists[source];
    store[key]=store[key].filter(row=>row!==r);
    if(store.screenData&&String(store.screenData.movementId)===id)store.screenData.movementId='';
    store.save();
    return true;
  }
  root.AlicerceGastosEditor=Object.freeze({debtButton,deleteDebt,get,edit,remove,specific,bankDescriptor,ambiguousBankDescriptor,bankHint,mixedPurpose,receiptPurposes,review,isCityOnly,reviewKey,locationRepair,repairLocation,confirmSuggestion,batchPreview,batchPlan,methods,state});
})(typeof window!=='undefined'?window:globalThis);

