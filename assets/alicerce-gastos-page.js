/* GASTOS */
function gastosIconeCategoria(categoria){
  const desenhos={
    moradia:'<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V21h13V9.5"/><path d="M9 21v-7h6v7"/>',
    transporte:'<path d="M5 17h14l-1.5-7h-11z"/><path d="m7 10 1.5-4h7L17 10"/><circle cx="7.5" cy="17.5" r="1.5"/><circle cx="16.5" cy="17.5" r="1.5"/>',
    comida:'<path d="M4 3v7a3 3 0 0 0 6 0V3"/><path d="M7 3v18"/><path d="M17 3v18"/><path d="M17 3c4 3 4 8 0 10"/>',
    vestuario:'<path d="m8 4-5 3 3 5 3-2v11h6V10l3 2 3-5-5-3-3 3z"/>',
    apostas:'<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1"/><circle cx="15" cy="15" r="1"/><path d="m15 9-6 6"/>',
    servicos:'<path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h4"/>',
    saude:'<path d="M12 21S3 15 3 8a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 7-9 13-9 13z"/><path d="M9 12h6M12 9v6"/>',
    trabalho:'<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V3h8v4M3 13h18M10 13v3h4v-3"/>',
    lazer:'<path d="m12 3 2.6 5.4 6 .9-4.3 4.2 1 6-5.3-2.8-5.3 2.8 1-6-4.3-4.2 6-.9z"/>',
    dividas:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h3"/>',
    educacao:'<path d="m2 8 10-5 10 5-10 5zM6 10v7c4 3 8 3 12 0v-7M22 8v8"/>',
    viagens:'<rect x="5" y="6" width="14" height="15" rx="2"/><path d="M9 6V3h6v3M9 10v7M15 10v7"/>',
    beleza:'<path d="m4 20 3-3M8 16l7-12 5 3-7 12zM15 4l5 3M4 20l4-1"/>',
    eletronicos:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
    financeiro:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
    presentes:'<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18M12 8C4 8 5 1 9 4l3 4c8 0 7-7 3-4z"/>',
    animais:'<circle cx="6" cy="8" r="2"/><circle cx="11" cy="5" r="2"/><circle cx="16" cy="7" r="2"/><circle cx="20" cy="11" r="2"/><path d="M5 19c0-4 4-8 7-8s7 4 7 8c0 4-4 1-7 1s-7 3-7-1z"/>',
    casa_dia_a_dia:'<path d="M3 10.5 12 3l9 7.5M5.5 9.5V21h13V9.5M9 21v-7h6v7"/>',
    familia:'<circle cx="8" cy="7" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M2 21v-3a6 6 0 0 1 12 0v3M15 15a5 5 0 0 1 7 5"/>',
    outros:'<circle cx="12" cy="12" r="8"/><path d="M12 8v8M8 12h8"/>'
  };
  const chave=String(categoria||'outros').toLowerCase();
  const desenho=desenhos[chave]||desenhos.outros;
  return '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+desenho+'</svg>';
}

/* Reconhece textos brutos de documentos importados por engano como nome de despesa.
   Conservador: exige evidências de documento e extensão incomum. */
function alicerceDocumentoOCRSuspeito(value){
  var text=String(value||'');
  if(text.length<160)return false;
  var markers=0;
  if(/\b(DANFE|nota fiscal|NF-e|NFe|chave de acesso)\b/i.test(text))markers++;
  if(/\b(CNPJ|CPF|consumo.te|kwh|energia eletr|distribuidora|fatura)\b/i.test(text))markers++;
  if(/\b(qr code|data de emissao|s[eé]rie [uú]nica|ICMS|c[oó]digo de barras)\b/i.test(text))markers++;
  return markers>=2;
}

