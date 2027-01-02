# Vortex Perú — Recarga Yape piloto
**Solo para pruebas; no está disponible en producción y no es una integración oficial de Yape.** El dinero no se procesa por una pasarela: el receptor del comercio registra avisos de abonos entrantes. El comprador introduce su primer nombre y el código de 3 dígitos del comprobante, jamás una contraseña, PIN, OTP ni código de aprobación.

## Qué está incluido
- /yape-pilot.html, disponible desde Mi cuenta en la rama preview/yape-auto.
- /api/yape-topup: sesión existente, importe único reservado por 10 minutos (+1 a +99 céntimos, se acredita el importe total de prueba), límite de intentos y registro de depósitos.
- Recibos con huellas HMAC, sin texto completo, nombre en claro ni código de comprobante en la base; un recibo puede acreditar un único depósito. Trigger SQLite atómico registra el movimiento en la billetera de prueba.
- Receptor Android (proyecto Gradle) que lee exclusivamente avisos entrantes de la app oficial Yape; no lee SMS ni claves, no guarda las notificaciones. El token propio del receptor se guarda cifrado en Android Keystore y solo se transmite a la URL HTTPS fija de prueba.
- Cuatro barreras de entorno: hostname exacto de la rama, YAPE_PILOT=1, binding D1 explícito de piloto y token/clave HMAC fuertes e independientes. La rama no habilita compras con saldo ni ofrece QR de pago en la pantalla piloto.
- Pruebas locales del API con SQLite y ejemplos sintéticos del parser.

## Preparar la vista previa (propietario de Cloudflare)
1. No fusionar a main. Verificar que el proyecto de Pages tenga deploys de ramas y que la rama preview/yape-auto genere el alias preview-yape-auto.vortex-gaming-peru-web.pages.dev. Si el alias real difiere, adaptar listas de hosts y receptor **antes de probar**.
2. Crear una **nueva D1 dedicada a pruebas** (por ejemplo vortex-yape-pilot). No utilizar la base de clientes/saldo real y no copiar sus datos. Aplicar 0002_preview_accounts.sql, 0003_preview_wallet.sql y 0004_yape_pilot.sql en ese orden. 0001_demo_orders.sql solo si se desean otras funcionalidades demo de esta web.
3. Vincular *esa misma base de pruebas* a ORDERS_DB y YAPE_PILOT_DB en el ambiente Preview. No modificar bindings Production. Si Preview es compartido con otras ramas, crear un Pages de pruebas aislado o usar una configuración de rama aprobada por el propietario.
4. En Preview configurar PREVIEW_ACCOUNT_PEPPER, YAPE_MATCH_SECRET y YAPE_DEVICE_TOKEN con tres valores aleatorios independientes (mínimo 48 caracteres para los dos últimos); ejemplo para generar localmente: openssl rand -hex 32. Guardarlos como Secrets, no en GitHub ni en el chat. YAPE_PILOT=1 solo en Preview. Configura el receptor con el token propio, no con tu clave de Yape.
5. Crear una cuenta ficticia en la vista previa. Abrir Mi cuenta → Recarga automática (prueba). No escanear QR ni enviar dinero real.
6. Para simular un aviso totalmente ficticio puedes usar el script tests/simulate-yape-pilot.mjs con un token de pruebas y el nombre/importe reservado; no usarlo con datos de pagos reales. Confirmar con el mismo código de tres dígitos y verificar que el saldo de prueba se incremente una sola vez.
7. Abrir android-receiver/ en Android Studio, instalar Android SDK 35, Gradle 8.9 y JDK 17. Compilar un APK debug con gradle assembleDebug, instalarlo en el teléfono propio de pruebas, guardar el token de receptor y habilitar el permiso del lector de avisos. Probar conexión. No necesitas dar acceso a tu cuenta Yape al sistema.
8. Antes de hacer cualquier cobro real se necesita una prueba controlada con aviso auténtico (solo del comerciante, comprobar movimiento desde Yape): adaptar el parser con ejemplos anonimizados, validar manejo de notificaciones protegidas por Android, estabilidad, reintentos, salud del receptor y conciliación con el historial del banco. No habilitar si Android oculta el código, si no llega el aviso o si hay ambigüedad. No intentar evadir las protecciones del sistema.
9. Producción requiere una revisión de seguridad y riesgo, autorización expresa del dueño, migración separada, auditoría y mecanismo manual que comparta el mismo registro de recibos, revisión de condiciones de uso y confirmaciones de cada depósito. El token de receptor debe rotarse si se pierde el dispositivo. Para cobro con garantía de proveedor, se recomienda integrar una API/pasarela oficial.

## Ejecutar pruebas
- Node.js 24: node --test tests/yape-pilot.test.mjs.
- JDK 17+ y Python 3: sh tests/receipt-parser-check.sh.
- Android: el APK no ha sido probado en un dispositivo real; el formato de las notificaciones es provisional. Con Android 15+ pueden estar protegidas; no se intenta eludir esa protección.

La vista previa está bloqueada si faltan sus bindings/secrets. Los importes de prueba no son dinero canjeable. Nunca fusionar esta rama automáticamente a producción.
