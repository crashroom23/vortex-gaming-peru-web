import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequest} from '../functions/api/yape-live.js';
import {firstName,LIVE_HOST} from '../functions/lib/yape-live.js';
const host='https://'+LIVE_HOST;
const auth='a'.repeat(64), other='b'.repeat(64);
const device='d'.repeat(64), secret='e'.repeat(64);
const epoch=()=>Math.floor(Date.now()/1000);
const digest=async value=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))).toString('hex');
async function setup(){
 const sql=new DatabaseSync(':memory:');
 sql.exec('PRAGMA foreign_keys=ON;');
 for(const f of ['0002_preview_accounts.sql','0003_preview_wallet.sql'])sql.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));
 sql.exec(readFileSync(new URL('../ops/yape/0004_yape_live.sql',import.meta.url),'utf8'));
 sql.prepare('INSERT INTO yape_live_receiver(id,last_seen,credential_hash) VALUES(1,?,?)').run(epoch(),await digest(device));
 for(const [name,t] of [['carlos',auth],['maria',other]]){
  sql.prepare('INSERT INTO preview_accounts(username,salt,password_hash) VALUES(?,?,?)').run(name,'salt','hash');
  sql.prepare('INSERT INTO preview_sessions(token_hash,username,expires_at) VALUES(?,?,?)').run(await digest(t),name,epoch()+1000);
 }
 const db={prepare(query){return{async first(){return sql.prepare(query).get()??null;},async all(){return {results:sql.prepare(query).all()};},bind(...args){return{
   async first(){return sql.prepare(query).get(...args)??null;},
   async run(){return sql.prepare(query).run(...args);},
   async all(){return {results:sql.prepare(query).all(...args)};}
 };}};}};
 const env={VORTEX_STOREFRONT_MODE:'legacy',YAPE_LIVE_MODE:'auto',VORTEX_WALLET_DB:db,YAPE_LIVE_MATCH_SECRET:secret,VORTEX_ADMIN_KEY:'f'.repeat(64),YAPE_LIVE_RECIPIENT_PHONE:'900000000',YAPE_LIVE_RECIPIENT_NAME:'Titular de prueba'};
 async function request(body,opts={}){
 const url=opts.url||host, headers={'Content-Type':'application/json','Origin':url,'Cookie':'__Host-vortex-session='+(opts.cookie??auth),'CF-Connecting-IP':'192.0.2.1'};
 if(opts.bearer)headers.Authorization='Bearer '+opts.bearer;
 const response=await onRequest({request:new Request(url+'/api/yape-live',{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined}),env:opts.env||env});
 return {status:response.status,body:await response.json()};
 }
 return {request,sql,env};
}
const deposit=async r=>(await r({action:'start',cents:1000,firstName:'Carlos'})).body.order;
const event=(order,code='042',id='1'.repeat(64))=>({action:'receive',id,firstName:'Carlos',cents:order.exactCents,code,observedAt:epoch()});
test('normalize name and preserve code leading zero',()=>{assert.equal(firstName(' Álvaro Pérez '),'alvaro');assert.equal(firstName('12'),null);});
test('production host and explicit configuration required',async()=>{
 const {request,env}=await setup();
 assert.equal((await request(null,{url:'https://preview-yape-auto.vortex-gaming-peru-web.pages.dev'})).status,503);
 assert.equal((await request(null,{env:{...env,YAPE_LIVE_MODE:'off'}})).status,503);
 assert.equal((await request({action:'ping'},{bearer:'wrong'})).status,401);
 assert.equal((await request({action:'ping'},{bearer:device})).status,200);
});
test('single credit, no duplicate, no second account claim',async()=>{
 const {request,sql}=await setup();
 const order=await deposit(request);assert.ok(order);assert.ok(order.exactCents>1000&&order.exactCents<=1010);
 const second=await deposit(request);assert.equal(second.id,order.id);
 assert.equal((await request(event(order),{bearer:device})).body.registered,true);
 assert.equal((await request(event(order),{bearer:device})).body.registered,false);
 assert.equal((await request(event(order,'042','2'.repeat(64)),{bearer:device})).body.registered,false);
 const verify={action:'verify',id:order.id,firstName:'Carlos',code:'042'};
 assert.equal((await request(verify,{cookie:other})).status,404);
 const result=await request(verify);assert.equal(result.status,200);assert.equal(result.body.order.status,'credited');
 assert.equal((await request(verify)).body.order.status,'credited');
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM preview_wallet_movements').get().n,1);
 assert.equal((await request(null)).body.balanceCents,order.exactCents);
});
test('mismatch, code guesses and late event never credit',async()=>{
 const {request,sql}=await setup();
 const order=await deposit(request);
 const stale={...event(order),observedAt:epoch()-121};
 assert.equal((await request(stale,{bearer:device})).status,422);
 assert.equal((await request({...event(order),firstName:'Maria'},{bearer:device})).body.registered,false);
 assert.equal((await request({...event(order),cents:order.exactCents+1},{bearer:device})).body.registered,false);
 assert.equal((await request(event(order),{bearer:device})).body.registered,true);
 for(let i=0;i<3;i++){
  const result=await request({action:'verify',id:order.id,firstName:'Carlos',code:'999'});
  assert.equal(result.body.order.status,i===2?'review':'pending');
 }
 assert.equal((await request({action:'verify',id:order.id,firstName:'Carlos',code:'042'})).body.order.status,'review');
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM preview_wallet_movements').get().n,0);
});
test('expired intent cannot be credited',async()=>{
 const {request,sql}=await setup();
 const order=await deposit(request);
 await request(event(order),{bearer:device});
 sql.prepare('UPDATE yape_live_intents SET expires_at=? WHERE id=?').run(epoch()-1,order.id);
 assert.equal((await request({action:'verify',id:order.id,firstName:'Carlos',code:'042'})).body.order.status,'expired');
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM preview_wallet_movements').get().n,0);
});
test('two simultaneous users get distinct reserved amounts',async()=>{
 const {request}=await setup();
 const a=await deposit(request);
 const b=(await request({action:'start',cents:1000,firstName:'Carlos'},{cookie:other})).body.order;
 assert.notEqual(a.exactCents,b.exactCents);
});
test('no session, no untrusted origin, no six digit code',async()=>{
 const {request}=await setup();
 assert.equal((await request(null,{cookie:''})).status,401);
 const order=await deposit(request);
 assert.equal((await request({...event(order),code:'123456'},{bearer:device})).status,422);
 assert.equal((await request({action:'verify',id:order.id,firstName:'Carlos',code:'123456'})).status,400);
});
test('wallet maximum constraint preserves matched receipt without credit',async()=>{
 const {request,sql}=await setup();
 const order=await deposit(request);
 await request(event(order),{bearer:device});
 sql.prepare("UPDATE preview_accounts SET balance_cents=99999999 WHERE username='carlos'").run();
 const response=await request({action:'verify',id:order.id,firstName:'Carlos',code:'042'});
 assert.equal(response.status,200);
 assert.equal(response.body.order.status,'verified');
 assert.ok(sql.prepare('SELECT status,receipt_id FROM yape_live_intents WHERE id=?').get(order.id).receipt_id);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM preview_wallet_movements').get().n,0);
});