/* ALICERCE_GASTOS_STATUS_V1: status compartilhado com o motor financeiro e a Alicia. */
function alicerceGastoStatus(row){
  if(row&&row.ledgerKey)return row.status;
  if(window.AlicerceFinanceV2)return window.AlicerceFinanceV2.status(row);
  if(row&&(row.status==='pago'||row.status==='recebido'))return 'pago';
  if(row&&row.status==='pendente')return 'pendente';
  return 'indefinido';
}
function gastoState(row){
  const state=alicerceGastoStatus(row);
  return state==='pendente'&&row.dueDate&&row.dueDate<Clock.today()?'atrasado':state;
}
function alicerceGastoStatusHTML(row){
  const state=gastoState(row);
  const label={pago:'Pago',pendente:'Em aberto',atrasado:'Atrasado',indefinido:'A confirmar'}[state]||'A confirmar';
  return '<span class="ag-badge" data-state="'+esc(state)+'">'+label+'</span>';
}
function gastoActions(m){
  if(!Store.userId||!m.id||alicerceDocumentoOCRSuspeito(m.descricao||''))return [];
  if(m.obligationSource==='movement'){
    if(m.status==='pago'&&(m.quickSettlement||m.installmentId&&Store.installments.some(i=>i.id===m.installmentId&&i.settlementId===m.id)))return ['reopen'];
    if(m.reconciliationV2||m.installmentId||m.commitmentId||m.obligationMovementId||m.loanId||m.cashMovementId)return [];
  }
  if(m.status==='pago')return m.obligationSource==='movement'?['reopen']:[];
  if(m.status==='indefinido')return !m.linkedPartial&&m.obligationSource==='movement'?['pay','open']:[];
  return m.status==='pendente'?['pay']:[];
}
function gastoQuickHTML(m,safe){
  const actions=gastoActions(m);
  if(!actions.length)return '';
  return '<div class="ag-quick">'+actions.map(action=>{
    const pay=action==='pay',late=!pay&&m.dueDate&&m.dueDate<Clock.today();
    const label=pay?(m.linkedPartial?'Pagar restante':'Marcar como pago'):action==='open'?'Marcar em aberto':'Reabrir';
    return '<button type="button" data-action="'+action+'" data-next="'+(pay?'pago':late?'atrasado':'pendente')+'" data-source="'+safe(m.obligationSource)+'" data-id="'+safe(m.id)+'" data-amount="'+m.amountCents+'" data-status="'+safe(m.status)+'" onclick="changeGasto(this)">'+icon(pay?'check':'refresh','ico-sm')+label+'</button>';
  }).join('')+'</div>';
}
function changeGasto(btn){
  if(btn.disabled||!Store.userId||Store.screen!=='gastos')return;
  const core=window.AlicerceFinanceV2,day=Clock.today();
  const {id,source,amount,status,action}=btn.dataset;
  const m=core.snapshot(Store,day).rows.find(r=>r.obligationSource===source&&String(r.id)===id);
  const rows={movement:Store.movements,installment:Store.installments,commitment:Store.commitments}[source]||[];
  const matches=rows.filter(r=>r&&String(r.id)===id&&(!r.userId||String(r.userId)===String(Store.userId)));
  if(matches.length!==1||!m||m.amountCents!==Number(amount)||m.status!==status||!gastoActions(m).includes(action)){
    showToast('O registro mudou. Confira a lista.');render();return;
  }
  const raw=matches[0],pay=action==='pay';
  const fail=()=>showToast('Confira o pagamento nos detalhes deste lançamento.');
  if(pay&&core.paymentCandidates(Store,source,id,day).length){
    const details=btn.closest('.ag-item').querySelector('.ag-reconcile');
    if(details){details.open=true;details.scrollIntoView({block:'nearest'});showToast('Confira se este pagamento já foi registrado.');return;}
  }
  if(action==='reopen'&&m.installmentId){
    undoInstallmentSettlement(raw.id);return;
  }
  if(action==='reopen'&&m.quickSettlement&&m.reconciliationV2&&core.planUnlink(Store,m.id).ok){
    if(!confirm('Desfazer o pagamento de '+fmtMoney(m.valor)+' e reabrir a conta?'))return;
    Store.movements.splice(Store.movements.indexOf(raw),1);Store.save();
  }else if(source==='installment'){
    if(!pay||!Store.settleOutgoingInstallment(raw.id,day))return fail();
  }else if(source==='commitment'||m.linkedPartial){
    if(!pay)return fail();
    const plan=core.planPayment(Store,{source,id,amount:m.amountCents/100,date:day,token:Store._uid()},day);
    if(!plan.ok||!Store.addMovement({...plan.movement,quickSettlement:true}))return fail();
  }else{
    if(source!=='movement'||raw.tipo!=='despesa'||raw.quickSettlement)return fail();
    raw.status=pay?'pago':'pendente';
    if(Object.hasOwn(raw,'paymentStatus'))raw.paymentStatus=raw.status;
    if(pay)raw.dataPagamento=day;
    else delete raw.dataPagamento;
    Store.save();
  }
  btn.disabled=true;
  const date=pay?day:m.dueDate;
  const msg=pay?'Pagamento registrado':date&&date<day?'Conta reaberta em atraso':'Conta em aberto';
  const moved=date&&m.periodDate.slice(0,7)!==date.slice(0,7);
  refreshGastoList();showToast(msg+(moved?' · '+fmtDate(date):''));
}
// A horizontal gesture opens the actions. A separate tap changes the ledger.
let gastoDrag=null;
function gastoDragStart(e){
  if(!e.isPrimary||e.button!==0)return;
  const el=e.currentTarget;
  gastoDrag={id:e.pointerId,x:e.clientX,y:e.clientY,el};
  el.setPointerCapture(e.pointerId);
}
function gastoDragMove(e){
  const d=gastoDrag;if(!d||d.id!==e.pointerId)return;
  const dx=e.clientX-d.x,dy=e.clientY-d.y;
  if(!d.horizontal&&Math.abs(dy)>10&&Math.abs(dy)>Math.abs(dx)){gastoDrag=null;return;}
  if(!d.horizontal&&Math.abs(dx)>12&&Math.abs(dx)>Math.abs(dy)*1.6)d.horizontal=true;
  if(d.horizontal)d.el.style.transform='translateX('+Math.max(-44,Math.min(44,dx*.55))+'px)';
}
function gastoDragEnd(e){
  const d=gastoDrag;if(!d||d.id!==e.pointerId)return;
  gastoDrag=null;d.el.style.transform='';
  if(!d.horizontal)return;
  d.el.suppressUntil=performance.now()+400;
  if(e.type==='pointerup'&&Math.abs(e.clientX-d.x)>42){
    d.el.parentElement.open=true;
    d.el.parentElement.querySelector('.ag-quick')?.scrollIntoView({block:'nearest'});
  }
}
function gastoNormalizeSearch(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();}
function gastoRowMatches(state,rowState,query,searchText){
  const matchesState=!state||state===rowState||state==='pendente'&&rowState==='atrasado';
  return matchesState&&gastoNormalizeSearch(searchText).includes(gastoNormalizeSearch(query));
}
function applyGastoFilters(list){
  if(!list)return;
  const state=list.querySelector('.ag-status-filter [data-state][aria-pressed="true"]')?.dataset.state||'';
  const query=list.querySelector('.ag-search input')?.value||'';
  const reviewOnly=list.querySelector('[data-review-filter]')?.getAttribute('aria-pressed')==='true';
  const category=list.querySelector('.ag-category-filter')?.value||'';
  const items=Array.from(list.querySelectorAll('.ag-item'));
  let count=0;
  for(const item of items){
    item.hidden=!gastoRowMatches(state,item.querySelector('.ag-badge')?.dataset.state||'',query,item.dataset.search||'')||reviewOnly&&item.dataset.review!=='true'||!!category&&item.dataset.cat!==category;
    if(!item.hidden)count++;
  }
  const countLabel=list.querySelector('.ag-visible-count'),empty=list.querySelector('.ag-filter-empty');
  list.querySelectorAll('.ag-ledger-group').forEach(group=>{group.hidden=!group.querySelector('.ag-item:not([hidden])');});
  if(countLabel)countLabel.textContent=count+(list.closest('.ag-v4')?(count===1?' lançamento':' lançamentos'):(count===1?' item':' itens'));
  if(empty)empty.hidden=count>0||!items.length;
}
function filterGastoStatus(button){
  const list=button.closest('.ag-list');
  if(!list)return;
  list.querySelectorAll('.ag-status-filter button[data-state]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  applyGastoFilters(list);
}
function alicerceFiltrarRevisaoGastos(btn){btn.setAttribute('aria-pressed',String(btn.getAttribute('aria-pressed')!=='true'));applyGastoFilters(btn.closest('.ag-list'));}
function gastoSearch(input){applyGastoFilters(input.closest('.ag-list'));}
function gastoCategoryFilter(select){
  if(Store.screen!=='gastos'||!select.closest('.ag-v4'))return;
  Store.screenData={...(Store.screenData||{}),gastosCategoria:select.value};
  applyGastoFilters(select.closest('.ag-list'));
}
function selectGastoPaidCategory(button){
  const screen=button.closest('.ag-v4'),list=screen?.querySelector('.ag-list');
  if(!list)return;
  const select=list.querySelector('.ag-category-filter'),paid=list.querySelector('[data-state="pago"]');
  if(!select||!paid)return;
  const search=list.querySelector('.ag-search input'),review=list.querySelector('[data-review-filter]');
  if(search)search.value='';
  if(review)review.setAttribute('aria-pressed','false');
  select.value=button.dataset.cat;
  gastoCategoryFilter(select);
  filterGastoStatus(paid);
  list.scrollIntoView({block:'start',behavior:'smooth'});
}
function selectGastoSummaryStatus(button){
  const screen=button.closest('#alicerce-gastos-screen');
  const state=button.dataset.gastoFilter;
  const target=Array.from(screen?.querySelectorAll('.ag-status-filter button')||[]).find(b=>b.dataset.state===state);
  if(target){
    const list=target.closest('.ag-list');
    if(screen.classList.contains('ag-v4')){
      const select=list.querySelector('.ag-category-filter'),search=list.querySelector('.ag-search input'),review=list.querySelector('[data-review-filter]');
      if(select){select.value='';gastoCategoryFilter(select);}
      if(search)search.value='';
      if(review)review.setAttribute('aria-pressed','false');
    }
    target.click();list?.scrollIntoView({block:'start',behavior:'smooth'});
  }
}
function refreshGastoDay(){
  if(Store.screen==='home'){
    const home=document.getElementById('alicerce-home-premium');
    if(home&&home.dataset.day!==Clock.today())render();
    return;
  }
  const screen=document.getElementById('alicerce-gastos-screen');
  if(!screen||Store.screen!=='gastos'||screen.dataset.day===Clock.today())return;
  refreshGastoList();
}
function refreshGastoList(){
  const screen=document.getElementById('alicerce-gastos-screen');
  if(!screen||Store.screen!=='gastos')return;
  const filter=screen.querySelector('.ag-status-filter [aria-pressed="true"]')?.dataset.state;
  const query=screen.querySelector('.ag-search input')?.value||'';
  const review=screen.querySelector('[data-review-filter]')?.getAttribute('aria-pressed')==='true';
  const oldTop=screen.scrollTop,windowTop=window.scrollY;
  render();
  const next=document.getElementById('alicerce-gastos-screen');
  if(next&&filter)next.querySelector('.ag-status-filter [data-state="'+filter+'"]')?.click();
  if(next){
    const input=next.querySelector('.ag-search input'),reviewBtn=next.querySelector('[data-review-filter]');
    if(input)input.value=query;
    if(review&&reviewBtn)reviewBtn.setAttribute('aria-pressed','true');
    applyGastoFilters(next.querySelector('.ag-list'));
    next.scrollTop=oldTop;window.scrollTo(0,windowTop);
  }
}
function alicerceInstallGastosEvents(){
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshGastoDay();});
window.addEventListener('pageshow',refreshGastoDay);
}
/* V2: pagamentos explícitos, em centavos, com conciliação manual e trilha de vínculo. */
function undoInstallmentSettlement(id){
  const inst=Store.installments.find(i=>i&&i.settlementId===id);
  if(!inst||!confirm('Desfazer esta saída do caixa e reabrir o valor da parcela?'))return;
  if(!Store.settleOutgoingInstallment(inst.id,Clock.today(),true))return showToast('Confira os pagamentos vinculados.');
  render();
}
function alicerceConciliacaoHTML(m,safe,money){
  const core=window.AlicerceFinanceV2;
  if(!core||!m||!m.id||alicerceDocumentoOCRSuspeito(m.descricao||''))return '';
  if(m.obligationSource==='movement'&&m.installmentId&&Store.installments.some(i=>i.id===m.installmentId&&i.settlementId===m.id)){
    return '';
  }
  if(m.quickSettlement)return '';
  if(m.obligationSource==='movement'&&m.reconciliationV2){
    return core.planUnlink(Store,m.id).ok?'<button type="button" class="btn btn-secondary btn-sm mt-2" data-id="'+safe(m.id)+'" onclick="alicerceDesvincularPagamento(this)">Desvincular pagamento</button><p class="ag-note">Desvincular mantém o pagamento no caixa e reabre apenas a obrigação correspondente.</p>':'';
  }
  const target=core.paymentTarget(Store,m.obligationSource,m.id,Clock.today());
  if(!target)return '';
  const choices=core.paymentCandidates(Store,m.obligationSource,m.id,Clock.today());
  let html='<details class="ag-reconcile mt-2" style="border:1px solid var(--line);border-radius:12px;padding:12px"><summary style="font-weight:700;cursor:pointer">Registrar pagamento (total, parcial ou já lançado)</summary>';
  html+='<div class="ag-note" style="margin-top:8px">Restante: '+money(target.row.amountCents/100)+' · Confirme apenas pagamentos realizados.</div>';
  if(choices.length){
    html+='<div style="margin-top:10px;font-weight:700">Possíveis pagamentos já registrados</div><p class="ag-note">Confira o lançamento antes de vinculá-lo. Nenhum vínculo automático.</p>';
    choices.forEach(c=>{
      html+='<button type="button" class="btn btn-secondary btn-sm mt-2" style="display:block;width:100%;white-space:normal;text-align:left" data-source="'+safe(m.obligationSource)+'" data-id="'+safe(m.id)+'" data-existing="'+safe(c.id)+'" onclick="alicerceConfirmarConciliacao(this)">'+safe(c.description)+' · '+money(c.amountCents/100)+' · '+safe(c.date.split('-').reverse().join('/'))+'</button>';
    });
  }
  html+='<div class="ag-reconcile-form" style="margin-top:12px"><div style="font-weight:700">Novo pagamento</div><label style="display:block;margin-top:8px">Valor (R$)<input class="ag-reconcile-value" inputmode="decimal" type="number" min="0.01" step="0.01" max="'+safe((target.row.amountCents/100).toFixed(2))+'" value="'+safe((target.row.amountCents/100).toFixed(2))+'"></label>';
  html+='<label style="display:block;margin-top:8px">Data do pagamento<input class="ag-reconcile-date" type="date" max="'+safe(Clock.today())+'" value="'+safe(Clock.today())+'"></label>';
  html+='<button type="button" class="btn btn-primary btn-sm mt-2" data-source="'+safe(m.obligationSource)+'" data-id="'+safe(m.id)+'" data-token="'+safe(Store._uid())+'" onclick="alicerceConfirmarConciliacao(this)">Confirmar pagamento</button></div></details>';
  return html;
}
function alicerceConfirmarConciliacao(btn){
  const core=window.AlicerceFinanceV2;if(!core||!Store.userId||!btn||btn.disabled)return;
  const req={source:btn.dataset.source,id:btn.dataset.id};
  if(btn.dataset.existing)req.existingId=btn.dataset.existing;
  else{
    const form=btn.closest('.ag-reconcile-form');if(!form)return;
    req.amount=form.querySelector('.ag-reconcile-value').value;
    req.date=form.querySelector('.ag-reconcile-date').value;
    req.token=btn.dataset.token;
  }
  const plan=core.planPayment(Store,req,Clock.today());
  if(!plan.ok){showToast(plan.error==='overpayment'?'O valor supera a pendência restante.':plan.error==='duplicate-payment'?'Este pagamento já foi registrado.':'Não foi possível validar o pagamento. Confira o valor, a data e a situação do registro.');return;}
  const message=(plan.kind==='link'?'Vincular o pagamento já existente de ':'Registrar uma nova saída de ')+fmtMoney(plan.amountCents/100)+'? Restante: '+fmtMoney(plan.remainingCents/100)+'.';
  if(!window.confirm(message))return;
  btn.disabled=true;
  const checked=core.planPayment(Store,req,Clock.today());
  if(!checked.ok){btn.disabled=false;showToast('A obrigação mudou. Confira novamente.');return;}
  try{
    if(checked.kind==='link'){
      const record=Store.movements.find(r=>r&&String(r.id)===checked.movementId&&(!r.userId||String(r.userId)===String(Store.userId)));
      if(!record){btn.disabled=false;return;}
      Object.assign(record,checked.patch);Store.save();
    }else{
      if(!Store.addMovement(checked.movement)){btn.disabled=false;return;}
    }
    showToast(checked.remainingCents?'Pagamento parcial registrado.':'Obrigação quitada no motor financeiro.');
    render();
  }catch(e){btn.disabled=false;showToast('Confira o registro antes de tentar novamente.');}
}
function alicerceDesvincularPagamento(btn){
  const core=window.AlicerceFinanceV2;if(!core||!Store.userId||!btn||btn.disabled)return;
  const p=core.planUnlink(Store,btn.dataset.id);
  if(!p.ok||!window.confirm('Desvincular este pagamento? O valor continuará registrado como pago no caixa. A obrigação poderá voltar a ficar em aberto.'))return;
  const record=Store.movements.find(r=>r&&String(r.id)===p.movementId&&(!r.userId||String(r.userId)===String(Store.userId)));
  if(!record)return;
  btn.disabled=true;delete record[p.field];delete record.quickSettlement;delete record.reconciliationV2;Store.save();showToast('Pagamento desvinculado.');render();
}
function alicerceEditarCategoriaHTML(m,safe){
  if(!m||m.obligationSource!=='movement'||!m.id||m.reconciliationV2||m.loanId||m.installmentId||m.commitmentId||m.obligationMovementId||alicerceDocumentoOCRSuspeito(m.descricao||''))return '';
  const cats=Object.keys(ALICERCE_CATEGORIES),current=alicerClassificationPairIsValid(m.categoria,m.subcategoria)?m.categoria:'outros';
  const opts=cats.map(c=>'<option value="'+safe(c)+'"'+(c===current?' selected':'')+'>'+safe(Interpreter.catDisplay(c))+'</option>').join('');
  const subs=(ALICERCE_CATEGORIES[current]?.subs||[]).map(c=>'<option value="'+safe(c)+'"'+(c===m.subcategoria?' selected':'')+'>'+safe(Interpreter.subDisplay(c))+'</option>').join('');
  return '<details class="ag-category-edit mt-2"><summary style="font-weight:700">Corrigir categoria</summary><div style="margin-top:10px"><label>Categoria<select class="ag-edit-cat" onchange="alicerceEditarSubcategoria(this)">'+opts+'</select></label><label>Subcategoria<select class="ag-edit-sub">'+subs+'</select></label><label style="display:flex;gap:8px;align-items:center;margin:12px 0"><input type="checkbox" class="ag-edit-learn" style="width:auto"> Lembrar esta classificação para compras iguais</label><button class="btn btn-secondary btn-sm" type="button" data-id="'+safe(m.id)+'" onclick="alicerceSalvarCategoria(this)">Salvar correção</button></div></details>';
}
function alicerceEditarSubcategoria(select){
  const sub=select.closest('.ag-category-edit')?.querySelector('.ag-edit-sub');if(!sub)return;
  sub.replaceChildren(...(ALICERCE_CATEGORIES[select.value]?.subs||[]).map(c=>new Option(Interpreter.subDisplay(c),c)));
}
function alicerceSalvarCategoria(btn){
  if(!Store.userId)return;
  const rows=(Store.movements||[]).filter(r=>r&&String(r.id)===String(btn.dataset.id)&&(!r.userId||String(r.userId)===String(Store.userId)));
  if(rows.length!==1)return;
  const r=rows[0],box=btn.closest('.ag-category-edit');
  if(!box||r.tipo!=='despesa'||r.reconciliationV2||r.loanId||r.installmentId||r.commitmentId||r.obligationMovementId||alicerceDocumentoOCRSuspeito(r.descricao||''))return;
  const cat=box.querySelector('.ag-edit-cat').value,sub=box.querySelector('.ag-edit-sub').value;
  if(!alicerClassificationPairIsValid(cat,sub))return;
  r.categoria=cat;r.subcategoria=sub;r.classificationConfirmed=true;
  if(box.querySelector('.ag-edit-learn').checked&&r.estabelecimento&&r.descricao)Store.learnCorrection(r.estabelecimento,cat,sub,r.descricao);
  Store.save();showToast('Categoria corrigida. Valores e pagamentos preservados.');render();
}

