import {matchHexzPackage} from './hexz-products.js';
// Hexz API v1, server-side only (Cloudflare Web Crypto). Never log keys or auth headers.
const BASE = 'https://distribution.hexzrecargas.com';
const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('');
const idPattern = /^[A-Za-z0-9_-]{1,160}$/;
const pricePattern = /^(?:0|[1-9]\d{0,10})\.\d{4}$/;
let catalogCache = null;

export class HexzError extends Error {
  constructor(code, status=502, requestId=null) {
    super(code);
    this.name = 'HexzError';
    this.code = code;
    this.status = status;
    this.requestId = requestId;
  }
}
export function hexzSelected(env) {
  return env.HEXZ_PROVIDER_ENABLED === 'true' || Boolean(env.HEXZ_API_KEY);
}
export function parseLiveKey(value) {
  if (typeof value !== 'string') throw new HexzError('HEXZ_KEY_MISSING',503);
  if (!/^hxd_live_[A-Za-z0-9_-]+_[A-Za-z0-9_-]{43}$/.test(value) || value.length > 256)
    throw new HexzError('HEXZ_LIVE_KEY_REQUIRED',503);
  // Secret is exactly 43 trailing characters, and may itself contain underscores.
  return {keyId: value.slice(0,-44), secret: value.slice(-43)};
}
export function hexzReady(env) {
  try {
    parseLiveKey(env.HEXZ_API_KEY);
    return Boolean(env.ORDERS_DB && env.RA_TURNSTILE_SITE_KEY && env.RA_TURNSTILE_SECRET);
  } catch { return false; }
}
const digest = input => crypto.subtle.digest('SHA-256',encoder.encode(input));
async function signedHeaders(key, method, path, raw, idem) {
  const timestamp = String(Math.floor(Date.now()/1000));
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  const message = [timestamp,nonce,method,path,hex(await digest(raw))].join('\n');
  const hmacKey = await crypto.subtle.importKey('raw',encoder.encode(key.secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature = hex(await crypto.subtle.sign('HMAC',hmacKey,encoder.encode(message)));
  const headers = {
    'Accept':'application/json','Content-Type':'application/json',
    'X-Hexz-Key':key.keyId,'X-Hexz-Timestamp':timestamp,
    'X-Hexz-Nonce':nonce,'X-Hexz-Signature':signature
  };
  if (idem) headers['Idempotency-Key'] = idem;
  return headers;
}
// Not a generic proxy. Only fixed provider routes are called by the exports below.
async function call(env, method, path, body=null, idem=null) {
  const key = parseLiveKey(env.HEXZ_API_KEY);
  const raw = body === null ? '' : JSON.stringify(body);
  let headers;
  try { headers = await signedHeaders(key,method,path,raw,idem); }
  catch { throw new HexzError('HEXZ_SIGNING_ERROR',502); }
  // Cloudflare compatibility dates before 2026-12-22 may not support redirect:'error'.
  // 'manual' works on older runtimes too; reject 3xx explicitly, never forward credentials.
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),12000);
  let res, data;
  try {
    try {
      res = await fetch(BASE+path,{method,headers,body:body===null?undefined:raw,redirect:'manual',signal:controller.signal});
    } catch {
      throw new HexzError(controller.signal.aborted?'HEXZ_TIMEOUT':'HEXZ_CONNECTION_ERROR',502);
    }
    if (res.status>=300 && res.status<400) {
      try { await res.body?.cancel(); } catch {}
      throw new HexzError('HEXZ_REDIRECT_BLOCKED',res.status);
    }
    if (res.headers.get('cf-mitigated')==='challenge') {
      try { await res.body?.cancel(); } catch {}
      throw new HexzError('HEXZ_PROVIDER_CHALLENGE',res.status);
    }
    try { data = await res.json(); }
    catch {
      throw new HexzError(controller.signal.aborted?'HEXZ_TIMEOUT':'HEXZ_NON_JSON_RESPONSE',res.status);
    }
  } finally { clearTimeout(timer); }
  if (!res.ok) {
    const code = typeof data?.error?.code === 'string' && /^[a-z0-9_]{1,64}$/.test(data.error.code) ? data.error.code : 'HEXZ_UPSTREAM_ERROR';
    const requestId = typeof data?.error?.request_id === 'string' && idPattern.test(data.error.request_id) ? data.error.request_id : null;
    throw new HexzError(code,res.status,requestId);
  }
  if (!data || typeof data !== 'object') throw new HexzError('HEXZ_INVALID_RESPONSE');
  return data;
}
export async function pingHexz(env) {
  const data = await call(env,'GET','/api/v1/ping');
  if (data.ok !== true) throw new HexzError('HEXZ_INVALID_RESPONSE');
  return {connected:true};
}
export async function balanceHexz(env) {
  const data = await call(env,'GET','/api/v1/balance');
  const result = {};
  for (const k of ['available_balance','held_balance','total_balance']) {
    if (typeof data[k]!=='string' || !/^-?\d{1,14}\.\d{4}$/.test(data[k])) throw new HexzError('HEXZ_INVALID_RESPONSE');
    result[k] = data[k];
  }
  if (typeof data.currency !== 'string' || !/^[A-Z]{3}$/.test(data.currency)) throw new HexzError('HEXZ_INVALID_RESPONSE');
  result.currency=data.currency;
  return result;
}
function directProduct(item) {
  return typeof item?.product_id === 'string' && idPattern.test(item.product_id) &&
    item.family_id === 'free-fire' && item.region === 'LATAM' && item.type === 'recharge' &&
    item.section === 'recharge' && item.requires_target === true &&
    Array.isArray(item.target_fields) && item.target_fields.length === 1 && item.target_fields[0] === 'player_id' &&
    item.min_quantity === 1 && item.max_quantity === 1;
}
export async function catalogHexz(env,{fresh=false}={}) {
  const {keyId,secret} = parseLiveKey(env.HEXZ_API_KEY);
  // Cache per credential fingerprint, not as public HTTP cache.
  const fingerprint = hex(await digest(keyId+':'+secret));
  if (!fresh && catalogCache?.fingerprint === fingerprint && catalogCache.expires > Date.now()) return catalogCache.items;
  const items = [];
  const seen = new Set();
  let cursor = null;
  for (let page=0;page<10;page++) {
    const params = new URLSearchParams({family:'free-fire',region:'LATAM',section:'recharge',limit:'200'});
    if (cursor) params.set('cursor',cursor);
    const data = await call(env,'GET','/api/v1/catalog?'+params.toString());
    if (!Array.isArray(data.items) || data.items.length > 200) throw new HexzError('HEXZ_INVALID_CATALOG');
    for (const entry of data.items) {
      if (!directProduct(entry) || seen.has(entry.product_id)) continue;
      seen.add(entry.product_id);
      items.push({
        product_id:entry.product_id,sku:typeof entry.sku==='string'?entry.sku.slice(0,100):'',
        name:typeof entry.name==='string'?entry.name.slice(0,150):'',
        price:typeof entry.price==='string'&&pricePattern.test(entry.price)?entry.price:null,
        currency:typeof entry.currency==='string'&&/^[A-Z]{3}$/.test(entry.currency)?entry.currency:null,
        in_stock:entry.in_stock===true && entry.status==='active'
      });
    }
    const next = data.pagination?.next_cursor ?? null;
    if (next === null) {
      catalogCache={fingerprint,items,expires:Date.now()+300000};
      return items;
    }
    if (typeof next!=='string'||!next||next.length>2000||next===cursor) throw new HexzError('HEXZ_INVALID_CATALOG');
    cursor=next;
  }
  throw new HexzError('HEXZ_CATALOG_LIMIT');
}
export function verificationProduct(env,items) {
  // Owner-confirmed 100+10 package. An explicit administrator override may select another direct LATAM product.
  const configured=env.HEXZ_VERIFY_PRODUCT_ID;
  if (!configured) return matchHexzPackage(100,items);
  const matches=items.filter(p=>p.product_id===configured);
  return matches.length===1?matches[0]:null;
}
export async function validateHexzPlayer(env,uid) {
  if (typeof uid!=='string'||!/^\d{8,12}$/.test(uid)) throw new HexzError('HEXZ_BAD_UID',422);
  const product = verificationProduct(env,await catalogHexz(env));
  if (!product) throw new HexzError('HEXZ_PRODUCT_NOT_CONFIGURED',503);
  const data = await call(env,'POST','/api/v1/player/validate',{product_id:product.product_id,target_payload:{player_id:uid}});
  if (data.success!==true || data.product_id!==product.product_id || !['valid','invalid','unverified'].includes(data.status))
    throw new HexzError('HEXZ_INVALID_RESPONSE');
  const retryAfter=Number.isInteger(data.retry_after)&&data.retry_after>0?Math.min(300,data.retry_after):null;
  const nickname=typeof data.player?.name==='string'?data.player.name.trim().slice(0,100):'';
  if (data.status==='valid' && nickname && !/^sandbox (?:player|user)$/i.test(nickname)) {
    return {ok:true,supported:true,verified:true,player:{uid,nickname}};
  }
  if (data.status==='invalid') {
    return {ok:true,supported:true,verified:false,code:data.reason==='wrong_region'?'WRONG_REGION':'INVALID_PLAYER',
      message:data.reason==='wrong_region'?'La cuenta no corresponde a la región del producto.':'El proveedor no pudo confirmar ese UID.'};
  }
  const supported=data.reason!=='not_supported';
  return {ok:true,supported,verified:false,code:'PLAYER_UNVERIFIED',retryAfter,
    message:retryAfter?'El proveedor sigue comprobando el ID. Inténtalo de nuevo en '+retryAfter+' segundos.':'El proveedor todavía no ha confirmado el nombre del jugador.'};
}
export async function orderStatusHexz(env,id) {
  if (typeof id!=='string'||!idPattern.test(id)) throw new HexzError('HEXZ_BAD_ORDER_ID',422);
  const data=await call(env,'GET','/api/v1/orders/'+encodeURIComponent(id));
  if (!data.order || typeof data.order.id!=='string' || !idPattern.test(data.order.id)) throw new HexzError('HEXZ_INVALID_RESPONSE');
  const order=data.order;
  return {
    id:order.id,reference_code:typeof order.reference_code==='string'?order.reference_code.slice(0,100):null,
    status:typeof order.status==='string'?order.status.slice(0,40):null,
    items:Array.isArray(order.items)?order.items.map(i=>({
      product_id:typeof i.product_id==='string'?i.product_id:null,status:typeof i.status==='string'?i.status:null,
      quantity:Number.isSafeInteger(i.quantity)?i.quantity:null,delivered_quantity:Number.isSafeInteger(i.delivered_quantity)?i.delivered_quantity:null,
      waiting_for_stock:i.waiting_for_stock===true,partial_delivery:Boolean(i.partial_delivery)
    })):null
  };
}
// No POST /orders route or stock purchase is connected in this release.
// A future payment-backed dispatcher must persist the exact order payload and idempotency key before sending.