test('listener must be online before new deposits; ordinary ping is not a heartbeat',async()=>{
 const {request,sql}=await setup();
 sql.prepare('UPDATE yape_live_receiver SET last_seen=?').run(epoch()-181);
 assert.equal((await request(null)).body.receiverReady,false);
 assert.equal((await request({action:'ping'},{bearer:device})).status,200);
 assert.equal((await request({action:'start',cents:1000,firstName:'Carlos'})).status,503);
 await request({action:'ping',listenerActive:true},{bearer:device});
 assert.equal((await request({action:'start',cents:1000,firstName:'Carlos'})).status,201);
});
test('review mode reserves receipt but credits only with independent operator confirmation',async()=>{
 const {request,sql,env}=await setup(),review={...env,YAPE_LIVE_MODE:'review'};
 const order=(await request({action:'start',cents:1000,firstName:'Carlos'},{env:review})).body.order;
 await request(event(order),{bearer:device,env:review});
 const verified=await request({action:'verify',id:order.id,firstName:'Carlos',code:'042'},{env:review});
 assert.equal(verified.body.order.status,'verified');
 assert.equal((await request(null,{env:review})).body.balanceCents,0);
 const approve={action:'approve',id:order.id,reference:'OPER-1234',confirmedInYape:true};
 assert.equal((await request(approve,{env:review,bearer:device})).status,401);
 assert.equal((await request({...approve,confirmedInYape:false},{env:review,bearer:review.VORTEX_ADMIN_KEY})).status,400);
 assert.equal((await request(approve,{env:review,bearer:review.VORTEX_ADMIN_KEY})).body.order.status,'credited');
 assert.equal((await request(approve,{env:review,bearer:review.VORTEX_ADMIN_KEY})).body.order.status,'credited');
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM preview_wallet_movements').get().n,1);
});
test('rolling per-account automatic cap preserves verified receipt without excess credit',async()=>{
 const {request,sql}=await setup();
 for(let i=0;i<3;i++){
  const order=(await request({action:'start',cents:1900,firstName:'Carlos'})).body.order;
  const code=String(i+100);
  await request(event(order,code,String(i+1).repeat(64)),{bearer:device});
  const result=await request({action:'verify',id:order.id,firstName:'Carlos',code});
  assert.equal(result.body.order.status,i===2?'verified':'credited');
 }
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM preview_wallet_movements').get().n,2);
 assert.ok((await request(null)).body.balanceCents<=5000);
});
test('production rejects pilot token and missing recipient details',async()=>{
 const {request,env}=await setup();
 assert.equal((await request({action:'ping'},{bearer:'a'.repeat(64)})).status,401);
 assert.equal((await request(null,{env:{...env,YAPE_LIVE_RECIPIENT_PHONE:''}})).status,503);
 assert.equal((await request(null,{env:{...env,VORTEX_ADMIN_KEY:secret}})).status,503);
});
test('manual approval cannot credit two different receipts using same bank reference',async()=>{
 const {request,sql,env}=await setup(),review={...env,YAPE_LIVE_MODE:'review'};
 for(let i=0;i<2;i++){
  const cookie=i?other:auth;
  const order=(await request({action:'start',cents:1000,firstName:'Carlos'},{env:review,cookie})).body.order;
  await request(event(order,'042',String(i+1).repeat(64)),{bearer:device,env:review});
  assert.equal((await request({action:'verify',id:order.id,firstName:'Carlos',code:'042'},{env:review,cookie})).body.order.status,'verified');
  const result=await request({action:'approve',id:order.id,reference:'OPER-5678',confirmedInYape:true},{env:review,bearer:review.VORTEX_ADMIN_KEY});
  assert.equal(result.status,i?409:200);
 }
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM preview_wallet_movements').get().n,1);
});