function alicerceGastoEditorHTML(m,safe){
  const api=window.AlicerceGastosEditor;
  if(!api||!m||m.obligationSource!=='movement')return '';
  const found=api.get(Store,m.id);
  if(!found)return '';
  const r=found.record,status=found.status,review=api.review({...r,obligationSource:'movement'},alicerClassificationPairIsValid);
  const c=ALICERCE_CATEGORIES[r.categoria]?r.categoria:'outros';
  const sub=alicerClassificationPairIsValid(c,r.subcategoria)?r.subcategoria:c==='outros'?'nao_identificado':'';
  const categoryOptions=Object.keys(ALICERCE_CATEGORIES).map(k=>'<option value="'+safe(k)+'"'+(k===c?' selected':'')+'>'+safe(Interpreter.catDisplay(k))+'</option>').join('');
  const subOptions=(ALICERCE_CATEGORIES[c].subs||[]).map(k=>'<option value="'+safe(k)+'"'+(k===sub?' selected':'')+'>'+safe(Interpreter.subDisplay(k))+'</option>').join('');
  const method=String(r.pagamento||r.formaPagamento||r.metodoPagamento||r.paymentMethod||r.forma||'');
  const labels={pix:'Pix',dinheiro:'Dinheiro',debito:'Débito',transferencia:'Transferência',boleto:'Boleto',outro:'Outro'};
  const methods=['',...api.methods,...(method&&!api.methods.includes(method)?[method]:[])];
  const due=r.dataVencimento||r.vencimentoOriginal||(status==='pendente'?r.data:'')||'';
  const desc=alicerceDocumentoOCRSuspeito(r.descricao||'')?'':String(r.descricao||'').slice(0,120);
  const merchant=alicerceDocumentoOCRSuspeito(r.estabelecimento||r.local||'')?'':String(r.estabelecimento||r.local||'').slice(0,100);
  let h='<details class="ag-category-edit ag-expense-edit mt-2"><summary style="font-weight:750">'+icon('edit','ico-xs')+' Editar gasto</summary><form class="ag-edit-form" data-id="'+safe(r.id)+'" data-owner="'+safe(Store.userId)+'" data-signature="'+safe(found.signature)+'" onsubmit="return alicerceSalvarGastoV3(this,event)" style="display:grid;gap:10px;margin-top:12px">';
  h+='<label>Descrição<input name="description" required maxlength="120" value="'+safe(desc)+'"></label>';
  h+='<label>Estabelecimento<input name="merchant" maxlength="100" value="'+safe(merchant)+'"></label>';
  if(r.documentLocation||review?.kind==='location')h+='<label>Localização (cidade, UF)<input name="location" maxlength="65" value="'+safe(r.documentLocation||'')+'"></label>';
  h+='<div class="ocr-pair"><label>Valor (R$)<input name="amount" type="number" required min="0.01" max="1000000" step="0.01" inputmode="decimal" value="'+safe(Number(r.valor).toFixed(2))+'"></label><label>Data do lançamento<input name="date" required type="date" value="'+safe(r.data||'')+'"></label></div>';
  h+='<label>Situação<select name="status" onchange="alicerceGastoEditorStatus(this.form)">'+[['pago','Pago'],['pendente','Em aberto'],['indefinido','A confirmar']].map(([k,label])=>'<option value="'+k+'"'+(status===k?' selected':'')+'>'+label+'</option>').join('')+'</select></label>';
  h+='<label>Vencimento (se houver)<input name="dueDate" type="date" '+(status==='pendente'?'required ':'')+'value="'+safe(due)+'"></label>';
  h+='<label data-paid-field'+(status==='pago'?'':' hidden')+'>Data real do pagamento<input name="paidDate" type="date" max="'+safe(Clock.today())+'" value="'+safe(r.dataPagamento||'')+'"'+(status==='pago'?'':' disabled')+'></label>';
  if(status==='pago'&&!r.dataPagamento)h+='<p class="ag-note">Lançamento antigo sem data real de pagamento. Não preenchemos essa data por você.</p>';
  h+='<label data-paid-field'+(status==='pago'?'':' hidden')+'>Forma de pagamento<select name="method"'+(status==='pago'?'':' disabled')+'>'+methods.map(k=>'<option value="'+safe(k)+'"'+(method===k?' selected':'')+'>'+safe(k?(labels[k]||k):'Não informada')+'</option>').join('')+'</select></label>';
  h+='<label>Categoria<select name="category" onchange="alicerceGastoEditorSub(this.form)">'+categoryOptions+'</select></label><label>Subcategoria<select name="subcategory" required onchange="this.form.elements.confirmed.checked=true"><option value="">Selecione</option>'+subOptions+'</select></label>';
  if(review?.suggestion&&alicerClassificationPairIsValid(review.suggestion.c,review.suggestion.s)){
    h+='<button class="btn btn-secondary btn-sm" type="button" data-cat="'+safe(review.suggestion.c)+'" data-sub="'+safe(review.suggestion.s)+'" onclick="alicerceGastoAceitarSugestao(this)">Usar sugestão: '+safe(Interpreter.catDisplay(review.suggestion.c)+' · '+Interpreter.subDisplay(review.suggestion.s))+'</button>';
  }
  h+='<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="confirmed" style="width:auto"'+(r.classificationConfirmed!==false&&sub&&c!=='outros'?' checked':'')+'> Confirmo esta classificação</label>';
  h+='<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="learn" style="width:auto"> Lembrar para despesas iguais</label>';
  h+='<button class="btn btn-primary btn-block" type="submit">Salvar alterações</button><p class="ag-note" data-edit-error role="status"></p></form></details>';
  h+='<button type="button" class="btn btn-secondary btn-sm ag-delete-gasto" style="margin-top:10px;color:var(--negative);border-color:var(--negative)" data-id="'+safe(r.id)+'" data-owner="'+safe(Store.userId)+'" data-signature="'+safe(found.signature)+'" onclick="alicerceApagarGastoV3(this)">'+icon('trash','ico-xs')+' Apagar gasto</button>';
  const locationPatch=review?.kind==='location'?api.locationRepair(r,alicerClassificationPairIsValid):null;
  const attrs=' data-id="'+safe(r.id)+'" data-owner="'+safe(Store.userId)+'" data-signature="'+safe(found.signature)+'"';
  if(locationPatch)h='<button type="button" class="btn btn-secondary btn-sm"'+attrs+' onclick="alicerceGastoSepararCidade(this)">Separar localização · '+safe(locationPatch.documentLocation)+'</button>'+h;
  else if(review?.suggestion)h='<button type="button" class="btn btn-secondary btn-sm"'+attrs+' data-cat="'+safe(review.suggestion.c)+'" data-sub="'+safe(review.suggestion.s)+'" onclick="alicerceGastoConfirmarSugestao(this)">Confirmar '+safe(Interpreter.catDisplay(review.suggestion.c)+' · '+Interpreter.subDisplay(review.suggestion.s))+'</button>'+h;
  return h;
}
function alicerceGastoSepararCidade(btn){
  const api=window.AlicerceGastosEditor;if(!api||!btn||btn.disabled)return;
  const input={owner:btn.dataset.owner,id:btn.dataset.id,signature:btn.dataset.signature};
  const plan=api.repairLocation(Store,input,alicerClassificationPairIsValid);
  if(!plan.ok){showToast(plan.error);return;}
  const resets=plan.patch.categoria==='outros'&&plan.record.categoria!=='outros';
  if(resets&&!window.confirm('Separar a cidade e deixar a categoria a classificar? O valor, as datas e a situação do pagamento não mudarão.'))return;
  const checked=api.repairLocation(Store,input,alicerClassificationPairIsValid);if(!checked.ok){showToast(checked.error);return;}
  Object.assign(checked.record,checked.patch);
  alicercePersistirGastoV3(String(Store.userId),'Localização separada. Dados financeiros preservados.');render();
}
function alicerceGastoConfirmarSugestao(btn){
  const api=window.AlicerceGastosEditor;if(!api||!btn||btn.disabled)return;
  const input={owner:btn.dataset.owner,id:btn.dataset.id,signature:btn.dataset.signature,category:btn.dataset.cat,subcategory:btn.dataset.sub};
  const plan=api.confirmSuggestion(Store,input,alicerClassificationPairIsValid);
  if(!plan.ok){showToast(plan.error);return;}
  Object.assign(plan.record,plan.patch);
  alicercePersistirGastoV3(String(Store.userId),'Categoria confirmada. Valor e pagamento preservados.');render();
}
function alicerceGastosLoteHTML(rows,safe,money){
  const api=window.AlicerceGastosEditor;
  if(!api?.batchPreview)return '';
  const ids=rows.filter(r=>r.obligationSource==='movement').map(r=>r.id);
  const preview=api.batchPreview(Store,ids,alicerClassificationPairIsValid,alicerceDocumentoOCRSuspeito);
  if(!preview.length)return '';
  const label=(c,s)=>Interpreter.catDisplay(c||'outros')+' · '+Interpreter.subDisplay(s||'nao_identificado');
  let h='<details class="ag-category-edit mt-2" data-ag-batch><summary style="font-weight:750">Revisar sugestões do mês ('+preview.length+(preview.length===50?'+':'')+')</summary><p class="ag-note">Selecione apenas as correções certas. Valores, datas e situação dos pagamentos não serão alterados.</p>';
  h+='<div style="display:flex;gap:8px;margin:8px 0"><button type="button" class="btn btn-secondary btn-sm" onclick="alicerceGastosLoteSelecionar(this,true)">Selecionar todas</button><button type="button" class="btn btn-secondary btn-sm" onclick="alicerceGastosLoteSelecionar(this,false)">Limpar</button></div>';
  for(const row of preview){
    const q=row.request,p=row.patch,from=label(row.oldCategory,row.oldSubcategory),to=label(p.categoria||row.oldCategory,p.subcategoria||row.oldSubcategory);
    const action=row.kind==='location'?'Separar localização: '+p.documentLocation+(from!==to?' · '+to:''):from+' → '+to;
    h+='<label style="display:flex;align-items:flex-start;gap:9px;padding:10px 0;border-bottom:1px solid var(--line)"><input type="checkbox" style="width:auto;flex-shrink:0;margin-top:4px" data-batch-row data-id="'+safe(q.id)+'" data-owner="'+safe(q.owner)+'" data-signature="'+safe(q.signature)+'" data-kind="'+safe(row.kind)+'" data-cat="'+safe(q.category||'')+'" data-sub="'+safe(q.subcategory||'')+'" onchange="alicerceGastosLoteContar(this)"><span style="min-width:0;flex:1"><strong>'+safe(row.description)+'</strong><small style="display:block;color:var(--text2)">'+safe(row.date)+' · '+safe(money(row.amount))+'</small><small style="display:block;color:var(--accent)">'+safe(action)+'</small></span></label>';
  }
  h+='<button type="button" class="btn btn-primary btn-block mt-2" data-batch-apply disabled onclick="alicerceGastosLoteAplicar(this)">Aplicar selecionadas (0)</button><p data-batch-error role="status" class="ag-note"></p></details>';
  return h;
}
function alicerceGastosLoteContar(element){
  const panel=element?.closest('[data-ag-batch]');if(!panel)return;
  const count=panel.querySelectorAll('[data-batch-row]:checked').length,button=panel.querySelector('[data-batch-apply]');
  if(button){button.disabled=!count;button.textContent='Aplicar selecionadas ('+count+')';}
}
function alicerceGastosLoteSelecionar(btn,selected){
  const panel=btn.closest('[data-ag-batch]');if(!panel)return;
  panel.querySelectorAll('[data-batch-row]').forEach(el=>el.checked=!!selected);
  alicerceGastosLoteContar(panel);
}
function alicerceGastosLoteAplicar(btn){
  const panel=btn.closest('[data-ag-batch]'),api=window.AlicerceGastosEditor;
  if(!panel||!api?.batchPlan||btn.disabled)return;
  const requests=[...panel.querySelectorAll('[data-batch-row]:checked')].map(el=>({id:el.dataset.id,owner:el.dataset.owner,signature:el.dataset.signature,kind:el.dataset.kind,category:el.dataset.cat,subcategory:el.dataset.sub}));
  const result=api.batchPlan(Store,requests,alicerClassificationPairIsValid,alicerceDocumentoOCRSuspeito);
  if(!result.ok){panel.querySelector('[data-batch-error]').textContent=result.error;return;}
  btn.disabled=true;
  for(const plan of result.plans)Object.assign(plan.record,plan.patch);
  alicercePersistirGastoV3(String(Store.userId),result.plans.length+' correções aplicadas. Valores e pagamentos preservados.');render();
}
function alicerceGastoEditorStatus(form){
  const paid=form.elements.status.value==='pago';
  form.querySelectorAll('[data-paid-field]').forEach(el=>{el.hidden=!paid;el.querySelector('input,select').disabled=!paid;});
  form.elements.dueDate.required=form.elements.status.value==='pendente';
}
function alicerceGastoEditorSub(form){
  form.elements.subcategory.replaceChildren(new Option('Selecione',''),...(ALICERCE_CATEGORIES[form.elements.category.value]?.subs||[]).map(k=>new Option(Interpreter.subDisplay(k),k)));
  form.elements.confirmed.checked=false;
}
function alicerceGastoAceitarSugestao(btn){
  const form=btn.form;
  if(!form||!alicerClassificationPairIsValid(btn.dataset.cat,btn.dataset.sub))return;
  form.elements.category.value=btn.dataset.cat;alicerceGastoEditorSub(form);
  form.elements.subcategory.value=btn.dataset.sub;form.elements.confirmed.checked=true;
}
function alicercePersistirGastoV3(owner,message){
  const promise=Repository.set(owner,'movements',Store.movements);
  showToast(message);
  Promise.resolve(promise).then(result=>{
    if(String(Store.userId)===owner&&(result?.ok===false||result?.semNuvem))showToast('Alteração neste aparelho. Não foi possível confirmar a sincronização na nuvem.');
  }).catch(()=>{if(String(Store.userId)===owner)showToast('Alteração local. Confira a sincronização.');});
}
function alicerceAplicarCorrecaoGastoV3(owner,record,patch,learn){
  if(String(Store.userId)!==owner||!record||record.userId&&String(record.userId)!==owner||!Store.movements.includes(record))return false;
  Object.assign(record,patch);
  if(learn&&patch.classificationConfirmed&&record.estabelecimento&&record.descricao)Store.learnCorrection(record.estabelecimento,record.categoria,record.subcategoria,record.descricao);
  alicercePersistirGastoV3(owner,'Gasto corrigido.');
  return true;
}
function alicerceSalvarGastoV3(form,event){
  event.preventDefault();
  const api=window.AlicerceGastosEditor;if(!api||!form||!Store.userId)return false;
  const v=name=>form.elements[name]?.value||'',error=form.querySelector('[data-edit-error]');
  const request={owner:form.dataset.owner,id:form.dataset.id,signature:form.dataset.signature,description:v('description'),merchant:v('merchant'),location:form.elements.location?v('location'):undefined,amount:v('amount'),date:v('date'),dueDate:v('dueDate'),paidDate:v('status')==='pago'?v('paidDate'):'',status:v('status'),method:v('status')==='pago'?v('method'):'',category:v('category'),subcategory:v('subcategory'),confirmed:form.elements.confirmed.checked};
  const plan=api.edit(Store,request,alicerClassificationPairIsValid,Clock.today(),alicerceDocumentoOCRSuspeito);
  if(!plan.ok){error.textContent=plan.error;return false;}
  const owner=String(Store.userId),before=plan.record;
  const changedMoney=Number(before.valor)!==plan.patch.valor||api.state(before)!==plan.patch.status||before.data!==plan.patch.data||String(before.dataPagamento||'')!==String(plan.patch.dataPagamento===undefined?before.dataPagamento||'':plan.patch.dataPagamento);
  if(changedMoney&&!window.confirm('Salvar a correção? Os totais e o saldo serão recalculados com os dados informados.'))return false;
  const checked=api.edit(Store,request,alicerClassificationPairIsValid,Clock.today(),alicerceDocumentoOCRSuspeito);
  if(!checked.ok){error.textContent=checked.error;return false;}
  if(!alicerceAplicarCorrecaoGastoV3(owner,checked.record,checked.patch,form.elements.learn.checked)){error.textContent='O lançamento mudou. Abra a correção novamente.';return false;}
  if(Store.screen==='gastos'){
    const d=checked.patch.status==='pago'?(checked.record.dataPagamento||checked.record.data):checked.record.dataVencimento||checked.record.data;
    Store.screenData={...(Store.screenData||{}),gastosView:'month',month:Number(d.slice(5,7)),year:Number(d.slice(0,4)),movementId:checked.record.id,obligationSource:'movement',gastosCategoria:''};
  }
  render();return false;
}
function alicerceApagarGastoV3(btn){
  const api=window.AlicerceGastosEditor;if(!api||!btn||btn.disabled)return;
  const request={owner:btn.dataset.owner,id:btn.dataset.id,signature:btn.dataset.signature};
  const plan=api.remove(Store,request);
  if(!plan.ok){showToast(plan.error);return;}
  const r=plan.record,desc=alicerceDocumentoOCRSuspeito(r.descricao||'')?'Documento com leitura incorreta':String(r.descricao||'Gasto').slice(0,120);
  const items=r.analysis?.items?.length?' Os produtos vinculados a este comprovante também deixarão de aparecer.':'';
  if(!window.confirm('Apagar '+desc+' — '+fmtMoney(r.valor)+'? '+(plan.status==='pago'?'O total pago e o saldo registrado serão recalculados.':'A exclusão não quita uma conta fora do aplicativo.')+items+' A exclusão é permanente.'))return;
  const checked=api.remove(Store,request);if(!checked.ok){showToast(checked.error);return;}
  btn.disabled=true;
  Store.movements=Store.movements.filter(m=>m!==checked.record);
  if(Store.screenData?.movementId===r.id)Store.screenData.movementId='';
  if(AlicerceIA._pendingFinancialReview?.current?.source==='movement'&&String(AlicerceIA._pendingFinancialReview.current.id)===String(r.id))AlicerceIA._pendingFinancialReview=null;
  alicercePersistirGastoV3(String(Store.userId),'Gasto apagado. Totais atualizados.');
  render();
}

