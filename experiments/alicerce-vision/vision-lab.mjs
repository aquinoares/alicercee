import {analyze,dispose} from './vision-engine.mjs';
const input=document.querySelector('#file'),status=document.querySelector('#status'),output=document.querySelector('#output'),clear=document.querySelector('#clear');
const money=cents=>Number.isInteger(cents)?(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'Não confirmado';
let running=false;
input.addEventListener('change',async()=>{
 if(running||!input.files?.length)return;
 running=true;input.disabled=true;clear.disabled=true;output.replaceChildren();status.textContent='Iniciando…';delete window.__visionResult;delete window.__visionError;
 try{
  const r=await analyze(input.files[0],t=>status.textContent=t,{advanced:document.querySelector('#advanced').checked,unwarp:true,compareGeometry:document.querySelector('#compare').checked});
  // Test hook exposes only the result of this local read; no storage or upload.
  window.__visionResult=r;
  const title=document.createElement('h2');title.textContent=r.reading.status==='prices-reconciled'?'Valores conciliados':'Dados a conferir';output.append(title);
  const p=document.createElement('p');p.textContent='QR: '+money(r.amountCents)+(r.date?' · '+r.date.split('-').reverse().join('/'):'')+' · '+r.passes+' regiões';output.append(p);
  const tech=document.createElement('small');tech.textContent='Imagem: '+r.method+' · Scanic: '+r.alternateStatus.scanic+' · UVDoc: '+r.alternateStatus.uvdoc+' · Ocrs: '+r.alternateStatus.ocrs;output.append(tech);
  const note=document.createElement('p');note.className='warning';note.textContent='Descrições são sugestões de OCR. Quantidades conciliadas passaram pela conferência aritmética. Sugestões e campos pendentes precisam de revisão. Códigos passam pelo dígito verificador. Nenhum gasto é salvo.';output.append(note);
  if(r.reading.detailStatus){const d=document.createElement('p');d.textContent=(r.reading.codesRead||0)+' códigos lidos · '+(r.reading.quantitiesReconciled||0)+' quantidades conciliadas · '+(r.reading.descriptionsRead||0)+' descrições refinadas';output.append(d);if(r.reading.detailStatus!=='completed'){const w=document.createElement('small');w.textContent='Leitura detalhada '+(r.reading.detailStatus==='partial'?'parcial':'indisponível para esta nota')+'. Os valores da primeira leitura foram preservados.';output.append(w);}}
  for(const line of r.reading.rows){
   const row=document.createElement('div');row.className='receipt-row';
   const left=document.createElement('div'),main=document.createElement('strong'),hint=document.createElement('small');
   main.textContent='Item '+String(line.number).padStart(2,'0');hint.textContent=line.labelHint||'Descrição não confirmada';left.append(main,hint);
   const details=document.createElement('small');details.textContent=[line.code?'GTIN '+line.code:'Código a conferir',line.quantity!==null?line.quantity.toLocaleString('pt-BR')+' '+line.unit+' × '+money(line.unitPriceCents):line.quantityHint?'Qtd. sugerida: '+line.quantityHint.quantity.toLocaleString('pt-BR')+' '+line.quantityHint.unit+' (conferir)':'Qtd. a conferir'].join(' · ');left.append(details);
   if(line.auxiliaryHints){const h=document.createElement('small');h.textContent='Ocrs (conferir): '+Object.entries(line.auxiliaryHints).map(([k,v])=>k+': '+v).join(' · ');left.append(h);}
   const amount=document.createElement('b');amount.textContent=money(line.amountCents);row.append(left,amount);output.append(row);
  }
  status.textContent='Leitura concluída · '+(r.elapsedMs/1000).toFixed(1)+' s · '+r.regions+' regiões detectadas';
 }catch(e){status.textContent='Leitura indisponível: '+e.message;window.__visionError=e.message;}
 finally{running=false;input.disabled=false;clear.disabled=false;input.value='';}
});
clear.addEventListener('click',()=>{output.replaceChildren();delete window.__visionResult;delete window.__visionError;status.textContent='Selecione um comprovante.';dispose();});
