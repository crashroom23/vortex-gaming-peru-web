import { launch } from '@cloudflare/playwright';
import { extractPrices, evaluatePackage } from './discount.mjs';
import { ensureRegion } from './region.mjs';
import { inspectLoginPanel, waitForLoginState } from './login-state.mjs';

const URL = 'https://pagostore.garena.com/?app=100067';
const TIMEOUT = 5000;
const SESSION_MS = 45000;
const CHANNEL = '#channel-249001';
const PLAYER_INPUT = 'Introduce el ID del jugador aquí.';
let baselineCache = null;

export function validateId(value) {
  return typeof value === 'string' && /^\d{8,12}$/.test(value.trim());
}

async function ensurePage(page) {
  let response;
  try {
    response=await page.goto(URL, {waitUntil:'domcontentloaded',timeout:12000});
  }catch(error){
    const msg=String(error?.message||'');
    const net=msg.match(/ERR_(NAME_NOT_RESOLVED|CONNECTION_REFUSED|CONNECTION_RESET|CONNECTION_CLOSED|TIMED_OUT|FAILED|BLOCKED_BY_CLIENT|BLOCKED_BY_ADMINISTRATOR|CERT_AUTHORITY_INVALID|ADDRESS_UNREACHABLE)/)?.[0];
    const reason=net || (/timeout|timed out/i.test(msg)?'TIMEOUT':/closed|disconnected/i.test(msg)?'BROWSER_CLOSED':'NAVIGATION_ERROR');
    throw new Error('PagoStore no pudo cargarse desde el navegador de Cloudflare ('+reason+').');
  }
  // Inspect the actual navigation status rather than depending on Response.ok().
  // A missing or invalid status must never be treated as allowed access.
  if(response){
    let status;
    try { status=Number(typeof response.status==='function' ? await response.status() : response.status); }
    catch { throw new Error('No se pudo comprobar el estado HTTP de PagoStore (HTTP_STATUS).'); }
    if(!Number.isInteger(status)||status<100||status>599)
      throw new Error('No se pudo comprobar el estado HTTP de PagoStore (HTTP_STATUS).');
    if(status<200||status>=400)throw new Error('PagoStore no permitió acceder a la página de recargas (HTTP '+status+').');
  }
  await checkChallenge(page);
  try {
    await page.getByRole('heading', {name:'Free Fire'}).waitFor({timeout:TIMEOUT});
  }catch {
    await checkChallenge(page);
    throw new Error('PagoStore no mostró el encabezado de Free Fire (PAGE_HEADING).');
  }
  try {
    await ensureRegion(page,TIMEOUT);
    await checkChallenge(page);
  }catch {
    await checkChallenge(page);
    throw new Error('No se pudo confirmar República Dominicana en PagoStore (REGION).');
  }
}

async function checkChallenge(page) {
  let info;
  try {
    // Read only the current page's own rendered text and location. No request
    // interception, fingerprint modification, credentials or control bypass.
    info=await page.evaluate(()=>({
      origin:location.origin,
      title:document.title,
      visible:document.body?.innerText||''
    }));
  }catch { throw new Error('No se pudo comprobar la página abierta de PagoStore (PAGE_STATE).'); }
  if(info?.origin !== 'https://pagostore.garena.com') throw new Error('PagoStore cambió a una página inesperada.');
  const visible = String(info.title||'')+' '+String(info.visible||'');
  if (/verify (?:that )?you are human|verifica que eres humano|comprobando que eres humano|access denied|captcha|too many requests/i.test(visible)) {
    throw new Error('PagoStore requiere una verificación o ha limitado la consulta. No intentamos sortearla.');
  }
}

async function selectPayPal(page) {
  const paypal = page.getByRole('radio',{name:/PayPal/}).first();
  if (await paypal.isVisible().catch(()=>false)) {
    await paypal.click({timeout:TIMEOUT});
  }
  await page.locator(CHANNEL).waitFor({state:'visible',timeout:TIMEOUT});
}

async function getPackages(page) {
  // Only actual selectable denominations; exclude overlays and disabled entries.
  const candidates = page.getByRole('radio').filter({has:page.locator('img[alt="Diamond"]')});
  const entries = []; let unknownLabels = 0;
  for (let i=0;i<await candidates.count();i++) {
    const entry=candidates.nth(i);
    if (!await entry.isVisible() || await entry.getAttribute('aria-disabled')==='true') continue;
    const label = (await entry.innerText()).replace(/,/g,'').trim();
    if (/^\d+$/.test(label)) entries.push(Number(label));
    else unknownLabels++;
  }
  const amounts=[...new Set(entries)];
  return {amounts,unknownLabels:unknownLabels+entries.length-amounts.length};
}

