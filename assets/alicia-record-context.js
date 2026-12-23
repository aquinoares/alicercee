/* Account-scoped, short-lived references to actual records. No chat transcript persistence. */
(function(root){
  'use strict';
  const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const text=v=>String(v||'').replace(/\s+/g,' ').trim().slice(0,120);
  const list=(s,k)=>Array.isArray(s[k])?s[k]:[];
  const own=(s,r)=>!!r&&(!r.userId||String(r.userId)===String(s.userId));
  const unique=(s,k)=>{const a=list(s,k).filter(r=>own(s,r)&&r.id); const counts=new Map();for(const r of a)counts.set(String(r.id),(counts.get(String(r.id))||0)+1);return a.filter(r=>counts.get(String(r.id))===1);};
  const active=r=>!['encerrado','cancelado','excluido'].includes(r.situacao||r.status);
  const fields={movement:'movements',installment:'installments',commitment:'commitments'};
  const stop=new Set('a o as os de do da dos das no na com para por meu minha meus minhas um uma conta boleto fatura divida compra gasto despesa parcela pagamento valor financiamento consorcio seguro emprestimo'.split(' '));
  const terms=v=>norm(v).split(' ').filter(t=>t&&!stop.has(t));
  const match=(needle,alias)=>{const a=terms(needle),b=terms(alias);return a.length>0&&a.every(t=>b.includes(t));};
  const confirmedDate=(core,v,today)=>{const d=core.date(v);return d&&d<=today?d:'';};
  const fmtDate=d=>d?d.split('-').reverse().join('/'):'não informada';
  const label=r=>text(r.descricao||r.estabelecimento||r.local||r.pessoa||'Sem descrição');
  function candidates(s,h){
    const core=h.core,today=h.today(),out=[],keys=new Set(),add=r=>{if(!keys.has(r.key)){keys.add(r.key);out.push(r);}};
    const sourceRows={};for(const [src,k] of Object.entries(fields))sourceRows[src]=new Map(unique(s,k).map(r=>[String(r.id),r]));
    const sources=h.obligations();
    for(const item of sources){
      const raw=sourceRows[item.source]?.get(String(item.id));
      if(!raw||!active(raw)||!['pendente','pago','indefinido'].includes(item.status))continue;
      const key=item.key;
      add({key,kind:'bill',source:item.source,label:text(item.description),aliases:[item.description,raw.descricao,raw.estabelecimento,raw.local,raw.subcategoria],amount:core.cents(item.amount),original:core.cents(item.originalAmount??item.amount),status:item.status,due:item.dueDate||'',paid:confirmedDate(core,item.paidDate,today),category:raw.categoria,subcategory:raw.subcategoria,method:item.paymentMethod||raw.forma,raw,item,linked:!!(raw.loanId||raw.financingId||raw.consortiumId||raw.insuranceId||raw.cardId)});
    }
    for(const raw of sourceRows.movement.values()){
      if(raw.tipo!=='despesa'||raw.installmentId||raw.commitmentId||raw.obligationMovementId||raw.insuranceId||!active(raw)||keys.has('movement:'+raw.id))continue;
      const state=core.status(raw),when=core.date(raw.dataCompra||raw.data);
      if(!['pago','pendente','indefinido'].includes(state)||!core.cents(raw.valor))continue;
      const paid=confirmedDate(core,raw.dataPagamento||(state==='pago'&&when),today);
      add({key:'movement:'+raw.id,kind:'purchase',label:label(raw),aliases:[raw.descricao,raw.estabelecimento,raw.local,raw.subcategoria],amount:core.cents(raw.valor),original:core.cents(raw.valor),status:state==='pago'&&!paid?'indefinido':state,when,paid,category:raw.categoria,subcategory:raw.subcategoria,method:raw.formaPagamento||raw.forma||raw.paymentMethod,raw});
    }
    // Card purchases are grouped by original purchase id: do not count every installment as a new purchase.
    const cardGroups=new Map();
    for(const raw of sourceRows.installment.values()){
      if(raw.tipo!=='cartao'||!raw.compraId||!active(raw)||raw.insuranceId)continue;
      const k='cardPurchase:'+String(raw.compraId);if(!cardGroups.has(k))cardGroups.set(k,[]);cardGroups.get(k).push(raw);
    }
    for(const [key,rows] of cardGroups){
      const first=rows[0],sum=rows.reduce((a,b)=>a+(core.cents(b.valor)||0),0),expected=Number(first.parcelas);
      if(!sum||!Number.isInteger(expected)||expected!==rows.length||new Set(rows.map(r=>Number(r.parcelaAtual))).size!==rows.length||rows.some(r=>!Number.isInteger(Number(r.parcelaAtual))||Number(r.parcelaAtual)<1||Number(r.parcelaAtual)>expected)||rows.some(r=>r.cardId!==first.cardId||r.dataCompra!==first.dataCompra||r.parcelas!==first.parcelas||!core.cents(r.valor)))continue;
      add({key,kind:'purchase',label:label(first),aliases:[first.descricao,first.local,first.estabelecimento,first.subcategoria],amount:sum,original:sum,status:'card',when:core.date(first.dataCompra),category:first.categoria,subcategory:first.subcategoria,method:'cartão de crédito',raw:first});
    }
    // Contract identity and current obligations, not an invented outstanding principal.
    const groups=[
      ['loans','loan','loanId','pessoa','valorTotal'],['financing','financing','financingId','bem','valorFinanciado'],
      ['consortium','consortium','consortiumId','administradora','valorCarta'],['insurance','insurance','insuranceId','veiculo','premioTotal']
    ];
    for(const [collection,kind,link,name,principal] of groups)for(const raw of unique(s,collection)){
      if(!active(raw))continue;
      const linked=[...sourceRows.installment.values(),...(kind==='insurance'?[...sourceRows.movement.values()]:[])].filter(r=>String(r[link]||'')===String(raw.id)&&active(r));
      const expected=Number(kind==='loan'?raw.parcelas:raw.totalParcelas),prior=Number(raw.parcelasPagasInformadas||0);
      let complete=(kind!=='loan'||['emprestei','peguei'].includes(raw.tipo))&&Number.isInteger(expected)&&expected>0&&Number.isInteger(prior)&&prior>=0&&expected-prior===linked.length&&new Set(linked.map(r=>Number(r.parcelaAtual))).size===linked.length&&linked.every(r=>Number(r.parcelaAtual)>prior&&Number(r.parcelaAtual)<=expected);
      let remaining=0,open=0,unknown=0,dates=[];
      for(const row of linked){
        const src=sourceRows.installment.get(String(row.id))===row?'installment':'movement';
        let detail=row.tipo==='receber'?null:core.debtPaymentState(s,src,row.id,today);
        const state=detail?detail.status:core.status(row),c=detail?detail.remainingCents:core.cents(row.valor);
        if(!c&&state!=='pago'||state==='indefinido'||!['pago','pendente'].includes(state)){unknown++;continue;}
        if(row.tipo==='receber'&&state==='pendente'&&list(s,'movements').some(m=>own(s,m)&&String(m.installmentId||'')===String(row.id)&&core.status(m)==='pago')){unknown++;continue;}
        if(state==='pendente'){remaining+=c;open++;const d=core.date(row.dataVencimento||row.data);if(d)dates.push(d);}
      }
      if(!Number.isSafeInteger(remaining))complete=false;
      const descriptor={loan:'Empréstimo',financing:'Financiamento',consortium:'Consórcio',insurance:'Seguro'}[kind];
      add({key:kind+':'+raw.id,kind,label:descriptor+' · '+text(raw[name]),aliases:[raw[name],raw.instituicao,raw.seguradora,raw.administradora],amount:core.cents(raw[principal]),original:core.cents(raw[principal]),status:'contract',when:core.date(raw.dataInicio||raw.inicioVigencia),due:dates.sort()[0]||'',remaining,open,unknown,complete,raw,direction:raw.tipo});
    }
    return out;
  }
  const contractKinds=['loan','financing','consortium','insurance'];
  function typeFrom(n){
    if(/\bemprestimo\b/.test(n))return 'loan';
    if(/\bfinanciamento\b/.test(n))return 'financing';
    if(/\bconsorcio\b/.test(n))return 'consortium';
    if(/\bseguro\b/.test(n))return 'insurance';
    if(/\b(?:compra|gasto|despesa)\b/.test(n))return 'purchase';
    if(/\b(?:conta|boleto|fatura|divida|parcela)\b/.test(n))return 'bill';
    return '';
  }
  function stateLine(r,h){
    const m=c=>c==null?'valor não informado':h.money(c/100);
    if(contractKinds.includes(r.kind)){
      const head=r.label+' · '+(r.kind==='loan'?(r.direction==='emprestei'?'a receber':'a pagar'):r.kind==='financing'?'valor financiado':r.kind==='consortium'?'carta de crédito':'prêmio total')+' '+m(r.amount);
      if(!r.complete||r.unknown)return head+'\nNão há histórico de parcelas completo e confirmado suficiente para calcular o saldo restante com segurança.';
      return head+'\n'+r.open+' parcela(s) em aberto · '+m(r.remaining)+' de parcelas restantes'+(r.due?'\nPróximo vencimento: '+fmtDate(r.due):'')+'. Não é uma estimativa do saldo devedor do banco.';
    }
    const status=r.status==='pago'?'Pago'+(r.paid?' em '+fmtDate(r.paid):' (data do pagamento não informada)'):r.status==='pendente'?'Em aberto':r.status==='card'?'Compra no crédito (não confirma quitação da fatura)':'A confirmar';
    return r.label+' · '+m(r.amount)+'\n'+status+(r.due?' · vencimento '+fmtDate(r.due):'')+(r.when?' · compra em '+fmtDate(r.when):'')+(r.status==='pendente'&&r.original>r.amount?' · valor original '+m(r.original):'');
  }
  function answer(r,field,h){
    if(field==='category')return r.label+' · '+(r.category?String(r.category).replace(/_/g,' '):'Categoria não informada')+(r.subcategory?' / '+String(r.subcategory).replace(/_/g,' '):'')+'.';
    if(field==='method')return r.label+' · '+(r.method?String(r.method).replace(/_/g,' '):'Forma de pagamento não confirmada')+'.';
    // Keep the identity and status visible with dates and balances.
    return stateLine(r,h);
  }
  const busy=a=>['_documentDraftV2','_pendingIntentLaunch','_pendingExpenseDraft','_pendingExpenseEdit','_pendingFinancialReview','_pendingBenefitPurchase','_pendingDebtDraft','_pendingAppointmentDraft','_pendingPaymentCheck','_paymentReview','_billReview','_pendingPrivacyAction','_photoTextPending'].some(k=>a[k]);
  const signature=r=>JSON.stringify([r.key,r.amount,r.original,r.status,r.due,r.paid,r.label,r.item?.paymentHistory||[]]);
  const dateOnly=raw=>/^(?:hoje|ontem|anteontem|\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?|\d{4}-\d{2}-\d{2})$/i.test(String(raw).trim());
  const cancel=n=>/^(?:cancelar|cancela|nao|desisti|deixa pra la|esquece)$/.test(n);
  const ref=/^(?:e )?(?:(?:essa|esta|aquela|esse|este|aquele) (?:conta|compra|divida|parcela|emprestimo|financiamento|consorcio|seguro)|(?:ela|ele))$/;
  function parse(raw,h){
    const n=norm(raw).replace(/^alicia /,'');
    const question=/\?\s*$/.test(raw);
    let m=n.match(/^(?:e )?(?:qual (?:e |foi )?(?:o |a )?(?:valor|categoria|subcategoria|forma de pagamento|data|vencimento)|quando (?:vence|venceu|paguei|foi pag[oa]|comprei)|ja (?:paguei|foi pag[oa])|(?:esta|ta) pag[oa]|quanto (?:falta|resta)|quanto (?:foi|custou))$/);
    if(m||/^e (?:a |o )?(?:categoria|subcategoria|valor|vencimento|data|forma de pagamento|pagamento|saldo)$/.test(n)){return {ref:true,field:/categoria/.test(n)?'category':/forma de pagamento/.test(n)?'method':'detail'};}
    if(ref.test(n)&&question||/^(?:e )?(?:(?:essa|esta|aquela|esse|este|aquele) (?:conta|compra|divida|parcela|emprestimo|financiamento|consorcio|seguro) (?:ja (?:foi pag[oa]|paguei)|(?:esta|ta) pag[oa]|vence quando)|(?:quando vence|quanto falta|quanto resta|quanto custou|ja paguei) (?:(?:essa|esta|aquela|esse|este|aquele) (?:conta|compra|divida|parcela|emprestimo|financiamento|consorcio|seguro)|del[ae]|el[ae]))$/.test(n)&&(question||!/^ja paguei/.test(n)))return {ref:true,field:'detail'};
    // Only narrow, explicit queries; monthly category totals stay in the existing analytics engine.
    m=n.match(/^(?:me (?:mostre|mostra)|consulte|localize|encontre|ver|detalhes? (?:de|do|da)) (?:a |o |um |uma )?((?:conta|boleto|fatura|divida|compra|gasto|despesa|emprestimo|financiamento|consorcio|seguro)\b.*)$/)
      ||n.match(/^((?:a |o |meu |minha )?(?:conta|boleto|fatura|divida|compra|gasto|emprestimo|financiamento|consorcio|seguro)\b.*?) (?:ja (?:foi pag[oa]|paguei)|(?:esta|ta) pag[oa]|quando vence)$/)
      ||n.match(/^(?:qual (?:e |foi )?o valor|quanto (?:falta|resta)|quando vence|ja paguei|quanto devo) (?:d[aoe] |a |o )?((?:conta|boleto|fatura|divida|compra|gasto|emprestimo|financiamento|consorcio|seguro)\b.*)$/);
    if(m&&(!/^(?:ja paguei)\b/.test(n)||question)){
      let target=m[1].replace(/^(?:a |o |meu |minha )/,'').replace(/\b(?:de |no valor de )?(?:r \d+(?: \d+)*|\d+(?: \d+)* reais)\b/g,' ').trim();
      const exactDate=/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|hoje|ontem|anteontem)\b/i.test(raw)?h.parseDate(raw):'';
      if(exactDate)target=target.replace(/\b(?:(?:do dia|dia|de|em|no dia) )?(?:\d{4} \d{2} \d{2}|\d{1,2} \d{1,2}(?: \d{2,4})?|hoje|ontem|anteontem)\b/g,' ').trim();
      if(/\b(?:este mes|mes passado|nesse mes|total|todos|todas|por mes)\b/.test(target))return null;
      return {kind:typeFrom(target),target,field:'detail',statedAmount:h.parseMoney(raw),exactDate};
    }
    if(question){
      const named=n.match(/^(?:ja paguei (?:a |o )?|(?:a |o )?)(aluguel|internet|energia|luz|agua|telefone|condominio|iptu|ipva)(?: ja foi pag[oa]| esta pag[oa]| ta pag[oa])?$/);
      if(named)return {kind:'bill',target:named[1],field:'detail'};
    }
    if(question||/\b(?:nao|talvez|acho|vou|pretendo|parcial|metade|parte|sinal|se|quanto|quando)\b/.test(n))return null;
    const pay=n.match(/^(?:ja )?(?:paguei|quitei)(?:\s+(?:a |o ))?\s*((?:essa|esta|aquela) (?:conta|divida|parcela)\b.*|(?:conta|boleto|fatura|divida|parcela)\b.*|(?:aluguel|internet|energia|luz|agua|telefone|condominio|iptu|ipva)\b.*)$/);
    if(pay){
      const target=pay[1],paymentDate=h.parseDate(raw);
      // Preserve name/ID selection, strip only explicit date and amount clues from normalized phrase.
      const stripped=target.replace(/\b(?:hoje|ontem|anteontem)\b/g,' ').replace(/\b(?:em|no dia) \d{1,2} \d{1,2}(?: \d{2,4})?\b/g,' ').replace(/\b\d{4} \d{1,2} \d{1,2}\b/g,' ').replace(/\b(?:r \d+(?: \d+)*|\d+(?: \d+)* reais)\b/g,' ').trim();
      const isRef=/^(?:essa|esta|aquela) (?:conta|divida|parcela)$/.test(stripped);
      return {kind:'bill',target:stripped,ref:isRef,field:'payment',paymentDate,statedAmount:h.parseMoney(raw)};
    }
    return null;
  }
  function handle(a,raw,s,h){
    if(!s.userId||s.lang!=='pt'||!h.core){a._recordContext=null;return null;}
    const owner=String(s.userId),day=h.today(),now=Date.now(),n=norm(raw).replace(/^alicia /,'');
    let st=a._recordContext;
    if(st&&(st.owner!==owner||st.day!==day||now-st.at>10*60*1000||now<st.at))st=a._recordContext=null;
    if(busy(a)){a._recordContext=null;return null;}
    const correction=root.AliciaExpenseCorrection;
    const q=correction?.parse(raw,h,!!st?.key)||parse(raw,h);
    if(q?.field==='correctionUnsupported')return 'Corrija um dado por vez para eu não confundir valores ou categorias. Nenhuma alteração foi feita.';
    if(!st&&(!q||q.ref&&q.field!=='payment'&&q.field!=='correction'))return null;
    if(st&&!st.stage&&!q){a._recordContext=null;return null;}
    const rows=candidates(s,h),byKey=new Map(rows.map(r=>[r.key,r]));
    const set=x=>{a._recordContext={owner,day,at:now,...x};};
    const clear=()=>{a._recordContext=null;};
    function editResult(r,result){
      if(result.done){clear();return result.text;}
      set({key:r.key,stage:'edit',edit:result.draft});return result.text;
    }
    function selected(r,q){
      if(!r){clear();return 'Esse lançamento mudou ou não está mais disponível. Consulte novamente. Não alterei nada.';}
      set({key:r.key,selectedSignature:signature(r)});
      if(q.field==='correction')return editResult(r,correction.begin(s,r,q.edit,h));
      if(q.field!=='payment')return answer(r,q.field,h);
      if(r.kind!=='bill'||r.status!=='pendente'||r.item.readOnly||r.item.paymentHistory?.length||r.raw.tipo==='cartao')return stateLine(r,h)+'\nNão registrei outro pagamento. Confira ou concilie no lançamento de origem.';
      if(q.statedAmount!=null&&h.core.cents(q.statedAmount)!==r.amount)return stateLine(r,h)+'\nO valor informado não corresponde ao saldo desta conta. Use a conciliação em Gastos para pagamentos parciais ou para corrigir valores.';
      const paymentDate=q.paymentDate;
      if(paymentDate&&paymentDate>day)return 'A data de pagamento está no futuro. Não alterei nada.';
      set({key:r.key,stage:paymentDate?'confirm':'date',signature:signature(r),paymentDate});
      return stateLine(r,h)+'\n'+(paymentDate?'Confirma registrar o pagamento integral em '+fmtDate(paymentDate)+'? Responda confirmar ou cancelar.':'Em que dia pagou essa conta? Informe hoje, ontem ou a data completa. Ainda não registrei o pagamento.');
    }
    if(st?.stage){
      if(cancel(n)){clear();return 'Operação cancelada. Nenhum registro foi alterado.';}
      if(st.stage==='edit'){
        const r=byKey.get(st.key);
        if(!r||!correction){clear();return 'O lançamento não está mais disponível. Nenhuma correção foi salva.';}
        return editResult(r,correction.reply(s,st.edit,raw,h));
      }
      if(st.stage==='choose'){
        const k=/^\d+$/.test(n)?st.keys[Number(n)-1]:null;
        if(k){const r=byKey.get(k);if(!r||signature(r)!==st.signatures[Number(n)-1]){clear();return 'Esse lançamento mudou. Consulte novamente. Nenhuma alteração foi feita.';}return selected(r,st.query);}
        if(q&&!q.ref){clear();st=null;}else return 'Escolha o número de um lançamento ou diga cancelar.';
      }else{
        const r=byKey.get(st.key);
        if(!r||signature(r)!==st.signature){clear();return 'A conta mudou desde a consulta. Confira novamente antes de confirmar. Nenhum pagamento foi registrado.';}
        if(st.stage==='date'){
          const d=dateOnly(raw)&&h.parseDate(raw);
          if(d&&d<=day){set({...st,stage:'confirm',paymentDate:d});return stateLine(r,h)+'\nConfirma registrar o pagamento integral em '+fmtDate(d)+'? Responda confirmar ou cancelar.';}
          return 'Informe a data real do pagamento desta conta (hoje, ontem ou DD/MM/AAAA), ou diga cancelar.';
        }
        if(!/^(?:confirmar|confirmo|sim confirmo)$/.test(n))return 'Ainda não registrei nada. Responda confirmar para registrar o pagamento desta conta ou cancelar.';
        clear();
        // Mutation only through the existing, guarded finance writer.
        const ok=h.settle(r.item,st.paymentDate);
        if(ok==='possible-existing')return 'Encontrei uma saída que pode corresponder a esse pagamento. Abra Gastos e use Registrar ou conciliar pagamento para vincular o registro existente. Não criei outra saída.';
        if(!ok)return 'Não consegui registrar o pagamento. Confira o lançamento original antes de tentar novamente.';
        return 'Pagamento de '+r.label+' registrado em '+fmtDate(st.paymentDate)+'. Nenhuma nova dívida foi criada.';
      }
    }
    if(!q){clear();return null;}
    if(q.ref){if(!st?.key)return 'Qual lançamento você quer consultar? Diga o nome da conta, compra ou contrato.';const r=byKey.get(st.key);if(['payment','correction'].includes(q.field)&&(!r||st.selectedSignature!==signature(r))){clear();return 'O lançamento mudou. Consulte novamente para confirmar o pagamento.';}return selected(r,q);}
    let matches=rows.filter(r=>{
      if(q.kind==='purchase'){if(r.kind!=='purchase'&&!(r.kind==='bill'&&r.source==='movement'&&r.raw?.tipo==='despesa'&&!r.linked))return false;}
      else if(q.kind!==r.kind)return false;
      return terms(q.target).length?r.aliases.some(x=>match(q.target,x)):contractKinds.includes(q.kind);
    });
    if(q.exactDate)matches=matches.filter(r=>r.due===q.exactDate||r.when===q.exactDate||r.paid===q.exactDate);
    if(q.statedAmount!=null){const exact=matches.filter(r=>r.amount===h.core.cents(q.statedAmount));if(exact.length||q.field!=='payment')matches=exact;}
    if(!matches.length){clear();return 'Não encontrei um lançamento existente com essa descrição. Confira o nome em Gastos ou '+(contractKinds.includes(q.kind)?'nos contratos.':'no histórico. Se for um novo lançamento, diga que deseja cadastrar.');}
    if(matches.length===1)return selected(matches[0],q);
    matches.sort((a,b)=>(a.due||a.when||'9999').localeCompare(b.due||b.when||'9999')||a.key.localeCompare(b.key));
    if(matches.length>12){clear();return 'Encontrei '+matches.length+' registros semelhantes. Consulte o histórico e informe um nome mais específico ou o valor da conta.';}
    set({stage:'choose',keys:matches.map(r=>r.key),signatures:matches.map(signature),query:q});
    return 'Encontrei '+matches.length+' lançamentos. Qual deles?\n'+matches.map((r,i)=>(i+1)+'. '+r.label+' · '+h.money((r.amount||0)/100)+' · '+(r.due?'vence '+fmtDate(r.due):r.when?fmtDate(r.when):'sem data')+' · '+({pago:'Pago',pendente:'Em aberto',indefinido:'A confirmar',contract:'Contrato',card:'Crédito'}[r.status]||'')+'').join('\n')+'\nResponda com o número ou cancelar.';
  }
  root.AliciaRecordContext=Object.freeze({handle,candidates,parse});
})(typeof window!=='undefined'?window:globalThis);
