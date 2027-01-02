import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalog} from '../public/recarga-model-six.mjs';
import {startDemoPayment,nextDemoPayment,backDemoPayment,confirmDemoPayment} from '../public/payment-demo.mjs';
import {readFileSync} from 'node:fs';

test('amount, player and package remain identical across instruction / verification transitions',()=>{
 const start=startDemoPayment(catalog[0],'123456789',4);
 assert.equal(start.phase,'pay');assert.equal(start.quote.totalCents,354);
 assert.equal(confirmDemoPayment(start,'Carlos','123'),start);
 let flow=nextDemoPayment(start);assert.equal(flow.phase,'verify');
 flow=confirmDemoPayment(flow,'Carlos','124');assert.equal(flow.attempts,1);
 flow=backDemoPayment(flow);assert.equal(flow.phase,'pay');
 flow=nextDemoPayment(flow);assert.equal(flow.attempts,1);
 assert.equal(flow.quote,start.quote);assert.equal(flow.uid,start.uid);
 flow=confirmDemoPayment(flow,'Carlos','123');assert.equal(flow.phase,'complete');
 assert.equal(confirmDemoPayment(flow,'Carlos','123'),flow);
 assert.equal(backDemoPayment(flow),flow);
});
test('three unsuccessful attempts cannot be reset by moving between phases',()=>{
 let flow=nextDemoPayment(startDemoPayment(catalog[1],'123456789',10));
 for(let i=0;i<3;i++)flow=confirmDemoPayment(flow,'Falso','000');
 flow=nextDemoPayment(backDemoPayment(flow));assert.equal(flow.attempts,3);
 assert.equal(confirmDemoPayment(flow,'Carlos','123'),flow);
});
test('both storefront documents use clearly separated demonstration screens and have no real recipient',()=>{
 for(const file of ['index.html','recarga.html']){
  const html=readFileSync(new URL('../public/'+file,import.meta.url),'utf8');
  assert.match(html,/id="pay-instructions"/);
  assert.match(html,/id="payment-verification" hidden/);
  assert.match(html,/Código de 3 dígitos del comprobante/);
  assert.match(html,/Nunca la clave, PIN de acceso ni un código SMS/);
  assert.match(html,/No envíes dinero/);
  assert.doesNotMatch(html,/vortex-yape\.jpeg|wa\.me/);
 }
});
