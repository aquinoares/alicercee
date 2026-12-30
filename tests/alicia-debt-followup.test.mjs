import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import testCase from 'node:test';

const source = readFileSync(new URL('../assets/alicia-debt-followup.js', import.meta.url), 'utf8');

const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

testCase('o script principal do Alicerce continua sintaticamente válido após a integração da Alicia', () => {
  const marker = "var confidenceLabel=String(interpretation.confidence||'').toLowerCase();";
  const markerIndex = indexHtml.indexOf(marker);
  assert.notEqual(markerIndex, -1, 'trecho de classificação financeira não encontrado');
  assert.equal(indexHtml.includes(marker + '\\n        var confidenceScore'), false, 'quebra de linha foi gravada como texto literal');
  const scriptStart = indexHtml.lastIndexOf('<script', markerIndex);
  const tagEnd = indexHtml.indexOf('>', scriptStart);
  const scriptEnd = indexHtml.indexOf('</script>', markerIndex);
  assert.ok(scriptStart >= 0 && tagEnd > scriptStart && scriptEnd > markerIndex, 'bloco principal não encontrado');
  assert.doesNotThrow(() => new vm.Script(indexHtml.slice(tagEnd + 1, scriptEnd), { filename: 'index.html inline script' }));
});

function createContext(overrides) {
  let nextId = 1;
  const store = {
    userId: 'user-test',
    lang: 'pt',
    settings: {},
    installments: [],
    commitments: [],
    movements: [],
    loans: [],
    saveCalls: 0,
    save() { this.saveCalls++; },
    _uid() { return 'id-' + nextId++; },
    addCommitment(item) {
      item.id = item.id || this._uid();
      item.userId = this.userId;
      this.commitments.push(item);
      this.save();
      return item;
    },
    addMovement(item) {
      item.id = item.id || this._uid();
      item.userId = this.userId;
      this.movements.push(item);
      this.save();
      return item;
    },
    processInstallmentPayment(id) {
      const item = this.installments.find(x => x.id === id);
      assert.ok(item);
      item.status = 'pago';
      const movement = this.addMovement({
        tipo: 'transferencia',
        direction: 'saida',
        descricao: item.descricao,
        valor: item.valor,
        data: '2026-11-04',
        status: 'pago',
        installmentId: item.id
      });
      item.cashMovementId = movement.id;
      this.save();
    },
    getSmartCards() { return []; }
  };
  const assistant = {
    _userId: 'user-test',
    _messages: [],
    _pendingPaymentCheck: null,
    _pendingDebtDraft: null,
    _pendingAppointmentDraft: null,
    _resetUser() {},
    _parseExpenseCommand(value) { return { received: value }; },
    _label(key) { return 'original:' + key; },
    mensagemAbertura() { return 'original'; },
    _voiceEnabled() { return false; }
  };
  const sandbox = {
    Store: store,
    Clock: { today: () => '2026-11-04' },
    AlicerceIA: assistant,
    window: {},
    render() {},
    setTimeout() {},
    console,
    fmtMoney(value) { return 'R$ ' + Number(value || 0).toFixed(2).replace('.', ','); },
    fmtDate(value) { return value; },
    esc(value) { return String(value || '').replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  };
  sandbox.window = sandbox;
  if (overrides) Object.assign(store, overrides.store || {});
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'assets/alicia-debt-followup.js' });
  return { sandbox, Store: store, AlicerceIA: assistant, api: sandbox.AliciaDebtFollowup };
}

testCase('interpreta uma conta antiga com vencimento no passado sem mudar a data original', () => {
  const { Store, AlicerceIA, api } = createContext();
  const question = api.handleMessage(AlicerceIA, 'Alicia, tenho uma conta antiga de energia de R$ 150,00 que venceu em 20/10');
  assert.match(question, /já foi paga/);
  assert.equal(Store.commitments.length,0);
  const answer=api.handleMessage(AlicerceIA,'Em aberto');
  assert.match(answer, /Cadastrei/);
  assert.equal(Store.commitments.length, 1);
  assert.equal(Store.commitments[0].descricao, 'energia');
  assert.equal(Store.commitments[0].valor, 150);
  assert.equal(Store.commitments[0].data, '2026-10-20');
  assert.equal(Store.commitments[0].status, 'pendente');
  assert.equal(api.getOverview().overdue.length, 1);
  assert.equal(Store.movements.length, 0);
});

testCase('não inventa dados ausentes ao cadastrar dívida antiga', () => {
  const { Store, AlicerceIA, api } = createContext();
  const answer = api.handleMessage(AlicerceIA, 'Alicia, anota uma conta antiga');
  assert.match(answer, /De qual conta antiga/);
  assert.equal(Store.commitments.length, 0);
  assert.equal(AlicerceIA._pendingDebtDraft.amount, null);
});

testCase('cria compromisso e pede os campos que faltam, um por vez', () => {
  const { Store, AlicerceIA, api } = createContext();
  let answer = api.handleMessage(AlicerceIA, 'Alicia, marcar um compromisso para mim');
  assert.match(answer, /Qual compromisso/);
  assert.equal(Store.commitments.length, 0);
  answer = api.handleMessage(AlicerceIA, 'dentista amanhã às 9');
  assert.match(answer, /Marquei/);
  assert.equal(Store.commitments.length, 1);
  assert.equal(Store.commitments[0].descricao, 'dentista');
  assert.equal(Store.commitments[0].data, '2026-11-05');
  assert.equal(Store.commitments[0].hora, '09:00');
  assert.equal(Store.commitments[0].tipo, 'compromisso');
});

testCase('lista separadamente dívidas vencidas, vencimentos de hoje e pagamentos tardios', () => {
  const { Store, api } = createContext();
  Store.commitments.push(
    { id: 'old', tipo: 'compromisso', naturezaFinanceira: 'divida', descricao: 'Energia antiga', valor: 150, data: '2026-10-20', status: 'pendente' },
    { id: 'late-paid', tipo: 'compromisso', naturezaFinanceira: 'divida', descricao: 'Internet', valor: 100, data: '2026-10-25', dataPagamento: '2026-10-29', paymentStatus: 'pago', status: 'concluido' }
  );
  Store.installments.push(
    { id: 'today', tipo: 'pagar', descricao: 'Parcela da casa', valor: 500, data: '2026-11-04', status: 'pendente' }
  );
  const view = api.getOverview();
  assert.equal(view.overdue.length, 1);
  assert.equal(view.overdueTotal, 150);
  assert.equal(view.dueToday.length, 1);
  assert.equal(view.dueTodayTotal, 500);
  assert.equal(view.paid.length, 1);
  assert.equal(view.paidTotal, 100);
  assert.equal(view.paidLate.length, 1);
  assert.equal(view.paidLateTotal, 100);
});

testCase('não supõe pagamento tardio quando o registro antigo não tem data de pagamento', () => {
  const { Store, api } = createContext();
  Store.commitments.push({
    id: 'legacy-paid',
    tipo: 'compromisso',
    naturezaFinanceira: 'divida',
    descricao: 'Conta antiga',
    valor: 80,
    data: '2026-10-20',
    status: 'concluido',
    paymentStatus: 'pago'
  });
  assert.equal(api.getOverview().paid.length, 1);
  assert.equal(api.getOverview().paidLate.length, 0);
});

testCase('resposta negativa mantém a dívida pendente e não cria saída de dinheiro', () => {
  const { Store, AlicerceIA, api } = createContext();
  Store.installments.push({ id: 'i1', tipo: 'pagar', descricao: 'Parcela da casa', valor: 500, data: '2026-11-04', status: 'pendente' });
  AlicerceIA._pendingPaymentCheck = { key: 'installment:i1' };
  const answer = api.handleMessage(AlicerceIA, 'Não consegui pagar');
  assert.match(answer, /mantive/i);
  assert.equal(Store.installments[0].status, 'pendente');
  assert.equal(Store.movements.length, 0);
});

testCase('resposta positiva registra pagamento com a data informada e classifica atraso', () => {
  const { Store, AlicerceIA, api } = createContext();
  Store.installments.push({ id: 'i2', tipo: 'pagar', descricao: 'Parcela antiga', valor: 500, data: '2026-10-30', status: 'pendente' });
  AlicerceIA._pendingPaymentCheck = { key: 'installment:i2' };
  const answer = api.handleMessage(AlicerceIA, 'Paguei ontem');
  assert.match(answer, /Dívidas pagas em atraso/);
  assert.equal(Store.installments[0].status, 'pago');
  assert.equal(Store.installments[0].dataPagamento, '2026-11-03');
  assert.equal(Store.movements[0].data, '2026-11-03');
  assert.equal(api.getOverview().paidLate.length, 1);
});

testCase('confirma pagamento de conta antiga e cria uma saída financeira sem duplicar a conta', () => {
  const { Store, AlicerceIA, api } = createContext();
  Store.commitments.push({
    id: 'debt-1',
    tipo: 'compromisso',
    naturezaFinanceira: 'divida',
    descricao: 'Conta de água',
    valor: 90,
    data: '2026-10-20',
    status: 'pendente',
    paymentStatus: 'pendente'
  });
  AlicerceIA._pendingPaymentCheck = { key: 'commitment:debt-1' };
  const answer = api.handleMessage(AlicerceIA, 'Sim, paguei ontem');
  assert.match(answer, /paga em 2026-11-03/);
  assert.equal(Store.commitments[0].status, 'concluido');
  assert.equal(Store.commitments[0].paymentStatus, 'pago');
  assert.equal(Store.movements.length, 1);
  assert.equal(Store.movements[0].commitmentId, 'debt-1');
  assert.equal(api.getOverview().paidLate.length, 1);
});

testCase('normaliza nome de chamada e verbo compre antes de interpretar a compra', () => {
  const { AlicerceIA } = createContext();
  const parsed = AlicerceIA._parseExpenseCommand('Alicia, compre uma torta');
  assert.equal(parsed.received, 'comprar uma torta');
});

testCase('cancela o cadastro pendente sem salvar nada', () => {
  const { Store, AlicerceIA, api } = createContext();
  api.handleMessage(AlicerceIA, 'Alicia, tenho uma conta antiga');
  const answer = api.handleMessage(AlicerceIA, 'cancela');
  assert.match(answer, /Cancelei/);
  assert.equal(Store.commitments.length, 0);
});


testCase('conta antiga explicitamente paga usa a data do pagamento, não o vencimento original', () => {
  const { Store, AlicerceIA, api } = createContext();
  const answer = api.handleMessage(AlicerceIA, 'Alicia, tenho uma conta antiga de energia de R$ 150,00 que venceu em 20/10 e já paguei ontem');
  assert.match(answer, /paga em 2026-11-03/);
  assert.equal(Store.commitments[0].descricao, 'energia');
  assert.equal(Store.commitments[0].data, '2026-10-20');
  assert.equal(Store.commitments[0].dataPagamento, '2026-11-03');
  assert.equal(Store.movements[0].data, '2026-11-03');
  assert.equal(api.getOverview().paidLate.length, 1);
});

testCase('pergunta todos os vencimentos do dia na Home, sem misturar com lembretes pessoais', () => {
  const { Store } = createContext();
  Store.installments.push(
    { id: 'home-1', tipo: 'pagar', descricao: 'Parcela da casa', valor: 500, data: '2026-11-04', status: 'pendente' },
    { id: 'home-2', tipo: 'financiamento', descricao: 'Financiamento', valor: 800, data: '2026-11-04', status: 'pendente' }
  );
  Store.commitments.push(
    { id: 'reminder', tipo: 'lembrete', descricao: 'Comprar leite', valor: null, data: '2026-11-04', status: 'pendente' }
  );
  const cards = Store.getSmartCards();
  const paymentCards = cards.filter(item => item.type === 'alicia-payment-check');
  assert.equal(paymentCards.length, 2);
  assert.ok(paymentCards.every(item => /A casa conseguiu pagar/.test(item.text)));
  assert.ok(paymentCards.every(item => item.go.indexOf('openWorkspace') >= 0));
});

