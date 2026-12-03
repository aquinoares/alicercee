import assert from 'node:assert/strict';
import { createWorker } from 'tesseract.js';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
// Synthetic, non-personal image. Exercise actual Portuguese OCR, not only text fixtures.
const glyphs={
'1':['00100','01100','00100','00100','00100','00100','01110'],
'2':['01110','10001','00001','00010','00100','01000','11111'],
'3':['11110','00001','00001','01110','00001','00001','11110'],
'4':['00010','00110','01010','10010','11111','00010','00010'],
'5':['11111','10000','10000','11110','00001','00001','11110']
};
const scale=12, margin=36, text='12345',width=margin*2+text.length*6*scale,height=margin*2+7*scale;
const stride=Math.ceil(width*3/4)*4,buf=Buffer.alloc(54+stride*height,255);
buf.fill(0,0,54);buf.write('BM',0);buf.writeUInt32LE(buf.length,2);buf.writeUInt32LE(54,10);
buf.writeUInt32LE(40,14);buf.writeInt32LE(width,18);buf.writeInt32LE(height,22);
buf.writeUInt16LE(1,26);buf.writeUInt16LE(24,28);buf.writeUInt32LE(stride*height,34);
for(let i=0;i<text.length;i++)for(let y=0;y<7;y++)for(let x=0;x<5;x++)if(glyphs[text[i]][y][x]==='1'){
  for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++){
    const px=margin+i*6*scale+x*scale+dx,py=margin+y*scale+dy,off=54+(height-1-py)*stride+px*3;
    buf[off]=buf[off+1]=buf[off+2]=0;
  }
}
const langPath=resolve('assets/vendor/ocr/lang');
assert.ok(existsSync(resolve(langPath,'por.traineddata.gz')));
const worker=await createWorker('por',1,{langPath,cacheMethod:'none'});
try{
  await worker.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:'0123456789'});
  const result=await worker.recognize(buf);
  const read=String(result.data.text||'').replace(/\D/g,'');
  assert.ok(read.length>=3,'Synthetic OCR should recognize at least three digits');
  assert.ok(Number.isFinite(result.data.confidence));
  console.log('Tesseract 7 Portuguese: real engine initialized and synthetic image recognized ('+read.length+' digits).');
}finally{await worker.terminate();}
