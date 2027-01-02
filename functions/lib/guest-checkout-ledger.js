// Internal candidate only. Not wired to a public endpoint or a real payment/recarga provider.
// The caller must authenticate payment notifications, verify UID proof and independently
// confirm a bank reference before calling the respective functions.
import {validEvent,validId,validCode,firstName,hmac,personHash,receiptHash} from './yape-live.js';

export const providerMapping=Object.freeze({100:5,310:6,520:7,1060:8,2180:9,5600:10});
const validUid=x=>typeof x==='string'&&/^\d{8,12}$/.test(x);
const okCents=x=>Number.isSafeInteger(x)&&x>0&&x<=9999999;
export const accessDigest=(secret,key)=>hmac(secret,'guest-access:'+key);
const safeView=r=>r&&({id:r.id,uid:r.uid,productId:r.product_id,baseCents:r.base_cents,exactCents:r.exact_cents,status:r.status,expiresAt:r.expires_at});

export async function reserveGuest(db,secret,{key,verified,productId,settings,payer,now}){
  if(!validEvent(key)||!validUid(verified?.uid)||!validId(verified?.id)||verified.expiresAt<=now||
    !Number.isSafeInteger(verified.expiresAt)||!Number.isSafeInteger(now)||!Number.isSafeInteger(productId)||!Object.hasOwn(providerMapping,productId))return null;
  const name=firstName(payer), product=settings?.products?.[productId];
  if(!name||!product?.visible||!okCents(product.cents))return null;
  const hash=await accessDigest(secret,key), proof=await hmac(secret,'verified-uid:'+verified.id), payerHash=await personHash(secret,name);
  await db.prepare("UPDATE guest_checkout_orders SET status='expired' WHERE status='pending' AND expires_at<=?").bind(now).run();
  const previous=await db.prepare('SELECT * FROM guest_checkout_orders WHERE access_hash=?').bind(hash).first();
  if(previous)return previous.uid===verified.uid&&previous.product_id===productId&&previous.payer_hash===payerHash&&previous.proof_hash===proof?safeView(previous):null;
  const start=crypto.getRandomValues(new Uint32Array(1))[0]%10;
  for(let i=0;i<10;i++){
    const exact=product.cents+1+(start+i)%10;
    const row=await db.prepare(`INSERT INTO guest_checkout_orders(id,access_hash,proof_hash,uid,product_id,provider_product_id,base_cents,exact_cents,payer_hash,created_at,expires_at)
      SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS
       (SELECT 1 FROM guest_checkout_orders WHERE exact_cents=? AND created_at>?)
       AND NOT EXISTS(SELECT 1 FROM yape_live_intents WHERE exact_cents=? AND created_at>?)
       AND NOT EXISTS(SELECT 1 FROM yape_live_intents WHERE status IN ('pending','verified'))
       ON CONFLICT DO NOTHING RETURNING *`).bind(crypto.randomUUID(),hash,proof,verified.uid,productId,providerMapping[productId],product.cents,exact,payerHash,now,now+600,exact,now-86400,exact,now-86400).first();
    if(row)return safeView(row);
    const same=await db.prepare('SELECT * FROM guest_checkout_orders WHERE access_hash=?').bind(hash).first();
    if(same)return same.uid===verified.uid&&same.product_id===productId&&same.payer_hash===payerHash&&same.proof_hash===proof?safeView(same):null;
  }
  return null; // no extra cents beyond ten and no second active checkout
}

export async function recordTrustedGuestReceipt(db,secret,{eventId,cents,payer,code,observedAt,now}){
  const name=firstName(payer);
  if(!validEvent(eventId)||!okCents(cents)||!validCode(code)||!name||!Number.isSafeInteger(observedAt)||observedAt<now-120||observedAt>now+30)return false;
  const payerHash=await personHash(secret,name), fingerprint=await receiptHash(secret,name,cents,code);
  try{
    const row=await db.prepare(`INSERT INTO guest_checkout_receipts(id,fingerprint,payer_hash,cents,observed_at,received_at)
     SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM guest_checkout_orders WHERE status='pending'
      AND exact_cents=? AND payer_hash=? AND created_at<=? AND expires_at>?)
     ON CONFLICT DO NOTHING RETURNING id`).bind(eventId,fingerprint,payerHash,cents,observedAt,now,cents,payerHash,observedAt,observedAt).first();
    return Boolean(row);
  }catch{return false;}
}

