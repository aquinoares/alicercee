/* Fonte única de categorias financeiras. Projeções nunca alteram registros. */
(function(root){
  'use strict';
const categories = {
  moradia: {
    name: 'Moradia',
    subs: ['aluguel','energia','agua','gas','internet','telefone','condominio','iptu','manutencao','moveis','eletrodomesticos','decoracao','limpeza','outros']
  },
  comida: {
    name: 'Alimentação',
    subs: ['mercado','feira','padaria','restaurante','lanchonete','bar','delivery','fast_food','bebidas','doces','outros']
  },
  transporte: {
    name: 'Transporte',
    subs: ['combustivel','uber','99','taxi','mototaxi','onibus','metro','estacionamento','pedagio','manutencao','seguro','ipva','multas','moto','carro','outros']
  },
  saude: {
    name: 'Saúde',
    subs: ['farmacia','medicamentos','consultas','exames','dentista','oculos','plano_saude','terapias','hospital','outros']
  },
  beleza: {
    name: 'Beleza e cuidados',
    subs: ['cabelo','unhas','cilios','sobrancelhas','maquiagem','cosmeticos','estetica','depilacao','barbearia','perfume','outros']
  },
  vestuario: {
    name: 'Vestuário',
    subs: ['roupas','calcados','acessorios','bolsas','joias','relogios','roupa_intima','roupa_infantil','outros']
  },
  /* Categoria financeira histórica: motivo/finalidade da compra, não cadastro de pessoas. Manter. */
  familia: {
    name: 'Família',
    subs: ['filhos','esposa_marido','pais','irmaos','ajuda_familiar','presentes','mesada','pensao','outros']
  },
  educacao: {
    name: 'Educação',
    subs: ['escola','faculdade','curso','material_escolar','livros','uniforme','mensalidade','cursos_online','outros']
  },
  lazer: {
    name: 'Lazer',
    subs: ['streaming','cinema','shows','viagens','passeios','jogos','games','hobbies','eventos','outros']
  },
  apostas: {
    name: 'Apostas',
    subs: ['apostas_esportivas','cassino','jogos_online','loticas','loterias','outros']
  },
  servicos: {
    name: 'Serviços',
    subs: ['eletricista','encanador','pedreiro','mecanico','faxina','manutencao','assistencia_tecnica','entregas','impressao_copias','assinaturas_digitais','outros']
  },
  eletronicos: {
    name: 'Eletrônicos',
    subs: ['celular','computador','notebook','tablet','televisao','fones','acessorios','consoles','outros']
  },
  trabalho: {
    name: 'Trabalho',
    subs: ['transporte','alimentacao','uniforme','equipamentos','cursos','ferramentas','software_assinaturas','outros']
  },
  financeiro: {
    name: 'Financeiro',
    subs: ['juros','tarifas_bancarias','anuidade','iof','emprestimo','financiamento','seguro','outros']
  },
  dividas: {
    name: 'Dívidas e compromissos',
    subs: ['cartao_credito','parcela','emprestimo','financiamento','acordo','conta_atrasada','outros']
  },
  presentes: {
    name: 'Presentes',
    subs: ['aniversario','casamento','natal','dia_dos_pais','dia_das_maes','namorado','filho','outros']
  },
  animais: {
    name: 'Animais',
    subs: ['racao','veterinario','medicamentos','banho_tosa','acessorios','outros']
  },
  casa_dia_a_dia: {
    name: 'Casa e dia a dia',
    subs: ['produtos_limpeza','utensilios','cozinha','cama','mesa','banho','ferramentas','outros']
  },
  viagens: {
    name: 'Viagens',
    subs: ['passagem','hospedagem','alimentacao','transporte','passeios','compras','seguro_viagem','outros']
  },
  outros: {
    name: 'Outros',
    subs: ['nao_identificado']
  }
};
  for(const key of Object.keys(categories)){
    Object.freeze(categories[key].subs);
    Object.freeze(categories[key]);
  }
  Object.freeze(categories);
  function validPair(category,subcategory){
    return typeof category==='string'&&typeof subcategory==='string'&&Object.hasOwn(categories,category)&&categories[category].subs.includes(subcategory);
  }
  const isKnownCategory=category=>typeof category==='string'&&Object.hasOwn(categories,category);
  function resolve(category,subcategory){
    if(validPair(category,subcategory))return {category,subcategory,needsReview:category==='outros',reason:category==='outros'?'unclassified':'valid'};
    // Explicit historical aliases used by earlier financial analyses.
    const canonicalCategory=category==='alimentacao'?'comida':category;
    const canonicalSub=canonicalCategory==='comida'&&subcategory==='lanche'?'lanchonete':subcategory;
    if(validPair(canonicalCategory,canonicalSub))return {category:canonicalCategory,subcategory:canonicalSub,needsReview:true,reason:'legacy_alias'};
    // Do not guess an incompatible subcategory. A category-only record can still be grouped in its recorded category.
    if(isKnownCategory(canonicalCategory)&&canonicalCategory!=='outros'&&(subcategory==null||subcategory===''||subcategory==='outros'))
      return {category:canonicalCategory,subcategory:'outros',needsReview:true,reason:'missing_subcategory'};
    return {category:'outros',subcategory:'nao_identificado',needsReview:true,reason:'invalid_pair'};
  }
  root.AlicerceCategoryCatalog=Object.freeze({categories,validPair,resolve});
})(typeof window!=='undefined'?window:globalThis);
