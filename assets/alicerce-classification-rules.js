/* Alicerce classification rules — local, inspired by Actual Budget's conditions/actions and learning.
 * Reference: https://github.com/actualbudget/actual/tree/master/packages/loot-core/src/server/rules
 * Original implementation; no upstream server runtime or external API required.
 */
(function(root){
  'use strict';
  const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const generic=new Set(['','outros','compra','compra no debito','pagamento pix','gasto','despesa','produto','pagamento','pix','cartao','mercado','diversos','servico']);
  const city=/^[\p{L}][\p{L} .’'-]{1,59}\s*(?:,|\s+-)\s*(?:AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|SC|SP|SE|TO)$/iu;
  const location=v=>city.test(String(v||'').trim())||!!root.AlicerceDocumentsV2?.splitLocation?.(v)?.location;
  const key=(merchant,item)=>'v2:'+JSON.stringify([merchant,item]);
  function learn(memory,merchant,item,category,subcategory,valid,normalizeMerchant=norm){
    if(location(merchant)||location(item)||root.AlicerceGastosEditor?.ambiguousBankDescriptor?.(merchant)||root.AlicerceGastosEditor?.mixedPurpose?.(item))return null;
    merchant=normalizeMerchant(merchant);item=norm(item);
    if(!merchant||/^(?:mp|mercado pago|pagseguro|pagbank|sumup|sum up|stone|ton|picpay|cielo|rede|ifd|google|apple com bill)$/.test(merchant)||generic.has(item)||merchant.length>100||item.length>120||category==='outros'||!valid(category,subcategory))return null;
    const k=key(merchant,item),prior=Object.hasOwn(memory||{},k)?memory[k]:null;
    return {key:k,rule:{version:2,conditions:[{field:'merchant',op:'is',value:merchant},{field:'item',op:'is',value:item}],actions:[{field:'category',value:category},{field:'subcategory',value:subcategory}],confirmed:true,category,subcategory,confirmations:Math.min(10000,prior&&prior.category===category&&prior.subcategory===subcategory?(Number(prior.confirmations)||0)+1:1)}};
  }
  function suggest(memory,merchant,item,valid,normalizeMerchant=norm){
    if(location(merchant)||location(item)||root.AlicerceGastosEditor?.ambiguousBankDescriptor?.(merchant)||root.AlicerceGastosEditor?.mixedPurpose?.(item))return null;
    merchant=normalizeMerchant(merchant);item=norm(item);
    if(!merchant||/^(?:mp|mercado pago|pagseguro|pagbank|sumup|sum up|stone|ton|picpay|cielo|rede|ifd|google|apple com bill)$/.test(merchant)||generic.has(item)||merchant.length>100||item.length>120)return null;
    const k=key(merchant,item),r=Object.hasOwn(memory||{},k)?memory[k]:null;
    if(!r||r.version!==2||r.confirmed!==true||r.category==='outros'||!valid(r.category,r.subcategory)||!Array.isArray(r.conditions)||r.conditions.length!==2)return null;
    const fields={merchant,item};
    if(!r.conditions.every(c=>c.op==='is'&&Object.hasOwn(fields,c.field)&&fields[c.field]===c.value))return null;
    return {categoria:r.category,subcategoria:r.subcategory,source:'confirmed-rule',scope:'merchant_item',confirmations:r.confirmations||1};
  }
  function history(store,merchant,item,valid,normalizeMerchant=norm){
    if(location(merchant)||location(item)||root.AlicerceGastosEditor?.ambiguousBankDescriptor?.(merchant)||root.AlicerceGastosEditor?.mixedPurpose?.(item))return null;
    merchant=normalizeMerchant(merchant);item=norm(item);
    if(!store||!store.userId||!merchant||generic.has(item))return null;
    const counts=new Map(),seen=new Set();
    for(const r of (store.movements||[])){
      if(!r||r.userId&&String(r.userId)!==String(store.userId)||r.tipo!=='despesa'||r.reconciliationV2||r.loanId||r.installmentId||r.commitmentId||r.obligationMovementId||r.status==='cancelado'||r.status==='excluido'||!r.id||seen.has(String(r.id)))continue;
      seen.add(String(r.id));
      if(r.classificationConfirmed!==true||r.categoria==='outros'||r.source==='ocr-v2'&&r.classificationSource!=='user-confirmed'&&!r.classificationReviewKey||location(r.estabelecimento||r.local)||location(r.descricao)||normalizeMerchant(r.estabelecimento||r.local)!==merchant||norm(r.descricao)!==item||!valid(r.categoria,r.subcategoria))continue;
      const k=JSON.stringify([r.categoria,r.subcategoria]);counts.set(k,(counts.get(k)||0)+1);
    }
    if(counts.size!==1)return null;
    const [[pair,n]]=counts;if(n<3)return null;
    const [categoria,subcategoria]=JSON.parse(pair);
    return {categoria,subcategoria,source:'consistent-history',confirmations:n};
  }
  root.AlicerceRulesV2=Object.freeze({version:2,learn,suggest,history});
})(typeof window!=='undefined'?window:globalThis);

