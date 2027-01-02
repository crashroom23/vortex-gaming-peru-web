// Prevent this pilot hostname from reaching the existing production-connected APIs.
import {PILOT_HOST} from '../lib/yape-pilot.js';
const allowed = new Set(['/api/account','/api/wallet','/api/yape-topup']);
export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (url.hostname === PILOT_HOST && !allowed.has(url.pathname)) {
    return Response.json({message:'Función no disponible en el piloto aislado.'},
      {status:403,headers:{'Cache-Control':'no-store'}});
  }
  return context.next();
}