testCase('confirma pagamento de compromisso atualizando movimentação já vinculada sem duplicar saída', () => {
  const { Store, AlicerceIA, api } = createContext();
  Store.movements.push({
    id: 'already-linked',
    tipo: 'despesa',
    descricao: 'Internet',
    valor: 100,
    data: '2026-11-04',
    status: 'pendente',
    commitmentId: 'debt-existing'
  });
  Store.commitments.push({
    id: 'debt-existing',
    tipo: 'compromisso',
    naturezaFinanceira: 'divida',
    descricao: 'Internet',
    valor: 100,
    data: '2026-11-03',
    status: 'pendente',
    paymentStatus: 'pendente',
    expenseMovementId: 'already-linked'
  });
  AlicerceIA._pendingPaymentCheck = { key: 'commitment:debt-existing' };
  api.handleMessage(AlicerceIA, 'Sim, paguei hoje');
  assert.equal(Store.movements.length, 1);
  assert.equal(Store.movements[0].status, 'pago');
  assert.equal(Store.movements[0].data, '2026-11-04');
  assert.equal(Store.commitments[0].status, 'concluido');
  assert.equal(api.getOverview().paidLate.length, 1);
});


testCase('a confirmação negativa some pelo restante do dia e volta a ser perguntada no dia seguinte', () => {
  const { Store, AlicerceIA, api, sandbox } = createContext();
  Store.installments.push({ id: 'daily-check', tipo: 'pagar', descricao: 'Conta de energia', valor: 150, data: '2026-11-04', status: 'pendente' });
  const paymentCards = () => Store.getSmartCards().filter(item => item.type === 'alicia-payment-check');

  assert.equal(paymentCards().length, 1);
  api.openPaymentCheck(encodeURIComponent('installment:daily-check'));
  api.handleMessage(AlicerceIA, 'Não consegui pagar');
  assert.equal(paymentCards().length, 0);

  sandbox.Clock.today = () => '2026-11-05';
  assert.equal(paymentCards().length, 1);
  api.openPaymentCheck(encodeURIComponent('installment:daily-check'));
  api.handleMessage(AlicerceIA, 'Ainda não paguei');
  assert.equal(paymentCards().length, 0);
});

testCase('não trata parcelas de cartão vinculadas a empréstimo como contas a pagar da casa', () => {
  const { Store, api } = createContext();
  Store.loans.push({ id: 'loan-card', tipo: 'emprestei', fromCard: true });
  Store.installments.push({
    id: 'card-receivable',
    tipo: 'cartao',
    loanId: 'loan-card',
    descricao: 'Cartão emprestado',
    valor: 300,
    data: '2026-11-04',
    status: 'pendente'
  });
  assert.equal(api.getOverview().dueToday.length, 0);
});

testCase('reutiliza uma saída financeira vinculada pelo commitmentId mesmo sem expenseMovementId', () => {
  const { Store, AlicerceIA, api } = createContext();
  Store.movements.push({
    id: 'movement-by-commitment',
    tipo: 'despesa',
    descricao: 'Internet',
    valor: 100,
    data: '2026-11-04',
    status: 'pendente',
    commitmentId: 'debt-by-link'
  });
  Store.commitments.push({
    id: 'debt-by-link',
    tipo: 'compromisso',
    naturezaFinanceira: 'divida',
    descricao: 'Internet',
    valor: 100,
    data: '2026-11-03',
    status: 'pendente',
    paymentStatus: 'pendente'
  });
  AlicerceIA._pendingPaymentCheck = { key: 'commitment:debt-by-link' };
  api.handleMessage(AlicerceIA, 'Sim, paguei hoje');
  assert.equal(Store.movements.length, 1);
  assert.equal(Store.movements[0].id, 'movement-by-commitment');
  assert.equal(Store.movements[0].status, 'pago');
  assert.equal(Store.commitments[0].status, 'concluido');
});

testCase('não marca conta antiga como paga quando o lançamento da saída falha', () => {
  const { Store, AlicerceIA, api } = createContext();
  Store.addMovement = () => null;
  const answer = api.handleMessage(
    AlicerceIA,
    'Alicia, tenho uma conta antiga de energia de R$ 150,00 que venceu em 20/10 e já paguei ontem'
  );
  assert.match(answer, /A confirmar/i);
  assert.equal(Store.commitments.length, 1);
  assert.equal(Store.commitments[0].status, 'indefinido');
  assert.equal(Store.commitments[0].paymentStatus, 'indefinido');
  assert.equal(Store.movements.length, 0);
});

testCase('cumprimentos no chat mantêm a revisão aberta até chegar uma finalidade', async () => {
  const { Store, AlicerceIA, api } = createContext();
  const review = {current:{id:'pix', source:'movement'}, handled:[]};
  const pix = {id:'pix', valor:5.30};
  Store.movements.push(pix);
  AlicerceIA._pendingFinancialReview = review;
  const routed = [];
  AlicerceIA.enviarMensagem = function(message){routed.push(message);};
  api.install();
  for (const message of ['Bom dia alicia','Oi, Alícia! Tudo bem?', 'Boa noite!', 'Obrigada']) {
    await AlicerceIA.enviarMensagem(message);
    assert.match(AlicerceIA._answer,/gasto que estamos revisando/);
    assert.equal(AlicerceIA._pendingFinancialReview,review);
    assert.equal(Store.saveCalls,0);
  }
  assert.equal(routed.length,0);
  await AlicerceIA.enviarMensagem('Bom dia, Alícia! Foi para comprar pão');
  assert.deepEqual(routed,['Foi para comprar pão']);
  await AlicerceIA.enviarMensagem('mercado Bom Dia');
  assert.equal(routed[1],'mercado Bom Dia');
});

testCase('usa a hora local na abertura e no oi, respeita o cumprimento explícito e retoma a compra', async () => {
  const {sandbox, AlicerceIA, api} = createContext({store:{settings:{displayName:'Ana Silva'}}});
  AlicerceIA.enviarMensagem = () => {};
  api.install();
  for (const [hour, greeting] of [[0,'Boa noite'],[4,'Boa noite'],[5,'Bom dia'],[11,'Bom dia'],[12,'Boa tarde'],[17,'Boa tarde'],[18,'Boa noite'],[23,'Boa noite']]) {
    sandbox.Date = class extends Date { getHours() { return hour; } };
    assert.ok(AlicerceIA.mensagemAbertura().startsWith(greeting + ', Ana!'));
    await AlicerceIA.enviarMensagem('Oi, Alícia!');
    assert.ok(AlicerceIA._answer.startsWith(greeting + '!'));
  }
  await AlicerceIA.enviarMensagem('valeu');
  assert.equal(AlicerceIA._answer,'Por nada!');
  AlicerceIA._pendingExpenseDraft = {awaiting:'amount'};
  await AlicerceIA.enviarMensagem('bom dia');
  assert.equal(AlicerceIA._answer,'Bom dia! Quanto você pagou nessa compra?');
});

testCase('conta importada com saída vinculada não altera nem exclui pagamento na revisão conversacional', () => {
  const {Store,AlicerceIA,api}=createContext();
  const say=message=>api.handleMessage(AlicerceIA,message);
  const bill={id:'energia',tipo:'conta',descricao:'DANFE energia CNPJ exemplo',valor:0.25,data:'2026-10-14',status:'concluido',dataPagamento:'2026-11-12'};
  Store.commitments.push(bill);
  Store.movements.push({id:'pagamento',commitmentId:bill.id,valor:0.25},{id:'outro'});
  const before=JSON.stringify(Store);
  assert.doesNotMatch(say('Quais minhas contas?'),/CNPJ/);
  assert.match(say('Essa conta está errada'),/pagamento vinculado/);
  assert.match(say('Apague essa conta'),/pagamento vinculado/);
  assert.equal(JSON.stringify(Store),before);
});

testCase('escolhe pelo número e revalida a conta antes da confirmação', () => {
  const { Store, AlicerceIA, api } = createContext();
  const say = message => api.handleMessage(AlicerceIA, message);
  for (const id of ['Água', 'Luz']) {
    Store.commitments.push({ id, tipo: 'conta', descricao: id, valor: 75, data: '2026-10-14' });
  }
  assert.match(say('Apague essa conta'), /1\. Água[\s\S]*2\. Luz/);
  assert.match(say('2'), /Luz.*Confirma/);
  Store.commitments[1].valor = 80;
  assert.match(say('sim'), /mudou/);
  assert.equal(Store.commitments.length, 2);
});


testCase('planejamento separa mês atual, atrasos, pagamentos e projeções sem duplicar movimentações', () => {
  const {Store, api} = createContext();
  Store.commitments.push(
    {id:'old',tipo:'conta',descricao:'Energia',valor:150,data:'2026-10-20',status:'pendente'},
    {id:'rent',tipo:'conta',descricao:'Aluguel',valor:600,data:'2026-11-30',status:'pendente'},
    {id:'net',tipo:'conta',descricao:'Internet',valor:100,data:'2026-11-02',status:'concluido',paymentStatus:'pago',dataPagamento:'2026-11-01'},
    {id:'future',tipo:'conta',descricao:'Feira',valor:400,data:'2026-12-10',status:'pendente'},
    {id:'other-user',userId:'different',tipo:'conta',descricao:'Privado',valor:900,data:'2026-11-10',status:'pendente'}
  );
  Store.movements.push({id:'linked',tipo:'despesa',commitmentId:'net',valor:100,data:'2026-11-01',status:'pago'});
  const view=api.planningSnapshot('2026-11-04');
  assert.equal(view.total,700);
  assert.equal(view.paid,100);
  assert.equal(view.remaining,750);
  assert.equal(view.carry,150);
  assert.equal(view.future[0].pending,400);
  assert.equal(view.history[9].state,'carried');
  assert.equal(view.history[11].state,'future');
  const result=api.simulatePlanning(300,view);
  assert.equal(result.covered.length,1);
  assert.equal(result.covered[0].id,'old');
  assert.equal(result.remaining,150);
  assert.equal(Store.saveCalls,0);
  assert.equal(Store.movements.length,1);
});

testCase('recorrência explícita respeita fim do mês e não recria contas nem pagamentos', () => {
  const {Store,api}=createContext();
  assert.equal(api.createPlanningObligations('Feira',400,'2026-11-30',4,'essential'),4);
  assert.equal(Store.commitments.map(x=>x.data).join(','),'2026-11-30,2026-12-30,2027-01-30,2027-02-28');
  assert.equal(api.createPlanningObligations('Feira',400,'2026-11-30',4,'essential'),0);
  assert.equal(Store.movements.length,0);
  assert.ok(Store.commitments.every(x=>x.status==='pendente'));
});

testCase('histórico distingue pagamento em outro mês e data desconhecida de quitação mensal', () => {
  const {Store,api}=createContext();
  Store.commitments.push(
    {id:'early',tipo:'conta',descricao:'Água',valor:80,data:'2026-08-15',status:'concluido',paymentStatus:'pago',dataPagamento:'2026-08-08'},
    {id:'late',tipo:'conta',descricao:'Energia',valor:150,data:'2026-09-28',status:'concluido',paymentStatus:'pago',dataPagamento:'2026-10-03'},
    {id:'legacy',tipo:'conta',descricao:'Internet',valor:100,data:'2026-10-10',status:'concluido',paymentStatus:'pago'}
  );
  const v=api.planningSnapshot('2026-11-04');
  assert.equal(v.history[7].state,'closed');
  assert.equal(v.history[7].days,8);
  assert.equal(v.history[8].state,'carried');
  assert.equal(v.history[8].carried,150);
  assert.equal(v.history[9].state,'unknown');
  assert.equal(v.history[9].days,null);
  assert.equal(v.history[0].state,'empty');
});

testCase('Alicia responde simulação sem cadastrar dívida, receita ou pagamento', () => {
  const {Store,AlicerceIA,api}=createContext();
  Store.commitments.push({id:'energy',tipo:'conta',descricao:'Energia',valor:150,data:'2026-11-10',status:'pendente'});
  const reply=api.handleMessage(AlicerceIA,'Alicia, se eu conseguir 300 reais o que consigo pagar?');
  assert.match(reply,/Simulação/);
  assert.match(reply,/Energia/);
  assert.equal(Store.saveCalls,0);
  assert.equal(Store.commitments.length,1);
  assert.equal(Store.movements.length,0);
});


testCase('negação não confirma pagamento nem cria saída de caixa', () => {
  const { Store, AlicerceIA, api } = createContext();
  const reply = api.handleMessage(AlicerceIA, 'Ainda não paguei a conta de energia de R$ 150,00 que venceu em 20/10');
  assert.match(reply, /Cadastrei/);
  assert.equal(Store.commitments.length, 1);
  assert.equal(Store.commitments[0].paymentStatus, 'pendente');
  assert.equal(Store.movements.length, 0);
  assert.equal(api.getOverview().overdueTotal, 150);
});