function alicerceCompromissoCategoriaRecord(id,owner){
  if(!owner||String(Store.userId)!==String(owner))return null;
  const found=(Store.commitments||[]).filter(r=>r&&String(r.id)===String(id)&&(!r.userId||String(r.userId)===String(owner))&&r.tipo==='compromisso'&&!r.expenseMovementId&&!r.personId);
  if(found.length!==1||(Store.movements||[]).some(r=>r&&String(r.commitmentId||'')===String(id)))return null;
  return found[0];
}
function alicerceCategoriaCompromissoHTML(m,safe){
  const r=alicerceCompromissoCategoriaRecord(m.id,Store.userId);if(!r)return '';
  const valid=alicerClassificationPairIsValid(r.categoria,r.subcategoria),cat=valid?r.categoria:'outros',sub=valid?r.subcategoria:'nao_identificado';
  const opts=Object.keys(ALICERCE_CATEGORIES).map(c=>'<option value="'+safe(c)+'"'+(c===cat?' selected':'')+'>'+safe(Interpreter.catDisplay(c))+'</option>').join('');
  const subs=ALICERCE_CATEGORIES[cat].subs.map(c=>'<option value="'+safe(c)+'"'+(c===sub?' selected':'')+'>'+safe(Interpreter.subDisplay(c))+'</option>').join('');
  return '<details class="ag-category-edit mt-2"><summary>Corrigir categoria do compromisso</summary><label>Categoria<select class="ag-edit-cat" onchange="alicerceEditarSubcategoria(this)">'+opts+'</select></label><label>Subcategoria<select class="ag-edit-sub">'+subs+'</select></label><button type="button" class="btn btn-secondary btn-sm" data-id="'+safe(r.id)+'" data-owner="'+safe(Store.userId)+'" data-old-cat="'+safe(r.categoria||'')+'" data-old-sub="'+safe(r.subcategoria||'')+'" onclick="alicerceSalvarCategoriaCompromisso(this)">Salvar categoria</button></details>';
}
function alicerceSalvarCategoriaCompromisso(btn){
  const r=alicerceCompromissoCategoriaRecord(btn.dataset.id,btn.dataset.owner),box=btn.closest('.ag-category-edit');
  if(!r||!box||String(r.categoria||'')!==btn.dataset.oldCat||String(r.subcategoria||'')!==btn.dataset.oldSub){showToast('Compromisso alterado. Abra novamente.');return;}
  const cat=box.querySelector('.ag-edit-cat').value,sub=box.querySelector('.ag-edit-sub').value;
  if(!alicerClassificationPairIsValid(cat,sub))return;
  r.categoria=cat;r.subcategoria=sub;r.classificationConfirmed=cat!=='outros';r.classificationSource='user-confirmed';
  Store.save();showToast('Categoria corrigida. Valor e pagamento preservados.');render();
}

