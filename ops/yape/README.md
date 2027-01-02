# Vortex Perú: producción Yape
**Modo apagado o setup hasta la aprobación de apertura.** Esta integración no es una API bancaria ni una pasarela oficial. El piloto y el entorno sintético siguen separados.

## Flujo
Cliente autenticado: Mi cuenta → Recarga con Yape. Se reserva durante 10 minutos un importe exacto agregando 1–10 céntimos; se abona el total. Si los 10 importes están reservados, se responde con revisión manual sin incrementar la diferencia. El celular del titular filtra avisos entrantes de pagos con tres dígitos del comprobante, no contraseñas, PIN, SMS ni códigos de acceso. Se comparan las huellas HMAC del nombre normalizado, importe, código y ventana; no se guarda nombre/código en claro. Recepción, reserva y movimientos tienen restricciones de unicidad. Si el receptor no tiene señal reciente, no crear otra solicitud. No repetir envíos, conservar comprobante y usar revisión.

- **off:** apagado.
- **setup:** el titular puede vincular su celular en /yape-setup.html con la clave administrativa ya existente de Vortex. El token aleatorio se muestra una sola vez, se guarda en Android y el servidor conserva solo su hash. Regenerarlo revoca el anterior. Solo ping y señal de acceso a avisos; no registra pagos ni créditos.
- **review:** verificación automática del aviso, abono solo después de comprobar el movimiento en Yape mediante /yape-review.html. No tratar aviso/captura como prueba bancaria infalible. El operador debe contrastar el historial y la referencia real única.
- **auto:** candidato probado con datos sintéticos, no habilitar sin evaluación independiente de fraude, condiciones del proveedor, recuperación y controles. Límites conservadores: S/10–19 solicitados (hasta S/19.10 para solicitudes nuevas), S/50 por cuenta y S/200 global por ventana de 24h. Excesos quedan pendientes de revisión. Para confirmación bancaria robusta, evaluar integración comercial autenticada.

## Separación de datos
- **VORTEX_WALLET_DB:** nueva base D1 exclusiva de producción: aplicar 0002_preview_accounts.sql, 0003_preview_wallet.sql y ops/yape/0004_yape_live.sql a una base vacía, no a ORDERS_DB. Solo vincular en Producción. Cuentas, sesiones, movimientos, abonos, receptor y precios especiales de la billetera viven aquí. El catálogo/configuración comercial permanece en ORDERS_DB; los endpoints de cuenta/billetera de esta rama solo admiten vortexperu.store.
- **VORTEX_ACCOUNT_PEPPER:** secreto aleatorio exclusivo de producción (32+ caracteres); no rotar con cuentas existentes. 
- **YAPE_LIVE_MATCH_SECRET:** secreto aleatorio exclusivo de producción (48+ caracteres) y distinto de la clave administrativa; no rotar con solicitudes activas.
- **VORTEX_ADMIN_KEY:** clave administrativa existente de Vortex; conserva su autoridad anterior sobre saldos y permite vincular el receptor en setup y aprobar movimientos en review. No introducir la clave bancaria ni compartir secretos por chat.
- **YAPE_LIVE_RECIPIENT_PHONE / YAPE_LIVE_RECIPIENT_NAME:** datos que el titular autorice publicar y confirme que coinciden con su Yape. No inventar. No almacenar PIN, contraseñas de Yape ni códigos de acceso.
- No aplicar esta migración a la base compartida ORDERS_DB ni vincular la nueva billetera a Preview; el piloto mantiene YAPE_PILOT_DB.

## Firma del APK
Workflow de compilación firmada solo en el push de feature/yape-production-readiness con variable de Actions YAPE_RELEASE_SIGNING_ENABLED=yes y secretos cifrados YAPE_RELEASE_KEYSTORE_BASE64 y YAPE_RELEASE_KEYSTORE_PASSWORD. Alias PKCS12 vortex-yape. Sube únicamente APK firmado y hash SHA-256, no credenciales. El titular puede crear su clave local con ops/yape/crear-clave-firma.ps1 y conservar copia privada; nunca reutilizar debug ni deshabilitar Play Protect. El receptor separado en android-receiver-live tiene endpoint fijo vortexperu.store/api/yape-live.

## Antes de aceptar dinero
1. Revisar términos y uso comercial, privacidad, conciliación diaria, recuperación, pagos vencidos y devoluciones. No duplicar acreditaciones del canal WhatsApp y Yape. Restringir acceso admin a la consola; no aceptar capturas como confirmación.
2. Probar esquema en D1 aislado y código (node --test tests/yape-live.test.mjs). D1 QA separado validó S/10.55 ficticios: verified/saldo 0 → credited/saldo 1055/1 abono tras repetir aprobación. No usar esa base de QA como real.
3. Habilitar setup y probar APK firmado en teléfono del comercio (pantalla apagada, pérdida de señal, reinicio y permisos); verificar que ningún cliente pueda generar recargas.
4. Confirmar destinatario y límites, respaldar nueva billetera y habilitar inicialmente review con aprobación expresa. Para detener, fijar off y conciliar pendientes sin eliminar saldos.
