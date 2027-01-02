import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyLoginPanel,waitForLoginState} from './login-state.mjs';

test('confirms the exact account without relying on disappearance of the input',()=>{
  assert.equal(classifyLoginPanel({panel:true,accountLabel:true,playerLabel:true,playerMatches:true}),'CONFIRMED');
  assert.equal(classifyLoginPanel({panel:true,accountLabel:true,playerLabel:true,playerMatches:false}),'ACCOUNT_UNCONFIRMED');
  assert.equal(classifyLoginPanel({panel:true,accountLabel:true,playerLabel:true,playerMatches:true,inputVisible:true}),'FORM_CLEARED');
  assert.equal(classifyLoginPanel({panel:true}),'ACCOUNT_PENDING');
});
test('classifies form and provider messages without revealing their content',()=>{
  assert.equal(classifyLoginPanel({panel:true,inputVisible:true,inputMatches:true}),'FORM_UNCHANGED');
  assert.equal(classifyLoginPanel({panel:true,inputVisible:true,waiting:true}),'WAITING');
  assert.equal(classifyLoginPanel({panel:true,rejected:true}),'PROVIDER_REJECTED');
  assert.equal(classifyLoginPanel({panel:true,providerError:true}),'PROVIDER_ERROR');
  assert.equal(classifyLoginPanel({panel:true,alert:true}),'PROVIDER_NOTICE');
  assert.equal(classifyLoginPanel({panel:false}),'PANEL_MISSING');
});
test('waits for the real account and does not submit again',async()=>{
  let time=0,reads=0;
  const read=async()=>++reads<3?{panel:true,inputVisible:true,inputMatches:true}:{panel:true,accountLabel:true,playerLabel:true,playerMatches:true};
  assert.equal(await waitForLoginState(read,async n=>{time+=n},1200,()=>time),'CONFIRMED');
  assert.equal(reads,3);
});
test('stops at a provider error and at the deadline',async()=>{
  let time=0;
  assert.equal(await waitForLoginState(async()=>({panel:true,providerError:true}),async n=>{time+=n},1000,()=>time),'PROVIDER_ERROR');
  assert.equal(time,0);
  assert.equal(await waitForLoginState(async()=>({panel:true,inputVisible:true,inputMatches:true}),async n=>{time+=n},1000,()=>time),'FORM_UNCHANGED');
  assert.equal(time,1000);
});