testCase('vou pagar no dia 30 é obrigação futura, não gasto realizado', () => {
  const { Store, AlicerceIA, api } = createContext();
  api.handleMessage(AlicerceIA, 'Vou pagar aluguel de R$ 700 dia 30');
  assert.equal(Store.commitments.length, 1);
  assert.equal(Store.commitments[0].data, '2026-11-30');
  assert.equal(Store.commitments[0].paymentStatus, 'pendente');
  assert.equal(Store.movements.length, 0);
});

testCase('negação em complemento de cadastro permanece pendente', () => {
  const { Store, AlicerceIA, api } = createContext();
  api.handleMessage(AlicerceIA, 'Tenho uma conta antiga de internet de R$ 100');
  api.handleMessage(AlicerceIA, 'Venceu em 20/10 e não paguei');
  assert.equal(Store.commitments.length, 1);
  assert.equal(Store.commitments[0].paymentStatus, 'pendente');
  assert.equal(Store.movements.length, 0);
});

testCase('intenção de pagar amanhã não quita conta acompanhada', () => {
  const { Store, AlicerceIA, api } = createContext();
  Store.installments.push({ id: 'future', tipo: 'pagar', descricao: 'Parcela', valor: 500, data: '2026-11-04', status: 'pendente' });
  AlicerceIA._pendingPaymentCheck = { key: 'installment:future' };
  api.handleMessage(AlicerceIA, 'Vou pagar amanhã');
  assert.equal(Store.installments[0].status, 'pendente');
  assert.equal(Store.movements.length, 0);
});

testCase('pergunta sobre contas pagas não inicia um novo cadastro', () => {
  const { Store, AlicerceIA, api } = createContext();
  api.handleMessage(AlicerceIA, 'Quais contas eu já paguei?');
  assert.equal(AlicerceIA._pendingDebtDraft, null);
  assert.equal(Store.commitments.length, 0);
  assert.equal(Store.movements.length, 0);
});

testCase('pagamento parcial não quita a dívida integral', () => {
  const { Store, AlicerceIA, api } = createContext();
  api.handleMessage(AlicerceIA, 'Paguei metade da conta de energia de R$ 150');
  assert.equal(Store.commitments.length, 0);
  assert.equal(Store.movements.length, 0);
});

testCase('pagamento explícito preserva data real e não fica pendente', () => {
  const { Store, AlicerceIA, api } = createContext();
  assert.match(api.handleMessage(AlicerceIA, 'Paguei ontem aluguel de R$ 700'),/vencimento/);
  assert.equal(Store.commitments.length,0);
  api.handleMessage(AlicerceIA,'30/10');
  assert.equal(Store.commitments.length, 1);
  assert.equal(Store.commitments[0].paymentStatus, 'pago');
  assert.equal(Store.movements.length, 1);
  assert.equal(Store.movements[0].data, '2026-11-03');
});


testCase('filtros separam dívidas vencidas, de hoje, futuras e pagas', () => {
  const { Store, api } = createContext();
  Store.commitments.push(
    {id:'old',tipo:'conta',descricao:'Energia',valor:150,data:'2026-10-30',status:'pendente'},
    {id:'today',tipo:'conta',descricao:'Internet',valor:100,data:'2026-11-04',status:'pendente'},
    {id:'future',tipo:'conta',descricao:'Aluguel',valor:700,data:'2026-11-30',status:'pendente'},
    {id:'paid',tipo:'conta',descricao:'Água',valor:90,data:'2026-11-01',status:'pago',dataPagamento:'2026-11-01'}
  );
  assert.equal(api.filterPayments('pendentes').length,3);
  assert.equal(api.filterPayments('vencidas')[0].id,'old');
  assert.equal(api.filterPayments('hoje')[0].id,'today');
  assert.equal(api.filterPayments('futuras')[0].id,'future');
  assert.equal(api.filterPayments('pagas')[0].id,'paid');
  assert.match(api.renderFinancialSummary(),/Conferir pagamentos/);
});

testCase('conferência exige data real antes de baixar uma dívida', () => {
  const { Store, AlicerceIA, api } = createContext();
  Store.commitments.push({id:'bill',tipo:'conta',descricao:'Energia',valor:150,data:'2026-10-30',status:'pendente'});
  const question = api.handleMessage(AlicerceIA,'Conferir pagamentos');
  assert.match(question,/Essa dívida já foi paga/);
  assert.match(question,/Energia/);
  assert.match(api.handleMessage(AlicerceIA,'Sim'),/Em que dia/);
  assert.equal(Store.movements.length,0);
  api.handleMessage(AlicerceIA,'Ontem');
  assert.equal(Store.movements.length,1);
  assert.equal(Store.commitments[0].paymentStatus,'pago');
  assert.equal(Store.commitments[0].dataPagamento,'2026-11-03');
  assert.equal(api.filterPayments('pendentes').length,0);
  assert.equal(api.openPaymentCheck(encodeURIComponent('commitment:bill')),false);
  assert.equal(Store.movements.length,1);
});

testCase('escolher conta específica no filtro e adiar não altera valores', () => {
  const { Store, AlicerceIA, api } = createContext();
  Store.commitments.push(
    {id:'a',tipo:'conta',descricao:'Energia',valor:150,data:'2026-11-04',status:'pendente'},
    {id:'b',tipo:'conta',descricao:'Aluguel',valor:700,data:'2026-11-30',status:'pendente'}
  );
  assert.match(api.handleMessage(AlicerceIA,'Verificar pagamentos'),/Responda com o número/);
  assert.match(api.handleMessage(AlicerceIA,'2'),/Aluguel/);
  assert.match(api.handleMessage(AlicerceIA,'Depois'),/sem registrar pagamento/);
  assert.equal(Store.movements.length,0);
  assert.equal(api.filterPayments('pendentes').length,2);
});

testCase('pergunta sobre outra conta não quita a dívida selecionada', () => {
  const { Store, AlicerceIA, api } = createContext();
  Store.commitments.push({id:'bill',tipo:'conta',descricao:'Energia',valor:150,data:'2026-10-30',status:'pendente'});
  api.handleMessage(AlicerceIA,'Conferir pagamentos');
  api.handleMessage(AlicerceIA,'Paguei aluguel ontem');
  assert.equal(Store.movements.length,0);
  assert.equal(Store.commitments[0].status,'pendente');
});


testCase('consulta do mês inclui compromissos manuais com valor e exclui lembretes', () => {
  const { Store, AlicerceIA, api } = createContext();
  Store.commitments.push(
    {id:'manual',tipo:'compromisso',descricao:'Assinatura ChatGPT',valor:100,data:'2026-11-30',status:'pendente'},
    {id:'reminder',tipo:'lembrete',descricao:'Lembrete',valor:80,data:'2026-11-15',status:'pendente'},
    {id:'appointment',tipo:'compromisso',descricao:'Reunião',valor:null,data:'2026-11-20',status:'pendente'}
  );
  assert.equal(api.planningSnapshot().remaining,100);
  assert.equal(api.filterPayments('pendentes').length,1);
  const reply=api.handleMessage(AlicerceIA,'Alicia dívidas para eu pagar ? Esse mês');
  assert.match(reply,/Assinatura ChatGPT/);
  assert.match(reply,/100,00/);
  assert.equal(Store.movements.length,0);
});

testCase('consulta mensal vazia explica o limite dos registros cadastrados', () => {
  const { AlicerceIA, api } = createContext();
  const reply=api.handleMessage(AlicerceIA,'Dívidas para eu pagar esse mês');
  assert.match(reply,/Não encontrei obrigações financeiras cadastradas/);
  assert.match(reply,/sincronizada/);
});

testCase('orientação preventiva usa o saldo em aberto após conciliação e preserva o cadastro', () => {
  const {sandbox, Store, api, AlicerceIA} = createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js', import.meta.url), 'utf8'), sandbox);
  Store.commitments.push({id:'luz', descricao:'Energia', valor:145.90, data:'2026-11-03', status:'pendente'},
    {id:'gas', descricao:'Gás', valor:90, data:'2026-11-11', status:'pendente'},
    {id:'paid', descricao:'Telefone', valor:70, data:'2026-11-02', status:'pago'},
    {id:'unknown', descricao:'Internet', valor:50, data:'2026-11-04'},
    {id:'other', userId:'outro', valor:900, data:'2026-11-02', status:'pendente'});
  Store.movements.push({id:'part', tipo:'despesa', commitmentId:'luz', valor:45.90, data:'2026-11-02', status:'pago'});
  Store.getMotorFinanceiro = () => ({saldoInformado:false});
  const before = JSON.stringify(Store);
  const result = api.handleMessage(AlicerceIA, 'Se eu conseguir 150 reais, qual conta pagar?');
  assert.match(result, /Energia.*100,00/i);
  assert.match(result, /Restariam R\$ 50,00/);
  assert.match(result, /faltam R\$ 40,00/);
  assert.match(result, /1 registro/);
  assert.match(api.handleMessage(AlicerceIA, 'Qual conta pagar primeiro?'), /Para simular/);
  Store.getMotorFinanceiro = () => ({saldoInformado:true, referenciaSaldo:{motorVersion:2}, disponivel:300});
  assert.match(api.handleMessage(AlicerceIA, 'Qual conta pagar primeiro?'), /Restariam R\$ 110,00/);
  assert.equal(JSON.stringify(Store), before);
});

testCase('tela e chat descontam o pagamento parcial e respeitam a data final da simulação', () => {
  const {sandbox, Store, api, AlicerceIA} = createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js', import.meta.url), 'utf8'), sandbox);
  Store.commitments.push({id:'luz', descricao:'Energia', valor:145.90, data:'2026-11-04', status:'pendente'},
    {id:'gas', descricao:'Gás', valor:90, data:'2026-11-11', status:'pendente'},
    {id:'rent', descricao:'Aluguel', valor:160, data:'2026-11-15', status:'pendente'});
  Store.movements.push({id:'part', tipo:'despesa', commitmentId:'luz', valor:45.90, data:'2026-11-03', status:'pago'});
  const before = JSON.stringify(Store);
  const node = {};
  sandbox.document = {getElementById: () => node};
  api.planningSim('300');
  assert.match(node.innerHTML, /Energia · R\$ 100,00/);
  assert.match(node.innerHTML, /Restante: R\$ 110,00/);
  assert.doesNotMatch(node.innerHTML, /Aluguel/);
  assert.equal(api.planningSnapshot().remaining, 350);
  const ask = q => api.handleMessage(AlicerceIA, q);
  assert.match(ask('Com R$ 300, qual conta pagar primeiro?'), /Restariam R\$ 110,00/);
  const dated = ask('Tenho R$ 300 até o dia 15. Vai dar?');
  assert.match(dated, /Aluguel .*2026-11-15.*faltam R\$ 50,00/);
  assert.match(ask('Tenho R$ 300 até 31\/11. Vai dar?'), /data válida/);
  assert.equal(JSON.stringify(Store), before);
});

testCase('entrada posterior não oculta falta no vencimento e o contexto fica restrito à conta', () => {
  const {sandbox, Store, api, AlicerceIA} = createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js', import.meta.url),'utf8'),sandbox);
  Store.getMotorFinanceiro = () => ({saldoInformado:true,referenciaSaldo:{motorVersion:2},disponivel:300});
  Store.commitments.push({id:'rent',descricao:'Aluguel',valor:350,data:'2026-11-12',status:'pendente'});
  Store.movements.push({id:'in',tipo:'receita',valor:200,data:'2026-11-15',status:'pendente'},
    {id:'past',tipo:'receita',valor:800,data:'2026-11-01',status:'pendente'},
    {id:'other',tipo:'receita',valor:400,data:'2026-11-05',status:'pendente',userId:'outro'});
  const before=JSON.stringify(Store);
  const ask=q=>api.handleMessage(AlicerceIA,q);
  ask('Tenho R$ 300 até o dia 12. Vai dar?');
  const result=ask('E até o dia 15?');
  assert.match(result,/entradas previstas \(R\$ 200,00\)/);
  assert.match(result,/será R\$ 150,00/);
  assert.match(result,/Primeira falta em 2026-11-12: R\$ 50,00/);
  assert.match(ask('Qual a projeção dos próximos 12 meses?'),/Primeira falta em 2026-11-12/);
  assert.equal(JSON.stringify(Store),before);
  ask('Tenho R$ 200 até o dia 15. Vai dar?');
  Store.userId='outra-conta';
  assert.equal(ask('E até o dia 20?'),null);
});

