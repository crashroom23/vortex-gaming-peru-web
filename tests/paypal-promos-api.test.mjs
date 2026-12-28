import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequestPost,onRequestGet} from '../functions/api/freefire/paypal-promos.js';
const URL='https://vortex.example/api/freefire/paypal-promos';
const request=(body,origin='https://vortex.example')=>new Request(URL,{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify(body)});
test('the default is disabled and site secrets are never exposed',async()=>{
  const data=await onRequestGet({env:{PAGOSTORE_TURNSTILE_SECRET:'test-only'}}).json();
  assert.deepEqual(data,{ready:false,siteKey:null});
  const reply=await onRequestPost({env:{},request:request({uid:'123456789',consent:true})});
  assert.equal(reply.status,503);
});
test('cross-origin request never reaches the service',async()=>{
  const reply=await onRequestPost({env:{},request:request({},'https://other.example')});
  assert.equal(reply.status,403);
});
test('only a valid challenge and consent invokes private service',async(t)=>{
  let count=0, challengeOk=false;
  const env={PAGOSTORE_PROMOS_ENABLED:'true',PAGOSTORE_TURNSTILE_SITE_KEY:'public-test',PAGOSTORE_TURNSTILE_SECRET:'secret-test',PAGOSTORE_PROMOS_SERVICE:{
    fetch:async(url,init)=>{
      count++;assert.equal(url,'https://pagostore-promos.internal/check');
      assert.deepEqual(JSON.parse(init.body),{uid:'123456789',consent:true});
      return Response.json({status:'none',discounts:[],complete:true});
    }
  }};
  const token='fake-test-token';
  t.mock.method(globalThis,'fetch',async()=>Response.json({success:challengeOk,action:'pagostore_promos',hostname:'vortex.example'}));
  const rejected=await onRequestPost({env,request:request({uid:'123456789',consent:false,turnstileToken:token})});
  assert.equal(rejected.status,400);assert.equal(count,0);
  const failed=await onRequestPost({env,request:request({uid:'123456789',consent:true,turnstileToken:token})});
  assert.equal(failed.status,403);assert.equal(count,0);
  challengeOk=true;
  const accepted=await onRequestPost({env,request:request({uid:'123456789',consent:true,turnstileToken:token})});
  assert.equal(accepted.status,200);assert.equal(count,1);
});

test('existing store widget can be reused without exposing its secret',async()=>{
  const env={PAGOSTORE_PROMOS_ENABLED:'true',PAGOSTORE_PROMOS_SERVICE:{},RA_TURNSTILE_SITE_KEY:'store-site',RA_TURNSTILE_SECRET:'store-secret'};
  assert.deepEqual(await onRequestGet({env}).json(),{ready:true,siteKey:'store-site'});
  assert.deepEqual(await onRequestGet({env:{...env,PAGOSTORE_TURNSTILE_SITE_KEY:'partial'}}).json(),{ready:false,siteKey:null});
});
test('reused widget still requires the distinct action and the exact hostname',async(t)=>{
  let calls=0,action='ff_uid',hostname='vortex.example';
  const env={PAGOSTORE_PROMOS_ENABLED:'true',RA_TURNSTILE_SITE_KEY:'store-site',RA_TURNSTILE_SECRET:'store-secret',
    PAGOSTORE_PROMOS_SERVICE:{fetch:async()=>{calls++;return Response.json({status:'none'});}}};
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(init.body.get('secret'),'store-secret');
    return Response.json({success:true,action,hostname});
  });
  const body={uid:'123456789',consent:true,turnstileToken:'fake'};
  assert.equal((await onRequestPost({env,request:request(body)})).status,403);
  action='pagostore_promos';hostname='other.example';
  assert.equal((await onRequestPost({env,request:request(body)})).status,403);
  hostname='vortex.example';
  assert.equal((await onRequestPost({env,request:request(body)})).status,200);
  assert.equal(calls,1);
});

test('an expired or invalid pilot prevents use',async()=>{
  const env={PAGOSTORE_PROMOS_ENABLED:'true',PAGOSTORE_PROMOS_SERVICE:{},RA_TURNSTILE_SITE_KEY:'store-site',RA_TURNSTILE_SECRET:'store-secret'};
  for(const value of ['1','invalid']) {
    assert.equal((await onRequestGet({env:{...env,PAGOSTORE_PROMOS_PILOT_UNTIL:value}}).json()).ready,false);
    assert.equal((await onRequestPost({env:{...env,PAGOSTORE_PROMOS_PILOT_UNTIL:value},request:request({})})).status,503);
  }
  assert.equal((await onRequestGet({env:{...env,PAGOSTORE_PROMOS_PILOT_UNTIL:String(Date.now()+60000)}}).json()).ready,true);
});
