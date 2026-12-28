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
