/* Shared monthly view over the existing ledger. Classification never creates a movement. */
(function(root){
'use strict';
const areas=['Casa','Família','Pessoal','Transporte','Trabalho','Saúde','Negócio','Educação','Lazer','Outro'];
const reasons=['Feira principal','Faltou na feira','Reposição','Consumo cotidiano','Imprevisto','Compra eventual','Conta da casa','Outro'];
const cycles=['Fixa mensal','Variável mensal','Frequente','Eventual','Anual'];
const needs=['Essencial','Pode esperar'];
const choices={area:areas,reason:reasons,cycle:cycles,need:needs};
const labels={area:'Para onde foi?',reason:'Qual foi o motivo?',cycle:'Frequência',need:'Necessidade'};
const norm=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const money=n=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const monthName=ym=>new Date(ym+'-01T12:00:00').toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
const prev=ym=>new Date(Date.UTC(+ym.slice(0,4),+ym.slice(5)-2,1)).toISOString().slice(0,7);
const date=d=>d.split('-').reverse().join('/');
const sum=rows=>rows.reduce((n,x)=>n+x.amountCents,0);
const types={movement:'movements',commitment:'commitments',installment:'installments'};
function infer(r){
  const p=r.analysis?.expenseProfile||r.expenseProfile||{},t=norm([r.descricao,r.purpose].join(' '));
  const rent=r.subcategoria==='aluguel'||/\baluguel\b/.test(t);
  const reason=/\b(faltou|faltava|esqueci|esquecido|faltando|complemento|completar)\b.*\b(feira|compras do mes)\b/.test(t)?reasons[1]:
    /\b(repor|reposicao|reabastecer)\b/.test(t)?reasons[2]:/\b(feira (principal|do mes|da semana|mensal|semanal)|compra[s]? do mes)\b/.test(t)?reasons[0]:
    /\bimprevisto\b/.test(t)?reasons[4]:'';
  const profile={housing:'Casa',family:'Família',health:'Saúde',work:'Trabalho',leisure:'Lazer',education:'Educação',other:'Outro'};
  const area=Object.hasOwn(profile,p.context)&&profile[p.context]||(/\b(empresa|negocio|barbearia|loja comercial|escritorio|ponto comercial)\b/.test(t)?'Negócio':
    /\b(trabalho|servico profissional)\b/.test(t)?'Trabalho':/\b(familia|filho|filha|esposa)\b/.test(t)?'Família':
    /\b(para casa|pra casa|da casa|em casa|minha casa)\b/.test(t)||norm(r.purpose)==='casa'||rent&&!/\b(carro|veiculo|temporada|equipamento)\b/.test(t)?'Casa':
    ({moradia:'Casa',transporte:'Transporte',saude:'Saúde',educacao:'Educação',lazer:'Lazer'})[r.categoria]||'');
  const monthly=rent&&!/\b(carro|veiculo|temporada|equipamento)\b/.test(t)&&area==='Casa';
  const auto={area,reason:reason||(monthly?'Conta da casa':''),cycle:r.recurrenceFrequency==='semanal'?'Frequente':r.recurrenceFrequency==='anual'?'Anual':monthly||r.recurrenceFrequency==='mensal'?'Fixa mensal':area==='Casa'&&['agua','energia'].includes(r.subcategoria)?'Variável mensal':'',need:p.nature==='essential'?'Essencial':''};
  const result={},suggested=[];
  for(const k of Object.keys(choices)){
    const val=r.spendingContext?.[k];
    const known=choices[k].includes(val);
    result[k]=known?val:val==='?'?'':auto[k];
    if(!known&&result[k])suggested.push(k);
  }
  return {...result,suggested};
}
function fields(r={},title='Detalhes do gasto'){
  const ctx=infer(r);
  return '<details class="acx-fields"><summary>'+esc(title)+'</summary>'+Object.keys(choices).map(k=>{
    const v=r.spendingContext?.[k]||'';
    return '<label>'+labels[k]+'<select data-acx="'+k+'"><option value="">'+(ctx.suggested.includes(k)?'Sugestão · '+ctx[k]:'Automático')+'</option>'+[...choices[k],'?'].map(x=>'<option value="'+x+'" '+(x===v?'selected':'')+'>'+(x==='?'?'Deixar indefinido':x)+'</option>').join('')+'</select></label>';
  }).join('')+'</details>';
}
function read(el){
  const out={};
  for(const s of el?.querySelectorAll?.('[data-acx]')||[]){
    if(s.value==='?'||choices[s.dataset.acx]?.includes(s.value))out[s.dataset.acx]=s.value;
  }
  return out;
}
function index(store){
  const map=new Map();
  for(const [source,key] of Object.entries(types))for(const r of store[key]||[]){
    if(!r?.id||r.userId&&String(r.userId)!==String(store.userId))continue;
    const id=source+':'+r.id;
    map.set(id,map.has(id)?null:r);
  }
  return map;
}
function report(store,day,ym=day.slice(0,7)){
  if(!store.userId)return [];
  const records=index(store);
  const ledger=root.AlicerceFinanceV2.snapshot(store,day).rows;
  const patterns=new Map(),months=[prev(ym),prev(prev(ym)),prev(prev(prev(ym)))];
  const identity=r=>JSON.stringify([norm(r.descricao),norm(r.estabelecimento||r.local),r.subcategoria]);
  for(const r of ledger){
    const month=r.periodDate?.slice(0,7);
    if(!months.includes(month)||r.status!=='pago'||r.parcelas>1||r.installmentId||r.commitmentId||r.obligationMovementId||!r.descricao)continue;
    const key=identity(r),history=patterns.get(key)||[];
    history.push(r);patterns.set(key,history);
  }
  return ledger.filter(row=>row.periodDate?.slice(0,7)===ym).map(row=>{
    const ref=row.commitmentId?'commitment:'+row.commitmentId:row.installmentId?'installment:'+row.installmentId:row.obligationMovementId?'movement:'+row.obligationMovementId:row.ledgerKey;
    const original=records.get(ref),r=original||row;
    const ctx=infer(r),history=patterns.get(identity(r))||[];
    if(!r.spendingContext?.cycle&&!ctx.cycle&&!(r.parcelas>1)&&new Set(history.map(x=>x.periodDate.slice(0,7))).size===3){
      ctx.cycle=history.length>3?'Frequente':history.every(x=>x.amountCents===history[0].amountCents)?cycles[0]:cycles[1];
      ctx.suggested.push('cycle');
    }
    if(!ctx.area&&!r.spendingContext?.area&&!r.purpose){
      const past=history.filter(x=>areas.includes(x.spendingContext?.area));
      if(past.length>=3&&past.length===history.length&&past.every(x=>x.spendingContext.area===past[0].spendingContext.area)){
        ctx.area=past[0].spendingContext.area;ctx.suggested.push('area');
      }
    }
    return {...row,...ctx,name:r.descricao||row.descricao,target:original?ref:'',raw:r};
  });
}
function totals(rows){
  const amount=status=>sum(rows.filter(x=>x.status===status));
  const late=sum(rows.filter(x=>x.overdue)),unknown=amount('indefinido');
  return 'Pago '+money(amount('pago'))+' · Em aberto '+money(amount('pendente'))+(late?' (em atraso '+money(late)+')':'')+(unknown?' · A confirmar '+money(unknown):'');
}
function groups(rows,key){
  const map=new Map();
  for(const row of rows){const label=row[key]||'A classificar';if(!map.has(label))map.set(label,[]);map.get(label).push(row)}
  return [...map].sort((a,b)=>sum(b[1])-sum(a[1]));
}
function summary(rows){
  const paid=rows.filter(x=>x.status==='pago');
  const parts=reasons.slice(0,3).map(r=>paid.filter(x=>x.reason===r));
  return parts.map((a,i)=>reasons[i]+' '+money(sum(a))).join(' · ');
}
function panel(store,day,ym=day.slice(0,7),key='area'){
  const rows=report(store,day,ym),all=groups(rows,key),total=sum(rows);
  return '<section class="vf-card acx" data-owner="'+esc(store.userId)+'"><h2>Para onde vai seu dinheiro?</h2><div class="acx-grid"><select aria-label="Mês de análise" onchange="AlicerceDetalhes.refresh(this)">'+Array.from({length:12},(_,i)=>{const m=new Date(Date.UTC(+day.slice(0,4),+day.slice(5,7)-1-i,1)).toISOString().slice(0,7);return '<option value="'+m+'" '+(ym===m?'selected':'')+'>'+monthName(m)+'</option>'}).join('')+'</select><select aria-label="Agrupar gastos" onchange="AlicerceDetalhes.refresh(this)">'+Object.entries({area:'Contexto',reason:'Motivo',cycle:'Frequência',need:'Necessidade'}).map(([k,v])=>'<option value="'+k+'" '+(k===key?'selected':'')+'>'+v+'</option>').join('')+'</select></div>'+
  (rows.length?'<p>'+totals(rows)+'</p><small>Pagos pela data do pagamento e pendentes pelo vencimento. Atrasados já estão em aberto.</small>'+
  all.map(([name,list])=>'<details><summary><b>'+esc(name)+'</b><small>'+totals(list)+'</small><span class="acx-bar"><i style="width:'+Math.round(100*sum(list)/total)+'%"></i></span></summary>'+
    list.map(x=>'<div class="acx-row"><b>'+esc(x.name)+' · '+money(x.amountCents)+'</b><small>'+date(x.periodDate)+' · '+(x.status==='pago'?'Pago':x.overdue?'Atrasado':x.status==='pendente'?'Em aberto':'A confirmar')+(x.parcelas>1?' · Parcela '+Number(x.parcelaAtual)+'/'+Number(x.parcelas):'')+'</small><small>'+Object.keys(choices).filter(k=>x[k]).map(k=>esc(x[k])+(x.suggested.includes(k)?' *':'')).join(' · ')+'</small>'+
    (x.target?'<div data-ref="'+esc(x.target)+'">'+fields(x.raw,'Ajustar contexto').replace('</details>','<button type="button" class="btn btn-primary" onclick="AlicerceDetalhes.save(this)">Salvar detalhes</button></details>')+'</div>':'')+'</div>').join('')+'</details>').join('')+
  '<small>* Sugestão da Alícia. Ajuste nos detalhes do lançamento.</small><p><b>Feira e reposições · pagos</b><br>'+summary(rows)+'</p>':'<p>Sem lançamentos neste mês.</p>')+'</section>';
}
function refresh(el){
  const box=el.closest('.acx'),[m,k]=box.querySelectorAll('.acx-grid select');
  box.outerHTML=panel(Store,Clock.today(),m.value,k.value);
}
function save(el){
  const box=el.closest('.acx'),wrap=el.closest('[data-ref]');
  if(!Store.userId||box.dataset.owner!==String(Store.userId))return;
  const row=index(Store).get(wrap.dataset.ref);
  if(!row)return showToast('Lançamento indisponível. Abra a visão novamente.');
  row.spendingContext=read(wrap);Store.save();refresh(el);showToast('Detalhes atualizados.');
}

function answer(store,day,message){
  const n=norm(message).replace(/^((?:alicia[, ]+)?)(?:me |voce pode me )/,'$1');
  if(!store.userId||! /^(?:alicia[, ]+)?(?:quanto|como estao|quais|mostr(?:a|e|ar)|ver|detalh[ae]|o que faltou|para onde|pra onde|lista (?:da|de)|monte (?:uma )?lista)\b/.test(n)||/\b(ontem|hoje|semana|ano|amanha|dia|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b|\d/.test(n))return null;
  const area=areas.slice(0,-1).find(a=>new RegExp('\\b'+norm(a)+'\\b').test(n));
  const missing=/faltou|faltando|esqueci|complemen/.test(n),restock=/reposic|repor/.test(n);
  const shopping=/lista (?:da |de |para a |pra )?(?:proxima )?feira/.test(n);
  const market=/\bfeira\b/.test(n)||restock;
  const rent=/\baluguel\b/.test(n),fixed=/fix[oa]s?\b/.test(n),variable=/variave/.test(n);
  if(!market&&!rent&&!fixed&&!variable&&!area&&!/por contexto|por finalidade|por motivo|(?:para|pra) onde (?:foi|vai) (?:o |meu |o meu )?dinheiro/.test(n))return null;
  if(!market&&!rent&&!fixed&&!variable&&area&&!/gastei|paguei|gastos|gasto|despesas|custa|custou|em aberto|devo/.test(n))return null;
  const ym=/mes (passado|anterior)/.test(n)?prev(day.slice(0,7)):day.slice(0,7);
  const rows=report(store,day,ym);
  const selected=rows.filter(x=>(!area||x.area===area)&&(!rent||x.raw.subcategoria==='aluguel'||/\baluguel\b/.test(norm(x.name)))&&(!fixed||x.cycle===cycles[0])&&(!variable||x.cycle===cycles[1])&&(!market||(missing?x.reason===reasons[1]:restock?x.reason===reasons[2]:/feira principal/.test(n)?x.reason===reasons[0]:(reasons.slice(0,3).includes(x.reason)||x.raw.subcategoria==='feira'))));
  const heading=monthName(ym)+(area?' · '+area:'')+(rent?' · Aluguel':missing?' · Faltou na feira':restock?' · Reposição':market?' · Feira e complementos':fixed?' · Fixas':variable?' · Variáveis':'');
  if(!selected.length)return heading+' — não encontrei lançamentos classificados assim. Confira os detalhes na Visão Financeira.';
  if(shopping){
    const items=[...new Set(selected.filter(x=>x.reason===reasons[1]||x.reason===reasons[2]).map(x=>String(x.name).trim().slice(0,70)).filter(v=>! /^(mercado|supermercado|feira|compra|despesa)$/i.test(v)))];
    return items.length?'Para conferir na próxima feira, com base nos complementos e reposições de '+heading+':\n• '+items.slice(0,15).join('\n• '):'Não encontrei itens descritos nos complementos ou reposições deste mês.';
  }
  const paid=selected.filter(x=>x.status==='pago');
  const key=area||/motivo|finalidade/.test(n)?'reason':'area';
  const breakdown=market?groups(paid,'reason').map(([name,list])=>name+' '+money(sum(list))).join('\n'):groups(paid,key).slice(0,6).map(([name,list])=>name+' '+money(sum(list))).join('\n');
  const examples=selected.slice(-5).reverse().map(x=>date(x.periodDate)+' · '+String(x.name).slice(0,60)+' · '+money(x.amountCents)+' · '+(x.status==='pago'?'pago':x.overdue?'atrasado':x.status==='pendente'?'em aberto':'a confirmar'));
  const note=selected.some(x=>x.suggested.length)?'Inclui classificações sugeridas. Você pode ajustá-las na Visão Financeira.':'';
  return [heading,totals(selected),paid.length&&breakdown?'Detalhes dos pagamentos\n'+breakdown:'',...examples,selected.length>5?'Veja a lista completa na Visão Financeira.':'',note].filter(Boolean).join('\n');
}
root.AlicerceDetalhes={report,fields,read,panel,refresh,save,answer};
})(window);
