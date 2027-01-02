import { DurableObject } from 'cloudflare:workers';
import { reserve } from './quota.mjs';
import { verify } from './checker.mjs';
const json=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
const fail=(message,status)=>json({ok:false,message},status);

export class PromoQuota extends DurableObject {
  async fetch(request) {
    if(request.method!=='POST')return new Response(null,{status:405});
    let decision;
    // SQLite-backed storage with the strongly-consistent transaction API.
    await this.ctx.storage.transaction(async tx=>{
      decision=reserve(await tx.get('state'),Date.now());
      if(decision.ok)await tx.put('state',decision.state);
    });
    return json({ok:decision.ok,reason:decision.reason},decision.ok?200:429);
  }
}
export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    if(url.hostname!=='pagostore-promos.internal'||url.pathname!=='/check'||request.method!=='POST')return fail('Ruta no encontrada.',404);
    if(env.PAGOSTORE_AUTOMATION_ENABLED!=='1'||!env.BROWSER||!env.QUOTA || (env.PAGOSTORE_PROMOS_PILOT_UNTIL && !(Date.now() < Number(env.PAGOSTORE_PROMOS_PILOT_UNTIL))))return fail('Servicio en pruebas, todavía no habilitado.',503);
    let input;
    try{input=await request.json();}catch{return fail('Solicitud inválida.',400);}
    if(typeof input?.uid!=='string'||!/^\d{8,12}$/.test(input.uid)||input.consent!==true)return fail('ID inválido o sin autorización.',400);
    let phase='control de consultas';
    try{
      const quota=env.QUOTA.get(env.QUOTA.idFromName('global-verifier'));
      const reservation=await quota.fetch('https://quota.internal/reserve',{method:'POST'});
      if(reservation.status===429){
        const data=await reservation.json();
        return fail(data.reason==='daily'?'Se alcanzó el límite diario de consultas. Vuelve mañana.':'Hay otra consulta en curso. Espera un minuto.',429);
      }
      if(!reservation.ok)return fail('Control de consultas no disponible.',503);
      phase='consulta al proveedor';
      return json(await verify(input.uid,env));
    }catch(error){
      const msg=String(error?.message||'');
      if(/^(PagoStore|No se pudo|No fue posible|Activa)/.test(msg))return fail(msg,502);
      if(/429|quota|limit|too many/i.test(msg))return fail('Se alcanzó el límite de consultas. Intenta más tarde.',429);
      // Never log the request or exception text: they may contain player data.
      console.warn('promos_runtime_failure',phase);
      return fail(phase==='control de consultas'
        ? 'No se pudo acceder al control de consultas de Cloudflare (QUOTA).' 
        : 'PagoStore no respondió de forma verificable. Inténtalo más tarde.',502);
    }
  }
};
