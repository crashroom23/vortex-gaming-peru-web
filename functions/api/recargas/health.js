import {hexzStoreIds} from '../../lib/hexz-products.js';
import {hexzSelected,hexzReady} from "../../lib/hexz.js";

// Estado de configuración. Expone únicamente el sitekey público de Turnstile, nunca claves privadas ni saldo.
export function onRequestGet({ env }) {
  if (hexzSelected(env)) {
    const ready=hexzReady(env);
    return Response.json({ok:true,provider:"hexz",validationReady:ready,purchasesEnabled:false,linkedPackageIds:hexzStoreIds,
      turnstileConfigured:Boolean(env.RA_TURNSTILE_SITE_KEY&&env.RA_TURNSTILE_SECRET),
      turnstileSiteKey:ready?String(env.RA_TURNSTILE_SITE_KEY):null},
      {headers:{"cache-control":"no-store","x-content-type-options":"nosniff"}});
  }
  const configured = Boolean(env.RA_API_KEY);
  const turnstileConfigured = Boolean(env.RA_TURNSTILE_SITE_KEY && env.RA_TURNSTILE_SECRET);
  const productId = Number(env.RA_FF_PRECHECK_PRODUCT_ID || 5);
  const enabled = Boolean(env.ORDERS_DB) && configured && turnstileConfigured && env.RA_VALIDATE_ENABLED === "true" &&
    Number.isSafeInteger(productId) && productId > 0;
  return new Response(JSON.stringify({
    ok: true,
    catalogConfigured: configured,
    testCredentialDetected: String(env.RA_API_KEY || "").trim().startsWith("ra_test_"),
    customVerificationProduct: productId !== 5,
    validationReady: enabled,
    turnstileConfigured,
    turnstileSiteKey: enabled ? String(env.RA_TURNSTILE_SITE_KEY) : null,
    purchasesEnabled: false,
    note: "No se cobran ni ejecutan recargas desde esta integración."
  }), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}

