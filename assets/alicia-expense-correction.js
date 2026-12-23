/* Natural-language corrections use the same guarded editor and persistence as Gastos. */
(function(root){
  'use strict';
  const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const fold=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const clean=v=>String(v||'').trim().replace(/[.!;]+$/,'').trim();
  const labels={amount:'Valor',category:'Categoria / subcategoria',date:'Data do lançamento',paidDate:'Data real do pagamento',dueDate:'Vencimento',method:'Forma de pagamento',description:'Descrição',merchant:'Estabelecimento',location:'Localização'};
  const subAlias={'supermercado':'mercado','supermercados':'mercado','lanche':'lanchonete','xerox':'impressao copias','fotocopia':'impressao copias','fotocopias':'impressao copias','copias':'impressao copias','moto taxi':'mototaxi','cartao credito':'cartao credito','cartao de credito':'cartao credito','a classificar':'nao identificado'};
  function field(v){
    const n=norm(v);
    if(/^(?:valor|preco|total)$/.test(n))return 'amount';
    if(/^(?:categoria|subcategoria|classificacao)$/.test(n))return 'category';
    if(/^(?:data(?: do lancamento| da compra)?)$/.test(n))return 'date';
    if(/^(?:data (?:real )?(?:do|de) pagamento|dia (?:do|de) pagamento)$/.test(n))return 'paidDate';
    if(/^(?:data (?:do|de) vencimento|vencimento)$/.test(n))return 'dueDate';
    if(/^(?:forma de pagamento|metodo de pagamento|pagamento)$/.test(n))return 'method';
    if(/^(?:descricao|nome do gasto)$/.test(n))return 'description';
    if(/^(?:estabelecimento|loja|comercio)$/.test(n))return 'merchant';
    if(/^(?:localizacao|cidade)$/.test(n))return 'location';
    return '';
  }
  const fields='data real (?:do|de) pagamento|data (?:do|de) pagamento|dia (?:do|de) pagamento|data (?:do|de) vencimento|data (?:do lancamento|da compra)|forma de pagamento|metodo de pagamento|nome do gasto|valor|preco|total|categoria|subcategoria|classificacao|vencimento|data|pagamento|descricao|estabelecimento|loja|comercio|localizacao|cidade';
  const noun='compra|gasto|despesa|conta|lancamento';
  const reference=/^(?:(?:essa|esta|aquela|esse|este|aquele) (?:compra|gasto|despesa|conta|lancamento)|del[ae]|el[ae])$/;
  function inferValue(raw,h){
    const n=norm(raw);
    if(/^(?:r\$\s*)?\d+(?:[.,]\d+)*(?:\s+reais?)?$/i.test(raw))return 'amount';
    if(method(raw)||/^(?:cartao de )?credito$/.test(n))return 'method';
    if(/^(?:hoje|ontem|anteontem|\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?|\d{4}-\d{2}-\d{2})$/i.test(raw))return 'date';
    if(n)return 'category';
    return '';
  }
  function parse(raw,h,hasReference){
    const original=String(raw||'').trim().replace(/^al[ií]cia[\s,:]+/i,''),f=fold(original),n=norm(original);
    if(!n||/\?\s*$/.test(original)||/\b(?:talvez|acho que|nao quero|vou corrigir|se eu|como corrigir)\b/.test(n))return null;
    const cmd=f.match(/^(?:corrija|corrige|corrigir|altere|altera|alterar|mude|muda|mudar|ajuste|ajusta|ajustar|troque|troca|trocar|edite|editar|reclassifique|reclassificar)\s+/);
    if(!cmd){
      // Only a selected record gives meaning to "na verdade"; never start a new edit from a vague shortcut.
      if(!hasReference)return null;
      const correction=f.match(/^(?:(?:na verdade|corrigindo)[, ]+)?(?:o valor correto (?:e|foi)|o valor (?:e|foi)|a categoria correta (?:e|foi)|a categoria (?:e|foi)|a subcategoria (?:e|foi)|a forma de pagamento (?:e|foi)|foi no|foi em|na verdade foi)\s+/);
      if(!correction)return null;
      const value=clean(original.slice(correction[0].length));
      const k=/valor/.test(correction[0])?'amount':/categoria/.test(correction[0])?'category':/forma de pagamento|foi no|foi em/.test(correction[0])?'method':inferValue(value,h);
      return {ref:true,kind:'purchase',field:'correction',edit:{field:k,value}};
    }
    const start=cmd[0].length,tail=f.slice(start),rawTail=original.slice(start);
    const split=tail.match(/\s+(?:para|pra)\s+/);
    const left=(split?tail.slice(0,split.index):tail).trim().replace(/^(?:o|a)\s+/,'');
    const value=split?clean(rawTail.slice(split.index+split[0].length)):'';
    const fm=left.match(new RegExp('^('+fields+')(?:\\s+(?:d[aoe]|dessa|desse|desta|deste)\\b\\s*|$)'));
    let k=fm?field(fm[1]):'',target=fm?left.slice(fm[0].length).trim():left;
    if(fm&&/\b(?:dessa|desse|desta|deste)$/.test(fm[0].trim()))target='essa '+target;
    target=target.replace(/^(?:o |a |um |uma )/,'');
    if(!k&&value)k=inferValue(value,h);
    const isRef=!target||reference.test(norm(target));
    if(!isRef&&!new RegExp('^(?:'+noun+')\\b').test(target))target='gasto '+target;
    // Multiple edits in one phrase can be ambiguous, especially values and dates.
    if(/\b(?:e (?:o |a )?(?:valor|categoria|subcategoria|data|vencimento|forma de pagamento|descricao|estabelecimento))\b/.test(norm(value)))return {field:'correctionUnsupported'};
    return {ref:isRef,kind:'purchase',target,field:'correction',edit:{field:k,value}};
  }
  function method(raw){
    const n=norm(raw).replace(/^(?:no|na|em|via|pelo|pela) /,'');
    return ({pix:'pix',dinheiro:'dinheiro',especie:'dinheiro',debito:'debito','cartao de debito':'debito','cartao debito':'debito',transferencia:'transferencia','transferencia bancaria':'transferencia',boleto:'boleto',outro:'outro'})[n]||'';
  }
  const valLabel=(h,c,s)=>h.categoryLabel(c)+' · '+h.subcategoryLabel(s);
  function categories(raw,h,restricted){
    const n=norm(raw);
    const cats=Object.entries(h.categories||{});
    const catMatch=c=>[c[0],c[1].name,h.categoryLabel(c[0])].some(x=>norm(x)===n);
    if(!restricted){
      const exact=cats.filter(catMatch);
      if(exact.length===1)return {options:exact[0][1].subs.map(s=>({c:exact[0][0],s})),ask:'Qual subcategoria de '+h.categoryLabel(exact[0][0])+'?',category:exact[0][0]};
    }
    const found=[];
    for(const [c,v] of cats){
      if(restricted&&c!==restricted)continue;
      for(const s of v.subs||[]){
        const aliases=[norm(s),norm(h.subcategoryLabel(s))].filter(Boolean);
        const canon=subAlias[n]||n;
        const names=[norm(c),norm(v.name),norm(h.categoryLabel(c))].filter(Boolean);
        if(aliases.includes(canon)||names.some(a=>aliases.some(b=>n===a+' '+b||n===a+' '+Object.keys(subAlias).find(k=>subAlias[k]===b))))found.push({c,s});
      }
    }
    if(found.length===1)return {pair:found[0]};
    if(found.length>1)return {options:found,ask:'Qual classificação você quer usar?'};
    return {error:'Não encontrei essa categoria ou subcategoria na estrutura existente. Informe o nome exato (por exemplo, Transporte / Mototáxi).'};
  }
  function inputBase(s,r,sg,h){
    const E=h.editor,status=E.state(r),category=h.validPair(r.categoria,r.subcategoria)?r.categoria:'outros',subcategory=h.validPair(r.categoria,r.subcategoria)?r.subcategoria:'nao_identificado';
    return {owner:String(s.userId),id:r.id,signature:sg,description:String(r.descricao||''),merchant:String(r.estabelecimento||r.local||''),amount:r.valor,date:r.data,status,dueDate:r.dataVencimento||r.vencimentoOriginal||(status==='pendente'?r.data:'')||'',paidDate:r.dataPagamento||'',method:String(r.pagamento||r.formaPagamento||r.metodoPagamento||r.paymentMethod||r.forma||''),category,subcategory,confirmed:r.classificationConfirmed===true};
  }
  const money=(raw,h)=>{
    const s=String(raw||'').trim().replace(/^r\$\s*/i,'').replace(/\s+reais?$/i,'').trim();
    if(!/^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$|^\d+\.\d{1,2}$/.test(s))return null;
    const value=s.includes(',')?Number(s.replace(/\./g,'').replace(',','.')):/^\d{1,3}(?:\.\d{3})+$/.test(s)?Number(s.replace(/\./g,'')):Number(s);
    const c=h.core.cents(value);
    return Number.isSafeInteger(c)&&c>0&&c<=100000000?c/100:null;
  };
  function plan(s,d,h){
    const found=h.editor.get(s,d.id);
    if(!found||found.signature!==d.signature||String(s.userId)!==d.owner)return {ok:false,error:'O lançamento mudou ou não está disponível. Consulte novamente.'};
    const r=found.record,req=inputBase(s,r,d.signature,h),k=d.field,v=d.value;
    if(k==='amount'){req.amount=v;}
    if(k==='category'){req.category=v.c;req.subcategory=v.s;req.confirmed=true;}
    if(k==='description'||k==='merchant'||k==='location')req[k]=v;
    if(k==='method'){
      if(req.status!=='pago')return {ok:false,error:'A conta não está confirmada como paga. Registre o pagamento primeiro. Não alterei nada.'};
      req.method=v;
    }
    if(k==='date'||k==='paidDate'||k==='dueDate'){
      if(k==='date'&&req.status==='pago'&&v>h.today())return {ok:false,error:'A data de um gasto já pago não pode estar no futuro.'};
      if(k==='date'&&req.status==='pendente')return {ok:false,error:'Esta conta está em aberto. Corrija o vencimento, não a data de pagamento.'};
      if(k==='paidDate'&&req.status!=='pago')return {ok:false,error:'Esta conta não está marcada como paga. Use a confirmação de pagamento.'};
      if(k==='date'&&req.status==='pago'&&!req.paidDate)return {ok:false,error:'O registro não tem data real de pagamento. Corrija primeiro essa data, sem presumir que seja a data da compra.'};
      if(k==='date'&&(r.dataCompra||r.analysis?.items?.length))return {ok:false,error:'A compra tem data própria ou itens de comprovante. Confira a data no cadastro de origem para preservar o documento.'};
      req[k]=v;
    }
    const validated=h.editor.edit(s,req,h.validPair,h.today(),h.suspicious);
    if(!validated.ok)return validated;
    const full=validated.patch,patch={};
    // Keep unrelated data, legacy classification and payment state exactly as they were.
    const copy=(...ks)=>ks.forEach(x=>{if(Object.hasOwn(full,x))patch[x]=full[x];});
    if(k==='amount')copy('valor');
    if(k==='category')copy('categoria','subcategoria','classificationConfirmed','classificationReviewKey','classificationSource');
    if(k==='description'||k==='merchant'){copy(k==='description'?'descricao':'estabelecimento',...(k==='merchant'?['local']:[]));if((k==='description'?r.descricao:r.estabelecimento)!==v){patch.classificationConfirmed=false;patch.classificationReviewKey='';patch.classificationSource='unconfirmed';}}
    if(k==='location')copy('documentLocation');
    if(k==='method')copy('forma','pagamento','formaPagamento','metodoPagamento','paymentMethod');
    if(k==='date')copy('data');
    if(k==='paidDate'){copy('dataPagamento');for(const alias of ['paidAt','paid_at'])if(Object.hasOwn(r,alias))patch[alias]=v;}
    if(k==='dueDate')copy('dataVencimento','vencimentoOriginal','naturezaFinanceira',...(req.status==='pendente'?['data']:[]));
    return {ok:true,record:r,patch};
  }
  function display(k,r,h){
    const req=inputBase({userId:r.userId},r,'',h),v=k==='amount'?r.valor:k==='category'?{c:r.categoria,s:r.subcategoria}:k==='location'?r.documentLocation:req[k];
    if(k==='amount')return h.money(Number(v));
    if(k==='category')return h.validPair(v.c,v.s)?valLabel(h,v.c,v.s):'A classificar';
    if(['date','paidDate','dueDate'].includes(k)&&h.core.date(v))return String(v).slice(0,10).split('-').reverse().join('/');
    if(k==='method')return ({pix:'Pix',debito:'Débito',dinheiro:'Dinheiro',transferencia:'Transferência',boleto:'Boleto',outro:'Outro'})[v]||v||'Não informada';
    return v||'Não informado';
  }
  function review(s,d,h){
    const p=plan(s,d,h);
    if(!p.ok)return {done:true,text:p.error+' Nenhuma alteração foi salva.'};
    const before=display(d.field,p.record,h),after=display(d.field,{...p.record,...p.patch},h);
    if(!Object.keys(p.patch).some(k=>p.record[k]!==p.patch[k]))return {done:true,text:'Esse dado já está correto. Não alterei o lançamento.'};
    const financial=['amount','date','paidDate','dueDate'].includes(d.field);
    return {draft:{...d,step:'confirm'},text:'Corrigir '+String(p.record.descricao||'gasto').slice(0,120)+'\n'+labels[d.field]+': '+before+' → '+after+(financial?'\nO motor recalculará os totais e o saldo conforme as datas e o valor corrigidos.':'')+'\nConfirma? Responda confirmar ou cancelar.'};
  }
  function value(s,d,raw,h){
    const k=d.field,x=clean(raw),n=norm(x);
    if(!x)return {draft:d,text:'Informe '+labels[k].toLowerCase()+' ou diga cancelar.'};
    if(k==='category'){
      const result=categories(x,h,d.categoryOnly);
      if(result.error)return {draft:d,text:result.error};
      if(result.options)return {draft:{...d,step:'category',options:result.options,categoryOnly:result.category||''},text:result.ask+'\n'+result.options.map((p,i)=>(i+1)+'. '+valLabel(h,p.c,p.s)).join('\n')+'\nResponda com o número ou nome.'};
      return review(s,{...d,value:result.pair},h);
    }
    let v=x;
    if(k==='amount')v=money(x,h);
    if(k==='method'){
      v=method(x);
      if(/\bcredito\b/.test(n))return {done:true,text:'Crédito cria parcelas e uma fatura. Não vou transformar uma despesa existente em compra parcelada por correção simples. Confira o cadastro de origem em Gastos.'};
    }
    if(['date','paidDate','dueDate'].includes(k))v=/^(?:hoje|ontem|anteontem|\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2})$/i.test(x)?h.parseDate(x):'';
    if(!v)return {draft:d,text:'Não consegui validar '+labels[k].toLowerCase()+'. '+(['date','paidDate','dueDate'].includes(k)?'Informe DD/MM/AAAA, hoje ou ontem.':'Informe um dado exato.')+' Ou diga cancelar.'};
    return review(s,{...d,value:v},h);
  }
  function begin(s,row,edit,h){
    if(!h.editor||!h.validPair||!h.categories||typeof h.apply!=='function')return {done:true,text:'O editor de gastos não está disponível. Nenhum registro foi alterado.'};
    const id=row.raw?.id,found=row.key.startsWith('movement:')&&h.editor.get(s,id);
    if(!found)return {done:true,text:'Este lançamento está vinculado a cartão, dívida, contrato ou outro registro. Corrija no cadastro de origem para preservar os vínculos.'};
    const d={owner:String(s.userId),id,signature:found.signature,field:edit.field||'',step:edit.field?'value':'field'};
    if(!d.field)return {draft:d,text:'O que você quer corrigir em '+row.label+'? Valor, categoria, data do lançamento, data de pagamento, vencimento, forma de pagamento, descrição, estabelecimento ou localização.'};
    return edit.value?value(s,d,edit.value,h):{draft:d,text:'Informe '+labels[d.field].toLowerCase()+' correta.'};
  }
  function reply(s,d,raw,h){
    const found=h.editor?.get(s,d.id),n=norm(raw);
    if(!found||found.signature!==d.signature||d.owner!==String(s.userId))return {done:true,text:'O lançamento mudou. Consulte novamente. Nenhuma alteração foi salva.'};
    if(d.step==='field'){const k=field(raw);return k?{draft:{...d,step:'value',field:k},text:'Informe '+labels[k].toLowerCase()+' correta.'}:{draft:d,text:'Diga qual dado deseja corrigir: valor, categoria, data, vencimento, data de pagamento, forma de pagamento, descrição, estabelecimento ou localização.'};}
    if(d.step==='category'){
      if(/^\d+$/.test(n)&&d.options[Number(n)-1])return review(s,{...d,value:d.options[Number(n)-1]},h);
      return value(s,d,raw,h);
    }
    if(d.step==='value')return value(s,d,raw,h);
    if(!/^(?:confirmar|confirmo|sim confirmo)$/.test(n))return {draft:d,text:'A correção ainda não foi salva. Responda confirmar ou cancelar.'};
    const p=plan(s,d,h);
    if(!p.ok)return {done:true,text:p.error};
    try{if(h.apply(p.record,p.patch)!==true)return {done:true,text:'Não consegui confirmar a correção. Confira o gasto em Gastos.'};}
    catch(e){return {done:true,text:'Não consegui confirmar a persistência. Confira o lançamento na tela Gastos antes de repetir.'};}
    return {done:true,text:'Gasto corrigido neste aparelho. '+labels[d.field]+': '+display(d.field,p.record,h)+'. Não criei outro lançamento.'};
  }
  root.AliciaExpenseCorrection=Object.freeze({parse,begin,reply,money,categories,plan});
})(typeof window!=='undefined'?window:globalThis);