function changeGastosWorkspace(view){
  if(Store.screen!=='gastos'||!['month','debts'].includes(view))return;
  Store.screenData=Object.assign({},Store.screenData||{},{gastosView:view,debtKey:'',movementId:''});
  render();
}
function renderGastos(){
  const filter=Store.screenData||{};
  if(filter.gastosView==='cardHistory')return renderCartoes();
  const now=Clock.now();
  const selectedMonth=Number(filter.month);
  const selectedYear=Number(filter.year);
  const month=Number.isInteger(selectedMonth)&&selectedMonth>=1&&selectedMonth<=12?selectedMonth:now.getMonth()+1;
  const year=Number.isInteger(selectedYear)&&selectedYear>=2000?selectedYear:now.getFullYear();
  const monthStr=year+'-'+String(month).padStart(2,'0');
  const mn=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  const money=v=>fmtMoney(Number(v)||0);
  const safe=v=>esc(String(v===undefined||v===null?'':v));
  const categoryPair=m=>window.AlicerceCategoryCatalog.resolve(m.categoria,m.subcategoria);

  const movements=(Store.movements||[]).filter(m=>
    m&&(!m.userId||String(m.userId)===String(Store.userId))&&m.tipo==='despesa'&&m.data&&String(m.data).slice(0,7)===monthStr
  ).map(m=>Object.assign({},m,{obligationSource:'movement'}));

  const cardRows=(Store.installments||[]).filter(i=>
    i&&(!i.userId||String(i.userId)===String(Store.userId))&&i.tipo==='cartao'&&i.compraId&&i.data&&
    String(i.data).slice(0,7)===monthStr&&Number(i.valor)>0
  ).map(i=>({
    id:i.id,compraId:i.compraId,cardId:i.cardId,loanId:i.loanId||'',
    fromCard:!!i.fromCard,categoria:i.categoria||'outros',
    subcategoria:i.subcategoria||'outros',
    descricao:i.descricao||'Compra no cartão',
    local:i.local||'',estabelecimento:i.local||'',data:i.data,
    dataCompra:i.dataCompra||'',valor:Number(i.valor)||0,
    parcelaAtual:i.parcelaAtual||1,parcelas:i.parcelas||1,
    responsavel:i.responsavel||'',hora:i.hora||i.time||'',tipo:'cartao',status:i.status,dataPagamento:i.dataPagamento||'',userId:i.userId,cashMovementId:i.cashMovementId,obligationSource:'installment'
  }));

  const futurePending=alicerceObrigacoesEmAberto(Store).filter(i=>String(i.data).slice(0,7)===monthStr);
  const key=x=>x.obligationSource+':'+String(x.id||'');
  const base=movements.concat(cardRows);
  const existing=new Set(base.filter(x=>x.id).map(key));
  const ledger=window.AlicerceFinanceV2?window.AlicerceFinanceV2.month(Store,monthStr,Clock.today()):null;
  const spendingItems=ledger?ledger.rows.map(r=>Object.assign({},r,{data:r.periodDate})):base.concat(futurePending.filter(x=>!x.id||!existing.has(key(x))));
  const futureTotal=ledger?ledger.pendingCents/100:futurePending.reduce((total,i)=>total+(Number(i.valor)||0),0);
  const categories={};
  let totalMonth=0;

  spendingItems.forEach(m=>{
    if(!m||!m.data||String(m.data).slice(0,7)!==monthStr)return;
    const value=Number(m.valor)||0;
    if(alicerceGastoStatus(m)!=='pago')return;
    totalMonth+=value;
    const {category:cat,subcategory:sub}=categoryPair(m);
    if(!categories[cat])categories[cat]={total:0,subs:{}};
    categories[cat].total+=value;
    categories[cat].subs[sub]=(Number(categories[cat].subs[sub])||0)+value;
  });

  if(ledger)totalMonth=ledger.paidCents/100;
  const priority=r=>({atrasado:0,pendente:1,indefinido:2,pago:3})[gastoState(r)]??4;
  const allItems=spendingItems.filter(m=>
    m&&m.data&&String(m.data).slice(0,7)===monthStr
  ).sort((a,b)=>{
    const order=priority(a)-priority(b);
    if(order)return order;
    const d=String(b.data||'').localeCompare(String(a.data||''))*(a.status==='pendente'?-1:1);
    if(d!==0)return d;
    return String(b.hora||b.time||'').localeCompare(String(a.hora||a.time||''));
  });

  const selected=Store.screenData&&Store.screenData.gastosCategoria
    ?Store.screenData.gastosCategoria:'';
  const categoryKeys=Object.keys(categories).sort((a,b)=>categories[b].total-categories[a].total);
  const filterCategoryKeys=Array.from(new Set(allItems.map(m=>categoryPair(m).category))).sort((a,b)=>Interpreter.catDisplay(a).localeCompare(Interpreter.catDisplay(b)));
  const activeCategory=filterCategoryKeys.includes(selected)?selected:'';
  const filtered=activeCategory?allItems.filter(m=>categoryPair(m).category===activeCategory):allItems;

  const debts=filter.gastosView==='debts'&&window.AliciaDebtFollowup&&typeof AliciaDebtFollowup.workspaceDebtSummary==='function';
  let html='<div id="alicerce-gastos-screen" data-day="'+Clock.today()+'" class="content al-gastos-premium'+(debts?'':' ag-v4')+'">';
  html+='<header class="ag-head"><h1>Gastos</h1>'+(debts?'<button type="button" class="ag-orb" aria-label="Conversar com Alicia" onclick="go(\'assistente\')">'+aliciaOrb()+'</button>':'<button type="button" class="ag-export" onclick="generateGastosPDF()" aria-label="Exportar extrato do mês em PDF">'+icon('file','ico-sm')+' PDF</button>')+'</header>';
  html+='<div class="ag-workspace-tabs" role="group" aria-label="Consultar gastos"><button type="button" aria-pressed="'+(!debts)+'" onclick="changeGastosWorkspace(\'month\')">Gastos do mês</button><button type="button" aria-pressed="'+!!debts+'" onclick="changeGastosWorkspace(\'debts\')">Todas as dívidas</button></div>';
  if(debts){
    const owned=r=>r&&(!r.userId||String(r.userId)===String(Store.userId));
    const hasCardHistory=(Store.cards||[]).some(owned)||(Store.installments||[]).some(r=>owned(r)&&r.tipo==='cartao');
    const history=hasCardHistory?'<button type="button" class="btn btn-secondary btn-sm mt-3" data-card-history onclick="go(\'cartoes\')">'+icon('file','ico-sm')+' '+(Store.lang==='en'?'Card statements and installments':Store.lang==='es'?'Facturas y cuotas anteriores':'Faturas e parcelas de cartão')+'</button>':'';
    return html+AliciaDebtFollowup.workspaceDebtSummary()+history+'</div>';
  }
  const lateAmount=(ledger?.overdueCents||0)/100;
  const onTimeAmount=Math.max(0,futureTotal-lateAmount),knownTotal=totalMonth+futureTotal;
  html+='<section class="ag-hero ag-finance-hero" aria-label="Resumo dos gastos do mês">';
  html+='<div class="ag-period"><button type="button" onclick="changeMonth(-1)" aria-label="Mês anterior">'+icon('back','ico-sm')+'</button><strong>'+safe(mn[month-1])+' de '+year+'</strong><button type="button" onclick="changeMonth(1)" aria-label="Próximo mês">'+icon('arrowRight','ico-sm')+'</button></div>';
  html+='<div class="ag-hero-total"><button type="button" data-gasto-filter="pago" onclick="selectGastoSummaryStatus(this)"><small>Pago no mês</small><strong>'+money(totalMonth)+'</strong></button></div>';
  if(knownTotal>0)html+='<div class="ag-hero-meter" role="img" aria-label="Proporção de gastos pagos, em aberto no prazo e atrasados">'+[[totalMonth,'paid'],[onTimeAmount,'open'],[lateAmount,'late']].filter(([amount])=>amount>0).map(([amount,color])=>'<span class="ag-meter-'+color+'" style="width:'+(amount/knownTotal*100)+'%"></span>').join('')+'</div>';
  html+='<div class="ag-balance-grid"><button type="button" data-gasto-filter="pendente" onclick="selectGastoSummaryStatus(this)"><small>Falta pagar no mês</small><strong class="ag-tot-open">'+money(futureTotal)+'</strong></button><button type="button" data-late="'+(lateAmount>0)+'" data-gasto-filter="atrasado" onclick="selectGastoSummaryStatus(this)"><small>Dos quais em atraso</small><strong>'+money(lateAmount)+'</strong></button></div>';
  if(ledger&&ledger.unknown.length)html+='<button type="button" class="ag-hero-unknown" data-gasto-filter="indefinido" onclick="selectGastoSummaryStatus(this)"><span>A confirmar<small>Fora dos totais acima</small></span><strong>'+money(ledger.unknownCents/100)+' ›</strong></button>';
  html+='</section>';
  const legacyPaid=ledger?.paid.filter(r=>r.obligationSource!=='movement').reduce((n,r)=>n+r.amountCents,0)||0;
  if(legacyPaid)html+='<p class="ag-note ag-legacy-note">Inclui '+money(legacyPaid/100)+' marcados como pagos sem saída vinculada no caixa.</p>';
  const palette={comida:'#f0ba76',transporte:'#82b3f7',moradia:'#ac9ce8',servicos:'#6ccfc6',trabalho:'#9eaaf0',saude:'#eb95b0',vestuario:'#c5a1db',lazer:'#edab8b',dividas:'#e8a373',viagens:'#83c5e0',beleza:'#e6a4cb',eletronicos:'#92a7e8',financeiro:'#b0bdcf',presentes:'#e4a8af',animais:'#a3be9a',casa_dia_a_dia:'#92c0b5',familia:'#a6c999',educacao:'#a4b8e6',outros:'#a9b8cf'};
  const colorFor=cat=>Object.hasOwn(palette,cat)?palette[cat]:palette.outros;
  const catEntries=categoryKeys.filter(cat=>categories[cat].total>0);
  const catTotal=catEntries.reduce((sum,cat)=>sum+categories[cat].total,0);
  if(catTotal>0){
    const lead=catEntries[0],share=cat=>Math.round(categories[cat].total/catTotal*100);
    html+='<details class="ag-category-panel" id="ag-categories"><summary><span><strong>Onde o dinheiro foi gasto</strong><small>'+safe(Interpreter.catDisplay(lead))+' · '+share(lead)+'% do total pago</small></span><span class="ag-caret">'+icon('chevronDown','ico-sm')+'</span><span class="ag-category-bar" role="img" aria-label="Distribuição dos gastos pagos por categoria">';
    catEntries.forEach(cat=>{html+='<span style="width:'+(100*categories[cat].total/catTotal)+'%;background:'+colorFor(cat)+'"></span>';});
    html+='</span></summary><div class="ag-category-legend">';
    catEntries.forEach(cat=>{html+='<button type="button" data-cat="'+safe(cat)+'" onclick="selectGastoPaidCategory(this)" aria-label="Ver gastos pagos em '+safe(Interpreter.catDisplay(cat))+'"><span class="ag-color" style="background:'+colorFor(cat)+'"></span><span>'+safe(Interpreter.catDisplay(cat))+'<small class="ag-legend-share">'+share(cat)+'% do total pago</small></span><strong>'+money(categories[cat].total)+'</strong>'+icon('arrowRight','ico-xs')+'</button>';});
    html+='</div></details>';
  }
  html+=renderGastoManual(true);
  // Search, status, review and category are local filters; no screen redirection or financial mutation.
  const reviewCount=allItems.filter(m=>window.AlicerceGastosEditor?.review(m,alicerClassificationPairIsValid)).length;
  const batchHTML=reviewCount?alicerceGastosLoteHTML(allItems,safe,money):'';
  html+='<section class="ag-card ag-list"><div class="ag-section-head"><h2>Extrato</h2><span class="ag-visible-count" aria-live="polite">'+filtered.length+(filtered.length===1?' lançamento':' lançamentos')+'</span></div>';
  if(allItems.length){
    html+='<label class="ag-search">'+icon('search','ico-sm')+'<input type="search" placeholder="Buscar gasto" aria-label="Buscar gasto" oninput="gastoSearch(this)"></label>';
    html+='<div class="ag-status-filter" role="group" aria-label="Filtrar por situação">'+[['','Todos'],['pago','Pago'],['pendente','Aberto'],['atrasado','Atrasado'],['indefinido','A confirmar']].map(([state,label])=>'<button type="button" data-state="'+state+'" aria-pressed="'+(!state)+'" onclick="filterGastoStatus(this)">'+label+'</button>').join('')+'</div>';
    html+='<div class="ag-filter-tools"><label class="ag-category-select"><select class="ag-category-filter" aria-label="Filtrar gastos por categoria" onchange="gastoCategoryFilter(this)"><option value="">Todas as categorias</option>'+filterCategoryKeys.map(cat=>'<option value="'+safe(cat)+'"'+(activeCategory===cat?' selected':'')+'>'+safe(Interpreter.catDisplay(cat))+'</option>').join('')+'</select></label>';
    if(reviewCount)html+='<button class="ag-review-filter" type="button" data-review-filter aria-pressed="false" onclick="alicerceFiltrarRevisaoGastos(this)">'+icon('alert','ico-xs')+'A revisar · '+reviewCount+'</button>';
    html+='</div>'+batchHTML+'<p hidden class="ag-filter-empty">Nenhum lançamento corresponde aos filtros.</p>';
  }else html+='<div class="ag-empty-period">'+icon('wallet')+'<strong>Nenhum gasto neste mês</strong><span>Use Novo gasto para registrar uma despesa.</span></div>';

  let previousGroup='';
  allItems.forEach((m,index)=>{
    const rowState=gastoState(m);
    const group=rowState==='pago'?'pago:'+String(m.data).slice(0,10):rowState;
    if(group!==previousGroup){
      if(previousGroup)html+='</div></section>';
      const label=rowState==='pago'?String(m.data).slice(8,10)+' de '+mn[month-1]:({atrasado:'Em atraso',pendente:'Em aberto',indefinido:'A confirmar'})[rowState]||'Outros lançamentos';
      html+='<section class="ag-ledger-group"><h3 class="ag-group-title" data-group="'+safe(rowState)+'">'+safe(label)+'</h3><div class="ag-group-rows">';
      previousGroup=group;
    }

    const isCard=!!(m.compraId||m.cardId||m.tipo==='cartao');
    const card=(Store.cards||[]).find(c=>c&&String(c.id)===String(m.cardId));
    const nomeCartao=card?(card.nome||card.name||card.apelido||'Cartão'):'Cartão';
    const categoryView=categoryPair(m);
    const categoria=Interpreter.catDisplay(categoryView.category);
    const subcategoria=Interpreter.subDisplay(categoryView.subcategory);
    const produto=m.descricao||m.item||'Despesa';
    const needsReview=window.AlicerceGastosEditor?.review(m,alicerClassificationPairIsValid);
    const documentoSuspeito=!isCard&&alicerceDocumentoOCRSuspeito(produto);
    const local=m.local||m.estabelecimento||'';
    const rawMethod=m.pagamento||m.formaPagamento||m.metodoPagamento||m.paymentMethod||m.forma||'';
    const pagamento=({pix:'Pix',dinheiro:'Dinheiro',debito:'Débito',transferencia:'Transferência',boleto:'Boleto',outro:'Outro'})[rawMethod]||rawMethod;
    const responsavel=String(m.responsavel||'').trim();
    const emprestado=!!(m.fromCard||m.loanId||(responsavel&&responsavel.toLowerCase()!=='eu'));
    let meio=isCard?(emprestado?'Cartão emprestado':'Cartão')+' · '+nomeCartao:pagamento;
    if(isCard&&emprestado&&responsavel)meio+=' · '+responsavel;
    const parts=String(m.data||'').slice(0,10).split('-');
    const dataLabel=parts.length===3?parts[2]+'/'+parts[1]+'/'+parts[0]:String(m.data||'');
    const detail=window.AliciaDebtFollowup&&AliciaDebtFollowup.workspaceDisplay?AliciaDebtFollowup.workspaceDisplay(m,false):{dateLine:dataLabel};

    const isSelected=filter.movementId&&String(filter.movementId)===String(m.id)&&(!filter.obligationSource||filter.obligationSource===m.obligationSource);
    html+='<details class="ag-item" data-cat="'+safe(categoryView.category)+'" data-review="'+!!needsReview+'" data-search="'+safe([needsReview?.label,documentoSuspeito?'Documento com leitura incorreta':produto,categoria,subcategoria,local,m.documentLocation,meio,detail.dateLine].filter(Boolean).join(' '))+'"'+(isSelected?' open':'')+'>';
    html+='<summary class="gastos-item-summary" onpointerdown="gastoDragStart(event)" onpointermove="gastoDragMove(event)" onpointerup="gastoDragEnd(event)" onpointercancel="gastoDragEnd(event)" onclick="if(event.detail && performance.now() &lt; this.suppressUntil)event.preventDefault()">';
    html+='<span class="ag-item-icon" style="--ag-cat:'+colorFor(categoryView.category)+'">'+gastosIconeCategoria(categoryView.category)+'</span>';
    html+='<span class="gastos-item-copy">';
    html+='<span class="gastos-item-title">'+(documentoSuspeito?'Documento com leitura incorreta':safe(produto))+'</span>';
    html+='<span class="gastos-item-subtitle">'+safe(categoria)+(subcategoria&&subcategoria!==categoria&&subcategoria.toLowerCase()!=='outros'?' · '+safe(subcategoria):'')+(meio?' · '+safe(meio):'')+'</span>';
    if(local&&!String(produto).toLocaleLowerCase('pt-BR').includes(String(local).toLocaleLowerCase('pt-BR'))&&!documentoSuspeito)html+='<span class="ag-merchant-line">'+safe(local)+'</span>';
    if(m.documentLocation)html+='<span class="ag-merchant-line">'+safe(m.documentLocation)+'</span>';
    if(rowState!=='pago')html+='<span class="gastos-item-subtitle">'+safe(detail.dateLine)+'</span>';
    if(needsReview)html+='<span class="ag-review-hint">'+icon('alert','ico-xs')+safe(needsReview.label)+'</span>';
    if(detail.partial)html+='<span class="ag-row-progress"><span style="width:'+detail.percent+'%"></span></span><span class="ag-row-paid">'+safe(detail.partialLabel)+'</span>';
    html+='</span><span class="gastos-item-side">'+(detail.amountLabel?'<span class="ag-amount-label">'+safe(detail.amountLabel)+'</span>':'')+'<span class="gastos-item-amount">'+money(m.valor)+'</span>'+alicerceGastoStatusHTML(m)+'<span class="gastos-item-detail-hint">'+icon('chevronDown','ico-xs')+'</span></span>';
    html+='</summary>';
    html+='<div class="gastos-item-details">'+gastoQuickHTML(m,safe);
    const pair=(label,value)=>'<div><span>'+safe(label)+'</span><strong>'+safe(value)+'</strong></div>';
    html+='<div class="ag-detail-grid">'+pair('Categoria',categoria+(subcategoria&&subcategoria!==categoria?' · '+subcategoria:''))+pair('Data',detail.dateLine);
    if(local)html+=pair('Estabelecimento',local);
    if(m.documentLocation)html+=pair('Localização',m.documentLocation);
    if(meio)html+=pair('Pagamento',meio);
    if(detail.dueLine)html+=pair('Vencimento',detail.dueLine.replace(/^Vencimento:\s*/,''));
    if(detail.partial)html+=pair('Pagamento parcial',detail.partialLabel+' · Restante: '+money(m.valor));
    if(Number(m.parcelas)>1)html+=pair('Parcela',(m.parcelaAtual||1)+' de '+m.parcelas);
    if(m.dataCompra)html+=pair('Data da compra',String(m.dataCompra).slice(0,10).split('-').reverse().join('/'));
    if(m.hora||m.time)html+=pair('Horário',m.hora||m.time);
    html+='</div>';
    if(m.status==='pago'&&m.obligationSource!=='movement')html+='<p class="ag-note">Sem saída vinculada no caixa. Confira antes de registrar outro pagamento.</p>';
    html+=alicerceConciliacaoHTML(m,safe,money);
    const edit=alicerceGastoEditorHTML(m,safe)||(window.AliciaDebtFollowup&&AliciaDebtFollowup.workspaceCorrection?AliciaDebtFollowup.workspaceCorrection(m):'');
    html+=edit||'';
    if(m.obligationSource==='commitment')html+=alicerceCategoriaCompromissoHTML(m,safe);
    if(m.obligationSource==='movement'&&!window.AlicerceGastosEditor?.get(Store,m.id))html+='<p class="ag-note">Lançamento vinculado. Não é possível apagar isoladamente.</p>';
    if(!edit&&(m.obligationSource==='commitment'||(m.obligationSource==='installment'&&!isCard)))html+='<button type="button" class="btn btn-secondary btn-sm mt-2" data-date="'+safe(m.data)+'" onclick="go(\'calendario\',{month:Number(this.dataset.date.slice(5,7)),year:Number(this.dataset.date.slice(0,4)),selectedDate:this.dataset.date})">Ver no calendário</button>';

    if(documentoSuspeito){
      html+='<div style="margin-top:10px;color:var(--negative);font-weight:750">A descrição parece conter texto OCR de uma fatura inteira. Confira valor, data e situação do pagamento: podem estar incorretos.</div>';
      html+='<p class="ag-note">Use Editar gasto ou Apagar gasto, quando não houver vínculos.</p>';
    }
    html+='</div></details>';
  });

  if(previousGroup)html+='</div></section>';
  html+='</section>';
  html+='</div>';
  return html;
}


