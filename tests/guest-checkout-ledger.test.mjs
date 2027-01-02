import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {reserveGuest,recordTrustedGuestReceipt,matchGuestReceipt,approveGuestPayment,claimDispatch,markDeliveryUnknown,recordConfirmedDelivery} from '../functions/lib/guest-checkout-ledger.js';
import {personHash,receiptHash,hmac} from '../functions/lib/yape-live.js';
const secret='e'.repeat(64),now=Math.floor(Date.now()/1000),key='a'.repeat(64),other='b'.repeat(64);
const settings={products:{100:{cents:350,visible:true},310:{cents:981,visible:true},220:{cents:680,visible:true}}};
const proof=(uid='123456789')=>({id:crypto.randomUUID(),uid,expiresAt:now+300});
function setup(){
 const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON;');
 for(const path of ['../migrations/0002_preview_accounts.sql','../migrations/0003_preview_wallet.sql','../ops/yape/0004_yape_live.sql','../ops/yape/0005_guest_order_ledger.sql'])sql.exec(readFileSync(new URL(path,import.meta.url),'utf8'));
 const db={prepare(query){return {bind(...args){return{async first(){return sql.prepare(query).get(...args)??null;},async run(){return sql.prepare(query).run(...args);}}}}}};
 return {sql,db};
}
async function order(db,k=key,verified=proof(),productId=100){return reserveGuest(db,secret,{key:k,verified,productId,settings,payer:'Carlos',now});}
async function notify(db,o,eventId='1'.repeat(64),code='042'){return recordTrustedGuestReceipt(db,secret,{eventId,cents:o.exactCents,payer:'Carlos',code,observedAt:now,now});}
async function match(db,o,k=key,code='042'){return matchGuestReceipt(db,secret,{id:o.id,key:k,payer:'Carlos',code,now});}
async function approve(db,o,ref='BANK-001'){return approveGuestPayment(db,secret,{id:o.id,bankReference:ref,confirmedInBank:true});}

test('server-side price, six mapped products, one to ten cents and one active UID/order proof',async()=>{
 const {db,sql}=setup(),v=proof();const o=await order(db,key,v);
 assert.ok(o.exactCents>=351&&o.exactCents<=360);
 assert.equal(o.baseCents,350);assert.equal((await order(db,key,v)).id,o.id);
 assert.equal(await order(db,key,v,310),null);
 assert.equal(await order(db,other,proof(v.uid)),null);
 assert.equal(await order(db,other,proof('987654321'),220),null);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM guest_checkout_orders').get().n,1);
});
test('fake code or screenshot with no authentic notification never approves or dispatches',async()=>{
 const {db}=setup(),o=await order(db);
 assert.equal((await match(db,o)).status,'pending');
 assert.equal(await approve(db,o),null);assert.equal(await claimDispatch(db,o.id),null);
 assert.equal(await match(db,o,other),null);
 assert.equal((await match(db,o)).status,'pending');
 assert.equal((await match(db,o)).status,'review');
});
test('duplicate notification and same receipt can never pay a second order',async()=>{
 const {db,sql}=setup(),o=await order(db),o2=await order(db,other,proof('987654321'));
 assert.notEqual(o.exactCents,o2.exactCents);
 assert.equal(await notify(db,o),true);assert.equal(await notify(db,o),false);
 assert.equal(await notify(db,o,'2'.repeat(64)),false); // same fingerprint, new ID
 assert.equal((await match(db,o2,other)).status,'pending');
 assert.equal((await match(db,o)).status,'matched');
 assert.equal((await match(db,o)).status,'matched');
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM guest_checkout_orders WHERE status=\'matched\'').get().n,1);
});
test('the same bank reference is not valid on two matched orders',async()=>{
 const {db}=setup(),a=await order(db),b=await order(db,other,proof('987654321'));
 await notify(db,a);await notify(db,b,'2'.repeat(64),'043');
 await match(db,a);await match(db,b,other,'043');
 assert.equal((await approve(db,a)).status,'approved');
 assert.equal(await approve(db,b,'bank-001'),null);
});
test('two concurrent dispatch attempts get exactly one permanent idempotency key; unknown result never retries',async()=>{
 const {db,sql}=setup(),o=await order(db);await notify(db,o);await match(db,o);await approve(db,o);
 const winners=(await Promise.all([claimDispatch(db,o.id),claimDispatch(db,o.id)])).filter(Boolean);
 assert.equal(winners.length,1);assert.equal(winners[0].providerProductId,5);
 assert.equal(winners[0].idempotencyKey,'vortex-guest-'+o.id);
 assert.equal(await markDeliveryUnknown(db,o.id),true);
 assert.equal(await claimDispatch(db,o.id),null);
 assert.equal((await recordConfirmedDelivery(db,o.id,'provider-original')).status,'delivered');
 assert.equal(await claimDispatch(db,o.id),null);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM guest_checkout_dispatch').get().n,1);
});
test('legacy and guest receipt identities and bank references cannot overlap',async()=>{
 const {db,sql}=setup();
 const ph=await personHash(secret,'Carlos'),fp=await receiptHash(secret,'Carlos',1001,'042');
 sql.prepare('INSERT INTO yape_live_receipts VALUES (?,?,?,?,?,?)').run('1'.repeat(64),fp,ph,1001,now,now);
 assert.throws(()=>sql.prepare('INSERT INTO guest_checkout_receipts VALUES (?,?,?,?,?,?)').run('2'.repeat(64),fp,ph,1001,now,now));
 sql.prepare('INSERT INTO preview_accounts(username,salt,password_hash) VALUES(?,?,?)').run('carlos','salt','hash');
 const bank=await hmac(secret,'bank-operation:BANK-001');
 sql.prepare("INSERT INTO yape_live_intents(id,username,requested_cents,exact_cents,payer_hash,created_at,expires_at,status,receipt_id,bank_reference_hash,credited_at) VALUES(?,?,?,?,?,?,?,'credited',?,?,?)").run(crypto.randomUUID(),'carlos',1000,1001,ph,now-100,now-50,'1'.repeat(64),bank,now-40);
 const o=await order(db);await notify(db,o,'3'.repeat(64));await match(db,o);
 assert.equal(await approve(db,o),null);
 const receipt=sql.prepare('SELECT * FROM guest_checkout_receipts').get();
 assert.throws(()=>sql.prepare('INSERT INTO yape_live_receipts VALUES (?,?,?,?,?,?)').run(receipt.id,receipt.fingerprint,ph,1001,now,now));
});
test('expired orders and manipulated UID, price or direct status transition are rejected',async()=>{
 const {db,sql}=setup(),o=await order(db);
 assert.throws(()=>sql.prepare('UPDATE guest_checkout_orders SET uid=? WHERE id=?').run('987654321',o.id));
 assert.throws(()=>sql.prepare('UPDATE guest_checkout_orders SET exact_cents=999 WHERE id=?').run(o.id));
 assert.throws(()=>sql.prepare("UPDATE guest_checkout_orders SET status='delivered' WHERE id=?").run(o.id));
 const late=await matchGuestReceipt(db,secret,{id:o.id,key,payer:'Carlos',code:'042',now:now+601});assert.equal(late,null);
});