async function readCard(page, amount) {
  const label = String(amount).replace(/\B(?=(\d{3})+(?!\d))/g,',');
  const denom = page.getByRole('radio', {name:new RegExp('^Diamond\\s*'+label+'$')});
  if (!await denom.isVisible() || await denom.getAttribute('aria-disabled')==='true') return {available:false};
  if (await denom.getAttribute('aria-checked')!=='true') await denom.click({timeout:TIMEOUT});
  const row=page.locator(CHANNEL).locator('[role="radio"]').first();
  await row.waitFor({state:'visible',timeout:TIMEOUT});
  // Wait for the PayPal quote to reflect the exact selected package, instead of
  // accidentally reading a previous denomination after a React rerender.
  await page.waitForFunction(({selector,amount})=>{
    const el=document.querySelector(selector+' [role="radio"]');
    if(!el)return false;
    const t=el.innerText||'';
    const packageText=[...el.querySelectorAll('span')].map(s=>s.innerText.trim().replace(/,/g,''));
    return /\bDOP\s*[\d.,]+/.test(t) && packageText.includes(String(amount));
  },{selector:CHANNEL,amount},{timeout:6000});
  const evidence=await row.evaluate(el=>{
    const striked=[...el.querySelectorAll('span,s,del')].filter(s=>{
      if (!/DOP\s*[\d.,]+/i.test(s.innerText||'')) return false;
      let n=s;
      while(n && n!==el){
        if(getComputedStyle(n).textDecorationLine.includes('line-through') || /^(S|DEL)$/.test(n.tagName)) return true;
        n=n.parentElement;
      }
      return false;
    }).map(s=>s.innerText);
    return {text:el.innerText, striked};
  });
  const prices=[...new Set(extractPrices(evidence.text))];
  const crossed=[...new Set(evidence.striked.flatMap(extractPrices))];
  const currentPrices = prices.filter(p=>!crossed.includes(p));
  return {
    available:true, text:evidence.text,
    current:currentPrices.length===1?currentPrices[0]:null,
    original:crossed.length===1?crossed[0]:null
  };
}

async function scan(page,deadline) {
  await checkChallenge(page);
  await selectPayPal(page);
  const {amounts,unknownLabels}=await getPackages(page);
  if (!amounts.length) throw new Error('No se pudo identificar la lista de paquetes de PayPal.');
  const quotes={}; let failures=0;
  for (const amount of amounts) {
    if(Date.now()+5000>deadline){quotes[amount]=null;failures++;continue;}
    try { quotes[amount]=await readCard(page,amount); }
    catch { await checkChallenge(page); quotes[amount]=null; failures++; }
  }
  if (failures===amounts.length) throw new Error('No fue posible leer los precios de PayPal.');
  await checkChallenge(page);
  await page.getByRole('button',{name:/República Dominicana\s*ES/i}).waitFor({state:'visible',timeout:TIMEOUT});
  return {quotes,amounts,unknownLabels};
}

async function dismissPromoDialog(page) {
  // The actual post-login event advertisement is a portal with an event link
  // and one close button. Never dismiss a CAPTCHA, unknown dialog or warning.
  const portal=page.locator('#headlessui-portal-root').filter({
    has:page.locator('a[href*="/event/6"]')
  });
  const close=portal.getByRole('button');
  try { await portal.waitFor({state:'visible',timeout:2200}); }
  catch { return; }
  await checkChallenge(page);
  if(await close.count()!==1 || !await close.isVisible())
    throw new Error('PagoStore abrió un aviso que no se pudo identificar.');
  await close.click({timeout:TIMEOUT});
  await portal.waitFor({state:'hidden',timeout:TIMEOUT});
  await checkChallenge(page);
}

async function loginWithId(page,id) {
  const input=page.getByPlaceholder(PLAYER_INPUT,{exact:true});
  await input.waitFor({state:'visible',timeout:TIMEOUT});
  await input.fill(id);
  let state;
  try {state=await page.evaluate(inspectLoginPanel,id);}
  catch {throw new Error('No se pudo comprobar el formulario de PagoStore antes de enviar el ID (FORM_STATE).');}
  if(!state.panel||!state.inputVisible||!state.inputMatches||!state.buttonVisible||state.waiting)
    throw new Error('No se pudo verificar el ID en el formulario de PagoStore antes del envío (FORM_NOT_READY).');
  await checkChallenge(page);
  await page.getByRole('button',{name:'Iniciar Sesión',exact:true}).click({timeout:TIMEOUT});
  // Read the actual panel after the one normal submit. Avoid relying on
  // waitForFunction support; never submit again or use alternate endpoints.
  let result;
  try {
    result=await waitForLoginState(
      async()=>{await checkChallenge(page);return page.evaluate(inspectLoginPanel,id);},
      ms=>new Promise(resolve=>setTimeout(resolve,ms))
    );
  }catch(error) {
    if(/^PagoStore/.test(String(error?.message)))throw error;
    throw new Error('No se pudo leer la respuesta visible de PagoStore (LOGIN_STATE_READ).');
  }
  if(result!=='CONFIRMED'){
    const detail={
      PROVIDER_REJECTED:'PagoStore mostró un aviso de ID no aceptado.',
      PROVIDER_ERROR:'PagoStore mostró un error de consulta.',
      PROVIDER_NOTICE:'PagoStore mostró un aviso que no se pudo confirmar.',
      FORM_UNCHANGED:'PagoStore mantuvo el formulario sin confirmar la cuenta.',
      FORM_CLEARED:'PagoStore vació el campo sin confirmar la cuenta.',
      WAITING:'PagoStore mantuvo la consulta en espera.',
      ACCOUNT_UNCONFIRMED:'PagoStore mostró una cuenta que no coincide con el ID.',
      ACCOUNT_PENDING:'PagoStore no mostró una cuenta confirmada.',
      PANEL_MISSING:'PagoStore no mostró el panel de cuenta.'
    }[result]||'PagoStore no confirmó la cuenta.';
    throw new Error(detail+' ('+result+'). No significa que el ID sea inválido.');
  }
  await checkChallenge(page);
  await dismissPromoDialog(page);
  const account=page.locator('#login-section');
  await account.waitFor({state:'visible',timeout:TIMEOUT});
  const confirmed=await page.evaluate(inspectLoginPanel,id);
  if(!confirmed.accountLabel||!confirmed.playerLabel||!confirmed.playerMatches||confirmed.inputVisible||confirmed.buttonVisible)
    throw new Error('No se pudo confirmar el ID ingresado en PagoStore.');
  await page.getByRole('heading',{name:'Free Fire'}).waitFor({state:'visible',timeout:TIMEOUT});
}