export async function matchGuestReceipt(db,secret,{id,key,payer,code,now}){
  if(!validId(id)||!validEvent(key)||!validCode(code)||!firstName(payer))return null;
  const hash=await accessDigest(secret,key), name=firstName(payer);
  const existing=await db.prepare('SELECT * FROM guest_checkout_orders WHERE id=? AND access_hash=?').bind(id,hash).first();
  if(!existing||existing.status!=='pending')return safeView(existing);
  const attempt=await db.prepare("UPDATE guest_checkout_orders SET attempts=attempts+1 WHERE id=? AND access_hash=? AND status='pending' AND expires_at>? AND attempts<3 RETURNING *").bind(id,hash,now).first();
  if(!attempt)return null;
  const payerHash=await personHash(secret,name),fingerprint=await receiptHash(secret,name,attempt.exact_cents,code);
  try{
    const row=await db.prepare(`UPDATE guest_checkout_orders AS i SET status='matched',
      receipt_id=(SELECT id FROM guest_checkout_receipts r WHERE r.fingerprint=?)
      WHERE i.id=? AND i.access_hash=? AND i.status='pending' AND i.expires_at>? AND i.payer_hash=?
      AND EXISTS(SELECT 1 FROM guest_checkout_receipts r WHERE r.fingerprint=? AND r.payer_hash=i.payer_hash
       AND r.cents=i.exact_cents AND r.observed_at>=i.created_at AND r.observed_at<i.expires_at
       AND NOT EXISTS(SELECT 1 FROM guest_checkout_orders other WHERE other.receipt_id=r.id))
      RETURNING *`).bind(fingerprint,id,hash,now,payerHash,fingerprint).first();
    if(row)return safeView(row);
  }catch{}
  await db.prepare("UPDATE guest_checkout_orders SET status='review' WHERE id=? AND status='pending' AND attempts>=3").bind(id).run();
  return safeView(await db.prepare('SELECT * FROM guest_checkout_orders WHERE id=? AND access_hash=?').bind(id,hash).first());
}

// The confirmation argument is only a guard for the trusted operator adapter; no public route can call this.
export async function approveGuestPayment(db,secret,{id,bankReference,confirmedInBank}){
  if(!validId(id)||confirmedInBank!==true||typeof bankReference!=='string'||!/^([a-zA-Z0-9.-]){6,80}$/.test(bankReference))return null;
  const referenceHash=await hmac(secret,'bank-operation:'+bankReference.toUpperCase());
  try{
    const row=await db.prepare("UPDATE guest_checkout_orders SET status='approved',bank_reference_hash=? WHERE id=? AND status='matched' RETURNING *").bind(referenceHash,id).first();
    if(row)return safeView(row);
    const same=await db.prepare('SELECT * FROM guest_checkout_orders WHERE id=? AND bank_reference_hash=?').bind(id,referenceHash).first();
    return safeView(same);
  }catch{return null;}
}

// Only the worker that wins this transition may dispatch the provider call. The
// caller must use the saved permanent key on the provider request. If that call
// times out or the worker crashes, do NOT call this function again to send it.
export async function claimDispatch(db,id){
  if(!validId(id))return null;
  const row=await db.prepare("UPDATE guest_checkout_orders SET status='dispatching' WHERE id=? AND status='approved' RETURNING *").bind(id).first();
  if(!row)return null;
  const job=await db.prepare('SELECT idempotency_key FROM guest_checkout_dispatch WHERE order_id=?').bind(id).first();
  return {orderId:id,uid:row.uid,providerProductId:row.provider_product_id,idempotencyKey:job.idempotency_key};
}
export async function markDeliveryUnknown(db,id){
  return Boolean(await db.prepare("UPDATE guest_checkout_orders SET status='delivery_unknown' WHERE id=? AND status='dispatching' RETURNING id").bind(id).first());
}
export async function recordConfirmedDelivery(db,id,providerOrderId){
  if(!validId(id)||typeof providerOrderId!=='string'||!/^[-\w.]{1,100}$/.test(providerOrderId))return null;
  try{return safeView(await db.prepare("UPDATE guest_checkout_orders SET status='delivered',provider_order_id=? WHERE id=? AND status IN ('dispatching','delivery_unknown') RETURNING *").bind(providerOrderId,id).first());}catch{return null;}
}