/* ALICERCE_GASTOS_RECOVERY_V2
   Recovery is read-only: no mutation of financial records on render failure.
   Preserve existing primary view; isolate malformed records and keep navigation usable. */
const alicerceRenderGastosPrincipal=renderGastos;
renderGastos=function(){
  try{
    return alicerceRenderGastosPrincipal();
  }catch(error){
    console.error('[Alicerce Gastos] Falha ao montar tela principal:',error);
    try{
      const safe=value=>esc(String(value===null||value===undefined?'':value));
      const money=value=>fmtMoney(Number(value)||0);
      const now=Clock.now();
      const data=Store.screenData||{};
      const month=(Number.isInteger(Number(data.month))&&Number(data.month)>=1&&Number(data.month)<=12)?Number(data.month):now.getMonth()+1;
      const year=(Number.isInteger(Number(data.year))&&Number(data.year)>=2000)?Number(data.year):now.getFullYear();
      const period=year+'-'+String(month).padStart(2,'0');
      const movements=Array.isArray(Store.movements)?Store.movements:[];
      const installments=Array.isArray(Store.installments)?Store.installments:[];
      const rows=[];
      movements.forEach(m=>{
        try{
          if(m&&m.tipo==='despesa'&&String(m.data||'').slice(0,7)===period)
            rows.push({id:m.id,descricao:m.descricao||m.item||'Despesa',data:m.data,valor:Number(m.valor)||0,cat:m.categoria||'outros',status:m.status});
        }catch(e){console.warn('[Alicerce Gastos] Registro ignorado:',e)}
      });
      installments.forEach(i=>{
        try{
          if(i&&i.tipo==='cartao'&&i.compraId&&String(i.data||'').slice(0,7)===period)
            rows.push({id:i.id,descricao:i.descricao||'Compra no cartão',data:i.data,valor:Number(i.valor)||0,cat:i.categoria||'outros',status:i.status});
        }catch(e){console.warn('[Alicerce Gastos] Parcela ignorada:',e)}
      });
      rows.sort((a,b)=>String(b.data||'').localeCompare(String(a.data||'')));
      const total=rows.reduce((sum,m)=>sum+(alicerceGastoStatus(m)==='pago'?(Number(m.valor)||0):0),0);
      let html='<main class="content" id="alicerce-gastos-screen" style="padding:18px 16px 110px;max-width:460px;margin:auto">';
      html+='<h2 style="margin-bottom:10px">Meus gastos</h2>';
      html+='<div style="display:flex;gap:10px;align-items:center;margin-bottom:18px"><button class="btn btn-secondary btn-sm" onclick="changeMonth(-1)" aria-label="Mês anterior">‹</button><strong>'+String(month).padStart(2,'0')+'/'+year+'</strong><button class="btn btn-secondary btn-sm" onclick="changeMonth(1)" aria-label="Próximo mês">›</button></div>';
      html+='<div class="card" style="padding:16px;margin-bottom:16px"><div style="font-size:12px;opacity:.7">Total pago no mês</div><strong style="font-size:26px">'+money(total)+'</strong><div style="font-size:12px;opacity:.7">'+rows.length+' lançamento(s)</div></div>';
      html+='<div role="status" style="font-size:12px;line-height:1.5;margin:14px 0;padding:12px;border:1px solid var(--line);border-radius:12px">Exibição simplificada temporária. Seus lançamentos não foram alterados. Algumas informações podem não aparecer aqui.</div>';
      if(!rows.length)html+='<p>Nenhum gasto registrado neste mês.</p>';
      rows.forEach(m=>{
        html+='<div style="padding:14px 0;border-bottom:1px solid var(--line)">'+alicerceGastoStatusHTML(m)+'<div style="display:flex;justify-content:space-between;gap:12px"><strong style="overflow-wrap:anywhere">'+safe(m.descricao)+'</strong><strong style="white-space:nowrap">'+money(m.valor)+'</strong></div><div style="font-size:12px;opacity:.68;margin-top:5px">'+safe(String(m.data||'').slice(0,10))+' · '+safe(m.cat)+'</div></div>';
      });
      html+='<button type="button" class="btn btn-secondary mt-3" onclick="go(\'home\')">Voltar ao início</button></main>';
      return html;
    }catch(recoveryError){
      console.error('[Alicerce Gastos] Recuperação falhou:',recoveryError);
      return '<main class="content"><h2>Meus gastos</h2><p>Não foi possível exibir os lançamentos agora. Nenhum registro foi alterado.</p><button class="btn btn-primary" onclick="go(\'home\')">Voltar ao início</button></main>';
    }
  }
};

