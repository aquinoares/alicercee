/* Alicerce Finance Core V2 — pure read model, no external services or data migration. */
(function(root){
  'use strict';
  const OUT=new Set(['cartao','pagar','financiamento','consorcio']);
  const CLOSED=new Set(['cancelado','concluido','excluido']);
  const list=(s,k)=>Array.isArray(s&&s[k])?s[k]:[];
  const owner=(s,r)=>!!r&&(!r.userId||String(r.userId)===String(s.userId));
  function cents(v){
    if(typeof v!=='number'&&typeof v!=='string'||String(v).trim()==='')return null;
    const n=Number(v);
    if(!Number.isFinite(n)||n<0)return null;
    // Shift the shortest decimal representation without binary multiplication at the rounding boundary.
    const parts=String(n).split('e');
    const shifted=Number(parts[0]+'e'+(Number(parts[1]||0)+2));
    const c=Math.round(shifted);
    return Number.isSafeInteger(c)?c:null;
  }
  // Dinero v2: BRL minor-unit arithmetic, with integer overflow checked before every operation.
  const D=root.dinerojs;
  function checked(n){if(!Number.isSafeInteger(n))throw new RangeError('Total monetário fora do limite seguro');return n;}
  function moneyObject(n){return D.dinero({amount:checked(n),currency:D.BRL});}
  function addCents(a,b){checked(a);checked(b);const expected=checked(a+b);return D?checked(D.toSnapshot(D.add(moneyObject(a),moneyObject(b))).amount):expected;}
  function subtractCents(a,b){checked(a);checked(b);const expected=checked(a-b);return D?checked(D.toSnapshot(D.subtract(moneyObject(a),moneyObject(b))).amount):expected;}
  function allocateCents(total,count){
    if(!Number.isSafeInteger(total)||total<=0||!Number.isInteger(count)||count<1||count>120||count>total)return [];
    if(!D)return Array.from({length:count},(_,i)=>Math.floor(total/count)+(i<total%count?1:0));
    return D.allocate(moneyObject(total),Array(count).fill(1)).map(v=>checked(D.toSnapshot(v).amount));
  }
  function date(v){
    const d=String(v||'').slice(0,10);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return '';
    const dt=new Date(d+'T00:00:00Z');
    return Number.isFinite(dt.getTime())&&dt.toISOString().slice(0,10)===d?d:'';
  }
  function status(r){
    if(!r)return 'indefinido';
    const a=String(r.status||''),b=String(r.paymentStatus||'');
    if(a==='concluido'&&(b==='pago'||b==='recebido'))return 'pago';
    if(CLOSED.has(a)||CLOSED.has(b))return 'encerrado';
    const normalize=v=>v==='pago'||v==='recebido'?'pago':v==='pendente'||v==='aberto'?'pendente':'';
    const x=normalize(a),y=normalize(b);
    return x&&y&&x!==y?'indefinido':x||y||'indefinido';
  }
  // Borrowing and lending principal are not spending. Count only actual debt settlements.
  function linkedTransfer(r){
    return r.tipo==='transferencia'&&r.direction==='saida'&&refs(r).length===1&&status(r)==='pago';
  }
  function snapshot(store,asOf){
    const today=date(asOf), issues=[],rows=[],seen=new Set(),moves=[];
    function unique(source,r){
      if(!owner(store,r))return false;
      if(!r.id){issues.push({code:'missing-id',source});return true;}
      const k=source+':'+String(r.id);
      if(seen.has(k)){issues.push({code:'duplicate-id',source,id:String(r.id)});return false;}
      seen.add(k);return true;
    }
    list(store,'movements').forEach(m=>{if(unique('movement',m))moves.push(m);});
    const paidLinks={movement:new Map(),installment:new Map(),commitment:new Map()};
    moves.forEach(m=>{
      if(status(m)!=='pago'||!(m.tipo==='despesa'||m.tipo==='transferencia'&&m.direction==='saida'))return;
      const settled=date(m.dataPagamento||m.data);
      if(!settled||(today&&settled>today))return;
      const amount=cents(m.valor);
      if(!amount)return;
      const refs=[['movement','obligationMovementId'],['installment','installmentId'],['commitment','commitmentId']].filter(([,field])=>m[field]);
      if(refs.length>1){issues.push({code:'ambiguous-payment-link',source:'movement',id:m.id});return;}
      for(const [source,field] of refs){
        if(!m[field])continue;
        const k=String(m[field]),p=paidLinks[source].get(k)||{cents:0,expense:false};
        p.cents=addCents(p.cents,amount);p.expense=p.expense||m.tipo==='despesa';paidLinks[source].set(k,p);
      }
    });
    function add(r,source){
      const amount=cents(r.valor),due=date(r.dataVencimento||r.vencimentoOriginal||r.data);
      let state=status(r);
      if(state==='encerrado')return;
      if(!amount){issues.push({code:'invalid-amount',source,id:r.id});return;}
      const originalDate=date(r.data)||due;
      if(!originalDate||!due)issues.push({code:'invalid-date',source,id:r.id});
      const paidDate=date(r.dataPagamento)||originalDate;
      let remaining=amount;
      const link=paidLinks[source].get(String(r.id));
      if(link&&link.cents>=amount){
        if(state!=='pago')issues.push({code:'linked-payment-status',source,id:r.id});
        if(link.cents>amount)issues.push({code:'linked-overpayment',source,id:r.id});
        return; // cash record already represents settlement
      }
      if(link&&link.cents>0){
        issues.push({code:'partial-linked-payment',source,id:r.id});
        remaining=subtractCents(amount,link.cents);
        if(state==='pago')state='indefinido';
      }
      if(state==='indefinido')issues.push({code:'unconfirmed-status',source,id:r.id});
      if(state==='pago'&&paidDate&&today&&paidDate>today){
        issues.push({code:'future-paid-date',source,id:r.id});state='indefinido';
      }
      rows.push(Object.assign({},r,{
        obligationSource:source,ledgerKey:source+':'+String(r.id||'legacy-'+rows.length),
        status:state,valor:(state==='pago'?amount:remaining)/100,
        amountCents:state==='pago'?amount:remaining,originalAmountCents:amount,
        descricao:r.descricao||r.pessoa||'Compromisso',categoria:r.categoria||'outros',
        subcategoria:r.subcategoria||'outros',data:originalDate,dueDate:due,
        paidDate:state==='pago'?paidDate:'',periodDate:state==='pago'?paidDate:due,
        linkedPartial:!!(link&&link.cents>0), overdue:state==='pendente'&&!!due&&!!today&&due<today
      }));
    }
    moves.forEach(m=>{
      if(m.tipo!=='despesa'&&!linkedTransfer(m))return;
      if(status(m)!=='pago'&&(m.installmentId||m.commitmentId||m.obligationMovementId))return;
      add(m,'movement');
    });
    list(store,'installments').forEach(i=>{
      if(!unique('installment',i)||!OUT.has(i.tipo))return;
      add(i,'installment');
    });
    list(store,'commitments').forEach(c=>{
      if(!unique('commitment',c)||c.personId||c.tipo==='lembrete'||!(Number(c.valor)>0))return;
      add(c,'commitment');
    });
    rows.sort((a,b)=>(a.periodDate||'9999').localeCompare(b.periodDate||'9999')||a.ledgerKey.localeCompare(b.ledgerKey));
    return {version:2,asOf:today,rows,issues};
  }
  function sum(rows){return rows.reduce((n,r)=>addCents(n,r.amountCents),0);}
  function summarize(rows){
    const paid=rows.filter(r=>r.status==='pago'),pending=rows.filter(r=>r.status==='pendente'),unknown=rows.filter(r=>r.status==='indefinido');
    return {paid,pending,unknown,paidCents:sum(paid),pendingCents:sum(pending),unknownCents:sum(unknown),overdueCents:sum(pending.filter(r=>r.overdue))};
  }
  function month(store,ym,asOf){
    const snap=snapshot(store,asOf), rows=snap.rows.filter(r=>r.periodDate&&r.periodDate.slice(0,7)===ym);
    return Object.assign({rows,issues:snap.issues},summarize(rows));
  }
  function projection(store,start,asOf,count=12){
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(start)||!Number.isInteger(count)||count<1||count>120)return [];
    const snap=snapshot(store,asOf),out=[];
    const y=Number(start.slice(0,4)),m=Number(start.slice(5,7));
    for(let i=0;i<count;i++){
      const d=new Date(Date.UTC(y,m-1+i,1)),ym=d.toISOString().slice(0,7),rows=snap.rows.filter(r=>r.periodDate.slice(0,7)===ym);
      const p=summarize(rows);out.push({ym,paidCents:p.paidCents,pendingCents:p.pendingCents,unknownCents:p.unknownCents,overdueCents:p.overdueCents});
    }
    return out;
  }
  // Caixa: apenas movimentações efetivas. Quitação de parcela sem movimento não é extrato bancário.
  function cash(store,asOf,exactDate){
    const today=date(asOf),selected=exactDate?date(exactDate):'',seen=new Set(),rows=[];
    if(!today||exactDate&&!selected)return {rows,inCents:0,outCents:0,netCents:0};
    for(const r of list(store,'movements')){
      if(!owner(store,r)||status(r)!=='pago')continue;
      const when=date(r.dataPagamento||r.data), amount=cents(r.valor);
      if(!when||when>today||selected&&when!==selected||!amount)continue;
      const direction=r.tipo==='receita'||r.tipo==='transferencia'&&r.direction==='entrada'?'in':r.tipo==='despesa'||r.tipo==='transferencia'&&r.direction==='saida'?'out':'';
      if(!direction)continue;
      if(r.id&&seen.has(String(r.id)))continue;
      if(r.id)seen.add(String(r.id));
      rows.push(Object.assign({},r,{cashDirection:direction,cashDate:when,amountCents:amount}));
    }
    const inCents=sum(rows.filter(r=>r.cashDirection==='in')),outCents=sum(rows.filter(r=>r.cashDirection==='out'));
    return {rows,inCents,outCents,netCents:subtractCents(inCents,outCents)};
  }
  function calendar(store,asOf,selectedDate,snap){
    const selected=date(selectedDate),book=cash(store,asOf,selected),ledger=snap||snapshot(store,asOf),events=[];
    const cashIds=new Set(book.rows.filter(r=>r.id).map(r=>String(r.id)));
    book.rows.forEach(r=>events.push({id:r.id,tipo:r.cashDirection==='in'?'entrada':'gasto',status:'pago',descricao:r.descricao||r.estabelecimento||'Movimentação',valor:r.amountCents/100,data:selected}));
    ledger.rows.filter(r=>r.periodDate===selected).forEach(r=>{
      if(r.obligationSource==='movement'&&r.status==='pago'&&r.id&&cashIds.has(String(r.id)))return;
      if(r.obligationSource==='movement'&&r.status==='pago'&&!r.id&&book.rows.some(m=>!m.id&&m.cashDate===r.paidDate&&m.amountCents===r.amountCents&&m.descricao===r.descricao))return;
      events.push({id:r.id,tipo:r.status==='pago'?'quitacao':r.status==='indefinido'?'confirmar':r.obligationSource==='installment'?'parcela':'compromisso',status:r.status,descricao:r.descricao,valor:r.valor,data:selected,obligationSource:r.obligationSource});
    });
    const seen=new Set();
    function once(source,r){if(!owner(store,r))return false;if(!r.id)return true;const k=source+':'+r.id;if(seen.has(k))return false;seen.add(k);return true;}
    list(store,'movements').forEach(r=>{
      if(!once('movement',r)||r.tipo!=='receita'||status(r)!=='pendente'||date(r.data)!==selected||!cents(r.valor))return;
      events.push({id:r.id,tipo:'receber',status:'pendente',descricao:r.descricao||'Receita prevista',valor:cents(r.valor)/100,data:selected});
    });
    list(store,'installments').forEach(r=>{
      if(!once('installment',r)||r.tipo!=='receber'||status(r)!=='pendente'||date(r.data)!==selected||!cents(r.valor))return;
      events.push({id:r.id,tipo:'receber',status:'pendente',descricao:r.descricao||'Valor a receber',valor:cents(r.valor)/100,data:selected});
    });
    list(store,'commitments').forEach(r=>{
      if(!once('commitment',r)||r.personId||r.tipo==='lembrete'||Number(r.valor)>0||date(r.data)!==selected||status(r)==='encerrado'||status(r)==='pago')return;
      events.push({id:r.id,tipo:'compromisso',descricao:r.descricao||'Compromisso',valor:0,data:selected});
    });
    return {date:selected,entradas:book.inCents/100,saidas:book.outCents/100,resultado:book.netCents/100,events};
  }
  // Project end-of-day balances. Overdue bills are due now; overdue income needs a new date.
  function forecast(store, asOf, end, openingCents, detail) {
    if (!store.userId || !date(asOf) || !date(end) || end < asOf || !Number.isSafeInteger(openingCents)) return null;
    const events = new Map();
    function day(key) {
      if (!events.has(key)) events.set(key, {date:key, incomeCents:0, bills:[]});
      return events.get(key);
    }
    day(asOf);
    const ledger=snapshot(store,asOf);
    if(detail){
      const checks=detail.checks=new Set();
      const labels={
        'invalid-amount':'valor inválido','duplicate-id':'registro repetido','missing-id':'registro sem identificação',
        'ambiguous-payment-link':'pagamento com vários vínculos','linked-overpayment':'pagamento acima da dívida',
        'linked-payment-status':'dívida quitada com status divergente','future-paid-date':'pagamento com data futura',
        'unconfirmed-status':'situação de pagamento indefinida'
      };
      for(const issue of ledger.issues)if(labels[issue.code])checks.add(labels[issue.code]);
      if(ledger.rows.some(r=>r.status==='pendente'&&!r.dueDate))checks.add('conta sem vencimento');
    }
    for (const bill of ledger.rows) {
      if (bill.status === 'pendente' && bill.dueDate && bill.dueDate <= end)
        day(bill.dueDate < asOf ? asOf : bill.dueDate).bills.push(bill);
    }
    const settled = cash(store,asOf).rows.filter(r => r.cashDirection === 'in');
    const settledIds = new Set(settled.map(r => r.id).filter(Boolean));
    const settledInstallments = new Set(settled.map(r => r.installmentId).filter(Boolean));
    function expected(collection, type) {
      const seen = new Set();
      for (const r of list(store,collection)) {
        if (!owner(store,r) || r.tipo !== type || status(r) !== 'pendente') continue;
        if (r.id && seen.has(r.id)) continue;
        seen.add(r.id);
        const when = date(r.data), amount = cents(r.valor);
        if (!amount || when < asOf || when > end || settledIds.has(r.cashMovementId)) continue;
        if (collection === 'installments' && (r.recebido || settledInstallments.has(r.id))) continue;
        if (collection === 'movements' && r.installmentId) continue;
        const event = day(when);
        event.incomeCents = addCents(event.incomeCents,amount);
      }
    }
    expected('movements','receita');
    expected('installments','receber');
    let balance = openingCents, incomeCents = 0, firstGap = null;
    for (const event of [...events.values()].sort((a,b) => a.date.localeCompare(b.date))) {
      balance = addCents(balance,event.incomeCents);
      incomeCents = addCents(incomeCents,event.incomeCents);
      const bills = event.bills;
      for (const bill of bills) balance = subtractCents(balance,bill.amountCents);
      if (balance < 0 && !firstGap) firstGap = {date:event.date, missingCents:-balance, bills:bills.map(b => b.descricao)};
    }
    if(detail)detail.due=openingCents+incomeCents-balance;
    return {end, incomeCents, closingCents:balance, firstGap};
  }
  function recent(ref,day){
    if(ref?.motorVersion!==2||!date(ref.date)||!date(day))return false;
    const age=Date.parse(day)-Date.parse(ref.date);
    return age>=0&&age<7*86400000;
  }
  function outlook(store,day,motor,days=30){
    if(!date(day)||!store.userId)return null;
    const end=new Date(Date.parse(day)+days*86400000).toISOString().slice(0,10);
    const known=motor.saldoInformado&&recent(motor.referenciaSaldo,day)&&Number.isFinite(motor.disponivel);
    const start=known?Math.round(motor.disponivel*100):0,info={};
    const f=forecast(store,day,end,start,info);
    if(!f)return null;
    if(motor.position?.missingSchedules)info.checks.add('parcelas sem calendário');
    const checks=Array.from(info.checks),incomplete=checks.length>0;
    return {checks,end,due:info.due,income:f.incomeCents,incomplete,known:!!known,
      gap:known&&!incomplete?f.firstGap:null,withoutIncome:known&&!incomplete?Math.max(0,info.due-start):null};
  }
  function monthlyProjection(store,year,monthNumber,asOf){
    const key=String(year)+'-'+String(monthNumber).padStart(2,'0'),p=month(store,key,asOf);
    return {year,month:monthNumber,key,total:p.pendingCents/100,cartao:sum(p.pending.filter(r=>r.tipo==='cartao'))/100,aPagar:sum(p.pending.filter(r=>r.tipo==='pagar'))/100,pago:p.paidCents/100,aConfirmar:p.unknownCents/100,vencido:p.overdueCents/100};
  }
  const linkFields=Object.freeze({movement:'obligationMovementId',installment:'installmentId',commitment:'commitmentId'});
  const collections=Object.freeze({movement:'movements',installment:'installments',commitment:'commitments'});
  const refs=r=>Object.values(linkFields).filter(k=>r&&r[k]);
  function paymentTarget(store,source,id,asOf){
    if(!store||!store.userId||!Object.hasOwn(collections,source)||!id)return null;
    const matches=list(store,collections[source]).filter(r=>owner(store,r)&&String(r.id)===String(id));
    if(matches.length!==1)return null;
    const raw=matches[0];
    if(raw.loanId||raw.fromCard||raw.cashMovementId||refs(raw).length||raw.tipo==='lembrete'||raw.personId)return null;
    if(source==='movement'&&raw.tipo!=='despesa'||source==='installment'&&raw.tipo!=='cartao'||source==='commitment'&&!(cents(raw.valor)>0))return null;
    const row=snapshot(store,asOf).rows.find(r=>r.obligationSource===source&&String(r.id)===String(id)&&r.status==='pendente');
    if(!row||!row.dueDate||!row.amountCents)return null;
    return {row,raw,field:linkFields[source]};
  }
  function norm(v){return String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();}
  // One typo may rank a suggestion, never settle a bill.
  function nearName(a,b){
    if(Math.min(a.length,b.length)<6||Math.abs(a.length-b.length)>1)return false;
    if(a.length>b.length)return nearName(b,a);
    let i=0;
    while(i<a.length&&a[i]===b[i])i++;
    return a.slice(i+(a.length===b.length?1:0))===b.slice(i+1);
  }
  function paymentCandidates(store,source,id,asOf){
    const target=paymentTarget(store,source,id,asOf);
    if(!target)return [];
    const description=norm(target.row.descricao);
    const dayMs=86400000;
    const seen=new Set(),duplicates=new Set();
    list(store,'movements').filter(r=>owner(store,r)&&r.id).forEach(r=>{const k=String(r.id);if(seen.has(k))duplicates.add(k);seen.add(k);});
    return cash(store,asOf).rows.filter(r=>{
      if(!r.id||duplicates.has(String(r.id))||r.tipo!=='despesa'||r.loanId||refs(r).length||r.cashDirection!=='out'||r.amountCents>target.row.amountCents||source==='movement'&&String(r.id)===String(id))return false;
      return true;
    }).map(r=>{
      const name=norm(r.descricao||r.estabelecimento),sameName=!!name&&!!description&&(name===description||Math.min(name.length,description.length)>=5&&(name.includes(description)||description.includes(name)));
      const diff=Math.abs(Date.parse(r.cashDate)-Date.parse(target.row.dueDate))/dayMs;
      const exact=r.amountCents===target.row.amountCents;
      return {id:String(r.id),description:r.descricao||r.estabelecimento||'Despesa',date:r.cashDate,amountCents:r.amountCents,score:(exact?40:0)+(sameName?45:exact&&diff<=7&&nearName(name,description)?25:0)+(diff<=7?15:diff<=31?5:0)};
    }).filter(r=>r.score>=45).sort((a,b)=>b.score-a.score||b.date.localeCompare(a.date)).slice(0,8);
  }
  // Pure plan: never writes data or matches a payment automatically.
  function planPayment(store,request,asOf){
    const req=request||{},today=date(asOf),target=paymentTarget(store,req.source,req.id,today);
    if(!target||!today)return {ok:false,error:'obligation-unavailable'};
    const {row,raw,field}=target;
    if(req.existingId){
      const matches=list(store,'movements').filter(r=>owner(store,r)&&String(r.id)===String(req.existingId));
      if(matches.length!==1)return {ok:false,error:'payment-unavailable'};
      const m=matches[0],amount=cents(m.valor),when=date(m.dataPagamento||m.data);
      if(m.tipo!=='despesa'||status(m)!=='pago'||refs(m).length||m.loanId||!amount||!when||when>today||req.source==='movement'&&String(m.id)===String(req.id))return {ok:false,error:'payment-unavailable'};
      if(amount>row.amountCents)return {ok:false,error:'overpayment'};
      return {ok:true,kind:'link',movementId:String(m.id),patch:{[field]:raw.id,reconciliationV2:true},amountCents:amount,remainingCents:subtractCents(row.amountCents,amount)};
    }
    const amount=cents(req.amount),when=date(req.date);
    if(!amount||!when||when>today)return {ok:false,error:'invalid-payment'};
    if(amount>row.amountCents)return {ok:false,error:'overpayment'};
    if(typeof req.token!=='string'||!req.token.trim())return {ok:false,error:'missing-token'};
    if(list(store,'movements').some(r=>owner(store,r)&&r.reconciliationToken===req.token))return {ok:false,error:'duplicate-payment'};
    return {ok:true,kind:'create',amountCents:amount,remainingCents:subtractCents(row.amountCents,amount),movement:{tipo:'despesa',descricao:'Pagamento: '+row.descricao,categoria:row.categoria,subcategoria:row.subcategoria,valor:amount/100,data:when,dataPagamento:when,status:'pago',userId:store.userId,[field]:raw.id,reconciliationV2:true,reconciliationToken:req.token}};
  }
  // Debt-specific history: never treat the due date as evidence of payment.
  // Cash and obligations remain separate; only explicit, unique links count.
  function debtPaymentState(store,source,id,asOf){
    if(!store||!store.userId||!Object.hasOwn(collections,source)||!id||!date(asOf))return null;
    const matches=list(store,collections[source]).filter(r=>owner(store,r)&&String(r.id)===String(id));
    if(matches.length!==1)return null;
    const raw=matches[0], original=cents(raw.valor), today=date(asOf);
    if(!original)return null;
    const seen=new Set(),field=linkFields[source];
    const payments=cash(store,today).rows.filter(m=>{
      if(!m.id||seen.has(String(m.id))||m.cashDirection!=='out'||refs(m).length!==1||String(m[field]||'')!==String(id)||source==='movement'&&String(m.id)===String(id))return false;
      seen.add(String(m.id));return true;
    }).map(m=>({id:String(m.id),amountCents:m.amountCents,date:m.cashDate,method:m.paymentMethod||m.formaPagamento||m.pagamento||m.forma||''}));
    const linkedCents=payments.reduce((n,p)=>addCents(n,p.amountCents),0);
    const rawState=status(raw), directDate=date(raw.dataPagamento||raw.paidAt||raw.paid_at);
    let state=rawState, paidDate='',method='',paidCents=0;
    if(rawState==='encerrado')return null;
    if(linkedCents>=original){
      state='pago';paidCents=original;
      paidDate=payments.map(p=>p.date).sort().pop()||'';
      method=payments.length===1?payments[0].method:'';
    }else if(linkedCents>0){
      paidCents=linkedCents;
      if(state==='pago')state='indefinido';
    }else if(rawState==='pago'){
      if(directDate&&directDate>today)state='indefinido';
      else {paidCents=original;paidDate=directDate;method=raw.paymentMethod||raw.formaPagamento||raw.pagamento||raw.forma||'';}
    }
    return {status:state,originalCents:original,paidCents,remainingCents:subtractCents(original,paidCents),paidDate,method,payments,overpaid:linkedCents>original};
  }
  // Dashboard reads the same ledger and actual cash as the rest of V2.
  function dashboard(store,asOf){
    const today=date(asOf);
    if(!store||!store.userId||!today)return null;
    const key=today.slice(0,7),snap=snapshot(store,today),totals=summarize(snap.rows);
    const overdue=totals.overdueCents;
    const current=sum(totals.pending.filter(r=>r.dueDate>=today&&r.dueDate.slice(0,7)===key));
    const future=sum(totals.pending.filter(r=>r.dueDate&&r.dueDate.slice(0,7)>key));
    const undated=sum(totals.pending.filter(r=>!r.dueDate));
    const cashRows=cash(store,today).rows;
    const monthlyCash=cashRows.filter(r=>r.cashDate.slice(0,7)===key);
    const next=totals.pending.find(r=>r.dueDate>=today)||null;
    const months=projection(store,key,today,12).map(p=>({
      key:p.ym, pendingCents:sum(totals.pending.filter(r=>r.dueDate>=today&&r.dueDate.slice(0,7)===p.ym)),
      unknownCents:sum(totals.unknown.filter(r=>r.dueDate&&r.dueDate.slice(0,7)===p.ym))
    }));
    return {key,openCents:totals.pendingCents,overdueCents:overdue,currentCents:current,futureCents:future,undatedCents:undated,
      unknownCents:totals.unknownCents,unknownCount:totals.unknown.length,
      incomingCents:sum(monthlyCash.filter(r=>r.cashDirection==='in')),outgoingCents:sum(monthlyCash.filter(r=>r.cashDirection==='out')),
      next:next?{description:next.descricao,date:next.dueDate,amountCents:next.amountCents}:null,months};
  }
  // Read-only recovery simulation. Never treats a proposed allocation as a payment.
  function recovery(store,asOf,budgetCents){
    const today=date(asOf);
    if(!store||!store.userId||!today||!Number.isSafeInteger(budgetCents)||budgetCents<0)return null;
    const rows=snapshot(store,today).rows.filter(r=>r.status==='pendente'&&r.id&&r.dueDate&&r.amountCents>0);
    // Earliest due date first, then smaller balance. No invented interest or priority.
    rows.sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.amountCents-b.amountCents||a.ledgerKey.localeCompare(b.ledgerKey));
    let remaining=budgetCents,allocated=0;const allocations=[];
    for(const r of rows){
      if(!remaining)break;
      const value=Math.min(remaining,r.amountCents);
      allocations.push({key:r.ledgerKey,description:r.descricao,dueDate:r.dueDate,amountCents:r.amountCents,allocationCents:value,full:value===r.amountCents});
      remaining=subtractCents(remaining,value);allocated=addCents(allocated,value);
    }
    return {budgetCents,allocatedCents:allocated,remainingCents:remaining,fullCount:allocations.filter(x=>x.full).length,allocations};
  }
  // Pure purchase scenario: no write, no assumed balance, no automatic judgment.
  function purchaseImpact(store,asOf,request){
    const today=date(asOf),req=request||{},value=cents(req.amount);
    if(!store||!store.userId||!today||!value)return null;
    const mode=['cash','credit','pending','benefit','unknown'].includes(req.mode)?req.mode:'unknown';
    const purchaseDate=date(req.date),sameDay=purchaseDate===today;
    const cashMode=mode==='cash';
    const available=Number.isSafeInteger(req.balanceCents)?req.balanceCents:null;
    const obligations=snapshot(store,today).rows.filter(r=>r.status==='pendente');
    const openCents=sum(obligations);
    const alternatives=mode==='benefit'?null:recovery(store,today,value);
    // A historical purchase may already be reflected in the user's bank reference.
    // Do not reconstruct a historical balance or subtract it from today's balance.
    const canCompare=cashMode&&sameDay&&available!==null;
    const after=canCompare?subtractCents(available,value):null;
    const beforePlan=canCompare?recovery(store,today,Math.max(0,available)):null;
    const afterPlan=canCompare?recovery(store,today,Math.max(0,after)):null;
    const addsDebt=mode==='credit'||mode==='pending';
    return {mode,valueCents:value,openCents,projectedOpenCents:addsDebt?addCents(openCents,value):null,
      alternatives,balanceBeforeCents:canCompare?available:null,balanceAfterCents:after,
      beforeCount:beforePlan?beforePlan.fullCount:null,afterCount:afterPlan?afterPlan.fullCount:null,
      lostCount:beforePlan?beforePlan.fullCount-afterPlan.fullCount:null};
  }
  function awareness(store,asOf){
    const today=date(asOf);
    if(!store||!store.userId||!today)return null;
    const key=today.slice(0,7),snap=snapshot(store,today),total=summarize(snap.rows);
    const monthly=cash(store,today).rows.filter(r=>r.cashDate.slice(0,7)===key);
    const spent=monthly.filter(r=>r.cashDirection==='out'&&(r.tipo==='despesa'||linkedTransfer(r)));
    const payment=spent.filter(r=>r.obligationMovementId||r.installmentId||r.commitmentId||r.loanId||r.naturezaFinanceira==='divida');
    const linked=new Set(payment);
    const ordinary=spent.filter(r=>!linked.has(r));
    const essential=[],discretionary=[],unknown=[];
    ordinary.forEach(r=>{
      const p=r.analysis&&r.analysis.expenseProfile;
      if(p&&p.source==='user_confirmed'&&p.nature==='essential')essential.push(r);
      else if(p&&p.source==='user_confirmed'&&p.nature==='discretionary')discretionary.push(r);
      else unknown.push(r);
    });
    const extra=monthly.filter(r=>r.tipo==='receita'&&r.cashDirection==='in'&&r.incomeKind==='extra');
    const avoidable=sum(discretionary);
    return {month:key,openCents:total.pendingCents,openCount:total.pending.length,overdueCents:total.overdueCents,overdueCount:total.pending.filter(r=>r.overdue).length,
      unknownDebtCents:total.unknownCents,unknownDebtCount:total.unknown.length,
      spentCents:sum(spent),debtPaymentsCents:sum(payment),essentialCents:sum(essential),discretionaryCents:avoidable,unclassifiedCents:sum(unknown),
      extraIncomeCents:sum(extra),consequence:recovery(store,today,avoidable),hasRecords:snap.rows.length>0||monthly.length>0};
  }
  // Behavioral memory is derived from actual paid records, never a new financial event.
  function behavior(store,asOf){
    const today=date(asOf);
    if(!store||!store.userId||!today)return null;
    const shift=(d,n)=>{const v=new Date(d+'T00:00:00Z');v.setUTCDate(v.getUTCDate()+n);return v.toISOString().slice(0,10);};
    const start=shift(today,-13),previousStart=shift(today,-27),previousEnd=shift(today,-14);
    const rows=cash(store,today).rows.filter(r=>r.cashDirection==='out'&&r.tipo==='despesa'&&!r.obligationMovementId&&!r.installmentId&&!r.commitmentId&&!r.loanId&&r.naturezaFinanceira!=='divida'&&r.id&&r.cashDate>=previousStart);
    const recent=rows.filter(r=>r.cashDate>=start),previous=rows.filter(r=>r.cashDate<start);
    const total=sum(recent),prior=sum(previous),groups=new Map();
    const validCategory=x=>typeof x==='string'&&/^[a-z0-9_]{1,64}$/.test(x)?x:'';
    const profile=r=>r.analysis&&r.analysis.expenseProfile;
    const flexible=r=>{const p=profile(r);return p&&p.source==='user_confirmed'&&p.nature==='discretionary'&&p.flexibility==='high'&&p.commitment==='non_contractual';};
    const unknown=r=>{const p=profile(r);return !p||p.source!=='user_confirmed'||!['essential','discretionary'].includes(p.nature);};
    const optional=sum(recent.filter(flexible)),unclassified=sum(recent.filter(unknown));
    rows.forEach(r=>{
      const category=validCategory(r.categoria),sub=validCategory(r.subcategoria);
      if(!category||category==='outros'||!sub||sub==='outros')return;
      const key=category+':'+sub,g=groups.get(key)||{category,subcategory:sub,rows:[],days:new Set(),prior:[],dates:new Set()};
      if(r.cashDate<start){g.prior.push(r);g.dates.add(r.cashDate);}
      else{g.rows.push(r);g.days.add(r.cashDate);}
      groups.set(key,g);
    });
    const changes=[];
    for(const g of groups.values()){
      if(g.days.size<3||g.dates.size<3)continue;
      const before=sum(g.prior),after=sum(g.rows);
      if(before!==after)changes.push({subcategory:g.subcategory,category:g.category,before,after,delta:after-before});
    }
    changes.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
    const patterns=Array.from(groups.values()).filter(g=>g.days.size>=3).map(g=>({category:g.category,subcategory:g.subcategory,count:g.rows.length,days:g.days.size,totalCents:sum(g.rows),flexibleCents:sum(g.rows.filter(flexible))})).sort((a,b)=>b.totalCents-a.totalCents||b.days-a.days||a.subcategory.localeCompare(b.subcategory));
    const recordedDays=new Set(recent.map(r=>r.cashDate)).size,priorDays=new Set(previous.map(r=>r.cashDate)).size;
    // No trend from an empty/sparse period. No claim that records are exhaustive.
    const comparable=recordedDays>=3&&priorDays>=3&&prior>0;
    return {start,end:today,previousStart,previousEnd,totalCents:total,previousCents:prior,recordedDays,priorDays,count:recent.length,previousCount:previous.length,
      comparable,changePercent:comparable?Math.round((total-prior)/prior*100):null,
      flexibleCents:optional,unclassifiedCents:unclassified,patterns,changes,opportunity:recovery(store,today,optional)};
  }
  // A declaration is a reconciliation aid, not a ledger transaction.
  function spendingReview(store,asOf,input){
    const today=date(asOf),r=input||(store&&store.settings&&store.settings.spendingReviewV1);
    if(!store||!store.userId||!today||!r||String(r.userId)!==String(store.userId))return null;
    const start=date(r.start),end=date(r.end),declared=r.amountCents;
    if(!start||!end||start>end||end>today||!Number.isSafeInteger(declared)||declared<=0)return null;
    if((new Date(end+'T00:00:00Z')-new Date(start+'T00:00:00Z'))/86400000>365)return null;
    const rows=cash(store,today).rows.filter(x=>x.cashDirection==='out'&&x.tipo==='despesa'&&x.cashDate>=start&&x.cashDate<=end);
    const recorded=sum(rows),difference=subtractCents(declared,recorded);
    return {start,end,declaredCents:declared,recordedCents:recorded,differenceCents:difference,unexplainedCents:Math.max(0,difference),excessCents:Math.max(0,-difference),count:rows.length};
  }
  function planUnlink(store,id){
    const matches=list(store,'movements').filter(r=>owner(store,r)&&String(r.id)===String(id));
    if(!store.userId||matches.length!==1||!matches[0].reconciliationV2||refs(matches[0]).length!==1)return {ok:false,error:'payment-unavailable'};
    return {ok:true,movementId:String(id),field:refs(matches[0])[0]};
  }
  function position(store,asOf,balance){
    const ledger=snapshot(store,asOf),totals=summarize(ledger.rows),open=totals.pendingCents;
    const groups={cartao:0,financiamento:0,consorcio:0,seguro:0,pagar:0,outros:0};
    let monthlyCommitments=0;
    for(const row of totals.pending){
      const group=row.obligationSource==='installment'?row.tipo:row.insuranceId?'seguro':'outros';
      groups[group]=addCents(groups[group],row.amountCents);
      if(row.obligationSource==='commitment'&&row.dueDate.slice(0,7)===asOf.slice(0,7))monthlyCommitments=addCents(monthlyCommitments,row.amountCents);
    }
    const available=Number.isFinite(balance)?Math.round(balance*100):null;
    const after=available===null?null:subtractCents(available,open);
    const legacy=ledger.rows.filter(r=>r.status==='pago'&&r.obligationSource!=='movement');
    return {groups,monthlyCommitments,openCents:open,afterCents:after,gapCents:after===null?null:Math.max(0,-after),
      unlinkedPaidCents:sum(legacy),incomeCents:sum(cash(store,asOf).rows.filter(r=>r.tipo==='receita'))};
  }
  root.AlicerceFinanceV2=Object.freeze({version:2,linkedTransfer,position,moneyLibrary:D?'dinero.js@2.0.2':'integer-fallback',addCents,subtractCents,allocateCents,cents,date,status,snapshot,summarize,month,projection,cash,calendar,forecast,recent,outlook,monthlyProjection,paymentTarget,paymentCandidates,planPayment,debtPaymentState,dashboard,awareness,recovery,purchaseImpact,behavior,spendingReview,planUnlink});
})(typeof window!=='undefined'?window:globalThis);
