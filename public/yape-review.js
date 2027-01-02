(()=>{
  const $=id=>document.getElementById(id),money=c=>'S/ '+(c/100).toFixed(2);
  let key='',busy=false;
  const status=s=>{$('status').textContent=s;};
  async function api(body){
    const r=await fetch('/api/yape-live',{method:'POST',cache:'no-store',credentials:'omit',headers:{'Content-Type':'application/json','Authorization':'Bearer '+key},body:JSON.stringify(body)});
    const data=await r.json();if(!r.ok)throw new Error(data.message||'No disponible.');return data;
  }
  async function run(fn){if(busy)return;busy=true;try{await fn();}catch(e){status(e.message);}finally{busy=false;}}
  async function load(){
    const data=await api({action:'queue'});$('queue').hidden=false;$('rows').replaceChildren();
    if(!data.orders.length)$('rows').textContent='No hay solicitudes en revisión.';
    for(const item of data.orders){
      const box=document.createElement('section'),heading=document.createElement('h2'),desc=document.createElement('p');
      heading.textContent=item.username+' · '+money(item.exact_cents);
      desc.textContent=new Date(item.created_at*1000).toLocaleString('es-PE',{timeZone:'America/Lima'})+' · '+item.status+' · '+item.id;
      box.append(heading,desc);
      if(item.status==='verified'){
        const form=document.createElement('form'),label=document.createElement('label'),ref=document.createElement('input'),check=document.createElement('input'),confirm=document.createElement('label'),approve=document.createElement('button');
        label.textContent='Referencia única del movimiento real';ref.required=true;ref.maxLength=80;ref.pattern='[a-zA-Z0-9.-]{6,80}';label.append(ref);
        check.type='checkbox';check.required=true;confirm.append(check,document.createTextNode(' Confirmo que el movimiento aparece en mi Yape, coincide y no fue acreditado antes.'));
        approve.textContent='Aprobar abono';form.append(label,confirm,approve);
        form.addEventListener('submit',e=>{e.preventDefault();run(async()=>{
          const result=await api({action:'approve',id:item.id,reference:ref.value.trim(),confirmedInYape:check.checked});
          status(result.order.status==='credited'?'Abono registrado.':'No se pudo acreditar.');await load();
        });});
        box.append(form);
      }else{
        const text=document.createElement('p');text.textContent='No hay coincidencia suficiente. Reconciliar sin duplicar el movimiento.';box.append(text);
      }
      $('rows').append(box);
    }
  }
  $('access').addEventListener('submit',e=>{e.preventDefault();run(async()=>{key=$('key').value.trim();$('key').value='';await load();status('Revisión abierta.');});});
  $('refresh').addEventListener('click',()=>run(load));
  $('lock').addEventListener('click',()=>{key='';$('queue').hidden=true;$('rows').replaceChildren();status('Revisión cerrada.');});
  if(location.hostname!=='vortexperu.store'){$('access').hidden=true;status('Revisión no disponible en este dominio.');}
})();
