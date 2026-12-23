/* ============================================================
   VISAO FINANCEIRA — NOVO MOTOR
   ============================================================ */
function getVisaoFinanceira(){

  const motor=Store.getMotorFinanceiro();

  const agora=Clock.now();
  const ano=agora.getFullYear();
  const mes=agora.getMonth()+1;

  const projecao=typeof Store.getMonthlyProjection==='function'
    ? Store.getMonthlyProjection(ano,mes)
    : {
        total:0
      };

  const custosFixos=motor.position.monthlyCommitments/100;
  const money=v=>Number(v)||0;

  const detalhes=
    motor.compromissos&&
    motor.compromissos.detalhes
      ? motor.compromissos.detalhes
      : {};

  return {

    disponivel:money(motor.disponivel),
    saldoInformado:motor.saldoInformado,
    resultadoMovimentacoes:motor.resultadoMovimentacoes,
    referenciaSaldo:motor.referenciaSaldo,

    mesAtual:money(projecao.total),

    custosFixos:money(custosFixos),

    cartao:money(motor.compromissos&&motor.compromissos.cartao),

    consorcio:money(motor.compromissos&&motor.compromissos.consorcio),

    financiamento:money(motor.compromissos&&motor.compromissos.financiamento),

    seguro:money(motor.compromissos&&motor.compromissos.seguro),

    detalhes:detalhes

  };
}

/* VISAO */

