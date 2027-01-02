import {readSessionToken, takeAttempt} from './account.js';
import {LIVE_HOST, nowSeconds, validRequested, validExact, validCode, validId, validEvent,
  firstName, hmac, equalSecret, receiverDigest, receiverToken, personHash, receiptHash, orderView, configured} from '../lib/yape-live.js';

const reply = (body,status=200) => Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const bad = (message,status=400) => reply({message},status);
const ttl = 600;
const acceptingNewDeposits = env => env.VORTEX_STOREFRONT_MODE === 'legacy';
const maxExtraCents = 10;
async function heartbeat(db,now,credentialHash){await db.prepare('UPDATE yape_live_receiver SET last_seen=? WHERE id=1 AND credential_hash=?').bind(now,credentialHash).run();}
async function receiverReady(db,now){const row=await db.prepare('SELECT last_seen FROM yape_live_receiver WHERE id=1').first();return Boolean(row&&row.last_seen>=now-180);}
async function expire(db, now) {
  await db.prepare("UPDATE yape_live_intents SET status='expired' WHERE status='pending' AND expires_at<=?").bind(now).run();
}
async function session(request,db,now) {
  const token = await readSessionToken(request);
  return token && await db.prepare('SELECT username FROM preview_sessions WHERE token_hash=? AND expires_at>?').bind(token,now).first();
}
async function limited(db,secret,request,user,now,action) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const scope = 'yape-live:'+action+':';
  const key = await hmac(secret,ip);
  return await takeAttempt(db,scope+'ip:'+key,now,action==='verify'?12:10) &&
    await takeAttempt(db,scope+'user:'+user,now,action==='verify'?6:5) &&
    await takeAttempt(db,scope+'global',now,action==='verify'?60:50);
}
async function receive(request,env,db,body,now) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ') || !validEvent(auth.slice(7))) return bad('No autorizado.',401);
  const credentialHash=await receiverDigest(auth.slice(7));
  const enrolled=await db.prepare('SELECT credential_hash FROM yape_live_receiver WHERE id=1').first();
  if(!enrolled || !await equalSecret(credentialHash,enrolled.credential_hash)) return bad('No autorizado.',401);
  if (body.action === 'ping') {if(body.listenerActive===true) await heartbeat(db,now,credentialHash);return reply({ok:true,mode:env.YAPE_LIVE_MODE});}
  if (!validEvent(body.id) || !validExact(body.cents) || !validCode(body.code) ||
      !Number.isSafeInteger(body.observedAt) || body.observedAt < now-120 || body.observedAt > now+30) {
    return bad('Aviso incompleto o fuera de plazo. Revisión manual.',422);
  }
  const name = firstName(body.firstName);
  if (!name) return bad('Aviso incompleto.',422);
  if (!await takeAttempt(db,'yape-live:receiver',now,200)) return bad('Límite de avisos.',429);
  await heartbeat(db,now,credentialHash);
  const payer = await personHash(env.YAPE_LIVE_MATCH_SECRET,name);
  const fingerprint = await receiptHash(env.YAPE_LIVE_MATCH_SECRET,name,body.cents,body.code);
  // Never store the code, full notification, or raw payer name. Exclude unmatched receipts.
  const inserted = await db.prepare(`
    INSERT INTO yape_live_receipts(id,fingerprint,payer_hash,cents,observed_at,received_at)
    SELECT ?,?,?,?,?,? WHERE EXISTS (
      SELECT 1 FROM yape_live_intents WHERE status='pending' AND exact_cents=? AND payer_hash=?
      AND created_at<=? AND expires_at>?
    ) ON CONFLICT DO NOTHING RETURNING id
  `).bind(body.id,fingerprint,payer,body.cents,body.observedAt,now,body.cents,payer,body.observedAt,body.observedAt).first();
  return reply({ok:true,registered:Boolean(inserted)});
}
async function start(db,username,body,secret,now) {
  const name = firstName(body.firstName);
  if (!name || !validRequested(body.cents)) return bad('Indica un nombre y un monto de S/ 10.00 a S/ 19.00.');
  const existing = await db.prepare("SELECT * FROM yape_live_intents WHERE username=? AND status IN ('pending','verified')").bind(username).first();
  if (existing) return reply({order:orderView(existing),existing:true});
  if(!await receiverReady(db,now)) return bad('Receptor no disponible. No envíes dinero; usa la recarga por WhatsApp.',503);
  const payer = await personHash(secret,name);
  // Unique odd-cent amount reserved 24 hours; credit exactly what is sent, not a fee.
  const startOffset = crypto.getRandomValues(new Uint32Array(1))[0]%maxExtraCents;
  for(let i=0;i<maxExtraCents;i++) {
    const exact=body.cents+1+(startOffset+i)%maxExtraCents;
    const order = await db.prepare(`
      INSERT INTO yape_live_intents(id,username,requested_cents,exact_cents,payer_hash,created_at,expires_at)
      SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS (
        SELECT 1 FROM yape_live_intents WHERE exact_cents=? AND created_at>?
      ) ON CONFLICT DO NOTHING RETURNING *
    `).bind(crypto.randomUUID(),username,body.cents,exact,payer,now,now+ttl,exact,now-86400).first();
    if (order) return reply({order:orderView(order)},201);
    const active=await db.prepare("SELECT * FROM yape_live_intents WHERE username=? AND status IN ('pending','verified')").bind(username).first();
    if (active) return reply({order:orderView(active),existing:true});
  }
  return bad('No hay un importe disponible. Solicita revisión manual.',409);
}
async function verify(db,username,body,secret,now,mode) {
  if (!validId(body.id) || !validCode(body.code) || !firstName(body.firstName)) return bad('Revisa el nombre y código de 3 dígitos del comprobante.');
  const existing=await db.prepare('SELECT * FROM yape_live_intents WHERE id=? AND username=?').bind(body.id,username).first();
  if (!existing) return bad('Solicitud no encontrada.',404);
  if (existing.status!=='pending') return reply({order:orderView(existing)});
  const tried=await db.prepare("UPDATE yape_live_intents SET attempts=attempts+1 WHERE id=? AND username=? AND status='pending' AND attempts<3 AND expires_at>? RETURNING *")
    .bind(body.id,username,now).first();
  if (!tried) return bad('Solicitud no disponible. Revisión manual.',409);
  const name=firstName(body.firstName);
  const payer=await personHash(secret,name);
  const fingerprint=await receiptHash(secret,name,tried.exact_cents,body.code);
  // Reserve a receipt first. Wallet credit occurs only on a verified-to-credited transition.
  const matched=await db.prepare(`
    UPDATE yape_live_intents AS i SET status='verified', receipt_id=(
      SELECT r.id FROM yape_live_receipts r WHERE r.fingerprint=? AND r.payer_hash=i.payer_hash
        AND r.cents=i.exact_cents AND r.observed_at>=i.created_at AND r.observed_at<i.expires_at
    ) WHERE i.id=? AND i.username=? AND i.status='pending' AND i.expires_at>? AND i.payer_hash=?
    AND EXISTS(SELECT 1 FROM yape_live_receipts r WHERE r.fingerprint=? AND r.payer_hash=i.payer_hash
      AND r.cents=i.exact_cents AND r.observed_at>=i.created_at AND r.observed_at<i.expires_at
      AND NOT EXISTS(SELECT 1 FROM yape_live_intents other WHERE other.receipt_id=r.id))
    RETURNING *
  `).bind(fingerprint,body.id,username,now,payer,fingerprint).first();
  if (matched) {
    if(mode==='auto') {
      // Receipt and wallet credit are idempotent. If a cap/constraint blocks credit, retain verified for review.
      try {
        const credited=await db.prepare("UPDATE yape_live_intents SET status='credited',credited_at=? WHERE id=? AND status='verified' RETURNING *").bind(now,matched.id).first();
        if(credited) return reply({order:orderView(credited)});
      } catch {}
    }
    return reply({order:orderView(matched),message:'Aviso confirmado. Abono pendiente de revisión.'});
  }
  const review=await db.prepare("UPDATE yape_live_intents SET status='review' WHERE id=? AND username=? AND status='pending' AND attempts>=3 RETURNING *").bind(body.id,username).first();
  const current=review||await db.prepare('SELECT * FROM yape_live_intents WHERE id=? AND username=?').bind(body.id,username).first();
  return reply({order:orderView(current),message:current.status==='pending'?'No pudimos confirmar el aviso. Espera antes de reintentar.':'Consulta el estado de tu solicitud.'});
}
async function administer(request,env,db,body,now) {
  const key=request.headers.get('Authorization')||'';
  if (!key.startsWith('Bearer ') || !await equalSecret(key.slice(7),env.VORTEX_ADMIN_KEY)) return bad('No autorizado.',401);
  if (!await takeAttempt(db,'yape-live:reviewer',now,60)) return bad('Límite de revisiones.',429);
  if (body.action==='queue') {
    const rows=await db.prepare("SELECT id,username,exact_cents,created_at,status FROM yape_live_intents WHERE status IN ('verified','review','expired') ORDER BY created_at DESC LIMIT 100").all();
    return reply({orders:rows.results});
  }
  if (!validId(body.id) || body.confirmedInYape!==true || typeof body.reference!=='string' || !/^[a-zA-Z0-9.-]{6,80}$/.test(body.reference)) return bad('Verifica el movimiento real y su referencia única.');
  const reference=await hmac(env.YAPE_LIVE_MATCH_SECRET,'bank-operation:'+body.reference.toUpperCase());
  const existing=await db.prepare('SELECT * FROM yape_live_intents WHERE id=?').bind(body.id).first();
  if(!existing) return bad('Solicitud no encontrada.',404);
  if(existing.status==='credited') return reply({order:orderView(existing)});
  if(existing.status!=='verified') return bad('Requiere conciliación manual fuera de este flujo.',409);
  const row=await db.prepare("UPDATE yape_live_intents SET status='credited', credited_at=?,bank_reference_hash=? WHERE id=? AND status='verified' AND NOT EXISTS (SELECT 1 FROM yape_live_intents WHERE bank_reference_hash=?) RETURNING *").bind(now,reference,body.id,reference).first();
  return row?reply({order:orderView(row)}):bad('La referencia ya fue utilizada o el estado cambió.',409);
}
export async function onRequest({request,env}) {
  const url=new URL(request.url);
  const setup=env.YAPE_LIVE_MODE==='setup' && env.VORTEX_WALLET_DB && typeof env.VORTEX_ADMIN_KEY==='string' && env.VORTEX_ADMIN_KEY.length>=32 && env.VORTEX_ADMIN_KEY.length<=256;
  if(url.hostname!==LIVE_HOST || (!setup && !configured(env))) return bad('Recarga Yape no habilitada.',503);
  // Enrollment checks the merchant receiver without enabling deposits or exposing payment details.
  if(setup && request.method!=='POST') return bad('Recarga Yape no habilitada.',503);
  const db=env.VORTEX_WALLET_DB, now=nowSeconds();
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
      if(setup && ['pair','setup-status'].includes(body.action)) {
        if(request.headers.get('Origin')!==url.origin) return bad('Origen no permitido.',403);
        const admin=request.headers.get('Authorization')||'';
        if(!admin.startsWith('Bearer ') || !await equalSecret(admin.slice(7),env.VORTEX_ADMIN_KEY)) return bad('No autorizado.',401);
        if(body.action==='setup-status') return reply({receiverReady:await receiverReady(db,now),mode:'setup'});
        if(!await takeAttempt(db,'yape-live:pair',now,3)) return bad('Espera antes de vincular de nuevo.',429);
        const token=receiverToken(), hash=await receiverDigest(token);
        await db.prepare('INSERT INTO yape_live_receiver(id,last_seen,credential_hash) VALUES(1,0,?) ON CONFLICT(id) DO UPDATE SET last_seen=0,credential_hash=excluded.credential_hash').bind(hash).run();
        return reply({token,mode:'setup',message:'Token generado; guárdalo solo en el receptor. El anterior quedó invalidado.'});
      }
      if(setup && body.action!=='ping') return bad('Recarga Yape no habilitada.',503);
      if(body.action==='receive'||body.action==='ping') return await receive(request,env,db,body,now);
      if(request.headers.get('Origin')!==url.origin) return bad('Origen no permitido.',403);
      if(body.action==='queue'||body.action==='approve') return await administer(request,env,db,body,now);
    }
    const user=await session(request,db,now);
    if(!user) return bad('Inicia sesión en tu cuenta.',401);
    await expire(db,now);
    if(request.method==='GET') {
      const result=await db.prepare('SELECT * FROM yape_live_intents WHERE username=? ORDER BY created_at DESC LIMIT 10').bind(user.username).all();
      const balance=await db.prepare('SELECT balance_cents FROM preview_accounts WHERE username=?').bind(user.username).first();
      return reply({enabled:true,acceptingNew:acceptingNewDeposits(env),receiverReady:await receiverReady(db,now),mode:env.YAPE_LIVE_MODE,recipientName:acceptingNewDeposits(env)?env.YAPE_LIVE_RECIPIENT_NAME:null,recipientPhone:acceptingNewDeposits(env)?env.YAPE_LIVE_RECIPIENT_PHONE:null,balanceCents:balance?.balance_cents??0,orders:result.results.map(orderView)});
    }
    if(!['start','verify'].includes(body.action)) return bad('Acción inválida.');
    if(body.action==='start' && !acceptingNewDeposits(env)) return bad('Nuevos abonos suspendidos. Si ya pagaste, conserva tu comprobante y consulta el pedido existente.',403);
    if(!await limited(db,env.YAPE_LIVE_MATCH_SECRET,request,user.username,now,body.action)) return bad('Demasiados intentos. Revisión manual o espera 15 minutos.',429);
    return body.action==='start'?await start(db,user.username,body,env.YAPE_LIVE_MATCH_SECRET,now):await verify(db,user.username,body,env.YAPE_LIVE_MATCH_SECRET,now,acceptingNewDeposits(env)?env.YAPE_LIVE_MODE:'review');
  } catch {
    return bad('No se pudo procesar. No repitas el pago; solicita revisión manual.',503);
  }
}
