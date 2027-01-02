# Hexz Distribution — Vortex Perú

## Activación en producción sin gasto de saldo
1. En Hexz crea una llave real (hxd_live_…) con modo de solicitudes firmadas y permisos catalog:read, balance:read, orders:read. No habilites orders:write ni codes:read todavía.
2. En Cloudflare Workers & Pages, abre vortex-gaming-peru-web, Settings > Variables and Secrets, ambiente Production. Crea HEXZ_API_KEY como Secret/encriptado, con la llave completa. Nunca pegarla en GitHub, en archivos o en el navegador de la tienda.
3. Opcionalmente fija HEXZ_PROVIDER_ENABLED=true (configuración explícita, evita volver al proveedor anterior incluso si falta la llave). Con HEXZ_API_KEY presente se elige Hexz automáticamente.
4. Despliega/reintenta el último deployment de producción después de guardar las variables.
5. Visita https://vortexperu.store/hexz-admin y autentícate con la clave de administrador de Vortex ya existente (VORTEX_ADMIN_KEY). Comprueba la conexión, el catálogo y el saldo. No uses la llave de Hexz en este panel.
6. El catálogo se limita a recargas directas Free Fire LATAM. El producto 100+10 confirmado en el catálogo real se usa automáticamente para validar jugadores, con ID y SKU fijados en el servidor. Solo si deseas cambiarlo agrega HEXZ_VERIFY_PRODUCT_ID como Variable (texto) en Production y despliega de nuevo. No usar IDs de Recargas América.
7. La validación pública reutiliza ORDERS_DB + RA_TURNSTILE_SITE_KEY + RA_TURNSTILE_SECRET y los límites del verificador existente. No sustituye un resultado inválido o pendiente de Hexz por otro proveedor. Si no se ha configurado Hexz, el verificador anterior permanece disponible en la tienda de demostración.

## Bloqueos y pendientes
- No hay endpoint de creación de compras de Hexz; /api/recargas/buy continúa bloqueado.
- El catálogo privado no cambia precios de venta en soles; no hay exposición pública del costo ni del saldo del distribuidor. Se han vinculado los seis paquetes directos de 110, 341, 572, 1166, 2398 y 6160 diamantes por ID y SKU. El checkout de demostración muestra estos paquetes cuando Hexz está seleccionado y conserva las otras seis combinaciones en la configuración, sin despacho. El stock actual debe comprobarse en el catálogo real antes de cualquier futuro despacho.
- Antes de crear pedidos reales: integrar el registro de pagos Yape, migración de unicidad y despacho de órdenes del checkout de invitado; mapear cada SKU de tienda a producto real del catálogo y definir margen/moneda. La orden, el cuerpo exacto de Hexz, el importe y la Idempotency-Key permanente se deben fijar transaccionalmente antes de despachar. Un error de red debe conservar la misma clave/cuerpo para reconciliación; nunca crear otra orden por un timeout.
- No marcar pedidos en procesamiento, en cola o parcialmente entregados como entregados. GET /orders/{id} es la fuente de verdad; no usar delivered_count (códigos PIN).
- Se verificaron firmas HMAC contra Node Crypto y respuestas sintéticas con fetch simulado; la conexión real necesita la llave real cargada por su propietario.