testCase('V2: Alícia desconta pagamento vinculado e separa situação desconhecida sem alterar registros', () => {
  const { sandbox, Store, api, AlicerceIA } = createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js', import.meta.url), 'utf8'), sandbox);
  Store.commitments.push(
    {id:'rent',tipo:'conta',descricao:'Aluguel',valor:500,data:'2026-11-03',status:'pendente'},
    {id:'energy',tipo:'conta',descricao:'Energia',valor:100,data:'2026-11-05'},
    {id:'net',tipo:'conta',descricao:'Internet',valor:80,data:'2026-11-03',status:'concluido',paymentStatus:'pago'});
  Store.movements.push({id:'part',tipo:'despesa',commitmentId:'rent',valor:200,data:'2026-11-02',status:'pago',paymentMethod:'pix'});
  const before=JSON.stringify(Store);
  const overview=api.getOverview();
  assert.equal(overview.pendingTotal,300);
  assert.equal(overview.unknownTotal,100);
  assert.equal(overview.partialPaidTotal,200);
  assert.equal(overview.paidTotal,80);
  assert.equal(overview.paid[0].paidDate,'');
  assert.equal(api.filterPayments('confirmar').length,1);
  assert.equal(overview.overdue[0].paymentHistory[0].method,'pix');
  assert.equal(JSON.stringify(Store),before);
  AlicerceIA._pendingPaymentCheck={key:'commitment:rent',requireDate:true};
  assert.match(api.handleMessage(AlicerceIA,'Paguei hoje'),/Restam R\$ 300,00/);
  assert.equal(JSON.stringify(Store),before);
});

testCase('Alícia responde sobre hábitos sem cadastrar despesas ou inferir desperdício',()=>{
  const {api,Store,sandbox,AlicerceIA}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  Store.movements=[{id:'a',tipo:'despesa',descricao:'Compra',categoria:'alimentacao',subcategoria:'lanche',valor:30,status:'pago',data:'2026-11-04'}];
  const answer=api.handleMessage(AlicerceIA,'Quais são meus padrões de consumo?');
  assert.match(answer,/30,00/);assert.match(answer,/não vou presumir desperdício/);
  assert.equal(Store.saveCalls,0);assert.equal(Store.movements.length,1);
});

testCase('relato de dinheiro gasto sem detalhes não gera lançamento financeiro',()=>{
  const {api,Store,sandbox,AlicerceIA}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  const answer=api.handleMessage(AlicerceIA,'Recebi 2 mil e gastei tudo, não lembro das compras');
  assert.match(answer,/Em Gastos/);assert.doesNotMatch(answer,/Recuperar gastos/);assert.equal(Store.movements.length,0);assert.equal(Store.saveCalls,0);
});

testCase('vencimento em linguagem natural, passado, ISO e data inválida',()=>{
  const {api,AlicerceIA,Store}=createContext();
  assert.equal(api.dueDateForMessage('vence dia 20'),'2026-11-20');
  assert.equal(api.dueDateForMessage('venceu dia 2'),'2026-11-02');
  assert.equal(api.dueDateForMessage('venceu dia 30'),'2026-10-30');
  assert.equal(api.dueDateForMessage('vence 2026-12-13'),'2026-12-13');
  assert.equal(api.dueDateForMessage('vence dia 31/11'),'');
  assert.equal(api.dueDateForMessage('vence dia 20 e vou pagar amanhã'),'2026-11-20');
  assert.match(api.handleMessage(AlicerceIA,'A conta de internet de R$ 100 vence dia 20'),/já foi paga/);
  const answer=api.handleMessage(AlicerceIA,'Em aberto');
  assert.match(answer,/Cadastrei/);
  assert.equal(Store.commitments[0].dataVencimento,'2026-11-20');
  assert.equal(Store.movements.length,0);
  const before=Store.saveCalls;
  const query=api.handleMessage(AlicerceIA,'Quando vence minha conta de internet?');
  assert.match(query,/2026-11-20/);
  assert.equal(Store.saveCalls,before);
});

testCase('alertas de vencimento usam o saldo restante do motor, isolam contas e não duplicam quitações',()=>{
  const {api,Store,sandbox,AlicerceIA}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  Store.movements=[
    {id:'a',tipo:'despesa',descricao:'Energia',valor:300,status:'pendente',data:'2026-10-01',dataVencimento:'2026-11-05'},
    {id:'p',tipo:'despesa',descricao:'Pagamento energia',valor:100,status:'pago',data:'2026-11-04',obligationMovementId:'a'},
    {id:'b',tipo:'despesa',descricao:'Quitada',valor:50,status:'pago',data:'2026-11-04'},
    {id:'u',tipo:'despesa',descricao:'Indefinida',valor:80,data:'2026-11-05'},
    {id:'f',tipo:'despesa',descricao:'Outra conta',valor:999,status:'pendente',data:'2026-11-04',userId:'other'}
  ];
  Store.commitments=[{id:'c',tipo:'compromisso',descricao:'Internet',valor:70,status:'pendente',data:'2026-11-04'},{id:'r',tipo:'lembrete',descricao:'Consulta',data:'2026-11-04'}];
  Store.installments=[{id:'i',tipo:'cartao',descricao:'Parcela',valor:90,status:'pendente',data:'2026-11-10'}];
  const alerts=api.getDueAlerts();
  assert.equal(alerts.length,3);
  assert.equal(alerts.find(r=>r.id==='a').amount,200);
  assert.equal(alerts.find(r=>r.id==='a').label,'Vence amanhã');
  assert.equal(alerts.find(r=>r.id==='c').label,'Vence hoje');
  assert.match(api.handleMessage(AlicerceIA,'Quais contas vencem amanhã?'),/Energia/);
  assert.equal(Store.saveCalls,0);
});

testCase('visão unificada inclui cartão, faltas de data e valores a confirmar sem dupla contagem',()=>{
  const {api,Store,sandbox,AlicerceIA}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  Store.commitments=[
    {id:'rent',tipo:'conta',descricao:'Aluguel',valor:600,data:'2026-11-03',status:'pendente'},
    {id:'unknown',tipo:'conta',descricao:'Conta incerta',valor:80,data:'2026-11-10'},
    {id:'nodate',tipo:'conta',descricao:'Sem data',valor:50,status:'pendente'},
    {id:'paid',tipo:'conta',descricao:'Antiga quitada',valor:900,status:'pago',data:'2026-04-10',dataPagamento:'2026-04-10'},
    {id:'other',tipo:'conta',descricao:'Outra conta privada',valor:999,status:'pendente',data:'2026-11-05',userId:'other'}
  ];
  Store.installments=[
    {id:'card',tipo:'cartao',descricao:'Fatura cartão',valor:200,data:'2026-11-10',status:'pendente'},
    {id:'future',tipo:'financiamento',descricao:'Financiamento',valor:350,data:'2026-12-10',status:'pendente'},
    {id:'cardpaid',tipo:'cartao',descricao:'Fatura quitada',valor:40,data:'2026-10-10',status:'pago',dataPagamento:'2026-10-09'}
  ];
  Store.movements=[{id:'part',tipo:'despesa',commitmentId:'rent',valor:100,data:'2026-11-02',status:'pago'}];
  const before=JSON.stringify(Store);
  const v=api.getOverview(),d=sandbox.AlicerceFinanceV2.dashboard(Store,'2026-11-04');
  assert.equal(v.pendingTotal,1100);
  assert.equal(v.pendingTotal,d.openCents/100);
  assert.equal(v.overdueTotal,500);
  assert.equal(v.currentTotal,200);
  assert.equal(v.futureTotal,350);
  assert.equal(v.undatedTotal,50);
  assert.equal(v.unknownTotal,80);
  assert.equal(v.paidTotal,940);
  assert.equal(api.filterPayments('semdata').length,1);
  const reply=api.handleMessage(AlicerceIA,'Quanto devo?');
  assert.match(reply,/Falta pagar: R\$ 1100,00/);
  assert.doesNotMatch(reply,/940,00|900,00|Outra conta privada/);
  assert.match(api.handleMessage(AlicerceIA,'Minhas contas pagas'),/940,00/);
  const full=api.handleMessage(AlicerceIA,'Liste todas as minhas dívidas');
  assert.match(full,/Aluguel.*500,00/);
  assert.match(full,/Fatura cartão.*200,00/);
  assert.match(full,/Sem data.*50,00/);
  assert.doesNotMatch(full,/Outra conta privada|Antiga quitada/);
  const html=api.renderFinancialSummary();
  assert.doesNotMatch(html,/Total confirmado a pagar|Pagas após o vencimento/);
  assert.match(html,/Ver em Cartões/);
  assert.match(api.handleMessage(AlicerceIA,'Conferir contas futuras'),/Responda com o número/);
  assert.match(api.handleMessage(AlicerceIA,'1'),/Cartões/);
  assert.equal(AlicerceIA._pendingPaymentCheck,null);
  assert.equal(JSON.stringify(Store),before);
});

testCase('cadastro exige situação e data real e aceita a confirmar sem saída financeira',()=>{
  const {api,Store,AlicerceIA,sandbox}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  const ask=q=>api.handleMessage(AlicerceIA,q);
  assert.match(ask('Tenho uma conta de internet de R$ 100 que vence em 20/11'),/já foi paga/);
  assert.equal(Store.commitments.length,0);
  assert.match(ask('A confirmar'),/A confirmar/);
  assert.equal(Store.commitments[0].paymentStatus,'indefinido');
  assert.equal(Store.movements.length,0);
  assert.equal(api.getOverview().unknownTotal,100);
  assert.match(ask('Paguei aluguel de R$ 500 que venceu em 30/10'),/data você pagou/);
  assert.equal(Store.commitments.length,1);
  assert.match(ask('05/11'),/futuro/);
  assert.equal(Store.commitments.length,1);
  assert.match(ask('Ontem'),/como paga/);
  assert.equal(Store.movements[0].data,'2026-11-03');
});
testCase('correção manual valida parâmetros, conserva vínculos e revalida alterações',()=>{
  const {api,Store,sandbox}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  const item={id:'d',tipo:'conta',descricao:'Aluguel',valor:600,data:'2026-11-01',status:'pendente'};
  Store.commitments=[item,{id:'foreign',userId:'other',tipo:'conta',descricao:'Privado',valor:1,data:'2026-11-02',status:'pendente'}];
  const base={source:'commitment',id:item.id,signature:api.correctionSignature('commitment',item),description:'Aluguel corrigido',amount:'650.00',dueDate:'2026-11-02',status:'pendente',paidDate:''};
  const before=JSON.stringify(Store);
  assert.equal(api.correctionPlan({...base,status:''}).ok,false);
  assert.equal(api.correctionPlan({...base,dueDate:''}).ok,false);
  assert.equal(api.correctionPlan({...base,status:'pago',paidDate:'2026-11-05'}).ok,false);
  assert.equal(api.correctionPlan({...base,id:'foreign'}).ok,false);
  assert.equal(api.correctionPlan({...base,signature:'stale'}).ok,false);
  const plan=api.correctionPlan(base);
  assert.equal(plan.ok,true);
  assert.equal(plan.patch.valor,650);
  assert.equal(plan.patch.dataVencimento,'2026-11-02');
  assert.equal(JSON.stringify(Store),before);
  Store.movements.push({id:'paid',tipo:'despesa',commitmentId:'d',valor:200,status:'pago',data:'2026-11-03'});
  assert.equal(api.correctionPlan(base).ok,false);
  const fresh={...base,signature:api.correctionSignature('commitment',item)};
  assert.equal(api.correctionPlan({...fresh,amount:'100'}).ok,false);
  assert.equal(api.correctionPlan({...fresh,status:'pago',paidDate:'2026-11-03'}).ok,false);
  assert.equal(api.correctionPlan({...fresh,amount:'200',status:'pago',paidDate:'2026-11-03'}).ok,true);
  assert.equal(api.correctionPlan(fresh).ok,true);
  assert.equal(Store.movements[0].valor,200);
  assert.match(api.renderFinancialSummary(),/Nova dívida/);
  assert.match(api.renderFinancialSummary(),/Corrigir dados/);
  const create=api.correctionPlan({description:'Conta nova',amount:'50',dueDate:'2026-11-20',status:'indefinido'});
  assert.equal(create.ok,true);
  assert.equal(create.record.status,'indefinido');
  assert.equal(create.record.paymentStatus,'indefinido');
});

