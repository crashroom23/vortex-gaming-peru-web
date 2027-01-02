// Server-only mapping from the live Free Fire LATAM catalog verified by the owner.
// Product identity is pinned to both product_id and SKU; store prices remain in site_settings.
export const hexzPackages = Object.freeze([
  {storeId:100, diamonds:110, productId:'e74e1b3e-4cfd-45f3-be06-541877d76187', sku:'HX-UFSNHD3F'},
  {storeId:310, diamonds:341, productId:'3083307d-5627-43a8-a6fa-5241cda370c1', sku:'HX-KNP9EVXR'},
  {storeId:520, diamonds:572, productId:'85c8fae5-d781-418c-b20c-ac5bceaba127', sku:'HX-5HU3ZF5N'},
  {storeId:1060,diamonds:1166,productId:'3e0a89f4-c1f7-436a-b4a1-a5327afac478',sku:'HX-BCVYNZD3'},
  {storeId:2180,diamonds:2398,productId:'05a63a99-a402-4ee1-999e-31afd15b7326',sku:'HX-NVMGP872'},
  {storeId:5600,diamonds:6160,productId:'9574c679-dda6-4e9d-acbd-c9daa8e3a940',sku:'HX-UJX3MDN5'}
].map(Object.freeze));
export const hexzStoreIds = Object.freeze(hexzPackages.map(p=>p.storeId));
export function matchHexzPackage(storeId,items) {
  const mapping=hexzPackages.find(p=>p.storeId===storeId);
  if(!mapping||!Array.isArray(items))return null;
  const matches=items.filter(p=>p.product_id===mapping.productId&&p.sku===mapping.sku);
  return matches.length===1?matches[0]:null;
}
export function mappingStatus(items) {
  return hexzPackages.map(p=>{
    const product=matchHexzPackage(p.storeId,items);
    return {storeId:p.storeId,diamonds:p.diamonds,product_id:p.productId,sku:p.sku,matched:Boolean(product),in_stock:product?.in_stock===true};
  });
}
