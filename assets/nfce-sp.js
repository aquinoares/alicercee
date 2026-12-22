// Shared by the authenticated Vercel function and the offline clipboard importer.
(function(root){
  'use strict';
  const portal='https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx';
  function validKey(k){
    if(!/^35\d{18}65\d{22}$/.test(k))return false;
    let sum=0;
    for(let i=42;i>=0;i--)sum+=Number(k[i])*(2+(42-i)%8);
    const remainder=sum%11;
    return (remainder<2?0:11-remainder)===Number(k[43]);
  }
  function link(raw){
    if(typeof raw!=='string'||raw.length>1500)return null;
    try{
      const u=new URL(raw.trim());
      if(u.protocol!=='https:'||!['www.nfce.fazenda.sp.gov.br','nfce.fazenda.sp.gov.br'].includes(u.host)||
        u.username||u.password||u.pathname.toLowerCase()!==new URL(portal).pathname.toLowerCase()||
        u.searchParams.size!==1)return null;
      const p=(u.searchParams.get('p')||'').trim(),key=p.slice(0,44);
      if(!validKey(key)||u.hash)return null;
      if(/^\d{44}\|(?:2\|1\|\d{1,6}\|[a-f0-9]{40}|3\|1)$/i.test(p)){
        return {key,url:portal+'?p='+p};
      }
      // DANFE QR v2 offline contingency: exact production format, not an authorization.
      const m=p.match(/^\d{44}\|2\|1\|(\d{2})\|(\d{1,13}\.\d{2})\|([a-f0-9]{56})\|([1-9]\d{0,5})\|([a-f0-9]{40})$/i);
      if(!m||key[34]!=='9')return null;
      const date='20'+key.slice(2,4)+'-'+key.slice(4,6)+'-'+m[1];
      const parsed=new Date(date+'T00:00:00Z');
      const amountCents=Number(m[2].replace('.',''));
      if(!Number.isFinite(+parsed)||parsed.toISOString().slice(0,10)!==date||!Number.isSafeInteger(amountCents)||amountCents<=0||amountCents>100000000)return null;
      return {key,url:portal+'?p='+p,offline:true,date,amountCents};
    }catch{return null}
  }
  function plain(html){
    const entities={nbsp:' ',amp:'&',oacute:'ó',atilde:'ã',aacute:'á',ccedil:'ç',eacute:'é'};
    return html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
      .replace(/<\s*(?:tr|br|div|li|p|h[1-6])\b[^>]*>/gi,'\n')
      .replace(/<[^>]{1,4096}>/g,' ')
      .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(_,e)=>e[0]==='#'?String.fromCharCode(parseInt(e.slice(1).replace(/^x/i,'0x'))):entities[e.toLowerCase()]||' ');
  }
  function number(s){return Number(s.replace(/\./g,'').replace(',','.'))}
  function parse(raw,expected=''){
    if(typeof raw!=='string'||raw.length>450000)return null;
    const text=raw.replace(/\r/g,'\n').replace(/[\t \u00a0]+/g,' ').replace(/ *\n+ */g,'\n').trim();
    if(/nota (?:fiscal )?cancelada|NFC-?e cancelada|sem valor fiscal|ambiente de homologa/i.test(text))return null;
    const key=(text.match(/\b35\d{2}(?:\s*\d{4}){10}\b/)?.[0]||'').replace(/\s/g,'');
    if((expected&&key!==expected)||(key&&!validKey(key)))return null;
    const header=text.match(/([^\n]{2,130})\s+CNPJ\s*:\s*([\d.\/-]{14,18})/i);
    if(!header||/cpf|consumidor\s*:|@|\d{11}/i.test(header[1]))return null;
    const cnpj=header[2].replace(/\D/g,'');
    if(cnpj.length!==14||key&&cnpj!==key.slice(6,20))return null;
    const totals=[...text.matchAll(/Valor\s+a\s+pagar\s*(?:R\$)?\s*:?\s*(?:R\$)?\s*([\d.]+,\d{2})\b/gi)];
    if(totals.length!==1)return null;
    const amountCents=Math.round(number(totals[0][1])*100);
    if(!Number.isSafeInteger(amountCents)||amountCents<=0||amountCents>100000000)return null;
    const dt=text.match(/Emiss[aã]o\s*:\s*(\d{2})\/(\d{2})\/(20\d{2})/i);
    let date=dt?dt[3]+'-'+dt[2]+'-'+dt[1]:'';
    if(date&&(!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||key&&dt[3].slice(2)+dt[2]!==key.slice(2,6)))date='';
    const count=Number(text.match(/Qtd(?:e)?\.?\s*total\s+de\s+itens\s*:?\s*(\d+)/i)?.[1]||0);
    const items=[];
    const rows=text.split(/\(\s*C[oó]digo\s*:/i);
    for(let i=1;i<rows.length;i++){
      const name=rows[i-1].trim().split('\n').pop().trim();
      const m=rows[i].slice(0,550).match(/^\s*([\w.-]{1,48})\s*\)\s*Qtde?\.?\s*:\s*([\d.,]+)\s*UN\s*:\s*([a-z]{1,6})\d*\s*Vl\.?\s*Unit\.?\s*:\s*([\d.]+,\d{1,10})\s*Vl\.?\s*Total\s*:?\s*([\d.]+,\d{2})\b/i);
      if(!m||!name||name.length>120||/cpf|cnpj|chave de acesso|@|\d{11}/i.test(name))continue;
      const quantity=number(m[2]),unitPrice=number(m[4]),total=number(m[5]);
      if(!(quantity>0&&unitPrice>0&&total>0&&Math.abs(quantity*unitPrice-total)<0.021))continue;
      items.push({name,code:m[1],quantity,unit:m[3].toUpperCase(),unitPrice,total});
    }
    const sum=items.reduce((s,it)=>s+Math.round(it.total*100),0);
    const discount=Math.round(number(text.match(/Descontos?\s*(?:R\$)?\s*:?\s*([\d.]+,\d{2})/i)?.[1]||'0')*100);
    const complete=items.length>0&&items.length<=200&&items.length===rows.length-1&&(!count||count===items.length)&&sum-discount===amountCents;
    return {merchant:header[1].trim().slice(0,100),date,amountCents,items:complete?items:[],key,discount:complete?discount:0};
  }
  // Mobile DANFE: the right-hand total can precede the quantity in OCR reading order.
  function screenshot(raw){
    if(!/documento auxiliar da nota fiscal de consumidor|NFC-?e/i.test(raw)||!/C[oó]digo\s*:/i.test(raw))return null;
    const note=parse(raw);
    if(!note||note.items.length)return note;
    const text=raw.replace(/\r/g,'').replace(/[ \t]+/g,' ').replace(/ *\n+ */g,'\n');
    const rows=text.split(/\(\s*C[oó]digo\s*:/i);
    const listed=Number(text.match(/Qtd(?:e)?\.?\s*total\s+de\s+itens\s*:?\s*(\d+)/i)?.[1]||0);
    if(rows.length>201||(listed&&listed!==rows.length-1))return note;
    const items=[];
    for(let i=1;i<rows.length;i++){
      const name=rows[i-1].trim().split('\n').pop().replace(/\s+V[Il1]\.\s*Total$/i,'').trim();
      const line=rows[i].slice(0,360).match(/^\s*([\w.-]{1,48})\s*\)\s*(?:V[Il1]\.\s*Total\s*)?(\d[\d.]*,\d{2})?\s*(Qtde?[^\n]*)/i);
      if(!line||!name||name.length>120||/cpf|cnpj|chave de acesso|@|\d{11}/i.test(name))return note;
      const [,code,before,qtyLine]=line;
      const found=qtyLine.match(/^Qtde?\.?\s*:\s*(\d+(?:,\d+)?)\s*["—-]?\s*UN\s*:\s*(UN|KG|LT|PC|CX|PCT|L)[O0\d]*\s*V[Il1]\.\s*Unit\.?\s*:\s*([\d.]+,\d{1,10})(?:\s+([\d.]+,\d{2}))?\s*$/i);
      if(!found){
        // A covered row can only suggest a repeat of an already verified single unit.
        const visible=qtyLine.match(/\s(\d+,\d{2})\s*$/);
        const repeat=items.find(it=>!it.suggested&&it.name===name&&it.code===code&&it.unit==='UN'&&it.quantity===1);
        if(!repeat||!visible||before||number(visible[1])!==repeat.total||/Qtde?\.?\s*:\s*\d/i.test(qtyLine))return note;
        items.push({...repeat,suggested:true});
        continue;
      }
      if(!!before===!!found[4])return note;
      const quantity=number(found[1]),unitPrice=number(found[3]),total=number(before||found[4]);
      if(!(quantity>0&&unitPrice>0&&total>0&&Math.abs(quantity*unitPrice-total)<0.021))return note;
      items.push({name,code,quantity,unit:found[2].toUpperCase(),unitPrice,total});
    }
    if(items.reduce((sum,it)=>sum+Math.round(it.total*100),0)===note.amountCents)note.items=items;
    return note;
  }
  function matchesOffline(note,qr){
    return !qr?.offline||!!note&&note.key===qr.key&&note.amountCents===qr.amountCents&&(!note.date||note.date===qr.date);
  }
  // Local fallback: use only explicitly encoded fields. Do not infer/store payment
  // type, merchant, products or authorization from a structurally valid QR.
  function offlineNote(qr,doc,items=[]){
    qr=qr?.url?link(qr.url):null;
    if(!qr?.offline)return null;
    const receipt=doc?.kind==='receipt'?doc:null;
    const amountConflict=!!(receipt?.conflict||(receipt?.amountCents!=null&&receipt.amountCents!==qr.amountCents));
    const dateConflict=!!(receipt?.dateConflict||(receipt?.date&&receipt.date!==qr.date));
    const safeItems=!amountConflict&&!dateConflict&&Array.isArray(items)&&items.length<=200&&items.every(it=>it?.name&&it.unit&&Number.isFinite(it.quantity)&&it.quantity>0&&Number.isFinite(it.unitPrice)&&it.unitPrice>0&&Number.isFinite(it.total)&&it.total>0&&Math.abs(it.quantity*it.unitPrice-it.total)<.021)&&items.reduce((n,it)=>n+Math.round(it.total*100),0)===qr.amountCents?items:[];
    return {key:qr.key,amountCents:amountConflict?null:qr.amountCents,date:dateConflict?'':qr.date,merchant:amountConflict||dateConflict?'':receipt?.merchant||'',items:safeItems,discount:0,paper:true,localQr:true,conflict:amountConflict||dateConflict};
  }
  function rejected(text){
    return /the requested url was rejected|<title>\s*request rejected\s*<\/title>/i.test(text);
  }
  root.AlicerceNfceSP=Object.freeze({link,parse,plain,screenshot,rejected,matchesOffline,offlineNote});
})(globalThis);
