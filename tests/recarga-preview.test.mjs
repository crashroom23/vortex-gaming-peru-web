import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalog,validUid,money,availableCatalog,previewQuote,demoReceipt} from '../public/recarga-model.mjs';
test('UID and unlocked catalog',()=>{assert.ok(validUid('123456789'));assert.ok(!validUid('abc'));assert.ok(!validUid('1234567'));assert.deepEqual(catalog.map(p=>p.id),[100,310,520,1060,2180,5600])});
test('catalog respects existing admin settings',()=>{let items=availableCatalog({products:{100:{cents:390,visible:true},220:{visible:false}}});assert.equal(items.find(p=>p.id===100).cents,390);assert.ok(!items.some(p=>p.id===220));});
test('integer difference is always one to ten cents',()=>{for(const p of catalog)for(let i=1;i<=10;i++){const q=previewQuote(p,i);assert.equal(q.totalCents,p.cents+i);assert.equal(q.extraCents,i)}assert.throws(()=>previewQuote(catalog[0],0));assert.throws(()=>previewQuote(catalog[0],11));assert.equal(money(351),'S/ 3.51')});
test('only fictional receipt data is accepted',()=>{assert.ok(demoReceipt(' Carlos ','123'));assert.ok(!demoReceipt('Carlos','123456'));assert.ok(!demoReceipt('Otro','123'))});

test('linked Hexz packages retain existing admin prices and hidden packages stay hidden',()=>{
  const ids=[100,310,520,1060,2180,5600];
  const items=availableCatalog({products:{100:{cents:390,visible:true},310:{visible:false},220:{cents:700,visible:true}}},ids);
  assert.deepEqual(items.map(p=>p.id),[100,520,1060,2180,5600]);
  assert.equal(items[0].cents,390);
  assert.equal(availableCatalog().length,6);
});

test('only the approved six packages render with no health response and arbitrary saved settings',()=>{
 const every={products:Object.fromEntries([100,220,310,441,520,792,1060,2180,4796,5600,10956,21912].map(id=>[id,{visible:true,cents:500}]))};
 assert.deepEqual(availableCatalog(every).map(p=>p.diamonds),[110,341,572,1166,2398,6160]);
 assert.throws(()=>previewQuote({id:220,cents:500},1));
});
