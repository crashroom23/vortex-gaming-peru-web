(()=>{
 const $=id=>document.getElementById(id);
 let busy=false;
 const status=s=>{$('status').textContent=s;};
 async function call(action){
   if(busy)return;
   busy=true;
   try{
     const key=$('admin-key').value.trim();
     if(!key)throw new Error('Ingresa la clave de administrador de Vortex.');
     const r=await fetch('/api/yape-live',{method:'POST',cache:'no-store',credentials:'omit',headers:{'Content-Type':'application/json','Authorization':'Bearer '+key},body:JSON.stringify({action})});
     const data=await r.json();if(!r.ok)throw new Error(data.message||'No disponible.');
     if(action==='pair'){
       $('token').value=data.token;$('token-box').hidden=false;
       status('Token generado. Pégalo solo en la aplicación del receptor.');
     }else status(data.receiverReady?'Receptor conectado; acceso a avisos activo.':'Sin señal reciente del receptor. Comprueba la app y el permiso de notificaciones.');
   }catch(e){status(e.message);}finally{busy=false;$('admin-key').value='';}
 }
 $('pair-form').addEventListener('submit',e=>{e.preventDefault();call('pair');});
 $('check').addEventListener('click',()=>call('setup-status'));
 $('copy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('token').value);status('Token copiado. Pégalo en el receptor, no en un chat.');}catch{status('No se pudo copiar. Vuelve a intentarlo desde este navegador.');}});
 $('hide').addEventListener('click',()=>{$('token').value='';$('token-box').hidden=true;});
 if(location.hostname!=='vortexperu.store'){$('pair-form').hidden=true;$('check').hidden=true;status('Instalación no habilitada en este dominio.');}
})();
