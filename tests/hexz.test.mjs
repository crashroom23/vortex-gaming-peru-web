import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,createHash} from 'node:crypto';
import {parseLiveKey,hexzSelected,hexzReady,pingHexz,balanceHexz,catalogHexz,validateHexzPlayer,orderStatusHexz,verificationProduct} from '../functions/lib/hexz.js';
import {hexzPackages,hexzStoreIds,matchHexzPackage,mappingStatus} from '../functions/lib/hexz-products.js';
import {onRequest as admin} from '../functions/api/hexz/admin.js';
import {onRequestGet as health} from '../functions/api/recargas/health.js';
import {onRequestPost as validate} from '../functions/api/recargas/validate.js';
import {onRequest as buy} from '../functions/api/recargas/buy.js';
const secret='A_'.repeat(20)+'Z-9';
const keyId='hxd_live_demo_id';
const key=keyId+'_'+secret;
const adminKey='test-only-administrator-credential-123456';
const env={HEXZ_API_KEY:key,VORTEX_ADMIN_KEY:adminKey};
const product={product_id:hexzPackages[0].productId,sku:hexzPackages[0].sku,name:'110 diamantes',family_id:'free-fire',region:'LATAM',type:'recharge',section:'recharge',requires_target:true,target_fields:['player_id'],min_quantity:1,max_quantity:1,price:'0.9500',currency:'USD',in_stock:true,status:'active'};
const json=(body,status=200)=>Response.json(body,{status});
const request=(action,auth=adminKey,origin='https://vortexperu.store',method='POST')=>new Request('https://vortexperu.store/api/hexz/admin',{method,headers:{Origin:origin,'Content-Type':'application/json','Authorization':'Bearer '+auth},body:method==='POST'?JSON.stringify({action}):undefined});
async function withFetch(fn,run){const previous=globalThis.fetch;globalThis.fetch=fn;try{await run()}finally{globalThis.fetch=previous}}
test('key split by 43 characters, reject sandbox and malformed live credential',()=>{
  assert.deepEqual(parseLiveKey(key),{keyId,secret});
  assert.throws(()=>parseLiveKey(key.replace('live','test')));
  assert.throws(()=>parseLiveKey('hxd_live_x_short'));
  assert.equal(hexzSelected({HEXZ_PROVIDER_ENABLED:'true'}),true);
  assert.equal(hexzReady(env),false);
});
test('HMAC matches independent Node implementation, unique nonce, no secret or Bearer, fixed host, no redirects',async()=>{
  const nonces=new Set();
  await withFetch(async(url,opts)=>{
    const u=new URL(url);assert.equal(u.origin,'https://distribution.hexzrecargas.com');
    assert.equal(opts.redirect,'manual');
    const h=opts.headers;assert.equal(h['X-Hexz-Key'],keyId);
    assert.ok(!JSON.stringify(h).includes(secret));assert.equal(h.Authorization,undefined);
    assert.match(h['X-Hexz-Nonce'],/^[a-f0-9]{32}$/);
    assert.ok(!nonces.has(h['X-Hexz-Nonce']));nonces.add(h['X-Hexz-Nonce']);
    const base=[h['X-Hexz-Timestamp'],h['X-Hexz-Nonce'],opts.method,u.pathname+u.search,createHash('sha256').update(opts.body||'').digest('hex')].join('\n');
    assert.equal(h['X-Hexz-Signature'],createHmac('sha256',secret).update(base).digest('hex'));
    if(u.pathname.endsWith('/balance'))return json({available_balance:'470.0000',held_balance:'30.0000',total_balance:'500.0000',currency:'USD'});
    if(u.pathname.endsWith('/catalog'))return json({items:[product],pagination:{next_cursor:null}});
    if(u.pathname.endsWith('/player/validate')){
      assert.deepEqual(JSON.parse(opts.body),{product_id:product.product_id,target_payload:{player_id:'123456789'}});
      return json({success:true,status:'valid',product_id:product.product_id,player:{name:'Real test name'}});
    }
    return json({ok:true});
  },async()=>{
    assert.deepEqual(await pingHexz(env),{connected:true});
    assert.equal((await balanceHexz(env)).available_balance,'470.0000');
    assert.equal((await catalogHexz(env)).length,1);
    assert.equal((await validateHexzPlayer(env,'123456789')).verified,true);
  });
  assert.equal(nonces.size,4);
});
test('catalog selects only direct LATAM top-ups, supports pagination, refuses ambiguous or missing product',async()=>{
  const key2='hxd_live_other_'+secret;
  let calls=0;
  await withFetch(async(url)=>{
    const u=new URL(url);calls++;
    assert.equal(u.searchParams.get('family'),'free-fire');
    if(calls===1)return json({items:[product,{...product,product_id:'pin',type:'pin'},{...product,product_id:'US',region:'US'}],pagination:{next_cursor:'a+b/c='}});
    assert.equal(u.searchParams.get('cursor'),'a+b/c=');
    return json({items:[{...product,product_id:'second'}],pagination:{next_cursor:null}});
  },async()=>{
    const items=await catalogHexz({HEXZ_API_KEY:key2});
    assert.equal(items.length,2);assert.equal(verificationProduct({},items).product_id,product.product_id);
    assert.equal(verificationProduct({HEXZ_VERIFY_PRODUCT_ID:'second'},items).product_id,'second');
  });
});
test('unverified, wrong region, mismatched product ID, null name and sandbox name never pass',async()=>{
  let result={};
  await withFetch(async url=>url.includes('/catalog')?json({items:[product]}):json(result),async()=>{
    for(const data of [
      {status:'unverified',reason:'checking',retry_after:3},
      {status:'invalid',reason:'wrong_region',player:{name:'name'}},
      {status:'valid',player:{name:null}},
      {status:'valid',player:{name:'Sandbox Player'}}
    ]){result={success:true,product_id:product.product_id,...data};assert.equal((await validateHexzPlayer(env,'123456789')).verified,false);}
    result={success:true,status:'valid',product_id:'wrong',player:{name:'name'}};
    await assert.rejects(()=>validateHexzPlayer(env,'123456789'));
  });
});
test('admin rejects unauthenticated, cross-origin, non-POST, and all purchase actions without provider call',async()=>{
  await withFetch(async()=>{throw new Error('unexpected upstream call')},async()=>{
    assert.equal((await admin({request:request('balance','wrong'),env})).status,401);
    assert.equal((await admin({request:request('balance',adminKey,'https://evil.example'),env})).status,403);
    assert.equal((await admin({request:request('balance',adminKey,undefined,'GET'),env})).status,405);
    assert.equal((await admin({request:request('create-order'),env})).status,400);
    assert.equal((await buy({request:request('buy')})).status,403);
    await assert.rejects(()=>orderStatusHexz(env,'../balance'));
  });
});
test('health exposes no key and Hexz config failure cannot fall back to old verifier',async()=>{
  const enabled={HEXZ_PROVIDER_ENABLED:'true'};
  const data=await health({env:enabled}).json();
  assert.equal(data.provider,'hexz');assert.equal(data.purchasesEnabled,false);assert.equal(data.validationReady,false);
  const res=await validate({request:new Request('https://vortexperu.store/api/recargas/validate',{method:'POST',body:'{}'}),env:enabled});
  assert.equal(res.status,503);assert.equal((await res.json()).code,'HEXZ_NOT_READY');
});
test('existing order status is read-only and does not treat PIN count as delivery',async()=>{
  await withFetch(async(url,opts)=>{
    assert.equal(opts.method,'GET');assert.ok(url.endsWith('/api/v1/orders/order-123'));
    return json({order:{id:'order-123',reference_code:'HXD-1',status:'processing',items:[{product_id:'a',status:'processing',quantity:1,delivered_count:5,delivered_quantity:0}]}});
  },async()=>{
    const result=await orderStatusHexz(env,'order-123');assert.equal(result.status,'processing');assert.equal(result.items[0].delivered_quantity,0);
  });
});

