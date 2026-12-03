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
  function date(v){
    const d=String(v||'').slice(0,10);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return '';
    const dt=new Date(d+'T00:00:00Z');
    return Number.isFinite(dt.getTime())&&dt.toISOString().slice(0,10)===d?d:'';
  }
  function status(r){
    if(!r)return 'indefinido';
    const a=String(r.status||''),b=String(r.paymentStatus||'');
    if(CLOSED.has(a)||CLOSED.has(b))return 'encerrado';
    const normalize=v=>v==='pago'||v==='recebido'?'pago':v==='pendente'||v==='aberto'?'pendente':'';
    const x=normalize(a),y=normalize(b);
    return x&&y&&x!==y?'indefinido':x||y||'indefinido';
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
    const paidLinks={installment:new Map(),commitment:new Map()};
    moves.forEach(m=>{
      if(status(m)!=='pago'||!(m.tipo==='despesa'||m.tipo==='transferencia'&&m.direction==='saida'))return;
      const settled=date(m.dataPagamento||m.data);
      if(!settled||(today&&settled>today))return;
      const amount=cents(m.valor);
      if(!amount)return;
      for(const [source,field] of [['installment','installmentId'],['commitment','commitmentId']]){
        if(!m[field])continue;
        const k=String(m[field]),p=paidLinks[source].get(k)||{cents:0,expense:false};
        p.cents+=amount;p.expense=p.expense||m.tipo==='despesa';paidLinks[source].set(k,p);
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
      const link=source==='movement'?null:paidLinks[source].get(String(r.id));
      if(link&&link.cents>=amount){
        if(state!=='pago')issues.push({code:'linked-payment-status',source,id:r.id});
        if(link.cents>amount)issues.push({code:'linked-overpayment',source,id:r.id});
        return; // cash record already represents settlement
      }
      if(link&&link.cents>0){
        issues.push({code:'partial-linked-payment',source,id:r.id});
        remaining=amount-link.cents;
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
      if(m.tipo!=='despesa')return;
      if(status(m)!=='pago'&&(m.installmentId||m.commitmentId))return;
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
  function sum(rows){return rows.reduce((n,r)=>{const total=n+r.amountCents;if(!Number.isSafeInteger(total))throw new RangeError('Total monetário fora do limite seguro');return total;},0);}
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
  root.AlicerceFinanceV2=Object.freeze({version:2,cents,date,status,snapshot,summarize,month,projection});
})(typeof window!=='undefined'?window:globalThis);