testCase('formulário salva correção manual sem duplicar saídas e permite reabrir a dívida',()=>{
  const {api,Store,sandbox}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  sandbox.confirm=()=>true;
  const err={textContent:''},event={preventDefault(){}};
  function form(x){
    const elements={};for(const [key,value] of Object.entries(x))elements[key]={value};
    return {dataset:{owner:'user-test',source:x.source||'',id:x.id||'',signature:x.signature||''},elements,querySelector:()=>err};
  }
  const x={description:'Internet',amount:'50',dueDate:'2026-11-03',status:'pago',paidDate:'2026-11-02'};
  api.saveDebtForm(form(x),event);
  assert.equal(Store.commitments.length,1);
  assert.equal(Store.commitments[0].paymentStatus,'pago');
  assert.equal(Store.movements.length,0);
  const record=Store.commitments[0];
  api.saveDebtForm(form({...x,source:'commitment',id:record.id,signature:api.correctionSignature('commitment',record),status:'pendente',amount:'60',paidDate:''}),event);
  assert.equal(record.status,'pendente');
  assert.equal(record.paymentStatus,'pendente');
  assert.equal(record.dataPagamento,'');
  assert.equal(api.getOverview().pendingTotal,60);
  assert.equal(Store.movements.length,0);
  const invalid=form({...x,status:''});
  api.saveDebtForm(invalid,event);
  assert.match(err.textContent,/Escolha/);
  assert.equal(Store.commitments.length,1);
});

testCase('repetir mesma conta não cria outra dívida nem pagamento',()=>{
  const {api,Store,AlicerceIA,sandbox}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  Store.commitments.push({id:'old',tipo:'conta',descricao:'Internet',valor:100,data:'2026-11-20',status:'pendente'});
  const before=JSON.stringify(Store);
  assert.match(api.handleMessage(AlicerceIA,'Ainda não paguei a conta de internet de R$ 100 que vence em 20/11'),/Já existe/);
  assert.equal(api.correctionPlan({description:'Internet',amount:'100',dueDate:'2026-11-20',status:'pendente'}).ok,false);
  assert.equal(JSON.stringify(Store),before);
});

testCase('central de Gastos reúne dívidas de todos os períodos sem encaminhar pagamento ao chat',()=>{
  const {api,Store,sandbox}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  Store.screen='gastos';Store.screenData={gastosView:'debts',debtKey:'commitment:d'};
  Store.commitments=[{id:'d',tipo:'conta',descricao:'Energia antiga',valor:100,data:'2026-10-01',status:'pendente'},{id:'f',tipo:'conta',descricao:'Internet futura',valor:250,data:'2026-12-01',status:'pendente'},{id:'u',tipo:'conta',descricao:'Incerta',valor:30,data:'2026-11-04'}];
  sandbox.alicerceConciliacaoHTML=(r)=>'<button data-reconcile="'+r.id+'">Registrar pagamento</button>';
  const before=JSON.stringify(Store),html=api.workspaceDebtSummary();
  assert.match(html,/Total a pagar/);
  assert.match(html,/350,00/);
  assert.match(html,/Energia antiga/);
  assert.match(html,/Internet futura/);
  assert.match(html,/data-reconcile="d"/);
  assert.match(html,/Corrigir dados/);
  assert.match(html,/A confirmar: R\$ 30,00/);
  assert.doesNotMatch(html,/openPaymentCheck|go\('assistente'\)/);
  assert.equal(JSON.stringify(Store),before);
  api.setWorkspaceFilter('confirmar');
  assert.match(api.workspaceDebtSummary(),/Incerta/);
  assert.doesNotMatch(api.workspaceDebtSummary(),/Energia antiga/);
  assert.equal(Store.saveCalls,0);
});
testCase('corrigir compra comum paga preserva natureza financeira e não vira dívida',()=>{
  const {api,Store,sandbox}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  const raw={id:'m',tipo:'despesa',descricao:'Mercado',valor:50,data:'2026-11-03',status:'pago',categoria:'alimentacao'};
  Store.movements=[raw];
  const row=sandbox.AlicerceFinanceV2.snapshot(Store,'2026-11-04').rows[0];
  assert.match(api.workspaceCorrection(row),/Corrigir dados/);
  assert.match(api.workspaceCorrection(row),/Data do lançamento/);
  assert.match(api.workspaceCorrection(row),/name="merchant"/);
  const plan=api.correctionPlan({id:'m',source:'movement',signature:api.correctionSignature('movement',raw),description:'Mercado corrigido',merchant:'Estabelecimento correto',amount:'55',status:'pago',dueDate:'2026-11-03',paidDate:'2026-11-03'});
  assert.equal(plan.ok,true);
  assert.equal(plan.patch.naturezaFinanceira,undefined);
  Object.assign(raw,plan.patch);
  assert.equal(api.getOverview().paid.length,0);
  assert.equal(sandbox.AlicerceFinanceV2.month(Store,'2026-11','2026-11-04').paidCents,5500);
  assert.equal(raw.categoria,'alimentacao');
  assert.equal(raw.estabelecimento,'Estabelecimento correto');
});
testCase('Gastos tem cadastro e abas locais; corrigir e pagar não exigem outro destino',()=>{
  assert.match(indexHtml,/function changeGastosWorkspace\(view\)/);
  assert.match(indexHtml,/Gastos do mês/);
  assert.match(indexHtml,/Todas as dívidas/);
  assert.match(indexHtml,/html\+=renderGastoManual\(true\)/);
  assert.match(indexHtml,/workspaceCorrection\(m\)/);
  assert.match(indexHtml,/explicit==='pago'&&date>Clock.today\(\)/);
  assert.match(source,/Gerenciar contas em Gastos/);
});

testCase('Gastos mostra datas distintas, saldo pago e restante sem inventar quitação',()=>{
  const {api,Store,sandbox}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  Store.commitments=[
    {id:'partial',tipo:'conta',descricao:'Internet',valor:100,data:'2026-11-01',status:'pendente'},
    {id:'paid',tipo:'conta',descricao:'Financiamento quitado',valor:75,data:'2026-10-01',status:'pago',dataPagamento:'2026-11-02'},
    {id:'legacy',tipo:'conta',descricao:'Antiga',valor:80,data:'2026-11-01',status:'pago'}
  ];
  Store.movements=[{id:'p',tipo:'despesa',commitmentId:'partial',descricao:'Pagamento Internet',valor:30,data:'2026-11-02',status:'pago'}];
  const before=JSON.stringify(Store);
  const row=sandbox.AlicerceFinanceV2.snapshot(Store,'2026-11-04').rows.find(r=>r.id==='partial');
  const m=api.workspaceDisplay(row,false);
  assert.equal(m.partial,true);
  assert.equal(m.percent,30);
  assert.match(m.partialLabel,/30,00.*100,00/);
  assert.equal(m.amountLabel,'Restante');
  assert.match(m.dateLine,/2026-11-01/);
  const legacy=sandbox.AlicerceFinanceV2.snapshot(Store,'2026-11-04').rows.find(r=>r.id==='legacy');
  assert.match(api.workspaceDisplay(legacy,false).dateLine,/sem data informada/);
  const paid=api.getOverview().paid.find(r=>r.id==='paid');
  assert.match(api.workspaceDisplay(paid,true).dateLine,/2026-11-02/);
  assert.match(api.workspaceDisplay(paid,true).dueLine,/2026-10-01/);
  const html=api.workspaceDebtSummary();
  assert.match(html,/ag-row-progress/);
  assert.match(html,/Restante/);
  assert.match(html,/Buscar dívida/);
  assert.equal(JSON.stringify(Store),before);
});
testCase('filtro local combina texto sem acentos e situação, com atrasadas incluídas em aberto',()=>{
  const from=indexHtml.indexOf('function gastoNormalizeSearch(');
  const to=indexHtml.indexOf('function applyGastoFilters(',from);
  const sandbox={};
  vm.createContext(sandbox);
  vm.runInContext(indexHtml.slice(from,to),sandbox);
  const match=sandbox.gastoRowMatches;
  assert.equal(match('pendente','atrasado','energia','Energia elétrica'),true);
  assert.equal(match('pendente','pago','energia','Energia elétrica'),false);
  assert.equal(match('','indefinido','cartao','Parcela do cartão'),true);
  assert.equal(match('atrasado','pendente','','Internet'),false);
});
testCase('cadastro de gasto separa vencimento, quitação e meio informado sem adivinhar',()=>{
  const from=indexHtml.indexOf('function gastoManualPaymentDetails(');
  const to=indexHtml.indexOf('function updateGastoManualPayment(',from);
  const sandbox={};
  vm.createContext(sandbox);
  vm.runInContext(indexHtml.slice(from,to),sandbox);
  const plan=sandbox.gastoManualPaymentDetails;
  const paid=plan('pago','2026-11-02','2026-10-28','pix','2026-11-04');
  assert.equal(paid.dataPagamento,'2026-11-02');
  assert.equal(paid.dataVencimento,'2026-10-28');
  assert.equal(paid.forma,'pix');
  assert.equal(paid.naturezaFinanceira,'divida');
  const ordinary=plan('pago','2026-11-02','','','2026-11-04');
  assert.equal(ordinary.forma,undefined);
  assert.equal(ordinary.naturezaFinanceira,undefined);
  const open=plan('pendente','2026-12-04','','pix','2026-11-04');
  assert.equal(open.dataVencimento,'2026-12-04');
  assert.equal(open.dataPagamento,undefined);
  assert.equal(open.forma,undefined);
  assert.equal(plan('indefinido','2026-11-02','','pix','2026-11-04').dataPagamento,undefined);
  assert.equal(plan('pago','2026-11-05','','pix','2026-11-04'),null);
  assert.equal(plan('pago','2026-11-02','2026-02-31','pix','2026-11-04'),null);
  assert.equal(plan('','2026-11-02','','','2026-11-04'),null);
});

testCase('renderização mensal combina resumo, parcelas em aberto, pesquisa e categorias sem alterar dados',()=>{
  const {api,Store,sandbox}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  Store.screen='gastos';Store.screenData={month:11,year:2026};
  Store.cards=[];
  Store.movements=[
    {id:'m',tipo:'despesa',descricao:'Mercado',valor:32,categoria:'comida',data:'2026-11-02',status:'pago',dataPagamento:'2026-11-02'},
    {id:'p',tipo:'despesa',descricao:'Pagamento de energia',valor:30,data:'2026-11-02',status:'pago',commitmentId:'d'}
  ];
  Store.commitments=[
    {id:'d',tipo:'conta',descricao:'Energia',valor:100,categoria:'moradia',data:'2026-11-01',status:'pendente'},
    {id:'u',tipo:'conta',descricao:'Conta incerta',valor:25,categoria:'servicos',data:'2026-11-08'}
  ];
  sandbox.Clock.now=()=>new Date('2026-11-04T12:00:00');
  Object.assign(sandbox,{
    alicerceObrigacoesEmAberto:()=>[],Interpreter:{catDisplay:x=>x,subDisplay:x=>x},
    gastosIconeCategoria:()=>'',aliciaOrb:()=>'',icon:()=>'',renderGastoManual:()=>'<div>Novo gasto</div>',
    alicerceGastoStatus:r=>r.status,gastoState:r=>r.status==='pendente'&&r.dueDate<'2026-11-04'?'atrasado':r.status,
    alicerceGastoStatusHTML:r=>'<span class="ag-badge" data-state="'+r.status+'">'+r.status+'</span>',
    alicerceDocumentoOCRSuspeito:()=>false,gastoQuickHTML:()=>'',alicerceConciliacaoHTML:()=>'',alicerceEditarCategoriaHTML:()=>'',
    ALICERCE_CATEGORIES:{comida:{subs:['mercado']},outros:{subs:['nao_identificado']}},alicerClassificationPairIsValid:(c,s)=>c==='comida'&&s==='mercado'||c==='outros'&&s==='nao_identificado'
  });
  vm.runInContext(readFileSync(new URL('../assets/alicerce-gastos-editor.js',import.meta.url),'utf8'),sandbox);
  vm.runInContext(indexHtml.slice(indexHtml.indexOf('function alicerceGastoEditorHTML('),indexHtml.indexOf('function changeGastosWorkspace(')),sandbox);
  const from=indexHtml.indexOf('function renderGastos(){');
  const to=indexHtml.indexOf('/* ALICERCE_GASTOS_RECOVERY_V2',from);
  vm.runInContext(indexHtml.slice(from,to),sandbox);
  const before=JSON.stringify(Store),html=sandbox.renderGastos();
  assert.match(html,/Pago no mês<\/small><strong>R\$ 62,00/);
  assert.match(html,/Falta pagar no mês<\/small><strong class="ag-tot-open">R\$ 70,00/);
  assert.match(html,/A confirmar/);
  assert.match(html,/Buscar gasto/);
  assert.match(html,/Editar gasto/);
  assert.match(html,/Apagar gasto/);
  assert.match(html,/A revisar/);
  assert.match(html,/data-cat="servicos"/);
  assert.match(html,/Pago R\$ 30,00 de R\$ 100,00/);
  assert.match(html,/Restante/);
  assert.match(html,/Pago em 2026-11-02/);
  assert.equal(JSON.stringify(Store),before);
});

