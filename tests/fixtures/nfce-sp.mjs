// Synthetic identifiers. Amounts exercise repeated products and variable weights.
const base='3526121234567800019965001000000001100000000';
const rest=[...base].reverse().reduce((sum,n,i)=>sum+n*(2+i%8),0)%11;
export const key=base+(rest<2?0:11-rest);
export const url='https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p='+key+'|3|1';
const lines=[
  ...Array(4).fill(['MAC INSTANT LAMEN','1','UN','2,29','2,29']),
  ['BISC LEITE','1','UN','5,98','5,98'],['PAO DE FORMA','1','UN','6,99','6,99'],
  ['HORTIFRUTI ABACATE KG','1,07','KG','7,990654','8,55'],
  ['HORTIFRUTI BANANA KG','1,115','KG','5,991031','6,68'],
  ['BISC QUEIJO','1','UN','2,19','2,19'],...Array(2).fill(['BISC PIZZA','1','UN','2,19','2,19'])
];
export const text='SUPERMERCADO TESTE\nCNPJ: 12.345.678/0001-99\n'+lines.map(([n,q,u,p,t],i)=>
  n+' (Código: '+i+' )\nQtde.:'+q+' UN: '+u+'0001 Vl. Unit.: '+p+' Vl. Total '+t
).join('\n')+'\nQtd. total de itens: 11\nValor a pagar R$: 43,93\nEmissão: 12/12/2026 12:30\nChave de acesso\n'+key.match(/.{4}/g).join(' ');
