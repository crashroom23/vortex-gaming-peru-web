// Checkout visual candidate. No payment rail or real purchase is connected here.
export const catalog = Object.freeze([
 [100,110,350,1],[220,220,680,1],[310,341,981,2],[441,441,1320,2],
 [520,572,1500,3],[792,792,2200,3],[1060,1166,2700,4],[2180,2398,5200,5],
 [4796,4796,10300,5],[5600,6160,12800,6],[10956,10956,23200,6],[21912,21912,46400,6]
].map(([id,diamonds,cents,image])=>Object.freeze({id,diamonds,cents,image:'/images/pack-'+image+'.png'})));
export const validUid = uid => typeof uid === 'string' && /^\d{8,12}$/.test(uid);
export const money = cents => 'S/ '+(cents/100).toFixed(2);
export function availableCatalog(settings,linkedIds=null) {
  return catalog.flatMap(p=>{
    if(Array.isArray(linkedIds)&&!linkedIds.includes(p.id))return [];
    const saved=settings?.products?.[p.id];
    if(saved?.visible===false)return [];
    const cents=Number.isSafeInteger(saved?.cents)&&saved.cents>0&&saved.cents<=9999999?saved.cents:p.cents;
    const image=typeof saved?.image==='string'&&(/^\/images\/[\w.-]+(?:\?v=[\w-]+)?$/.test(saved.image)|| /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(saved.image))?saved.image:p.image;
    return [{...p,cents,image}];
  });
}
export function previewQuote(product, offset) {
  if(!catalog.some(p=>p.id===product?.id) || !Number.isSafeInteger(product?.cents) || product.cents<=0 || !Number.isSafeInteger(offset)||offset<1||offset>10)throw new Error('Importe de prueba inválido.');
  return Object.freeze({productId:product.id,baseCents:product.cents,extraCents:offset,totalCents:product.cents+offset});
}
export function demoReceipt(name,code){
  return typeof name==='string'&&name.trim().toLowerCase()==='carlos'&&code==='123';
}