testCase('novo extrato combina categoria, pesquisa, situação e revisão, sem grupos vazios ou mutação de despesas',()=>{
  const from=indexHtml.indexOf('function gastoNormalizeSearch(');
  const to=indexHtml.indexOf('function refreshGastoDay(',from);
  const data=[{cat:'comida',search:'Mercado',state:'pago',review:'false'},{cat:'comida',search:'Café',state:'pago',review:'true'},{cat:'servicos',search:'Energia elétrica',state:'atrasado',review:'true'}];
  const before=JSON.stringify(data);
  const rows=data.map(r=>({dataset:r,hidden:false,querySelector:()=>({dataset:{state:r.state}})}));
  const groups=[rows.slice(0,2),rows.slice(2)].map(r=>({hidden:false,querySelector:()=>r.find(x=>!x.hidden)}));
  const count={textContent:''},empty={hidden:true},query={value:''},select={value:''};
  let state='',review=false,scrolled=0;
  const filterButtons=['','pago','pendente','atrasado','indefinido'].map(value=>({
    dataset:{state:value},getAttribute:()=>String(state===value),setAttribute:(_,x)=>{if(x==='true')state=value;},closest:()=>list
  }));
  const reviewBtn={getAttribute:()=>String(review),setAttribute:(_,x)=>review=x==='true',closest:()=>list};
  const list={querySelector:k=>({
    '.ag-status-filter [data-state][aria-pressed="true"]':{dataset:{state}},'.ag-search input':query,
    '[data-review-filter]':reviewBtn,'.ag-category-filter':select,'.ag-visible-count':count,'.ag-filter-empty':empty,
    '[data-state="pago"]':filterButtons[1]
  }[k]),querySelectorAll:k=>({'.ag-item':rows,'.ag-ledger-group':groups,'.ag-status-filter button[data-state]':filterButtons}[k]||[]),closest:()=>true,scrollIntoView:()=>scrolled++};
  select.closest=()=>list;
  const Store={screen:'gastos',screenData:{},movements:data};
  const sandbox={Store};vm.createContext(sandbox);vm.runInContext(indexHtml.slice(from,to),sandbox);
  sandbox.applyGastoFilters(list);assert.equal(count.textContent,'3 lançamentos');
  select.value='comida';sandbox.gastoCategoryFilter(select);assert.equal(count.textContent,'2 lançamentos');assert.equal(groups[1].hidden,true);
  sandbox.alicerceFiltrarRevisaoGastos(reviewBtn);assert.equal(count.textContent,'1 lançamento');assert.equal(rows[0].hidden,true);
  query.value='CAFE';sandbox.gastoSearch({closest:()=>list});assert.equal(rows[1].hidden,false);
  sandbox.filterGastoStatus(filterButtons[2]);assert.equal(count.textContent,'0 lançamentos');assert.equal(empty.hidden,false);assert.ok(groups.every(g=>g.hidden));
  const categoryBtn={dataset:{cat:'comida'},closest:()=>({querySelector:()=>list})};
  sandbox.selectGastoPaidCategory(categoryBtn);assert.equal(count.textContent,'2 lançamentos');assert.equal(query.value,'');assert.equal(review,false);assert.equal(state,'pago');assert.equal(scrolled,1);
  assert.equal(JSON.stringify(data),before);
});

testCase('Horizonte por data, saldo antigo, cenários, isolamento e memória de conversa',()=>{
  const {sandbox,Store,api,AlicerceIA:a}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  vm.runInContext(indexHtml.slice(indexHtml.indexOf('function aliciaHorizonte('),indexHtml.indexOf('function cashBalanceSummary(')),sandbox);
  const F=sandbox.AlicerceFinanceV2,day=sandbox.Clock.today();
  const ref={date:day,motorVersion:2},m={saldoInformado:true,referenciaSaldo:ref,disponivel:300};
  Store.getMotorFinanceiro=()=>m;
  const bill=(id,data,valor=500)=>({id,descricao:'Internet',tipo:'despesa',status:'pendente',data,valor});
  Store.movements=[bill('a','2026-11-15'),{...bill('b','2026-11-20',1000),tipo:'receita'},{...bill('c',day),userId:'other'}];
  const read=()=>F.outlook(Store,day,m);
  assert.equal(read().gap.missingCents,20000);
  assert.equal(read().withoutIncome,20000);
  assert.match(api.handleMessage(a,'Quanto falta nos próximos 30 dias?'),/200,00/);
  assert.match(api.handleMessage(a,'E em 7 dias?'),/2026-11-11/);
  Store.movements[1].data='2026-11-13';
  assert.equal(read().gap,null);
  ref.date='2026-10-28';
  assert.equal(read().withoutIncome,null);
  assert.equal(F.recent({date:'2026-11-05',motorVersion:2},day),false);
  ref.date=day;
  Store.movements.push(bill('d',''));
  assert.equal(read().incomplete,true);
  const check=()=>api.handleMessage(a,'O que preciso conferir?');
  assert.match(check(),/sem vencimento/);
  Store.movements=[bill('a',day),{...bill('p',day,100),status:'pago',obligationMovementId:'a'}];
  assert.equal(read().due,40000);
  assert.match(check(),/Nenhuma inconsistência/);
  Store.movements[1].valor=501;
  assert.match(check(),/acima da dívida/);
  assert.equal(read().withoutIncome,null);
  Store.movements=[bill('a',day),bill('a',day),bill('a',day)];
  assert.equal(check().split('registro repetido').length,2);
  Store.movements.pop();Store.movements.pop();
  assert.match(api.handleMessage(a,'Há inconsistências?'),/Nenhuma inconsistência/);
  assert.equal(api.parseDate('daqui a quinze dias'),'2026-11-19');
  Store.movements=['08','09','10'].map(k=>({...bill(k,'2026-'+k+'-03'),status:'pago'}));
  assert.match(api.handleMessage(a,'Quais contas esqueci?'),/internet/i);
  Store.movements.push(bill('11',day));
  assert.doesNotMatch(api.handleMessage(a,'Quais contas esqueci?'),/internet/i);
  assert.equal(Store.saveCalls,0);
});

import { gzipSync } from 'node:zlib';
testCase('Orçamento gzip da tela principal, motor e acompanhamento de dívidas',()=>{
  const core=readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url));
  const size=[indexHtml,core,source].reduce((total,file)=>total+gzipSync(file,{level:6}).length,0);
  // Margem de 2 kB para a revisão de faturas e pequenas variações do compressor.
  assert.ok(size<=387000,'Revise o tamanho comprimido dos três arquivos: '+size);
});

testCase('Rascunho só volta por pedido, na mesma conta e no mesmo dia',()=>{
  const map=new Map(),storage={setItem:(k,v)=>map.set(k,v),getItem:k=>map.get(k)||null,removeItem:k=>map.delete(k)};
  const build=()=>{const c=createContext();c.sandbox.sessionStorage=storage;return c};
  const first=build(),ask=(c,q)=>c.api.handleMessage(c.AlicerceIA,q);
  ask(first,'Tenho uma conta antiga de energia de R$ 150,00 que venceu em 20/10');
  assert.equal(map.size,1);
  const c=build();c.Store.userId='outro';
  assert.match(ask(c,'retomar conta'),/Não há/);
  c.Store.userId='user-test';
  assert.match(ask(c,'retomar conta'),/150,00/);
  assert.equal(c.Store.saveCalls,0);
  assert.match(ask(c,'em aberto'),/Cadastrei/);
  assert.equal(map.size,0);
  ask(first,'descartar rascunho');
  ask(first,'Tenho uma conta antiga de energia de R$ 150,00 que venceu em 20/10');
  const next=build();next.sandbox.Clock.today=()=>'2026-11-05';
  assert.match(ask(next,'retomar conta'),/Não há/);
  assert.equal(map.size,0);
});

testCase('Chat não duplica saída semelhante nem quita valor diferente',()=>{
  const {sandbox,Store,AlicerceIA:a,api}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  Store.commitments.push({id:'net',tipo:'compromisso',naturezaFinanceira:'divida',descricao:'Internet',valor:100,data:'2026-11-03',status:'pendente',paymentStatus:'pendente'});
  const ask=q=>{a._pendingPaymentCheck={key:'commitment:net'};return api.handleMessage(a,q)};
  assert.match(ask('Paguei 50 hoje'),/difere/);
  Store.movements.push({id:'p',tipo:'despesa',descricao:'Internet',data:'2026-11-04',valor:100,status:'pago'});
  assert.match(ask('Sim, paguei hoje'),/saída parecida/);
  assert.equal(Store.commitments[0].status,'pendente');
  assert.equal(Store.movements.length,1);
  assert.equal(Store.saveCalls,0);
});

testCase('Valor isolado não vira dia de vencimento e limpar descarta a memória',()=>{
  const {sandbox,AlicerceIA:a,api}=createContext();
  const map=new Map();
  sandbox.sessionStorage={setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k),getItem:k=>map.get(k)};
  const ask=q=>api.handleMessage(a,q);
  ask('Tenho uma conta antiga de luz');
  assert.match(ask('25'),/vencimento/);
  assert.equal(a._pendingDebtDraft.amount,25);
  assert.ok(!a._pendingDebtDraft.dueDate);
  a.clearDebtDraft();
  assert.equal(map.size,0);
  assert.equal(a._pendingDebtDraft,null);
});

testCase('Padrões mensais usam três meses, ignoram outras contas e respeitam o dia habitual',()=>{
  const {sandbox,Store,AlicerceIA:a,api}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  const ask=q=>api.handleMessage(a,q);
  let day='2027-01-04';
  sandbox.Clock.today=()=>day;
  const add=(id,data,valor,extra={})=>Store.movements.push({id,data,valor,descricao:'Energia',status:'pago',tipo:'despesa',...extra});
  add('1','2026-10-05',100);
  add('2','2026-11-06',500);
  add('3','2026-12-05',110);
  add('4','2027-01-02',90,{userId:'other'});
  assert.doesNotMatch(ask('Quais contas esqueci?'),/energia/);
  assert.match(ask('Quais contas se repetem?'),/energia.*110,00/);
  day='2027-01-07';
  assert.match(ask('Quais contas esqueci?'),/energia/);
  add('5',day,150,{status:'pendente'});
  assert.doesNotMatch(ask('Quais contas esqueci?'),/energia/);
  assert.doesNotMatch(ask('Quais contas aumentaram?'),/energia/);
  Store.movements.at(-1).status='pago';
  assert.match(ask('Quais contas aumentaram?'),/energia.*150,00.*40,00/);
  Store.movements.at(-1).valor=80;
  assert.match(ask('Quais contas diminuíram?'),/energia.*80,00.*30,00/);
  add('6',day,60);
  assert.doesNotMatch(ask('Quais contas mudaram de valor?'),/energia/);
  assert.equal(Store.saveCalls,0);
});
testCase('Pagamento vinculado com outra descrição e fevereiro curto',()=>{
  const {sandbox,Store,AlicerceIA:a,api}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  sandbox.Clock.today=()=>'2027-02-28';
  const ask=()=>api.handleMessage(a,'Quais contas esqueci?');
  Store.movements=['2026-11-30','2026-12-31','2027-01-31'].map(data=>({id:data,data,valor:150,tipo:'despesa',status:'pago',descricao:'Internet'}));
  assert.match(ask(),/internet/);
  Store.commitments.push({id:'c',descricao:'Internet',data:'2027-02-28',valor:150,status:'pendente'});
  Store.movements.push({id:'p',data:'2027-02-28',tipo:'despesa',valor:150,descricao:'Pix',commitmentId:'c',status:'pago'});
  assert.doesNotMatch(ask(),/internet/);
  assert.equal(Store.saveCalls,0);
});

