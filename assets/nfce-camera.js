// Keep the preview local. Only a validated SP fiscal link can trigger a lookup.
window.AlicerceCamera = (()=>{
  let stop = null;
  function open({owner,read,submit,fallback}){
    if(stop)return;
    const dialog=document.createElement('dialog');
    dialog.id='nfce-camera';
    dialog.innerHTML=`<video muted playsinline autoplay></video>
      <header><strong>Alícia</strong><button type="button" aria-label="Fechar câmera">×</button></header>
      <div aria-hidden="true"></div>
      <footer><p role="status">Abrindo a câmera…</p>
      <button type="button" disabled aria-label="Fotografar documento"></button></footer>`;
    document.body.append(dialog);
    const video=dialog.querySelector('video'),status=dialog.querySelector('p');
    const shutter=dialog.querySelector('footer button');
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
    let stream,timer,busy=false,reader;
    const authorized=()=>String(Store.userId)===owner&&Store.screen==='assistente'&&!document.hidden;
    function close(){
      if(stop!==close)return;
      stop=null;
      clearTimeout(timer);
      clearInterval(guard);
      document.removeEventListener('visibilitychange',check);
      window.removeEventListener('pagehide',close);
      stream?.getTracks().forEach(track=>track.stop());
      video.srcObject=null;
      dialog.close();
      dialog.remove();
    }
    function check(){if(!authorized())close()}
    stop=close;
    const guard=setInterval(check,400);
    document.addEventListener('visibilitychange',check);
    window.addEventListener('pagehide',close);
    dialog.oncancel=close;
    dialog.querySelector('header button').onclick=close;
    dialog.showModal();
    function fail(){
      if(stop!==close)return;
      close();
      if(authorized())fallback();
    }
    function capture(url){
      if(busy||stop!==close||!authorized()||!video.videoWidth)return;
      busy=true;
      clearTimeout(timer);
      shutter.disabled=true;
      status.textContent=url?'QR Code identificado':'Lendo documento…';
      try{
        canvas.width=video.videoWidth;
        canvas.height=video.videoHeight;
        ctx.drawImage(video,0,0);
        canvas.toBlob(blob=>{
          if(stop!==close)return;
          if(!blob)return fail();
          close();
          if(authorized())submit(blob,url);
        },'image/jpeg',0.94);
      }catch{fail()}
    }
    shutter.onclick=()=>capture('');
    function scan(){
      if(stop!==close||busy||!authorized())return;
      if(reader&&video.readyState>=2){
        try{
          const w=video.videoWidth,h=video.videoHeight,side=Math.min(w,h);
          canvas.width=canvas.height=Math.min(800,side);
          ctx.drawImage(video,(w-side)/2,(h-side)/2,side,side,0,0,canvas.width,canvas.height);
          const frame=ctx.getImageData(0,0,canvas.width,canvas.height);
          const qr=reader(frame.data,frame.width,frame.height,{inversionAttempts:'dontInvert'});
          const fiscal=window.AlicerceNfceSP.link(qr?.data);
          if(fiscal)return capture(fiscal.url);
        }catch{reader=null;status.textContent='Toque para fotografar a nota.'}
      }
      timer=setTimeout(scan,240);
    }
    async function start(){
      try{
        const media=await navigator.mediaDevices.getUserMedia({audio:false,video:{
          facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});
        if(stop!==close||!authorized()){
          media.getTracks().forEach(t=>t.stop());
          return close();
        }
        stream=media;
        stream.getVideoTracks()[0].onended=close;
        video.srcObject=media;
        video.muted=true;
        await video.play();
        if(stop!==close)return;
        shutter.disabled=false;
        status.textContent='Centralize o QR Code ou toque para fotografar.';
        reader=await read().catch(()=>null);
        if(!reader)status.textContent='Toque para fotografar a nota.';
        scan();
      }catch{fail()}
    }
    start();
  }
  return {open,close:()=>stop?.()};
})();
