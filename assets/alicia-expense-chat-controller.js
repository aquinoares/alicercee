/* Instala os comandos de correção após a inicialização da Alícia. */
function alicerceInstallExpenseChatController(AlicerceIA){
AlicerceIA._tratarEdicao=function(message,row){
  var editor=window.AlicerceEdicaoChat;
  var pending=this._pendingExpenseEdit;
  if(!editor||(!row&&!pending))return false;
  if(row){
    pending=editor.start(Store,row);
    if(!pending)return false;
  }
  var q=this._norm(message);
  if(!row&&/^(?:cancela|cancelar|cancelar correcao|descartar correcao)$/.test(q)){
    this._pendingExpenseEdit=null;
    this._responderNoChat('Correção cancelada.');
    return true;
  }
  if(!row&&/^(?:confirmo a correcao|confirmar correcao|confirma a correcao)$/.test(q)){
    if(pending.token)this.confirmarEdicao(pending.token);
    else this._responderNoChat('Diga o que precisa mudar antes de confirmar.');
    return true;
  }
  var cardPhrase=q.split(/ mas (?:eu )?(?:lancei|registrei|adicionei|coloquei|cadastrei) /)[0];
  var wantsCard=!/\b(?:nao|parcelad[oa]|parcelas?|emprestado)\b/.test(cardPhrase)&&/\b(?:foi|era|paguei|passei|assinatura|compra)\b.*\b(?:no|em|com o) (?:cartao|credito|debito)\b/.test(cardPhrase);
  if(pending.cardCorrection&&/\b(?:nao|parcelad[oa]|parcelas?|emprestado)\b/.test(q)){
    this._pendingExpenseEdit=null;this._responderNoChat('Correção interrompida. Posso corrigir uma compra à vista no seu próprio cartão.');return true;
  }
  if(wantsCard||pending.cardCorrection){
    pending.token='';
    var ownCards=(Store.cards||[]).filter(function(card){return card&&card.id&&(!card.userId||String(card.userId)===String(Store.userId));});
    var cards=ownCards.filter(function(card){return ownCards.filter(function(other){return String(other.id)===String(card.id);}).length===1;});
    if(!cards.length){
      this._pendingExpenseEdit=null;
      // An explicitly identified existing expense should remain accessible for review.
      // Returning false allows the caller to render the original expense action.
      if(row&&this._entenderMovimentacao(message))return false;
      this._responderNoChat('Você pode corrigir um gasto direto em Gastos. Para vincular uma compra a um cartão, configure-o ao escolher cartão em Novo lançamento.');
      return true;
    }
    pending.cardCorrection=true;
    this._pendingExpenseEdit=pending;
    var mode=cardPhrase.match(/\b(credito|debito)\b/);
    if(mode&&!/credito .*debito|debito .*credito/.test(cardPhrase))pending.cardType=mode[1];
    var options=cards.map(function(card,i){return (i+1)+' · '+card.nome;});
    var selected=cards.filter(function(card,i){
      return q===String(i+1)||q===AlicerceIA._norm(card.nome);
    });
    if(selected.length===1)pending.cardId=selected[0].id;
    else if(cards.length===1)pending.cardId=cards[0].id;
    if(!pending.cardId){this._responderNoChat('Qual cartão você usou? '+options.join(' / '));return true;}
    if(!pending.cardType){this._responderNoChat('Foi no crédito ou no débito?');return true;}
    var card=cards.find(function(c){return c.id===pending.cardId;});
    var check=editor.plan(Store,pending,alicerClassificationPairIsValid,Clock.today(),alicerceDocumentoOCRSuspeito,true);
    var expense=check.record;
    if(!check.ok||!card||!expense){this._pendingExpenseEdit=null;this._responderNoChat('O cartão ou a despesa mudou. Confira o lançamento.');return true;}
    if(pending.cardType==='credito'&&expense.analysis?.items?.length){this._pendingExpenseEdit=null;this._responderNoChat('Este gasto tem produtos de um comprovante. Confira a compra na origem antes de trocar por crédito. Não alterei nada.');return true;}
    pending.cardSignature=JSON.stringify(card);
    pending.token=Store._uid();
    this._responderNoChat('Corrigir '+expense.descricao+' · '+fmtMoney(expense.valor)+' · '+formatDateBR(expense.data)+' para '+card.nome+' no '+(pending.cardType==='credito'?'crédito à vista':'débito')+'?',pending.token);
    return true;
  }
  if(!row&&!/^(?:foi|era|o valor|valor|na verdade|troque|mude|corrig\w*|a data|data|paguei (?:em|no)|pix|dinheiro|anteontem|ontem|hoje|em|no)\b/.test(q))return false;
  if(!row&&/^(?:pix|dinheiro)$/.test(q))message='Foi '+q;
  pending.token='';
  var change=editor.changes(message,function(date){return AlicerceIA._extractExpenseDate(date,true);});
  if(change.error){
    if(!row){pending.token='';this._responderNoChat(change.error);}
    return !row;
  }
  Object.assign(pending.next,change);
  var result=editor.plan(Store,pending,alicerClassificationPairIsValid,Clock.today(),alicerceDocumentoOCRSuspeito);
  if(!result.ok){
    this._pendingExpenseEdit=null;this._responderNoChat(result.error+' Nenhuma alteração foi salva.');
    return true;
  }
  var current=result.record;
  this._pendingExpenseEdit=pending;
  if(result.unchanged){
    pending.token='';
    this._responderNoChat('Encontrei '+(current.descricao||'o gasto')+'. O que deve mudar? Você pode dizer “Foi anteontem, em dinheiro” ou “O valor foi R$ 42,50”.');
    return true;
  }
  pending.token=Store._uid();
  var label=function(payment){return payment==='pix'?'Pix':'dinheiro';};
  var format=function(record){return fmtMoney(record.amount)+' · '+formatDateBR(record.date)+' · '+label(record.method);};
  this._responderNoChat((current.descricao||'Gasto')+'\nAntes · '+format(pending.original)+'\nDepois · '+format(pending.next)+'\nConfirme para atualizar este mesmo lançamento.',pending.token);
  return true;
};

AlicerceIA.confirmarEdicao=function(token){
  this._resetUser();
  var pending=this._pendingExpenseEdit;
  if(!pending||!token||pending.token!==token||!Store.userId||String(Store.userId)!==pending.ownerId)return;
  this._pendingExpenseEdit=null;
  var editor=window.AlicerceEdicaoChat;
  var result=editor?.plan(Store,pending,alicerClassificationPairIsValid,Clock.today(),alicerceDocumentoOCRSuspeito,!!pending.cardCorrection);
  if(!result?.ok){this._responderNoChat(result?.error||'O lançamento mudou. Confira os dados novamente.');return;}
  var row=result.record;
  if(pending.cardCorrection){
    var cards=(Store.cards||[]).filter(function(c){return c&&String(c.id)===String(pending.cardId)&&(!c.userId||String(c.userId)===String(Store.userId));});
    var card=cards.length===1?cards[0]:null;
    if(!card||JSON.stringify(card)!==pending.cardSignature||!['credito','debito'].includes(pending.cardType)){this._responderNoChat('O lançamento ou o cartão mudou. Confira os dados novamente.');return;}
    if(pending.cardType==='credito'){
      var invoiceId='correcao-'+row.id;
      if(row.analysis?.items?.length||(Store.installments||[]).some(function(it){return it&&(String(it.id)===invoiceId||String(it.compraId)===invoiceId);})){
        this._responderNoChat('Existe um comprovante com produtos ou uma parcela relacionada. Confira em Gastos; não removi o original.');return;
      }
      var installment=Store.addInstallment(Object.assign({},row,{id:invoiceId,compraId:invoiceId,tipo:'cartao',userId:Store.userId,
        forma:'cartao',paymentMethod:'cartao',pagamento:'',formaPagamento:'',metodoPagamento:'',cardType:'credito',cardId:card.id,dataCompra:row.data,
        data:vencimentoCompraCartao(card,row.data,0),status:'pendente',paymentStatus:'pendente',dataPagamento:'',paidAt:'',paid_at:'',parcelaAtual:1,parcelas:1,
        responsavel:'Eu',local:row.estabelecimento||''}));
      if(!installment){this._responderNoChat('Não consegui vincular a compra à fatura. Confira o lançamento.');return;}
      Store.movements=Store.movements.filter(function(m){return m!==row;});Store.save();
    }else{
      var paymentPatch={forma:'cartao',paymentMethod:'cartao',cardType:'debito',cardId:card.id,cardOwnerType:'meu'};
      ['pagamento','formaPagamento','metodoPagamento'].forEach(function(k){if(Object.hasOwn(row,k))paymentPatch[k]='';});
      if(!alicerceAplicarCorrecaoGastoV3(pending.ownerId,row,paymentPatch,false)){this._responderNoChat('O lançamento mudou. Confira em Gastos.');return;}
    }
    this._responderNoChat('Corrigi o pagamento de '+row.descricao+' para '+card.nome+'.');
    return;
  }
  if(result.unchanged||!Object.keys(result.patch).length){this._responderNoChat('O lançamento já tem esses valores.');return;}
  if(!alicerceAplicarCorrecaoGastoV3(pending.ownerId,row,result.patch,false)){this._responderNoChat('O lançamento mudou. Confira em Gastos.');return;}
  this._responderNoChat('Atualizei '+(row.descricao||'o gasto original')+' neste aparelho. O novo valor é '+fmtMoney(row.valor)+'.');
};

AlicerceIA.cancelarEdicao=function(token){
  this._resetUser();
  if(!this._pendingExpenseEdit||this._pendingExpenseEdit.token!==token)return;
  this._pendingExpenseEdit=null;
  this._responderNoChat('Correção cancelada.');
};

}