function alicerceInstallVisionDashboard(AlicerceIA){
AlicerceIA.renderDashboard=function(){
  this._resetUser();
  var rows=this._rows();
  var current=this._periodRows(0);
  var previous=this._periodRows(1);
  var total=this._sum(current);
  var previousTotal=this._sum(previous);
  var categories=this._groups(current,'categoria');
  var merchants=this._groups(current,'local').filter(function(item){return item.key&&item.key!=='outros';});
  var anomaly=this._detectAnomalies(rows)[0]||null;
  var categoryRise=this._categoryChanges(current,previous)[0]||null;
  var recurring=this._detectRecurring(rows)[0]||null;
  var lang=Store.lang||'pt';
  var copy={
    pt:{
      heading:'O que merece sua atenção',
      intro:'Os principais pontos da sua vida financeira, com base nos lançamentos da sua conta.',
      period:'Despesas registradas neste mês',
      compare:'Comparação com o mesmo período anterior',
      noHistory:'Ainda não há histórico suficiente para comparar.',
      biggest:'Maior categoria',
      none:'Ainda sem dados suficientes',
      attention:'Ponto de atenção',
      anomaly:'Um gasto ficou acima do seu padrão histórico.',
      categoryRise:'Uma categoria aumentou em relação ao mês passado.',
      calm:'Não encontrei um alerta estatístico com histórico suficiente.',
      recurring:'Possíveis pagamentos recorrentes',
      recurringNone:'Ainda não há recorrências com histórico suficiente.',
      categories:'Onde o dinheiro está indo',
      merchants:'Estabelecimentos com maior gasto',
      view:'Ver análise',
      compareAction:'Comparar períodos',
      anomalyAction:'Ver gastos fora do padrão',
      recurringAction:'Ver possíveis recorrências',
      topAction:'Ver onde gastei mais',
      answerTitle:'Análise detalhada',
      commitments:'Compromissos e projeções',
      pdf:'Gerar relatório PDF',
      up:'acima',
      down:'abaixo',
      stable:'praticamente igual',
      empty:'Registre suas despesas para que a Alicerce possa identificar padrões e pontos importantes.'
    },
    en:{
      heading:'What deserves your attention',
      intro:'The key points in your finances, based on your account records.',
      period:'Expenses recorded this month',
      compare:'Compared with the same previous period',
      noHistory:'There is not enough history to compare yet.',
      biggest:'Largest category',
      none:'Not enough data yet',
      attention:'Point of attention',
      anomaly:'An expense is above your historical pattern.',
      categoryRise:'A category increased compared with last month.',
      calm:'No statistical alert with sufficient history was found.',
      recurring:'Possible recurring payments',
      recurringNone:'There are no recurring patterns with enough history yet.',
      categories:'Where your money is going',
      merchants:'Merchants with the highest spending',
      view:'View analysis',
      compareAction:'Compare periods',
      anomalyAction:'View unusual expenses',
      recurringAction:'View possible recurring payments',
      topAction:'View highest spending',
      answerTitle:'Detailed analysis',
      commitments:'Commitments and projections',
      pdf:'Generate PDF report',
      up:'above',
      down:'below',
      stable:'about the same',
      empty:'Record your expenses so Alicerce can identify patterns and important points.'
    },
    es:{
      heading:'Lo que merece tu atención',
      intro:'Los puntos principales de tus finanzas, según los registros de tu cuenta.',
      period:'Gastos registrados este mes',
      compare:'Comparación con el mismo período anterior',
      noHistory:'Todavía no hay historial suficiente para comparar.',
      biggest:'Categoría principal',
      none:'Aún no hay datos suficientes',
      attention:'Punto de atención',
      anomaly:'Un gasto está por encima de tu patrón histórico.',
      categoryRise:'Una categoría aumentó frente al mes pasado.',
      calm:'No se encontró una alerta estadística con historial suficiente.',
      recurring:'Posibles pagos recurrentes',
      recurringNone:'Aún no hay recurrencias con historial suficiente.',
      categories:'A dónde va tu dinero',
      merchants:'Comercios con mayor gasto',
      view:'Ver análisis',
      compareAction:'Comparar períodos',
      anomalyAction:'Ver gastos fuera de lo normal',
      recurringAction:'Ver posibles recurrencias',
      topAction:'Ver dónde gastaste más',
      answerTitle:'Análisis detallado',
      commitments:'Compromisos y proyecciones',
      pdf:'Generar informe PDF',
      up:'por encima',
      down:'por debajo',
      stable:'prácticamente igual',
      empty:'Registra tus gastos para que Alicerce pueda identificar patrones y puntos importantes.'
    }
  };
  var ui=copy[lang]||copy.pt;
  var realityCopy={
    pt:{
      title:'Sua realidade financeira',essential:'Essenciais estimados',discretionary:'Discricionários',undetermined:'Indeterminados',share:'das despesas',
      note:'A classificação é estimada. Estabelecimento, horário ou dia da semana, sozinhos, não provam a finalidade da compra. Parcelamento e recorrência são avaliados separadamente.',
      review:'Os gastos discricionários de alta flexibilidade superam 20% das despesas e os indeterminados estão abaixo de 15%. Vale revisar os itens, sem presumir que todos devam ser cortados.',
      context:'Uma parte relevante dos gastos ainda precisa de contexto. Alicia não vai transformar esses valores em recomendações de corte.',
      few:'Ainda há poucos lançamentos neste período para gerar um alerta de oportunidade confiável.',
      safe:'Os valores indeterminados ficam separados e não entram em sugestões de economia.',
      details:'Entender minha realidade financeira',reviewItems:'Revisar gastos que precisam de contexto'
    },
    en:{
      title:'Your financial picture',essential:'Estimated essentials',discretionary:'Discretionary',undetermined:'Undetermined',share:'of expenses',
      note:'This is an estimate. A merchant, time, or day of week alone does not prove the purpose of a purchase. Installments and recurrence are assessed separately.',
      review:'High-flexibility discretionary expenses exceed 20% of spending while undetermined expenses are below 15%. Review the items; do not assume every one should be cut.',
      context:'A meaningful share of spending still needs context. Alicia will not turn these amounts into cut recommendations.',
      few:'There are too few records in this period for a reliable review signal.',
      safe:'Undetermined amounts stay separate and are excluded from savings suggestions.',
      details:'Understand my financial picture',reviewItems:'Review expenses that need context'
    },
    es:{
      title:'Tu realidad financiera',essential:'Esenciales estimados',discretionary:'Discrecionales',undetermined:'Sin determinar',share:'de los gastos',
      note:'La clasificación es estimada. El comercio, la hora o el día de la semana por sí solos no prueban la finalidad de la compra. Las cuotas y la recurrencia se evalúan por separado.',
      review:'Los gastos discrecionales de alta flexibilidad superan el 20% del gasto y los no determinados están por debajo del 15%. Conviene revisar los movimientos, sin asumir que todos deban eliminarse.',
      context:'Una parte relevante de los gastos todavía necesita contexto. Alicia no convertirá esos importes en recomendaciones de recorte.',
      few:'Todavía hay pocos movimientos en este período para generar una señal fiable.',
      safe:'Los importes sin determinar permanecen separados y no entran en sugerencias de ahorro.',
      details:'Entender mi realidad financiera',reviewItems:'Revisar gastos que necesitan contexto'
    }
  };
  var realityLabels=realityCopy[lang]||realityCopy.pt;
  var actionAttr=function(question){return 'onclick="AlicerceIA.perguntarDashboard('+JSON.stringify(question).replace(/\"/g,'&quot;')+')"';};
  var html='<section class="visao-ai-dashboard" id="alicerce-ai-dashboard" aria-label="Alicerce IA">';
  html+='<div class="visao-ai-heading"><div><div class="visao-ai-kicker">ALICERCE IA</div><h2>'+esc(ui.heading)+'</h2><p>'+esc(ui.intro)+'</p></div></div>';
  if(!current.length){
    html+='<div class="visao-ai-empty">'+esc(ui.empty)+'</div>';
  }else{
    var delta=previousTotal>0?((total-previousTotal)/previousTotal)*100:null;
    var deltaText=delta===null?ui.noHistory:(Math.abs(delta)<5?ui.stable:(Math.round(Math.abs(delta))+'% '+(delta>0?ui.up:ui.down)));
    var topCategory=categories[0]||null;
    html+='<div class="visao-ai-kpis">';
    html+='<button type="button" class="visao-ai-kpi" id="visao-ai-total" '+actionAttr('Quanto gastei este mês?')+'><span>'+esc(ui.period)+'</span><strong>'+fmtMoney(total)+'</strong><small>'+esc(ui.view)+'</small></button>';
    html+='<button type="button" class="visao-ai-kpi" id="visao-ai-compare" '+actionAttr('Compare com o mês passado')+'><span>'+esc(ui.compare)+'</span><strong>'+esc(deltaText)+'</strong><small>'+ (previousTotal>0?fmtMoney(previousTotal)+' → '+fmtMoney(total):esc(ui.view))+'</small></button>';
    html+='<button type="button" class="visao-ai-kpi" id="visao-ai-biggest" '+actionAttr('Onde gastei mais?')+'><span>'+esc(ui.biggest)+'</span><strong>'+(topCategory?esc(this._nice(topCategory.key)):'—')+'</strong><small>'+(topCategory?fmtMoney(topCategory.total):esc(ui.none))+'</small></button>';
    html+='</div>';
    html+='<section class="visao-ai-alert">';
    html+='<div class="visao-ai-section-label">'+esc(ui.attention)+'</div>';
    if(anomaly){
      html+='<p>'+esc(this._label('anomalyInsight',{amount:fmtMoney(anomaly.amount),item:this._nice(anomaly.comparisonItem||anomaly.subcategory||anomaly.category),median:fmtMoney(anomaly.median)}))+'</p>';
      html+='<button type="button" id="visao-ai-anomalies" '+actionAttr('Mostre meus gastos fora do padrão')+'>'+esc(ui.anomalyAction)+'</button>';
    }else if(categoryRise){
      html+='<p>'+esc(this._label('categoryRise',{item:this._nice(categoryRise.key),percent:categoryRise.percent,current:fmtMoney(categoryRise.current),previous:fmtMoney(categoryRise.previous)}))+'</p>';
      html+='<button type="button" id="visao-ai-anomalies" '+actionAttr('O que aumentou nos meus gastos?')+'>'+esc(ui.view)+'</button>';
    }else{
      html+='<p>'+esc(ui.calm)+'</p>';
      html+='<button type="button" id="visao-ai-anomalies" '+actionAttr('Mostre meus gastos fora do padrão')+'>'+esc(ui.anomalyAction)+'</button>';
    }
    html+='</section>';
    html+='<div class="visao-ai-two-panels">';
    html+='<section class="visao-ai-panel"><div class="visao-ai-section-label">'+esc(ui.categories)+'</div>';
    categories.slice(0,3).forEach(function(item){
      var pct=total>0?Math.round(item.total/total*100):0;
      html+='<button type="button" class="visao-ai-breakdown" '+actionAttr('Quanto gastei com '+this._nice(item.key)+'?')+'><span><b>'+esc(this._nice(item.key))+'</b><small>'+pct+'%</small></span><strong>'+fmtMoney(item.total)+'</strong><i><em style="width:'+Math.min(100,pct)+'%"></em></i></button>';
    },this);
    if(!categories.length)html+='<p class="visao-ai-muted">'+esc(ui.none)+'</p>';
    html+='</section>';
    html+='<section class="visao-ai-panel"><div class="visao-ai-section-label">'+esc(ui.merchants)+'</div>';
    merchants.slice(0,3).forEach(function(item,index){
      html+='<button type="button" class="visao-ai-merchant" id="visao-ai-merchant-'+index+'" '+actionAttr('Quanto gastei em '+item.key+'?')+'><span>'+esc(item.key)+'</span><strong>'+fmtMoney(item.total)+'</strong></button>';
    });
    if(!merchants.length)html+='<p class="visao-ai-muted">'+esc(ui.none)+'</p>';
    html+='</section></div>';
    html+='<section class="visao-ai-recurring"><div><div class="visao-ai-section-label">'+esc(ui.recurring)+'</div><p>'+(recurring?esc(this._label('recurringInsight',{item:recurring.merchant,amount:fmtMoney(recurring.amount),months:recurring.months})):esc(ui.recurringNone))+'</p></div>';
    html+='<button type="button" id="visao-ai-recurring" '+actionAttr('Quais pagamentos parecem recorrentes?')+'>'+esc(ui.recurringAction)+'</button></section>';
    var reality=this._financialReality(current,rows);
    html+='<section class="visao-ai-panel" id="visao-ai-financial-reality">';
    html+='<div class="visao-ai-section-label">'+esc(realityLabels.title)+'</div>';
    html+='<div class="visao-ai-kpis">';
    html+='<button type="button" class="visao-ai-kpi" id="visao-ai-essential" '+actionAttr('Quanto custa manter minha vida?')+'><span>'+esc(realityLabels.essential)+'</span><strong>'+fmtMoney(reality.essential)+'</strong><small>'+Math.round(reality.percentages.essential)+'% '+esc(realityLabels.share)+'</small></button>';
    html+='<button type="button" class="visao-ai-kpi" id="visao-ai-discretionary" '+actionAttr('Quanto gastei com estilo de vida?')+'><span>'+esc(realityLabels.discretionary)+'</span><strong>'+fmtMoney(reality.discretionary)+'</strong><small>'+Math.round(reality.percentages.discretionary)+'% '+esc(realityLabels.share)+'</small></button>';
    html+='<button type="button" class="visao-ai-kpi" id="visao-ai-undetermined" '+actionAttr('Quais gastos ainda precisam de contexto?')+'><span>'+esc(realityLabels.undetermined)+'</span><strong>'+fmtMoney(reality.undetermined)+'</strong><small>'+Math.round(reality.percentages.undetermined)+'% '+esc(realityLabels.share)+'</small></button>';
    html+='</div>';
    html+='<p class="visao-ai-muted">'+esc(realityLabels.note)+'</p>';
    if(reality.reviewOpportunity){
      html+='<p class="visao-ai-muted">'+esc(realityLabels.review)+'</p>';
    }else if(reality.needsContext){
      html+='<p class="visao-ai-muted">'+esc(realityLabels.context)+'</p>';
    }else if(reality.counts.total<5){
      html+='<p class="visao-ai-muted">'+esc(realityLabels.few)+'</p>';
    }else{
      html+='<p class="visao-ai-muted">'+esc(realityLabels.safe)+'</p>';
    }
    html+='<button type="button" id="visao-ai-financial-reality-detail" '+actionAttr('Quanto custa manter minha vida?')+'>'+esc(realityLabels.details)+'</button>';
    if(reality.counts.undetermined>0){
      html+='<button type="button" class="btn btn-secondary btn-block" id="visao-ai-review-undetermined" onclick="go(\'financialProfileReview\')">'+esc(realityLabels.reviewItems)+' ('+reality.counts.undetermined+')</button>';
    }
    html+='</section>';
    html+='<div class="visao-ai-actions">';
    html+='<button type="button" '+actionAttr('Compare com o mês passado')+'>'+esc(ui.compareAction)+'</button>';
    html+='<button type="button" '+actionAttr('Onde gastei mais?')+'>'+esc(ui.topAction)+'</button>';
    html+='</div>';
  }
  if(this._answer){
    html+='<section class="visao-ai-answer" id="visao-ai-answer" role="status" aria-live="polite"><div class="visao-ai-section-label">'+esc(ui.answerTitle)+'</div>';
    if(this._question)html+='<div class="visao-ai-question">'+esc(this._question)+'</div>';
    html+='<p>'+esc(this._answer)+'</p></section>';
  }
  html+='</section>';
  return html;
};
AlicerceIA.perguntarDashboard=function(question){
  this._resetUser();
  this._visaoOpenedFor=String(Store.userId||'');
  this._question=String(question||'').trim();
  if(!this._question)return;
  this._answer=this.responder(this._question);
  render();
};

}

function visaoPremiumSection(id,title,description,ico,body,open,extraClass){
  return '<details id="'+esc(id)+'" class="visao-premium-section '+esc(extraClass||'')+'"'+(open?' open':'')+'><summary><span class="visao-premium-icon" aria-hidden="true">'+icon(ico,'ico-sm')+'</span><span class="visao-premium-copy"><strong>'+esc(title)+'</strong><small>'+esc(description)+'</small></span><span class="visao-premium-chevron" aria-hidden="true"></span></summary><div class="visao-premium-body">'+body+'</div></details>';
}

// Finance overview is derived from existing data; no simulated values or writes.
function visaoCashSeries(store, now, count){
  const today=Clock.today();
  const rows=Array.isArray(store.movements)?store.movements:[];
  const months=Array.from({length:count},function(_,i){
    const date=new Date(now.getFullYear(),now.getMonth()-count+1+i,1);
    const key=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0');
    return {key:key,label:['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'][date.getMonth()],incoming:0,outgoing:0,count:0};
  });
  const by=Object.fromEntries(months.map(m=>[m.key,m]));
  if(window.AlicerceFinanceV2&&store.userId){
    window.AlicerceFinanceV2.cash(store,today).rows.forEach(function(r){
      const m=by[r.cashDate.slice(0,7)];if(!m)return;
      if(r.cashDirection==='in')m.incoming+=r.amountCents;else m.outgoing+=r.amountCents;
      m.count++;
    });
    return months.map(m=>Object.assign(m,{incoming:m.incoming/100,outgoing:m.outgoing/100}));
  }
  rows.forEach(function(r){
    if(!r||(r.userId&&r.userId!==store.userId)||!['pago','recebido'].includes(r.status))return;
    const date=String(r.data||''); const amount=Number(r.valor);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>today||!Number.isFinite(amount)||amount<=0)return;
    const m=by[date.slice(0,7)]; if(!m)return;
    const n=Math.round(amount*100);
    if(r.tipo==='receita'||r.tipo==='transferencia'&&r.direction==='entrada')m.incoming+=n;
    else if(r.tipo==='despesa'||r.tipo==='transferencia'&&r.direction==='saida')m.outgoing+=n;
    else return;
    m.count++;
  });
  return months.map(m=>Object.assign(m,{incoming:m.incoming/100,outgoing:m.outgoing/100}));
}
function visaoFlowCard(months,count){
  const selected=months.slice(-count), current=selected[selected.length-1];
  const max=Math.max(1,...selected.map(m=>Math.max(m.incoming,m.outgoing)));
  const any=selected.some(m=>m.count);
  let html='<section class="vf-card" id="vf-flow"><div class="vf-head"><div><h2>Fluxo financeiro</h2><p>Entradas e saídas registradas</p></div><div class="vf-period" role="group" aria-label="Período do gráfico"><button type="button" aria-pressed="'+(count===6)+'" onclick="visaoChangePeriod(6)">6M</button><button type="button" aria-pressed="'+(count===12)+'" onclick="visaoChangePeriod(12)">12M</button></div></div>';
  html+='<div class="vf-flow-totals"><div><small><i class="vf-dot vf-in"></i>Entradas do mês</small><strong>'+fmtMoney(current.incoming)+'</strong></div><div><small><i class="vf-dot vf-out"></i>Saídas do mês</small><strong>'+fmtMoney(current.outgoing)+'</strong></div></div>';
  if(!any)html+='<p class="vf-empty">Nenhum movimento confirmado neste período.</p>';
  html+='<div class="vf-chart" data-count="'+count+'" role="group" aria-label="Entradas e saídas por mês">';
  selected.forEach(function(m,i){
    const description=m.key+' · Entradas '+fmtMoney(m.incoming)+' · Saídas '+fmtMoney(m.outgoing)+(m.count?' · Fluxo líquido '+fmtMoney(m.incoming-m.outgoing):' · Sem registros');
    const inHeight=m.incoming?Math.max(2,100*m.incoming/max):0;
    const outHeight=m.outgoing?Math.max(2,100*m.outgoing/max):0;
    html+='<div class="vf-month"><button type="button" aria-label="'+esc(description)+'" title="'+esc(description)+'" data-detail="'+esc(description)+'" aria-pressed="'+(i===selected.length-1)+'" onclick="visaoSelectMonth(this)"><i class="vf-in" style="height:'+inHeight+'%"></i><i class="vf-out" style="height:'+outHeight+'%"></i></button><span>'+m.label+'</span></div>';
  });
  html+='</div><div class="vf-chart-detail" id="vf-chart-detail" aria-live="polite">'+esc(current.key+' · '+(current.count?'Fluxo líquido registrado: '+fmtMoney(current.incoming-current.outgoing):'Sem movimentos confirmados'))+'</div><p class="vf-progress-caption">Inclui transferências registradas.</p></section>';
  return html;
}
function visaoSelectMonth(button){
  const chart=button.closest('.vf-chart');
  if(chart)chart.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  const detail=document.getElementById('vf-chart-detail');if(detail)detail.textContent=button.dataset.detail||'';
}
function visaoChangePeriod(count){
  if(count!==6&&count!==12)return;
  const node=document.getElementById('vf-flow');if(node)node.outerHTML=visaoFlowCard(visaoCashSeries(Store,Clock.now(),12),count);
}
let vfDeckOwner='',vfDeckIndex=0;
function visaoDeckInitial(){
  const owner=String(Store.userId||'');if(owner!==vfDeckOwner){vfDeckOwner=owner;vfDeckIndex=0;}return vfDeckIndex;
}
function visaoDeckPanel(title,body,i,current){
  return '<section class="vf-deck-panel" data-title="'+esc(title)+'" aria-label="'+esc(title)+'" id="vf-panel-'+i+'"'+(i===current?'':' hidden')+'>'+body+'</section>';
}
function visaoDeckHTML(panels){
  const current=Math.min(panels.length-1,visaoDeckInitial());
  return '<section class="vf-deck" aria-label="Painéis financeiros"><div class="vf-deck-nav"><button type="button" id="vf-deck-prev" aria-label="Card anterior" onclick="visaoDeckGo(vfDeckIndex-1)"'+(current===0?' disabled':'')+'>‹</button><div class="vf-deck-heading" aria-live="polite"><strong id="vf-deck-title">'+esc(panels[current].title)+'</strong><small id="vf-deck-count">'+(current+1)+' / '+panels.length+'</small></div><div class="vf-deck-tabs" role="group" aria-label="Escolher painel financeiro">'+panels.map((p,i)=>'<button type="button" aria-pressed="'+(i===current)+'" aria-controls="vf-panel-'+i+'" onclick="visaoDeckGo('+i+')">'+esc(p.title)+'</button>').join('')+'</div><button type="button" id="vf-deck-next" aria-label="Próximo card" onclick="visaoDeckGo(vfDeckIndex+1)"'+(current===panels.length-1?' disabled':'')+'>›</button></div><div class="vf-deck-track" id="vf-deck-track" onkeydown="visaoDeckKeys(event)" tabindex="0" aria-label="Deslize ou use as setas para ver outros painéis">'+panels.map((p,i)=>visaoDeckPanel(p.title,p.body,i,current)).join('')+'</div></section>';
}
function visaoDeckGo(i){
  const track=document.getElementById('vf-deck-track');if(!track||!Number.isInteger(i)||i<0||i>=track.children.length)return;
  const panels=Array.from(track.children);vfDeckIndex=i;
  panels.forEach((panel,j)=>{panel.hidden=j!==i;});
  const title=document.getElementById('vf-deck-title'),count=document.getElementById('vf-deck-count'),prev=document.getElementById('vf-deck-prev'),next=document.getElementById('vf-deck-next');
  if(title)title.textContent=panels[i].dataset.title;if(count)count.textContent=(i+1)+' / '+panels.length;
  if(prev)prev.disabled=i===0;if(next)next.disabled=i===panels.length-1;
  const tabs=track.parentElement.querySelector('.vf-deck-tabs');
  Array.from(tabs.children).forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));
  const active=tabs.children[i];
  tabs.scrollLeft+=active.getBoundingClientRect().left-tabs.getBoundingClientRect().left+(active.offsetWidth-tabs.clientWidth)/2;
}
function visaoDeckKeys(event){
  if(event.target!==event.currentTarget)return;
  if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();visaoDeckGo(vfDeckIndex+(event.key==='ArrowRight'?1:-1));}
}
function visaoDeckInit(){
  const track=document.getElementById('vf-deck-track');if(!track)return;
  visaoDeckGo(Math.min(track.children.length-1,visaoDeckInitial()));
  if(track.dataset.swipeReady)return;track.dataset.swipeReady='1';
  let start=null;
  track.addEventListener('touchstart',e=>{const t=e.touches[0];start=e.touches.length===1&&t&&!e.target.closest('input,textarea,select,button,a,summary')?{x:t.clientX,y:t.clientY}:null;},{passive:true});
  track.addEventListener('touchcancel',()=>{start=null;},{passive:true});
  track.addEventListener('touchend',e=>{const t=e.changedTouches[0],p=start;start=null;if(!p||!t)return;const dx=t.clientX-p.x,dy=t.clientY-p.y;if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*1.5)visaoDeckGo(vfDeckIndex+(dx<0?1:-1));},{passive:true});
}
function visaoOpenArea(id){
  const node=document.getElementById(id);if(!node)return;
  const panel=node.closest('.vf-deck-panel');
  if(panel)visaoDeckGo(Array.from(panel.parentElement.children).indexOf(panel));
  node.open=true;
  if(typeof node.scrollIntoView==='function')node.scrollIntoView({block:'start',inline:'nearest'});
}
function visaoDebtDashboard(){
  const core=window.AlicerceFinanceV2,d=core&&core.dashboard(Store,Clock.today());
  if(!d)return {debt:'',projection:''};
  const money=n=>fmtMoney(n/100),groups=[
    {label:'Vencidas',value:d.overdueCents,color:'#e18091'},
    {label:'Até o fim do mês',value:d.currentCents,color:'#81a8f6'},
    {label:'Meses futuros',value:d.futureCents,color:'#42bfa5'},
    {label:'Sem vencimento',value:d.undatedCents,color:'#a39bb8'}
  ];
  let offset=0;
  const stops=groups.filter(g=>g.value>0).map(g=>{const start=offset;offset+=100*g.value/d.openCents;return g.color+' '+start+'% '+Math.min(100,offset)+'%';});
  const ring=stops.length?'conic-gradient('+stops.join(',')+')':'var(--line)';
  const pct=d.openCents?Math.round(100*d.overdueCents/d.openCents):0;
  let h='<section class="vf-card vf-debt-v3" id="vf-debt-v3"><div class="vf-v3-kicker">Situação das dívidas</div><div class="vf-debt-total">'+money(d.openCents)+'</div><div class="vf-progress-caption">Total confirmado a pagar · todos os períodos</div>';
  h+='<div class="vf-debt-layout"><div class="vf-debt-ring" style="background:'+ring+'" role="img" aria-label="'+esc('Vencidas: '+pct+'% do valor em aberto')+'"><span><strong>'+pct+'%</strong>em atraso</span></div><div class="vf-debt-legend">';
  groups.filter(g=>g.value||g.label!=='Sem vencimento').forEach(g=>{h+='<div><i style="background:'+g.color+'"></i><span>'+g.label+'</span><strong>'+money(g.value)+'</strong></div>';});
  h+='</div></div>';
  if(d.unknownCount){
    h+='<button type="button" class="vf-review" onclick="visaoOpenArea(\'visao-dividas\');AliciaDebtFollowup.setPaymentFilter(\'confirmar\');visaoOpenArea(\'visao-dividas\')"><span>A confirmar · '+d.unknownCount+' registro(s)</span><strong>'+money(d.unknownCents)+'</strong></button>';
    h+='<p class="vf-progress-caption" style="margin:7px 0 0">Valores sem confirmação não entram no total a pagar.</p>';
  }
  if(d.next)h+='<div class="vf-next"><span><small>Próximo vencimento · '+esc(fmtDate(d.next.date))+'</small>'+esc(d.next.description)+'</span><strong>'+money(d.next.amountCents)+'</strong></div>';
  h+='<button type="button" class="vf-action" onclick="visaoOpenArea(\'visao-dividas\')">Conferir contas e pagamentos '+icon('arrowRight','ico-xs')+'</button></section>';
  const debt=h;h='';
  const max=Math.max(1,...d.months.map(m=>m.pendingCents+m.unknownCents));
  const names=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  h+='<section class="vf-card" id="vf-projection-v3"><div class="vf-head"><div><h2>Próximos 12 meses</h2><p>Vencimentos registrados · toque no mês</p></div></div><div class="vf-debt-total">'+money(d.currentCents)+'</div><div class="vf-progress-caption">A vencer neste mês · atrasos separados: '+money(d.overdueCents)+'</div><div class="vf-proj-chart" role="group" aria-label="Projeção mensal de obrigações">';
  d.months.forEach((m,i)=>{
    const label=names[Number(m.key.slice(5))-1],desc=m.key+' · A vencer '+money(m.pendingCents)+' · A confirmar '+money(m.unknownCents);
    h+='<div class="vf-proj-col"><button type="button" aria-pressed="'+(i===0)+'" aria-label="'+esc(desc)+'" data-detail="'+esc(desc)+'" onclick="visaoSelectProjection(this)"><i style="height:'+100*m.pendingCents/max+'%;background:#81a8f6"></i><i style="height:'+100*m.unknownCents/max+'%;background:#a39bb8"></i></button><span>'+label+'</span></div>';
  });
  h+='</div><div class="vf-v3-legend"><span><i style="background:#81a8f6"></i>A vencer</span><span><i style="background:#a39bb8"></i>A confirmar</span></div><div class="vf-chart-detail" id="vf-projection-detail" aria-live="polite">'+esc(d.months[0].key+' · A vencer '+money(d.months[0].pendingCents)+' · A confirmar '+money(d.months[0].unknownCents))+'</div><button type="button" class="vf-action" onclick="visaoOpenArea(\'visao-planejamento\')">Planejar pagamentos '+icon('arrowRight','ico-xs')+'</button></section>';
  return {debt,projection:h};
}
function visaoSelectProjection(button){
  const chart=button.closest('.vf-proj-chart');
  if(chart)chart.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  const detail=document.getElementById('vf-projection-detail');if(detail)detail.textContent=button.dataset.detail||'';
}
function visaoObligationCards(){
  if(!window.AliciaDebtFollowup||typeof AliciaDebtFollowup.planningSnapshot!=='function')return {month:'',history:''};
  const p=AliciaDebtFollowup.planningSnapshot();
  const percent=p.total>0?Math.min(100,Math.max(0,Math.round(100*p.paid/p.total))):0;
  let h='<section class="vf-card" id="vf-obligations"><div class="vf-head"><div><h2>Obrigações do mês</h2><p>Pagamentos confirmados e atrasos</p></div></div><div class="vf-obligation-grid"><div><small>Quitado das contas do mês</small><strong>'+fmtMoney(p.paid)+'</strong></div><div><small>Falta pagar, com atrasos</small><strong>'+fmtMoney(p.remaining)+'</strong></div></div>';
  h+='<div class="vf-progress" role="progressbar" aria-label="Obrigações do mês quitadas" aria-valuenow="'+percent+'" aria-valuemin="0" aria-valuemax="100"><i style="width:'+percent+'%"></i></div><div class="vf-progress-caption">'+(p.total>0?percent+'% do valor das obrigações do mês quitado':'Sem obrigações do mês cadastradas')+' · Atrasos anteriores '+fmtMoney(p.carry)+'</div>';
  h+='<button type="button" class="vf-action" onclick="visaoOpenArea(\'visao-planejamento\')">Planejar pagamentos '+icon('arrowRight','ico-xs')+'</button></section>';
  const month=h;h='';
  const statuses={closed:'Quitado',carried:'Pendente',open:'Em curso',unknown:'Sem data',empty:'Sem dados',future:'Futuro'};
  const done=p.history.filter(m=>m.state==='closed').length;
  h+='<section class="vf-card" id="vf-year"><div class="vf-head"><div><h2>Evolução anual</h2><p>'+done+' mês(es) com contas quitadas no mês</p></div></div><div class="vf-year-grid">';
  p.history.forEach(function(m){
    const label=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'][Number(m.month.slice(5))-1];
    h+='<div class="vf-year-cell" data-state="'+esc(m.state)+'"><b>'+label+'</b><small>'+esc(statuses[m.state]||'Sem dados')+'</small>'+(m.days!==null&&m.state!=='future'&&m.state!=='open'?'<small>'+m.days+'d</small>':'')+'</div>';
  });
  h+='</div><p class="vf-progress-caption" style="margin-top:12px">Quitação das contas registradas, não saldo positivo.</p><button type="button" class="vf-action" onclick="visaoOpenArea(\'visao-planejamento\');AliciaDebtFollowup.planningSwitch(1)">Ver histórico '+icon('arrowRight','ico-xs')+'</button></section>';
  return {month,history:h};
}
function visaoCategoryCard(){
  const rows=AlicerceIA._periodRows(0), total=AlicerceIA._sum(rows), categories=AlicerceIA._groups(rows,'categoria');
  if(!categories.length||total<=0)return '<section class="vf-card"><div class="vf-head"><div><h2>Para onde vai seu dinheiro</h2><p>Despesas registradas neste mês</p></div></div><p class="vf-empty">Sem despesas registradas para analisar.</p></section>';
  const top=categories.slice(0,4), other=categories.slice(4).reduce((sum,item)=>sum+item.total,0);
  if(other>0)top.push({key:'demais categorias',total:other});
  let h='<section class="vf-card" id="vf-categories"><div class="vf-head"><div><h2>Para onde vai seu dinheiro</h2><p>Consumo registrado · '+fmtMoney(total)+'</p></div></div>';
  top.forEach(function(c){const pct=Math.min(100,Math.max(0,c.total/total*100));h+='<div class="vf-category"><span>'+esc(AlicerceIA._nice(c.key))+'</span><strong>'+fmtMoney(c.total)+'</strong><div class="vf-category-track"><i style="width:'+pct+'%"></i></div></div>';});
  return h+'<button type="button" class="vf-action" onclick="visaoOpenArea(\'visao-analises\')">Ver detalhes '+icon('arrowRight','ico-xs')+'</button></section>';
}

