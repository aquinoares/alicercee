/* Shared monthly view over the existing ledger. Classification never creates a movement. */
(function(root){
'use strict';
const areas=['Casa','Família','Pessoal','Transporte','Trabalho','Saúde','Negócio','Educação','Lazer','Viagem','Veículo','Animais','Ajuda a terceiros','Outro'];
const reasons=['Feira principal','Faltou na feira','Reposição','Consumo cotidiano','Imprevisto','Compra eventual','Conta da casa','Outro'];
const motives={
  Casa:['Aluguel residencial','Água, luz ou gás','Internet de casa','Limpeza','Manutenção da casa','Móveis e eletrodomésticos','Feira principal','Faltou na feira','Reposição','Conta da casa'],
  Pessoal:['Água para beber','Suco ou outra bebida','Café da manhã','Almoço','Lanche','Jantar','Banho','Banheiro','Pequenas compras','Alimentação fora de casa','Lanche ou café','Higiene e cuidados pessoais','Cabelo e estética','Roupas e calçados','Celular e internet móvel','Assinaturas','Academia e esporte','Transporte pessoal','Eletrônicos','Dívida pessoal','Juros e tarifas','Compra por impulso'],
  Trabalho:['Refeição no trabalho','Lanche no expediente','Transporte para o trabalho','Combustível a serviço','Pedágio ou estacionamento','Uniforme ou EPI','Ferramentas e material','Hospedagem a trabalho','Aluguel para trabalhar fora','Viagem a serviço','Telefone de trabalho','Curso profissional','Despesa reembolsável','Dívida de trabalho'],
  Família:['Filhos','Ajuda familiar','Escola e material','Cuidados com familiares'],
  Negócio:['Estoque','Fornecedor','Aluguel comercial','Equipamento','Divulgação','Impostos'],
  Transporte:['Ônibus ou metrô','Corrida por aplicativo','Passagem'],
  Saúde:['Consulta','Exame','Medicamento','Plano de saúde'],
  Educação:['Mensalidade','Livros','Curso'],
  Lazer:['Passeio','Restaurante','Evento'],
  Viagem:['Passagens','Hospedagem','Alimentação em viagem'],
  Veículo:['Combustível','Seguro','Manutenção do veículo','Financiamento do veículo'],
  Animais:['Ração','Veterinário'],
  'Ajuda a terceiros':['Presente','Doação','Ajuda a amigo']
};
const common=['Consumo cotidiano','Compra eventual','Imprevisto','Outro'];
for(const values of Object.values(motives))for(const v of values)if(!reasons.includes(v))reasons.push(v);
const cycles=['Fixa mensal','Variável mensal','Frequente','Eventual','Anual','Diária','Dias de trabalho','Semanal','Quinzenal','Bimestral','Trimestral','Semestral','Única'];
const needs=['Essencial','Pode esperar','Obrigatória','Necessária para trabalhar','Urgente','Importante','Opcional','Evitável'];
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
function explicitArea(t){
  if(/\b(trabalhar|trabalho|expediente|a servico|plantao|viagem profissional|servico profissional|uniforme profissional|a obra)\b/.test(t))return 'Trabalho';
  if(/\b(filhos?|filhas?|esposa|marido|familia|minha mae|meu pai)\b/.test(t))return 'Família';
  if(/\b(para|pra|pro) (um amigo|uma amiga|meu amigo|minha amiga|terceiros)\b/.test(t))return 'Ajuda a terceiros';
  if(/\b(pessoal|uso proprio|para mim|pra mim|so meu|so minha|meu uso|barbearia|corte de cabelo)\b/.test(t))return 'Pessoal';
  return '';
}
function detailFor(area,t){
  if(area==='Trabalho'){
    if(/\baluguel\b/.test(t))return 'Aluguel para trabalhar fora';
    if(/\b(hotel|pousada|hospedagem|alojamento)\b/.test(t))return 'Hospedagem a trabalho';
    if(/\b(almoco|jantar|marmita|refeicao)\b/.test(t))return 'Refeição no trabalho';
    if(/\b(lanche|cafe)\b/.test(t))return 'Lanche no expediente';
    if(/\b(uber|onibus|transporte|passagem|metro)\b/.test(t))return 'Transporte para o trabalho';
    if(/\b(gasolina|combustivel|diesel)\b/.test(t))return 'Combustível a serviço';
    if(/\b(uniforme|epi|botina)\b/.test(t))return 'Uniforme ou EPI';
    if(/\b(ferramentas?|material)\b/.test(t))return 'Ferramentas e material';
  }
  if(area==='Pessoal'){
    if(/\bbanho\b/.test(t))return 'Banho';
    if(/\bbanheiro\b/.test(t))return 'Banheiro';
    if(/\bcafe da manha\b/.test(t))return 'Café da manhã';
    if(/\balmoco\b/.test(t))return 'Almoço';
    if(/\bjantar\b/.test(t))return 'Jantar';
    if(/\blanche\b/.test(t))return 'Lanche';
    if(/\b(suco|refrigerante|bebida)\b/.test(t))return 'Suco ou outra bebida';
    if(/\bagua (mineral|para beber|de coco)\b/.test(t))return 'Água para beber';
    if(/\b(cabelo|barbearia|barba)\b/.test(t))return 'Cabelo e estética';
    if(/\b(roupas?|tenis|calcados?)\b/.test(t))return 'Roupas e calçados';
    if(/\b(almoco|jantar|refeicao)\b/.test(t))return 'Alimentação fora de casa';
    if(/\b(lanche|cafe)\b/.test(t))return 'Lanche ou café';
  }
  return '';
}
function infer(r){
  const p=r.analysis?.expenseProfile||r.expenseProfile||{},t=norm([r.descricao,r.purpose].join(' '));
  const rent=r.subcategoria==='aluguel'||/\baluguel\b/.test(t);
  const reason=/\b(faltou|faltava|esqueci|esquecido|faltando|complemento|completar)\b.*\b(feira|compras do mes)\b/.test(t)?reasons[1]:
    /\b(repor|reposicao|reabastecer)\b/.test(t)?reasons[2]:/\b(feira (principal|do mes|da semana|mensal|semanal)|compra[s]? do mes)\b/.test(t)?reasons[0]:
    /\bimprevisto\b/.test(t)?reasons[4]:'';
  const profile={housing:'Casa',family:'Família',health:'Saúde',work:'Trabalho',leisure:'Lazer',education:'Educação',other:'Outro'};
  const chosen=r.spendingContext?.area;
  const byReason=Object.keys(motives).find(a=>a!=='Casa'&&motives[a].includes(r.spendingContext?.reason));
  const area=chosen==='?'?'':areas.includes(chosen)?chosen:byReason||Object.hasOwn(profile,p.context)&&profile[p.context]||explicitArea(t)||(/\bfora de casa\b/.test(t)?'':/\b(empresa|negocio|loja comercial|escritorio|ponto comercial)\b/.test(t)?'Negócio':
    /\b(trabalho|servico profissional)\b/.test(t)?'Trabalho':/\b(familia|filho|filha|esposa)\b/.test(t)?'Família':
    /\b(para casa|pra casa|da casa|em casa|minha casa)\b/.test(t)||norm(r.purpose)==='casa'||rent&&!/\b(carro|veiculo|temporada|equipamento)\b/.test(t)?'Casa':
    ({moradia:'Casa',transporte:'Transporte',saude:'Saúde',educacao:'Educação',lazer:'Lazer'})[r.categoria]||'');
  const monthly=rent&&!/\b(carro|veiculo|temporada|equipamento)\b/.test(t)&&area==='Casa';
  const auto={area,reason:detailFor(area,norm(r.spendingContext?.note))||detailFor(area,t)||(area!=='Casa'&&area&&reasons.slice(0,2).includes(reason)?'':reason)||(monthly?'Conta da casa':''),cycle:r.recurrenceFrequency==='semanal'?'Semanal':r.recurrenceFrequency==='anual'?'Anual':monthly||r.recurrenceFrequency==='mensal'?'Fixa mensal':area==='Casa'&&['agua','energia'].includes(r.subcategoria)?'Variável mensal':'',need:p.nature==='essential'?'Essencial':''};
  const result={},suggested=[];
  for(const k of Object.keys(choices)){
    const val=r.spendingContext?.[k];
    const known=choices[k].includes(val);
    result[k]=known?val:val==='?'?'':auto[k];
    if(!known&&result[k])suggested.push(k);
  }
  return {...result,suggested};
}
function options(list,value,hint){
  return '<option value="">'+(hint?'Sugestão · '+esc(hint):'Automático')+'</option>'+[...list,'?'].map(x=>'<option value="'+esc(x)+'" '+(x===value?'selected':'')+'>'+(x==='?'?'Deixar indefinido':esc(x))+'</option>').join('');
}
function reasonsFor(area){
  return motives[area]?[...motives[area],...common]:reasons;
}
function fields(r={},title='Detalhes do gasto'){
  const ctx=infer(r),saved=r.spendingContext||{},area=saved.area||ctx.area;
  const hints=k=>ctx.suggested.includes(k)?ctx[k]:'';
  const label=(k,list)=>'<label>'+labels[k]+'<select data-acx="'+k+'" '+(k==='area'?'onchange="AlicerceDetalhes.changeArea(this)"':'')+'>'+options(list,saved[k],hints(k))+'</select></label>';
  const list=[...reasonsFor(area)];
  if(saved.reason&&reasons.includes(saved.reason)&&!list.includes(saved.reason))list.unshift(saved.reason);
  return '<details class="acx-fields"><summary>'+esc(title)+'</summary><div class="ax-pick">'+
    ['Casa','Pessoal','Trabalho'].map(a=>'<button type="button" aria-pressed="'+(saved.area===a)+'" onclick="AlicerceDetalhes.pick(this)">'+a+'</button>').join('')+
    '</div>'+label('area',areas)+'<small class="ax-guidance">'+guide(area)+'</small>'+label('reason',list)+
    '<label>O que você comprou?<input class="ax-note" data-acx="note" maxlength="80" placeholder="Ex. Suco de laranja" value="'+esc(saved.note)+'"></label><div class="ax-pair">'+label('cycle',cycles)+label('need',needs)+'</div></details>';
}
function guide(area){
  return area==='Trabalho'?'Inclua aqui o que você gastou para trabalhar, mesmo pagando do próprio bolso.':area==='Pessoal'?'Só o que você gastou com você. Separe casa, trabalho e gastos com outras pessoas.':area==='Casa'?'Despesas da residência e compras para a casa.':'Escolha a finalidade do gasto, mesmo se usou o mesmo cartão.';
}
function pick(btn){
  const select=btn.closest('.acx-fields').querySelector('[data-acx="area"]');
  select.value=btn.textContent;
  changeArea(select);
}
function changeArea(select){
  const box=select.closest('.acx-fields'),area=select.value;
  const reason=box.querySelector('[data-acx="reason"]'),list=reasonsFor(area);
  const keep=reason.value==='?'||list.includes(reason.value)?reason.value:'';
  reason.innerHTML=options(list,keep,'');
  box.querySelector('.ax-guidance').textContent=guide(area);
  box.querySelectorAll('.ax-pick button').forEach(b=>b.setAttribute('aria-pressed',String(b.textContent===area)));
}
function read(el){
  const out={};
  for(const s of el?.querySelectorAll?.('[data-acx]')||[]){
    if(s.dataset.acx==='note'){if(s.value.trim())out.note=s.value.trim().slice(0,80);continue;}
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
function categoryLabel(value,sub=false){
 const k=String(value||'').trim();
 if(!k||['nao_identificado','outros','outro','indefinido'].includes(k))return sub?'':'Categoria a confirmar';
 const label=typeof Interpreter!=='undefined'?(sub?Interpreter.subDisplay(k):Interpreter.catDisplay(k)):k==='comida'?'Alimentação':k;
 return String(label||k).replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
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
    if(!ctx.area&&!r.spendingContext?.area&&!r.purpose&&!/\bfora de casa\b/.test(norm(r.descricao))){
      const past=history.filter(x=>areas.includes(x.spendingContext?.area));
      if(past[0]?.spendingContext.area!=='Pessoal'&&past.length>=3&&past.length===history.length&&past.every(x=>x.spendingContext.area===past[0].spendingContext.area)){
        ctx.area=past[0].spendingContext.area;ctx.suggested.push('area');
      }
    }
    const categoryName=categoryLabel(r.categoria||row.categoria),subName=categoryLabel(r.subcategoria||row.subcategoria,true);
    const note=r.spendingContext?.note||'',name=r.descricao||row.descricao||'Sem descrição';
    return {...row,...ctx,name,note,categoryName,subName,target:original?ref:'',raw:r};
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
const summaryOf=rows=>({
 paid:sum(rows.filter(x=>x.status==='pago')),open:sum(rows.filter(x=>x.status==='pendente')),
 late:sum(rows.filter(x=>x.overdue)),unknown:sum(rows.filter(x=>x.status==='indefinido'))
});
function preference(store){
 try{return JSON.parse(localStorage.getItem('acx-v2-'+store.userId))||{}}catch{return {}}
}
const short=m=>monthName(m).slice(0,3);
const delta=(value,last)=>last?((value>last?'+':'')+((value-last)*100/last).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%'):'Sem base';
const opts=(pairs,active)=>pairs.map(([v,label])=>'<option value="'+esc(v)+'" '+(v===active?'selected':'')+'>'+esc(label)+'</option>').join('');
const colors=['#699eff','#44c7ac','#ffba67','#b399ff','#ff859b','#6ad2ff','#e3d66a','#8899b3','#db83ed','#a4b4ca','#8794fc'];
function personal(rows,day,ym){
 const today=ym===day.slice(0,7);
 return [today?'Pessoal hoje':'Pessoal · '+monthName(ym),rows.filter(x=>x.status==='pago'&&x.area==='Pessoal'&&(!today||x.periodDate===day))];
}
function personalCard(rows,day,ym){
 const [title,list]=personal(rows,day,ym);
 return '<button class="ax-personal" type="button" data-personal="1"><span>'+esc(title)+'<small>'+list.length+(list.length===1?' gasto pago':' gastos pagos')+'</small></span><b>'+money(sum(list))+' ›</b></button>';
}
function panel(store,day,ym=day.slice(0,7),key='area',state=preference(store)){
 const advanced=!!state.advanced,theme=['claro','grafite'].includes(state.theme)?state.theme:'azul';
 const rows=report(store,day,ym),v=summaryOf(rows),total=v.paid+v.open;
 const filter=state.filter||'total';
 const set=rows.filter(x=>filter==='late'?x.overdue:filter==='total'?x.status!=='indefinido':x.status===filter);
 const groupsOf=groups(set,key),amount=sum(set);
 const months=Array.from({length:24},(_,i)=>new Date(Date.UTC(+day.slice(0,4),+day.slice(5,7)-1-i,1)).toISOString().slice(0,7));
 const history=root.AlicerceFinanceV2.snapshot(store,day).rows;
 const series=months.slice(months.indexOf(ym),months.indexOf(ym)+(advanced?12:6)).reverse().map(m=>{
   const list=history.filter(x=>x.periodDate?.slice(0,7)===m&&x.status!=='indefinido');
   return {m,...summaryOf(list),count:list.length};
 });
 const last=series.at(-2),peak=Math.max(1,...series.map(x=>x.open+x.paid));
 const change=last.count&&total?delta(total,last.open+last.paid)+' vs. '+short(last.m):'Sem comparação';
 const mode=(flag,label)=>'<button type="button" data-mode="'+flag+'" aria-pressed="'+(advanced===flag)+'">'+label+'</button>';
 const chip=(id,label,value)=>'<button type="button" data-filter="'+id+'" aria-pressed="'+(filter===id)+'"><span>'+label+'</span><b>'+money(value)+'</b></button>';
 const select=(name,label,options)=>'<select data-choice="'+name+'" aria-label="'+label+'">'+options+'</select>';
 const bars=series.map(x=>'<button type="button" data-month="'+x.m+'" '+(months.indexOf(x.m)>=12?'disabled':'')+' aria-label="'+monthName(x.m)+' · Pago '+money(x.paid)+' · Em aberto '+money(x.open)+'" aria-pressed="'+(x.m===ym)+'"><span><i style="height:'+x.open*100/peak+'%"></i><i style="height:'+x.paid*100/peak+'%"></i></span>'+short(x.m)+'</button>').join('');
 const controls='<div class="ax-tools">'+select('period','Mês',opts(months.slice(0,12).map(m=>[m,monthName(m)]),ym))+
 select('theme','Tema da análise',opts([['azul','Oceano'],['grafite','Grafite'],['claro','Claro']],theme))+'</div>';
 const statusName={total:'Total',pago:'Pago',pendente:'Em aberto',late:'Atrasado',indefinido:'A confirmar'};
 const groupTitle={area:'Contexto',categoryName:'Categoria',reason:'Motivo',cycle:'Frequência',need:'Necessidade'};
 const ring=total?Math.round(v.paid*100/total):0;
 const header='<div class="ax-head"><button data-filter="total" type="button"><span>Pago + em aberto</span><strong>'+money(total)+'</strong><small>'+change+'</small></button><div class="ax-ring" style="--pct:'+ring+'%"><b>'+ring+'%<small>pago</small></b></div></div>';
 const metrics='<div class="ax-metrics">'+chip('pago','Pago',v.paid)+chip('pendente','Em aberto',v.open)+chip('late','Em atraso',v.late)+'</div>'+
 (v.unknown?'<div class="ax-unknown">'+chip('indefinido','A confirmar · fora do total',v.unknown)+'</div>':'');
 const breakdown=groupsOf.map(([label,list],i)=>{
  const pct=sum(list)*100/amount;
  return '<button class="ax-group" type="button" data-open="'+i+'" style="--tone:'+colors[i%colors.length]+'"><span>'+esc(label)+' <small>· '+list.length+'</small></span><small>'+pct.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%</small><b>'+money(sum(list))+'</b><i style="--fraction:'+pct+'%"></i></button>';
 }).join('');
 const analysis=advanced?advancedHTML(rows,v,series):'';
 return '<section class="acx" data-theme-ax="'+theme+'" data-owner="'+esc(store.userId)+'" data-period="'+ym+'" data-key="'+key+'" data-filtered="'+filter+'" data-advanced="'+advanced+'" onclick="AlicerceDetalhes.act(event,this)" onchange="AlicerceDetalhes.act(event,this)">'+
 '<div class="ax-mode">'+mode(false,'Resumo')+mode(true,'Avançado')+'</div>'+controls+header+metrics+personalCard(rows,day,ym)+
 '<div class="ax-chart">'+bars+'</div><div class="ax-legend">Pago por data de pagamento · Em aberto por vencimento</div>'+
 analysis+'<div class="ax-tools"><div><b>'+statusName[filter]+'</b> · '+money(amount)+'</div>'+select('group','Agrupar por',opts(Object.entries(groupTitle),key))+'</div>'+
 (filter!=='total'?'<button class="ax-clear" type="button" data-filter="total">Limpar filtro ×</button>':'')+
 (breakdown||'<p>Sem lançamentos neste recorte.</p>')+
 '<small class="ax-foot">Atrasos fazem parte do valor em aberto. Toque em um grupo para conferir os lançamentos.</small></section>';
}
function advancedHTML(rows,v,series){
 const paid=rows.filter(x=>x.status==='pago'),open=rows.filter(x=>x.status==='pendente').sort((a,b)=>a.periodDate.localeCompare(b.periodDate));
 const sorted=series.filter(x=>x.count).sort((a,b)=>(b.paid+b.open)-(a.paid+a.open));
 const top=sorted[0],avg=sorted.length?Math.round(sorted.reduce((a,b)=>a+b.paid+b.open,0)/sorted.length):0;
 const line=(label,value)=>'<div class="ax-line"><span>'+esc(label)+'</span><b>'+esc(value)+'</b></div>';
 return '<div class="ax-extra"><b>12 meses até o mês escolhido</b>'+line('Média · '+sorted.length+' meses com dados',money(avg))+
 (top?line('Maior total · '+monthName(top.m),money(top.paid+top.open)):'')+
 '<b>Pagamentos do mês</b>'+line('Média por lançamento',paid.length?money(Math.round(v.paid/paid.length)):'—')+
 reasons.slice(0,3).map(r=>line(r,money(sum(paid.filter(x=>x.reason===r))))).join('')+
 (open.length?'<b>Em aberto · por vencimento</b>'+open.slice(0,4).map(x=>line(date(x.periodDate).slice(0,5)+' · '+x.name,money(x.amountCents))).join(''):'')+'</div>';
}
const categoryPath=x=>[x.categoryName,x.subName].filter(Boolean).join(' › ');
function entry(x){
 return '<div class="acx-row"><div class="ax-item"><b>'+esc(x.note||x.name)+'</b><strong>'+money(x.amountCents)+'</strong></div><div class="ax-cat">'+esc(categoryPath(x))+'</div><small>'+esc([...new Set([x.note?x.name:'',x.raw.estabelecimento,x.raw.local,x.raw.forma].filter(v=>typeof v==='string'&&v&&v!==(x.note||x.name)))].join(' · '))+'</small><small>'+date(x.periodDate)+' · '+(x.status==='pago'?'Pago':x.overdue?'Atrasado':x.status==='pendente'?'Em aberto':'A confirmar')+(x.parcelas>1?' · Parcela '+Number(x.parcelaAtual)+'/'+Number(x.parcelas):'')+'</small><small>'+Object.keys(choices).filter(k=>x[k]).map(k=>esc(x[k])+(x.suggested.includes(k)?' *':'')).join(' · ')+'</small>'+
   (x.target?'<div data-ref="'+esc(x.target)+'">'+fields(x.raw,'Ajustar contexto').replace('</details>','<button type="button" class="btn btn-primary" onclick="AlicerceDetalhes.save(this)">Salvar detalhes</button></details>')+'</div>':'')+'</div>';
}
function daily(list){
 if(!list.length)return '<p>Nenhum gasto pessoal pago neste período. Em Ajustar contexto, escolha Pessoal para identificar seus gastos.</p>';
 return groups(list,'periodDate').sort(([a],[b])=>b.localeCompare(a)).map(([day,items])=>
 '<div class="ax-day"><b>'+date(day)+'</b><span>'+items.length+(items.length===1?' lançamento':' lançamentos')+'</span></div><small>'+(items.every(x=>x.status==='pago')?'Pago '+money(sum(items)):totals(items))+'</small>'+
 items.map(entry).join('')).join('');
}
function act(e,box){
 if(!Store.userId||String(Store.userId)!==box.dataset.owner)return;
 const b=e.target.closest(e.type==='change'?'select[data-choice]':'button');
 if(!b||!box.contains(b)||b.closest('dialog'))return;
 const d=b.dataset,ym=box.dataset.period,key=box.dataset.key,day=Clock.today();
 const state={advanced:box.dataset.advanced==='true',theme:box.dataset.themeAx,filter:box.dataset.filtered};
 if(d.open!==undefined||d.personal){
   const rows=report(Store,day,ym),filter=state.filter;
   const group=d.personal?personal(rows,day,ym):groups(rows.filter(x=>filter==='late'?x.overdue:filter==='total'?x.status!=='indefinido':x.status===filter),key)[Number(d.open)];
   if(!group)return;
   const dialog=document.createElement('dialog');
   dialog.className='ax-dialog';dialog.setAttribute('aria-label',group[0]);
   dialog.innerHTML='<div class="ax-title"><b>'+esc(group[0])+' · '+money(sum(group[1]))+'</b><button type="button" aria-label="Fechar" onclick="this.closest(\'dialog\').close()">×</button></div><small>* Sugestão da Alícia</small>'+
   (d.personal&&group[1].length?'<div class="ax-cats">'+groups(group[1],'categoryName').map(([label,items])=>'<div><span>'+esc(label)+'</span><b>'+money(sum(items))+'</b></div>').join('')+'</div>':'')+daily(group[1]);

   box.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();return;
 }
 if(d.mode!==undefined)state.advanced=d.mode==='true';
 if(d.choice==='theme')state.theme=b.value;
 if(d.filter)state.filter=state.filter===d.filter?'total':d.filter;
 if(d.month||d.choice==='period')state.filter='total';
 try{localStorage.setItem('acx-v2-'+Store.userId,JSON.stringify({theme:state.theme,advanced:state.advanced}))}catch{}
 box.outerHTML=panel(Store,day,d.choice==='period'?b.value:(d.month||ym),d.choice==='group'?b.value:key,state);
}
function refresh(el){
 const box=el.closest('.acx');
 box.outerHTML=panel(Store,Clock.today(),box.dataset.period,box.dataset.key,{theme:box.dataset.themeAx,advanced:box.dataset.advanced==='true',filter:box.dataset.filtered});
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
  if(store.userId&&/^(?:alicia[, ]+)?(?:quanto (?:gastei|paguei) (?:hoje comigo|comigo(?: mesmo)? hoje)|(?:(?:mostre|mostra|ver|detalhe) )?(?:meus )?gastos pessoais (?:de )?hoje)[?.! ]*$/.test(n)){
    const [title,list]=personal(report(store,day),day,day.slice(0,7));
    return [title+' · '+list.length+(list.length===1?' gasto pago · ':' gastos pagos · ')+money(sum(list)),...list.map(x=>[x.note||x.name,categoryPath(x),x.reason,money(x.amountCents)].filter(Boolean).join(' · '))].join('\n');
  }
  if(!store.userId||! /^(?:alicia[, ]+)?(?:quanto|como estao|quais|mostr(?:a|e|ar)|ver|detalh[ae]|o que faltou|para onde|pra onde|lista (?:da|de)|monte (?:uma )?lista)\b/.test(n)||/\b(ontem|hoje|semana|ano|amanha|dia|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b|\d/.test(n))return null;
  const area=/\b(pessoais|pessoal|comigo)\b/.test(n)?'Pessoal':/\b(trabalho|trabalhar|expediente|a servico)\b/.test(n)?'Trabalho':/\bfora de casa\b/.test(n)?null:areas.slice(0,-1).find(a=>new RegExp('\\b'+norm(a)+'\\b').test(n));
  const missing=/faltou|faltando|esqueci|complemen/.test(n),restock=/reposic|repor/.test(n);
  const shopping=/lista (?:da |de |para a |pra )?(?:proxima )?feira/.test(n);
  const market=/\bfeira\b/.test(n)||restock;
  const rent=/\baluguel\b/.test(n),fixed=/fix[oa]s?\b/.test(n),variable=/variave/.test(n);
  if(!area&&/\bfora de casa\b/.test(n))return 'Você quer consultar os gastos pessoais ou os gastos para trabalhar fora de casa? Pergunte “Quanto gastei com trabalho?” ou “Quanto gastei comigo?”.';
  if(!market&&!rent&&!fixed&&!variable&&!area&&!/por contexto|por finalidade|por motivo|(?:para|pra) onde (?:foi|vai) (?:o |meu |o meu )?dinheiro/.test(n))return null;
  if(!market&&!rent&&!fixed&&!variable&&area&&!/trabalhar|gastei|paguei|gastos|gasto|despesas|custa|custou|em aberto|devo|dividas|compras|pendencias/.test(n))return null;
  const ym=/mes (passado|anterior)/.test(n)?prev(day.slice(0,7)):day.slice(0,7);
  const rows=report(store,day,ym);
  const debtOnly=/\b(dividas|devo|pendencias|em aberto)\b/.test(n);
  const selected=rows.filter(x=>(!debtOnly||x.status==='pendente')&&(!area||x.area===area)&&(!rent||x.raw.subcategoria==='aluguel'||/\baluguel\b/.test(norm(x.name)))&&(!fixed||x.cycle===cycles[0])&&(!variable||x.cycle===cycles[1])&&(!market||(missing?x.reason===reasons[1]:restock?x.reason===reasons[2]:/feira principal/.test(n)?x.reason===reasons[0]:(reasons.slice(0,3).includes(x.reason)||x.raw.subcategoria==='feira'))));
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
root.AlicerceDetalhes={report,fields,pick,changeArea,read,panel,act,refresh,save,answer};
})(window);
