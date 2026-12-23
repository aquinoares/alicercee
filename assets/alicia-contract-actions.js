/* Conversational and manual registration of fixed contracts. No payment is invented. */
(function(root){
  'use strict';
  const fold=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const norm=v=>fold(v).replace(/[^a-z0-9]+/g,' ').trim();
  const clean=v=>String(v||'').replace(/\s+/g,' ').replace(/^[\s,.;:!?-]+|[\s,.;:!?-]+$/g,'').trim().slice(0,140);
  const positive=n=>Number.isSafeInteger(n)&&n>0&&n<=1000000000;
  const date=(core,v)=>typeof v==='string'&&v.length===10&&core?.date(v)===v;
  const own=(store,r)=>r&&(!r.userId||String(r.userId)===String(store.userId));
  const kinds=['financing','consortium','insurance'];
  const isKind=k=>kinds.includes(k);
  const moneyPattern='(?:R\\$\\s*)?([\\d][\\d.,]*)(?:\\s+(milhao|milhoes|mil))?(?:\\s+reais?)?';
  function money(raw,h){
    const n=fold(raw).replace(/^(?:r\$\s*)/,'').replace(/\s+reais?$/,'').trim();
    const m=n.match(/^([\d][\d.,]*)(?:\s+(milhao|milhoes|mil))?$/);
    if(m){
      const x=m[1].replace(/[.,]$/,'');
      if(!/^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$|^\d+\.\d{1,2}$/.test(x))return null;
      const value=x.includes(',')?Number(x.replace(/\./g,'').replace(',','.')):/^\d{1,3}(?:\.\d{3})+$/.test(x)?Number(x.replace(/\./g,'')):Number(x);
      const c=Math.round(value*(m[2]==='mil'?1000:m[2]?1000000:1)*100);
      return positive(c)?c:null;
    }
    const val=h.numberWords?.(n);
    const c=val!=null?Math.round(val*100):null;
    return positive(c)?c:null;
  }
  function labeled(raw,label,h){
    const m=fold(raw).match(new RegExp('(?:'+label+')(?:\\s+(?:de|e|no valor de))?\\s*[:=]?\\s*'+moneyPattern,'i'));
    return m?money(m[1]+(m[2]?' '+m[2]:''),h):null;
  }
  function due(text,h){
    const value=h.parseDate?.(text);
    if(value)return value;
    const m=fold(text).match(/^(?:no )?(?:dia )?(\d{1,2})$/)||fold(text).match(/\bdia\s+(\d{1,2})(?![\d/])\b/);
    if(!m)return '';
    const day=Number(m[1]),base=h.today();
    if(day<1||day>31)return '';
    const [y,mo]=base.split('-').map(Number);
    for(let i=0;i<2;i++){
      const d=new Date(Date.UTC(y,mo-1+i,1)).toISOString().slice(0,7)+'-'+String(day).padStart(2,'0');
      if(d>=base&&date(h.core,d))return d;
    }
    return '';
  }
  function tail(raw,label){
    const m=fold(raw).match(new RegExp('(?:'+label+')\\s*[:=]?\\s*','i'));
    if(!m)return '';
    return clean(raw.slice(m.index+m[0].length).split(/[,;]|\b(?:em \d+|com vencimento|vencimento|vence|primeira parcela|próxima parcela|valor financiado|valor da carta|prêmio total|premio total|valor do seguro|início|inicio|fim|vigência|vigencia|paguei|já pagas|parcelas de|a vista|à vista|no cartão|no cartao)\b/i)[0]);
  }
  function fieldDate(raw,label,h,upcoming){
    const m=fold(raw).match(new RegExp('(?:'+label+')\\s*[:=]?\\s*','i'));
    if(!m)return '';
    const part=raw.slice(m.index+m[0].length).split(/[,;]|\b(?:fim|termina|inicio|início|começa|com vencimento|vencimento|próxima parcela|primeira parcela|paguei|pagamento|compra)\b/i)[0];
    return upcoming?due(part,h):h.parseDate?.(part)||'';
  }
  const count=(value,max)=>Number.isInteger(value)&&value>=1&&value<=max;
  function mode(raw){
    const n=norm(raw);
    if(/\b(?:cartao|credito)\b/.test(n)&&!/\b(?:sem cartao|cartao de debito|debito)\b/.test(n))return 'cartao';
    if(/\b(?:em aberto|a pagar|nao paguei|pendente)\b/.test(n)&&/\b(?:a vista|uma vez|1 parcela)\b/.test(n))return 'parcelado';
    if(/\b(?:ja pago|ja paguei|paguei|quitado|quitada)\b/.test(n)&&/\b(?:a vista|integral|tudo)\b/.test(n))return 'a_vista';
    if(/\b(?:boleto|sem cartao)\b/.test(n)&&!/\b(?:ja pago|ja paguei|quitado|quitada)\b/.test(n))return 'parcelado';
    return '';
  }
  function infer(raw,h){
    const original=String(raw||'').trim().slice(0,1600).replace(/^(?:al[ií]cia[\s,:]+)?(?:eu\s+)?/i,'');
    const n=norm(original);
    if(!n||/\?$/.test(String(raw).trim())||/^(?:quanto|qual|quais|quando|como|onde|quem|por que|me mostra|me diz|se|nao|vou|pretendo|quero saber|paguei|quitei|recebi)\b/.test(n))return null;
    const command=/^(?:anote|anota|registre|registra|registrar|cadastre|cadastra|cadastrar|adicione|adiciona|adicionar|lance|lanca|lancar)(?: que)?\s+/.test(n);
    const q=n.replace(/^(?:anote|anota|registre|registra|registrar|cadastre|cadastra|cadastrar|adicione|adiciona|adicionar|lance|lanca|lancar)(?: que)?\s+/,'');
    let kind='';
    if(/^financiei\b|^comprei\b.*\bfinanciad[oa]\b|^comprei\b.*\bfinanciamento\b|^(?:fiz|contratei|assinei|fechei) (?:um |o )?financiamento\b/.test(q)||command&&/^(?:um |novo )?financiamento\b/.test(q))kind='financing';
    else if(/^(?:entrei|aderi|fiz|contratei|assinei|fechei|comprei)\b.*\bconsorcio\b/.test(q)||command&&/^(?:um |novo )?consorcio\b/.test(q))kind='consortium';
    else if(/^(?:contratei|fiz|fechei|assinei|comprei) (?:um |o )?seguro\b/.test(q)||command&&/^(?:um |novo )?seguro\b/.test(q))kind='insurance';
    else if(/^renovei (?:o |um )?seguro\b/.test(q))return {kind:'contractUnsupported',reason:'renewal'};
    if(!kind)return null;
    if(/\b(?:ainda nao|nao contratei|nao assinei|estou pensando|vou contratar|simulacao)\b/.test(q))return null;
    if(/\b(?:parcelas? variaveis|reajuste mensal|valor variavel|parcela balao|parcelas? diferentes)\b/.test(q))return {kind:'contractUnsupported',reason:'variable'};
    if(kind==='insurance'&&/\b(?:seguro de vida|seguro residencial|seguro saude|seguro viagem|seguro desemprego|seguro prestamista|seguro de celular|seguro empresarial|seguro de casa|seguro habitacional)\b/.test(q))return {kind:'contractUnsupported',reason:'nonvehicle'};
    const d={kind,asset:'',provider:'',principalCents:null,installmentCents:null,installments:null,paidCount:null,nextDue:'',startDate:'',endDate:'',paymentMode:'',paymentDate:'',purchaseDate:'',cardId:'',cardName:'',method:''};
    const total=fold(original).match(/\b(?:em\s+|total de\s+)?(\d{1,4})\s*(?:parcelas?|vezes|x)(?!\s+(?:ja\s+)?pagas?\b)\b/);
    if(total&&count(Number(total[1]),kind==='insurance'?120:1200))d.installments=Number(total[1]);
    const paid=fold(original).match(/\b(?:ja paguei|paguei|ja foram pagas)\s+(\d{1,4})\s*parcelas?\b|\b(\d{1,4})\s*parcelas?\s*(?:ja\s+)?pagas?\b/);
    if(paid)d.paidCount=Number(paid[1]||paid[2]);
    if(/\b(?:nenhuma parcela paga|zero parcelas pagas|nao paguei nenhuma|primeira parcela ainda|nenhuma paga)\b/.test(q))d.paidCount=0;
    if(kind==='financing'){
      d.asset=tail(original,'bem financiado|(?:financiei|comprei)(?:\\s+(?:uma|um|o|a)\\b)?')||'';
      d.asset=clean(d.asset.split(/\b(?:por|de r\$|pelo banco|pela|com o banco|no banco|financiad[oa]|em financiamento)\b/i)[0]);
      d.provider=tail(original,'instituicao(?: financeira)?|(?:pelo|no|com o) banco|banco')||'';
      d.principalCents=labeled(original,'valor financiado|principal financiado',h);
      if(!d.principalCents&&/^financiei\b/.test(q))d.principalCents=labeled(original,'\\bpor',h);
    }else if(kind==='consortium'){
      d.provider=tail(original,'administradora|(?:pela|na) administradora')||'';
      d.principalCents=labeled(original,'valor da carta|carta de credito|valor do credito',h);
    }else{
      d.asset=tail(original,'veiculo|seguro(?:\\s+(?:do|da|de|para o|para a))?')||'';
      d.asset=clean(d.asset.split(/\b(?:por|pela seguradora|com a seguradora|na seguradora)\b/i)[0]);
      d.provider=tail(original,'seguradora')||'';
      d.principalCents=labeled(original,'premio total|valor total do seguro|valor do seguro',h);
      d.paymentMode=mode(original);
      if(d.paymentMode==='a_vista'){d.installments=1;d.paidCount=0;}
      d.startDate=fieldDate(original,'inicio(?: da vigencia)?|vigencia de|comeca(?: em)?',h,false);
      d.endDate=fieldDate(original,'fim(?: da vigencia)?|termina(?: em)?|vigencia ate',h,false);
      d.paymentDate=fieldDate(original,'data do pagamento|paguei em',h,false);
      d.purchaseDate=fieldDate(original,'data da compra|comprei em',h,false);
      if(/\bpix\b/.test(q))d.method='pix';else if(/\bdebito\b/.test(q))d.method='debito';else if(/\bem dinheiro\b/.test(q))d.method='dinheiro';
    }
    d.nextDue=fieldDate(original,'primeir[ao] vencimento|proxim[ao] vencimento|proxima parcela|primeira parcela|vencimento|vence',h,true);
    // An amount following "parcelas de" is a monthly obligation, never the financed principal.
    if(kind!=='insurance')d.installmentCents=labeled(original,'valor da parcela|parcela de|parcelas de|vezes de|\\d+\\s*x de',h);
    if(!/[a-zÀ-ÿ]/.test(d.asset)||/^(?:seguro|financiamento|veiculo|carro|moto)\s+de\s+$/i.test(d.asset))d.asset='';
    if(!/[a-zÀ-ÿ]/.test(d.provider))d.provider='';
    if(d.paymentDate>h.today())d.paymentDate='';if(d.purchaseDate>h.today())d.purchaseDate='';
    return d;
  }
  function next(d){
    const ins=d.kind==='insurance';
    if(d.kind!=='consortium'&&!d.asset)return 'asset';
    if(!d.provider)return 'provider';
    if(!positive(d.principalCents))return 'principalCents';
    if(ins){
      if(!d.startDate)return 'startDate';
      if(!d.endDate||d.endDate<=d.startDate)return 'endDate';
      if(!['a_vista','parcelado','cartao'].includes(d.paymentMode))return 'paymentMode';
      if(d.paymentMode==='a_vista')return !d.paymentDate?'paymentDate':'confirm';
      if(d.paymentMode==='cartao'&&!d.cardId)return 'cardId';
      if(d.paymentMode==='cartao'&&!d.purchaseDate)return 'purchaseDate';
    }else if(!positive(d.installmentCents))return 'installmentCents';
    if(!count(d.installments,ins?120:1200)||ins&&d.installments>d.principalCents)return 'installments';
    if(!Number.isInteger(d.paidCount)||d.paidCount<0||d.paidCount>=d.installments)return 'paidCount';
    if((!ins||d.paymentMode==='parcelado')&&!d.nextDue)return 'nextDue';
    return 'confirm';
  }
  function question(d,h){
    const field=next(d),ins=d.kind==='insurance';
    const options=h.cards?.()||[];
    if(field==='paidCount'&&d.paidCount===d.installments)return 'Todas as parcelas foram informadas como pagas. Não há obrigações em aberto para criar, e não vou inventar o histórico. Diga cancelar ou informe quantas já foram realmente pagas.';
    const map={
      asset:ins?'Qual veículo foi segurado?':'Qual foi o bem financiado?',
      provider:ins?'Qual é a seguradora?':d.kind==='consortium'?'Qual é a administradora do consórcio?':'Qual é o banco ou instituição financeira?',
      principalCents:ins?'Qual é o valor total do prêmio do seguro (o que você paga, não a cobertura)?':d.kind==='consortium'?'Qual é o valor da carta de crédito?':'Qual foi o valor realmente financiado, sem confundir com o preço do bem?',
      installmentCents:'Qual é o valor de cada parcela? Só consigo criar todas automaticamente se elas tiverem o mesmo valor.',
      installments:'Qual é o total de parcelas do contrato?',
      paidCount:'Quantas parcelas desse contrato já foram pagas? Responda 0 se nenhuma. Não vou recriar os pagamentos anteriores.',
      nextDue:'Qual é o próximo vencimento em aberto? Informe a data ou, por exemplo, dia 30.',
      startDate:'Qual é a data de início da cobertura? Informe a data completa.',
      endDate:'Qual é a data final da cobertura? Informe a data completa.',
      paymentMode:'Como o seguro foi contratado? Responda: já pago à vista, em aberto à vista, parcelado sem cartão ou cartão de crédito.',
      paymentDate:'Em qual data o seguro à vista foi realmente pago? Não confundo essa data com o início da vigência.',
      cardId:options.length?'Qual cartão de crédito? '+options.map(c=>c.nome||'Cartão').join(', ')+'.':'Nenhum cartão cadastrado nesta conta. Use o cadastro manual de seguro para vincular um cartão ou cancele.',
      purchaseDate:'Em qual data a compra foi efetivamente realizada no cartão?'
    };
    return map[field]||'Confira os dados.';
  }
  function reply(d,raw,h){
    const field=next(d),n=norm(raw);
    if(field==='asset'||field==='provider'){
      if(field==='asset'&&d.kind==='insurance'&&/^(?:vida|celular|casa|residencia|saude|viagem|empresa)$/.test(n))return;
      if(/[a-zÀ-ÿ]/.test(raw)&&!/[?]/.test(raw)&&!/^(?:sim|nao|confirmar|nao sei|nao lembro)$/.test(n))d[field]=clean(raw);
    }else if(field==='principalCents'||field==='installmentCents'){
      const m=money(raw,h);if(m!==null)d[field]=m;
    }else if(field==='installments'||field==='paidCount'){
      const m=n.match(/^(?:em |ja paguei |paguei )?(\d{1,4})(?: parcelas?| vezes| x| pagas| parcelas pagas)?$/);
      const value=m?Number(m[1]):/^(?:nenhuma|zero|nenhuma paga)$/.test(n)?0:h.numberWords?.(n);
      if(field==='installments'&&count(value,d.kind==='insurance'?120:1200))d.installments=value;
      if(field==='paidCount'&&Number.isInteger(value)&&value>=0&&value<=d.installments)d.paidCount=value;
    }else if(field==='nextDue'){
      const value=due(raw,h);if(date(h.core,value))d.nextDue=value;
    }else if(['startDate','endDate','paymentDate','purchaseDate'].includes(field)){
      const value=h.parseDate?.(raw);
      if(date(h.core,value)&&(!['paymentDate','purchaseDate'].includes(field)||value<=h.today())&&(field!=='endDate'||value>d.startDate))d[field]=value;
    }else if(field==='paymentMode'){
      const value=mode(raw);if(value){
        d.paymentMode=value;
        if(value==='a_vista'){d.installments=1;d.paidCount=0;}
        else if(/\b(?:a vista|uma vez|1 parcela)\b/.test(n)){d.installments=1;d.paidCount=0;}
      }
      if(/\bpix\b/.test(n))d.method='pix';else if(/\bdebito\b/.test(n))d.method='debito';else if(/\bem dinheiro\b/.test(n))d.method='dinheiro';
    }else if(field==='cardId'){
      const options=h.cards?.()||[];
      const exact=options.filter(c=>norm(c.nome)===n||norm(c.id)===n);
      if(exact.length===1){d.cardId=String(exact[0].id);d.cardName=exact[0].nome||'Cartão';}
    }
  }
  const displayDate=v=>v.split('-').reverse().join('/');
  function summary(d,h){
    const m=x=>h.formatMoney(x/100),ins=d.kind==='insurance';
    const label=ins?'Seguro de veículo':d.kind==='financing'?'Financiamento':'Consórcio';
    let lines=[label+(d.asset?' · '+d.asset:''),d.provider,(ins?'Prêmio total':d.kind==='financing'?'Valor financiado':'Carta de crédito')+': '+m(d.principalCents)];
    if(ins){
      lines.push('Vigência: '+displayDate(d.startDate)+' a '+displayDate(d.endDate));
      if(d.paymentMode==='a_vista')lines.push('Já pago em '+displayDate(d.paymentDate)+' · '+m(d.principalCents));
      else {
        const parts=h.core.allocateCents(d.principalCents,d.installments);
        if(!parts.length)return 'Confira o valor do seguro e a quantidade de parcelas.';
        const remaining=parts.slice(d.paidCount).reduce((a,b)=>a+b,0);
        lines.push(d.installments+' parcela(s) · '+d.paidCount+' já pagas informadas · '+m(remaining)+' em aberto');
        if(d.paymentMode==='cartao')lines.push('Cartão: '+d.cardName+' · compra '+displayDate(d.purchaseDate)+' · vencimentos calculados pela fatura');
        else lines.push('Próximo vencimento: '+displayDate(d.nextDue));
      }
    }else{
      lines.push(d.installments+' parcelas de '+m(d.installmentCents)+' · '+d.paidCount+' já pagas informadas','Restam '+(d.installments-d.paidCount)+' parcelas, total nominal de '+m(d.installmentCents*(d.installments-d.paidCount)),'Próximo vencimento: '+displayDate(d.nextDue));
    }
    lines.push('Não serão inventados pagamentos antigos nem quitadas outras dívidas. Confirma? Responda confirmar ou cancelar.');
    return lines.join('\n');
  }
  function duplicate(store,core,d){
    if(d.kind==='insurance')return (store.insurance||[]).some(r=>own(store,r)&&norm(r.veiculo)===norm(d.asset)&&norm(r.seguradora)===norm(d.provider)&&(r.inicioVigencia===d.startDate||r.situacao!=='encerrado'&&r.inicioVigencia<d.endDate&&r.fimVigencia>d.startDate));
    const fin=d.kind==='financing',rows=fin?store.financing:store.consortium;
    return (rows||[]).some(r=>own(store,r)&&r.situacao!=='encerrado'&&norm(fin?r.instituicao:r.administradora)===norm(d.provider)&&(!fin||norm(r.bem)===norm(d.asset))&&core.cents(fin?r.valorFinanciado:r.valorCarta)===d.principalCents&&Number(r.totalParcelas)===d.installments&&core.cents(r.valorParcela)===d.installmentCents);
  }
  function registerContract(store,core,d,uid,schedule){
    if(!core||!store.userId||!['financing','consortium'].includes(d.kind)||!clean(d.provider)||d.kind==='financing'&&!clean(d.asset)||!positive(d.principalCents)||!positive(d.installmentCents)||!count(d.installments,1200)||!Number.isInteger(d.paidCount)||d.paidCount<0||d.paidCount>=d.installments||!date(core,d.nextDue)||duplicate(store,core,d))return null;
    const fin=d.kind==='financing',collection=fin?store.financing:store.consortium;
    if(!Array.isArray(collection)||!Array.isArray(store.installments))return null;
    const id=uid(),userId=store.userId,label=fin?'Financiamento':'Consórcio',type=fin?'financiamento':'consorcio';
    const record={id,userId,...(fin?{bem:clean(d.asset),instituicao:clean(d.provider),valorFinanciado:d.principalCents/100}:{administradora:clean(d.provider),valorCarta:d.principalCents/100}),totalParcelas:d.installments,valorParcela:d.installmentCents/100,parcelaAtual:d.paidCount+1,parcelasPagasInformadas:d.paidCount,vencimento:d.nextDue,situacao:'ativo',parcelasGeradas:true};
    const rows=Array.from({length:d.installments-d.paidCount},(_,i)=>({id:uid(),userId,tipo:type,...(fin?{financingId:id}:{consortiumId:id}),descricao:label+': '+(fin?record.bem:record.administradora),valor:d.installmentCents/100,data:schedule(d.nextDue,i),parcelaAtual:d.paidCount+i+1,parcelas:d.installments,status:'pendente'}));
    if(rows.some(r=>!date(core,r.data)))return null;
    collection.push(record);store.installments.push(...rows);store.save();return record;
  }
  function registerPolicy(store,core,d,today,uid,schedule,cardSchedule,previous){
    if(!core||!store.userId||!clean(d.asset)||!clean(d.provider)||!positive(d.principalCents)||!date(core,d.startDate)||!date(core,d.endDate)||d.endDate<=d.startDate||!['a_vista','parcelado','cartao'].includes(d.paymentMode)||duplicate(store,core,d)||!Array.isArray(store.insurance)||!Array.isArray(store.movements)||!Array.isArray(store.installments))return null;
    if(previous&&(!store.insurance.includes(previous)||!own(store,previous)||previous.situacao==='encerrado'))return null;
    const credit=d.paymentMode==='cartao',paid=d.paymentMode==='a_vista',countActual=paid?1:d.installments,prior=paid?0:d.paidCount;
    if(!count(countActual,120)||!Number.isInteger(prior)||prior<0||prior>=countActual)return null;
    const parts=core.allocateCents(d.principalCents,countActual);
    if(!parts.length)return null;
    const card=credit&&(store.cards||[]).find(c=>own(store,c)&&String(c.id)===String(d.cardId));
    if(credit&&(!card||!Number.isInteger(Number(card.vencimento))||Number(card.vencimento)<1||Number(card.vencimento)>31||!Number.isInteger(Number(card.fechamento))||Number(card.fechamento)<1||Number(card.fechamento)>31||!date(core,d.purchaseDate)||d.purchaseDate>today))return null;
    if(paid&&(!date(core,d.paymentDate)||d.paymentDate>today))return null;
    if(!credit&&!paid&&!date(core,d.nextDue))return null;
    // Refuse a plausible existing payment or card charge rather than duplicate it.
    if(credit&&(store.installments||[]).some(r=>own(store,r)&&r.tipo==='cartao'&&String(r.cardId)===String(card.id)&&r.dataCompra===d.purchaseDate&&(norm(r.local||r.estabelecimento)===norm(d.provider)||parts.includes(core.cents(r.valor))||core.cents(r.valor)===d.principalCents)))return null;
    const id=uid(),userId=store.userId,p={id,userId,veiculo:clean(d.asset),seguradora:clean(d.provider),premioTotal:d.principalCents/100,totalParcelas:countActual,inicioVigencia:d.startDate,fimVigencia:d.endDate,pagamento:d.paymentMode,situacao:'ativo',valorParcela:parts[0]/100,parcelasRestantes:paid?0:countActual-prior,parcelaAtual:prior+1,parcelasPagasInformadas:prior,...(paid?{dataPagamento:d.paymentDate,formaPagamento:['pix','debito','dinheiro','transferencia'].includes(d.method)?d.method:''}:credit?{cardId:String(card.id),dataCompra:d.purchaseDate}:{proximoVencimento:d.nextDue}),...(previous?{previousPolicyId:previous.id}:{})};
    const rows=parts.slice(prior).map((amount,i)=>{
      const row={id:uid(),userId,insuranceId:id,categoria:'transporte',subcategoria:'seguro',estabelecimento:p.seguradora,descricao:'Seguro · '+p.veiculo,valor:amount/100,parcelaAtual:prior+i+1,parcelas:countActual,createdAt:new Date().toISOString(),status:paid?'pago':'pendente'};
      return credit?{...row,tipo:'cartao',compraId:'seguro-'+id,cardId:String(card.id),responsavel:'Eu',local:p.seguradora,dataCompra:d.purchaseDate,data:cardSchedule(card,d.purchaseDate,prior+i)}:{...row,tipo:'despesa',forma:paid?p.formaPagamento:'',data:paid?d.paymentDate:schedule(d.nextDue,i),...(paid?{dataPagamento:d.paymentDate}:{dataVencimento:schedule(d.nextDue,i)})};
    });
    if(rows.some(r=>!date(core,r.data)))return null;
    if(!credit&&rows.some(row=>(store.movements||[]).some(r=>own(store,r)&&r.tipo==='despesa'&&core.cents(r.valor)===core.cents(row.valor)&&r.data===row.data&&(norm(r.estabelecimento)===norm(p.seguradora)||/\bseguro\b/.test(norm(r.descricao))))))return null;
    store.insurance.push(p);(credit?store.installments:store.movements).push(...rows);if(previous)previous.situacao='encerrado';store.save();return p;
  }
  const unsupportedMessage=reason=>reason==='renewal'?'Entendi que você renovou o seguro. Abra a apólice existente para conferir a renovação e evitar duplicar parcelas.':reason==='nonvehicle'?'Esse seguro não é de veículo. Não vou registrá-lo como seguro automotivo. Use Gastos ou compromissos para acompanhar os valores.':'Esse contrato tem parcelas variáveis ou especiais. Não vou criar valores iguais incorretos; cadastre os vencimentos reais individualmente em Compromissos.';
  root.AliciaContractActions=Object.freeze({isKind,infer,next,question,reply,summary,duplicate,registerContract,registerPolicy,unsupportedMessage});
})(typeof window!=='undefined'?window:globalThis);
