import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {onRequest} from '../functions/api/yape-topup.js';
import {firstName,PILOT_HOST} from '../functions/lib/yape-pilot.js';
const host='https://'+PILOT_HOST;
const auth='a'.repeat(64), other='b'.repeat(64);
const device='d'.repeat(64), secret='e'.repeat(64);
const epoch=()=>Math.floor(Date.now()/1000);
const digest=async value=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))).toString('hex');
async function setup(){
 const sql=new DatabaseSync(':memory:');
 sql.exec('PRAGMA foreign_keys=ON;');
 for(const f of ['0002_preview_accounts.sql','0003_preview_wallet.sql','0004_yape_pilot.sql'])sql.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));
 for(const [name,t] of [['carlos',auth],['maria',other]]){
  sql.prepare('INSERT INTO preview_accounts(username,salt,password_hash) VALUES(?,?,?)').run(name,'salt','hash');
  sql.prepare('INSERT INTO preview_sessions(token_hash,username,expires_at) VALUES(?,?,?)').run(await digest(t),name,epoch()+1000);
 }
 const db={prepare(query){return{bind(...args){return{
   async first(){return sql.prepare(query).get(...args)??null;},
   async run(){return sql.prepare(query).run(...args);},
   async all(){return {results:sql.prepare(query).all(...args)};}
 };}};}};
 const env={YAPE_PILOT:'1',YAPE_PILOT_DB:db,YAPE_DEVICE_TOKEN:device,YAPE_MATCH_SECRET:secret};
 async function request(body,opts={}){
 const url=opts.url||host, headers={'Content-Type':'application/json','Origin':url,'Cookie':'__Host-vortex-session='+(opts.cookie??auth),'CF-Connecting-IP':'192.0.2.1'};
 if(opts.bearer)headers.Authorization='Bearer '+opts.bearer;
 const response=await onRequest({request:new Request(url+'/api/yape-topup',{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined}),env:opts.env||env});
 return {status:response.status,body:await response.json()};
 }
 return {request,sql,env};
}
const deposit=async r=>(await r({action:'start',cents:1000,firstName:'Carlos'})).body.order;
const event=(order,code='042',id='1'.repeat(64))=>({action:'receive',id,firstName:'Carlos',cents:order.exactCents,code,observedAt:epoch()});
test('normalize name and preserve code leading zero',()=>{assert.equal(firstName(' Álvaro Pérez '),'alvaro');assert.equal(firstName('12'),null);});
test('preview only, and receiver auth required',async()=>{
 const {request,env}=await setup();
 assert.equal((await request(null,{url:'https://vortexperu.store'})).status,503);
 assert.equal((await request(null,{env:{...env,YAPE_PILOT:'0'}})).status,503);
 assert.equal((await request({action:'ping'},{bearer:'wrong'})).status,401);
 assert.equal((await request({action:'ping'},{bearer:device})).status,200);
});
test('single credit, no duplicate, no second account claim',async()=>{
 const {request,sql}=await setup();
 const order=await deposit(request);assert.ok(order);assert.ok(order.exactCents>1000&&order.exactCents<=1099);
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
 sql.prepare('UPDATE yape_pilot_intents SET expires_at=? WHERE id=?').run(epoch()-1,order.id);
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
test('wallet maximum constraint rolls back receipt reservation and credit',async()=>{
 const {request,sql}=await setup();
 const order=await deposit(request);
 await request(event(order),{bearer:device});
 sql.prepare("UPDATE preview_accounts SET balance_cents=99999999 WHERE username='carlos'").run();
 const response=await request({action:'verify',id:order.id,firstName:'Carlos',code:'042'});
 assert.equal(response.status,503);
 assert.equal(sql.prepare('SELECT status,receipt_id FROM yape_pilot_intents WHERE id=?').get(order.id).receipt_id,null);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM preview_wallet_movements').get().n,0);
});
