// Local demonstration only. Never used for a real payment or provider order.
import {previewQuote,demoReceipt,validUid} from './recarga-model-six.mjs';
export function startDemoPayment(product,uid,offset) {
  if(!validUid(uid))throw new Error('UID inválido.');
  return Object.freeze({uid,quote:previewQuote(product,offset),phase:'pay',attempts:0});
}
export function nextDemoPayment(flow) {
  if(flow?.phase!=='pay')return flow;
  return Object.freeze({...flow,phase:'verify'});
}
export function backDemoPayment(flow) {
  if(flow?.phase!=='verify')return flow;
  return Object.freeze({...flow,phase:'pay'});
}
export function confirmDemoPayment(flow,name,code) {
  if(flow?.phase!=='verify'||flow.attempts>=3)return flow;
  const attempts=flow.attempts+1;
  return Object.freeze({...flow,attempts,phase:demoReceipt(name,code)?'complete':'verify'});
}