test('setup mode allows only authenticated receiver ping; real deposits remain disabled',async()=>{
 const {request,sql,env}=await setup(),enroll={YAPE_LIVE_MODE:'setup',VORTEX_WALLET_DB:env.VORTEX_WALLET_DB,VORTEX_ADMIN_KEY:env.VORTEX_ADMIN_KEY};
 assert.equal((await request(null,{env:enroll})).status,503);
 assert.equal((await request({action:'ping'},{env:enroll,bearer:'wrong'})).status,401);
 assert.equal((await request({action:'ping',listenerActive:true},{env:enroll,bearer:device})).status,200);
 assert.equal((await request({action:'start',cents:1000,firstName:'Carlos'},{env:enroll})).status,503);
 assert.equal((await request({action:'receive',id:'1'.repeat(64),firstName:'Carlos',cents:1055,code:'042',observedAt:epoch()},{env:enroll,bearer:device})).status,503);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM preview_wallet_movements').get().n,0);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM yape_live_receipts').get().n,0);
});

test('pairing only in setup, rotates previous token; hash only and no payments',async()=>{
 const {request,sql,env}=await setup(),enroll={...env,YAPE_LIVE_MODE:'setup'};
 assert.equal((await request({action:'pair'},{env:enroll,bearer:device})).status,401);
 assert.equal((await request({action:'pair'},{bearer:env.VORTEX_ADMIN_KEY})).status,400);
 const p=await request({action:'pair'},{env:enroll,bearer:env.VORTEX_ADMIN_KEY});
 assert.equal(p.status,200);assert.match(p.body.token,/^[0-9a-f]{64}$/);
 assert.equal(sql.prepare('SELECT credential_hash FROM yape_live_receiver').get().credential_hash,await digest(p.body.token));
 assert.equal((await request({action:'ping'},{env:enroll,bearer:device})).status,401);
 assert.equal((await request({action:'setup-status'},{env:enroll,bearer:env.VORTEX_ADMIN_KEY})).body.receiverReady,false);
 assert.equal((await request({action:'ping',listenerActive:true},{env:enroll,bearer:p.body.token})).status,200);
 assert.equal((await request({action:'setup-status'},{env:enroll,bearer:env.VORTEX_ADMIN_KEY})).body.receiverReady,true);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM preview_wallet_movements').get().n,0);
});
test('no fallback to shared orders database',async()=>{
 const {request,env}=await setup();
 assert.equal((await request(null,{env:{...env,VORTEX_WALLET_DB:null,ORDERS_DB:env.VORTEX_WALLET_DB}})).status,503);
});

test('ten reserved amounts are exhausted without charging above ten cents',async()=>{
 const {request,sql}=await setup();
 for(let i=1;i<=10;i++){
  sql.prepare("INSERT INTO yape_live_intents(id,username,requested_cents,exact_cents,payer_hash,created_at,expires_at,status) VALUES(?,?,?,?,?,?,?,'expired')").run(crypto.randomUUID(),'carlos',1000,1000+i,'f'.repeat(64),epoch()-1000,epoch()-400);
 }
 const result=await request({action:'start',cents:1000,firstName:'Carlos'});
 assert.equal(result.status,409);
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM yape_live_intents WHERE status='pending'").get().n,0);
});

test('new storefront defaults to paused deposits with no recipient disclosure',async()=>{
 const {request,env}=await setup(); const paused={...env,VORTEX_STOREFRONT_MODE:undefined};
 const status=await request(null,{env:paused}); assert.equal(status.body.acceptingNew,false); assert.equal(status.body.recipientPhone,null);
 assert.equal((await request({action:'start',cents:1000,firstName:'Carlos'},{env:paused})).status,403);
});
test('an existing wallet receipt requires review while new deposits are paused',async()=>{
 const {request,env}=await setup(); const order=await deposit(request); const paused={...env,VORTEX_STOREFRONT_MODE:undefined};
 assert.equal((await request(event(order),{bearer:device,env:paused})).body.registered,true);
 assert.equal((await request({action:'verify',id:order.id,firstName:'Carlos',code:'042'},{env:paused})).body.order.status,'verified');
 assert.equal((await request(null,{env:paused})).body.balanceCents,0);
});
