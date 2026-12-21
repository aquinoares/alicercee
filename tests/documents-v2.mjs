import assert from 'node:assert/strict';
import fc from 'fast-check';
import '../assets/alicerce-documents-v2.js';
const D=globalThis.AlicerceDocumentsV2;
const bill='NEOENERGIA\nFatura de energia elétrica\nConsumo 200 kWh\nValor total: R$ 145,90\nVencimento: 20/12/2026\nICMS 18,32\n';
assert.deepEqual([D.parse(bill).kind,D.parse(bill).amountCents,D.parse(bill).date],['bill',14590,'2026-12-20']);
assert.equal(D.parse(bill+'Total a pagar: R$ 100,00').amountCents,null);
assert.equal(D.parse('NEOENERGIA\nEnergia elétrica\nVencimento: 20/12/2026\nICMS 18,32').amountCents,null);
assert.equal(D.parse(bill.replace('20/12/2026','31/02/2026')).date,'');
const receipt='SUPERMERCADO EXEMPLO\nDANFE NFC-e\nData da compra: 02/12/2026\nArroz 10,00\nValor total: 100,00\nValor pago: 100,00\nTroco: 5,00';
assert.equal(D.parse(receipt).amountCents,10000);
assert.equal(D.parse(receipt.replace('Valor pago: 100,00','Valor pago: 90,00')).conflict,true);
assert.equal(D.parse('DANFE NFC-e\nProduto X 0,25\nICMS 0,25\nValor total de tributos: 0,25').amountCents,null);
const pix='Comprovante Pix enviado\nTransferência realizada com sucesso\nValor do Pix: R$ 200,00\nData: 02/12/2026\nCPF 123.456.789-00\nDestinatário: Nome teste';
assert.deepEqual([D.parse(pix).kind,D.parse(pix).direction,D.parse(pix).amountCents,D.parse(pix).state],['pix','out',20000,'completed']);
assert.equal(D.parse(pix.replace('realizada com sucesso','agendada')).state,'unconfirmed');
assert.equal(D.parse(pix.replace('enviado','recebido')).direction,'in');
assert.equal(JSON.stringify(D.parse(pix)).includes('123.456'),false);
assert.equal(D.parse('Comprei arroz 10,00'),null);
assert.ok(D.validateReview({amount:10,date:'2026-12-20',status:'pago',description:'Conta'},'2026-12-03'));
assert.equal(D.validateReview({amount:10,date:'2026-12-20',status:'pendente',description:'Conta'},'2026-12-03'),'');
assert.ok(D.validateReview({amount:10,date:'2026-12-01',status:'',description:'Conta'},'2026-12-03'));
fc.assert(fc.property(fc.integer({min:1,max:10000000}),fc.integer({min:1,max:1000000}),(total,tax)=>{
 const fmt=x=>(x/100).toFixed(2).replace('.',',');
 const raw='NEOENERGIA\nEnergia elétrica\nICMS '+fmt(tax)+'\nVencimento: 31/12/2026\nTotal a pagar R$ '+fmt(total);
 const p=D.parse(raw);assert.equal(p.amountCents,total);assert.equal(p.date,'2026-12-31');
 assert.equal(D.parse(raw.replace('Total a pagar R$ ','Tributos R$ ')).amountCents,null);
}),{numRuns:1000,seed:20261208});
console.log('Documents V2: 1000 generated labeled-amount cases and Brazilian document fixtures passed.');
const headerPix='Comprovante de Pix\nR$ 19,90\nO Realizado em 07/05/2026 às 12:00:00';
const parsedHeader=D.parse(headerPix);
assert.deepEqual([parsedHeader.amountCents,parsedHeader.date,parsedHeader.state,parsedHeader.direction],[1990,'2026-05-07','completed','unknown']);
assert.equal(D.parse(headerPix+'\nValor do Pix: R$ 15,00').conflict,true);
const roles=headerPix+'\nDe\nAna Souza\nPara\nBeto Dias\nIdentificador: Barbearia';
assert.deepEqual([D.parse(roles,'Ana').direction,D.parse(roles,'Ana Souza').subcategory,D.parse(roles,'Beto').direction],['out','barbearia','in']);
assert.equal(D.parse(roles.replace('Beto Dias','Ana Dias'),'Ana').direction,'unknown');
assert.equal(D.parse(roles,'José').direction,'unknown');
assert.equal(D.parse(roles.replace('Comprovante de Pix','Pix recebido\nComprovante de Pix'),'Ana').direction,'unknown');
const spaced=D.parse('NFC - e\nPADARIA CENTRAL\nEmissão 05 / 12 / 2026\nTOTAL\nR$ 22, 50');
assert.deepEqual([spaced.amountCents,spaced.date,spaced.category,spaced.subcategory],[2250,'2026-12-05','comida','padaria']);
assert.equal(D.parse('DANFE NFC-e\nVLR. TOTAL 139,90').amountCents,13990);
assert.equal(D.parse('DANFE NFC-e\nTOTAL DE TRIBUTOS 15,90\nSubtotal 18,00').amountCents,null);
assert.equal(D.parse('DANFE NFC-e\nTOTAL 28,00\nTOTAL 25,00').amountCents,null);