function renderVisao(){
  const v=getVisaoFinanceira();
  const agora=Clock.now();
  const hora=String(agora.getHours()).padStart(2,'0')+':'+String(agora.getMinutes()).padStart(2,'0');
  const lang=Store.lang||'pt';
  const labels=({
    pt:{title:'Visão financeira',available:'Disponível agora',updated:'Atualizado hoje, ',ask:'Conversar com Alicia',areas:'Mais detalhes',analytics:'Análise de gastos',analyticsSub:'Categorias, comparações e realidade financeira',commitments:'Compromissos e projeções',commitmentsSub:'Cartão, custos fixos e financiamentos',report:'Relatório financeiro',reportSub:'Gerar e consultar o PDF mensal'},
    en:{title:'Financial view',available:'Available now',updated:'Updated today, ',ask:'Chat with Alicia',areas:'Explore your finances',analytics:'Spending analysis',analyticsSub:'Categories, comparisons and financial picture',commitments:'Commitments and projections',commitmentsSub:'Cards, fixed costs and financing',report:'Financial report',reportSub:'Generate the monthly PDF'},
    es:{title:'Visión financiera',available:'Disponible ahora',updated:'Actualizado hoy, ',ask:'Conversar con Alicia',areas:'Explora tus finanzas',analytics:'Análisis de gastos',analyticsSub:'Categorías, comparaciones y realidad financiera',commitments:'Compromisos y proyecciones',commitmentsSub:'Tarjetas, costes fijos y financiación',report:'Informe financiero',reportSub:'Generar el PDF mensual'}
  })[lang]||{title:'Visão financeira',available:'Disponível agora',updated:'Atualizado hoje, ',ask:'Conversar com Alicia',areas:'Explore suas finanças',analytics:'Análise de gastos',analyticsSub:'Categorias, comparações e realidade financeira',commitments:'Compromissos e projeções',commitmentsSub:'Cartão, custos fixos e financiamentos',report:'Relatório financeiro',reportSub:'Gerar o PDF mensal'};
  const itens=[
    {nome:'A pagar neste mês',valor:v.mesAtual,icone:'clock'},
    {nome:'Compromissos do mês',valor:v.custosFixos,icone:'refresh'},
    {nome:'Cartão',valor:v.cartao,icone:'card'},
    {nome:'Consórcio',valor:v.consorcio,icone:'wallet'},
    {nome:'Financiamento',valor:v.financiamento,icone:'trend'},
    {nome:'Seguro',valor:v.seguro,icone:'shield'}
  ];
  let html='<div class="content visao-financeira">';
  html+='<div class="visao-topo"><div><div class="visao-logo">Alicerce</div><h1 class="visao-subtitulo">'+esc(labels.title)+'</h1></div><button type="button" id="visao-alicia-open" class="visao-alicia-open" aria-label="'+esc(labels.ask)+'" title="'+esc(labels.ask)+'" onclick="go(\'assistente\')">'+aliciaOrb()+'</button></div>';
  const hero='<section class="visao-hero"><div class="visao-pill">'+esc(cashBalanceCopy().known)+'</div><div class="visao-saldo'+(v.saldoInformado?'':' al-cash-unknown')+'">'+(v.saldoInformado?fmtMoney(v.disponivel):esc(cashBalanceCopy().unknown))+'</div>'+cashBalanceSummary(v)+'</section>';
  const analytics=visaoPremiumSection('visao-analises',labels.analytics,labels.analyticsSub,'trend',AlicerceIA.renderDashboard(),AlicerceIA._visaoOpenedFor===String(Store.userId||''));
  let list='<div class="visao-lista">';
  itens.forEach(function(item){list+='<div class="visao-item"><div class="visao-icone">'+icon(item.icone,'')+'</div><div class="visao-item-nome">'+esc(item.nome)+'</div><div class="visao-item-valor">'+fmtMoney(item.valor?-Math.abs(Number(item.valor)||0):0)+'</div></div>';});
  list+='</div>';
  const commitments=visaoPremiumSection('visao-compromissos',labels.commitments,labels.commitmentsSub,'wallet',list,false,'visao-details');
  const report=visaoPremiumSection('visao-relatorio',labels.report,labels.reportSub,'file','<button class="btn btn-secondary btn-block visao-pdf" onclick="generateMonthlyPDF()">'+icon('file','ico-sm')+' '+t('impressao')+'</button>',false);
  if(lang==='pt'&&Store.userId){
    const debt=visaoDebtDashboard(),oblig=visaoObligationCards();
    const flow=window.AlicerceCashflow?visaoPremiumSection('visao-fluxo-detalhes','Análise do fluxo de caixa','Receitas, despesas e previsões','trend',window.AlicerceCashflow.renderCards(Store,Clock.today()),false):'';
    const recovery='<section class="vf-card"><div class="vf-head"><div><h2>Simular quitação</h2><p>Sem alterar suas contas</p></div></div><label for="vf-recovery-amount" class="form-label">Quanto você tem disponível?</label><input id="vf-recovery-amount" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="R$ 300,00" oninput="document.getElementById(\'vf-recovery-result\').innerHTML=alicerceRecoveryHTML(this.value)"><div id="vf-recovery-result" class="al-recovery-preview" aria-live="polite">'+alicerceRecoveryHTML('')+'</div><button type="button" class="vf-action" onclick="go(\'rendaExtra\')">Registrar renda extra '+icon('arrowRight','ico-xs')+'</button></section>';
    html+=visaoDeckHTML([
      {title:'Realidade',body:alicerceInstinctCard('vision')+visaoPremiumSection('visao-saldo','Saldo estimado',v.saldoInformado?fmtMoney(v.disponivel):'Informar saldo real','wallet',hero,false)},
      {title:'Dívidas',body:debt.debt+oblig.month+'<!-- alicia-debt-deck-slot -->'},
      {title:'Quitação',body:recovery+'<!-- alicia-planning-deck-slot -->'},
      {title:'Comportamento',body:alicerceBehaviorCard()+visaoCategoryCard()+analytics},
      {title:'Fluxo',body:visaoFlowCard(visaoCashSeries(Store,agora,12),6)+flow},
      {title:'Futuro',body:debt.projection+(oblig.history?visaoPremiumSection('vf-year-details','Evolução anual','','trend',oblig.history,false):'')+commitments+report}
    ]);
  }else html+=hero+'<h2 class="visao-section-eyebrow">'+esc(labels.areas)+'</h2><!-- alicia-planning-premium-slot -->'+analytics+commitments+report;
  return html+'</div>';
}

