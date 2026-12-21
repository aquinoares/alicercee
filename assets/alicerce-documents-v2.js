/* Local Brazilian document parser for Tesseract OCR. Pure functions; no storage or network. */
(function(root){
  'use strict';
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
  const brl=/(?:R\$\s*)?(?<![\d.,])(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}(?![\d.,])/gi;
  function money(s){
    const a=[...String(s||'').matchAll(brl)].map(m=>Math.round(Number(m[0].replace(/R\$\s*/i,'').replace(/\./g,'').replace(',','.'))*100)).filter(n=>Number.isSafeInteger(n)&&n>0&&n<=100000000);
    return [...new Set(a)];
  }
  function dates(s){
    const found=[];
    for(const m of String(s||'').matchAll(/\b(\d{1,2})\s*[\/.-]\s*(\d{1,2})\s*[\/.-]\s*(20\d{2})\b/g)){
      const iso=m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'),d=new Date(iso+'T00:00:00Z');
      if(Number.isFinite(+d)&&d.toISOString().slice(0,10)===iso)found.push(iso);
    }
    return [...new Set(found)];
  }
  function unique(a){const u=[...new Set(a)];return {value:u.length===1?u[0]:null,conflict:u.length>1};}
  function labeled(lines,rx,extract,exclude){
    const candidates=[];
    for(let i=0;i<lines.length;i++){
      const line=lines[i],n=norm(line),m=n.match(rx);
      if(!m||exclude&&exclude.test(n))continue;
      // Match exact label or remainder of the same line, or a standalone value in the next line.
      const tail=n.slice(m.index+m[0].length);
      let values=extract(tail);
      const next=lines[i+1]||'';
      if(!values.length&&/^[\s:()r$.-]*$/.test(tail)&&/^\s*(?:R\$\s*)?[\d.,\/-]+\s*$/i.test(next))values=extract(next);
      // A transaction timestamp can be wrapped to the line below its label.
      if(!values.length&&extract===dates&&/^[\s:()r$.-]*$/.test(tail)&&/^\s*\d{1,2}\s*[\/.-]\s*\d{1,2}\s*[\/.-]\s*20\d{2}(?:\s+(?:as|às)?\s*\d{1,2}:\d{2}(?::\d{2})?)?\s*$/i.test(next))values=dates(next);
      candidates.push(...values);
    }
    return unique(candidates);
  }
  const providers=['neoenergia','enel','equatorial','cpfl','cemig','energisa','light','edp','copel','celesc','celpe','sabesp','compesa','sanepar','cedae'];
  const excluded=/tribut|impost|icms|pis\b|cofins|troco|desconto|subtotal|quantidade|unitario|tarifa|multa|juros|limite/;
  function pixProfileDirection(lines,profileName){
    const name=norm(profileName);
    if(!/^[a-z]{2,}(?:[ '-][a-z]+)*$/.test(name))return 'unknown';
    function party(label){
      const labels=lines.map(norm);
      const indices=labels.flatMap((line,i)=>label.test(line)?[i]:[]);
      if(indices.length!==1)return '';
      const i=indices[0],line=labels[i],value=line.replace(label,'').trim()||labels[i+1]||'';
      return /^[a-z]{2,}(?:[ '-][a-z]+)+$/.test(value)?value:'';
    }
    const sender=party(/^(?:de|pagador|origem)(?:\s*:\s*|$)/);
    const recipient=party(/^(?:para|recebedor|destinatario|favorecido)(?:\s*:\s*|$)/);
    if(!sender||!recipient)return 'unknown';
    const matches=partyName=>partyName===name||partyName.startsWith(name+' ');
    return matches(sender)===matches(recipient)?'unknown':matches(sender)?'out':'in';
  }
  function parse(raw,profileName){
    const lines=String(raw||'').slice(0,30000).replace(/\r/g,'').split('\n').map(x=>x.trim()).filter(Boolean);
    const n=norm(lines.join(' '));if(n.length<20)return null;
    const fiscal=/nota fiscal|\bnfc\s*[-–]?\s*e\b|danfe|cupom fiscal|documento auxiliar/.test(n);
    const energy=/energia eletrica|fatura de energia|\bkwh\b|neoenergia|enel|cpfl|cemig|energisa|equatorial|celpe|copel|celesc/.test(n);
    const water=/fatura de agua|conta de agua|sabesp|compesa|sanepar|cedae/.test(n);
    const utility=(energy||water)&&/vencimento|a pagar|competencia|referencia/.test(n);
    const pix=/\bpix\b/.test(n)&&/comprovante|transferencia|pix enviado|pix recebido|end to end/.test(n)&&!fiscal;
    const debit=/\bdebito\b/.test(n)&&/comprovante|compra|transacao|cartao|via cliente|via do cliente|venda/.test(n)&&!fiscal&&!pix&&!utility&&!/\b(?:credito|credit card)\b/.test(n);
    const kind=pix?'pix':utility?'bill':fiscal?'receipt':debit?'debit':null;
    if(!kind)return null;
    // Repair spacing only within cents and full numeric dates, never infer missing digits.
    for(let i=0;i<lines.length;i++){
      lines[i]=lines[i].replace(/(\d),\s+(\d{2})(?!\d)/g,'$1,$2')
        .replace(/\b(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(20\d{2})\b/g,'$1/$2/$3');
    }
    let total,when,paid={value:null,conflict:false},merchant='',direction='unknown',state='unknown',method='';
    const unconfirmed=/agendad|pendente|em processamento|nao (?:realizad|aprovad|autorizad|concluid|efetivad)|cancelad|recusad|negad|falh[ao]|estornad/;
    const completed=/concluid|efetivad|realizad[oa]\s+(?:em|com sucesso)|sucesso|aprovad[oa]|autorizad[oa]|pagamento realizado/;
    // Permit only harmless OCR glyphs in front of an explicit transaction-date label.
    const transactionDate=/^(?:(?:[o0@©●•✓✔]|\(o\))\s+)?(?:data(?:\s+d[ao]\s+(?:pix|pagamento|transferencia|transacao|compra|venda|operacao))?|realizad[oa]\s+em|pago\s+em|autorizad[oa]\s+em|emissao)\s*[:\-]?\s*/;
    if(kind==='pix'){
      total=labeled(lines,/^(?:valor\s+(?:d[oa]\s+(?:pix|pagamento|transferencia|transacao)|enviado|transferido|recebido|pago)|total\s+(?:enviado|transferido|recebido|pago)|valor|total)\s*[:\-]?\s*/,money,excluded);
      const headerAmounts=lines.flatMap((line,i)=>{
        if(!/^comprovante (?:de )?pix(?: enviado| recebido)?$/i.test(norm(line)))return [];
        const next=lines[i+1]||'';
        return /^R\$\s*(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}$/i.test(next)?money(next):[];
      });
      if(!total.conflict)total=unique([...headerAmounts,...(total.value===null?[]:[total.value])]);
      when=labeled(lines,transactionDate,dates);
      const incoming=/pix recebido|voce recebeu|transferencia recebida|valor recebido/.test(n),outgoing=/pix enviado|voce enviou|transferencia enviada|valor enviado|valor transferido|pix realizado/.test(n);
      direction=incoming===outgoing?'unknown':incoming?'in':'out';
      const byProfile=pixProfileDirection(lines,profileName);
      if(byProfile!=='unknown')direction=(incoming||outgoing)&&direction!==byProfile?'unknown':byProfile;
      state=unconfirmed.test(n)?'unconfirmed':completed.test(n)?'completed':'unknown';
      method='pix';
      // Do not expose account numbers, CPF, personal payee names or transaction IDs in OCR chat.
    }else if(kind==='debit'){
      total=labeled(lines,/^(?:valor\s+(?:total|pago|d[ao]\s+(?:compra|venda|transacao|pagamento))|total\s*(?:pago|da compra|da venda)?|valor)\s*[:\-]?\s*/,money,excluded);
      if(!total.value&&!total.conflict){
        // Typical card slips have the amount on its own line directly after the debit heading.
        const candidates=lines.flatMap((line,j)=>/^\s*(?:compra(?:\s+n[oa])?\s+|cartao\s+de\s+)?debito\s*$/i.test(norm(line))&&/^\s*R\$\s*\d[\d.]*,\d{2}\s*$/i.test(lines[j+1]||'')?money(lines[j+1]):[]);
        total=unique(candidates);
      }
      when=labeled(lines,transactionDate,dates);
      if(!when.value&&!when.conflict)when=unique(lines.flatMap(dates));
      const names=[];
      for(let j=0;j<lines.length;j++){
        const match=lines[j].match(/^\s*(?:estabelecimento|nome fantasia|loja|comerciante)\s*[:\-]\s*(.*)$/i);
        if(!match)continue;
        const candidate=(match[1]||lines[j+1]||'').trim();
        if(candidate.length>=2&&candidate.length<=80&&!/cpf|cnpj|cartao|endereco|agencia|conta\s|@|\d{5,}/i.test(norm(candidate)))names.push(candidate);
      }
      merchant=unique(names).value||'';
      direction='out';method='debito';
      state=unconfirmed.test(n)?'unconfirmed':completed.test(n)?'completed':'unknown';
    }else if(kind==='bill'){
      total=labeled(lines,/\b(?:total\s*(?:a\s*)?pagar|valor\s*(?:total|a\s*pagar|da\s*fatura)|total\s*da\s*fatura|total\s*geral)\s*[:\-]?\s*/,money,excluded);
      when=labeled(lines,/\b(?:data\s*de\s*)?vencimento\s*[:\-]?\s*/,dates);
      merchant=providers.find(p=>new RegExp('\\b'+p+'\\b').test(n))||'';
    }else{
      total=labeled(lines,/\b(?:valor\s*total(?:\s*da\s*nota)?|total\s*a\s*pagar|valor\s*a\s*pagar|total\s*r\$|^total(?=\s*(?:$|[:(\d-]|r\s*\$))|^vlr\.?\s*total\b)\s*[:\-]?\s*/,money,excluded);
      paid=labeled(lines,/\b(?:valor\s*pago|total\s*pago|valor\s*recebido)\s*[:\-]?\s*/,money,excluded);
      when=labeled(lines,/\b(?:data\s*(?:da\s*compra|de\s*emissao)?|emissao|emitid[oa]\s*em)\s*[:\-]?\s*/,dates);
      if(!when.value&&!when.conflict)when=unique(lines.flatMap(dates));
      const candidate=lines.slice(0,8).find(l=>/super\s*[mn]ercad|mercado|atacadao|assai|padaria/i.test(norm(l))&&!/cnpj|cpf|endereco|rua|avenida|nota fiscal|danfe|cupom|documento auxiliar|chave|protocolo/.test(norm(l))&&!/\d{4,}/.test(l)&&l.length<=80);
      merchant=candidate||'';
      if(/\b(?:cartao\s+de\s+debito|cartao\s+debito|debito)\b/.test(n)&&!/\bcredito\b/.test(n)){
        method='debito';
        state=unconfirmed.test(n)?'unconfirmed':paid.value&&total.value===paid.value&&!paid.conflict&&!total.conflict||completed.test(n)?'completed':'unknown';
      }
    }
    const conflict=total.conflict||paid.conflict||!!(total.value&&paid.value&&total.value!==paid.value);
    const food=(kind==='receipt'||kind==='debit')&&merchant&&/mercado|atacad|assai|padaria/i.test(norm(merchant))?(/padaria/i.test(merchant)?'padaria':'mercado'):'';
    const barberPix=kind==='pix'&&lines.some(l=>/^identificador\s*:\s*barbearia$/.test(norm(l)));
    return {kind,purpose:barberPix?'Barbearia':'',amountCents:conflict?null:total.value,paidCents:paid.value,date:when.conflict?'':when.value||'',dateConflict:when.conflict,conflict,merchant,category:food?'comida':kind==='bill'?'moradia':barberPix&&direction==='out'?'beleza':'',subcategory:food||(kind==='bill'?(water&&!energy?'agua':'energia'):barberPix&&direction==='out'?'barbearia':''),direction,state,method};
  }
  function validateReview(input,today){
    const x=input||{},amount=Number(x.amount),date=String(x.date||''),d=new Date(date+'T00:00:00Z');
    if(!Number.isFinite(amount)||amount<=0||amount>1000000)return 'Informe um valor válido.';
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date)return 'Confira a data do documento.';
    if(!['pago','pendente'].includes(x.status))return 'Informe se já foi pago ou está em aberto.';
    if(x.status==='pago'&&date>today)return 'Um pagamento realizado não pode ter data futura.';
    if(!String(x.description||'').trim()||String(x.description).length>120||String(x.merchant||'').length>100)return 'Informe uma descrição curta, sem dados do documento inteiro.';
    return '';
  }
  root.AlicerceDocumentsV2=Object.freeze({parse,validateReview});
})(typeof window!=='undefined'?window:globalThis);
