const $=id=>document.getElementById(id);
const buttons=['ping','balance','catalog','order-status','clear'].map($);
const message=(text,error=false)=>{$('message').textContent=text;$('message').className=error?'error':'ok';};
let busy=false;
function clear(){
  $('admin-key').value='';$('order-id').value='';
  $('catalog-result').hidden=true;$('products').replaceChildren();$('verify-product').textContent='';
  $('balance-result').hidden=true;$('balance-result').replaceChildren();
  $('order-result').textContent='';$('message').textContent='';
}
$('clear').addEventListener('click',clear);
window.addEventListener('pagehide',clear);
async function query(action){
  if(busy)return;
  const secret=$('admin-key').value;
  if(!secret){message('Ingresa tu clave de administrador de Vortex.',true);return;}
  busy=true;buttons.forEach(b=>b.disabled=true);message('Consultando de forma segura…');
  try{
    const body={action};
    if(action==='order-status')body.id=$('order-id').value.trim();
    const response=await fetch('/api/hexz/admin',{method:'POST',cache:'no-store',headers:{
      'Content-Type':'application/json','Authorization':'Bearer '+secret
    },body:JSON.stringify(body)});
    const data=await response.json();
    if(!response.ok||data.ok!==true) {
      const help={
        HEXZ_CONNECTION_ERROR:'Cloudflare no logró establecer conexión con Hexz.',
        HEXZ_TIMEOUT:'Hexz no respondió dentro del tiempo de espera.',
        HEXZ_REDIRECT_BLOCKED:'Hexz respondió con una redirección, bloqueada para proteger la llave.',
        HEXZ_PROVIDER_CHALLENGE:'La protección del proveedor bloqueó la consulta automática.',
        HEXZ_NON_JSON_RESPONSE:'Hexz devolvió una respuesta que no cumple el formato JSON de su API.',
        HEXZ_SIGNING_ERROR:'No se pudo preparar la firma HMAC en Cloudflare.',
        HEXZ_INTERNAL_ERROR:'Ocurrió un error interno al preparar la consulta.',
        HEXZ_KEY_MISSING:'Falta el secreto HEXZ_API_KEY en Cloudflare.',
        HEXZ_LIVE_KEY_REQUIRED:'La llave debe ser real (hxd_live_…) y estar completa.',
        invalid_api_key:'Hexz rechazó la llave. Verifica su vigencia y configuración.',
        insufficient_scope:'La llave no tiene permiso para esta consulta.',
        ip_not_allowed:'Hexz rechazó la IP de origen.',
        UNAUTHORIZED:'Clave de administrador incorrecta.',
        HEXZ_BAD_ORDER_ID:'Ingresa un ID o referencia de pedido válido.'
      };
      throw new Error((help[data.code]||'No se pudo completar la consulta: '+String(data.code||response.status))+(data.providerStatus?' · HTTP '+data.providerStatus:'')+(data.requestId?' · Referencia: '+data.requestId:''));
    }
    message('Consulta correcta. No se ha realizado ninguna compra.');
    if(action==='balance'){
      const panel=$('balance-result');panel.replaceChildren();panel.hidden=false;
      for(const [label,key] of [['Disponible','available_balance'],['Retenido','held_balance'],['Total','total_balance']]){
        const p=document.createElement('p');p.textContent=label+': '+data.balance[key]+' '+data.balance.currency;panel.append(p);
      }
    }else if(action==='catalog'){
      $('catalog-result').hidden=false;$('products').replaceChildren();
      const linked=Array.isArray(data.mapping)?data.mapping.filter(p=>p.matched):[];
      $('verify-product').textContent=(data.verificationProductId?'Producto de verificación: '+data.verificationProductId:'Producto de verificación no encontrado. Configura HEXZ_VERIFY_PRODUCT_ID con un ID válido.')+' · '+linked.length+' de '+(data.mapping?.length||0)+' paquetes vinculados.';
      for(const item of data.items){
        const tr=document.createElement('tr');
        for(const [value,cls] of [[item.name+' · '+item.sku+(linked.some(p=>p.product_id===item.product_id)?' · Vinculado a '+linked.find(p=>p.product_id===item.product_id).diamonds+' diamantes':' · Sin vincular'),''],[item.product_id,'id'],[(item.price||'—')+' '+(item.currency||''),''],[item.in_stock?'Disponible':'Agotado','']]){
          const td=document.createElement('td');td.textContent=value;td.className=cls;tr.append(td);
        }$('products').append(tr);
      }
    }else if(action==='order-status')$('order-result').textContent=JSON.stringify(data.order,null,2);
  }catch(error){message(error.message,true);}
  finally{busy=false;buttons.forEach(b=>b.disabled=false);}
}
for(const action of ['ping','balance','catalog','order-status'])$(action).addEventListener('click',()=>query(action));