function financialProfileCopy(){
  var copies={
    pt:{
      back:'Voltar à Visão Financeira',title:'Gastos que precisam de contexto',
      intro:'Alicia não vai adivinhar a finalidade de uma compra. Revise apenas o que você conhece; o que não souber pode continuar indeterminado.',
      noItems:'Não há gastos indeterminados neste mês. Quando aparecer algum, ele poderá ser revisado aqui.',
      itemHint:'Precisa de contexto',editTitle:'Ajudar Alicia a entender este gasto',
      explanation:'Sua resposta fica vinculada a este lançamento. Ela não altera valor, data, categoria, subcategoria ou saldo.',
      nature:'Natureza do gasto',essential:'Essencial — protege uma necessidade importante',
      discretionary:'Discricionário — pode ser reduzido ou adiado sem risco concreto',
      undetermined:'Ainda não sei',context:'Finalidade principal',commitment:'Existe contrato ou obrigação formal?',
      contractual:'Sim, existe contrato ou obrigação formal',nonContractual:'Não existe contrato ou obrigação formal',
      flexibility:'É possível adiar, reduzir ou substituir?',low:'Difícil',medium:'Em parte',high:'Sim, com facilidade',
      purpose:'O que motivou esse gasto? (opcional)',purposePlaceholder:'Ex.: deslocamento para o trabalho ou consulta médica',
      purposeHint:'Uma frase curta ajuda a manter o contexto junto ao lançamento.',
      automatic:'A recorrência e a estabilidade dos valores continuam sendo avaliadas pelo histórico, separadamente.',
      save:'Salvar confirmação',cancel:'Voltar sem salvar',saved:'Confirmação salva neste lançamento.',
      missing:'Não foi possível localizar esse lançamento. Volte à Visão Financeira e tente novamente.',
      item:'Lançamento'
    },
    en:{
      back:'Back to Financial View',title:'Expenses that need context',
      intro:'Alicia will not guess why a purchase was made. Confirm only what you know; unknown details can remain undetermined.',
      noItems:'There are no undetermined expenses this month. New items that need context can be reviewed here.',
      itemHint:'Needs context',editTitle:'Help Alicia understand this expense',
      explanation:'Your answer is stored with this expense. It does not change the amount, date, category, subcategory, or balance.',
      nature:'Expense nature',essential:'Essential — protects an important need',
      discretionary:'Discretionary — can be reduced or delayed without concrete risk',
      undetermined:'I am not sure',context:'Main purpose',commitment:'Is there a formal contract or obligation?',
      contractual:'Yes, there is a contract or formal obligation',nonContractual:'No contract or formal obligation',
      flexibility:'Can it be delayed, reduced, or replaced?',low:'Difficult',medium:'To some extent',high:'Yes, easily',
      purpose:'What was the expense for? (optional)',purposePlaceholder:'E.g. travel to work or a medical appointment',
      purposeHint:'A short note keeps the context with the expense.',
      automatic:'Recurrence and amount stability are still assessed separately from transaction history.',
      save:'Save confirmation',cancel:'Back without saving',saved:'Confirmation saved to this expense.',
      missing:'This expense could not be found. Return to Financial View and try again.',
      item:'Expense'
    },
    es:{
      back:'Volver a la Visión Financiera',title:'Gastos que necesitan contexto',
      intro:'Alicia no adivinará el motivo de una compra. Confirma solo lo que sabes; lo demás puede quedar sin determinar.',
      noItems:'No hay gastos sin determinar este mes. Los nuevos movimientos que necesiten contexto podrán revisarse aquí.',
      itemHint:'Necesita contexto',editTitle:'Ayudar a Alicia a entender este gasto',
      explanation:'Tu respuesta queda vinculada a este movimiento. No cambia el importe, la fecha, la categoría, la subcategoría ni el saldo.',
      nature:'Naturaleza del gasto',essential:'Esencial — protege una necesidad importante',
      discretionary:'Discrecional — puede reducirse o aplazarse sin riesgo concreto',
      undetermined:'Todavía no lo sé',context:'Finalidad principal',commitment:'¿Existe un contrato u obligación formal?',
      contractual:'Sí, existe un contrato u obligación formal',nonContractual:'No existe contrato u obligación formal',
      flexibility:'¿Se puede aplazar, reducir o sustituir?',low:'Difícil',medium:'En parte',high:'Sí, fácilmente',
      purpose:'¿Cuál fue el motivo del gasto? (opcional)',purposePlaceholder:'Ej.: desplazamiento al trabajo o consulta médica',
      purposeHint:'Una nota breve mantiene el contexto junto al movimiento.',
      automatic:'La recurrencia y la estabilidad de los importes siguen evaluándose por separado, a partir del historial.',
      save:'Guardar confirmación',cancel:'Volver sin guardar',saved:'Confirmación guardada en este movimiento.',
      missing:'No se pudo encontrar este movimiento. Vuelve a la Visión Financiera e inténtalo de nuevo.',
      item:'Movimiento'
    }
  };
  return copies[Store.lang]||copies.pt;
}
function financialProfileSelect(id,label,value,options){
  var html='<div class="form-group"><label class="form-label" for="'+id+'">'+label+'</label>';
  html+='<select id="'+id+'" style="font-size:16px">';
  options.forEach(function(option){
    html+='<option value="'+esc(option.value)+'"'+(value===option.value?' selected':'')+'>'+esc(option.label)+'</option>';
  });
  html+='</select></div>';
  return html;
}
function financialProfileFindRow(data){
  if(!data||!data.id||!data.source)return null;
  var rows=Store.getAnalysisEntries();
  for(var i=0;i<rows.length;i++){
    if(String(rows[i].id)===String(data.id)&&rows[i].source===data.source)return rows[i];
  }
  return null;
}
function financialProfileFindRecord(row){
  if(!row)return null;
  var collection=row.source==='movement'?Store.movements:(row.source==='card'?Store.installments:null);
  if(!collection)return null;
  for(var i=0;i<collection.length;i++){
    if(collection[i]&&String(collection[i].id)===String(row.id))return collection[i];
  }
  return null;
}
function renderFinancialProfileReview(){
  var copy=financialProfileCopy();
  var rows=AlicerceIA._periodRows(0);
  var reality=AlicerceIA._financialReality(rows,AlicerceIA._rows());
  var candidates=reality.assessments.filter(function(item){return item.dimensions&&item.dimensions.nature==='undetermined';});
  var html='<div class="content">';
  html+='<button type="button" class="btn btn-secondary btn-sm mt-3" onclick="go(\'visao\')">'+icon('back','ico-sm')+' '+esc(copy.back)+'</button>';
  html+='<h2 class="mt-4">'+esc(copy.title)+'</h2>';
  html+='<p class="text-muted text-sm mt-2">'+esc(copy.intro)+'</p>';
  if(!candidates.length){
    html+='<div class="card mt-4"><p>'+esc(copy.noItems)+'</p></div>';
  }else{
    html+='<div class="section-title">'+candidates.length+' · '+esc(copy.item)+'</div>';
    candidates.forEach(function(item,index){
      var row=item.row;
      var label=row.descricao||row.local||row.subcategoria||copy.item;
      var detail=Interpreter.catDisplay(row.categoria)+' · '+Interpreter.subDisplay(row.subcategoria)+' · '+fmtDate(row.data);
      var payload=JSON.stringify({id:row.id,source:row.source,purchaseId:row.purchaseId||''}).replace(/"/g,'&quot;');
      html+='<button type="button" class="list-item" id="financial-profile-item-'+index+'" style="width:100%;text-align:left" onclick="go(\'financialProfileEdit\','+payload+')">';
      html+='<span class="li-left"><span class="li-info"><span class="li-name">'+esc(label)+'</span><span class="li-sub">'+esc(detail)+'</span></span></span>';
      html+='<span class="li-right"><span class="li-amount">'+fmtMoney(row.valor)+'</span><span class="li-sub">'+esc(copy.itemHint)+'</span></span>';
      html+='</button>';
    });
  }
  html+='</div>';
  return html;
}
function renderFinancialProfileEdit(){
  var copy=financialProfileCopy();
  var data=Store.screenData||{};
  var row=financialProfileFindRow(data);
  var record=financialProfileFindRecord(row);
  if(!row||!record){
    return '<div class="content"><button type="button" class="btn btn-secondary btn-sm mt-3" onclick="go(\'financialProfileReview\')">'+esc(copy.back)+'</button><div class="card mt-4">'+esc(copy.missing)+'</div></div>';
  }
  var profile=row.expenseProfile||(row.analysis&&row.analysis.expenseProfile)||{};
  var confirmed=profile.source==='user_confirmed';
  var value=function(field){return confirmed&&profile[field]?profile[field]:'undetermined';};
  var html='<div class="content" style="padding-bottom:120px">';
  html+='<button type="button" class="btn btn-secondary btn-sm mt-3" onclick="go(\'financialProfileReview\')">'+icon('back','ico-sm')+' '+esc(copy.back)+'</button>';
  html+='<h2 class="mt-4">'+esc(copy.editTitle)+'</h2>';
  html+='<p class="text-muted text-sm mt-2">'+esc(copy.explanation)+'</p>';
  html+='<div class="card mt-4"><div class="card-row"><span class="card-row-label">'+esc(copy.item)+'</span><strong>'+fmtMoney(row.valor)+'</strong></div>';
  html+='<div class="card-row"><span class="card-row-label">'+esc(copy.itemHint)+'</span><strong>'+esc(row.descricao||row.local||row.subcategoria)+'</strong></div>';
  html+='<div class="card-row"><span class="card-row-label">'+esc(copy.context)+'</span><strong>'+esc(Interpreter.catDisplay(row.categoria)+' · '+Interpreter.subDisplay(row.subcategoria))+'</strong></div>';
  html+='<div class="card-row"><span class="card-row-label">'+esc(t('data'))+'</span><strong>'+esc(fmtDate(row.data))+'</strong></div></div>';
  html+=financialProfileSelect('financial-profile-nature',copy.nature,value('nature'),[
    {value:'undetermined',label:copy.undetermined},
    {value:'essential',label:copy.essential},
    {value:'discretionary',label:copy.discretionary}
  ]);
  html+=financialProfileSelect('financial-profile-context',copy.context,value('context'),[
    {value:'undetermined',label:copy.undetermined},
    {value:'work',label:Store.lang==='en'?'Work':(Store.lang==='es'?'Trabajo':'Trabalho')},
    {value:'health',label:Store.lang==='en'?'Health':(Store.lang==='es'?'Salud':'Saúde')},
    {value:'family',label:Store.lang==='en'?'Family':(Store.lang==='es'?'Familia':'Família')},
    {value:'housing',label:Store.lang==='en'?'Housing':(Store.lang==='es'?'Vivienda':'Moradia')},
    {value:'leisure',label:Store.lang==='en'?'Leisure':(Store.lang==='es'?'Ocio':'Lazer')},
    {value:'convenience',label:Store.lang==='en'?'Convenience':(Store.lang==='es'?'Comodidad':'Conveniência')},
    {value:'education',label:Store.lang==='en'?'Education':(Store.lang==='es'?'Educación':'Educação')},
    {value:'other',label:Store.lang==='en'?'Other':(Store.lang==='es'?'Otro':'Outro')}
  ]);
  html+=financialProfileSelect('financial-profile-flexibility',copy.flexibility,value('flexibility'),[
    {value:'undetermined',label:copy.undetermined},
    {value:'low',label:copy.low},
    {value:'medium',label:copy.medium},
    {value:'high',label:copy.high}
  ]);
  html+=financialProfileSelect('financial-profile-commitment',copy.commitment,value('commitment'),[
    {value:'undetermined',label:copy.undetermined},
    {value:'contractual',label:copy.contractual},
    {value:'non_contractual',label:copy.nonContractual}
  ]);
  html+='<div class="form-group"><label class="form-label" for="financial-profile-purpose">'+esc(copy.purpose)+'</label>';
  html+='<input id="financial-profile-purpose" type="text" maxlength="180" autocomplete="off" style="font-size:16px" placeholder="'+esc(copy.purposePlaceholder)+'" value="'+esc(row.purpose||'')+'">';
  html+='<p class="text-muted text-sm mt-2">'+esc(copy.purposeHint)+'</p></div>';
  html+='<p class="text-muted text-sm">'+esc(copy.automatic)+'</p>';
  html+='<button type="button" id="financial-profile-save" class="btn btn-primary btn-block" onclick="saveFinancialProfile()">'+esc(copy.save)+'</button>';
  html+='<button type="button" class="btn btn-secondary btn-block" onclick="go(\'financialProfileReview\')">'+esc(copy.cancel)+'</button>';
  html+='</div>';
  return html;
}
function saveFinancialProfile(){
  var data=Store.screenData||{};
  var row=financialProfileFindRow(data);
  if(!row){showToast(financialProfileCopy().missing);return;}
  var first=financialProfileFindRecord(row);
  if(!first){showToast(financialProfileCopy().missing);return;}
  var nature=document.getElementById('financial-profile-nature');
  var context=document.getElementById('financial-profile-context');
  var flexibility=document.getElementById('financial-profile-flexibility');
  var commitment=document.getElementById('financial-profile-commitment');
  var purposeInput=document.getElementById('financial-profile-purpose');
  if(!nature||!context||!flexibility||!commitment)return;
  var profile={version:1,source:'user_confirmed',nature:nature.value||'undetermined'};
  var confidence={nature:profile.nature==='undetermined'?'low':'high'};
  if(context.value&&context.value!=='undetermined'){profile.context=context.value;confidence.context='high';}
  if(flexibility.value&&flexibility.value!=='undetermined'){profile.flexibility=flexibility.value;confidence.flexibility='high';}
  if(commitment.value&&commitment.value!=='undetermined'){profile.commitment=commitment.value;confidence.commitment='high';}
  profile.confidence=confidence;
  var purpose=purposeInput?String(purposeInput.value||'').trim().slice(0,180):'';
  var targets=[];
  if(row.source==='movement'){
    targets=Store.movements.filter(function(item){return item&&String(item.id)===String(row.id);});
  }else if(row.source==='card'){
    if(row.purchaseId){
      targets=Store.installments.filter(function(item){
        return item&&item.tipo==='cartao'&&String(item.compraId)===String(row.purchaseId)&&!item.loanId&&!item.fromCard;
      });
    }
    if(!targets.length)targets=Store.installments.filter(function(item){return item&&String(item.id)===String(row.id);});
  }
  if(!targets.length){showToast(financialProfileCopy().missing);return;}
  targets.forEach(function(item){
    var current=Object.assign({},item.analysis||{});
    current.expenseProfile=profile;
    item.analysis=normalizeAlicerMovementAnalysis(current);
    if(purpose)item.purpose=purpose;else if(Object.prototype.hasOwnProperty.call(item,'purpose'))delete item.purpose;
  });
  Store.save();
  showToast(financialProfileCopy().saved);
  go('financialProfileReview');
}
