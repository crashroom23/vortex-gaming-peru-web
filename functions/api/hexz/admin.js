import {mappingStatus} from '../../lib/hexz-products.js';
import {authorized} from '../site-settings.js';
import {pingHexz,balanceHexz,catalogHexz,verificationProduct,orderStatusHexz,HexzError} from '../../lib/hexz.js';
const reply=(data,status=200)=>Response.json(data,{status,headers:{
  'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'
}});
export async function onRequest({request,env}) {
  const url=new URL(request.url);
  if(url.hostname!=='vortexperu.store'||url.protocol!=='https:') return reply({ok:false,code:'NOT_FOUND'},404);
  if(request.method!=='POST') return reply({ok:false,code:'METHOD_NOT_ALLOWED'},405);
  if(request.headers.get('Origin')!==url.origin||!request.headers.get('Content-Type')?.startsWith('application/json'))
    return reply({ok:false,code:'BAD_ORIGIN'},403);
  if(!await authorized(request,env.VORTEX_ADMIN_KEY)) return reply({ok:false,code:'UNAUTHORIZED'},401);
  let body;
  try{
    const raw=await request.text();
    if(raw.length>1024)return reply({ok:false,code:'BAD_REQUEST'},400);
    body=JSON.parse(raw);
  }catch{return reply({ok:false,code:'BAD_REQUEST'},400);}
  try {
    switch(body?.action){
      case 'ping':return reply({ok:true,...await pingHexz(env),purchasesEnabled:false});
      case 'balance':return reply({ok:true,balance:await balanceHexz(env)});
      case 'catalog':{
        const items=await catalogHexz(env);
        return reply({ok:true,items,mapping:mappingStatus(items),verificationProductId:verificationProduct(env,items)?.product_id||null});
      }
      case 'order-status':return reply({ok:true,order:await orderStatusHexz(env,body.id)});
      default:return reply({ok:false,code:'ACTION_NOT_ALLOWED'},400);
    }
  }catch(error){
    if(error instanceof HexzError)return reply({ok:false,code:error.code,providerStatus:error.status,requestId:error.requestId},
      error.status===429?429:error.status===422?422:503);
    return reply({ok:false,code:'HEXZ_INTERNAL_ERROR'},503);
  }
}
