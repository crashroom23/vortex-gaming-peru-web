import {availableCatalog,validUid,money,previewQuote,demoReceipt} from './recarga-model-six.mjs';
const $=id=>document.getElementById(id);
let settings=null,products=availableCatalog(),player=null,selected=null,quote=null,checking=false,checks=0,widget=null,token='',config=null,generation=0,finished=false;
const formatNumber=n=>new Intl.NumberFormat('en-US').format(n);
function say(id,message,kind=''){const el=$(id);el.hidden=false;el.className='feedback '+kind;el.textContent=message;}
function clearPayment(){quote=null;finished=false;checks=0;$('payment-content').hidden=true;$('payment-lock').hidden=false;$('receipt-result').hidden=true;$('receipt-form').reset();$('confirm-demo').disabled=false;}
function clearSelection(){selected=null;clearPayment();render();}
function render(){
  $('package-grid').replaceChildren();
  for(const p of products){
    const b=document.createElement('button');b.type='button';b.className='package';b.disabled=!player||checking;
    b.setAttribute('aria-pressed',String(selected?.id===p.id));
    const img=document.createElement('img');img.src=p.image;img.alt='';img.width=80;img.height=50;
    const amount=document.createElement('strong');amount.textContent=formatNumber(p.diamonds);
    const label=document.createElement('small');label.textContent='diamantes';
    const price=document.createElement('span');price.className='package-price';price.textContent=money(p.cents);
    b.append(img,amount,label,price);b.addEventListener('click',()=>{if(!player||checking)return;selected=p;clearPayment();render();});$('package-grid').append(b);
  }
  $('catalog-status').textContent=player?(config?.provider==='hexz'?'Paquetes de recarga directa · simulación de compra.':'Paquetes disponibles en la vista previa.'):'Verifica tu ID para seleccionar un paquete.';
  $('summary-player').textContent=player?player.nickname+' · '+player.uid:'Por verificar';
  $('summary-package').textContent=selected?formatNumber(selected.diamonds)+' diamantes':'Sin selección';
  $('summary-base').textContent=money(selected?.cents||0);$('summary-extra').textContent=quote?'+ '+money(quote.extraCents):'—';
  $('summary-total').textContent=money(quote?.totalCents||selected?.cents||0);
  const canContinue=Boolean(player&&selected&&!checking&&!quote);
  $('continue').disabled=$('continue-mobile').disabled=!canContinue;
  for(const [id,active] of [['step-one',player],['step-two',selected],['step-three',finished]])$(id).classList.toggle('complete',Boolean(active));
  $('payment-lock').textContent=selected?'Pulsa Simular pago para ver la plantilla de prueba.':'Selecciona un paquete para continuar.';
}
function setPlayer(value){player=value;clearSelection();say('player-result',(value.demo?'Jugador de prueba: ':'Jugador verificado: ')+value.nickname+' · UID '+value.uid,'ok');}
$('uid').addEventListener('input',()=>{generation++;player=null;clearSelection();$('player-result').hidden=true;});
$('demo-player').addEventListener('click',()=>{if(checking)return;generation++;$('uid').value='123456789';setPlayer({uid:'123456789',nickname:'Vortex Demo',demo:true});});
async function json(url,options){const response=await fetch(url,{cache:'no-store',...options});const data=await response.json();return {response,data};}
function applyCatalog(){
  products=availableCatalog(settings,config?.provider==='hexz'?config.linkedPackageIds:null);
  if(selected){
    const next=products.find(p=>p.id===selected.id)||null;
    if(!next||next.cents!==selected.cents){selected=next;clearPayment();}
    else selected=next;
  }
  render();
}
async function setup(){
  try{
    const {response,data}=await json('/api/site-settings');
    if(response.ok&&data.settings){settings=data.settings;applyCatalog();}
  }catch{}
  try{
    const {response,data}=await json('/api/recargas/health');
    if(!response.ok)return;config=data;applyCatalog();
    if(!config.validationReady||!config.turnstileSiteKey)return;
    $('turnstile').hidden=false;
    await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;script.onload=resolve;script.onerror=reject;document.head.append(script);});
    widget=window.turnstile.render('#turnstile',{sitekey:config.turnstileSiteKey,theme:'dark',appearance:'interaction-only',action:'ff_uid',callback:t=>token=t,'expired-callback':()=>token='','error-callback':()=>token=''});
  }catch{if(config?.validationReady)say('player-result','El control de seguridad no está disponible en esta vista previa. Puedes usar el jugador de prueba.','error');}
}
$('uid-form').addEventListener('submit',async e=>{
  e.preventDefault();if(checking)return;const uid=$('uid').value.trim();
  if(!validUid(uid))return say('player-result','Escribe un UID de 8 a 12 dígitos.','error');
  if(config?.validationReady&&!token)return say('player-result','Completa el control de seguridad para verificar.','error');
  const current=++generation;player=null;clearSelection();checking=true;render();
  $('verify').disabled=$('demo-player').disabled=true;$('verify').textContent='Consultando…';say('player-result','Consultando el jugador…');
  try{
    let {response,data}=await json('/api/recargas/validate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({uid,turnstileToken:token})});
    if(response.status===503&&data.code==='NOT_READY')({response,data}=await json('/api/freefire/verify?'+new URLSearchParams({uid,region:'br'})));
    else if(data.verified!==true||data.supported!==true)throw new Error(data.message||'No se pudo confirmar el jugador.');
    if(!response.ok||!data.ok||String(data.player?.uid)!==uid||!data.player?.nickname)throw new Error(data.message||'No se pudo confirmar el jugador.');
    if(current!==generation||$('uid').value.trim()!==uid)return;
    setPlayer({uid,nickname:data.player.nickname,demo:false});
  }catch(error){if(current===generation)say('player-result',error.message+' Puedes usar el jugador de prueba para revisar el diseño.','error');}
  finally{checking=false;token='';if(widget!==null)window.turnstile?.reset(widget);$('verify').disabled=$('demo-player').disabled=false;$('verify').textContent='Verificar ID';render();}
});
function proceed(){if(!player||!selected||quote||checking)return;quote=previewQuote(selected,1+crypto.getRandomValues(new Uint32Array(1))[0]%10);
  $('payment-lock').hidden=true;$('payment-content').hidden=false;$('pay-total').textContent=money(quote.totalCents);$('pay-base').textContent=money(quote.baseCents)+' de paquete';$('pay-extra').textContent='+ '+money(quote.extraCents)+' de diferencia';render();$('payment').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}
$('continue').addEventListener('click',proceed);$('continue-mobile').addEventListener('click',proceed);
$('receipt-form').addEventListener('submit',e=>{
  e.preventDefault();if(!quote||finished||checks>=3)return;
  checks++;
  if(demoReceipt($('payer').value,$('receipt').value)){
    finished=true;$('confirm-demo').disabled=true;render();say('receipt-result','Simulación completada. En una integración real, el servidor debe comprobar el abono y confirmar la entrega. No se realizó ningún pago ni recarga.','ok');
  }else{
    say('receipt-result',checks===3?'Se agotaron los 3 intentos de prueba. Reinicia la prueba.':'Datos de prueba incorrectos. Intenta con Carlos y 123.','error');$('confirm-demo').disabled=checks>=3;
  }
});
$('reset').addEventListener('click',()=>{generation++;player=null;selected=null;$('uid').value='';$('player-result').hidden=true;clearPayment();render();$('uid').focus();});
render();setup();
