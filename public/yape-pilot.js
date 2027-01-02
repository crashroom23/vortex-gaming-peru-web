(() => {
  const $=id=>document.getElementById(id), money=c=>'S/ '+(c/100).toFixed(2);
  const labels={pending:'Pendiente',credited:'Acreditado (prueba)',expired:'Vencido',review:'Revisión manual'};
  let order, busy=false;
  const status=message=>{$('status').textContent=message;};
  async function api(data) {
    const response=await fetch('/api/yape-topup',{method:data?'POST':'GET',cache:'no-store',credentials:'same-origin',
      headers:data?{'Content-Type':'application/json'}:undefined,body:data?JSON.stringify(data):undefined});
    const result=await response.json();
    if(!response.ok) throw new Error(result.message||'No disponible.');
    return result;
  }
  function display(data) {
    $('balance').textContent=money(data.balanceCents);
    order=data.orders.find(o=>o.status==='pending');
    $('create').hidden=Boolean(order);$('check').hidden=!order;
    if(order){
      $('exact').textContent=money(order.exactCents);
      $('expiry').textContent='Vence: '+new Date(order.expiresAt*1000).toLocaleTimeString('es-PE',{timeZone:'America/Lima'});
    }
    $('history').replaceChildren();
    if(!data.orders.length) $('history').textContent='Todavía no hay solicitudes.';
    for(const item of data.orders){
      const line=document.createElement('div'), desc=document.createElement('div'), val=document.createElement('strong'), label=document.createElement('span');
      line.className='history-line';desc.textContent=money(item.exactCents);val.textContent=labels[item.status]||item.status;
      label.textContent=new Date(item.createdAt*1000).toLocaleString('es-PE',{timeZone:'America/Lima'});
      desc.append(document.createElement('br'),label);line.append(desc,val);$('history').append(line);
    }
  }
  async function action(fn) {
    if(busy)return;busy=true;document.querySelectorAll('button').forEach(b=>b.disabled=true);
    try {await fn();}catch(e){status(e.message);}finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);}
  }
  async function refresh(){display(await api());}
  $('create-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{
    const firstName=$('name').value.trim(), cents=Math.round($('amount').valueAsNumber*100);
    const result=await api({action:'start',firstName,cents});
    $('verify-name').value=firstName;$('verify-code').value='';await refresh();
    status(result.existing?'Hay una solicitud activa. Usa el nombre con el que la creaste.':'Importe de prueba reservado durante 10 minutos.');
  });});
  $('verify-form').addEventListener('submit',e=>{e.preventDefault();action(async()=>{
    if(!order)return;
    const result=await api({action:'verify',id:order.id,firstName:$('verify-name').value.trim(),code:$('verify-code').value});
    $('verify-code').value='';await refresh();
    status(result.order.status==='credited'?'Saldo de prueba acreditado.':result.message||labels[result.order.status]);
  });});
  $('refresh').addEventListener('click',()=>action(async()=>{await refresh();status('Estado actualizado.');}));
  if(location.hostname==='preview-yape-auto.vortex-gaming-peru-web.pages.dev'){
    action(async()=>{await refresh();status('Conectado a la billetera de pruebas.');});
  }else{$('refresh').hidden=true;status('Esta pantalla solo funciona en la rama de prueba.');}
})();