export async function verify(id, env) {
  if (!validateId(id)) throw new Error('No se pudo validar el ID de jugador.');
  if (env.PAGOSTORE_AUTOMATION_ENABLED !== '1') throw new Error('Activa la consulta autorizada antes de continuar.');
  let browser;
  try { browser=await launch(env.BROWSER); }
  catch(error) {
    const msg=String(error?.message||'');
    if(/429|quota|limit|too many/i.test(msg)) throw new Error('429');
    if(/not enabled|enable browser|browser.*(disabled|not available)|permission|forbidden|unauthoriz/i.test(msg))
      throw new Error('No se pudo iniciar Browser Run. Revisa que el servicio esté habilitado en Cloudflare (BROWSER_CONFIG).');
    throw new Error('No se pudo iniciar el navegador de Cloudflare (BROWSER_START).');
  }
  let phase='contexto de navegador';
  const deadline=Date.now()+SESSION_MS;
  let timer;
  const work=async()=>{
    // Read the authenticated quote first; a visibly crossed-out regular price
    // is sufficient evidence for a discount without an anonymous comparison.
    let player;
    phase='contexto del jugador';
    const ctx=await browser.newContext({locale:'es-DO'});
    try{
      const page=await ctx.newPage();
      page.setDefaultTimeout(TIMEOUT);
      phase='carga de PagoStore';
      await ensurePage(page);
      phase='validación del ID';
      await loginWithId(page,id.trim());
      phase='lectura de precios';
      player=await scan(page,deadline-2000);
    }finally{await ctx.close().catch(()=>{});}
    const currentBaseline=baselineCache && Date.now()-baselineCache.time<=300000 ? baselineCache:null;
    let results=player.amounts.map(diamonds=>({diamonds,...evaluatePackage(player.quotes[diamonds],currentBaseline?.quotes[diamonds])}));
    // Anonymous comparison is optional and is attempted only when time remains.
    // Failure to read it must not turn an unconfirmed package into a "no promo".
    if(!currentBaseline && results.some(r=>r.status==='unknown') && Date.now()+16000<deadline){
      phase='contexto de referencia';
      const reference=await browser.newContext({locale:'es-DO'});
      try{
        const page=await reference.newPage();
        page.setDefaultTimeout(TIMEOUT);
        phase='carga de referencia';
        await ensurePage(page);
        phase='lectura de referencia';
        baselineCache={...(await scan(page,deadline-3000)),time:Date.now()};
        results=player.amounts.map(diamonds=>({diamonds,...evaluatePackage(player.quotes[diamonds],baselineCache.quotes[diamonds])}));
      }catch(error){
        // Stop on any actual denial or verification challenge from PagoStore.
        if(/^PagoStore/.test(String(error?.message)))throw error;
        baselineCache=null;
      }finally{await reference.close().catch(()=>{});}
    }
    const discounts=results.filter(r=>r.status==='discount');
    const unknown=results.filter(r=>r.status==='unknown').length+player.unknownLabels;
    const complete=unknown===0;
    return {status:discounts.length?'discounts':complete?'none':'partial',region:'República Dominicana',method:'PayPal',discounts,checked:results.length,unknown,complete,checkedAt:new Date().toISOString()};
  };
  try {
    return await Promise.race([work(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('No se pudo completar la consulta dentro del tiempo previsto.')),SESSION_MS);})]);
  }catch(error){
    const msg=String(error?.message||'');
    if(/^(PagoStore|No se pudo|No fue posible|Activa)/.test(msg))throw error;
    if(/429|quota|limit|too many/i.test(msg))throw new Error('429');
    // Forward only a stable, non-sensitive diagnostic; never echo exception details.
    throw new Error('No se pudo completar la etapa: '+phase+'.');
  }finally{clearTimeout(timer);await browser.close().catch(()=>{});}
}
