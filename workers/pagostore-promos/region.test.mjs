import test from 'node:test';
import assert from 'node:assert/strict';
import {ensureRegion} from './region.mjs';
function mockPage(alreadySelected=false){
  const calls=[];
  const page={getByRole(role,{name}){
    assert.equal(role,'button');
    let key;
    const n=String(name);
    if(n.includes('República Dominicana\\s*ES'))key='selected';
    else if(n.includes('ES|EN|PT'))key='header';
    else if(n==='ES')key='language';
    else if(n.includes('Dominican Republic'))key='country';
    else if(n.includes('Save|Guardar'))key='save';
    else throw Error('Unexpected selector');
    return {first(){return this;},isVisible:async()=>key==='selected'&&alreadySelected,waitFor:async()=>{calls.push('wait:'+key);},click:async()=>{calls.push('click:'+key);}};
  }};
  return {page,calls};
}
test('region menu saves language and Dominican Republic explicitly',async()=>{
  const {page,calls}=mockPage();
  await ensureRegion(page);
  assert.deepEqual(calls,['click:header','wait:language','click:language','wait:country','click:country','wait:save','click:save','wait:selected']);
});
test('already-confirmed Dominican region is left unchanged',async()=>{
  const {page,calls}=mockPage(true);await ensureRegion(page);assert.deepEqual(calls,[]);
});
