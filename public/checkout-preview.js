(() => {
'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const money = n => 'S/ '+(n/100).toFixed(2);
const number = n => n.toLocaleString('en-US');
const diamonds = [
[100,10,350,1],[220,0,680,1],[310,31,981,2],[441,0,1320,2],[520,52,1500,3],[792,0,2200,3],[1060,106,2700,4],[2180,218,5200,5],[4796,0,10300,5],[5600,560,12800,6],[10956,0,23200,6],[21912,0,46400,6]
].map(([id,bonus,cents,img])=>({id:String(id),category:'diamantes',title:number(id)+' diamantes',subtitle:bonus?'+'+number(bonus)+' de bonus':'Paquete ilimitado',bonus:Boolean(bonus),cents,img:'/images/pack-'+img+'.png'}));
const fixed = [
{id:'card-basic',category:'tarjetas',title:'Tarjeta básica',subtitle:'Beneficios de tarjeta',cents:200,img:'/images/tarjeta-basica.webp'},
{id:'card-weekly',category:'tarjetas',title:'Tarjeta semanal',subtitle:'Tarjeta de Free Fire',cents:650,img:'/images/tarjeta-semanal.webp'},
{id:'card-monthly',category:'tarjetas',title:'Tarjeta mensual',subtitle:'Tarjeta de Free Fire',cents:2800,img:'/images/tarjeta-mensual.webp'},
{id:'tarjetas',category:'tarjetas',title:'Oferta 3 tarjetas',subtitle:'Combo de tarjetas',cents:4000,img:'/images/oferta-tarjetas.webp'},
{id:'pase',category:'pase',title:'Pase Booyah',subtitle:'Temporada actual',cents:500,img:'/images/booyah-card.webp'},
{id:'nivel',category:'nivel',title:'Aumento de nivel',subtitle:'Hasta 1,400 diamantes',cents:1400,img:'/images/oferta-nivel.webp'}
];
const fragmentFallback={cajas:[[10,800],[20,1500],[30,2500],[40,3000],[50,4000],[100,8000],[150,11000],[200,14000],[250,17000],[300,20000]],tokens:[[50,1000],[90,1500],[100,2000],[200,3500],[300,4800],[400,7000],[500,8000],[600,9000],[700,10000],[800,11000],[900,12000],[1200,15000]]};
const validPrice = n => Number.isSafeInteger(n)&&n>0&&n<=9999999;
const safeImage=(x,fallback)=>typeof x==='string'&&(/^\/images\/[\w.-]+(?:\?v=[\w-]+)?$/.test(x)||(/^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(x)&&x.length<=350000))?x:fallback;
function fragments(source) {
  return ['cajas','tokens'].flatMap(kind=>{
    const options=Array.isArray(source?.[kind])?source[kind]:fragmentFallback[kind].map(([quantity,cents])=>({quantity,cents}));
    return options.filter(o=>Number.isSafeInteger(o.quantity)&&o.quantity>0&&validPrice(o.cents)).map(o=>({id:kind+'-'+o.quantity,category:'fragmentos',title:number(o.quantity)+' '+kind,subtitle:kind==='cajas'?'Cajas evolutivas':'Fragmentos evolutivos',cents:o.cents,img:kind==='cajas'?'/images/evo-caja.webp':'/images/evo-token.webp'}));
  });
}
let products=[...diamonds,...fixed,...fragments()];
let category='diamantes', cart=new Map(), verifiedUid='', pending=null, lastOrder=null, loaded=false;
const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;};
function find(id){return products.find(p=>p.id===id)}
function total(){return [...cart].reduce((sum,[id,qty])=>sum+(find(id)?.cents||0)*qty,0)}
function count(){return [...cart.values()].reduce((a,b)=>a+b,0)}
function updateQty(id,delta){
  if(!find(id))return;
  const next=Math.max(0,Math.min(10,(cart.get(id)||0)+delta));
  if(next)cart.set(id,next);else cart.delete(id);
  renderProducts();renderCart();
}
function renderProducts(){
  const grid=$('#products');grid.replaceChildren();
  const list=products.filter(p=>p.category===category);
  $('#catalog-count').textContent=list.length+' paquetes';
  if(!list.length){grid.append(make('p','catalog-msg','No hay paquetes disponibles.'));return;}
  for(const p of list){
    const qty=cart.get(p.id)||0;
    const card=make('article','product'+(qty?' selected':''));
    if(qty)card.append(make('span','qty-badge','×'+qty));
    const image=make('img','product-img');image.src=p.img;image.alt='';image.loading='lazy';
    const info=make('div','product-information');
    info.append(make('h3','',p.title),make('p','product-sub'+(p.bonus?' bonus':''),p.subtitle));
    const row=make('div','product-buy'),add=make('button','add-btn','+');add.type='button';
    add.setAttribute('aria-label','Agregar '+p.title);add.disabled=qty>=10;add.addEventListener('click',()=>updateQty(p.id,1));
    row.append(make('span','product-price',money(p.cents)),add);info.append(row);card.append(image,info);grid.append(card);
  }
}
function renderCart(){
  const list=$('#cart');list.replaceChildren();
  const allCount=count(),amount=total(),ready=!!verifiedUid&&allCount>0&&loaded;
  $('#cart-count').textContent=allCount+(allCount===1?' producto':' productos');
  $('#total').textContent=money(amount);$('#mobile-total').textContent=money(amount);$('#mobile-count').textContent=allCount;
  $('#continue').disabled=!ready;$('#mobile-continue').disabled=!ready;
  const dest=$('#destination');dest.classList.toggle('active',!!verifiedUid);dest.replaceChildren(make('span','dot'),make('span','',verifiedUid?'ID de prueba · '+verifiedUid:'Falta verificar tu ID'));
  $('#progress-id').classList.toggle('complete',!!verifiedUid);$('#progress-id').classList.toggle('active',!verifiedUid);
  $('#progress-pack').classList.toggle('active',!!verifiedUid);$('#progress-pack').classList.toggle('complete',allCount>0);
  if(!allCount){const empty=make('div','empty-cart');empty.append(make('span','empty-icon','◇'),make('strong','','Tu pedido está vacío'),make('small','','Selecciona tus paquetes para continuar.'));list.append(empty);return;}
  for(const [id,qty] of cart){
    const p=find(id);if(!p)continue;
    const item=make('div','cart-item'),left=make('div'),right=make('div','cart-row-right'),controls=make('div','quantity');
    left.append(make('strong','',p.title),make('small','',money(p.cents)+' por unidad'));
    right.append(make('b','',money(p.cents*qty)));
    for(const delta of [-1,1]){
      if(delta===1)controls.append(make('span','',String(qty)));
      const btn=make('button','',delta===-1?'−':'+');btn.type='button';btn.setAttribute('aria-label',(delta===-1?'Quitar ':'Agregar ')+p.title);btn.disabled=delta===1&&qty>=10;btn.addEventListener('click',()=>updateQty(id,delta));controls.append(btn);
    }
    right.append(controls);item.append(left,right);list.append(item);
  }
}
async function loadCatalog(){
  try{
    const resp=await fetch('/api/checkout-preview-catalog',{cache:'no-store'});
    if(!resp.ok)throw new Error('catalog');
    const data=await resp.json();
    if(!data||typeof data.products!=='object')throw new Error('catalog');
    const updated=diamonds.filter(p=>data.products[p.id]?.visible!==false).map(p=>({...p,cents:validPrice(data.products[p.id]?.cents)?data.products[p.id].cents:p.cents,img:safeImage(data.products[p.id]?.image,p.img)}));
    const offers=fixed.filter(p=>data.offers?.[p.category]?.visible!==false).map(p=>{
      const o=data.offers?.[p.id];return o?{...p,title:typeof o.title==='string'?o.title.slice(0,70):p.title,subtitle:typeof o.description==='string'?o.description.slice(0,100):p.subtitle,cents:validPrice(o.cents)?o.cents:p.cents,img:safeImage(o.image,p.img)}:p;
    });
    products=[...updated,...offers,...fragments(data.fragments)];
    $('#catalog-msg').textContent='';
  }catch{
    $('#catalog-msg').textContent='Catálogo de muestra. Los precios se verificarán antes de publicar.';
  }finally{
    loaded=true;for(const id of [...cart.keys()])if(!find(id))cart.delete(id);
    renderProducts();renderCart();
  }
}
$('#uid').addEventListener('input',e=>{
  e.target.value=e.target.value.replace(/\D/g,'').slice(0,12);
  verifiedUid='';$('#uid-status').className='input-help';$('#uid-status').textContent='Ingresa de 8 a 12 dígitos.';renderCart();
});
$('#uid-form').addEventListener('submit',e=>{
  e.preventDefault();const uid=$('#uid').value.trim();
  if(!/^\d{8,12}$/.test(uid)){verifiedUid='';$('#uid-status').className='input-help error';$('#uid-status').textContent='Ingresa un ID válido de 8 a 12 dígitos.';renderCart();return;}
  verifiedUid=uid;$('#uid-status').className='input-help success';$('#uid-status').textContent='Formato validado (simulación). La consulta real se habilitará después.';renderCart();
});
$$('.category-tabs button').forEach(btn=>btn.addEventListener('click',()=>{category=btn.dataset.category;$$('.category-tabs button').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));renderProducts();}));
function openPayment(){
  if(!verifiedUid||!count()||!loaded)return;
  const subtotal=total(),diff=1+crypto.getRandomValues(new Uint32Array(1))[0]%10;
  pending={subtotal,diff,total:subtotal+diff,uid:verifiedUid};
  $('#pay-total').textContent=money(pending.total);
  $('#payment-difference').textContent=money(subtotal)+' + '+money(diff)+' para identificar el pago';
  $('#payment-step').hidden=false;$('#done-step').hidden=true;$('#payment-form').reset();
  $('#payment-status').className='input-help';$('#payment-status').textContent='Usa el código ficticio 123.';
  $('#progress-pay').classList.add('active');$('#payment-dialog').showModal();
}
$('#continue').addEventListener('click',openPayment);$('#mobile-continue').addEventListener('click',openPayment);
$('#receipt').addEventListener('input',e=>e.target.value=e.target.value.replace(/\D/g,'').slice(0,3));
$('#payment-form').addEventListener('submit',e=>{
  e.preventDefault();
  if(!pending||!$('#payer').value.trim()||$('#receipt').value!=='123'){
    $('#payment-status').className='input-help error';$('#payment-status').textContent='Usa un nombre de ejemplo y el código ficticio 123.';return;
  }
  const code='VX-'+[...crypto.getRandomValues(new Uint8Array(4))].map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
  lastOrder={code,uid:pending.uid,total:pending.total};
  $('#order-code').textContent=code;$('#order-uid').textContent=lastOrder.uid;$('#order-total').textContent=money(lastOrder.total);
  $('#payment-step').hidden=true;$('#done-step').hidden=false;$('#progress-pay').classList.add('complete');pending=null;
});
$('#new-order').addEventListener('click',()=>{cart.clear();verifiedUid='';$('#uid').value='';$('#uid-status').textContent='Ingresa de 8 a 12 dígitos.';$('#uid-status').className='input-help';$('#progress-pay').classList.remove('active','complete');$('#payment-dialog').close();renderProducts();renderCart();window.scrollTo({top:0,behavior:'smooth'});});
$('#track-open').addEventListener('click',()=>{$('#track-code').value=lastOrder?.code||'';$('#track-result').textContent='';$('#track-dialog').showModal();});
$('#track-form').addEventListener('submit',e=>{e.preventDefault();const code=$('#track-code').value.trim().toUpperCase();$('#track-result').textContent=lastOrder?.code===code?'Pedido simulado '+lastOrder.code+' · UID '+lastOrder.uid+' · '+money(lastOrder.total)+' · No hubo entrega real.':'No se encontró un pedido simulado con ese código en esta sesión.';});
$$('[data-close]').forEach(btn=>btn.addEventListener('click',()=>document.getElementById(btn.dataset.close).close()));
$('#payment-dialog').addEventListener('close',()=>{pending=null;$('#progress-pay').classList.remove('active');if(lastOrder&&$('#done-step').hidden===false){cart.clear();renderProducts();renderCart();}});
renderProducts();renderCart();loadCatalog();
})();
