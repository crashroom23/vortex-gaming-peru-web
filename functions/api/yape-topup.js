import {readSessionToken, takeAttempt} from './account.js';
import {PILOT_HOST, nowSeconds, validRequested, validExact, validCode, validId, validEvent,
  firstName, hmac, equalSecret, personHash, receiptHash, orderView, configured} from '../lib/yape-pilot.js';

const reply = (body,status=200) => Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const bad = (message,status=400) => reply({message},status);
const ttl = 600;
async function expire(db, now) {
  await db.prepare("UPDATE yape_pilot_intents SET status='expired' WHERE status='pending' AND expires_at<=?").bind(now).run();
}
async function session(request,db,now) {
  const token = await readSessionToken(request);
  return token && await db.prepare('SELECT username FROM preview_sessions WHERE token_hash=? AND expires_at>?').bind(token,now).first();
}
async function limited(db,secret,request,user,now,action) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const scope = 'yape:'+action+':';
  const key = await hmac(secret,ip);
  return await takeAttempt(db,scope+'ip:'+key,now,action==='verify'?12:10) &&
    await takeAttempt(db,scope+'user:'+user,now,action==='verify'?6:5) &&
    await takeAttempt(db,scope+'global',now,action==='verify'?60:50);
}
async function receive(request,env,db,body,now) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ') || !await equalSecret(auth.slice(7),env.YAPE_DEVICE_TOKEN)) return bad('No autorizado.',401);
  if (body.action === 'ping') return reply({ok:true,mode:'pilot'});
  if (!validEvent(body.id) || !validExact(body.cents) || !validCode(body.code) ||
      !Number.isSafeInteger(body.observedAt) || body.observedAt < now-120 || body.observedAt > now+30) {
    return bad('Aviso incompleto o fuera de plazo. Revisión manual.',422);
  }
  const name = firstName(body.firstName);
  if (!name) return bad('Aviso incompleto.',422);
  if (!await takeAttempt(db,'yape:receiver',now,200)) return bad('Límite de avisos.',429);
  const payer = await personHash(env.YAPE_MATCH_SECRET,name);
  const fingerprint = await receiptHash(env.YAPE_MATCH_SECRET,name,body.cents,body.code);
  // Never store the code, full notification, or raw payer name. Exclude unmatched receipts.
  const inserted = await db.prepare(`
    INSERT INTO yape_pilot_receipts(id,fingerprint,payer_hash,cents,observed_at,received_at)
    SELECT ?,?,?,?,?,? WHERE EXISTS (
      SELECT 1 FROM yape_pilot_intents WHERE status='pending' AND exact_cents=? AND payer_hash=?
      AND created_at<=? AND expires_at>?
    ) ON CONFLICT DO NOTHING RETURNING id
  `).bind(body.id,fingerprint,payer,body.cents,body.observedAt,now,body.cents,payer,body.observedAt,body.observedAt).first();
  return reply({ok:true,registered:Boolean(inserted)});
}
async function start(db,username,body,secret,now) {
  const name = firstName(body.firstName);
  if (!name || !validRequested(body.cents)) return bad('Indica un nombre y un monto de S/ 1.00 a S/ 499.00.');
  const existing = await db.prepare("SELECT * FROM yape_pilot_intents WHERE username=? AND status='pending'").bind(username).first();
  if (existing) return reply({order:orderView(existing),existing:true});
  const payer = await personHash(secret,name);
  // Unique odd-cent amount reserved 24 hours; credit exactly what is sent, not a fee.
  const startOffset = crypto.getRandomValues(new Uint32Array(1))[0]%99;
  for(let i=0;i<99;i++) {
    const exact=body.cents+1+(startOffset+i)%99;
    const order = await db.prepare(`
      INSERT INTO yape_pilot_intents(id,username,requested_cents,exact_cents,payer_hash,created_at,expires_at)
      SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS (
        SELECT 1 FROM yape_pilot_intents WHERE exact_cents=? AND created_at>?
      ) ON CONFLICT DO NOTHING RETURNING *
    `).bind(crypto.randomUUID(),username,body.cents,exact,payer,now,now+ttl,exact,now-86400).first();
    if (order) return reply({order:orderView(order)},201);
    const active=await db.prepare("SELECT * FROM yape_pilot_intents WHERE username=? AND status='pending'").bind(username).first();
    if (active) return reply({order:orderView(active),existing:true});
  }
  return bad('No hay un importe disponible. Solicita revisión manual.',409);
}
async function verify(db,username,body,secret,now) {
  if (!validId(body.id) || !validCode(body.code) || !firstName(body.firstName)) return bad('Revisa el nombre y código de 3 dígitos del comprobante.');
  const existing=await db.prepare('SELECT * FROM yape_pilot_intents WHERE id=? AND username=?').bind(body.id,username).first();
  if (!existing) return bad('Solicitud no encontrada.',404);
  if (existing.status!=='pending') return reply({order:orderView(existing)});
  const tried=await db.prepare("UPDATE yape_pilot_intents SET attempts=attempts+1 WHERE id=? AND username=? AND status='pending' AND attempts<3 AND expires_at>? RETURNING *")
    .bind(body.id,username,now).first();
  if (!tried) return bad('Solicitud no disponible. Revisión manual.',409);
  const name=firstName(body.firstName);
  const payer=await personHash(secret,name);
  const fingerprint=await receiptHash(secret,name,tried.exact_cents,body.code);
  // Single atomic update reserves the receipt; trigger credits the existing test wallet.
  // Receipt uniqueness and credit insertion roll back together on error.
  const matched=await db.prepare(`
    UPDATE yape_pilot_intents AS i SET status='credited', receipt_id=(
      SELECT r.id FROM yape_pilot_receipts r WHERE r.fingerprint=? AND r.payer_hash=i.payer_hash
        AND r.cents=i.exact_cents AND r.observed_at>=i.created_at AND r.observed_at<i.expires_at
    ) WHERE i.id=? AND i.username=? AND i.status='pending' AND i.expires_at>? AND i.payer_hash=?
    AND EXISTS(SELECT 1 FROM yape_pilot_receipts r WHERE r.fingerprint=? AND r.payer_hash=i.payer_hash
      AND r.cents=i.exact_cents AND r.observed_at>=i.created_at AND r.observed_at<i.expires_at
      AND NOT EXISTS(SELECT 1 FROM yape_pilot_intents other WHERE other.receipt_id=r.id))
    RETURNING *
  `).bind(fingerprint,body.id,username,now,payer,fingerprint).first();
  if (matched) return reply({order:orderView(matched)});
  const review=await db.prepare("UPDATE yape_pilot_intents SET status='review' WHERE id=? AND username=? AND status='pending' AND attempts>=3 RETURNING *").bind(body.id,username).first();
  const current=review||await db.prepare('SELECT * FROM yape_pilot_intents WHERE id=? AND username=?').bind(body.id,username).first();
  return reply({order:orderView(current),message:current.status==='pending'?'No pudimos confirmar el aviso. Espera antes de reintentar.':'Consulta el estado de tu solicitud.'});
}
export async function onRequest({request,env}) {
  const url=new URL(request.url);
  if(url.hostname!==PILOT_HOST || !configured(env)) return bad('Disponibilidad limitada a la prueba interna.',503);
  const db=env.YAPE_PILOT_DB, now=nowSeconds();
  if(!['GET','POST'].includes(request.method)) return bad('Método no permitido.',405);
  try {
    let body={};
    if(request.method==='POST') {
      if(!request.headers.get('Content-Type')?.startsWith('application/json')) return bad('Formato no válido.',415);
      if(Number(request.headers.get('Content-Length')||0)>2048) return bad('Solicitud extensa.',413);
      const raw=await request.text();
      if(raw.length>2048) return bad('Solicitud extensa.',413);
      try{body=JSON.parse(raw);}catch{return bad('Solicitud inválida.');}
      if(!body||typeof body!=='object'||Array.isArray(body)) return bad('Solicitud inválida.');
      if(body.action==='receive'||body.action==='ping') return await receive(request,env,db,body,now);
      if(request.headers.get('Origin')!==url.origin) return bad('Origen no permitido.',403);
    }
    const user=await session(request,db,now);
    if(!user) return bad('Inicia sesión en la cuenta de pruebas.',401);
    await expire(db,now);
    if(request.method==='GET') {
      const result=await db.prepare('SELECT * FROM yape_pilot_intents WHERE username=? ORDER BY created_at DESC LIMIT 10').bind(user.username).all();
      const balance=await db.prepare('SELECT balance_cents FROM preview_accounts WHERE username=?').bind(user.username).first();
      return reply({mode:'pilot',balanceCents:balance?.balance_cents??0,orders:result.results.map(orderView)});
    }
    if(!['start','verify'].includes(body.action)) return bad('Acción inválida.');
    if(!await limited(db,env.YAPE_MATCH_SECRET,request,user.username,now,body.action)) return bad('Demasiados intentos. Revisión manual o espera 15 minutos.',429);
    return body.action==='start'?await start(db,user.username,body,env.YAPE_MATCH_SECRET,now):await verify(db,user.username,body,env.YAPE_MATCH_SECRET,now);
  } catch {
    return bad('No se pudo procesar. No repitas el pago; solicita revisión manual.',503);
  }
}