test('older Workers runtime: manual redirect mode, no forwarded authentication, blocked redirect',async()=>{
  let calls=0;
  await withFetch(async(url,opts)=>{
    calls++;
    if(opts.redirect==='error')throw new TypeError('Unsupported redirect mode');
    assert.equal(opts.redirect,'manual');
    assert.equal(new URL(url).origin,'https://distribution.hexzrecargas.com');
    return new Response(null,{status:302,headers:{Location:'https://other.example/ping'}});
  },async()=>{
    const res=await admin({request:request('ping'),env});
    const data=await res.json();
    assert.equal(data.code,'HEXZ_REDIRECT_BLOCKED');
    assert.equal(data.providerStatus,302);
    assert.equal(calls,1);
  });
});
test('private diagnostic distinguishes JSON auth error, challenge, non-JSON, and network failures',async()=>{
  for (const [factory,expected,providerStatus] of [
    [()=>json({error:{code:'invalid_api_key',request_id:'safe-reference'}},401),'invalid_api_key',401],
    [()=>new Response('<html>blocked</html>',{status:403,headers:{'cf-mitigated':'challenge'}}),'HEXZ_PROVIDER_CHALLENGE',403],
    [()=>new Response('<html>unavailable</html>',{status:503}),'HEXZ_NON_JSON_RESPONSE',503],
    [()=>{throw new TypeError('private error must not leak')},'HEXZ_CONNECTION_ERROR',502]
  ]) {
    await withFetch(async()=>factory(),async()=>{
      const res=await admin({request:request('ping'),env});
      const data=await res.json();
      assert.equal(data.code,expected);assert.equal(data.providerStatus,providerStatus);
      assert.ok(!JSON.stringify(data).includes('private error'));
      assert.ok(!JSON.stringify(data).includes('<html>'));
    });
  }
});

test('owner-verified mapping is exact, no wholesale prices or provider identifiers in public health',async()=>{
  const items=hexzPackages.map(p=>({...product,product_id:p.productId,sku:p.sku}));
  assert.deepEqual(hexzStoreIds,[100,310,520,1060,2180,5600]);
  assert.equal(mappingStatus(items).filter(x=>x.matched).length,6);
  assert.equal(matchHexzPackage(220,items),null);
  assert.equal(matchHexzPackage(100,[{...items[0],sku:'wrong-sku'}]),null);
  assert.equal(matchHexzPackage(100,[items[0],items[0]]),null);
  assert.equal(verificationProduct({},[items[1]]),null);
  const data=await health({env}).json();
  assert.deepEqual(data.linkedPackageIds,hexzStoreIds);
  assert.equal(data.purchasesEnabled,false);
  assert.ok(!JSON.stringify(data).includes(hexzPackages[0].productId));
  assert.ok(!JSON.stringify(data).includes(product.price));
});