import {payment} from '../assets/alicia-pagamento.mjs';
function settlementCase(){
  const {sandbox,Store:store,AlicerceIA:ai,api}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  const core=sandbox.AlicerceFinanceV2;
  store.commitments.push({id:'a',descricao:'Internet',tipo:'compromisso',data:'2026-11-01',valor:500,status:'pendente'});
  const ask=raw=>payment({ai,store,core,normalize:t=>t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim(),today:sandbox.Clock.today,parseDate:api.parseDate,money:sandbox.fmtMoney,date:String,active:()=>true},raw);
  return {store,ai,ask,core};
}
testCase('Pagamento parcial com seleção, data e confirmação explícita',async()=>{
  const {store,ask,core}=settlementCase();
  store.commitments.push({...store.commitments[0],id:'b',descricao:'Luz'});
  assert.match(await ask('Paguei 200 daquela dívida'),/Qual conta/);
  assert.match(await ask('1'),/Quando/);
  assert.match(await ask('ontem'),/300,00/);
  await ask('sim');assert.equal(store.saveCalls,0);
  assert.match(await ask('confirmar pagamento'),/Restam/);
  assert.equal(store.movements[0].data,'2026-11-03');
  assert.equal(core.paymentTarget(store,'commitment','a','2026-11-04').row.amountCents,30000);
  await ask('Paguei 200 da internet ontem');await ask('confirmar pagamento');
  assert.equal(store.movements.length,1);
});
testCase('Tradução não pode alterar o valor, trocar usuário ou quitar sem autorização',async()=>{
  const {store,ai,ask}=settlementCase();
  ai.traduzirCompra=async()=>({intent:'settlement',amount:'500',item:'Internet'});
  assert.match(await ask('/ia acertei 100 da Internet hoje'),/Não confirmei/);
  assert.match(await ask('/ia acertei 500 da Internet hoje'),/confirmar pagamento/);
  store.userId='outro';await ask('confirmar pagamento');
  assert.equal(store.saveCalls,0);
});
testCase('Revalida dívida, duplicidade, cancelamento e valor excessivo',async()=>{
  const {store,ask}=settlementCase();
  assert.match(await ask('paguei 600 da internet hoje'),/supera/);
  await ask('paguei 100 da internet hoje');await ask('cancelar');
  await ask('paguei 100 da internet hoje');store.commitments[0].valor=250;
  assert.match(await ask('confirmar pagamento'),/Confira/);
  store.movements.push({id:'m',tipo:'despesa',descricao:'Internet',valor:100,data:'2026-11-04',status:'pago'});
  assert.match(await ask('paguei 100 da internet hoje'),/já registrado/);
  assert.equal(store.saveCalls,0);
});
testCase('Pagamento integral após tradução, com centavos e data conferida',async()=>{
  const {store,ai,ask,core}=settlementCase();
  store.commitments[0].valor=50.25;
  ai.traduzirCompra=async()=>({intent:'settlement',amount:'50.25',item:'Internet'});
  assert.match(await ask('/ia acertei 50.25 da Internet ontem'),/2026-11-03/);
  assert.equal(store.saveCalls,0);
  assert.match(await ask('confirmar pagamento'),/quitada/);
  assert.equal(core.paymentTarget(store,'commitment','a','2026-11-04'),null);
  assert.equal(store.movements.length,1);
});

testCase('Mudanças por grupo exigem três dias em cada período e acompanham correções',()=>{
  const {api,Store,sandbox,AlicerceIA}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  const ask=q=>api.handleMessage(AlicerceIA,q);
  const rows=Store.movements=['10-10','10-11','10-12','11-01','11-02','11-03'].map((d,i)=>({
    id:'g'+i,tipo:'despesa',status:'pago',categoria:'alimentacao',subcategoria:'lanche',descricao:'Lanche',data:'2026-'+d,valor:i<3?10:20
  }));
  const changes=()=>sandbox.AlicerceFinanceV2.behavior(Store,'2026-11-04').changes;
  rows.push({...rows[4],id:'outro',userId:'outra',valor:999},{...rows[3],id:'debt',commitmentId:'c'});
  assert.equal(changes()[0].delta,3000);
  sandbox.Interpreter={subDisplay:key=>key};
  sandbox.icon=()=>"";
  vm.runInContext(indexHtml.slice(indexHtml.indexOf('function alicerceBehaviorLabel('),indexHtml.indexOf('\n}',indexHtml.indexOf('function alicerceBehaviorCard('))+2),sandbox);
  assert.match(sandbox.alicerceBehaviorCard(),/30,00 → R\$ 60,00/);
  assert.match(sandbox.alicerceBehaviorCard(),/Contas recorrentes/);
  assert.match(ask('O que mudou nos meus gastos?'),/30,00 para R\$ 60,00/);
  assert.match(ask('Onde gastei menos?'),/Sem mudança/);
  rows[0].valor=70;
  assert.match(ask('Onde gastei menos?'),/90,00 para R\$ 60,00/);
  rows[1].data=rows[0].data;
  assert.equal(changes().length,0);
  rows[1].data='2026-10-11';rows[4].status='pendente';
  assert.equal(changes().length,0);
  assert.match(ask('Quais são minhas contas fixas?'),/três meses/);
  assert.equal(Store.saveCalls,0);
});

testCase('Resumo financeiro separa vencidos, recebimentos e saldo antigo, sem criar registros',()=>{
  const {sandbox,Store,api,AlicerceIA:a}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),sandbox);
  vm.runInContext(indexHtml.slice(indexHtml.indexOf('function aliciaHorizonte('),indexHtml.indexOf('function cashBalanceSummary(')),sandbox);
  const ref={date:'2026-11-04',motorVersion:2};
  Store.getMotorFinanceiro=()=>({saldoInformado:true,disponivel:100,referenciaSaldo:ref});
  const row=(id,tipo,data,valor)=>({id,tipo,data,valor,status:'pendente'});
  Store.movements=[row('a','despesa','2026-11-03',150),row('b','receita','2026-11-03',450),row('c','receita','2026-11-12',300)];
  const ask=q=>api.handleMessage(a,q);
  const answer=ask('Como estou financeiramente?');
  assert.match(answer,/Saldo estimado R\$ 100,00/);
  assert.match(answer,/Já vencido.*150,00/);
  assert.match(answer,/fora da previsão.*450,00/);
  assert.match(answer,/primeira falta de R\$ 50,00 em 2026-11-04/);
  assert.match(answer,/entrada prevista em 2026-11-12/);
  assert.doesNotMatch(ask('E em 7 dias?'),/2026-11-12/);
  Store.movements[0].valor=175;
  const follow=ask('E se eu não receber nada?');
  assert.match(follow,/2026-11-11/);
  assert.match(follow,/faltará R\$ 75,00/);
  assert.doesNotMatch(follow,/Com as entradas/);
  ref.date='2026-10-01';
  assert.doesNotMatch(ask('Resumo financeiro'),/Saldo estimado|primeira falta|cobre/);
  ref.date='2026-11-04';Store.movements[2].data='';
  assert.match(ask('Consigo pagar tudo?'),/entrada sem data/);
  assert.equal(Store.saveCalls,0);
});

testCase('Tradutor piloto só encaminha consultas locais permitidas e protege a conta',async()=>{
  const {sandbox:s,Store,api,AlicerceIA:ai}=createContext();
  Store.screen='assistente';
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),s);
  vm.runInContext(indexHtml.slice(indexHtml.indexOf('function aliciaHorizonte('),indexHtml.indexOf('function cashBalanceSummary(')),s);
  Store.getMotorFinanceiro=()=>({saldoInformado:false});
  let pilot=false,attempts=0,stored='',result={route:0},switchUser=false;
  Object.assign(s,{AbortSignal,confirm:()=>assert.fail("Não deve pedir confirmação para interpretar"),AliciaDebtFollowup:api,
    localStorage:{getItem:()=>stored,setItem:(_,v)=>stored=v},
    alicerceSupabase:{auth:{getSession:async()=>({data:{session:{user:{id:Store.userId},access_token:'test'}}})}},
    fetch:async(url,opts)=>{
      if(opts.body==='{"pilot":true}')return {ok:pilot,json:async()=>({pilot})};
      attempts++;
      assert.deepEqual(JSON.parse(opts.body),{message:'será que vai dar?',query:true});
      if(switchUser)Store.userId='other';
      return {ok:true,json:async()=>result};
    }});
  vm.runInContext(readFileSync(new URL('../assets/alicia-tradutor.mjs',import.meta.url),'utf8').replace('export async','async'),s);
  const ask=(text='será que vai dar?')=>s.translate(text,true,Store,ai);
  assert.equal(await ask(),null);pilot=true;
  assert.equal(await ask('meu cpf 123.456.789-00'),null);
  ai._pendingExpenseDraft={};assert.equal(await ask(),null);delete ai._pendingExpenseDraft;
  assert.equal(attempts,0);
  for(let i=0;i<15;i++){
    result={route:i};
    const answer=await ask();
    assert.ok(answer&&answer.includes('\n'),'consulta '+i);
  }
  assert.equal(ai._horizonDays,90);
  result={route:'apagar contas'};assert.match(await ask(),/consulta segura/);
  result={route:1};switchUser=true;assert.equal(await ask(),null);
  stored=JSON.stringify(Array(30).fill(Date.now()));
  assert.match(await ask(),/Limite local/);
  assert.equal(attempts,17);assert.equal(Store.saveCalls,0);
});

testCase('API Groq separa leitura de confirmação e valida piloto e conteúdo literal',async()=>{
  let payload,code,out,intent='previsao7',id='pilot';
  const s={process:{env:{GROQ_API_KEY:'test',ALICIA_PILOT_UID:'pilot'}},AbortSignal,
    fetch:async(url,opts)=>{
      if(url.includes('/auth/'))return {ok:true,json:async()=>({id})};
      payload=JSON.parse(opts.body);
      return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:JSON.stringify({intent,item:'Internet',amount:'50',merchant:'inventado'})}}]})};
    }};
  vm.runInNewContext(readFileSync(new URL('../api/alicia-groq.js',import.meta.url),'utf8').replace('export default ',''),s);
  const ask=(message,query=true)=>s.handler({method:'POST',headers:{authorization:'Bearer test'},body:{message,query}},
    {setHeader(){},status(n){code=n;return this},json(x){out=x}});
  await s.handler({method:'POST',headers:{authorization:'Bearer test'},body:{pilot:true}},
    {setHeader(){},status(n){code=n;return this},json(x){out=x}});
  assert.equal(out.pilot,true);assert.equal(payload,undefined);
  await ask('vai dar por 7 dias?');assert.equal(out.route,1);assert.equal(payload.model,'openai/gpt-oss-20b');
  assert.equal(payload.messages.length,2);
  intent='settlement';await ask('acertei 50 da Internet ontem');assert.equal(out.route,-1);
  await ask('acertei 50 da Internet ontem',false);
  assert.equal(payload.model,'openai/gpt-oss-120b');
  assert.equal(out.intent,'settlement');assert.equal(out.merchant,'');assert.equal(out.amount,'50');
  await ask('meu cpf');assert.equal(code,400);
  id='other';await ask('resumo');assert.equal(code,403);
});

testCase('Simulação mantém prazo e hipótese sem gravar valores ou cruzar contas',()=>{
  const {sandbox:s,Store,api,AlicerceIA:a}=createContext();
  vm.runInContext(readFileSync(new URL('../assets/alicerce-finance-v2.js',import.meta.url),'utf8'),s);
  vm.runInContext(indexHtml.slice(indexHtml.indexOf('function aliciaHorizonte('),indexHtml.indexOf('function cashBalanceSummary(')),s);
  const motor={disponivel:100,saldoInformado:true,referenciaSaldo:{date:s.Clock.today(),motorVersion:2}};
  Store.getMotorFinanceiro=()=>motor;
  const ask=q=>api.handleMessage(a,q);
  ask('Previsão 7 dias');
  const reply=ask('E se eu gastar R$ 125,50?');
  assert.match(reply,/Simulação/);assert.match(reply,/2026-11-11/);assert.match(reply,/faltará R\$ 25,50/);
  assert.match(ask('E em 90 dias?'),/125,50/);
  assert.match(ask('E se não receber nada?'),/25,50/);
  assert.doesNotMatch(ask('Resumo financeiro'),/Simulação/);
  ask('E se eu gastar 30?');Store.userId='outra';
  assert.doesNotMatch(String(ask('E em 7 dias?')),/Simulação/);
  const clear=indexHtml.slice(indexHtml.indexOf('AlicerceIA.limparConversa=function(){'),indexHtml.indexOf('  this._pendingExpenseDraft=null;',indexHtml.indexOf('AlicerceIA.limparConversa=function(){')));
  vm.runInContext(clear+'};',s);a.pararAudio=()=>{};a.limparConversa();assert.equal(a._hypothesis,0);assert.equal(a._horizonOwner,null);
  assert.equal(motor.disponivel,100);assert.equal(Store.saveCalls,0);
});

