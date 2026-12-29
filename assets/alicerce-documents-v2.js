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
  // Apple Wallet card transactions may use a decimal point and a US-style timestamp.
  // Scope those formats to the recognizable wallet layout, not to arbitrary OCR.
  function walletAmount(text,allowWeakSymbol){
    const m=String(text||'').trim().match(/^r\s*([$s])\s*((?:\d{1,3}(?:[.,]\d{3})+|\d+)[.,]\d{2})$/i);
    if(!m||(m[1]!=='$'&&!allowWeakSymbol))return null;
    const raw=m[2],sep=raw.slice(-3,-2),whole=raw.slice(0,-3);
    if(!(sep===','?/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/:/^(?:\d+|\d{1,3}(?:,\d{3})+)$/).test(whole))return null;
    const cents=Number(whole.replace(/[.,]/g,''))*100+Number(raw.slice(-2));
    return Number.isSafeInteger(cents)&&cents>0&&cents<=100000000?cents:null;
  }
  function walletTimestamp(line){
    const m=String(line||'').trim().match(/^(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(20\d{2}|\d{2})(?:(?:\s*[,–-]\s*|\s+)(\d{1,2}):([0-5]\d)(?::[0-5]\d)?\s*([AP]\s*M)?)?$/i);
    if(!m)return null;
    const a=Number(m[1]),b=Number(m[2]),year=m[3].length===2?'20'+m[3]:m[3],period=(m[6]||'').replace(/\s/g,'').toUpperCase();
    // AM/PM provides the locale clue. Otherwise resolve only unambiguous dates.
    const month=period?a:a>12?b:b>12?a:a===b?a:0;
    const day=period?b:a>12?a:b>12?b:a===b?b:0;
    if(month<1||month>12||day<1||day>31)return null;
    const date=year+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0'),d=new Date(date+'T00:00:00Z');
    if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date)return null;
    let time='';
    if(m[4]){
      let h=Number(m[4]);
      if(period){if(h<1||h>12)return null;h=h%12+(period==='PM'?12:0);}
      else if(h>23)return null;
      time=String(h).padStart(2,'0')+':'+m[5];
    }
    return {date,time};
  }
  // A city/UF is a location, not a seller or a purchase purpose.
  const uf='AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO';
  const cityName="[\\p{L}][\\p{L} .’'-]{1,59}";
  const cityOnly=new RegExp('^('+cityName+')\\s*(?:,|\\s+-)\\s*('+uf+')$','iu');
  const citySuffix=new RegExp('^(.*?),\\s*('+cityName+')\\s*(?:,|\\s+-)\\s*('+uf+')$','iu');
  function splitLocation(value){
    const raw=String(value||'').trim(),single=raw.match(cityOnly),combined=single?null:raw.match(citySuffix);
    if(single)return {merchant:'',location:single[1].trim()+', '+single[2].toUpperCase()};
    if(combined)return {merchant:combined[1].trim(),location:combined[2].trim()+', '+combined[3].toUpperCase()};
    return {merchant:raw,location:''};
  }
  function walletMerchant(value){
    const merchant=splitLocation(value).merchant;
    return merchant.length>=2&&merchant.length<=100&&/[a-z]/i.test(norm(merchant))&&!/cpf|cnpj|cartao|endereco|agencia|conta\s|(?:estado|status|total|valor)\s*:|@|\d{5,}/i.test(norm(merchant))?merchant:'';
  }
  const walletLocation={test:v=>{const x=splitLocation(v);return !!x.location&&!x.merchant;}};
  function parseWallet(lines){
    const normalized=lines.map(norm);
    const cardIndex=normalized.findIndex(l=>/\b(?:mastercard|master\s*card|visa|elo|maestro)\b/.test(l)&&/\bdebito\b/.test(l)&&!/\bcredito\b/.test(l));
    const statusIndex=normalized.findIndex(l=>/^(?:estado|status)\s*:/.test(l));
    const totalIndex=normalized.findIndex(l=>/^total(?:\s*$|\s*[:\-]?\s*r\s*[$s]\s*\d)/.test(l));
    if(cardIndex<0||statusIndex<0||totalIndex<0||Math.abs(statusIndex-cardIndex)>3||totalIndex<=Math.max(cardIndex,statusIndex)||totalIndex-Math.min(cardIndex,statusIndex)>8)return null;
    const stamps=[];
    for(let i=Math.max(0,statusIndex-24);i<statusIndex;i++){
      const stamp=walletTimestamp(lines[i]+' '+(lines[i+1]||''))||walletTimestamp(lines[i]);
      if(stamp)stamps.push({...stamp,index:i});
    }
    const when=unique(stamps.map(s=>s.date)),stamp=when.value?stamps.find(s=>s.date===when.value):null;
    // OCR commonly puts the city and state on the next line. City alone is not a merchant.
    let merchant='',location='',headerIndex=-1;
    if(stamp){
      const i=stamp.index-1;
      if(walletLocation.test(lines[i]||'')){
        location=splitLocation(lines[i]).location;
        const previous=lines[i-1]||'';
        if(walletAmount(previous,true)!==null)headerIndex=i-1;
        const joined=previous.replace(/,\s*$/,'')+', '+lines[i];
        if(!walletLocation.test(previous)&&(/,\s*$/.test(previous)||/^MP\s*\*/i.test(previous)||walletAmount(lines[i-2],true)!==null)){
          merchant=walletMerchant(joined);headerIndex=i-2;
        }
      }else{merchant=walletMerchant(lines[i]);location=splitLocation(lines[i]).location;headerIndex=i-1;}
    }else{
      // If the timestamp is unreadable, retain the merchant only from the amount/header region.
      const start=Math.max(0,statusIndex-10);
      for(let i=start;i<statusIndex-1;i++){
        if(walletAmount(lines[i],true)===null)continue;
        const candidate=lines[i+1]||'';
        const next=lines[i+2]||'';
        const joined=walletLocation.test(next)&&!walletLocation.test(candidate)?candidate.replace(/,\s*$/,'')+', '+next:candidate;
        const parts=splitLocation(joined);
        if(/^MP\s*\*/i.test(candidate)||parts.location){merchant=walletMerchant(joined);location=parts.location;headerIndex=i;}
      }
    }
    const candidates=[];
    for(let i=totalIndex;i<Math.min(lines.length,totalIndex+5);i++){
      const match=lines[i].match(/^total\s*[:\-]?\s*(.*)$/i);
      if(!match)continue;
      const amount=walletAmount(match[1]||lines[i+1],false);
      if(amount!==null)candidates.push(amount);
    }
    if(headerIndex>=0){
      const strong=walletAmount(lines[headerIndex],false);
      const weak=walletAmount(lines[headerIndex],true);
      if(strong!==null)candidates.push(strong);
      else if(weak!==null&&candidates.length)candidates.push(weak);
    }
    const total=unique(candidates);
    const statuses=normalized.slice(Math.min(statusIndex,cardIndex),Math.min(lines.length,totalIndex+3)).filter(l=>/^(?:estado|status)\s*:/.test(l)).map(l=>l.replace(/^(?:estado|status)\s*:\s*/,''));
    const rejected=statuses.some(l=>/recus|negad|cancel|estorn|reembols|penden|processamento|falh|nao (?:aprovad|autorizad|concluid|efetivad)/.test(l));
    const state=rejected?'unconfirmed':statuses.length&&statuses.every(l=>/^(?:aprovad[oa]|autorizad[oa]|concluid[oa]|efetivad[oa])$/.test(l))?'completed':'unknown';
    return {kind:'debit',layout:'wallet',purpose:'',amountCents:total.value,paidCents:state==='completed'?total.value:null,date:when.value||'',time:stamp?.time||'',dateConflict:when.conflict,conflict:total.conflict,merchant,location,category:'',subcategory:'',direction:'out',state,method:'debito'};
  }
  // A credit statement is not a card purchase or proof of payment.
  function openInvoice(lines,reference){
    const n=norm(lines.join(' '));
    if(!/\bfatura (?:aberta|em aberto)\b/.test(n)||!/\bvencimento\b/.test(n)||!/\b(?:melhor dia (?:para |de )?compras?|adiantar|cartao|credito)\b/.test(n))return null;
    const now=reference||new Date().toLocaleDateString('sv-SE');
    function invoiceDate(text){
      const full=dates(text);if(full.length)return full;
      const m=String(text).match(/\b(\d{1,2})\s*\/\s*(\d{1,2})(?!\d|\s*\/)/);
      if(!m||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(now))return [];
      let year=Number(now.slice(0,4)),month=Number(m[2]),current=Number(now.slice(5,7));
      if(current===12&&month===1)year++;
      else if(current===1&&month===12)year--;
      return dates(m[1]+'/'+m[2]+'/'+year);
    }
    const clean=lines.map(l=>l.replace(/\badiantar\b/gi,'').replace(/(\d),\s+(\d{2})(?!\d)/g,'$1,$2').trim()).filter(Boolean);
    const total=labeled(clean,/\bfatura (?:aberta|em aberto)\s*[:\-]?\s*/,money);
    const due=labeled(clean,/\bvencimento\s*[:\-]?\s*/,invoiceDate);
    const best=labeled(clean,/\bmelhor dia (?:para |de )?compras?\s*[:\-]?\s*/,invoiceDate);
    const names=clean.flatMap(l=>{const m=l.match(/^cart[aã]o\s+(?:de cr[eé]dito\s+)?([\p{L}][\p{L} .-]{1,40})$/iu);return m?[m[1].trim()]:[];});
    return {kind:'bill',invoice:true,purpose:'Fatura de cartão',amountCents:total.value,paidCents:null,date:due.value||'',bestPurchaseDate:best.value||'',dateConflict:due.conflict,conflict:total.conflict,merchant:unique(names).value||'',category:'',subcategory:'',direction:'unknown',state:'open',method:''};
  }
  function parse(raw,profileName,reference){
    const lines=String(raw||'').slice(0,30000).replace(/\r/g,'').split('\n').map(x=>x.trim()).filter(Boolean);
    const n=norm(lines.join(' '));if(n.length<20)return null;
    const fiscal=/nota fiscal|\bnfc\s*[-–]?\s*e\b|danfe|cupom fiscal|documento auxiliar/.test(n);
    const energy=/energia eletrica|fatura de energia|\bkwh\b|neoenergia|enel|cpfl|cemig|energisa|equatorial|celpe|copel|celesc/.test(n);
    const water=/fatura de agua|conta de agua|sabesp|compesa|sanepar|cedae/.test(n);
    const utility=(energy||water)&&/vencimento|a pagar|competencia|referencia/.test(n);
    const pix=/\bpix\b/.test(n)&&/comprovante|transferencia|pix enviado|pix recebido|end to end/.test(n)&&!fiscal;
    const invoice=!fiscal&&!pix&&!utility?openInvoice(lines,reference):null;
    if(invoice)return invoice;
    const wallet=!fiscal&&!pix&&!utility?parseWallet(lines):null;
    if(wallet)return wallet;
    const debit=/\bdebito\b/.test(n)&&/comprovante|compra|transacao|cartao|via cliente|via do cliente|venda/.test(n)&&!fiscal&&!pix&&!utility&&!/\b(?:credito|credit card)\b/.test(n);
    const kind=pix?'pix':utility?'bill':fiscal?'receipt':debit?'debit':null;
    if(!kind)return null;
    // Repair spacing only within cents and full numeric dates, never infer missing digits.
    for(let i=0;i<lines.length;i++){
      lines[i]=lines[i].replace(/(\d),\s+(\d{2})(?!\d)/g,'$1,$2')
        .replace(/\b(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(20\d{2})\b/g,'$1/$2/$3');
    }
    let total,when,paid={value:null,conflict:false},merchant='',location='',direction='unknown',state='unknown',method='';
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
      const names=[],locations=[];
      for(let j=0;j<lines.length;j++){
        const match=lines[j].match(/^\s*(?:estabelecimento|nome fantasia|loja|comerciante)\s*[:\-]\s*(.*)$/i);
        if(!match){
          const explicit=lines[j].match(/^\s*(?:cidade|munic[ií]pio|localiza[cç][aã]o|local)\s*[:\-]\s*(.*)$/i);
          const place=splitLocation(explicit?(explicit[1]||lines[j+1]||''):lines[j]);
          if(place.location&&!place.merchant)locations.push(place.location);
          continue;
        }
        const candidate=(match[1]||lines[j+1]||'').trim(),parts=splitLocation(candidate);
        if(parts.location)locations.push(parts.location);
        const name=walletMerchant(parts.merchant);
        if(name)names.push(name);
      }
      merchant=unique(names).value||'';
      const places=new Map(locations.map(v=>[norm(v),v]));location=places.size===1?[...places.values()][0]:'';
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
      const candidate=lines.slice(0,8).find(l=>/super\s*[mn]ercad|mercado|atacadao|assai|padaria|comercio\s+de\s+generos\s+alimenticios/i.test(norm(l))&&!/cnpj|cpf|endereco|rua|avenida|nota fiscal|danfe|cupom|documento auxiliar|chave|protocolo/.test(norm(l))&&!/\d{4,}/.test(l)&&l.length<=80);
      merchant=candidate||'';
      if(/\b(?:cartao\s+de\s+debito|cartao\s+debito|debito)\b/.test(n)&&!/\bcredito\b/.test(n)){
        method='debito';
        state=unconfirmed.test(n)?'unconfirmed':paid.value&&total.value===paid.value&&!paid.conflict&&!total.conflict||completed.test(n)?'completed':'unknown';
      }
    }
    const conflict=total.conflict||paid.conflict||!!(total.value&&paid.value&&total.value!==paid.value);
    const food=(kind==='receipt'||kind==='debit')&&merchant&&!/\bmercado\s*(?:livre|pago)\b/.test(norm(merchant))&&/\b(?:supermercad\w*|mercad\w*|atacad\w*|assai|padaria|comercio de generos alimenticios)\b/.test(norm(merchant))?(/padaria/i.test(merchant)?'padaria':'mercado'):'';
    const barberPix=kind==='pix'&&lines.some(l=>/^identificador\s*:\s*barbearia$/.test(norm(l)));
    return {kind,purpose:barberPix?'Barbearia':'',amountCents:conflict?null:total.value,paidCents:paid.value,date:when.conflict?'':when.value||'',dateConflict:when.conflict,conflict,merchant,location,category:food?'comida':kind==='bill'?'moradia':barberPix&&direction==='out'?'beleza':'',subcategory:food||(kind==='bill'?(water&&!energy?'agua':'energia'):barberPix&&direction==='out'?'barbearia':''),direction,state,method};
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
  root.AlicerceDocumentsV2=Object.freeze({parse,validateReview,splitLocation});
})(typeof window!=='undefined'?window:globalThis);

