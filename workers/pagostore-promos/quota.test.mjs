import test from 'node:test';
import assert from 'node:assert/strict';
import { reserve, DAILY_LIMIT, COOLDOWN_MS } from './quota.mjs';
test('global quota counts failures conservatively and limits daily attempts',()=>{
  let now=Date.UTC(2026,11,27,12),previous;
  for(let i=0;i<DAILY_LIMIT;i++){
    const result=reserve(previous,now);assert.equal(result.ok,true);previous=result.state;
    assert.equal(reserve(previous,now+1).reason,'cooldown');
    now+=COOLDOWN_MS;
  }
  assert.equal(reserve(previous,now).reason,'daily');
  assert.equal(reserve(previous,Date.UTC(2026,11,28,12)).ok,true);
});
test('cooldown persists across midnight UTC',()=>{
  const {state}=reserve(undefined,Date.UTC(2026,11,27,23,59,50));
  assert.equal(reserve(state,Date.UTC(2026,11,28,0,0,5)).reason,'cooldown');
});