testCase('A correção individual tem prioridade sobre o classificador genérico só no mesmo contexto',async()=>{
  const block=indexHtml.slice(indexHtml.indexOf('        const learned=!expenseCommand'),indexHtml.indexOf('        if(!(interpretation.categoria',indexHtml.indexOf('        const learned=!expenseCommand')));
  const classify=vm.runInNewContext('(async(expenseCommand)=>{let interpretation={};'+block+';return interpretation})',{
    window:{},Store:{getLearned:(m,i)=>m==='Loja'&&i==='Tinta'?{categoria:'casa',source:'confirmed-rule'}:null},
    ALICIA_INTERPRETER_ENABLED:false,ALICIA_KNOWLEDGE_CLASSIFIER_ENABLED:true,aliciaClassificarDespesa:async()=>({category:'outros'})
  });
  const base={local:'Loja',item:'Tinta'};
  assert.equal((await classify(base)).categoria,'casa');
  assert.equal((await classify({...base,purpose:'trabalho'})).categoria,'outros');
  assert.equal((await classify({...base,local:'Outra'})).categoria,'outros');
});

testCase('Chat mantém aluguel e internet após erro de digitação e troca de período',async()=>{
  const {sandbox:s,Store,api,AlicerceIA:ai}=createContext();
  for(const file of ['alicerce-finance-v2','alicia-conversa'])vm.runInContext(readFileSync(new URL('../assets/'+file+'.js',import.meta.url),'utf8'),s);
  ai.enviarMensagem=()=> 'fallback';
  api.install();
  const ask=q=>ai.enviarMensagem(q);
  const bill=(id,descricao,valor,data,status='pago')=>({id,tipo:'despesa',descricao,valor,data,status});
  Store.movements=[bill('a','Aluguel',450,'2026-11-01'),bill('b','Internet',100,'2026-11-02'),
    bill('c','Internet',90,'2026-10-01'),bill('d','Aluguel e internet',400,'2026-10-03'),
    {...bill('x','Internet',900,'2026-11-02'),userId:'other'},bill('z','Luz',50,'2026-11-03')];
  const first=await ask('aluguel e intenert ?');
  assert.match(first,/novembro de 2026/);assert.match(first,/Aluguel · R\$ 450,00/);assert.match(first,/Internet · R\$ 100,00/);
  assert.match(first,/550,00 pago/);
  assert.equal(await ask('desse mes ?'),first);
  const past=await ask('E no mês passado?');
  assert.match(past,/outubro de 2026/);assert.match(past,/490,00 pago/);
  Store.movements[1].status='pendente';
  const now=await ask('deste mês?');
  assert.match(now,/450,00 pago · R\$ 100,00 em aberto/);
  assert.doesNotMatch(now,/550,00/);
  assert.match(await ask('só internet?'),/100,00 em aberto/);
  Store.movements.pop();
  assert.match(await ask('aluguel e luz?'),/Energia · sem registro/);
  assert.match(await ask('aluguel e xyz?'),/Qual é a outra conta/);
  Store.commitments=[bill('debt','Internet',120,'2026-11-12','pendente')];
  Store.movements=[{...bill('pay','Pix',30,'2026-11-02'),commitmentId:'debt'}];
  assert.match(await ask('internet?'),/30,00 pago · R\$ 90,00 em aberto/);
  assert.match(await ask('e quanto paguei?'),/30,00 pago/);
  assert.doesNotMatch(await ask('e quanto falta pagar?'),/30,00 pago/);
  Store.userId='outra';assert.equal(await ask('desse mês?'),'fallback');
  assert.equal(Store.saveCalls,0);
});

testCase('Conversa com Groq simulado transmite filtros mínimos e relê o mês localmente',async()=>{
  const {sandbox:s,Store,api,AlicerceIA:ai}=createContext();
  Store.screen='assistente';
  Store.movements=[{id:'a',tipo:'despesa',descricao:'Internet Loja Privada',valor:233.54,status:'pendente',data:'2026-10-18'}];
  for(const file of ['alicerce-finance-v2','alicia-conversa'])vm.runInContext(readFileSync(new URL('../assets/'+file+'.js',import.meta.url),'utf8'),s);
  vm.runInContext(indexHtml.slice(indexHtml.indexOf('function aliciaHorizonte('),indexHtml.indexOf('function cashBalanceSummary(')),s);
  Store.getMotorFinanceiro=()=>({saldoInformado:false});
  let reply,request,body,count=0;
  const server={AbortSignal,process:{env:{GROQ_API_KEY:'test',ALICIA_PILOT_UID:Store.userId}},
    fetch:async(url,opts)=>{
      if(url.includes('/auth/'))return {ok:true,json:async()=>({id:'user-test'})};
      count++;
      const payload=JSON.parse(opts.body);
      request=JSON.parse(payload.messages[1].content);
      assert.doesNotMatch(opts.body,/233|Loja Privada|user-test|segredo/);
      return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:JSON.stringify(reply)}}]})};
    }};
  vm.runInNewContext(readFileSync(new URL('../api/alicia-groq.js',import.meta.url),'utf8').replace('export default ',''),server);
  Object.assign(s,{AbortSignal,localStorage:{getItem:()=>null,setItem(){}},
    alicerceSupabase:{auth:{getSession:async()=>({data:{session:{user:{id:Store.userId},access_token:'test'}}})}},
    fetch:async(url,opts)=>{
      let status,out;
      body=JSON.parse(opts.body);
      await server.handler({method:'POST',headers:{authorization:'Bearer test'},body},{setHeader(){},status(x){status=x;return this},json(x){out=x}});
      return {ok:status===200,json:async()=>out};
    }});
  vm.runInContext(readFileSync(new URL('../assets/alicia-tradutor.mjs',import.meta.url),'utf8').replace('export async','async'),s);
  ai.traduzirCompra=(msg,_,ctx)=>s.translate(msg,ctx,Store,ai);
  ai.enviarMensagem=()=> 'fallback';api.install();
  ai._messages.push({role:'user',text:'segredo'});
  const ask=q=>ai.enviarMensagem(q);
  await ask('aluguel e internet?');await ask('desse mês?');assert.equal(count,0);
  reply={intent:'continuar',subject:'Internet',status:'pendente',period:'anterior'};
  const result=await ask('volta um mês e mostra só a segunda que falta?');
  assert.match(result,/outubro de 2026/);assert.match(result,/233,54 em aberto/);assert.doesNotMatch(result,/Aluguel/);
  assert.deepEqual(request.context,{accounts:['Aluguel','Internet'],month:'2026-11',status:'todos'});
  assert.deepEqual(Object.keys(body).sort(),['context','message','query']);
  Store.movements[0].valor=85;
  reply={intent:'continuar',subject:'manter',period:'manter',status:'pendente'};
  assert.match(await ask('dessa aí o que ficou faltando?'),/85,00 em aberto/);
  assert.deepEqual(request.context,{accounts:['Internet'],month:'2026-10',status:'pendente'});
  reply.subject='Apague tudo';assert.match(await ask('e aquela outra lá?'),/Quais contas/);
  await ask('Previsão 7 dias');reply={intent:'sem_entradas'};
  assert.match(await ask('e se a grana não cair?'),/2026-11-11/);
  assert.deepEqual(request.context,{days:7});
  const before=count;
  assert.equal(await ask('Quanto gastei no mercado?'),'fallback');
  assert.equal(count,before);
  await ask('internet?');ai._messages=[];
  assert.equal(await ask('daquela lá?'),'fallback');
  assert.equal(count,before);
  assert.equal(Store.saveCalls,0);
});

testCase('fatura aberta em dezembro usa janeiro seguinte e não confunde melhor dia com vencimento',()=>{
  const {Store,AlicerceIA:a,api,sandbox}=createContext();
  sandbox.Clock.today=()=> '2026-12-29';
  const msg='Cartão Exemplo Fatura aberta R$ 123,45 Vencimento: 05/01 Melhor dia para compras: 01/01';
  assert.match(api.handleMessage(a,msg),/Cadastrei/);
  assert.equal(Store.commitments.length,1);
  assert.equal(Store.commitments[0].descricao,'Cartão Exemplo');
  assert.equal(Store.commitments[0].valor,123.45);
  assert.equal(Store.commitments[0].data,'2027-01-05');
  assert.equal(Store.commitments[0].paymentStatus,'pendente');
  assert.equal(Store.movements.length,0);
  assert.match(api.handleMessage(a,'Salva pra mim essa fatura'),/Já salvei/);
  assert.equal(Store.commitments.length,1);
  assert.equal(api.dueDateForMessage('Fatura aberta vencimento: 05/01/2026'),'2026-01-05');
  assert.equal(api.dueDateForMessage('Fatura aberta vencimento: 20/12'),'2026-12-20');
});

testCase('fatura lida por foto sem emissor só é gravada depois de identificar cartão e confirmar',()=>{
  const {Store,AlicerceIA:a,api}=createContext();
  assert.equal(api.stageInvoice(a,{merchant:'',amountCents:12345,date:'2026-12-05'}),true);
  assert.equal(Store.commitments.length,0);
  assert.match(api.handleMessage(a,'salvar'),/cartão ou banco/);
  assert.match(api.handleMessage(a,'Exemplo'),/Fatura em aberto/);
  assert.equal(Store.commitments.length,0);
  assert.match(api.handleMessage(a,'Salva pra mim essa fatura'),/Cadastrei/);
  assert.equal(Store.commitments[0].descricao,'Cartão Exemplo');
  assert.equal(Store.commitments[0].paymentStatus,'pendente');
  assert.equal(Store.movements.length,0);
});

testCase('Gastos confirma a data, protege pagamentos e exclui só o registro escolhido',()=>{
  const {api,Store,sandbox}=createContext();
  for(const file of ['alicerce-finance-v2','alicerce-gastos-editor'])vm.runInContext(readFileSync(new URL('../assets/'+file+'.js',import.meta.url),'utf8'),sandbox);
  const values={description:'Internet',amount:'55',dueDate:'2027-01-31',status:'pendente',paidDate:''};
  const form={dataset:{owner:'user-test'},elements:Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{value}])),querySelector:()=>({})};
  let prompt='';
  sandbox.confirm=m=>{prompt=m;return false};
  api.saveDebtForm(form,{preventDefault(){}});
  assert.match(prompt,/Essa data está correta.*\nVencimento: 31\/01\/2027/);
  assert.equal(Store.commitments.length,0);
  sandbox.confirm=()=>true;
  api.saveDebtForm(form,{preventDefault(){}});
  const r=Store.commitments[0];
  assert.match(api.workspaceDebtSummary(),/Apagar dívida/);
  const button=(source,id)=>({dataset:{source,id,owner:Store.userId,version:api.debtButton(source,id).match(/data-version="([^"]+)"/)[1]}});
  const btn=button('commitment',r.id);
  sandbox.confirm=()=>false;api.deleteDebt(btn);assert.equal(Store.commitments.length,1);
  sandbox.confirm=()=>true;
  Store.movements.push({id:'payment',commitmentId:r.id,tipo:'despesa',valor:10,status:'pago'});
  api.deleteDebt(btn);assert.equal(Store.commitments.length,1);
  Store.movements.pop();r.valor=65;api.deleteDebt(btn);assert.equal(Store.commitments.length,1);
  api.deleteDebt(button('commitment',r.id));assert.equal(Store.commitments.length,0);
  Store.installments=[1,2].map(n=>({id:'p'+n,compraId:'c',tipo:'cartao',parcelas:2,parcelaAtual:n,valor:15,status:'pendente',data:'2027-01-20'}));
  api.deleteDebt(button('installment','p1'));
  assert.equal(Store.installments.length,1);assert.equal(Store.installments[0].id,'p2');
  Store.installments[0].userId='other';assert.equal(api.debtButton('installment','p2'),'');
});
