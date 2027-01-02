import {readSettings} from '../lib/site-settings.js';
const HOST='preview-checkout-vortex.vortex-gaming-peru-web.pages.dev';
export async function onRequest({request,env}){
  const url=new URL(request.url);
  if(url.hostname!==HOST||request.method!=='GET')return Response.json({message:'Ruta de muestra no disponible.'},{status:404,headers:{'Cache-Control':'no-store'}});
  try {
    const {settings}=await readSettings(env.ORDERS_DB);
    // Only public catalog data. No payment details, admin data, user info, or writes.
    return Response.json({products:settings.products,offers:settings.offers,fragments:settings.fragments},
      {headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  } catch {return Response.json({message:'No se pudo cargar el catálogo.'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
