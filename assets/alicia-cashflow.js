/* Alicia: resumo de caixa e obrigações existentes, somente leitura.
 * NUNCA cria registros, altera status ou interpreta uma transferência desconhecida como gasto.
 */
(function (root) {
  "use strict";
  function valid(v){var n=Number(v);return Number.isFinite(n)&&n>0?n:0;}
  function paid(r){return !!r && (r.status==="pago"||r.status==="recebido"||r.paymentStatus==="pago"||r.status==="concluido"&&r.paymentStatus!=="pendente");}
  function date(r){return String(r && (r.dataVencimento||r.vencimentoOriginal||r.data)||"").slice(0,10);}
  function name(r){return String(r&&(r.descricao||r.description||r.local||r.estabelecimento||r.pessoa)||"Conta sem descrição");}
  function money(v){return (Number(v)||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});}
  function normalize(v){return String(v||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");}
  function definitiveTransfer(m){
    var role=String(m&&m.analysis&&m.analysis.financialRole||"");
    var purpose=normalize([m&&m.purpose,m&&m.descricao,m&&m.naturezaFinanceira].join(" "));
    return role==="gift"||/\b(presente|doacao|doei|ajuda financeira|dei de presente|sem devolucao)\b/.test(purpose);
  }
  function excludedExpense(m){
    var role=String(m&&m.analysis&&m.analysis.financialRole||"");
    return ["transfer","investment_contribution","investment_income","refund","adjustment"].includes(role);
  }
  function summarize(store,today){
    var current=String(today||new Date().toISOString().slice(0,10)).slice(0,10);
    var month=current.slice(0,7);
    var rows={paid:[],upcoming:[],unclear:[]};
    var seen=new Set();
    var loans={};
    (store.loans||[]).forEach(function(l){if(l&&l.id)loans[String(l.id)]=l;});
    function addPending(key,record,source){
      if(!record||paid(record)||valid(record.valor)===0||seen.has(key))return;
      seen.add(key);
      rows.upcoming.push({key:key,source:source,description:name(record),amount:valid(record.valor),due:date(record)});
    }
    (store.movements||[]).forEach(function(m){
      if(!m||valid(m.valor)===0)return;
      var amount=valid(m.valor);
      var when=String(m.data||"").slice(0,7);
      var isOut=m.tipo==="despesa"||(m.tipo==="transferencia"&&m.direction==="saida");
      if(!isOut)return;
      if(paid(m)){
        if(when!==month)return;
        // Repayment of a loan or movement between owned accounts is not consumed cash.
        if(m.loanId&&loans[String(m.loanId)]&&loans[String(m.loanId)].tipo==="emprestei")return;
        if(m.tipo==="despesa"&&!excludedExpense(m)){
          rows.paid.push({description:name(m),amount:amount,date:String(m.data||""),source:"expense"});
        }else if(m.tipo==="transferencia"){
          if(definitiveTransfer(m))rows.paid.push({description:name(m),amount:amount,date:String(m.data||""),source:"gift"});
          else rows.unclear.push({description:name(m),amount:amount,date:String(m.data||""),source:"transfer"});
        }
      }else if(m.tipo==="despesa"&&!m.installmentId&&!m.commitmentId){
        addPending("movement:"+String(m.id||rows.upcoming.length),m,"movement");
      }
    });
    (store.installments||[]).forEach(function(i){
      if(!i||!["pagar","financiamento","consorcio","cartao"].includes(String(i.tipo||"")))return;
      // A parcela do cartão ainda é obrigação do titular, mesmo quando emprestou o cartão.
      addPending("installment:"+String(i.id||rows.upcoming.length),i,"installment");
    });
    (store.commitments||[]).forEach(function(c){
      if(!c||c.tipo==="lembrete"||c.personId)return;
      var financial=c.naturezaFinanceira==="divida"||c.tipo==="conta"||c.paymentStatus==="pendente"&&valid(c.valor)>0;
      if(!financial)return;
      if((store.movements||[]).some(function(m){return m&&m.commitmentId&&String(m.commitmentId)===String(c.id||"")&&paid(m);}))return;
      addPending("commitment:"+String(c.id||rows.upcoming.length),c,"commitment");
    });
    // Only recorded actual settlements affect past spending. Card purchases remain future
    // obligations until paid, so they are not counted again as money already spent.
    rows.upcoming.sort(function(a,b){return (a.due||"9999").localeCompare(b.due||"9999");});
    var out=function(list){return Math.round(list.reduce(function(sum,r){return sum+r.amount;},0)*100)/100;};
    var future=rows.upcoming.filter(function(r){return r.due&&r.due>=current;});
    var late=rows.upcoming.filter(function(r){return r.due&&r.due<current;});
    var noDate=rows.upcoming.filter(function(r){return !r.due;});
    var recordedPaid=null,unconfirmed=null;
    if(root.AlicerceFinanceV2){
      var ledger=root.AlicerceFinanceV2.snapshot(store,current);
      var monthLedger=root.AlicerceFinanceV2.summarize(ledger.rows.filter(function(r){return r.periodDate.slice(0,7)===month;}));
      recordedPaid=monthLedger.paidCents/100;
      unconfirmed=root.AlicerceFinanceV2.summarize(ledger.rows).unknownCents/100;
      rows.upcoming=ledger.rows.filter(function(r){return r.status==="pendente";}).map(function(r){return {key:r.ledgerKey,source:r.obligationSource,description:r.descricao,amount:r.valor,due:r.dueDate};});
      rows.paid=monthLedger.paid.filter(function(r){
        return r.obligationSource==="movement"&&r.tipo==="despesa"&&!excludedExpense(r)&&!(r.loanId&&loans[String(r.loanId)]&&loans[String(r.loanId)].tipo==="emprestei");
      }).map(function(r){return {description:r.descricao,amount:r.valor,date:r.paidDate,source:"expense"};});
      rows.unclear=[];
      var transferSeen=new Set();
      (store.movements||[]).forEach(function(m){
        if(!m||m.userId&&String(m.userId)!==String(store.userId)||m.tipo!=="transferencia"||m.direction!=="saida"||root.AlicerceFinanceV2.status(m)!=="pago"||!valid(m.valor))return;
        var paidDate=root.AlicerceFinanceV2.date(m.dataPagamento||m.data);
        if(!paidDate||paidDate>current||paidDate.slice(0,7)!==month)return;
        if(m.id&&transferSeen.has(String(m.id)))return;
        if(m.id)transferSeen.add(String(m.id));
        if(m.loanId&&loans[String(m.loanId)]&&loans[String(m.loanId)].tipo==="emprestei")return;
        if(root.AlicerceFinanceV2.linkedTransfer(m))return;
        var target=definitiveTransfer(m)?rows.paid:rows.unclear;
        target.push({description:name(m),amount:valid(m.valor),date:paidDate,source:definitiveTransfer(m)?"gift":"transfer"});
      });
      rows.upcoming.sort(function(a,b){return (a.due||"9999").localeCompare(b.due||"9999");});
      future=rows.upcoming.filter(function(r){return r.due&&r.due>=current;});
      late=rows.upcoming.filter(function(r){return r.due&&r.due<current;});
      noDate=rows.upcoming.filter(function(r){return !r.due;});
      out=function(items){return items.reduce(function(total,r){return total+(root.AlicerceFinanceV2.cents(r.amount)||0);},0)/100;};
    }
    var motor={};
    try{if(typeof store.getMotorFinanceiro==="function")motor=store.getMotorFinanceiro()||{};}catch(ignore){}
    return {
      period:month,asOf:current,
      definitivePaid:out(rows.paid),
      recordedPaid:recordedPaid,unconfirmed:unconfirmed,
      transferUnconfirmed:out(rows.unclear),
      pendingTotal:out(rows.upcoming),
      dueFuture:out(future),
      overdue:out(late),
      noDueDate:out(noDate),
      receivable:valid(motor.aReceber),
      paidCount:rows.paid.length,pendingCount:rows.upcoming.length,
      pending:rows.upcoming.slice(0,4),
      hasUnknownTransfers:rows.unclear.length>0,
      dataSource:"lançamentos registrados na conta",
    };
  }
  function matches(q){
    q=normalize(q);
    var cash=/\b(gastei|gastou|gastos|dinheiro que nao volta|dinheiro que saiu|ja saiu|saida definitiva|despesa paga|despesas pagas|ja paguei)\b/.test(q);
    var debts=/\b(dividas|divida|a pagar|vou pagar|tenho que pagar|contas pendentes|conta pendente|quanto devo|compromissos financeiros|vencimentos)\b/.test(q);
    var overview=/\b(resumo financeiro|visao do dinheiro|panorama financeiro|situacao financeira|meu dinheiro)\b/.test(q);
    return (cash&&debts)||overview||/dinheiro que nao volta/.test(q)|| (debts&&/\b(quanto|total|valor|quando|mostre|mostrar|me diz)\b/.test(q));
  }
  function answer(store,today){
    var s=summarize(store,today);
    var msg="Separei os valores que o Alicerce tem registrados:\n";
    msg+="• Dinheiro que saiu definitivamente neste mês: "+money(s.definitivePaid)+".\n";
    msg+="• Contas, dívidas e parcelas pendentes: "+money(s.pendingTotal)+".";
    if(s.overdue)msg+=" Desse total, "+money(s.overdue)+" já está vencido.";
    if(s.recordedPaid!==null)msg+="\n• Compras e obrigações marcadas como pagas neste mês: "+money(s.recordedPaid)+" (inclui parcelas quitadas; não é o saldo bancário).";
    if(s.unconfirmed)msg+="\n• Registros a confirmar: "+money(s.unconfirmed)+"; não incluídos no total pago ou pendente.";
    msg+="\n• Valores a receber: "+money(s.receivable)+".";
    if(s.hasUnknownTransfers)msg+="\n• Transferências sem finalidade confirmada: "+money(s.transferUnconfirmed)+" (fora dos gastos definitivos).";
    if(s.pending.length)msg+="\nPróximos compromissos: "+s.pending.slice(0,3).map(function(p){return p.description+" ("+money(p.amount)+(p.due?", "+p.due.split("-").reverse().join("/"):" sem data")+")";}).join("; ")+".";
    msg+="\nIsso considera apenas registros existentes. Compra no cartão ainda não paga é compromisso futuro, não saída de dinheiro já realizada. Você pode me pedir a análise de um item.";
    return msg;
  }
  function esc(s){return String(s).replace(/[&<>"']/g,function(ch){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch];});}
  function renderCards(store,today){
    var s=summarize(store,today);
    var cards=[
      {label:"Pago neste mês",amount:s.definitivePaid},
      {label:"A pagar",amount:s.pendingTotal,note:s.overdue?money(s.overdue)+" vencidos":""},
      {label:"A receber",amount:s.receivable}
    ];
    var html='<section class="visao-caixa" aria-label="Caixa e pendências"><h2>Caixa e pendências</h2><dl>';
    cards.forEach(function(card){
      html+='<div><dt>'+esc(card.label)+'</dt><dd>'+esc(money(card.amount))+'</dd>'+(card.note?'<small>'+esc(card.note)+'</small>':'')+'</div>';
    });
    html+='</dl>';
    if(s.hasUnknownTransfers)html+='<p>Transferências sem finalidade definida · '+esc(money(s.transferUnconfirmed))+'</p>';
    html+='</section>';
    return html;
  }
  root.AlicerceCashflow={summarize:summarize,matches:matches,answer:answer,renderCards:renderCards};
})(typeof window!=="undefined"?window:globalThis);