function alicerceExcluirLancamentoOcrIncorreto(id){
  const found=window.AlicerceGastosEditor?.get(Store,id);
  if(!found||!alicerceDocumentoOCRSuspeito(found.record.descricao||'')){showToast('Não é possível excluir este lançamento isoladamente.');return;}
  alicerceApagarGastoV3({dataset:{id:String(id),owner:String(Store.userId),signature:found.signature},disabled:false});
}
function filtrarGastosCategoria(categoria){
  if(!Store.screenData)Store.screenData={};
  Store.screenData.gastosCategoria=categoria||'';
  render();
  document.querySelector('.ag-list')?.scrollIntoView({block:'start'});
}

function toggleGastoSub(id){
  const el=document.getElementById(id);
  if(!el)return;
  el.style.display=el.style.display==='none'?'block':'none';
}
function changeMonth(dir){
  const now=Clock.now();
  const previous=Store.screenData||{};
  const month=Number(previous.month);
  const year=Number(previous.year);
  const baseMonth=Number.isInteger(month)&&month>=1&&month<=12?month:now.getMonth()+1;
  const baseYear=Number.isInteger(year)&&year>=2000?year:now.getFullYear();
  const shift=dir>0?1:-1;
  const next=new Date(baseYear,baseMonth-1+shift,1);
  Store.screenData=Object.assign({},previous,{month:next.getMonth()+1,year:next.getFullYear(),gastosCategoria:''});
  render();
}

