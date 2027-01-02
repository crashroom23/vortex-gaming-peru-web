// Ruta propia; no afecta el verificador de UID ni las compras existentes.
const response = (data, status = 200) => Response.json(data, {
  status, headers: { 'cache-control':'no-store', 'x-content-type-options':'nosniff' }
});
// Reuse the existing store widget only when the dedicated pair is absent.
// Never mix a dedicated site key with a different secret.
const turnstile = env => {
  const dedicated=env.PAGOSTORE_TURNSTILE_SITE_KEY || env.PAGOSTORE_TURNSTILE_SECRET;
  return dedicated
    ? {siteKey:env.PAGOSTORE_TURNSTILE_SITE_KEY,secret:env.PAGOSTORE_TURNSTILE_SECRET}
    : {siteKey:env.RA_TURNSTILE_SITE_KEY,secret:env.RA_TURNSTILE_SECRET};
};
const ready = env => env.PAGOSTORE_PROMOS_ENABLED === 'true' &&
  (!env.PAGOSTORE_PROMOS_PILOT_UNTIL || Date.now() < Number(env.PAGOSTORE_PROMOS_PILOT_UNTIL)) &&
  !!(env.PAGOSTORE_PROMOS_SERVICE && turnstile(env).siteKey && turnstile(env).secret);
const problem = (message, status) => response({ok:false,message},status);
export function onRequestGet({env}) {
  const enabled=ready(env);
  return response({ready:enabled,siteKey:enabled ? turnstile(env).siteKey : null});
}
export async function onRequestPost({request,env}) {
  const url=new URL(request.url);
  if(request.headers.get('origin')!==url.origin)return problem('Origen no autorizado.',403);
  if(!ready(env))return problem('El verificador se encuentra desactivado.',503);
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return problem('Formato no válido.',415);
  let raw='';
  const reader=request.body?.getReader();
  if(!reader)return problem('Solicitud inválida.',400);
  let bytes=0;
  try {
    const decoder=new TextDecoder();
    for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4096){await reader.cancel();return problem('Solicitud demasiado grande.',413);}raw+=decoder.decode(value,{stream:true});}
    raw+=decoder.decode();
  }catch{return problem('Solicitud inválida.',400);}
  let input;
  try{input=JSON.parse(raw);}catch{return problem('Solicitud inválida.',400);}
  const uid=typeof input?.uid==='string' ? input.uid.trim() : '';
  const token=typeof input?.turnstileToken==='string' ? input.turnstileToken : '';
  if(!/^\d{8,12}$/.test(uid)||input.consent!==true)return problem('Ingresa un ID de 8 a 12 dígitos y autoriza la consulta.',400);
  if(!token||token.length>2048)return problem('Completa la comprobación de seguridad.',403);
  const ip=request.headers.get('CF-Connecting-IP');
  try {
    const body=new URLSearchParams({secret:turnstile(env).secret,response:token});
    if(ip)body.set('remoteip',ip);
    const challenge=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
      method:'POST',body,signal:AbortSignal.timeout(8000)
    });
    if(!challenge.ok)return problem('Comprobación de seguridad no disponible.',503);
    const proof=await challenge.json();
    if(proof.success!==true||proof.action!=='pagostore_promos'||proof.hostname!==url.hostname)
      return problem('Comprobación de seguridad no válida o vencida.',403);
  }catch{return problem('No se pudo validar la comprobación de seguridad.',503);}
  try {
    // Servicio Cloudflare privado. No se reenvían cookies ni credenciales ni el token Turnstile.
    const upstream=await env.PAGOSTORE_PROMOS_SERVICE.fetch('https://pagostore-promos.internal/check',{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({uid,consent:true})
    });
    const data=await upstream.json();
    return response(data,upstream.status);
  }catch{return problem('No se pudo conectar con el servicio de promociones.',502);}
}
