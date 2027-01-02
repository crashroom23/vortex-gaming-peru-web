import {test} from 'node:test';
import assert from 'node:assert/strict';
import {onRequest as settings} from '../functions/api/site-settings.js';
import {onRequest as purchase} from '../functions/api/recargas/buy.js';
import {onRequest as roulette} from '../functions/api/roulette.js';
import {onRequest as wallet} from '../functions/api/wallet.js';
import {readFileSync} from 'node:fs';
const host='https://vortexperu.store';
const req=(path,body)=>new Request(host+path,body?{method:'POST',headers:{'Content-Type':'application/json','Origin':host},body:JSON.stringify(body)}:{});
test('public storefront settings redact actual payment recipient and QR by default',async()=>{
 const r=await settings({request:req('/api/site-settings'),env:{}});
 assert.equal(r.status,200); assert.deepEqual((await r.json()).settings.payment,{whatsapp:'',qr:'',yapeNumber:''});
});
test('no public supplier purchase or secondary wallet purchase is available',async()=>{
 assert.equal((await purchase({request:req('/api/recargas/buy',{})})).status,403);
 assert.equal((await wallet({request:req('/api/wallet',{}),env:{VORTEX_WALLET_DB:{},VORTEX_ACCOUNT_PEPPER:'x'.repeat(32)}})).status,403);
});
test('old roulette payment report and order routes cannot record a new purchase',async()=>{
 for(const action of ['order','report-payment']){
  assert.equal((await roulette({request:req('/api/roulette',{action}),env:{ORDERS_DB:{}}})).status,403);
 }
});
test('primary screen clearly states there is no real payment and has no payment recipient',()=>{
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 assert.match(html,/Pagos reales temporalmente cerrados/);
 assert.match(html,/Simular pago/);
 assert.doesNotMatch(html,/wa\.me|vortex-yape\.jpeg|Pagar ahora/);
});
