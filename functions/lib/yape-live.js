// Production candidate. Phone notifications are evidence, not a bank API.
const encoder = new TextEncoder();
const hex = b => Array.from(new Uint8Array(b), n => n.toString(16).padStart(2,'0')).join('');
export const LIVE_HOST = 'vortexperu.store';
export const nowSeconds = () => Math.floor(Date.now()/1000);
export const validRequested = n => Number.isSafeInteger(n) && n >= 1000 && n <= 1900;
export const validExact = n => Number.isSafeInteger(n) && n >= 1001 && n <= 1999;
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
export const receiverDigest = async token => hex(await crypto.subtle.digest('SHA-256',encoder.encode(token)));
export const receiverToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const personHash = (secret,name) => hmac(secret,'person:'+name);
export const receiptHash = (secret,name,cents,code) => hmac(secret,JSON.stringify(['receipt',name,cents,code]));
export function orderView(row) {
  return {id:row.id, requestedCents:row.requested_cents, exactCents:row.exact_cents,
    status:row.status, expiresAt:row.expires_at, createdAt:row.created_at};
}
export const configured = env => ['review','auto'].includes(env.YAPE_LIVE_MODE) && env.VORTEX_WALLET_DB &&
  typeof env.YAPE_LIVE_MATCH_SECRET==='string' && env.YAPE_LIVE_MATCH_SECRET.length>=48 && env.YAPE_LIVE_MATCH_SECRET.length<=256 &&
  typeof env.VORTEX_ADMIN_KEY==='string' && env.VORTEX_ADMIN_KEY.length>=32 && env.VORTEX_ADMIN_KEY.length<=256 &&
  env.VORTEX_ADMIN_KEY!==env.YAPE_LIVE_MATCH_SECRET &&
  /^9[0-9]{8}$/.test(env.YAPE_LIVE_RECIPIENT_PHONE||'') &&
  typeof env.YAPE_LIVE_RECIPIENT_NAME==='string' && env.YAPE_LIVE_RECIPIENT_NAME.trim().length>=3 &&
  env.YAPE_LIVE_RECIPIENT_NAME.length<=100;
