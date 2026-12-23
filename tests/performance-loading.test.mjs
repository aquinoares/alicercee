import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const extract=(a,b)=>{
  const start=source.indexOf(a),end=source.indexOf(b,start+1);
  assert.ok(start>=0&&end>start);
  return source.slice(start,end);
};
function renderers(hour,preferences={}){
  const FixedDate=class extends Date {constructor(...args){super(...(args.length?args:[2026,11,22,hour,0,0]));}};
  const context=vm.createContext({
    Date:FixedDate,window:{matchMedia:()=>({matches:!!preferences.reducedMotion}),navigator:{connection:{saveData:!!preferences.saveData}}},
    aliciaOrb:()=>'<i>orb</i>',icon:()=>''
  });
  vm.runInContext(extract('function alicerceSplashVideo(','function alicerceSplashEntrar(')+
    extract('function renderPasswordRecovery(){','async function alicerceSalvarNovaSenha(')+
    extract('function renderLogin(){','async function doLogin('),context);
  return context;
}
const videos=html=>[...html.matchAll(/<source src="(videos\/[^"]+\.mp4)"/g)].map(m=>m[1]);
test('login e recuperação carregam um único vídeo do período',()=>{
  for(const [hour,period] of [[0,'noite'],[4,'noite'],[5,'manha'],[11,'manha'],[12,'tarde'],[17,'tarde'],[18,'noite'],[23,'noite']]){
    const c=renderers(hour);
    const login=c.renderLogin();
    assert.deepEqual(videos(login),['videos/'+period+'.mp4']);
    assert.equal([...login.matchAll(/<video\b/g)].length,1);
    assert.match(login,/id="livingSplash"/);assert.match(login,/id="calGlassBtn"/);
    assert.match(login,/id="login-email"/);assert.match(login,/id="login-pass"/);
    assert.match(login,/id="forgotBtn"/);assert.match(login,/id="signupBtn"/);
    const recovery=c.renderPasswordRecovery();
    assert.deepEqual(videos(recovery),['videos/'+period+'.mp4']);
    assert.match(recovery,/id="alicerce-recovery-password"/);
  }
});
test('redução de movimento e economia de dados mantêm o formulário sem vídeo',()=>{
  for(const preferences of [{reducedMotion:true},{saveData:true}]){
    const c=renderers(15,preferences);
    assert.deepEqual(videos(c.renderLogin()),[]);
    assert.deepEqual(videos(c.renderPasswordRecovery()),[]);
    assert.match(c.renderLogin(),/id="login-email"/);
    assert.match(c.renderPasswordRecovery(),/id="alicerce-recovery-confirm"/);
  }
});
test('leitor visual permanece sob demanda e libera worker; não há observador de limpeza global',()=>{
  const photo=extract('AlicerceIA.processarFoto=','function renderConferenciaEdicao');
  assert.match(photo,/await import\('\/vision-lab\/assets\/vision-engine\.js\?v=[^']+'\)/);
  assert.match(photo,/finally\{engine\?\.dispose\?\.\(\);\}/);
  assert.doesNotMatch(source,/<script id="alicerce-gastos-limpos-v1"/);
  assert.doesNotMatch(source,/__alicerceGastosLimposV1/);
});
