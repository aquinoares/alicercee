/* Parse and validate changes to existing, stand-alone cash expenses. */
(function(root){
  "use strict";
  function norm(value){
    return String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  }
  const method=row=>String(row.pagamento||row.formaPagamento||row.metodoPagamento||row.paymentMethod||row.forma||'');
  const snapshot=row=>({amount:Number(row.valor),date:String(row.data||''),method:method(row)});
  const consistentMethod=row=>new Set(['pagamento','formaPagamento','metodoPagamento','paymentMethod','forma'].map(k=>String(row[k]||'')).filter(Boolean)).size<=1;
  function start(store,row){
    const E=root.AlicerceGastosEditor,found=E?.get(store,row?.id);
    if(!found||found.record!==row||found.status!=='pago'||!['pix','dinheiro'].includes(method(row))||!consistentMethod(row)||
      (row.analysis?.financialRole&&row.analysis.financialRole!=='consumption'))return null;
    const original=snapshot(row);
    return {ownerId:String(store.userId),id:row.id,signature:found.signature,original,next:{...original}};
  }
  function changes(text,readDate){
    var raw=norm(text).trim();
    var corrected=raw.split(/\b(?:mas|so que)\s+(?:eu\s+)?(?:lancei|registrei|adicionei|coloquei|cadastrei)\b/)[0];
    if(/\b(?:credito|debito|cartao|sodexo|pluxee|solides|vale alimentacao|parcelad[oa]s?)\b/.test(corrected))
      return {error:"Essa alteração precisa de vínculo com o cartão ou benefício. Abra o original para conferir antes de lançar na forma certa."};
    var result={};
    var target=corrected.match(/\b(?:por|para|via|em|no|foi)\s+(?:o\s+)?(pix|dinheiro|especie)\b/);
    if(target)result.method=target[1]==="pix"?"pix":"dinheiro";
    var amount=corrected.match(/\b(?:valor(?:\s+(?:correto|foi|e))?|foi de|corrige para)\s*[:=]?\s*(?:r\$\s*)?(\d+(?:\.\d{3})*(?:,\d{1,2})?)(?!\d|[.,/\-]\d)/);
    if(amount){
      var numeric=Number(amount[1].replace(/\./g,"").replace(",","."));
      if(!Number.isFinite(numeric)||numeric<=0||numeric>10000000)return {error:"Informe um valor válido em reais."};
      result.amount=numeric;
    }
    var date=corrected.match(/\b(?:anteontem|ontem|hoje|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{1,2}\s+de\s+(?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?:\s+de\s+\d{4})?)\b/);
    if(date){
      result.date=readDate(date[0]);
      if(!result.date)return {error:"Não reconheci essa data. Informe no formato dia/mês/ano."};
    }
    return result;
  }
  // This module is now a phrase parser/adapter, not an independent writer.
  // Both review and confirmation use the same editor as the manual Gastos form.
  function plan(store,pending,validPair,today,suspicious,cardOnly=false){
    const E=root.AlicerceGastosEditor,found=E?.get(store,pending?.id);
    if(!found||String(store.userId)!==pending.ownerId||found.signature!==pending.signature||
      found.status!=='pago'||!['pix','dinheiro'].includes(method(found.record))||!consistentMethod(found.record)||
      typeof validPair!=='function')return {ok:false,error:'O lançamento mudou ou está vinculado. Confira o gasto original.'};
    const row=found.record,before=snapshot(row),next=cardOnly?before:pending.next;
    if(!next||!['pix','dinheiro'].includes(next.method))return {ok:false,error:'Confira a forma de pagamento do gasto à vista.'};
    const changedDate=next.date!==before.date,changedAmount=next.amount!==before.amount,changedMethod=next.method!==before.method;
    if(cardOnly&&(row.dataVencimento||row.vencimentoOriginal||row.naturezaFinanceira==='divida'))
      return {ok:false,error:'Esta despesa veio de um compromisso. Confira o pagamento na origem.'};
    // In the old phrases "foi ontem" refers to an independent cash purchase.
    // Never silently rewrite a purchase date on a receipt or an already separate payment date.
    if(changedDate&&(row.dataCompra||row.analysis?.items?.length||
      row.dataPagamento&&row.dataPagamento!==row.data||row.paidAt&&row.paidAt!==row.data||row.paid_at&&row.paid_at!==row.data))
      return {ok:false,error:'Esta compra tem datas próprias ou itens vinculados. Corrija a data específica em Gastos.'};
    const req=E.baseRequest(store,row,found.signature,validPair);
    req.amount=next.amount;req.date=next.date;req.method=next.method;
    if(changedDate)req.paidDate=next.date;
    const verified=E.edit(store,req,validPair,today,suspicious);
    if(!verified.ok)return verified;
    if(!changedDate&&!changedAmount&&!changedMethod)return {ok:true,record:row,patch:{},unchanged:true};
    const patch={};
    const copy=(...keys)=>keys.forEach(k=>{if(Object.hasOwn(verified.patch,k))patch[k]=verified.patch[k];});
    if(changedAmount)copy('valor');
    if(changedDate){copy('data','dataPagamento');for(const k of ['paidAt','paid_at'])if(Object.hasOwn(row,k))patch[k]=next.date;}
    if(changedMethod)copy('forma','pagamento','formaPagamento','metodoPagamento','paymentMethod');
    return {ok:true,record:row,patch};
  }
  root.AlicerceEdicaoChat=Object.freeze({start,snapshot,changes,plan});
})(typeof window!=="undefined"?window:globalThis);
