/*
 * Alicia — acompanhamento de contas, compromissos e vencimentos
 * Usa exclusivamente os stores existentes do Alicerce.
 * Não marca pagamentos sem uma resposta explícita da pessoa.
 */
(function (root) {
  'use strict';

  if (root.AliciaDebtFollowup) return;

  var PAYMENT_KEY_PREFIX = 'payment:';
  var DEBT_KEYWORDS = /\b(conta|boleto|fatura|divida|debito|aluguel|energia|agua|luz|internet|telefone|mensalidade|imposto|iptu|ipva|seguro|condominio|financiamento|consorcio|parcela)\b/;
  var APPOINTMENT_WORDS = /\b(compromisso|consulta|reuniao|encontro|visita|dentista|medico|medica)\b/;
  var CANCEL_WORDS = /^(cancelar|cancela|deixa|deixa pra la|nao quero|esquece|voltar)$/;

  function normalize(value) {
    return String(value || '').toLowerCase().normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }

  function greetingForLocalTime() {
    var hour = new Date().getHours();
    if (hour >= 5 && hour < 12) return 'Bom dia';
    if (hour >= 12 && hour < 18) return 'Boa tarde';
    return 'Boa noite';
  }

  function keepDraft(d){
    if(!Store.userId)return;
    try{
      const key='alicia:debt:1:'+Store.userId;
      if(d===null)return root.sessionStorage.removeItem(key);
      if(d)return root.sessionStorage.setItem(key,JSON.stringify({day:today(),d}));
      const v=JSON.parse(root.sessionStorage.getItem(key));
      if(!v)return;
      const r=v.d;
      if(v.day===today()&&r&&typeof r.description==='string'&&r.description.length<=200&&!/[<>]/.test(r.description)
        &&(r.amount===null||Number.isFinite(r.amount)&&r.amount>0&&r.amount<=1e7)
        &&(!r.dueDate||validIso(r.dueDate))&&(!r.paidDate||validIso(r.paidDate))
        &&['','pendente','pago','indefinido'].includes(r.paymentStatus)&&(debtFollowupQuestion(r)||r.invoiceReview===true))return r;
      root.sessionStorage.removeItem(key);
    }catch{}
  }
  function nextConversationPrompt(assistant) {
    if(assistant._pendingDebtDraft)return debtFollowupQuestion(assistant._pendingDebtDraft);
    if(keepDraft())return 'Há uma conta por concluir. Diga “retomar conta” ou “descartar rascunho”.';
    if (assistant._pendingFinancialReview) return 'Quando quiser, me conte para que foi o gasto que estamos revisando.';
    if (assistant._pendingExpenseEdit) return 'Quer continuar a correção daquele gasto?';
    var draft = assistant._pendingExpenseDraft;
    if (draft && draft.awaiting === 'amount') return 'Quanto você pagou nessa compra?';
    if (draft && draft.awaiting === 'item') return 'O que você comprou?';
    if (draft && draft.awaiting === 'local') return 'Onde você fez essa compra?';
    if (draft && draft.awaiting === 'purpose') return 'Para que foi essa compra?';
    return '';
  }

  function conversationalOpening(message) {
    var opening = message.match(/^(?:al[ií]cia[\s,!:.-]+)?(bom dia|boa tarde|boa noite|oi+|ol[aá]|opa|e a[ií])(?=$|[\s,!.?:-])[\s,!.?:-]*(?:al[ií]cia\b[\s,!.?:-]*)?/iu);
    var rest = opening ? message.slice(opening[0].length).trim() : message;
    var smallTalk = normalize(rest).replace(/^(?:alicia )|(?: alicia)$/g, '');
    var courtesy = /^(?:tudo (?:bem|bom|certo)(?: (?:com (?:voce|vc)|por ai))?|como (?:vai|voce (?:esta|ta)|vc (?:esta|ta))|obrigad[oa](?: mesmo)?|valeu)$/;
    if (!opening && !courtesy.test(smallTalk)) return null;
    if (rest && !courtesy.test(smallTalk)) return {remaining: rest};
    if (/^(?:obrigad|valeu)/.test(smallTalk)) return {reply: 'Por nada!', thanks: true};
    var greeting = opening ? normalize(opening[1]) : '';
    var replies = {'bom dia':'Bom dia!', 'boa tarde':'Boa tarde!', 'boa noite':'Boa noite!'};
    return {reply: (replies[greeting] || greetingForLocalTime() + '!') + (smallTalk ? ' Tudo bem por aqui.' : '')};
  }

  function today() {
    try {
      if (typeof Clock !== 'undefined' && Clock && typeof Clock.today === 'function') {
        return String(Clock.today());
      }
    } catch (ignore) {}
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function validIso(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
    var p = value.split('-').map(Number);
    var d = new Date(p[0], p[1] - 1, p[2]);
    return d.getFullYear() === p[0] && d.getMonth() === p[1] - 1 && d.getDate() === p[2];
  }

  function shiftDate(base, delta) {
    var p = String(base).split('-').map(Number);
    var d = new Date(p[0], p[1] - 1, p[2] + delta);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function parseDate(value) {
    var raw = String(value || '');
    var n = normalize(raw);
    var base = today();
    // Keep monetary decimals out of date recognition; accept canonical ISO dates.
    raw = raw.replace(/R\$\s*[\d.]+(?:,\d{1,2})?|\b[\d.]+(?:,\d{1,2})?\s*reais?\b/gi,' ');
    n = normalize(raw);
    var isoMatch = raw.match(/\b\d{4}-\d{2}-\d{2}\b/);
    if (isoMatch) return validIso(isoMatch[0]) ? isoMatch[0] : '';
    var match = raw.match(/\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?\b/);
    if (match) {
      var day = Number(match[1]);
      var month = Number(match[2]);
      var year = match[3] ? Number(match[3]) : Number(base.slice(0, 4));
      if (year < 100) year += 2000;
      var iso = String(year) + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
      return validIso(iso) ? iso : '';
    }

    var monthNames = {
      janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6,
      julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12
    };
    match = n.match(/\b(\d{1,2})\s+de\s+([a-z]+)(?:\s+de\s+(\d{4}))?\b/);
    if (match && monthNames[match[2]]) {
      var y = Number(match[3] || base.slice(0, 4));
      var mo = monthNames[match[2]];
      var date = String(y) + '-' + String(mo).padStart(2, '0') + '-' + String(Number(match[1])).padStart(2, '0');
      return validIso(date) ? date : '';
    }

    const relative=n.match(/\bdaqui a (\d{1,3}|uma?|dois|duas|tres|sete|dez|quinze|trinta) (dias?|semanas?)\b/);
    if(relative&&!/\buteis\b/.test(n)){
      const count=Number(relative[1])||({um:1,uma:1,dois:2,duas:2,tres:3,sete:7,dez:10,quinze:15,trinta:30})[relative[1]];
      if(count)return shiftDate(base,count*(relative[2].startsWith('semana')?7:1));
    }
    if (/\banteontem\b/.test(n)) return shiftDate(base, -2);
    if (/\bontem\b/.test(n)) return shiftDate(base, -1);
    if (/\bhoje\b/.test(n)) return base;
    if (/\bdepois de amanha\b/.test(n)) return shiftDate(base, 2);
    if (/\bamanha\b/.test(n)) return shiftDate(base, 1);

    match = n.match(/\bha\s+(\d{1,3})\s+dias?\b/);
    if (match && Number(match[1]) <= 3650) return shiftDate(base, -Number(match[1]));
    match = n.match(/\bem\s+(\d{1,3})\s+dias?\b/);
    if (match && Number(match[1]) <= 365) return shiftDate(base, Number(match[1]));
    if (/\bsemana passada\b/.test(n)) return shiftDate(base, -7);

    var weekdays = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
    for (var i = 0; i < weekdays.length; i++) {
      if (n.indexOf(weekdays[i]) >= 0) {
        var p = base.split('-').map(Number);
        var currentDay = new Date(p[0], p[1] - 1, p[2]).getDay();
        var delta = (i - currentDay + 7) % 7;
        if (delta === 0) delta = 7;
        return shiftDate(base, delta);
      }
    }
    return '';
  }

  function parseTime(value) {
    var raw = String(value || '');
    var match = raw.match(/(?:às|\bas)\s*(\d{1,2})(?::([0-5]\d)|h([0-5]\d)?)?/i);
    if (!match) match = raw.match(/\b(\d{1,2})h([0-5]\d)?\b/i);
    if (!match) return '';
    var hour = Number(match[1]);
    var minute = Number(match[2] || match[3] || 0);
    var n = normalize(raw);
    if (/\bda noite\b/.test(n) && hour >= 1 && hour <= 11) hour += 12;
    else if (/\bda tarde\b/.test(n) && hour >= 1 && hour <= 5) hour += 12;
    if (hour > 23 || minute > 59) return '';
    return String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0');
  }

  function parseMoney(value) {
    var raw = String(value || '');
    var match = raw.match(/R\$\s*([\d.]+(?:,[0-9]{1,2})?)/i);
    if (!match) match = raw.match(/\b([\d.]+(?:,[0-9]{1,2})?)\s*reais?\b/i);
    if (!match) match = raw.match(/\bvalor(?:\s+de)?\s*([\d.]+(?:,[0-9]{1,2})?)/i);
    if (!match) return null;
    var amount = String(match[1]).replace(/\.$/, '');
    if (amount.indexOf(',') >= 0) amount = amount.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(?:\.\d{3})+$/.test(amount)) amount = amount.replace(/\./g, '');
    var result = Number(amount);
    return isFinite(result) && result > 0 && result <= 10000000 ? result : null;
  }

  function stripWakeWord(value) {
    return String(value || '').replace(/^\s*(?:(?:oi|ola|bom dia|boa tarde|boa noite)\s*[,!.-]?\s*)?(?:alicia|alícia)\s*[,!:.;-]?\s*/i, '').trim();
  }

  function formatMoney(value) {
    try {
      if (typeof fmtMoney === 'function') return fmtMoney(Number(value) || 0);
    } catch (ignore) {}
    return 'R$ ' + (Number(value) || 0).toFixed(2).replace('.', ',');
  }

  function formatDate(value) {
    try {
      if (typeof fmtDate === 'function') return fmtDate(value);
    } catch (ignore) {}
    return String(value || '');
  }

  function escaped(value) {
    try {
      if (typeof esc === 'function') return esc(String(value || ''));
    } catch (ignore) {}
    return String(value || '').replace(/[&<>"']/g, function (ch) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch];
    });
  }

  function addCommitment(record) {
    if (!record || !Store || !Store.userId) return null;
    if (typeof Store.addCommitment === 'function') return Store.addCommitment(record);
    Store.commitments = Array.isArray(Store.commitments) ? Store.commitments : [];
    record.id = record.id || (typeof Store._uid === 'function' ? Store._uid() : String(Date.now()));
    record.userId = Store.userId;
    Store.commitments.push(record);
    if (typeof Store.save === 'function') Store.save();
    return record;
  }

  function obligationDescription(value) {
    return String(value && (value.descricao || value.description || value.local || value.pessoa) || '').trim();
  }

  function paymentDateFor(record, source) {
    if (!record) return '';
    var direct = record.dataPagamento || record.paidAt || record.paid_at || '';
    if (validIso(direct)) return direct;
    var movementId = record.cashMovementId || record.expenseMovementId || record.paymentMovementId || '';
    if (movementId && Array.isArray(Store.movements)) {
      var linked = Store.movements.find(function (item) { return item && String(item.id) === String(movementId); });
      if (linked && validIso(linked.dataPagamento || linked.data)) return linked.dataPagamento || linked.data;
    }
    if (source === 'installment' && Array.isArray(Store.movements)) {
      var related = Store.movements.find(function (item) {
        return item && String(item.installmentId || '') === String(record.id) &&
          item.tipo === 'transferencia' && item.direction === 'saida' &&
          (item.status === 'pago' || item.status === 'recebido') && validIso(item.data);
      });
      if (related) return related.data;
    }
    return '';
  }

  function billLabel(description) {
    var label = String(description || 'Conta sem descrição');
    if (label.length > 120 || /\b(DANFE|CNPJ|CPF|chave de acesso)\b/i.test(label)) {
      return /energia|kwh|consumo.te/i.test(label) ? 'Conta de energia' : 'Conta importada';
    }
    return label;
  }

  function reviewBill(assistant, n, raw) {
    var state = assistant._billReview;
    var deleting = /^(?:apague|apagar|apaga|exclua|excluir|exclui|remova|remover) (?:essa|esta|a) (?:conta|fatura|divida)$/.test(n);
    var disputed = /^(?:essa|esta|a) (?:conta|fatura|divida) (?:esta|ta|veio) (?:errada|incorreta)$/.test(n);
    if (!state && !deleting && !disputed) return null;
    if (state && state.user !== Store.userId) state = assistant._billReview = null;
    if (!Store.userId || (!state && !deleting && !disputed)) return null;
    if (state && (CANCEL_WORDS.test(n) || n === 'nao')) {
      assistant._billReview = null;
      return 'Revisão cancelada.';
    }
    var rows = getObligations().filter(function (row) { return row.id; });
    var keys = state ? state.keys : rows.map(function (row) { return row.key; });
    if (!keys.length) return 'Não encontrei uma conta para revisar.';
    if (state && state.step === 'choose' && /^\d+$/.test(n) && keys[Number(n) - 1]) {
      keys = [keys[Number(n) - 1]];
      deleting = state.deleting;
      disputed = !deleting;
    }
    if (keys.length > 1) {
      if (!deleting && !disputed) {
        assistant._billReview = null;
        return null;
      }
      assistant._billReview = {user: Store.userId, step: 'choose', keys: keys, deleting: deleting};
      return 'Qual conta? Responda com o número.\n' + keys.map(function (key, i) {
        var row = rows.find(function (item) { return item.key === key; });
        return (i + 1) + '. ' + (row ? billSummary(row) : 'Indisponível');
      }).join('\n');
    }
    var row = rows.find(function (item) { return item.key === keys[0]; });
    assistant._billReview = null;
    if (!row) return 'Essa conta já saiu da lista. Consulte as contas novamente.';
    var record = row.record;
    if (row.source === 'installment' || record.cardId || record.benefitWalletId || record.benefitId || record.benefitCardId || record.loanId) {
      return 'Encontrei ' + billSummary(row) + '. Abra o cadastro de origem para revisar esse lançamento vinculado.';
    }
    var linked = row.source === 'commitment' ? (Store.movements || []).filter(function (m) {
      return m && (!m.userId || m.userId === Store.userId) &&
        (String(m.commitmentId || '') === row.id || (record.expenseMovementId && m.id === record.expenseMovementId));
    }) : [];
    if(linked.length||(Store.movements||[]).some(function(m){return m&&String(m.obligationMovementId||'')===row.id;})){
      assistant._billReview=null;
      return billSummary(row)+'. Esta dívida tem pagamento vinculado. Abra Dívidas > Corrigir dados. O pagamento não será alterado nem excluído junto com a conta.';
    }
    var signature = JSON.stringify([row.key, row.amount, row.dueDate, row.status, row.description, linked.map(function (m) { return [m.id, m.valor]; })]);
    var next = {user: Store.userId, keys: keys, signature: signature};
    if (deleting || disputed) {
      next.step = deleting ? 'delete' : 'review';
      assistant._billReview = next;
      return billSummary(row) + '. ' + (deleting ? 'Confirma excluir essa conta' +
        (linked.length ? ' e o pagamento vinculado' : '') + '? Responda sim ou não.' :
        'Qual é o valor correto? Se preferir excluir, diga “apague essa conta”.');
    }
    if (state.signature !== signature) return 'A conta mudou desde a revisão. Confira os dados novamente.';
    if (state.step === 'review' && /^(?:r\$\s*)?\d+(?:[.]\d{3})*(?:,\d{1,2})?(?: reais)?$/i.test(raw)) {
      var amount = parseMoney('R$ ' + raw.replace(/^r\$\s*/i, ''));
      if (amount) {
        next.step = 'amount';
        next.amount = amount;
        assistant._billReview = next;
        return 'Alterar ' + billSummary(row) + ' para ' + formatMoney(amount) + '? Responda sim ou não.';
      }
    }
    if (n !== 'sim' && n !== 'confirmo') return null;
    if (state.step === 'delete') {
      var field = row.source === 'movement' ? 'movements' : 'commitments';
      Store[field] = Store[field].filter(function (item) { return item !== record; });
      if (linked.length) Store.movements = Store.movements.filter(function (item) { return linked.indexOf(item) < 0; });
      Store.save();
      return 'Excluí ' + billSummary(row) + '.';
    }
    if (state.step === 'amount') {
      record.valor = state.amount;
      linked.forEach(function (item) { item.valor = state.amount; });
      Store.save();
      return 'Valor atualizado para ' + formatMoney(state.amount) + '.';
    }
    return null;
  }

  function billSummary(row) {
    return row.description + ' · ' + formatMoney(row.amount) + ' · ' + (row.dueDate?'vencimento '+formatDate(row.dueDate):'sem vencimento informado');
  }

  function getObligations() {
    var result = [];
    var seen = {};
    var todayValue = today();
    var core = window.AlicerceFinanceV2;

    function push(source, record, id, description, amount, dueDate, status) {
      if (!record || (record.userId && record.userId !== Store.userId) || !validIso(String(dueDate || ''))) return;
      var key = source + ':' + String(id || record.id || '');
      if (seen[key]) return;
      seen[key] = true;
      var paymentStatus = normalize(record.paymentStatus || '');
      var isPaid = paymentStatus === 'pago' || status === 'pago' || status === 'recebido' ||
        (status === 'concluido' && paymentStatus !== 'pendente');
      var paidDate = isPaid ? paymentDateFor(record, source) : '';
      var due = String(dueDate);
      var state = isPaid ? 'pago' : 'pendente';
      var detail = core && core.debtPaymentState ? core.debtPaymentState(Store, source, id || record.id, todayValue) : null;
      if (detail) {
        state = detail.status;
        isPaid = state === 'pago';
        paidDate = detail.paidDate;
        amount = (isPaid ? detail.originalCents : detail.remainingCents) / 100;
      } else if (core && core.status(record) === 'encerrado') return;
      result.push({
        key: key,
        source: source,
        id: String(id || record.id || ''),
        description: billLabel(description),
        amount: Number(amount) || 0,
        dueDate: due,
        status: state,
        paidDate: paidDate,
        paymentMethod: detail ? detail.method : (record.paymentMethod || record.formaPagamento || ''),
        paymentHistory: detail ? detail.payments : [],
        paidAmount: detail ? detail.paidCents / 100 : (isPaid ? Number(amount) || 0 : 0),
        originalAmount: detail ? detail.originalCents / 100 : Number(amount) || 0,
        paidLate: !!(isPaid && paidDate && paidDate > due),
        overdue: state === 'pendente' && due < todayValue,
        dueToday: state === 'pendente' && due === todayValue,
        record: record
      });
    }

    (Array.isArray(Store.installments) ? Store.installments : []).forEach(function (item) {
      if (!item || ['receber', 'cartao'].indexOf(String(item.tipo || '')) >= 0) return;
      if (['pagar', 'financiamento', 'consorcio'].indexOf(String(item.tipo || '')) < 0) return;
      push('installment', item, item.id, obligationDescription(item), item.valor, item.data, item.status);
    });

    (Array.isArray(Store.movements) ? Store.movements : []).forEach(function (item) {
      if (!item || item.tipo !== 'despesa' || item.installmentId || item.commitmentId || item.obligationMovementId) return;
      var label = obligationDescription(item) || item.estabelecimento;
      var financial = item.naturezaFinanceira === 'divida' || item.paymentStatus === 'pendente' ||
        (item.status !== 'pago' && item.status !== 'recebido' && DEBT_KEYWORDS.test(normalize(label)));
      if (!financial) return;
      var due = item.dataVencimento || item.vencimentoOriginal || item.data;
      push('movement', item, item.id, label, item.valor, due, item.status);
    });

    (Array.isArray(Store.commitments) ? Store.commitments : []).forEach(function (item) {
      if (!item || item.tipo === 'lembrete' || item.personId || item.familyCategoryId) return;
      var label = obligationDescription(item);
    // Manual reminders require a positive amount.

      var financial = item.naturezaFinanceira === 'divida' || item.tipo === 'conta' ||
        (item.tipo === 'compromisso' && Number(item.valor) > 0 && item.status !== 'concluido') ||
        (Number(item.valor) > 0 && DEBT_KEYWORDS.test(normalize(label)));
      if (!financial) return;
      push('commitment', item, item.id, label, item.valor, item.dataVencimento || item.data, item.status);
    });

    result.sort(function (a, b) {
      if (a.status !== b.status) return a.status === 'pendente' ? -1 : 1;
      return String(a.dueDate).localeCompare(String(b.dueDate));
    });
    return result;
  }

    // V2 for balances, legacy for writes and history.

  function overviewRows() {
    if(!Store.userId)return [];
    var tracked = getObligations(), core = root.AlicerceFinanceV2;
    if (!core) return tracked;
    var ledger = core.snapshot(Store,today()).rows;
    var byKey = new Map(tracked.map(function(r){return [r.key,r];}));
    var open = ledger.filter(function(r){return r.status==='pendente'||r.status==='indefinido';});
    var keys = new Set(open.map(function(r){return r.ledgerKey;}));
    var rows = open.map(function(r){
      var original = byKey.get(r.ledgerKey), due = validIso(r.dueDate)?r.dueDate:'';
      var detail=!original&&r.id&&core.debtPaymentState?core.debtPaymentState(Store,r.obligationSource,r.id,today()):null;
    // Legacy settlement excludes cards and incomplete rows.

      return Object.assign({},original||{},{
        key:r.ledgerKey, source:r.obligationSource, id:String(r.id||''),
        description:billLabel(r.descricao), amount:r.amountCents/100,
        dueDate:due, status:r.status, paidDate:'', paidLate:false,
        overdue:r.status==='pendente'&&!!due&&due<today(),
        dueToday:r.status==='pendente'&&due===today(),
        originalAmount:r.originalAmountCents/100,
        paidAmount:original?original.paidAmount:detail?detail.paidCents/100:0,
        paymentHistory:original?original.paymentHistory:detail?detail.payments:[],
        paymentMethod:original?original.paymentMethod:detail?detail.method:'',
        readOnly:!original||!due||r.tipo==='cartao'||r.status!=='pendente',
        record:original?original.record:r
      });
    });
    tracked.filter(function(r){return r.status==='pago'&&!keys.has(r.key);}).forEach(function(r){rows.push(r);});
    // Keep paid installments replaced by linked cash entries.

    var historyKeys = new Set(rows.map(function(r){return r.key;}));
    (Store.installments||[]).forEach(function(r){
      if(!r||r.tipo!=='cartao'||!r.id||r.userId&&String(r.userId)!==String(Store.userId))return;
      var key='installment:'+r.id;
      if(historyKeys.has(key))return;
      var detail=core.debtPaymentState(Store,'installment',r.id,today());
      if(!detail||detail.status!=='pago')return;
      var due=validIso(r.data)?r.data:'';
      historyKeys.add(key);
      rows.push({key:key,source:'installment',id:String(r.id),description:billLabel(obligationDescription(r)),
        amount:detail.originalCents/100,dueDate:due,status:'pago',paidDate:detail.paidDate,
        paidLate:!!(due&&detail.paidDate&&detail.paidDate>due),overdue:false,dueToday:false,
        originalAmount:detail.originalCents/100,paidAmount:detail.paidCents/100,paymentHistory:detail.payments,
        paymentMethod:detail.method,readOnly:true,record:r});
    });
    rows.sort(function(a,b){
      var order={pendente:0,indefinido:1,pago:2};
      return order[a.status]-order[b.status]||(a.dueDate||'9999').localeCompare(b.dueDate||'9999')||a.key.localeCompare(b.key);
    });
    return rows;
  }

  function getOverview() {
    var list = overviewRows();
    var output = {overdue: [], dueToday: [], upcoming: [], paid: [], paidLate: [], unknown: [], all: list};
    list.forEach(function (item) {
      if (item.overdue) output.overdue.push(item);
      if (item.dueToday) output.dueToday.push(item);
      if (item.status === 'pago') output.paid.push(item);
      if (item.status === 'indefinido') output.unknown.push(item);
      if (item.paidLate) output.paidLate.push(item);
      if (item.status === 'pendente' && item.dueDate > today() && item.dueDate <= shiftDate(today(), 30)) output.upcoming.push(item);
    });
    output.overdueTotal = totalRows(output.overdue);
    output.dueTodayTotal = totalRows(output.dueToday);
    output.paidTotal = totalRows(output.paid);
    output.paidLateTotal = totalRows(output.paidLate);
    var pending = list.filter(function(item){return item.status==='pendente';});
    var now=today(), month=now.slice(0,7);
    output.pendingTotal = totalRows(pending);
    output.current = pending.filter(function(r){return r.dueDate && r.dueDate>=now && r.dueDate.slice(0,7)===month;});
    output.future = pending.filter(function(r){return r.dueDate && r.dueDate.slice(0,7)>month;});
    output.undated = pending.filter(function(r){return !r.dueDate;});
    output.currentTotal=totalRows(output.current);
    output.futureTotal=totalRows(output.future);
    output.undatedTotal=totalRows(output.undated);
    output.pendingCount=pending.length;
    output.unknownTotal = totalRows(output.unknown);
    output.partialPaidTotal = list.filter(function (item) { return item.status !== 'pago'; }).reduce(function (sum, item) { return sum + cents(item.paidAmount || 0); }, 0) / 100;
    return output;
  }

  var paymentFilter = 'pendentes';
  var paymentFilters = {pendentes:'Em aberto', vencidas:'Atrasadas', hoje:'Hoje', futuras:'A vencer', semdata:'Sem data', pagas:'Quitadas', confirmar:'A confirmar'};
  function filterPayments(filter) {
    var rows = overviewRows();
    return rows.filter(function (item) {
      if (filter === 'pagas') return item.status === 'pago';
      if (filter === 'confirmar') return item.status === 'indefinido';
      if (item.status !== 'pendente' || !(item.amount > 0)) return false;
      if (filter === 'vencidas') return item.overdue;
      if (filter === 'hoje') return item.dueToday;
      if (filter === 'futuras') return !!item.dueDate && item.dueDate > today();
      if (filter === 'semdata') return !item.dueDate;
      return true;
    });
  }
  function paymentFilterFromMessage(n) {
    if (!/^(?:verificar|verifique|conferir|confira|revisar|revise|confirmar|confirme|filtrar|filtre)\s+(?:(?:meus|minhas|os|as)\s+)?(?:pagamentos|contas|dividas)\b/.test(n)) return '';
    if (/\b(a confirmar|sem confirmacao|indefinidas|indefinidos)\b/.test(n)) return 'confirmar';
    if (/\b(sem data|sem vencimento)\b/.test(n)) return 'semdata';
    if (/\b(vencidas|vencidos|atrasadas|atrasados|em atraso)\b/.test(n)) return 'vencidas';
    if (/\bhoje\b/.test(n)) return 'hoje';
    if (/\b(futuras|futuros|a vencer)\b/.test(n)) return 'futuras';
    if (/\b(pagas|pagos|quitadas|quitados)\b/.test(n)) return 'pagas';
    return 'pendentes';
  }
  function readOnlyNotice(item){
    return item.description+' · '+formatMoney(item.amount)+'. '+(item.record&&item.record.tipo==='cartao'?'Confira e registre o pagamento em Cartões.':'Confira o lançamento original e informe os dados faltantes.')+' Não alterei o registro.';
  }
  function startPaymentReview(assistant, filter) {
    var rows = filterPayments(filter);
    assistant._paymentReview = null;
    if (!rows.length) return 'Não encontrei contas no filtro "' + paymentFilters[filter] + '".';
    if (filter === 'confirmar') return 'Contas sem confirmação (não somadas às dívidas confirmadas):\n' + rows.map(billSummary).join('\n') + '\nConfira o lançamento original antes de alterar a situação.';
    if (filter === 'pagas') return 'Pagamentos confirmados:\n' + rows.map(function (item) {
      return '- ' + item.description + ' · ' + formatMoney(item.amount) + ' · ' + (item.paidDate ? 'paga em ' + formatDate(item.paidDate) : 'data de pagamento não informada');
    }).join('\n');
    if (rows.length === 1) {
      if(rows[0].readOnly)return readOnlyNotice(rows[0]);
      assistant._pendingPaymentCheck = {key: rows[0].key, requireDate: true};
      return paymentQuestion(rows[0]);
    }
    assistant._paymentReview = {keys: rows.map(function (item) { return item.key; })};
    return paymentFilters[filter] + ' para conferir:\n' + rows.map(function (item, i) {
      return (i + 1) + '. ' + billSummary(item);
    }).join('\n') + '\nQual conta você quer conferir? Responda com o número.';
  }
  function replyToPaymentReview(assistant, n) {
    var review = assistant._paymentReview;
    if (!review) return null;
    if (CANCEL_WORDS.test(n) || n === 'nao') { assistant._paymentReview = null; return 'Conferência encerrada. Nenhum pagamento foi alterado.'; }
    if (!/^\d+$/.test(n) || !review.keys[Number(n) - 1]) return 'Escolha o número da conta que quer conferir ou diga cancelar.';
    var item = overviewRows().find(function(r){return r.key===review.keys[Number(n)-1];});
    assistant._paymentReview = null;
    if(item&&item.readOnly)return readOnlyNotice(item);
    if (!item || item.status !== 'pendente') return 'Essa conta não está mais pendente. Consulte o filtro novamente.';
    assistant._pendingPaymentCheck = {key: item.key, requireDate: true};
    return paymentQuestion(item);
  }
  function setPaymentFilter(filter) {
    if (!Object.prototype.hasOwnProperty.call(paymentFilters, filter)) return false;
    paymentFilter = filter;
    if (typeof render === 'function') render();
    return true;
  }

  function paymentQuestion(item) {
    var due = item.dueToday ? 'Vence hoje' : item.overdue ? 'Venceu em ' + formatDate(item.dueDate) : 'Vence em ' + formatDate(item.dueDate);
    return 'Conta: ' + item.description + '\nValor: ' + formatMoney(item.amount) + '\n' + due + '\nEssa dívida já foi paga? Responda sim, ainda não ou depois.';
  }

  function findObligation(key) {
    var list = getObligations();
    for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
  }

  function recordPaymentCheck(item, answer) {
    var record = item && item.record;
    if (!record) return;
    record.paymentCheck = {
      askedAt: today(),
      answeredAt: today(),
      answer: answer
    };
    if (typeof Store.save === 'function') Store.save();
  }

  function markPaid(item, paidDate) {
    if (!item || !item.record) throw new Error('Não encontrei a conta que precisa ser atualizada.');
    if (!validIso(paidDate)) paidDate = today();
    var record = item.record;

    if (item.status === 'pago') return item;
    if (item.paymentHistory && item.paymentHistory.length) {
      // Old settlement functions overwrite the original amount or create a duplicate.
      throw new Error('Use a conciliação V2 para concluir uma dívida parcialmente paga.');
    }

    if (item.source === 'installment') {
      if (typeof Store.processInstallmentPayment !== 'function') {
        throw new Error('O fluxo de pagamento desta parcela não está disponível.');
      }
      if (Store.settleOutgoingInstallment) {
        if (!Store.settleOutgoingInstallment(record.id, paidDate)) throw new Error('Confira a parcela e os pagamentos vinculados.');
        return item;
      }
      Store.processInstallmentPayment(record.id);
      record.dataPagamento = paidDate;
      record.paymentStatus = 'pago';
      var linked = (Store.movements || []).find(function (movement) {
        return movement && String(movement.id) === String(record.cashMovementId || '') ||
          (movement && String(movement.installmentId || '') === String(record.id) &&
            movement.tipo === 'transferencia' && movement.direction === 'saida');
      });
      if (linked) {
        linked.data = paidDate;
        linked.dataPagamento = paidDate;
      }
      Store.save();
      return item;
    }

    if (item.source === 'movement') {
      record.dataVencimento = record.dataVencimento || record.vencimentoOriginal || record.data;
      record.vencimentoOriginal = record.vencimentoOriginal || record.dataVencimento;
      record.dataPagamento = paidDate;
      record.data = paidDate;
      record.status = 'pago';
      record.paymentStatus = 'pago';
      Store.save();
      return item;
    }

    if (item.source === 'commitment') {
      var existingMovement = (Store.movements || []).find(function (movement) {
        return movement && (
          String(movement.id || '') === String(record.expenseMovementId || '') ||
          String(movement.commitmentId || '') === String(record.id || '')
        );
      }) || null;
      if (!existingMovement) {
        var movement = Store.addMovement({
          tipo: 'despesa',
          descricao: item.description,
          estabelecimento: item.description,
          valor: item.amount,
          data: paidDate,
          status: 'pago',
          categoria: record.categoria || 'outros',
          subcategoria: record.subcategoria || 'nao_identificado',
          classificationConfirmed: record.classificationConfirmed === true,
          naturezaFinanceira: 'divida',
          commitmentId: record.id,
          source: 'alicia-debt-payment'
        });
        if (!movement || !movement.id) throw new Error('O Alicerce não confirmou o registro do pagamento.');
        record.expenseMovementId = movement.id;
      } else {
        existingMovement.tipo = 'despesa';
        existingMovement.descricao = item.description;
        existingMovement.estabelecimento = existingMovement.estabelecimento || item.description;
        existingMovement.valor = item.amount;
        existingMovement.data = paidDate;
        existingMovement.dataPagamento = paidDate;
        existingMovement.status = 'pago';
        existingMovement.naturezaFinanceira = 'divida';
      }
      record.status = 'concluido';
      record.paymentStatus = 'pago';
      record.dataPagamento = paidDate;
      Store.save();
      return item;
    }
    throw new Error('Este tipo de conta não pode ser atualizado por este fluxo.');
  }

  function createDebt(draft) {
    var isPaid = draft.paymentStatus === 'pago';
    var state = draft.paymentStatus === 'indefinido' ? 'indefinido' : 'pendente';
    if(!draft.description||!Number.isFinite(Number(draft.amount))||Number(draft.amount)<=0||!validIso(draft.dueDate)||
      !['pago','pendente','indefinido'].includes(draft.paymentStatus)||isPaid&&(!validIso(draft.paidDate)||draft.paidDate>today()))throw new Error('Confira os dados da dívida.');
    var item = addCommitment({
      tipo: 'compromisso',
      descricao: draft.description,
      valor: draft.amount,
      data: draft.dueDate,
      dataVencimento: draft.dueDate,
      status: state,
      paymentStatus: state,
      naturezaFinanceira: 'divida',
      origem: 'alicia',
      dataPagamento: ''
    });
    if (!item) throw new Error('O Alicerce não confirmou o cadastro dessa conta.');
    if (isPaid) {
      var movement = null;
      try {
        movement = Store.addMovement({
          tipo: 'despesa',
          descricao: draft.description,
          estabelecimento: draft.description,
          valor: draft.amount,
          data: draft.paidDate || today(),
          status: 'pago',
          categoria: item.categoria || 'outros',
          subcategoria: item.subcategoria || 'nao_identificado',
          classificationConfirmed: item.classificationConfirmed === true,
          naturezaFinanceira: 'divida',
          commitmentId: item.id,
          source: 'alicia-debt-payment'
        });
      } catch (ignore) {}
      if (!movement || !movement.id) {
    // Failed settlement leaves status unknown.

        item.status='indefinido';item.paymentStatus='indefinido';Store.save();
        return {paymentNotRegistered: true, descricao: item.descricao};
      }
      item.expenseMovementId = movement.id;
      item.status = 'concluido';
      item.paymentStatus = 'pago';
      item.dataPagamento = draft.paidDate || today();
      Store.save();
    }
    return item;
  }

  // Negative, prospective and partial statements never confirm a settlement.
  function paymentIntent(value) {
    var n = normalize(value);
    if (/\b(parcial|uma parte|metade|sinal)\b/.test(n)) return 'parcial';
    if (/\b(?:nao (?:ja )?(?:paguei|pagamos|quitei|quitamos|foi pag[oa]|consegui pagar|conseguimos pagar|esta pag[oa]|esta quitad[oa]|vou pagar)|(?:ainda )?falta pagar|continua pendente|nao foi possivel|nao deu)\b/.test(n)) return 'pendente';
    if (/\b(?:vou pagar|vamos pagar|irei pagar|pagarei|pretendo pagar|preciso pagar|tenho que pagar|tenho de pagar|devo pagar|a pagar|vou quitar|vou tentar pagar|pagamento agendado|ainda vou pagar)\b/.test(n)) return 'pendente';
    if (/\b(?:ja paguei|paguei|pagamos|foi pag[oa]|quitei|quitamos|quitad[oa]|consegui pagar|conseguimos pagar)\b/.test(n)) return 'pago';
    return '';
  }

  function dueDateForMessage(raw) {
    var original=String(raw||''), clean=original.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    // An explicit due-date phrase wins over a separate scheduled or actual payment.
    var cue=clean.match(/\b(?:vence|vencem|vencera|venceu|vencia|vencimento(?: original)?)\b/);
    var past=cue&&/^(venceu|vencia)$/.test(cue[0]);
    var part=cue?clean.slice(cue.index+cue[0].length):clean;
    if(cue)part=part.split(/\b(?:melhor dia (?:para |de )?compras?|mas|e\s+(?:ja\s+)?(?:paguei|quitei|vou pagar|pagarei)|paguei|quitei|pagamento|vou pagar|pagarei)\b/)[0];
    var parsed=parseDate(part);
    if(parsed){
      // An open statement near New Year often omits the year. Keep full dates
      // and recent overdue dates intact; only resolve the adjacent-year boundary.
      if(/\b(?:fatura aberta|fatura em aberto)\b/.test(normalize(raw))&&
        /^\s*[:\s]*(?:dia\s+)?\d{1,2}[\/.-]\d{1,2}(?![\d\/.-])/.test(part)&&
        !/\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b/.test(part)){
        const now=today(),month=Number(parsed.slice(5,7)),current=Number(now.slice(5,7));
        if(current===12&&month===1)parsed=String(Number(now.slice(0,4))+1)+parsed.slice(4);
        else if(current===1&&month===12)parsed=String(Number(now.slice(0,4))-1)+parsed.slice(4);
      }
      return parsed;
    }
    // An invalid full date must never silently become a bare day.
    if(/\b\d{1,2}[\/.-]\d{1,2}\b|\b\d{1,2}\s+de\s+[a-z]+\b|\b\d{4}-\d{2}-\d{2}\b/.test(part))return '';
    var match=part.match(/\bdia\s+(\d{1,2})\b/)||part.match(/^\s*(?:(?:em|no|para|ate)\s+)?(\d{1,2})\s*$/);
    if(!match)return '';
    var base=today(), day=Number(match[1]),p=base.split('-').map(Number);
    if(day<1||day>31)return '';
    var current=base.slice(0,7)+'-'+String(day).padStart(2,'0');
    if(validIso(current)&&(past?current<=base:current>=base))return current;
    var next=new Date(p[0],p[1]-1+(past?-1:1),1);
    var iso=next.getFullYear()+'-'+String(next.getMonth()+1).padStart(2,'0')+'-'+String(day).padStart(2,'0');
    return validIso(iso)?iso:'';
  }

    // Shared reconciled schedule for chat and alerts.

  function getDueSchedule() {
    if(!Store.userId)return [];
    var now=today(),core=root.AlicerceFinanceV2;
    if(core&&typeof core.snapshot==='function'){
      return core.snapshot(Store,now).rows.filter(function(r){
        return r.status==='pendente'&&validIso(r.dueDate)&&r.id;
      }).map(function(r){
        return {key:r.ledgerKey,source:r.obligationSource,id:String(r.id),description:billLabel(r.descricao),amount:r.amountCents/100,dueDate:r.dueDate,status:r.status};
      }).sort(function(a,b){return a.dueDate.localeCompare(b.dueDate)||a.key.localeCompare(b.key);});
    }
    return getObligations().filter(function(r){return r.status==='pendente'&&validIso(r.dueDate);});
  }

  function getDueAlerts(){
    var now=today(),end=shiftDate(now,7);
    return getDueSchedule().filter(function(r){return r.dueDate<=end;}).map(function(r){
      return {key:r.key,source:r.source,id:r.id,description:r.description,amount:r.amount,dueDate:r.dueDate,
        label:r.dueDate<now?'Em atraso':r.dueDate===now?'Vence hoje':r.dueDate===shiftDate(now,1)?'Vence amanhã':'Vence em '+formatDate(r.dueDate)};
    });
  }

  function dueAnswer(raw){
    var n=normalize(raw);
    if(/\b(?:anote|cadastre|registre|adicione|paguei|quitei|comprei)\b/.test(n))return null;
    if(!/\b(?:quando|qual|quais|que dia|em que dia|o que|quanto|quantas|me (?:diz|mostra))\b/.test(n)||!/\b(?:vence|vencem|vencera|vencerao|vencimento|vencimentos|vencidas|vencidos|a vencer)\b/.test(n))return null;
    var now=today(),rows=getDueSchedule(),end='';
    if(/\bhoje\b/.test(n))rows=rows.filter(function(r){return r.dueDate===now;});
    else if(/\bamanha\b/.test(n))rows=rows.filter(function(r){return r.dueDate===shiftDate(now,1);});
    else if(/\b(?:esta semana|nessa semana|proximos 7 dias)\b/.test(n))end=shiftDate(now,7);
    else if(/\b(?:este mes|esse mes|neste mes|nesse mes)\b/.test(n))rows=rows.filter(function(r){return r.dueDate.slice(0,7)===now.slice(0,7);});
    else if(/\b(?:vencidas|vencidos|em atraso)\b/.test(n))rows=rows.filter(function(r){return r.dueDate<now;});
    else {
      var named=n.replace(/\b(?:alicia|quando|qual|quais|que|dia|em|e|o|a|os|as|meu|minha|meus|minhas|conta|contas|divida|dividas|boleto|boletos|fatura|faturas|de|do|da|dos|das|vence|vencem|vencera|vencerao|vencimento|vencimentos|a vencer|me|diz|mostra|quanto|quantas|proximo|proximos)\b/g,' ').trim().split(/\s+/).filter(Boolean);
      if(named.length)rows=rows.filter(function(r){var label=normalize(r.description);return named.every(function(word){return label.split(' ').indexOf(word)>=0;});});
      else rows=rows.filter(function(r){return r.dueDate>=now;});
    }
    if(end)rows=rows.filter(function(r){return r.dueDate>=now&&r.dueDate<=end;});
    if(!rows.length)return 'Não encontrei dívida em aberto com vencimento confirmado para essa consulta. Confira a data e a situação do lançamento; não vou inventar um vencimento.';
    return rows.slice(0,12).map(function(r){return r.description+' — '+formatMoney(r.amount)+' — '+(r.dueDate<now?'venceu em ':r.dueDate===now?'vence hoje, ':'vence em ')+formatDate(r.dueDate);}).join('\n')+(rows.length>12?'\nHá mais '+(rows.length-12)+' registros na Visão Financeira.':'');
  }

  function startDebtDraft(message) {
    var raw = stripWakeWord(message);
    var intent = paymentIntent(raw);
    var explicitDue = /\b(?:vence|vencem|vencera|venceu|vencia|vencimento)\b/.test(normalize(raw));
    var dueDate = explicitDue || intent !== 'pago' ? dueDateForMessage(raw) : '';
    var amount = parseMoney(raw);
    var paid = intent === 'pago';
    var description = raw.replace(/\bmelhor dia (?:para |de )?compras?\b[\s\S]*$/i,'').replace(/\bfatura\s+(?:em\s+)?aberta\b|\bfatura\s+em\s+aberto\b/gi,' ');
    description = description.replace(/^\s*(?:(?:ainda\s+)?n[aã]o\s+(?:paguei|quitei)|(?:ainda\s+)?vou pagar|vamos pagar|irei pagar|pagarei|pretendo pagar|preciso pagar|tenho (?:que|de) pagar|devo pagar|vou quitar|j[aá] paguei)\s+/i, '');
    description = description.replace(/^\s*(?:(?:por favor)\s*)?(?:tenho|tem|existe|anota|anote|registre|registra|cadastre|cadastra|inclua|inclui|adicione|adiciona|guarda|guarde|salva|salve|salvar|paguei|pagamos|quitei|quitamos)\s+/i, '');
    description = description.replace(/^\s*(?:uma|um|a|essa|esta|antiga|velha)\s+/i, '');
    description = description.replace(/\b(?:conta|divida|dividas|boleto|fatura|debito|antiga|velha|atrasada|vencida|pendente)\b/gi, ' ');
    description = description.replace(/\bR\$\s*[\d.]+(?:,[0-9]{1,2})?|\b[\d.]+(?:,[0-9]{1,2})?\s*reais?\b/gi, ' ');
    description = description.replace(/\b(?:que\s+)?(?:vence|vencerá|vencera|venceu|vencia|vencimento|vencida|atrasou|atrasada|com vencimento)\s*[:\-]?\s*(?:no dia|dia|em|para)?\s*\d{1,2}(?:[\/.-]\d{1,2}(?:[\/.-]\d{2,4})?| de [a-z]+(?: de \d{4})?)?/gi, ' ');
    description = description.replace(/\b(?:e\s+)?(?:j[aá] paguei|paguei|pagamos|j[aá] quitei|quitei|quitamos|foi paga|foi pago|quitada|quitado|n[aã]o paguei|ainda n[aã]o paguei)\b.*$/i, ' ');
    description = description.replace(/\b(?:no dia\s+)?\d{1,2}[\/.-]\d{1,2}(?:[\/.-]\d{2,4})?\b/g, ' ');
    description = description.replace(/\b(?:hoje|ontem|anteontem|amanha|depois de amanha|semana passada)\b/gi, ' ');
    description = description.replace(/\b(?:e\s+)?(?:vou pagar|irei pagar|pagarei|pretendo pagar|preciso pagar|tenho que pagar|a pagar|falta pagar)\b.*$/i, ' ');
    description = description.replace(/\b(?:no\s+)?dia\s+\d{1,2}\b/gi, ' ');
    description = description.replace(/\s+/g, ' ').replace(/^[,.:;\/\s-]+|[,.:;\/\s-]+$/g, '').trim();
    description = description.replace(/^(?:de|do|da|dos|das|para|pra)\s+/i, '').replace(/\s+(?:de|do|da|dos|das|para|pra)$/i, '').trim();
    if (/^(?:de|do|da|dos|das|para|pra)$/i.test(description)) description = '';
    var paymentMatch = raw.match(/\b(paguei|pagamos|foi paga|foi pago|quitei|quitamos|quitada|quitado|consegui pagar|conseguimos pagar)\b/i);
    var paidDate = '';
    if (paid && paymentMatch) {
      var paymentTail = raw.slice(paymentMatch.index + paymentMatch[0].length).split(/\b(?:vence|venceu|vencimento)\b/i)[0];
      paidDate = parseDate(paymentTail) || '';
    }
    if (paidDate > today()) paidDate = '';
    var n=normalize(raw);
    var uncertain=/[?]/.test(raw)||/\b(?:talvez|acho que|nao sei|a confirmar)\b/.test(n);
    var state=uncertain?'':paid?'pago':intent==='pendente'||/\b(?:fatura aberta|conta aberta|em aberto|pendente|atrasada|em atraso)\b/.test(n)?'pendente':'';
    return {description: description, amount: amount, dueDate: dueDate, paymentStatus: state, paidDate: state==='pago'?paidDate:''};
  }

  function debtFollowupQuestion(draft) {
    if (!draft.description&&draft.invoiceReview) return 'Qual é o cartão ou banco dessa fatura?';
    if (!draft.description) return 'De qual conta antiga estamos falando? Pode ser luz, água, internet, aluguel ou outra.';
    if (draft.amount === null) return 'Qual é o valor dessa conta?';
    if (!draft.dueDate) return 'Qual era a data original do vencimento? Pode ser uma data passada, mesmo que a conta seja antiga.';
    if(!draft.paymentStatus)return 'Esta conta já foi paga, ainda está em aberto ou você precisa confirmar? Responda pago, em aberto ou a confirmar.';
    if(draft.paymentStatus==='pago'&&!draft.paidDate)return 'Em que data você pagou? Informe hoje, ontem ou a data real do pagamento.';
    return '';
  }

  function startAppointmentDraft(message) {
    var raw = stripWakeWord(message);
    var date = parseDate(raw);
    var time = parseTime(raw);
    var description = raw;
    description = description.replace(/^\s*(?:por favor\s*)?(?:marcar|marque?|marca|agende?|agenda|crie?|criar|anote?|anotar|registre?|registrar|adicione|adiciona|programe|programar)\s+/i, '');
    description = description.replace(/^\s*(?:um|uma|novo|nova)\s+/i, '');
    description = description.replace(/^\s*(?:compromisso|consulta|reuniao|encontro|visita)\s*(?:\b(?:com|de|para|sobre)\b)?\s*/i, '');
    description = description.replace(/\b(?:compromisso|consulta|reuniao|encontro|visita)\b/gi, ' ');
    description = description.replace(/\b(?:para mim|pra mim|por favor|hoje|ontem|segunda(?:\s+feira)?|terca(?:\s+feira)?|quarta(?:\s+feira)?|quinta(?:\s+feira)?|sexta(?:\s+feira)?|sabado|domingo)\b/gi, ' ');
    description = description.replace(/depois de amanh[aã]|amanh[aã]/gi, ' ');
    description = description.replace(/(?:às|\bas)\s*\d{1,2}(?::\d{2}|h\d{0,2})?/gi, ' ');
    description = description.replace(/\b\d{1,2}h\d{0,2}\b/gi, ' ');
    description = description.replace(/\b\d{1,2}[\/.-]\d{1,2}(?:[\/.-]\d{2,4})?\b/g, ' ');
    description = description.replace(/\b(?:mim|para mim|pra mim)\b/gi, ' ');
    description = description.replace(/\s+/g, ' ').replace(/^[,.:;\/\s-]+|[,.:;\/\s-]+$/g, '').trim();
    description = description.replace(/^(?:com|de|do|da|para|pra)\s+/i, '').trim();
    return {description: description, date: date, time: time};
  }

  function appointmentQuestion(draft) {
    if (!draft.description) return 'Qual compromisso você quer marcar?';
    if (!draft.date) return 'Para qual dia devo marcar "' + draft.description + '"? Pode dizer amanhã, sexta-feira ou uma data.';
    if (!draft.time && !draft.noTime) return 'Qual horário devo colocar? Se ainda não souber, diga "sem horário".';
    return '';
  }

  function createAppointment(draft) {
    var item = addCommitment({
      tipo: 'compromisso',
      descricao: draft.description,
      valor: null,
      data: draft.date,
      hora: draft.time || '',
      detalhes: '',
      status: 'pendente',
      origem: 'alicia'
    });
    if (!item) throw new Error('O Alicerce não confirmou a criação do compromisso.');
    return item;
  }

  function respond(assistant, userMessage, answer) {
    assistant._messages = Array.isArray(assistant._messages) ? assistant._messages : [];
    assistant._messages.push({role: 'user', text: userMessage});
    assistant._messages.push({role: 'assistant', text: answer});
    while (assistant._messages.length > 8) assistant._messages.splice(0, 2);
    assistant._question = userMessage;
    assistant._answer = answer;
    if (typeof render === 'function') render();
    if (typeof assistant._voiceEnabled === 'function' && assistant._voiceEnabled() &&
        typeof assistant.ouvirMensagem === 'function') {
      setTimeout(function () { assistant.ouvirMensagem(assistant._messages.length - 1, null); }, 0);
    }
    return answer;
  }

  function cancelDraft(assistant) {
    if(assistant._pendingDebtDraft)keepDraft(null);
    assistant._pendingDebtDraft = null;
    assistant._pendingAppointmentDraft = null;
    return 'Tudo bem. Cancelei essa etapa. Nenhum dado foi alterado.';
  }

  function handleAppointment(assistant, message) {
    var draft = assistant._pendingAppointmentDraft;
    if (!draft) draft = startAppointmentDraft(message);
    else {
      var raw = stripWakeWord(message);
      if (!draft.description) {
        var newDraft = startAppointmentDraft('marcar compromisso ' + raw);
        if (newDraft.description) draft.description = newDraft.description;
      }
      if (!draft.date) draft.date = parseDate(raw);
      if (!draft.time) draft.time = parseTime(raw);
      if (/^(sem horario|nao sei o horario|ainda nao sei)$/i.test(normalize(raw))) draft.noTime = true;
    }
    assistant._pendingAppointmentDraft = draft;
    var question = appointmentQuestion(draft);
    if (question) return question;
    if (!Store.userId) return 'Entre na sua conta para eu salvar esse compromisso no seu calendário.';
    var created = createAppointment(draft);
    assistant._pendingAppointmentDraft = null;
    return 'Pronto. Marquei "' + created.descricao + '" para ' + formatDate(created.data) +
      (created.hora ? ' às ' + created.hora : '') + '. Ele já está no seu calendário.';
  }

  function handleDebt(assistant,message){
    const reply=fillDebt(assistant,message);
    keepDraft(assistant._pendingDebtDraft||null);
    return reply;
  }
  function stageInvoice(assistant,doc){
    if(!Store.userId||doc.amountCents===null||!validIso(doc.date)||assistant._pendingDebtDraft||assistant._pendingPaymentCheck||assistant._paymentReview||assistant._pendingAppointmentDraft||assistant._pendingExpenseDraft||assistant._pendingExpenseEdit||assistant._documentDraftV2)return false;
    assistant._pendingDebtDraft={description:doc.merchant?'Cartão '+doc.merchant:'',amount:doc.amountCents===null?null:doc.amountCents/100,dueDate:doc.date||'',paymentStatus:'pendente',paidDate:'',invoiceReview:true};
    // Photos are suggestions; the user's instruction, not OCR alone, saves the debt.
    keepDraft(assistant._pendingDebtDraft);
    return true;
  }
  function fillDebt(assistant, message) {
    var draft = assistant._pendingDebtDraft;
    if (!draft) draft = startDebtDraft(message);
    else {
      var raw = stripWakeWord(message);
      if(draft.invoiceReview){
        const n=normalize(raw),save=/^(?:sim|confirmo|(?:pode )?salv[ae]r?(?: pra mim| para mim)?(?: essa fatura| a fatura| isso)?)$/.test(n);
        if(!save){
          if(paymentIntent(raw)==='pago'||/^(?:pago|paga|quitado|quitada)$/.test(n))return 'Se a fatura foi paga, descarte este rascunho e informe o pagamento real.';
          const candidate=startDebtDraft(raw);
          if(/\b(?:fatura|cartao)\b/.test(n)&&candidate.amount!==null&&candidate.dueDate){
            if(candidate.paymentStatus!=='pendente')return 'A foto indica uma fatura aberta. Se ela foi paga, descarte o rascunho e informe o pagamento real.';
            draft.description=candidate.description||draft.description;draft.amount=candidate.amount;draft.dueDate=candidate.dueDate;
          }else if(!draft.description&&!parseMoney(raw)&&!parseDate(raw)&&/^[\p{L}][\p{L}\s.-]{1,60}$/u.test(raw)&&!/\b(?:salva|salve|salvar|paga|pago|confirmo|sim|nao)\b/.test(n)){
            draft.description=/^cart[aã]o\s/i.test(raw)?raw:'Cartão '+raw;
          }else if(draft.amount===null)draft.amount=parseMoney(raw);
          else if(!draft.dueDate)draft.dueDate=dueDateForMessage(raw);
        }
        const question=debtFollowupQuestion(draft);
        if(question)return question;
        if(save)return finishDebt(assistant,draft);
        return 'Fatura em aberto: '+draft.description+' · '+formatMoney(draft.amount)+' · vencimento '+formatDate(draft.dueDate)+'. Diga “salvar” para confirmar.';
      }
      if (!draft.description) {
        var candidate = raw.replace(/^\s*(?:e|é|a conta e|a conta é|chama-se)\s+/i, '').trim();
        if (candidate && !parseMoney(candidate) && !parseDate(candidate)) draft.description = candidate;
      }
      if(draft.description&&draft.amount===null&&/^\d{1,8}(?:[.,]\d{1,2})?$/.test(raw.trim())){
        draft.amount=parseMoney('R$ '+raw.trim());
        return debtFollowupQuestion(draft)||finishDebt(assistant,draft);
      }
      if (draft.amount === null) draft.amount = parseMoney(raw);
      var neededDue=!draft.dueDate;
      if (neededDue) draft.dueDate = dueDateForMessage(raw);
      var intent = paymentIntent(raw), normalized=normalize(raw);
      if (/^(?:a confirmar|nao sei|preciso confirmar|nao lembro)$/.test(normalized)&&!neededDue) {
        draft.paymentStatus='indefinido';draft.paidDate='';
      }else if (intent === 'pendente'||/^(?:em aberto|pendente|ainda nao)$/.test(normalized)) {
        draft.paymentStatus = 'pendente';
        draft.paidDate = '';
      }else if(intent==='parcial'){
        return 'Informe a dívida em aberto com o valor original. Você poderá registrar a parte já paga pela conciliação; não vou presumir quitação.';
      }else if (intent === 'pago'||/^(?:pago|paga|quitado|quitada)$/.test(normalized)) {
        var tail=raw;
        var match=raw.match(/\b(?:paguei|pagamos|quitei|quitamos|foi pag[oa])\b/i);
        if(match)tail=raw.slice(match.index+match[0].length);
        var paidDate = parseDate(tail)||'';
        if (paidDate > today()) return 'Essa data ainda está no futuro. Você já pagou ou pretende pagar nessa data?';
        draft.paymentStatus = 'pago';
        draft.paidDate = paidDate;
      }else if(draft.paymentStatus==='pago'&&!draft.paidDate&&!neededDue){
        var date= parseDate(raw);
        if(date&&date>today())return 'A data do pagamento não pode estar no futuro.';
        if(date)draft.paidDate=date;
      }
    }
    assistant._pendingDebtDraft = draft;
    var question = debtFollowupQuestion(draft);
    if (question) return question;
    return finishDebt(assistant,draft);
  }
  function finishDebt(assistant,draft){
    if (!Store.userId) return 'Entre na sua conta para eu guardar essa conta antiga no seu histórico financeiro.';
    // Exact name + original due date identifies a possible duplicate. Never
    // register a second debt or second payment just because the same bill is mentioned.
    var existing=overviewRows().filter(function(r){
      return r.dueDate===draft.dueDate&&normalize(r.description)===normalize(draft.description);
    });
    if(existing.length){
      assistant._pendingDebtDraft=null;
      return 'Já existe uma conta com esse nome e vencimento: '+billSummary(existing[0])+'. Confira ou corrija em Dívidas. Não criei outro lançamento nem alterei o pagamento.';
    }
    var created = createDebt(draft);
    assistant._pendingDebtDraft = null;
    assistant._lastDebtCreated=created.id?{id:created.id,owner:Store.userId,day:today()}:null;
    if (created.paymentNotRegistered) {
      return 'Cadastrei "' + created.descricao + '", mas não consegui registrar a saída do pagamento. Deixei a conta como A confirmar, fora do total a pagar, sem criar uma saída. Confira a Visão Financeira antes de tentar novamente.';
    }
    if (created.paymentStatus === 'pago') {
      return 'Registrei "' + created.descricao + '" como paga em ' + formatDate(created.dataPagamento) +
        (created.dataPagamento > created.data ? ', depois do vencimento. Vou mostrá-la entre as dívidas pagas em atraso.' : '.');
    }
    if(created.paymentStatus==='indefinido')return 'Cadastrei "'+created.descricao+'" por '+formatMoney(created.valor)+' como A confirmar. Não somei ao total a pagar nem registrei saída. Você pode corrigir em Dívidas.';
    return 'Cadastrei "' + created.descricao + '" no valor de ' + formatMoney(created.valor) +
      ', com vencimento original em ' + formatDate(created.data) +
      (created.data < today() ? '. Ela já aparece como dívida em atraso; nada foi marcado como pago.' : '. Vou acompanhar esse vencimento.');
  }

  function replyToPaymentCheck(assistant, message) {
    var pending = assistant._pendingPaymentCheck;
    var item = pending && findObligation(pending.key);
    if (!item) {
      assistant._pendingPaymentCheck = null;
      return 'Não consegui localizar essa conta na sua agenda financeira. Nenhuma alteração foi feita.';
    }
    var n = normalize(message);
    if (item.status === 'pago') {
      assistant._pendingPaymentCheck = null;
      return 'Essa conta já está registrada como paga. Não criei outro lançamento.';
    }
    if (CANCEL_WORDS.test(n) || /^(depois|agora nao|mais tarde|pular|proxima)$/.test(n)) {
      assistant._pendingPaymentCheck = null;
      return 'Tudo bem. Deixei a conta como está, sem registrar pagamento.';
    }
    var partial = /\b(parcial|uma parte|metade|sinal)\b/.test(n);
    var no = /^(nao|nao consegui|ainda nao|nao paguei|continua pendente|vou pagar|vou tentar|nao foi possivel|nao deu)$/.test(n) ||
      /\b(ainda nao paguei|nao consegui pagar|nao foi paga|nao foi pago)\b/.test(n);
    var yes = /^(sim|sim paguei|paguei|pagamos|pagou|conseguimos|consegui|foi pago|foi paga|ja paguei|quitado|quitada|pago|paga)$/.test(n) ||
      /\b(paguei|pagamos|a casa pagou|conseguimos pagar|consegui pagar|foi pago|foi paga|ja quitamos|ja quitei)\b/.test(n);
    var intent = paymentIntent(message);
    if((yes||intent==='pago')&&(message.includes('?')||/\b(?:talvez|acho|nao sei|pretendo)\b/.test(n)))return 'Você confirma o pagamento? Nenhuma alteração foi feita.';
    const number=String(message).match(/\b(?:paguei|pagamos|quitei)\s+(?:R\$\s*)?(\d+(?:[.,]\d+)*)(?![\d.,/:-])/i);
    const stated=parseMoney(message)??(number?parseMoney('R$ '+number[1]):null);
    if(!no&&(yes||intent==='pago')&&(number||stated!==null)&&(!stated||Math.round(stated*100)!==Math.round(item.amount*100))){
      assistant._pendingPaymentCheck=null;
      return 'O valor informado difere do saldo em aberto de '+formatMoney(item.amount)+'. Confira em Gastos → Registrar pagamento. Nada foi alterado.';
    }
    if (partial || intent === 'parcial') {
      if (window.AlicerceFinanceV2 && window.AlicerceFinanceV2.paymentTarget(Store,item.source,item.id,today())) {
        assistant._pendingPaymentCheck = null;
        return 'O motor financeiro já permite pagamento parcial. Na Visão Financeira, abra a conta e use Registrar ou conciliar pagamento para informar o valor e a data ou vincular um pagamento existente. Não alterei seu saldo.';
      }
      recordPaymentCheck(item, 'parcial');
      assistant._pendingPaymentCheck = null;
      return 'Entendi. Como o Alicerce ainda não controla pagamento parcial dessa conta, mantive o valor total como pendente. Atualize o valor restante no lançamento para não alterar seu saldo incorretamente.';
    }
    if (no || intent === 'pendente') {
      recordPaymentCheck(item, 'nao_pago');
      assistant._pendingPaymentCheck = null;
      return item.dueDate < today()
        ? 'Tudo bem. Mantive "' + item.description + '" como pendente e em atraso na Visão Financeira. Não registrei saída de dinheiro.'
        : 'Tudo bem. Mantive "' + item.description + '" como pendente. Não registrei saída de dinheiro.';
    }
    var explicitDate = parseDate(message);
    // Do not interpret questions, uncertain replies or another bill as confirmation.
    if (pending.requireDate && (yes || intent === 'pago' || pending.awaitingDate)) {
      var dateOnly = String(message).trim().replace(/\b\d{1,2}[\/.-]\d{1,2}(?:[\/.-]\d{2,4})?\b/g, ' ');
      var answerWords = normalize(dateOnly).replace(/\b(?:sim|ja|paguei|pagamos|quitei|quitamos|foi|pago|paga|quitado|quitada|hoje|ontem|anteontem|semana|passada|ha|dias?|no|em|de|dia|na|segunda|terca|quarta|quinta|sexta|sabado|domingo|feira|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|\d+)\b/g, ' ').trim();
      if (/\?/.test(message) || (answerWords && !normalize(item.description).includes(answerWords.replace(/\s+/g, ' ')))) {
        return 'Estamos conferindo "' + item.description + '". Responda sim, ainda não ou informe a data em que pagou essa conta.';
      }
    }
    if (pending.requireDate && pending.awaitingDate && explicitDate && !/[\?]/.test(message) &&
        !/\b(nao sei|talvez|acho|vou|pretendo|se|quando)\b/.test(n)) {
      yes = true;
    }
    if (pending.requireDate && /^(?:sim|paguei|ja paguei|sim paguei)\b/.test(n) && explicitDate) yes = true;
    if (yes || intent === 'pago') {
      if (pending.requireDate && !explicitDate) {
        pending.awaitingDate = true;
        return 'Em que dia você pagou "' + item.description + '"? Pode dizer hoje, ontem ou informar a data. Ainda não alterei seu saldo.';
      }
      var paidDate = explicitDate || today();
      if (paidDate > today()) return 'Essa data ainda está no futuro. Você já pagou ou pretende pagar nessa data?';
      if (item.paymentHistory && item.paymentHistory.length) {
        assistant._pendingPaymentCheck = null;
        return 'Esta conta já tem pagamento vinculado. Restam ' + formatMoney(item.amount) + '. Use Registrar ou conciliar pagamento na Visão Financeira para quitar somente o restante. Não registrei outra saída.';
      }
      const candidates=root.AlicerceFinanceV2?.paymentCandidates?.(Store,item.source,item.id,today())||[];
      if(candidates.length){
        assistant._pendingPaymentCheck=null;
        const first=candidates[0];
        return 'Já existe uma saída parecida de '+formatMoney(first.amountCents/100)+' em '+formatDate(first.date)+'. Confira em Gastos → Registrar pagamento antes de vincular. Não registrei outra saída.';
      }
      try {
        markPaid(item, paidDate);
      } catch (error) {
        return 'Não consegui confirmar o lançamento do pagamento de "' + item.description + '". Mantive a confirmação pendente e não vou considerar a conta quitada até o registro financeiro ser concluído.';
      }
      assistant._pendingPaymentCheck = null;
      var late = paidDate > item.dueDate;
      return 'Registrei "' + item.description + '" como paga em ' + formatDate(paidDate) +
        (late ? '. Como o pagamento ocorreu depois do vencimento, ela aparece em "Dívidas pagas em atraso" na Visão Financeira.' : '. Ela foi paga dentro do prazo.');
    }
    return 'Só para confirmar: a casa conseguiu pagar "' + item.description + '" ou ela continua pendente?';
  }

  function financialAnswer(message) {
    var n = normalize(stripWakeWord(message));
    var amountQuestion=/^(quanto (?:eu )?devo(?: pagar)?|qual (?:e )?o total que (?:eu )?devo)$/.test(n);
    if (!amountQuestion&&!/\b(divida|dividas|conta|contas|boleto|boletos|fatura|faturas|atraso|atrasada|atrasadas|vencida|vencidas|pagas|pagamentos)\b/.test(n)) return null;
    if (!amountQuestion&&!/\b(quais|minhas|meus|quantas|quanto|como|mostra|mostre|listar|liste|ver|tem|tenho|estao|esta|foram|pagas|pagos|paguei|atrasad|vencid|vencem|historico|situacao)\b/.test(n)) return null;
    var view=getOverview(), lines=[];
    var showPaid=/\b(pagas|pagos|quitadas|quitados|historico|ja paguei|ja quitei)\b/.test(n)&&!/\b(e|tambem)\s+(?:as )?(?:pendentes|dividas)\b/.test(n);
    if(showPaid){
      var late=/\b(atraso|atrasadas|atrasados|apos o vencimento)\b/.test(n);
      var paid=late?view.paidLate:view.paid;
      lines.push((late?'Pagamentos feitos após o vencimento':'Histórico de contas quitadas')+': '+formatMoney(totalRows(paid))+' · '+paid.length+' registro(s).');
      paid.slice(0,5).forEach(function(r){lines.push('• '+r.description+' — '+formatMoney(r.amount)+(r.paidDate?' · '+formatDate(r.paidDate):' · sem data de pagamento'));});
      if(paid.length>5)lines.push('Veja os demais em Dívidas > Quitadas.');
      return lines.join('\n');
    }
    if(/\b(a confirmar|sem confirmacao|indefinidas)\b/.test(n)){
      lines.push('A confirmar: '+formatMoney(view.unknownTotal)+' · '+view.unknown.length+' registro(s), fora do total a pagar.');
      view.unknown.slice(0,5).forEach(function(r){lines.push('• '+billSummary(r));});
      return lines.join('\n');
    }
    var overdueOnly=/\b(atrasadas|vencidas|em atraso)\b/.test(n)&&!/\b(todas|total|situacao)\b/.test(n);
    if(overdueOnly){
      lines.push('Em atraso: '+formatMoney(view.overdueTotal)+' · '+view.overdue.length+' conta(s).');
      view.overdue.slice(0,5).forEach(function(r){lines.push('• '+billSummary(r));});
      if(view.overdue.length>5)lines.push('Veja as demais em Dívidas > Atrasadas.');
      return lines.join('\n');
    }
    lines.push('Falta pagar: '+formatMoney(view.pendingTotal)+' · '+view.pendingCount+' conta(s).');
    lines.push('• Em atraso: '+formatMoney(view.overdueTotal));
    lines.push('• A vencer neste mês: '+formatMoney(view.currentTotal));
    lines.push('• Meses futuros: '+formatMoney(view.futureTotal));
    if(view.undated.length)lines.push('• Sem vencimento informado: '+formatMoney(view.undatedTotal));
    if(view.unknown.length)lines.push('A confirmar (fora do total): '+formatMoney(view.unknownTotal)+'.');
    if(!view.pendingCount)lines.push('Nenhuma pendência confirmada nos registros disponíveis.');
    else if(/\b(listar|liste|quais)\b/.test(n)){
      var pending=view.all.filter(function(r){return r.status==='pendente';});
      lines.push('Contas em aberto:');
      pending.slice(0,8).forEach(function(r){lines.push('• '+billSummary(r));});
      if(pending.length>8)lines.push('Mais '+(pending.length-8)+' conta(s) em Dívidas > Em aberto.');
    }else lines.push('Posso mostrar as atrasadas, as próximas ou as quitadas.');
    return lines.join('\n');
  }


  // Planejamento: mesmo cadastro de contas, sem registrar dinheiro simulado.
  function monthOffset(key, offset) {
    var p = key.split('-').map(Number), d = new Date(p[0], p[1] - 1 + offset, 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }
  function cents(value) {
    var n = Number(value);
    return Number.isFinite(n) && n > 0 && n <= 100000000 ? Math.round(n * 100) : 0;
  }
  function totalRows(rows) {
    return rows.reduce(function (sum, row) { return sum + cents(row.amount); }, 0) / 100;
  }
  function planningRows(asOf) {
    var rows=getObligations().filter(function (r) { return cents(r.amount) > 0; });
    (Store.installments||[]).forEach(function (r) {
      if (!r || !r.id || r.tipo!=='cartao' || (r.userId&&r.userId!==Store.userId) || !validIso(r.data) || !cents(r.valor)) return;
      var state=window.AlicerceFinanceV2?.debtPaymentState?.(Store,'installment',r.id,asOf||today());
      if(state){
        rows.push({key:'card:'+r.id,source:'card',id:String(r.id),description:billLabel(obligationDescription(r)),
          amount:(state.status==='pago'?state.originalCents:state.remainingCents)/100,originalAmount:state.originalCents/100,
          paidAmount:state.paidCents/100,dueDate:r.data,status:state.status,paidDate:state.paidDate,record:r});
        return;
      }
      var paid=r.status==='pago'||r.paymentStatus==='pago'||r.status==='recebido';
      rows.push({key:'card:'+r.id,source:'card',id:String(r.id),description:billLabel(obligationDescription(r)),amount:Number(r.valor),dueDate:r.data,status:paid?'pago':'pendente',paidDate:paid?paymentDateFor(r,'installment'):'',record:r});
    });
    return rows;
  }
  function essential(row) {
    return row.record.planningKind === 'essential' ||
      /\b(aluguel|energia|agua|luz|gas|feira|alimentacao|mercado|moradia|remedio|transporte)\b/.test(normalize(row.description));
  }
  function planningLedger(asOf) {
    var core = window.AlicerceFinanceV2;
    if (!core || !Store.userId) return null;
    var rows = core.snapshot(Store, asOf).rows;
    var pending = rows.filter(r => r.status === 'pendente' && r.dueDate).map(r => ({
      key:r.ledgerKey, description:billLabel(r.descricao), amount:r.valor, amountCents:r.amountCents,
      dueDate:r.dueDate, record:r, status:r.status
    }));
    pending.sort((a,b) => a.dueDate.localeCompare(b.dueDate) ||
      Number(essential(b)) - Number(essential(a)) || a.key.localeCompare(b.key));
    return {pending, reviewCount:rows.filter(r => r.status === 'indefinido' || r.status === 'pendente' && !r.dueDate).length};
  }
  function planningWindow(ledger, end) {
    return {end, pending:ledger.pending.filter(r => r.dueDate <= end), reviewCount:ledger.reviewCount};
  }
  function planningSnapshot(asOf) {
    asOf = validIso(asOf) ? asOf : today();
    var key = asOf.slice(0, 7), rows = planningRows(asOf);
    var monthly = rows.filter(function (r) { return r.dueDate.slice(0, 7) === key; });
    var pending = rows.filter(function (r) { return r.status !== 'pago' && r.dueDate.slice(0, 7) <= key; });
    pending.sort(function (a, b) {
      return Number(b.dueDate < asOf) - Number(a.dueDate < asOf) ||
        Number(essential(b)) - Number(essential(a)) || a.dueDate.localeCompare(b.dueDate);
    });
    var ledger = planningLedger(asOf);
    if (ledger) pending = ledger.pending.filter(r => r.dueDate.slice(0,7) <= key);
    var history = Array.from({length: 12}, function (_, i) {
      var m = key.slice(0,4) + '-' + String(i + 1).padStart(2, '0'), monthRows = rows.filter(function (r) { return r.dueDate.slice(0, 7) === m; });
      var known = monthRows.filter(function (r) { return r.status === 'pago' && validIso(r.paidDate) && r.paidDate <= asOf; });
      var onTime = known.filter(function (r) { return r.paidDate <= r.dueDate; });
      var cutoff = monthOffset(m, 1) + '-01';
      var lateCarry = monthRows.filter(function (r) {
        return r.status !== 'pago' || validIso(r.paidDate) && r.paidDate >= cutoff;
      });
      var missingDate = monthRows.some(function (r) { return r.status === 'pago' && (!validIso(r.paidDate) || r.paidDate > asOf); });
      var complete = monthRows.length > 0 && known.length === monthRows.length;
      var last = complete ? known.map(function (r) { return r.paidDate; }).sort().pop() : '';
      var days = last ? Math.max(0, Math.round((Date.parse(last+'T00:00:00Z') - Date.parse(m+'-01T00:00:00Z'))/86400000)+1) : null;
      var state = m > key ? 'future' : m === key ? 'open' : !monthRows.length ? 'empty' : lateCarry.length ? 'carried' : missingDate ? 'unknown' : 'closed';
      return {month:m, state:state, count:monthRows.length, total:totalRows(monthRows), carried: m < key ? totalRows(lateCarry) : null, days:days, onTime:onTime.length, dated:known.length};
    });
    var future = Array.from({length: 12}, function (_, i) {
      var m = monthOffset(key, i+1), upcoming = rows.filter(function (r) { return r.dueDate.slice(0,7) === m; });
      var open = ledger ? ledger.pending.filter(r => r.dueDate.slice(0,7) === m) : upcoming.filter(r => r.status !== 'pago');
      return {month:m,total:totalRows(upcoming),pending:totalRows(open),count:Math.max(open.length,upcoming.length)};
    });
    var confirmed=monthly.filter(r=>r.status==='pago'||r.status==='pendente');
    return {month:key, total:totalRows(confirmed.map(r=>({amount:r.originalAmount||r.amount}))),
      paid:totalRows(confirmed.map(r=>({amount:r.status==='pago'?r.amount:r.paidAmount||0}))),
      pending:pending, remaining:totalRows(pending), overdue:totalRows(pending.filter(function (r) {return r.dueDate < asOf;})),
      carry:totalRows(pending.filter(function (r) {return r.dueDate.slice(0,7)<key;})),
      simulation:ledger ? planningWindow(ledger, shiftDate(asOf, 7)) : null, history:history,future:future};
  }
  function simulatePlanning(amount, snapshot) {
    var remaining = window.AlicerceFinanceV2 ? window.AlicerceFinanceV2.cents(amount) : cents(amount), covered = [], blocked = [];
    var view = snapshot || planningSnapshot();
    (view.simulation || view).pending.forEach(function (r) {
      var cost = r.amountCents ?? cents(r.amount);
      if (cost <= remaining && !blocked.length) { covered.push(r); remaining -= cost; }
      else blocked.push(r);
    });
    return {covered:covered, blocked:blocked, remaining:remaining/100};
  }
  function forecastText(forecast) {
    var gap = forecast.firstGap;
    var summary = 'Se as entradas previstas (' + formatMoney(forecast.incomeCents / 100) + ') chegarem nas datas cadastradas, o saldo ao fim de ' +
      formatDate(forecast.end) + ' será ' + formatMoney(forecast.closingCents / 100) + '.';
    if (!gap) return summary + ' As contas cadastradas ficam cobertas ao fim de cada dia.';
    var names = gap.bills.slice(0,3).map(billLabel);
    return summary + ' Primeira falta em ' + formatDate(gap.date) + ': ' + formatMoney(gap.missingCents / 100) +
      (names.length ? ' após considerar ' + names.join(', ') : '') + '.';
  }
  function annualForecast() {
    var core = window.AlicerceFinanceV2;
    if (!core || !Store.userId || !Store.getMotorFinanceiro) return null;
    var balance = Store.getMotorFinanceiro();
    if (!balance.saldoInformado || balance.referenciaSaldo?.motorVersion !== 2) return 'Informe o saldo real para projetar os próximos 12 meses.';
    var asOf = today(), end = shiftDate(monthOffset(asOf.slice(0,7),12) + '-01',-1);
    var opening = core.cents(Math.abs(balance.disponivel));
    if (opening === null) return 'Confira o saldo real para projetar os próximos 12 meses.';
    return forecastText(core.forecast(Store,asOf,end,balance.disponivel < 0 ? -opening : opening));
  }
  function preventiveAnswer(message, hypothetical, assistant) {
    var core = window.AlicerceFinanceV2;
    if (!core || !Store.userId) return null;
    var query = normalize(message);
    var priority = /\b(qual|quais|que) (?:as? )?(contas?|dividas?|boletos?) (?:eu |devo |posso |consigo |eu devo )*(pagar|quitar|priorizar)\b/.test(query) ||
      (/\b(priorizar|prioridade)\b/.test(query) && /\b(contas?|dividas?|boletos?)\b/.test(query)) ||
      /\b(risco de atraso|risco de faltar dinheiro)\b/.test(query);
    var deadline = message.match(/\bat[ée]\s+(?:o\s+)?(?:dia\s+)?(\d{1,2})(?:\/(\d{1,2})(?:\/(\d{4}))?)?(?![\d/])/i);
    var datedQuestion = deadline && /\b(dinheiro|saldo|vai dar|da ate|consigo pagar|tenho)\b/.test(query);
    if (!priority && !hypothetical && !datedQuestion) return null;
    var asOf = today(), end = shiftDate(asOf, 7);
    if (deadline) {
      var month = deadline[2] ? (deadline[3] || asOf.slice(0,4)) + '-' + deadline[2].padStart(2,'0') : asOf.slice(0,7);
      end = month + '-' + deadline[1].padStart(2,'0');
      if (!deadline[2] && end < asOf) end = monthOffset(month,1) + '-' + deadline[1].padStart(2,'0');
      if (!validIso(end) || end < asOf) return 'Informe uma data válida a partir de hoje para a projeção.';
      message = message.replace(deadline[0], '');
    }
    var ledger = planningLedger(asOf);
    var view = planningWindow(ledger, end);
    var note = view.reviewCount ? '\nConfira a situação ou o vencimento de ' + view.reviewCount + ' registro(s) fora do cálculo.' : '';
    if (!view.pending.length && !datedQuestion) {
      var next = ledger.pending[0];
      return 'Nenhuma conta em aberto com vencimento confirmado até ' + formatDate(end) + '.' +
        (next ? ' A próxima é ' + next.description + ', de ' + formatMoney(next.amount) + ', em ' + formatDate(next.dueDate) + '.' : '') + note;
    }
    var first = view.pending[0];
    var due = first && first.dueDate < asOf ? 'venceu em ' : 'vence em ';
    var lines = first ? ['Por vencimento, a primeira conta é ' + first.description + ' (' + formatMoney(first.amount) + '), que ' + due + formatDate(first.dueDate) + '.'] : [];
    var amount = parseMoney(message);
    if (amount === null) {
      var match = String(message).match(/(?:tenho|com|conseguir|tiver|receber|ganhar|consegui|ganhei|recebi)\s+(\d+(?:[.,]\d{1,2})?)(?![\d.,])/i);
      if (match) amount = Number(match[1].replace(',', '.'));
    }
    if (/[-−]\s*(?:R\$\s*)?\d/i.test(message) || (String(message).match(/\d[\d.,]*/g) || []).length > 1) {
      return lines.join('\n') + '\nInforme um único valor disponível, a partir de zero, para simular.' + note;
    }
    if (amount === null && /(?:R\$\s*0(?:,00)?|\b0(?:,00)?\s+reais)\b/i.test(message)) amount = 0;
    var budget = core.cents(amount), opening;
    if (budget === null && !hypothetical && !/\d/.test(message)) {
      var balance = Store.getMotorFinanceiro();
      if (balance.saldoInformado && balance.referenciaSaldo?.motorVersion === 2) {
        budget = core.cents(Math.max(0, balance.disponivel));
        if (balance.disponivel < 0) opening = -core.cents(-balance.disponivel);
        lines.push('Saldo disponível estimado: ' + formatMoney(balance.disponivel) + '.');
      }
    } else if (budget !== null) lines.push('Valor da simulação: ' + formatMoney(budget / 100) + '.');
    var needed = view.pending.reduce((sum, r) => core.addCents(sum, r.amountCents), 0);
    lines.push('Até ' + formatDate(end) + ', incluindo atrasos: ' + formatMoney(needed / 100) + ' em aberto.');
    if (budget === null) lines.push('Para simular, pergunte “Com R$ 300, qual conta pagar primeiro?” e use o valor que você tem disponível.');
    else {
      var remaining = budget;
      var plan = simulatePlanning(budget / 100, view);
      for (var row of plan.covered) {
        remaining -= row.amountCents;
        lines.push('Cobre ' + row.description + ' · ' + formatMoney(row.amount) + '. Restariam ' + formatMoney(remaining / 100) + '.');
      }
      var blocked = plan.blocked[0];
      if (blocked) lines.push('Para quitar ' + blocked.description + ' (vencimento ' + formatDate(blocked.dueDate) + '), faltam ' + formatMoney((blocked.amountCents - remaining) / 100) + '.');
      if (needed > budget) lines.push('Para cobrir todas as contas até essa data, faltam ' + formatMoney((needed - budget) / 100) + '.');
      var forecast = core.forecast(Store,asOf,end,opening ?? budget);
      if (forecast.incomeCents || opening < 0) lines.push(forecastText(forecast));
      if (assistant && amount !== null) assistant._planningTurn = {owner:Store.userId, day:asOf, amount:amount};
    }
    return lines.join('\n') + note;
  }
  function planningAnswer(message, assistant) {
    var n = normalize(stripWakeWord(message)), view, result;
    var hypothetical = /\b(se eu (conseguir|ganhar|receber|tiver)|consegui|recebi|ganhei|tenho (?:r )?\d+)\b/.test(n) &&
      /\b(pagar|quitar|conta|contas|obrigacoes|dividas)\b/.test(n);
    var evolution = /\b(evolucao financeira|meses positivos|melhor mes|quanto tempo|estou melhor|to indo bem|estou indo bem|paguei mais rapido|contas acumuladas)\b/.test(n);
    var future = /\b(proximo mes|proximos meses|mes que vem)\b/.test(n) && /\b(contas|pagar|obrigacoes|dividas|preciso|planejamento)\b/.test(n);
    var monthly = /\b(esse mes|este mes|do mes|neste mes|nesse mes)\b/.test(n) && /\b(pagar|contas|dividas|obrigacoes|preciso|compromissos)\b/.test(n);
    if (/\b(anote|anota|cadastre|cadastra|registre|registra|adicione|adiciona|inclua|crie|marque|quite|paguei)\b/.test(n) && !evolution) return null;
    if (/\b(quanto tempo|melhor mes)\b/.test(n) && !/\b(contas|obrigacoes|pagar|quitar|financeir[oa]|mes)\b/.test(n)) evolution=false;
    if (/\b(todo mes|todos os meses|mensalmente|recorrente|se repetem)\b/.test(n) && /\b(conta|contas|aluguel|obrigacoes|feira|energia|dividas)\b/.test(n))
      return 'Para cadastrar uma obrigação recorrente com valor e vencimento, abra Minha evolução > Meu mês > Adicionar obrigação. Você pode programar até 12 ocorrências sem lançar pagamentos.';
    if (/(?:\b(?:previsao|projecao|planejamento|saldo|risco)\b.*\b12 meses|\b(?:projecao|planejamento) anual\b|\bproximos 12 meses\b)/.test(n) && !/\b(cadastre|anote|registre|paguei)\b/.test(n)) return annualForecast();
    var prevention = preventiveAnswer(message, hypothetical, assistant);
    if (prevention !== null) return prevention;
    if (!hypothetical && !evolution && !future && !monthly) return null;
    view = planningSnapshot();
    if (hypothetical) {
      var amount = parseMoney(message);
      if (!amount) {
        var match = String(message).match(/(?:conseguir|ganhar|receber|tiver|consegui|recebi|ganhei|tenho)\s+(\d+(?:[.,]\d{1,2})?)/i);
        if (match) amount = Number(match[1].replace(',','.'));
      }
      if (!cents(amount)) return 'Qual valor você quer simular para pagar suas obrigações?';
      result = simulatePlanning(amount,view);
      return 'Simulação de '+formatMoney(amount)+': '+(result.covered.length ? result.covered.map(function(r){return r.description+' ('+formatMoney(r.amount)+')';}).join('; ') : 'nenhuma obrigação prioritária pode ser quitada integralmente com esse valor')+'. Restante na simulação: '+formatMoney(result.remaining)+'.'+(result.blocked.length?' Próxima prioridade: '+result.blocked[0].description+' ('+formatMoney(result.blocked[0].amount)+').':'')+' Não registrei pagamentos nem entradas.';
    }
    if (evolution) {
      var closed = view.history.filter(function(r){return r.state==='closed';});
      var known = view.history.filter(function(r){return r.month<view.month&&r.days!==null;});
      return 'Neste ano, '+closed.length+' mês(es) encerrados com todas as obrigações cadastradas pagas até o fim do mês. '+(known.length?'Tempo de quitação registrado: '+known.map(function(r){return r.month+': '+r.days+' dias';}).join('; ')+'.':'Ainda não há histórico completo com datas de pagamento para medir a velocidade.')+' Isso mede obrigações registradas, não comprova saldo financeiro positivo.';
    }
    if (future) return 'Próximos meses (somente obrigações cadastradas): '+view.future.slice(0,4).map(function(r){return r.month+': '+formatMoney(r.pending);}).join('; ')+'. Atrasos anteriores ainda pendentes: '+formatMoney(view.carry)+'. Não contei receitas previstas como dinheiro disponível.';
    if (!view.total && !view.remaining) {
      return 'Não encontrei obrigações financeiras cadastradas com vencimento neste mês nem pendências de meses anteriores. Isso não significa que você não tenha dívidas: confira os registros em Visão Financeira > Conferir pagamentos e se a conta está sincronizada.';
    }
    return 'Neste mês: '+formatMoney(view.total)+' em obrigações cadastradas, '+formatMoney(view.paid)+' já pagas. Falta '+formatMoney(view.remaining)+' incluindo '+formatMoney(view.carry)+' de meses anteriores.'+(view.pending.length?'\nPrioridades:\n'+view.pending.slice(0,8).map(function(r){return '- '+r.description+' — '+formatMoney(r.amount)+' — '+formatDate(r.dueDate);}).join('\n'):'')+' Valores previstos não são pagamentos.';
  }
  function createPlanningObligations(description, amount, firstDue, occurrences, kind) {
    if (!Store.userId || !String(description||'').trim() || String(description).length>100 || !cents(amount) || !validIso(firstDue) || firstDue<today() ||
      !Number.isInteger(occurrences) || occurrences<1 || occurrences>12 || ['essential','fixed','variable','installment'].indexOf(kind)<0) throw new Error('Confira descrição, valor, data e quantidade (1 a 12).');
    var name = String(description).trim(), existing = planningRows(), dates=[];
    var day = Number(firstDue.slice(8));
    for (var i=0;i<occurrences;i++) {
      var m=monthOffset(firstDue.slice(0,7),i), p=m.split('-').map(Number);
      var due=m+'-'+String(Math.min(day,new Date(p[0],p[1],0).getDate())).padStart(2,'0');
      if (!existing.some(function(r){return normalize(r.description)===normalize(name)&&r.dueDate.slice(0,7)===m;})) dates.push(due);
    }
    var count=0;
    dates.forEach(function(due){
      if (!addCommitment({tipo:'compromisso',descricao:name,valor:cents(amount)/100,data:due,dataVencimento:due,status:'pendente',paymentStatus:'pendente',naturezaFinanceira:'divida',origem:'alicia-planejamento',planningKind:kind, dataPagamento:''})) throw new Error('Cadastro interrompido. Confira as obrigações já adicionadas antes de tentar novamente.');
      count++;
    });
    return count;
  }
  var planningTab = 0, planningUser = '', planningValue = '', touchOrigin = null;
  function renderPlanning() {
    if (planningUser !== Store.userId) {planningUser=Store.userId;planningTab=0;planningValue='';}
    var v=planningSnapshot(), tabs=['Este mês','Histórico','Futuro'];
    var h='<section id="alicerce-planning" aria-label="Minha evolução financeira" style="touch-action:pan-y">';
    h+='<div class="vf-plan-tabs" role="group" aria-label="Visões do planejamento">'+tabs.map(function(t,i){return '<button type="button" aria-pressed="'+(i===planningTab)+'" onclick="AliciaDebtFollowup.planningSwitch('+i+')">'+t+'</button>';}).join('')+'</div>';
    var row=function(label,value,sub){return '<div class="vf-plan-row"><div>'+escaped(label)+(sub?'<small>'+escaped(sub)+'</small>':'')+'</div><strong>'+escaped(value)+'</strong></div>';};
    var hero=function(label,value){return '<div class="vf-plan-hero"><small>'+escaped(label)+'</small><strong>'+escaped(value)+'</strong></div>';};
    var labelMonth=function(key){var parts=String(key).split('-');return ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'][Number(parts[1])-1]+' / '+parts[0];};
    if(planningTab===0){
      h+=hero('Ainda falta pagar',formatMoney(v.remaining));
      h+=row('Em atraso',formatMoney(v.overdue));
      h+='<button type="button" class="vf-plan-action" onclick="AliciaDebtFollowup.planningAdd()">Adicionar obrigação <span aria-hidden="true">+</span></button>';
      h+='<h3 class="vf-plan-title">Próximas contas</h3>';
      var items=v.pending.map(function(r){return row(r.description,formatMoney(r.amount),formatDate(r.dueDate)+(essential(r)?' · Essencial':''));});
      h+=items.length?items.slice(0,3).join(''):'<p class="vf-plan-caption">Sem contas pendentes cadastradas.</p>';
      if(items.length>3)h+='<details class="vf-plan-more"><summary>Ver outras '+(items.length-3)+' contas</summary>'+items.slice(3).join('')+'</details>';
      h+='<details class="vf-plan-sim"'+(planningValue?' open':'')+'><summary>Simular pagamentos'+(v.simulation?' até '+escaped(formatDate(v.simulation.end)):'')+'</summary><label for="alicerce-planning-value">Se eu conseguir (R$)</label><input id="alicerce-planning-value" type="number" min="0" max="100000000" step="0.01" inputmode="decimal" value="'+escaped(planningValue)+'" oninput="AliciaDebtFollowup.planningSim(this.value)"><div id="alicerce-planning-result" aria-live="polite">'+planningSimHTML(planningValue,v)+'</div></details>';
    }else if(planningTab===1){
      var history=v.history.filter(function(r){return r.month<=v.month&&r.count;}).reverse();
      var measured=history.filter(function(r){return r.state==='closed'&&r.days!==null;});
      var average=measured.length?Math.round(measured.reduce(function(sum,r){return sum+r.days;},0)/measured.length):null;
      h+=hero('Tempo médio para quitar o mês',average===null?'Sem histórico':average+' dias');
      h+='<p class="vf-plan-caption">'+(measured.length?'Base: '+measured.length+' mês(es) com quitação confirmada e datas registradas.':'Ainda não há meses quitados com datas suficientes.')+'</p>';
      h+='<h3 class="vf-plan-title">Histórico de quitação</h3>';
      var histRows=history.map(function(r){return row(labelMonth(r.month),r.days===null?'Não medido':r.days+' dias',(r.dated?r.onTime+' de '+r.dated+' pagamentos no prazo':'Sem datas de pagamento')+(r.carried?' · Transferido: '+formatMoney(r.carried):''));});
      h+=histRows.length?histRows.slice(0,4).join(''):'<p class="vf-plan-caption">Sem obrigações registradas neste ano.</p>';
      if(histRows.length>4)h+='<details class="vf-plan-more"><summary>Ver histórico completo</summary>'+histRows.slice(4).join('')+'</details>';
    }else{
      var forecast = annualForecast();
      if (forecast) h+='<p class="vf-plan-caption">'+escaped(forecast)+'</p>';
      h+=hero('Previsto para o próximo mês',v.future[0].count?formatMoney(v.future[0].pending):'Sem registros');
      h+='<h3 class="vf-plan-title">Próximos meses</h3>';
      var max=Math.max(1,...v.future.map(function(r){return r.pending;}));
      var months=v.future.map(function(r){return row(labelMonth(r.month),r.count?formatMoney(r.pending):'Sem registros','')+(r.count?'<span class="vf-plan-bar" aria-hidden="true"><i style="width:'+Math.max(0,Math.min(100,r.pending/max*100))+'%"></i></span>':'');});
      h+=months.slice(1,4).join('')+'<details class="vf-plan-more"><summary>Ver demais meses</summary>'+months.slice(4).join('')+'</details>';
      h+='<p class="vf-plan-caption">Projeção das contas cadastradas, sem descontar receitas futuras.</p>';
    }
    h+='<button type="button" class="vf-plan-ask" onclick="AliciaDebtFollowup.planningAsk()">'+planningBrand()+'Perguntar à Alicia</button></section>';
    return h;
  }
  function planningSimHTML(value,view){
    if(value === '' || !Number.isFinite(Number(value)) || Number(value)<0 || Number(value)>100000000)return '<p class="text-muted text-sm">Informe um valor para simular. Nenhum lançamento será criado.</p>';
    if(view.simulation && !view.simulation.pending.length) return '<p>Sem contas em aberto com vencimento confirmado nesse período.</p>';
    var result=simulatePlanning(Number(value),view);
    return '<p><strong>'+result.covered.length+' obrigação(ões) cobertas</strong></p>'+result.covered.map(function(r){return '<div class="text-sm">'+escaped(r.description)+' · '+escaped(formatMoney(r.amount))+'</div>';}).join('')+'<p class="text-sm">Restante: '+escaped(formatMoney(result.remaining))+'</p>'+(result.blocked.length?'<p class="text-sm">Próxima prioridade: '+escaped(result.blocked[0].description)+' · '+escaped(formatMoney(result.blocked[0].amount))+'</p>':'')+'<p class="text-muted text-sm">Simulação, não pagamento.</p>';
  }
  function planningSwitch(i){
    planningTab=Math.max(0,Math.min(2,i));
    var node=document.getElementById('alicerce-planning');
    if(node)node.outerHTML=renderPlanning();
  }
  function planningSim(value){
    planningValue=String(value||'');
    var node=document.getElementById('alicerce-planning-result');
    if(node)node.innerHTML=planningSimHTML(planningValue,planningSnapshot());
  }
  function planningAdd(){
    if(!Store.userId||typeof dialog!=='function')return;
    dialog('Adicionar obrigação','<form id="alicerce-planning-form" onsubmit="event.preventDefault();AliciaDebtFollowup.planningSave(this)"><label>Descrição<input name="description" required maxlength="100" placeholder="Ex.: Feira da família"></label><label>Valor previsto (R$)<input name="amount" type="number" required min="0.01" max="100000000" step="0.01" inputmode="decimal"></label><label>Primeiro vencimento<input name="due" type="date" required min="'+today()+'" value="'+today()+'"></label><label>Tipo<select name="kind"><option value="essential">Essencial / família</option><option value="fixed">Conta fixa</option><option value="variable">Conta variável (estimativa)</option><option value="installment">Parcela</option></select></label><label>Ocorrências mensais<select name="occurrences">'+Array.from({length:12},function(_,i){return '<option value="'+(i+1)+'">'+(i+1)+' mês(es)</option>';}).join('')+'</select></label><p class="text-muted text-sm">O cadastro cria apenas compromissos pendentes. Ocorrências com a mesma descrição no mesmo mês são ignoradas.</p><button class="btn btn-primary btn-block" type="submit">Confirmar cadastro</button><p id="alicerce-planning-feedback" role="status"></p></form>');
  }
  function planningSave(form){
    var feedback=document.getElementById('alicerce-planning-feedback'), fields=form.elements;
    try{
      var count=createPlanningObligations(fields.description.value,Number(fields.amount.value),fields.due.value,Number(fields.occurrences.value),fields.kind.value);
      if(feedback)feedback.textContent=count+' obrigação(ões) cadastrada(s). Nenhum pagamento realizado.';
      var node=document.getElementById('alicerce-planning');if(node)node.outerHTML=renderPlanning();
    }catch(e){if(feedback)feedback.textContent=e.message;}
  }
  function openPlanning(){
    if (typeof go !== 'function') return;
    go('visao');
    if (typeof document === 'undefined') return;
    var section=document.getElementById('visao-planejamento');
    if(section){section.open=true; if(typeof section.scrollIntoView==='function') section.scrollIntoView({block:'start'});}
  }
  function planningAsk(){
    var q=['Quais contas tenho que pagar este mês?','Como está minha evolução financeira?','Quais contas preciso pagar no próximo mês?'][planningTab];
    if(typeof AlicerceIA.experimentar==='function')AlicerceIA.experimentar(q);
    else if(typeof go==='function')go('assistente');
  }
  function installPlanningGestures(){
    if(typeof document==='undefined'||!document.addEventListener||root._alicercePlanningGestures)return;
    root._alicercePlanningGestures=true;
    document.addEventListener('touchstart',function(e){touchOrigin=null;if(e.touches.length!==1||!e.target.closest||!e.target.closest('#alicerce-planning')||e.target.closest('input,select,button,textarea'))return;touchOrigin={x:e.touches[0].clientX,y:e.touches[0].clientY};},{passive:true});
    document.addEventListener('touchcancel',function(){touchOrigin=null;},{passive:true});
    document.addEventListener('touchend',function(e){if(!touchOrigin||!e.changedTouches.length)return;var dx=e.changedTouches[0].clientX-touchOrigin.x,dy=e.changedTouches[0].clientY-touchOrigin.y;touchOrigin=null;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.5)planningSwitch(planningTab+(dx<0?1:-1));},{passive:true});
  }

  function spendingReviewAnswer(n){
    if(!/\b(?:gastos esquecidos|recuperar gastos|conferir gastos esquecidos|gastei tudo|nao lembro (?:de )?(?:todos|todas|onde|quanto|as compras|os gastos))\b/.test(n))return null;
    return 'Em Gastos, escolha o mês e toque em um lançamento para conferir se está pago ou em aberto. Só registre compras que você reconhece.';
  }
  // Consulta sob demanda. Nenhum padrão cria uma obrigação.
  function monthlySignals(mode){
    if(!Store.userId)return "Entre na sua conta para conferir os pagamentos.";
    const now=today(),month=now.slice(0,7),day=Number(now.slice(8));
    const months=[month,...[1,2,3].map(n=>monthOffset(month,-n))];
    const groups=new Map(),blocked=new Set(),results=[];
    const lastDay=Number(shiftDate(monthOffset(month,1)+'-01',-1).slice(8));
    const labels=rows=>new Map((rows||[]).filter(r=>r&&r.id&&(!r.userId||String(r.userId)===String(Store.userId))).map(r=>[String(r.id),r.descricao]));
    const obligations=labels(Store.commitments),expenses=labels(Store.movements);
    const ledger=root.AlicerceFinanceV2.snapshot(Store,now);
    for(const r of ledger.rows){
      const linked=r.commitmentId?obligations.get(String(r.commitmentId)):r.obligationMovementId?expenses.get(String(r.obligationMovementId)):'';
      const name=normalize(linked||r.descricao);
      if(name.length<3||/^(?:compromisso|despesa|gasto|compra|pix|outros|pagamento|parcela|transferencia|conta|mercado)$/.test(name))continue;
      const i=months.indexOf(r.periodDate.slice(0,7));
      if(!r.periodDate||r.linkedPartial||r.installmentId||r.loanId||r.obligationSource==='installment'||r.status==='indefinido'){
        if(i>=0||!r.periodDate)blocked.add(name);
        continue;
      }
      if(i<0)continue;
      if(!groups.has(name))groups.set(name,[]);
      const slots=groups.get(name);
      if(slots[i]||i>0&&r.status!=='pago')blocked.add(name);
      slots[i]=r;
    }
    for(const [name,slots] of groups){
      if(blocked.has(name)||!slots[1]||!slots[2]||!slots[3])continue;
      const prev=slots.slice(1),current=slots[0];
      const days=prev.map(r=>Number(r.periodDate.slice(8))).sort((a,b)=>a-b);
      if(days[2]-days[0]>7)continue;
      const values=prev.map(r=>r.amountCents).sort((a,b)=>a-b);
      const typical=values[1],amount=n=>formatMoney(n/100);
      const window=days[0]===days[2]?'dia '+days[0]:'dias '+days[0]+' a '+days[2];
      if(mode==='missing'&&(current||day<Math.min(days[2],lastDay)))continue;
      if(mode==='all'||mode==='missing'){
        results.push(name+' · '+window+' · mediana '+amount(typical)+(current?(current.status==='pago'?' · pago':' · em aberto'):' · sem registro neste mês'));
      }else if(current&&current.status==='pago'){
        const delta=current.amountCents-typical;
        if(delta&&(mode==='change'||(mode==='up'?delta>0:delta<0)))
          results.push(name+' · '+amount(current.amountCents)+' ('+(delta>0?'+':'−')+amount(Math.abs(delta))+')');
      }
    }
    if(!results.length)return mode==='missing'?'Não encontrei pagamentos recorrentes ausentes até hoje. Isso não garante que todas as contas foram registradas.':'Não encontrei resultados para essa comparação. Preciso de um pagamento com o mesmo nome por mês, em dias próximos, nos três meses anteriores.';
    const title=mode==='missing'?'Possíveis contas a conferir. O dia habitual de pagamento chegou ou passou. Não é confirmação de atraso.':mode==='all'?'Pagamentos frequentes nos três meses anteriores. Dias de pagamento, não vencimentos.':'Pagamentos deste mês e diferença para a mediana dos três meses anteriores.';
    return title+'\n'+results.slice(0,8).join('\n')+(results.length>8?'\nMais '+(results.length-8)+' resultados.':'')+'\nNada foi alterado.';
  }
  function behaviorAnswer(n){
    const compare=/^(?:o que mudou nos meus gastos|onde gastei (?:mais|menos)|meus gastos (?:aumentaram|diminuiram|mudaram)|como mudaram meus gastos)$/.test(n);
    if(!compare&&!/\b(?:padroes? de (?:consumo|gastos?)|habitos? (?:financeiros?|de consumo|de gastos?)|memoria (?:financeira|comportamental)|gastos? repetitivos?|gastos? recorrentes?)\b/.test(n))return null;
    if(/\b(?:anote|cadastre|registre|adicione|paguei|quitei|comprei)\b/.test(n))return null;
    var core=root.AlicerceFinanceV2,b=core&&core.behavior(Store,today());
    if(!b)return null;
    if(!b.count)return 'Ainda não encontrei gastos pagos registrados nos últimos 14 dias. Não posso concluir que você não gastou.';
    var lines=['Nos últimos 14 dias, você registrou '+formatMoney(b.totalCents/100)+' em '+b.count+' gasto(s), sem contar pagamentos de dívidas vinculados.'];
    if(b.comparable)lines.push('Nos 14 dias anteriores: '+formatMoney(b.previousCents/100)+'. Variação dos registros: '+(b.changePercent>0?'+':'')+b.changePercent+'%.');
    else lines.push('Não há dias registrados suficientes nos dois períodos para concluir uma tendência.');
    const label=p=>typeof Interpreter!=='undefined'&&Interpreter.subDisplay?Interpreter.subDisplay(p.subcategory)||p.subcategory:p.subcategory;
    if(!compare)for(const p of b.patterns.slice(0,3))lines.push(label(p)+' · '+p.count+' gastos em '+p.days+' dias · '+formatMoney(p.totalCents/100));
    if(b.flexibleCents)lines.push(formatMoney(b.flexibleCents/100)+' em gastos confirmados como flexíveis.');
    const changes=(b.changes||[]).filter(c=>/mais$/.test(n)?c.delta>0:/menos$/.test(n)?c.delta<0:true);
    for(const c of changes.slice(0,3)){
      lines.push(label(c)+' · de '+formatMoney(c.before/100)+' para '+formatMoney(c.after/100)+' ('+(c.delta>0?'+':'−')+formatMoney(Math.abs(c.delta)/100)+')');
    }
    if(compare&&!changes.length)lines.push('Sem mudança correspondente. Comparo apenas grupos com registros em 3 ou mais dias por período.');
    if(b.unclassifiedCents)lines.push(formatMoney(b.unclassifiedCents/100)+' sem finalidade confirmada. Com esses dados, não vou presumir desperdício.');
    return lines.join('\n');
  }
  function handleMessage(assistant, message) {
    var raw = String(message || '').trim();
    if (!raw) return null;
    var n = normalize(stripWakeWord(raw));

    if(n==='descartar rascunho'&&(assistant._pendingDebtDraft||keepDraft())){
      assistant._pendingDebtDraft=null;keepDraft(null);return 'Rascunho da conta descartado.';
    }
    if(n==='retomar conta'&&!assistant._pendingPaymentCheck&&!assistant._pendingAppointmentDraft){
      const d=assistant._pendingDebtDraft||keepDraft();
      if(!d)return 'Não há rascunho de conta nesta aba hoje.';
      assistant._pendingDebtDraft=d;
      return [d.description,d.amount&&formatMoney(d.amount),d.dueDate&&formatDate(d.dueDate),debtFollowupQuestion(d)|| (d.invoiceReview?'Diga “salvar” para confirmar.':'')].filter(Boolean).join(' · ');
    }
    var prior = assistant._planningTurn;
    assistant._planningTurn = null;
    var review = reviewBill(assistant, n, raw);
    if (review !== null) return review;

    var requestedFilter = paymentFilterFromMessage(n);
    if (requestedFilter && !assistant._pendingAppointmentDraft && !assistant._pendingDebtDraft) {
      assistant._pendingPaymentCheck = null;
      return startPaymentReview(assistant, requestedFilter);
    }
    if (assistant._pendingPaymentCheck) return replyToPaymentCheck(assistant, raw);
    if (assistant._paymentReview) return replyToPaymentReview(assistant, n);

    if (assistant._pendingAppointmentDraft) {
      if (CANCEL_WORDS.test(n)) return cancelDraft(assistant);
      return handleAppointment(assistant, raw);
    }
    if (assistant._pendingDebtDraft) {
      if (CANCEL_WORDS.test(n)) return cancelDraft(assistant);
      return handleDebt(assistant, raw);
    }

    if(/^(?:pode )?salv[ae]r?(?: pra mim| para mim)? (?:essa|esta|a) fatura$/.test(n)){
      const last=assistant._lastDebtCreated,record=last?.owner===Store.userId&&last.day===today()&&(Store.commitments||[]).find(r=>r.id===last.id);
      return record?'Já salvei '+record.descricao+' · '+formatMoney(record.valor)+' · vencimento '+formatDate(record.data)+'. Não criei outro lançamento.':'Qual fatura deseja salvar? Informe cartão, valor e vencimento.';
    }
    if (prior && prior.owner === Store.userId && prior.day === today() && /^e ate (?:o )?(?:dia )?\d/.test(n))
      raw = 'Tenho R$ ' + prior.amount.toFixed(2).replace('.',',') + ' ' + raw.replace(/^e\s+/i,'') + '. Vai dar?';
    if(!assistant._pendingExpenseDraft&&!assistant._pendingFinancialReview&&!assistant._pendingExpenseEdit){
      const named=root.AlicerceConversa?.billQuery?.(assistant,Store,n,today(),monthOffset,formatMoney);
      if(named)return named;
      if(typeof aliciaHorizonte==='function'&&/^(?:(?:o )?que preciso conferir|(?:ha|tem) (?:alguma )?inconsistencias?|conferir contas)$/.test(n))
        return aliciaHorizonte(Store.getMotorFinanceiro(),30,{review:true});
      const overview=/^(?:qual (?:e )?(?:a )?minha situacao financeira|como (?:esta|ta) (?:a )?minha situacao(?: financeira)?|como estou(?: financeiramente)?|resumo financeiro|vai faltar dinheiro|consigo pagar (?:tudo|minhas contas))(?: (?:em|nos proximos) (?:7|30|90) dias)?$/.test(n);
      const horizon=n.match(/\b(7|30|90) dias\b/);
      const active=assistant._horizonOwner===Store.userId&&assistant._horizonDay===today();
      const spend=raw.match(/^e se (?:eu )?gastar (?:r\$\s*)?(\d{1,7}(?:[,.]\d{1,2})?)(?: reais)?(?: hoje)?\??$/i);
      const repeat=active&&/^e (?:se (?:eu )?nao receber(?: nada)?|sem (?:novas )?entradas)$/.test(n);
      const follow=active&&/^(?:e )?(?:em |nos proximos |para |daqui a )?(7|30|90) dias$/.test(n);
      assistant._horizonOwner=null;
      if(typeof aliciaHorizonte==='function'&&(spend||repeat||overview||horizon&&(follow||/^(?:quanto (?:vai faltar|falta|preciso|vou precisar)|vai faltar dinheiro|consigo pagar|previsao|proximos \d+ dias)/.test(n)))){
        assistant._horizonOwner=Store.userId;assistant._horizonDay=today();
        const days=repeat||active&&spend?assistant._horizonDays:horizon?Number(horizon[1]):30;
        assistant._horizonDays=days;
        assistant._hypothesis=spend?Number(spend[1].replace(',','.')):follow||repeat?assistant._hypothesis:0;
        return aliciaHorizonte(Store.getMotorFinanceiro(),days,{spend:assistant._hypothesis,noIncome:repeat});
      }
      if(root.AlicerceFinanceV2){
        if(/^(?:quais )?(?:as |minhas )?contas (?:que )?(?:esqueci|faltando|faltam|sumiram|esquecidas|posso ter esquecido)\b/.test(n))return monthlySignals('missing');
        if(/^(?:quais )?(?:as |minhas )?contas (?:mudaram de valor|aumentaram|subiram|ficaram mais caras|baixaram|diminuiram)\b/.test(n))return monthlySignals(n.includes('mudaram')?'change':/baixaram|diminuiram/.test(n)?'down':'up');
        if(/^(?:quais (?:sao )?)?(?:as |minhas |as minhas )?contas (?:se repetem|recorrentes|costumo pagar|pago todo mes|fixas|que pago todo mes)$/.test(n))return monthlySignals('all');
      }
      var forgotten=spendingReviewAnswer(n);if(forgotten!==null)return forgotten;
      var habits=behaviorAnswer(n);if(habits!==null)return habits;
    }
    var planning = planningAnswer(raw, assistant);
    if (planning !== null) return planning;
    if(!assistant._pendingExpenseDraft&&!assistant._pendingFinancialReview){var due=dueAnswer(raw);if(due!==null)return due;}

    var appointmentIntent = /\b(marcar|marca|marque|agendar|agenda|agende|criar|crie|anotar|anote|registrar|registre)\b/.test(n) &&
      APPOINTMENT_WORDS.test(n);
    if (appointmentIntent) return handleAppointment(assistant, raw);

    // A question about previous or future payments is read-only, never a new debt.
    if (/^(?:quais?|quanto|quantas?|como|quando|mostra|mostre|listar|liste|ver|me (?:diz|mostra|mostre))\b/.test(n)) return financialAnswer(raw);
    if (DEBT_KEYWORDS.test(n) && paymentIntent(raw) === 'parcial') return window.AlicerceFinanceV2 ? 'Entendi que houve um pagamento parcial. Na Visão Financeira, localize a conta e use Registrar ou conciliar pagamento se disponível. Não vou quitar a dívida integral nem alterar o saldo sem vincular o pagamento correto.' : 'Entendi que houve um pagamento parcial. Não vou marcar a conta como quitada. Confira o valor restante no cadastro de origem.';
    var debtIntent = DEBT_KEYWORDS.test(n) && (paymentIntent(raw) !== '' ||
      /\b(tenho|tem|anota|anote|registre|registra|cadastre|cadastra|inclua|inclui|adicione|adiciona|guarda|guarde|salva|salve|salvar|fatura aberta|conta aberta|vence|vencem|vencera|vencimento|venceu|vencia|vencida|atrasada|atraso|nao paguei|ficou|pendente|antiga|antigo|de antes|ja paguei|paguei)\b/.test(n));
    if (debtIntent) return handleDebt(assistant, raw);

    return financialAnswer(raw);
  }

  function planningBrand() { return typeof root.aliciaOrb === 'function' ? '<span class="alicia-brand-inline" aria-hidden="true">' + root.aliciaOrb() + '</span>' : ''; }


  // Manual corrections use the existing records, not a parallel table or another balance.
  // Linked payments remain immutable here: the actual payment can be corrected via its own flow.
  var correctionCollections={commitment:'commitments',movement:'movements',installment:'installments'};
  function correctionRecord(source,id){
    if(!Store.userId||!Object.prototype.hasOwnProperty.call(correctionCollections,source)||!id)return null;
    var matches=(Store[correctionCollections[source]]||[]).filter(function(r){
      return r&&String(r.id)===String(id)&&(!r.userId||String(r.userId)===String(Store.userId));
    });
    if(matches.length!==1)return null;
    var r=matches[0];
    if(r.personId||r.familyCategoryId||r.tipo==='lembrete'||source==='movement'&&r.tipo!=='despesa'||
      source==='installment'&&!['pagar','financiamento','consorcio'].includes(r.tipo))return null;
    if(r.installmentId||r.commitmentId||r.obligationMovementId||r.loanId||r.cardId||r.compraId||r.financingId||r.financiamentoId||r.consorcioId||r.consortiumId||r.insuranceId||r.benefitWalletId||r.benefitId||r.benefitCardId)return null;
    return r;
  }
  function correctionSignature(source,record){
    var core=root.AlicerceFinanceV2, state=core&&core.debtPaymentState(Store,source,record.id,today());
    var links=(Store.movements||[]).filter(function(m){
      return m&&(!m.userId||String(m.userId)===String(Store.userId))&&(
        source==='commitment'&&String(m.commitmentId||'')===String(record.id)||
        source==='movement'&&String(m.obligationMovementId||'')===String(record.id)||
        source==='installment'&&String(m.installmentId||'')===String(record.id)||
        [record.expenseMovementId,record.cashMovementId,record.settlementId,record.paymentMovementId].some(function(id){return id&&String(id)===String(m.id);}));
    });
    return JSON.stringify([String(Store.userId),source,String(record.id),record.descricao,record.estabelecimento,record.valor,record.data,record.dataVencimento,record.vencimentoOriginal,record.status,record.paymentStatus,record.dataPagamento,links.map(function(m){return [m.id,m.valor,m.status,m.paymentStatus,m.data,m.dataPagamento];}),state&&state.paidCents]);
  }
  function correctionPlan(input){
    var core=root.AlicerceFinanceV2,x=input||{};
    if(!core||!Store.userId)return {ok:false,error:'Entre na sua conta.'};
    var description=String(x.description||'').trim(),amount=core.cents(x.amount),due=String(x.dueDate||''),status=String(x.status||''),paidDate=String(x.paidDate||'');
    if(!description||description.length>120)return {ok:false,error:'Informe uma descrição curta da dívida.'};
    if(typeof root.alicerceDocumentoOCRSuspeito==='function'&&root.alicerceDocumentoOCRSuspeito(description))return {ok:false,error:'Use uma descrição, não o texto inteiro da nota.'};
    if(!amount||amount>100000000)return {ok:false,error:'Informe um valor maior que zero e até R$ 1.000.000.'};
    if(!validIso(due))return {ok:false,error:'Informe a data original do vencimento.'};
    if(!['pendente','pago','indefinido'].includes(status))return {ok:false,error:'Escolha Pago, Em aberto ou A confirmar.'};
    if(status==='pago'&&(!validIso(paidDate)||paidDate>today()))return {ok:false,error:'Informe a data real do pagamento, sem data futura.'};
    var patch={descricao:description,valor:amount/100,dataVencimento:due,vencimentoOriginal:due,status:status,paymentStatus:status,naturezaFinanceira:'divida'};
    if(status==='pago')patch.dataPagamento=paidDate;else patch.dataPagamento='';
    if(!x.id){
      var duplicate=overviewRows().some(function(r){return r.dueDate===due&&normalize(r.description)===normalize(description)&&core.cents(r.originalAmount||r.amount)===amount;});
      if(duplicate)return {ok:false,error:'Já existe uma dívida com o mesmo nome, valor e vencimento. Use Corrigir dados para atualizar a existente.'};
      return {ok:true,kind:'create',record:Object.assign({tipo:'conta',data:due,origem:'manual'},patch)};
    }
    var raw=correctionRecord(x.source,x.id);
    if(!raw||core.status(raw)==='encerrado')return {ok:false,error:'Este registro está vinculado a outro cadastro; revise na origem.'};
    if(x.signature!==correctionSignature(x.source,raw))return {ok:false,error:'O lançamento mudou. Reabra a correção.'};
    var state=core.debtPaymentState(Store,x.source,x.id,today());
    var links=(Store.movements||[]).filter(function(m){
      return m&&(!m.userId||String(m.userId)===String(Store.userId))&&(
        x.source==='commitment'&&String(m.commitmentId||'')===String(x.id)||
        x.source==='movement'&&String(m.obligationMovementId||'')===String(x.id)||
        x.source==='installment'&&String(m.installmentId||'')===String(x.id)||
        [raw.expenseMovementId,raw.cashMovementId,raw.settlementId,raw.paymentMovementId].some(function(id){return id&&String(id)===String(m.id);}));
    });
    if(links.length){
      var linkedPaid=state&&state.payments&&state.payments.reduce(function(n,p){return n+p.amountCents;},0);
      if(!state||state.overpaid||!linkedPaid||linkedPaid>amount||links.length!==state.payments.length)
        return {ok:false,error:'Confira os pagamentos vinculados antes de alterar esta dívida.'};
      var expected=linkedPaid===amount?'pago':'pendente';
      var lastPayment=state.payments.map(function(p){return p.date;}).sort().pop();
      if(status!==expected||status==='pago'&&paidDate!==lastPayment)
        return {ok:false,error:'A situação e a data precisam refletir os pagamentos vinculados. Corrija o pagamento na origem, sem duplicar saídas.'};
    }
    if(x.source==='movement'&&x.merchant!==undefined&&raw.naturezaFinanceira!=='divida'&&!raw.dataVencimento&&!raw.vencimentoOriginal){
      var merchant=String(x.merchant||'').trim();
      if(merchant.length>100||(typeof root.alicerceDocumentoOCRSuspeito==='function'&&root.alicerceDocumentoOCRSuspeito(merchant)))return {ok:false,error:'Informe apenas o nome do estabelecimento.'};
      patch.estabelecimento=merchant;
    }
    if(x.source==='commitment'||x.source==='installment')patch.data=due;
    else {
      patch.data=status==='pago'?paidDate:due;
      // A paid everyday expense is not a debt just because its data was corrected.
      if(raw.naturezaFinanceira!=='divida'&&core.status(raw)!=='pendente'&&status==='pago'&&!raw.dataVencimento&&!raw.vencimentoOriginal){
        delete patch.naturezaFinanceira;delete patch.dataVencimento;delete patch.vencimentoOriginal;
      }
    }
    return {ok:true,kind:'edit',record:raw,patch:patch};
  }
  function debtFormHTML(item){
    var raw=item&&correctionRecord(item.source,item.id);
    if(item&&!raw)return '';
    var source=item?item.source:'',id=item?item.id:'',state=item?item.status:'';
    var name=raw?billLabel(raw.descricao||raw.estabelecimento||raw.local):'';
    var due=item&&item.dueDate||'',paid=item&&item.paidDate||'';
    var ordinary=raw&&source==='movement'&&raw.naturezaFinanceira!=='divida'&&state==='pago'&&!raw.dataVencimento&&!raw.vencimentoOriginal;
    var amount=raw&&Number(raw.valor)>0?Number(raw.valor).toFixed(2):'';
    var signature=raw?correctionSignature(source,raw):'';
    var options=[['','Selecione'],['pendente','Em aberto'],['pago','Pago'],['indefinido','A confirmar']].map(function(opt){
      return '<option value="'+opt[0]+'"'+(state===opt[0]?' selected':'')+'>'+opt[1]+'</option>';
    }).join('');
    return '<details class="'+(raw?'ag-category-edit':'ag-inline-add')+'" style="margin:10px 0"><summary style="cursor:pointer;font-weight:700">'+(raw?'Corrigir dados':'+ Nova dívida')+'</summary>'+
      '<form style="display:grid;gap:10px;margin-top:12px" data-source="'+escaped(source)+'" data-id="'+escaped(id)+'" data-owner="'+escaped(String(Store.userId||''))+'" data-signature="'+escaped(signature)+'" onsubmit="return AliciaDebtFollowup.saveDebtForm(this,event)">'+
      '<label>Descrição<input name="description" required maxlength="120" value="'+escaped(name)+'" placeholder="Ex.: aluguel, internet"></label>'+
      (ordinary?'<label>Estabelecimento (opcional)<input name="merchant" maxlength="100" value="'+escaped(raw.estabelecimento||'')+'"></label>':'')+
      '<label>Valor original (R$)<input type="number" name="amount" required min="0.01" max="1000000" step="0.01" inputmode="decimal" value="'+escaped(amount)+'"></label>'+
      '<label>'+(ordinary?'Data do lançamento':'Vencimento original')+'<input type="date" name="dueDate" required value="'+escaped(due)+'"></label>'+
      '<label>Situação<select name="status" required onchange="AliciaDebtFollowup.toggleDebtDate(this.form)">'+options+'</select></label>'+
      '<label data-paid-date'+(state==='pago'?'':' hidden')+'>Data do pagamento<input type="date" name="paidDate" max="'+today()+'" value="'+escaped(paid)+'"'+(state==='pago'?' required':' disabled')+'></label>'+
      '<p class="ag-note">'+(ordinary?'Corrija apenas os dados reais da compra.':'A confirmar fica fora do total em aberto. Pagamentos vinculados são preservados.')+'</p>'+
      (!raw&&root.AlicerceDetalhes?root.AlicerceDetalhes.fields():'')+
      '<button type="submit" class="btn btn-primary btn-block">'+(raw?'Salvar correção':'Adicionar dívida')+'</button><div class="ag-note" role="status" data-debt-error></div></form></details>';
  }
  function toggleDebtDate(form){
    var paid=form.elements.status.value==='pago',label=form.querySelector('[data-paid-date]'),input=form.elements.paidDate;
    label.hidden=!paid;input.required=paid;input.disabled=!paid;
  }
  function saveDebtForm(form,event){
    event.preventDefault();
    if(!Store.userId||String(Store.userId)!==form.dataset.owner)return false;
    var values={id:form.dataset.id,source:form.dataset.source,signature:form.dataset.signature,description:form.elements.description.value,
      amount:form.elements.amount.value,dueDate:form.elements.dueDate.value,status:form.elements.status.value,paidDate:form.elements.paidDate.value,merchant:form.elements.merchant?form.elements.merchant.value:undefined};
    var plan=correctionPlan(values),error=form.querySelector('[data-debt-error]');
    if(!plan.ok){error.textContent=plan.error;return false;}
    var note=plan.kind==='create'?'Cadastrar esta dívida com a situação informada? Uma dívida marcada como paga nesta tela é um registro de situação; não cria outra saída de caixa.':
      'Salvar os dados corrigidos? Pagamentos vinculados serão preservados.'+(values.source==='movement'?' O caixa será recalculado de acordo com a situação e data corrigidas.':'');
    var check='Essa data está correta?\nVencimento: '+values.dueDate.split('-').reverse().join('/');
    if(values.status==='pago')check+='\nPagamento: '+values.paidDate.split('-').reverse().join('/');
    if(!root.confirm(check+'\n\n'+note))return false;
    var checked=correctionPlan(values);
    if(!checked.ok){error.textContent=checked.error;return false;}
    if(checked.kind==='create'&&root.AlicerceDetalhes)checked.record.spendingContext=root.AlicerceDetalhes.read(form);
    if(checked.kind==='create'){if(!addCommitment(checked.record)){error.textContent='Não foi possível salvar. Confira a lista.';return false;}}
    else{Object.assign(checked.record,checked.patch);Store.save();}
    // Keep the filtered list on the corrected status, rather than making the item disappear.
    paymentFilter=values.status==='pago'?'pagas':values.status==='indefinido'?'confirmar':'pendentes';
    if(Store.screen==='gastos'&&Store.screenData&&Store.screenData.gastosView!=='debts'&&checked.kind==='edit'){
      var date=values.status==='pago'?values.paidDate:values.dueDate;
      Object.assign(Store.screenData,{month:Number(date.slice(5,7)),year:Number(date.slice(0,4)),gastosCategoria:'',movementId:values.id,obligationSource:values.source});
    }
    if(typeof showToast==='function')showToast(checked.kind==='create'?'Dívida adicionada.':'Dados corrigidos.');
    if(typeof render==='function')render();
    return false;
  }

  // Monthly expenses and the all-period obligations share the same guarded editor.
  function debtButton(source,id){
    return root.AlicerceGastosEditor?.debtButton?.(Store,source,id,escaped)||'';
  }
  function deleteDebt(btn){
    if(!btn||btn.disabled)return;
    var ok=root.AlicerceGastosEditor.deleteDebt(Store,btn,function(message){return root.confirm(message);});
    if(ok===null)return;
    if(ok)btn.disabled=true;
    if(typeof showToast==='function')showToast(ok?'Registro apagado. Totais atualizados.':'Registro alterado ou vinculado. Confira os dados.');
    if(typeof render==='function')render();
  }
  function workspaceCorrection(row){
    if(!row||!row.id)return '';
    var source=row.obligationSource,id=String(row.id);
    var raw=correctionRecord(source,id);
    if(!raw)return '';
    var detail=root.AlicerceFinanceV2&&root.AlicerceFinanceV2.debtPaymentState(Store,source,id,today());
    var ordinary=source==='movement'&&raw.naturezaFinanceira!=='divida'&&!raw.dataVencimento&&!raw.vencimentoOriginal;
    var item={source:source,id:id,status:row.status,dueDate:row.dueDate||row.data||'',paidDate:ordinary?(row.paidDate||''):(detail&&detail.paidDate||'')};
    return debtFormHTML(item);
  }
  // Shared read-only presentation for monthly expenses and debts across periods.
  // A due date is never displayed as an actual payment date for legacy debts.
  function workspaceDisplay(item,isDebt){
    var r=item||{},raw=isDebt?(r.record||{}):r,paid=r.status==='pago',pending=r.status==='pendente';
    var due=validIso(r.dueDate)?r.dueDate:'';
    var payment=isDebt?r.paidDate:(raw.dataPagamento||raw.paidAt||raw.paid_at||'');
    payment=validIso(payment)&&payment<=today()?payment:'';
    var ordinary=!isDebt&&raw.obligationSource==='movement'&&!raw.dataVencimento&&!raw.vencimentoOriginal&&raw.naturezaFinanceira!=='divida';
    var reference=validIso(raw.periodDate||raw.data)?(raw.periodDate||raw.data):'';
    var original=isDebt?cents(r.originalAmount||r.amount):Number(r.originalAmountCents)||cents(raw.valor);
    var remaining=isDebt?cents(r.amount):Number(r.amountCents)||cents(raw.valor);
    var settled=isDebt?cents(r.paidAmount):Math.max(0,original-remaining);
    var partial=pending&&settled>0&&remaining>0&&original>0&&settled+remaining===original;
    var dateLine=paid?(payment?'Pago em '+formatDate(payment):ordinary&&reference?'Lançado em '+formatDate(reference):'Pagamento sem data informada'):
      pending?(due?(due===today()?'Vence hoje':'Vence em '+formatDate(due)):'Sem vencimento'):
      due&&!ordinary?'Vencimento: '+formatDate(due):reference?'Data: '+formatDate(reference):'Data não informada';
    return {dateLine:dateLine,dueLine:paid&&due&&(!ordinary||isDebt)&&due!==payment?'Vencimento: '+formatDate(due):'',
      amountLabel:partial?'Restante':'',partial:partial,partialLabel:partial?'Pago '+formatMoney(settled/100)+' de '+formatMoney(original/100):'',
      percent:partial?Math.min(100,Math.round(settled/original*100)):0};
  }
  function workspaceDebtSummary(){
    var v=getOverview(),selected=(Store.screenData||{}).debtKey||'';
    var money=formatMoney,safe=escaped;
    var dated=Math.max(0,v.pendingTotal-v.overdueTotal-v.undatedTotal);
    var html='<section class="ag-hero ag-finance-hero" aria-label="Dívidas de todos os períodos"><div class="ag-hero-foot"><div><small>Total a pagar · todos os períodos</small><strong>'+money(v.pendingTotal)+'</strong></div><span class="ag-hero-count">'+v.pendingCount+' em aberto</span></div>'+
      '<div class="ag-pending ag-split"><div><small>Com vencimento no prazo</small><strong>'+money(dated)+'</strong></div><div data-late="'+(v.overdueTotal>0)+'"><small>Em atraso</small><strong>'+money(v.overdueTotal)+'</strong></div></div>'+
      (v.undated.length?'<button class="ag-hero-unknown" type="button" onclick="AliciaDebtFollowup.setWorkspaceFilter(\'semdata\')"><span>Sem vencimento</span><strong>'+money(v.undatedTotal)+'</strong></button>':'')+
      '<button class="ag-hero-unknown" type="button" onclick="AliciaDebtFollowup.setWorkspaceFilter(\'pagas\')"><span>Dívidas quitadas · histórico</span><strong>'+money(v.paidTotal)+'</strong></button>'+
      (v.unknown.length?'<button class="ag-hero-unknown" type="button" onclick="AliciaDebtFollowup.setWorkspaceFilter(\'confirmar\')"><span>A confirmar: '+money(v.unknownTotal)+'<small>Fora do total a pagar</small></span><strong>'+v.unknown.length+' ›</strong></button>':'')+'</section>';
    html+=debtFormHTML(null);
    html+='<section class="ag-card ag-list"><div class="ag-section-head"><h2>Contas e dívidas</h2><span class="ag-visible-count">'+filterPayments(paymentFilter).length+' itens</span></div><label class="ag-search">'+(typeof root.icon==='function'?root.icon('search','ico-sm'):'')+'<input type="search" placeholder="Buscar dívida" aria-label="Buscar dívida" oninput="gastoSearch(this)"></label>';
    html+='<div class="ag-debt-filters" role="group" aria-label="Filtrar dívidas">'+Object.keys(paymentFilters).map(function(filter){
      return '<button type="button" class="btn btn-sm '+(paymentFilter===filter?'btn-primary':'btn-secondary')+'" aria-pressed="'+(paymentFilter===filter)+'" onclick="AliciaDebtFollowup.setWorkspaceFilter(\''+filter+'\')">'+safe(paymentFilters[filter])+'</button>';
    }).join('')+'</div>';
    var rows=filterPayments(paymentFilter),core=root.AlicerceFinanceV2;
    var ledger=core?core.snapshot(Store,today()).rows:[];
    var ledgerMap=new Map(ledger.map(function(r){return [r.ledgerKey,r];}));
    if(!rows.length)html+='<p class="ag-note">Nenhuma conta neste filtro.</p>';
    html+='<p hidden class="ag-filter-empty ag-note">Nenhuma conta encontrada.</p>';
    rows.forEach(function(item){
      var state=item.overdue?'atrasado':item.status;
      var label=item.status==='pago'?'Pago':item.status==='indefinido'?'A confirmar':item.overdue?'Atrasado':'Em aberto';
      var display=workspaceDisplay(item,true);
      var row=ledgerMap.get(item.key),edit=debtFormHTML(item);
      html+='<details class="ag-item" data-search="'+safe(item.description+' '+display.dateLine)+'"'+(selected===item.key?' open':'')+'><summary class="gastos-item-summary"><span class="ag-item-icon">'+(typeof root.gastosIconeCategoria==='function'?root.gastosIconeCategoria(row&&row.categoria||'outros'):'')+'</span><span class="gastos-item-copy"><span class="ag-badge" data-state="'+safe(state)+'">'+label+'</span><span class="gastos-item-title">'+safe(item.description)+'</span><span class="gastos-item-subtitle">'+safe(display.dateLine)+'</span>'+(display.partial?'<span class="ag-row-progress"><span style="width:'+display.percent+'%"></span></span><span class="ag-row-paid">'+safe(display.partialLabel)+'</span>':'')+'</span><span class="gastos-item-side">'+(display.amountLabel?'<span class="ag-amount-label">'+display.amountLabel+'</span>':'')+'<span class="gastos-item-amount">'+money(item.amount)+'</span><span class="gastos-item-detail-hint">⌄</span></span></summary><div class="gastos-item-details">';
      if(display.dueLine)html+='<div class="ag-detail-line">'+safe(display.dueLine)+'</div>';
      if(item.paidAmount>0&&item.status!=='pago')html+='<div class="ag-detail-line">Já pago: '+money(item.paidAmount)+' · restante: '+money(item.amount)+'</div>';
      if(item.paymentHistory.length)html+='<details class="ag-category-edit"><summary>Histórico de pagamentos</summary>'+item.paymentHistory.map(function(p){return '<div>'+safe(formatDate(p.date))+' · '+money(p.amountCents/100)+'</div>';}).join('')+'</details>';
      var reconcile=row&&typeof root.alicerceConciliacaoHTML==='function'?root.alicerceConciliacaoHTML(row,safe,money):'';
      if(reconcile)html+=reconcile;
      else if(row&&item.status==='pendente'&&typeof root.gastoQuickHTML==='function')html+=root.gastoQuickHTML(row,safe);
      var remove=debtButton(item.source,item.id);
      html+=edit+remove;
      if(!remove&&edit)html+='<p class="ag-note">Para apagar, confira os pagamentos e vínculos deste lançamento.</p>';
      if(!edit&&!remove)html+='<p class="ag-note">Registro vinculado. Corrija os dados do contrato ou compra na origem.</p>';
      html+='</div></details>';
    });
    return html+'</section>';
  }
  function setWorkspaceFilter(filter){
    if(!Object.prototype.hasOwnProperty.call(paymentFilters,filter))return;
    paymentFilter=filter;
    if(Store.screenData)delete Store.screenData.debtKey;
    if(typeof render==='function')render();
  }
  function openWorkspace(encodedKey,filter){
    var key='';
    try{key=decodeURIComponent(String(encodedKey||''));}catch(ignore){}
    paymentFilter=Object.prototype.hasOwnProperty.call(paymentFilters,filter)?filter:'pendentes';
    if(typeof go==='function')go('gastos',{gastosView:'debts',debtKey:key});
  }

  function renderFinancialSummary() {
    var view = getOverview();
    var html = '<section class="card mt-3" aria-label="Contas e dívidas acompanhadas pela Alicia">';
    // The total and breakdown are already in the primary debt dashboard.
    // This section is only the filtered account list, not another dashboard.
    html += '<div style="font-weight:750;margin-bottom:10px">Conferir pagamentos</div>'+debtFormHTML(null);
    html += '<div role="group" aria-label="Filtrar pagamentos" style="display:flex;gap:6px;flex-wrap:wrap;margin:10px 0">';
    Object.keys(paymentFilters).forEach(function (filter) {
      var active = filter === paymentFilter;
      html += '<button type="button" class="btn '+(active?'btn-primary':'btn-secondary')+'" aria-pressed="'+active+'" onclick="AliciaDebtFollowup.setPaymentFilter(\''+filter+'\')">'+escaped(paymentFilters[filter])+'</button>';
    });
    html += '</div>';
    var filtered = filterPayments(paymentFilter);
    html += '<p class="text-sm">'+filtered.length+' conta(s) · '+formatMoney(totalRows(filtered))+(paymentFilter==='pagas'?' · histórico':paymentFilter==='confirmar'?' · fora do total a pagar':'')+'</p>';
    if (!filtered.length) html += '<p class="text-sm">Nenhuma conta neste filtro.</p>';
    filtered.forEach(function (item) {
      var key = encodeURIComponent(item.key).replace(/'/g,'%27');
      var label = item.status === 'pago' ? (item.paidDate?'Paga em '+formatDate(item.paidDate):'Paga · data não informada') : item.status==='indefinido'?'Pagamento sem confirmação':item.overdue?'Venceu em '+formatDate(item.dueDate):item.dueToday?'Vence hoje':item.dueDate?'Vence em '+formatDate(item.dueDate):'Sem vencimento informado';
      html += '<div style="padding:12px 0;border-top:1px solid var(--line)"><div class="list-item"><div class="li-info"><div class="li-name">'+escaped(item.description)+'</div><div class="li-sub">'+escaped(label)+'</div></div><div class="li-amount">'+formatMoney(item.amount)+'</div></div>';
      if (item.status === 'pago' && item.paymentMethod) html += '<div class="text-sm">Forma: '+escaped(item.paymentMethod)+'</div>';
      if (item.paymentHistory.length) html += '<details class="text-sm"><summary>Histórico de pagamentos</summary>'+item.paymentHistory.map(function(p){return '<div>'+escaped(formatDate(p.date))+' · '+formatMoney(p.amountCents/100)+' · '+escaped(p.method||'forma não informada')+'</div>';}).join('')+'</details>';
      if (item.status === 'pendente' && !item.readOnly) html += '<button type="button" class="btn btn-secondary btn-block" onclick="AliciaDebtFollowup.openPaymentCheck(\''+key+'\')">Conferir pagamento</button>';
      else if(item.status==='pendente'&&item.record&&item.record.tipo==='cartao')html+='<button type="button" class="btn btn-secondary btn-block" onclick="go(\'cartoes\')">Ver em Cartões</button>';
      var edit=debtFormHTML(item);
      html += edit || '<p class="ag-note">Para corrigir este lançamento vinculado, use o cadastro de origem.</p>';
      html += '</div>';
    });
    html += '</div></section>';
    return html;
  }

  function addHomeCard() {
    var original = Store.getSmartCards;
    if (typeof original !== 'function' || original._aliciaPaymentWrapped) return;
    var wrapped = function () {
      var cards = original.apply(this, arguments) || [];
      if (Store.userId) cards.unshift({pr:-1,type:'alicia-planning',title:'Planejamento financeiro',text:'Organize contas e simule novos ganhos.',go:"AliciaDebtFollowup.openPlanning()",lbl:'Abrir planejamento'});
      var view = getOverview();
      var candidates = view.dueToday.concat(view.overdue).filter(function (item) {
        return !item.readOnly&&(!item.record.paymentCheck || item.record.paymentCheck.askedAt !== today());
      }).slice(0, 3);
      if (candidates.length) {
        candidates.forEach(function (candidate, index) {
          var label = candidate.dueToday
            ? 'Hoje é o dia do pagamento'
            : 'Conta em atraso desde ' + formatDate(candidate.dueDate);
          cards.push({
            pr: index,
            type: 'alicia-payment-check',
            title: 'Alicia quer confirmar',
            text: label + ': ' + candidate.description + ' · ' + formatMoney(candidate.amount) + '. A casa conseguiu pagar?',
            go: "AliciaDebtFollowup.openWorkspace('" + encodeURIComponent(candidate.key).replace(/'/g,'%27') + "','pendentes')",
            lbl: 'Conferir em Gastos'
          });
        });
      } else if (view.paidLate.length) {
        cards.push({
          pr: 5,
          type: 'alicia-paid-late',
          title: 'Pagamentos feitos após o vencimento',
          text: view.paidLate.length + ' conta(s) · ' + formatMoney(view.paidLateTotal),
          go: "AliciaDebtFollowup.openWorkspace('','pagas')",
          lbl: 'Ver pagamentos'
        });
      }
      cards.sort(function (a, b) { return (Number(a.pr) || 0) - (Number(b.pr) || 0); });
      return cards.slice(0, 5);
    };
    wrapped._aliciaPaymentWrapped = true;
    Store.getSmartCards = wrapped;
  }

  function openPaymentCheck(encodedKey) {
    var key = '';
    try { key = decodeURIComponent(String(encodedKey || '')); } catch (ignore) {}
    var item = findObligation(key);
    if (!item || item.status !== 'pendente') {
      if (typeof showToast === 'function') showToast('Essa conta não está mais pendente. Atualize a Visão Financeira.');
      return false;
    }
    if (typeof go === 'function') go('assistente');
    else {
      Store.screen = 'assistente';
      if (typeof render === 'function') render();
    }
    var assistant = AlicerceIA;
    assistant._paymentReview = null;
    assistant._pendingPaymentCheck = {key: key, requireDate: true};
    assistant._messages = Array.isArray(assistant._messages) ? assistant._messages : [];
    var prompt = paymentQuestion(item);
    assistant._messages.push({role: 'assistant', text: prompt});
    while (assistant._messages.length > 8) assistant._messages.splice(0, 2);
    assistant._question = '';
    assistant._answer = prompt;
    if (typeof render === 'function') render();
    return true;
  }

  function install() {
    if (typeof Store === 'undefined' || typeof AlicerceIA === 'undefined') return false;
    Store.getDebtStatusOverview = getOverview;
    AlicerceIA.clearDebtDraft=function(){
      keepDraft(null);this._settleDraft=null;this._pendingDebtDraft=null;this._pendingPaymentCheck=null;this._paymentReview=null;
    };

    var originalReset = AlicerceIA._resetUser;
    if (typeof originalReset === 'function' && !originalReset._aliciaFollowupWrapped) {
      var resetWrapped = function () {
        var previous = String(this._userId || '');
        var result = originalReset.apply(this, arguments);
        if (previous !== String(this._userId || '')) {
          this._settleDraft=null;
          this._planningTurn = null;
          this._billReview = null;
          this._pendingPaymentCheck = null;
          this._paymentReview = null;
          paymentFilter = 'pendentes';
          this._pendingDebtDraft = null;
          this._lastDebtCreated=null;
          this._pendingAppointmentDraft = null;
        }
        return result;
      };
      resetWrapped._aliciaFollowupWrapped = true;
      AlicerceIA._resetUser = resetWrapped;
    }

    var originalSend = AlicerceIA.enviarMensagem;
    if (typeof originalSend === 'function' && !originalSend._aliciaFollowupWrapped) {
      var sendWrapped = async function (question) {
        this._resetUser();
        var input = typeof document !== 'undefined' ? document.getElementById('alicerce-assistant-input') : null;
        var message = String(question !== undefined ? question : (input ? input.value : '') || '').trim();
        if (question === undefined && this._photoTextPending) return originalSend.apply(this, arguments);
        if(this._settleBusy||this._groqBusy)return;
        const n=normalize(message),owner=Store.userId,history=this._messages;
        const free=!this._pendingPaymentCheck&&!this._paymentReview&&!this._pendingDebtDraft&&!this._pendingAppointmentDraft&&!this._pendingExpenseDraft&&!this._pendingExpenseEdit&&!this._documentDraftV2&&!this._billReview&&!this._pendingFinancialReview&&!this._pendingBenefitPurchase;
        if(owner&&free&&(this._settleDraft||(/\b(paguei|quitei|abati|acertei|amortizei|dei|mandei|pix)\b/.test(n)&&/\d/.test(n)&&DEBT_KEYWORDS.test(n.replace(/\b(?:(?:no|em|via|com) (?:cartao (?:de )?)?|cartao de )debito\b/g,''))&&!/\b(vence|venceu|vencia|vencimento|antiga|cadastre|registre|anote)\b/.test(n)&&!message.includes('?')))){
          const active=()=>Store.userId===owner&&Store.screen==='assistente'&&this._messages===history;
          this._settleBusy=true;
          try{
            const mod=await import('/assets/alicia-pagamento.mjs');
            if(!active())return;
            const reply=await mod.payment({ai:this,store:Store,core:root.AlicerceFinanceV2,normalize,parseDate,today,money:formatMoney,date:formatDate,active},message);
            if(active())return respond(this,message,reply);
          }catch(e){
            this._settleDraft=null;
            if(active())return respond(this,message,'Não consegui conferir o pagamento. Verifique em Gastos antes de tentar novamente.');
          }finally{this._settleBusy=false}
          return;
        }
        var opening = conversationalOpening(message);
        if (opening && opening.reply) {
          var invitation = nextConversationPrompt(this);
          if (!invitation && !opening.thanks) invitation = 'O que você quer ver hoje?';
          return respond(this, message, opening.reply + (invitation ? ' ' + invitation : ''));
        }
        if (opening) message = opening.remaining;
        if (message) {
          const chat=root.AlicerceConversa,ctx=owner&&free&&chat?.topic?.(this,Store,today());
          var handled = (owner&&free&&!this._settleDraft?root.AlicerceDetalhes?.answer(Store,today(),message):null)??handleMessage(this,message);
          if(handled==null&&ctx){
            handled=await chat.continuation(this,Store,message,ctx);
            if(owner!==Store.userId||history!==this._messages)return;
          }
          if (handled !== null && handled !== undefined) return respond(this, message, handled);
        }
        return opening ? originalSend.call(this, message) : originalSend.apply(this, arguments);
      };
      sendWrapped._aliciaFollowupWrapped = true;
      AlicerceIA.enviarMensagem = sendWrapped;
    }

    var originalParser = AlicerceIA._parseExpenseCommand;
    if (typeof originalParser === 'function' && !originalParser._aliciaWakeWordWrapped) {
      var parserWrapped = function (value) {
        var raw = stripWakeWord(value);
        raw = raw.replace(/\bcompre\b/gi, 'comprar');
        return originalParser.call(this, raw);
      };
      parserWrapped._aliciaWakeWordWrapped = true;
      AlicerceIA._parseExpenseCommand = parserWrapped;
    }

    var originalOpening = AlicerceIA.mensagemAbertura;
    if (typeof originalOpening === 'function' && !originalOpening._aliciaIntroWrapped) {
      var openingWrapped = function () {
        var lang = Store.lang || 'pt';
        var name = '';
        try { name = String(Store.settings && Store.settings.displayName || '').trim().split(/\s+/)[0]; } catch (ignore) {}
        if (lang === 'en') return 'Hi' + (name ? ', ' + name : '') + '! How are you? I am here to help you understand your money. What should we look at today?';
        if (lang === 'es') return '¡Hola' + (name ? ', ' + name : '') + '! ¿Cómo estás? Estoy aquí para ayudarte a entender tu dinero. ¿Qué miramos hoy?';
        return greetingForLocalTime() + (name ? ', ' + name : '') + '! ' + (nextConversationPrompt(this) || 'O que vamos olhar hoje?');
      };
      openingWrapped._aliciaIntroWrapped = true;
      AlicerceIA.mensagemAbertura = openingWrapped;
    }

    var originalLabel = AlicerceIA._label;
    if (typeof originalLabel === 'function' && !originalLabel._aliciaHelpWrapped) {
      var labelWrapped = function (key) {
        if (key === 'help') {
          if (Store.lang === 'en') return 'I can help you understand spending, check balances, follow bills and overdue payments, organize purchases, and keep track of appointments. Tell me what happened in your own words.';
          if (Store.lang === 'es') return 'Puedo ayudarte a entender tus gastos, consultar saldos, seguir cuentas y pagos atrasados, organizar compras y acompañar tus compromisos. Cuéntame con tus propias palabras qué necesitas.';
          return 'Posso ajudar a entender seus gastos, consultar saldos, acompanhar contas e pagamentos atrasados, organizar compras e marcar compromissos. Conte com suas palavras o que você precisa.';
        }
        return originalLabel.apply(this, arguments);
      };
      labelWrapped._aliciaHelpWrapped = true;
      AlicerceIA._label = labelWrapped;
    }

    addHomeCard();
    installPlanningGestures();

    if (typeof renderVisao === 'function' && !renderVisao._aliciaDebtWrapped) {
      var originalVision = renderVisao;
      var visionWrapped = function () {
        var html = originalVision.apply(this, arguments);
        var marker = '<button class="btn btn-secondary btn-block visao-pdf"';
        var manage='<button type="button" class="btn btn-secondary btn-block mt-2" onclick="AliciaDebtFollowup.openWorkspace(\'\',\'pendentes\')">Gerenciar contas em Gastos</button>';
        var slot = '<!-- alicia-planning-premium-slot -->';
        if(html.indexOf('<!-- alicia-debt-deck-slot -->')>=0&&typeof root.visaoPremiumSection==='function'){
          return html.replace('<!-- alicia-debt-deck-slot -->',manage)
            .replace('<!-- alicia-planning-deck-slot -->',root.visaoPremiumSection('visao-planejamento','Planejamento','Obrigações, histórico e futuro','calendar',renderPlanning(),false));
        }
        if (html.indexOf(slot) >= 0 && typeof root.visaoPremiumSection === 'function') {
          var panel = root.visaoPremiumSection('visao-planejamento','Planejamento','Obrigações, histórico e futuro','calendar',renderPlanning(),false);
          panel += manage;
          return html.replace(slot,panel);
        }
        var summary = renderPlanning() + manage;
        if (html.indexOf(marker) >= 0) return html.replace(marker, summary + marker);
        return html.replace(/<\/div>\s*$/, summary + '</div>');
      };
      visionWrapped._aliciaDebtWrapped = true;
      renderVisao = visionWrapped;
      root.renderVisao = visionWrapped;
    }
    return true;
  }

  var api = {
    version: '1.0.0',
    install: install,
    today: today,monthOffset,formatMoney,
    parseDate: parseDate,
    parseMoney: parseMoney,
    parseTime: parseTime,
    getObligations: getObligations,
    getOverview: getOverview,
    getDueSchedule:getDueSchedule,
    getDueAlerts:getDueAlerts,
    dueDateForMessage:dueDateForMessage,
    startDebtDraft: startDebtDraft,
    stageInvoice:stageInvoice,
    paymentIntent: paymentIntent,
    startAppointmentDraft: startAppointmentDraft,
    handleMessage: handleMessage,
    markPaid: markPaid,
    renderFinancialSummary: renderFinancialSummary,
    workspaceDebtSummary: workspaceDebtSummary,
    workspaceDisplay: workspaceDisplay,
    debtButton,deleteDebt,workspaceCorrection: workspaceCorrection,
    setWorkspaceFilter: setWorkspaceFilter,
    openWorkspace: openWorkspace,
    openPaymentCheck: openPaymentCheck,
    paymentQuestion: paymentQuestion,
    correctionPlan: correctionPlan,
    correctionSignature: correctionSignature,
    toggleDebtDate: toggleDebtDate,
    saveDebtForm: saveDebtForm,
    filterPayments: filterPayments,
    setPaymentFilter: setPaymentFilter,
    planningSnapshot: planningSnapshot,
    simulatePlanning: simulatePlanning,
    planningAnswer: planningAnswer,
    createPlanningObligations: createPlanningObligations,
    planningSwitch: planningSwitch,
    planningSim: planningSim,
    planningAdd: planningAdd,
    planningSave: planningSave,
    openPlanning: openPlanning,
    planningAsk: planningAsk
  };

  root.AliciaDebtFollowup = api;
  try { install(); } catch (error) {
    if (root.console && typeof root.console.warn === 'function') root.console.warn('[Alicia] follow-up module not installed:', error);
  }
})(typeof window !== 'undefined' ? window : this);

