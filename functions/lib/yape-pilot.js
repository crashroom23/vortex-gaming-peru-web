// Internal pilot only. This is not a bank API; a merchant-owned receiver provides evidence.
const encoder = new TextEncoder();
const hex = b => Array.from(new Uint8Array(b), n => n.toString(16).padStart(2,'0')).join('');
export const PILOT_HOST = 'preview-yape-auto.vortex-gaming-peru-web.pages.dev';
export const nowSeconds = () => Math.floor(Date.now()/1000);
export const validRequested = n => Number.isSafeInteger(n) && n >= 100 && n <= 49900;
export const validExact = n => Number.isSafeInteger(n) && n >= 101 && n <= 49999;
export const validCode = n => typeof n === 'string' && /^\d{3}$/.test(n);
export const validId = n => typeof n === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(n);
export const validEvent = n => typeof n === 'string' && /^[0-9a-f]{64}$/.test(n);
export function firstName(value) {
  if (typeof value !== 'string' || value.length > 100) return null;
  const first = value.trim().split(/\s+/u)[0]?.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  return first && /^[a-z]{2,40}$/.test(first) ? first : null;
}
export async function hmac(secret, value) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC',hash:'SHA-256'},false,['sign']);
  return hex(await crypto.subtle.sign('HMAC',key,encoder.encode(value)));
}
export async function equalSecret(candidate, expected) {
  if (typeof candidate !== 'string' || candidate.length > 256 || typeof expected !== 'string') return false;
  const a = new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(candidate)));
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(expected)));
  let diff = 0;
  for (let i=0;i<a.length;i++) diff |= a[i]^b[i];
  return diff === 0;
}
export const personHash = (secret,name) => hmac(secret,'person:'+name);
export const receiptHash = (secret,name,cents,code) => hmac(secret,JSON.stringify(['receipt',name,cents,code]));
export function orderView(row) {
  return {id:row.id, requestedCents:row.requested_cents, exactCents:row.exact_cents,
    status:row.status, expiresAt:row.expires_at, createdAt:row.created_at};
}
export const configured = env => env.YAPE_PILOT === '1' && env.YAPE_PILOT_DB &&
  typeof env.YAPE_DEVICE_TOKEN === 'string' && env.YAPE_DEVICE_TOKEN.length >= 48 &&
  typeof env.YAPE_MATCH_SECRET === 'string' && env.YAPE_MATCH_SECRET.length >= 48 &&
  env.YAPE_MATCH_SECRET !== env.YAPE_DEVICE_TOKEN;