/* Regression fixtures are synthetic; no real receipt, account identifier or name is committed. */
const artifactPix='Comprovante de Pix\nR$ 63,40\n@ Realizado em 09/12/2026 às 13:45:10\nPix enviado';
const repaired=D.parse(artifactPix);
assert.deepEqual([repaired.kind,repaired.amountCents,repaired.date,repaired.state,repaired.direction,repaired.method],['pix',6340,'2026-12-09','completed','out','pix']);
assert.equal(D.parse(artifactPix.replace('09/12/2026','09 / 12 / 2026')).date,'2026-12-09');
assert.equal(D.parse(artifactPix.replace('em 09','em\n09')).date,'2026-12-09');
assert.equal(D.parse(artifactPix+'\nData do Pix: 10/12/2026').date,'');
assert.equal(D.parse(artifactPix.replace('Realizado em','Não realizado em')).state,'unconfirmed');

const debit='COMPROVANTE DE VENDA\nVIA CLIENTE\nCARTÃO DE DÉBITO\nEstabelecimento: PADARIA EXEMPLO\nValor: R$ 42,90\nData: 21/12/2026\nTransação aprovada';
const parsedDebit=D.parse(debit);
assert.deepEqual([parsedDebit.kind,parsedDebit.amountCents,parsedDebit.date,parsedDebit.merchant,parsedDebit.category,parsedDebit.subcategory,parsedDebit.method,parsedDebit.state,parsedDebit.direction],['debit',4290,'2026-12-21','PADARIA EXEMPLO','comida','padaria','debito','completed','out']);
assert.equal(D.parse(debit.replace('aprovada','recusada')).state,'unconfirmed');
assert.equal(D.parse(debit.replace('aprovada','não autorizada')).state,'unconfirmed');
assert.equal(D.parse(debit.replace('DÉBITO','CRÉDITO')),null);
assert.equal(D.parse(debit+'\nValor total: R$ 10,00').conflict,true);
assert.equal(D.parse(debit.replace('21/12/2026','31/02/2026')).date,'');
assert.equal(D.parse(debit.replace('Estabelecimento: PADARIA EXEMPLO','Estabelecimento: CPF 000.000.000-00')).merchant,'');
const paidReceipt=D.parse('DANFE NFC-e\nPADARIA EXEMPLO\nData da compra: 21/12/2026\nValor total: R$ 42,90\nValor pago: R$ 42,90\nCartão de débito');
assert.equal(paidReceipt.kind,'receipt');
assert.equal(paidReceipt.method,'debito');
assert.equal(paidReceipt.state,'completed');
assert.equal(D.parse('DANFE NFC-e\nCartão de débito\nValor total: R$ 42,90').state,'unknown');
console.log('Regressions: receipt date glyph, wrapped timestamps, explicit debit, ambiguous or declined payments, and conflicting totals passed.');

