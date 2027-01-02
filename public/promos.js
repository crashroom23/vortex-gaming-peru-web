(() => {
  const form = document.getElementById('promos-form');
  const uid = document.getElementById('promos-uid');
  const consent = document.getElementById('promos-consent');
  const submit = document.getElementById('promos-submit');
  const status = document.getElementById('promos-status');
  const results = document.getElementById('promos-results');
  const challenge = document.getElementById('promos-challenge');
  const endpoint = '/api/freefire/paypal-promos';
  let widget, token = '', ready = false, busy = false, deadline = 0, timer;
  const dop = new Intl.NumberFormat('es-DO', { style:'currency', currency:'DOP', currencyDisplay:'code' });
  const report = (message, state) => { status.textContent = message; status.dataset.state = state || ''; };
  const update = () => { submit.disabled = !ready || !token || busy || Date.now() < deadline || !consent.checked; };
  function render(data) {
    results.replaceChildren();
    if (!data || !Array.isArray(data.discounts)) throw new Error('Respuesta inesperada. Inténtalo más tarde.');
    const confirmed = data.discounts.filter(item => Number.isSafeInteger(item.diamonds) && item.diamonds > 0 &&
      item.discountPercent === 50 && Number.isFinite(item.priceDOP) && item.priceDOP > 0);
    if (confirmed.length) {
      report('¡Promociones del 50 % encontradas!' + (data.complete ? '' : ' No se pudieron comprobar todos los paquetes.'), 'success');
      for (const item of confirmed) {
        const row = document.createElement('div'); row.className = 'promos-result';
        const name = document.createElement('div'), total = document.createElement('strong');
        total.textContent = item.diamonds.toLocaleString('es-PE') + ' diamantes'; name.append(total);
        const tag = document.createElement('span'); tag.textContent = 'PayPal · 50 % de descuento'; name.append(tag);
        const price = document.createElement('div'); price.className = 'price'; price.textContent = dop.format(item.priceDOP);
        if (Number.isFinite(item.regularDOP) && item.regularDOP > item.priceDOP) {
          const old = document.createElement('span'); old.textContent = 'Antes: ' + dop.format(item.regularDOP); price.append(old);
        }
        row.append(name, price); results.append(row);
      }
    } else if (data.complete === true && data.status === 'none' && data.discounts.length === 0) {
      report('No encontramos descuentos del 50 % en los paquetes comprobados.');
    } else report('Consulta inconclusa: no pudimos confirmar todas las promociones. Inténtalo más tarde.', 'error');
  }
  function cooldown(seconds) {
    deadline = Date.now() + seconds*1000;
    clearTimeout(timer); timer=setTimeout(update,seconds*1000+100);
    update();
  }
  consent.addEventListener('change',update);
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (submit.disabled || !form.reportValidity()) return;
    busy=true;update();submit.textContent='CONSULTANDO…'; results.replaceChildren();
    report('Consultando los paquetes y precios de PayPal. Puede tardar hasta un minuto.');
    try {
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({uid:uid.value.trim(),consent:consent.checked,turnstileToken:token}),signal:AbortSignal.timeout(75000)});
      const data=await response.json().catch(()=>null);
      if(!response.ok) {
        if(response.status===429)cooldown(60);
        throw new Error(data?.message || 'El servicio no respondió. Inténtalo más tarde.');
      }
      render(data);cooldown(60);
    }catch(error){report(error.name==='TimeoutError'?'La consulta tardó demasiado. Inténtalo más tarde.':error.message,'error');}
    finally{busy=false;token='';submit.textContent='VERIFICAR DESCUENTOS'; if(widget!==undefined)window.turnstile?.reset(widget);update();}
  });
  (async()=>{
    try {
      const response=await fetch(endpoint,{cache:'no-store'});
      const config=await response.json();
      if(!response.ok || !config.ready || !config.siteKey){report('El verificador aún no está habilitado. Vuelve pronto.');return;}
      await new Promise((resolve,reject)=>{
        if(window.turnstile)return resolve();
        const script=document.createElement('script'); script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; script.async=true;script.onload=resolve;script.onerror=reject;document.head.append(script);
      });
      if(!window.turnstile)throw Error('Turnstile no disponible');
      challenge.hidden=false;
      widget=window.turnstile.render(challenge,{sitekey:config.siteKey,theme:'dark',action:'pagostore_promos',
        callback:value=>{token=value;update();},'expired-callback':()=>{token='';update();},'error-callback':()=>{token='';update();}});
      ready=true; report('Ingresa el ID y autoriza la consulta para continuar.');update();
    }catch{report('La comprobación de seguridad no está disponible. Inténtalo más tarde.','error');}
  })();
})();