import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
function extractFunction(start,end){
  const a=html.indexOf(start),b=html.indexOf(end,a);
  assert.ok(a>=0&&b>a);
  return html.slice(a,b);
}
const ctx={
 Store:{userId:'test',settings:{displayName:''},movements:[],_uid:()=> 'test-token',addMovement(m){this.movements.push(m);return {...m,id:'saved'};}},
 AlicerceIA:{_validarQRNfce:()=>null,_messages:[]},document:{querySelector:()=>null,getElementById:()=>null},
 Clock:{today:()=> '2026-12-21'},render(){},fmtMoney:n=>'R$ '+n.toFixed(2),fmtDate:d=>d,
 esc:s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;'),
 alicerClassificationPairIsValid:(c,s)=>c==='comida'&&s==='padaria'||c==='outros'&&s==='nao_identificado',
 ALICERCE_CATEGORIES:{comida:{subs:['padaria']},outros:{subs:['nao_identificado']}},
 Interpreter:{catDisplay:c=>c,subDisplay:s=>s},
 alicerceDocumentoOCRSuspeito:()=>false,showToast(){},go(){}
};
ctx.window=ctx;ctx.AlicerceDocumentsV2=D;ctx.AlicerceFinanceV2={date:d=>/^\d{4}-\d{2}-\d{2}$/.test(d)?d:''};
vm.createContext(ctx);
vm.runInContext(extractFunction('AlicerceIA._mostrarDocumentoV2=function','AlicerceIA._mostrarLeituraDocumento=function'),ctx);
vm.runInContext(extractFunction('AlicerceIA.confirmacaoDireta=function','AlicerceIA.rotuloDocumento=function'),ctx);
vm.runInContext(extractFunction('AlicerceIA.salvarDocumentoV2=function','AlicerceIA._responderOcrIndeterminado=function'),ctx);
const A=ctx.AlicerceIA;
assert.equal(A._mostrarDocumentoV2(debit,''),true);
assert.equal(A._documentDraftV2.kind,'debit');
assert.equal(A._documentDraftV2.paymentSuggested,true);
let review=A.renderDocumentoV2();
assert.match(review,/Data do pagamento/);
assert.match(review,/Confirmo que o pagamento foi concluído/);
assert.doesNotMatch(review,/id="ocr-v2-paid-date"/);
assert.match(review,/42.90/);
const fields={'ocr-v2-amount':{value:'42.90'},'ocr-v2-date':{value:'2026-12-21'},'ocr-v2-description':{value:'Padaria exemplo'},'ocr-v2-merchant':{value:'Padaria exemplo'},'ocr-v2-category':{value:'comida'},'ocr-v2-subcategory':{value:'padaria'},'ocr-v2-confirm':{checked:false}};
ctx.document.getElementById=id=>fields[id]||null;
A.salvarDocumentoV2({disabled:false});
assert.equal(ctx.Store.movements.length,0);
fields['ocr-v2-confirm'].checked=true;
A.salvarDocumentoV2({disabled:false});
assert.equal(ctx.Store.movements.length,1);
assert.equal(ctx.Store.movements[0].forma,'debito');
assert.equal(ctx.Store.movements[0].status,'pago');
assert.equal(ctx.Store.movements[0].dataPagamento,'2026-12-21');
assert.equal(ctx.Store.movements[0].paymentStatus,'pago');
assert.equal(A._mostrarDocumentoV2(artifactPix.replace('Pix enviado','Pix recebido'),''),true);
assert.equal(A._documentDraftV2,null);
assert.equal(A._mostrarDocumentoV2(debit.replace('aprovada','recusada'),''),true);
assert.equal(A._documentDraftV2,null);
assert.equal(A._mostrarDocumentoV2(artifactPix.replace('Pix enviado',''),''),true);
assert.equal(A._documentDraftV2.kind,'pix');
assert.equal(A._documentDraftV2.proofDirection,'unknown');
assert.equal(ctx.Store.movements.length,1);
console.log('Document review: real save path requires confirmation, creates one paid debit movement, and never saves incoming/declined proofs.');

const unknownDebit=debit.replace('Estabelecimento: PADARIA EXEMPLO','Estabelecimento: LOJA EXEMPLO');
assert.equal(A._mostrarDocumentoV2(unknownDebit,''),true);
review=A.renderDocumentoV2();
assert.match(review,/Categoria a revisar/);
assert.match(review,/value="outros" selected/);
assert.match(review,/value="nao_identificado" selected/);
fields['ocr-v2-amount'].value='44.90';
fields['ocr-v2-category'].value='outros';
fields['ocr-v2-subcategory'].value='nao_identificado';
A.salvarDocumentoV2({disabled:false});
assert.equal(ctx.Store.movements.length,2);
assert.equal(ctx.Store.movements[1].classificationConfirmed,false);
assert.equal(ctx.Store.movements[1].categoria,'outros');
console.log('A recognized paid document with an unknown category remains saveable, explicitly marked for later classification.');

/* Wallet-specific synthetic fixtures; no real transaction or image is stored. */
const wallet='R$ 7.25\nMP * COPIA EXEMPLO, Cidade, PE\n12/19/26, 12:21PM\nEstado: Aprovado\nBanco Mastercard Débito\nTotal R$ 7.25\nMapa\nEntre em contato com o banco';
const w=D.parse(wallet);
assert.deepEqual([w.kind,w.amountCents,w.date,w.time,w.merchant,w.direction,w.state,w.method],['debit',725,'2026-12-19','12:21','MP * COPIA EXEMPLO','out','completed','debito']);
assert.equal(D.parse(wallet.replace('Total R$','Total\nR$')).amountCents,725);
assert.equal(D.parse(wallet.replace('R$ 7.25\n','').replace('Banco Mastercard','tau Mastercard')).amountCents,725);
assert.equal(D.parse(wallet.replace('R$ 7.25\n','RS 7.25\n')).amountCents,725);
assert.equal(D.parse(wallet.replaceAll('7.25','1,234.56')).amountCents,123456);
assert.equal(D.parse(wallet.replaceAll('7.25','1.234,56')).amountCents,123456);
assert.equal(D.parse(wallet.replace('12/19/26, 12:21PM','19/12/2026, 12:21')).date,'2026-12-19');
assert.equal(D.parse(wallet.replace('12/19/26, 12:21PM','11/12/26, 12:21')).date,'');
assert.equal(D.parse(wallet.replace('12/19/26','02/31/26')).date,'');
assert.equal(D.parse(wallet.replace('12:21PM','12:21AM')).time,'00:21');
assert.equal(D.parse(wallet.replace('Total R$ 7.25','Total R$ 8.25')).conflict,true);
assert.equal(D.parse(wallet.replace('Total R$ 7.25','Total R$ 7.25\nTotal R$ 8.25')).amountCents,null);
assert.equal(D.parse(wallet.replace('Aprovado','Não aprovado')).state,'unconfirmed');
assert.equal(D.parse(wallet.replace('Aprovado','Estornado')).state,'unconfirmed');
assert.equal(D.parse(wallet.replace('Débito','Crédito')),null);
assert.equal(A._mostrarDocumentoV2(wallet,''),true);
assert.equal(A._documentDraftV2.amountCents,725);
assert.equal(A._documentDraftV2.date,'2026-12-19');
assert.equal(A._documentDraftV2.merchant,'MP * COPIA EXEMPLO');
assert.match(A.renderDocumentoV2(),/7.25/);
fields['ocr-v2-amount'].value='7.25';
fields['ocr-v2-date'].value=A._documentDraftV2.date;
fields['ocr-v2-description'].value=A._documentDraftV2.merchant;
fields['ocr-v2-merchant'].value=A._documentDraftV2.merchant;
fields['ocr-v2-confirm'].checked=false;
A.salvarDocumentoV2({disabled:false});
assert.equal(ctx.Store.movements.length,2);
fields['ocr-v2-confirm'].checked=true;
A.salvarDocumentoV2({disabled:false});
assert.equal(ctx.Store.movements.length,3);
const savedWallet=ctx.Store.movements.at(-1);
assert.equal(savedWallet.forma,'debito');
assert.equal(savedWallet.status,'pago');
assert.equal(savedWallet.dataPagamento,'2026-12-19');
assert.equal(savedWallet.classificationConfirmed,false);
assert.equal(A._mostrarDocumentoV2(wallet.replace('Aprovado','Recusado'),''),true);
assert.equal(A._documentDraftV2,null);
assert.equal(ctx.Store.movements.length,3);
console.log('Wallet OCR format and review: correct cents, locale date, merchant, payment status, safe confirmation and refusal cases passed.');
