# Vortex Perú: candidato de integración Yape
**No desplegar ni activar todavía.** Rama independiente de main. No es una API bancaria ni una integración oficial de Yape.
El piloto aislado permanece independiente. Nunca reutilizar su token, secreto, base ni APK.

## Flujo
- Cliente autenticado: Mi cuenta → Recarga con Yape. Se reserva durante 10 minutos un importe exacto, agregando 1–99 céntimos al monto solicitado. Se acredita el total enviado, sin comisión de Vortex.
- El receptor del comercio filtra exclusivamente avisos entrantes con el formato del comprobante. No procesa contraseñas, PIN, SMS ni OTP. El cliente confirma el primer nombre y los tres dígitos del **comprobante de pago**, no un código de acceso.
- El servidor compara nombre normalizado, importe, ventana, huella HMAC y código del comprobante; no guarda nombre o código en claro. La huella, ID del aviso y recibo reservado son únicos. El crédito usa una transición verificada y un movimiento de billetera único, con actualización de saldo atómica.
- No se generan nuevas solicitudes si no hay señal reciente del receptor. Si se corta la conexión, conservar comprobante y no repetir pagos.
- Modo review: verificación automática y crédito después de comprobar el historial real de Yape por el titular del comercio. Modo auto: candidato técnicamente probado solo con datos sintéticos; NO activar sin evaluación independiente de fraude, disponibilidad, reglas de Yape, recuperación y seguridad del teléfono.
- No usar simultáneamente el abono manual de WhatsApp y la aprobación Yape sobre el mismo pago. El flujo antiguo no conoce las referencias de este flujo.
- Límites iniciales: S/10–19 solicitados (hasta S/19.99 exactos), S/50 por cuenta y S/200 global en créditos automáticos por ventana móvil de 24h; los excesos quedan verificados para revisión. Estos límites son conservadores y requieren aprobación del comercio antes de lanzar.

## Configuración (apagada por defecto)
Solo hostname exacto vortexperu.store, en configuración de **Producción**. No habilitar en Preview.
- YAPE_LIVE_MODE: ausente/off; luego review únicamente tras aprobación; auto requiere revisión específica.
- YAPE_LIVE_DEVICE_TOKEN, YAPE_LIVE_MATCH_SECRET, YAPE_LIVE_REVIEW_TOKEN: 3 secretos aleatorios distintos, de 48+ caracteres, de ámbito exclusivo de producción. Nunca guardar en código ni enviar claves por chat. En caso de pérdida del teléfono, apagar y rotar token. La rotación del secreto de huellas exige migración y conciliación previa; no rotarlo con solicitudes activas.
- YAPE_LIVE_RECIPIENT_PHONE y YAPE_LIVE_RECIPIENT_NAME: número y nombre que el comercio autorice publicar y que coincidan con Yape. No usar información inventada.
- ORDERS_DB: billetera real existente. **No aplicar** ops/yape/0004_yape_live.sql a la base real durante pruebas. Respaldar y ensayar primero en una copia; reconciliar los saldos anteriores.
- yape-review.html: consola de revisión, token distinto del receptor. Verificar historial real, importe, titular y referencia única antes de aprobar; si no hay referencia confiable, escalar a conciliación manual. No aprobar por captura de pantalla. Restringir su acceso administrativo antes de lanzar (p. ej. Cloudflare Access).
- El receptor separado en android-receiver-live debe compilarse con Android SDK/Gradle y firmarse con clave de lanzamiento custodiada por el dueño. Nunca instalar un APK que Play Protect bloquee ni deshabilitar Play Protect. Validar permisos, firma, identidad del paquete y comportamiento con pantalla apagada/tras reinicio; revisar privacidad del teléfono. No hay APK firmado en esta rama.

## Antes de habilitar
1. Revisar la cuenta y las condiciones de Yape para uso comercial; no tratar los avisos como prueba bancaria infalible. Para automatización robusta, considerar una integración comercial con confirmación de pagos autenticada del proveedor.
2. Aprobar límites y destinatario, políticas de privacidad, retención/eliminación de huellas, atención de pagos vencidos y conciliación diaria. Definir el procedimiento de devolución y de pagos que quedaron sin aviso.
3. Probar en base desechable (node --test tests/yape-live.test.mjs), validar el entorno real de D1 y ejecutar pruebas integrales en entorno de ensayo.
4. Hacer copia de seguridad, revisar permisos, aplicar migración de forma controlada, publicar con modo apagado, instalar receptor firmado y verificar una conciliación sin dinero de clientes. Habilitar review únicamente con aprobación expresa.
5. Para detener el flujo fijar modo off y atender las solicitudes existentes manualmente; nunca eliminar historial o saldos para recuperar servicio.

En este candidato las pruebas simulan D1 con SQLite en memoria. No añaden dinero real. La rama no modifica el piloto ni la billetera de producción.

## Firma y conexión sin abrir cobros
- Se habilitó el workflow de compilación firmada únicamente en el push de esta rama, cuando el propietario configura `YAPE_RELEASE_SIGNING_ENABLED=yes` en Variables de Actions y los secretos cifrados `YAPE_RELEASE_KEYSTORE_BASE64` y `YAPE_RELEASE_KEYSTORE_PASSWORD`. El alias PKCS12 debe ser `vortex-yape`. El workflow no publica el keystore, contraseña ni tokens: solo APK verificado y SHA-256. No subir la clave al repositorio público.
- El propietario puede generar su clave local con `ops/yape/crear-clave-firma.ps1` y conservar una copia privada. Mantener la misma clave para actualizaciones posteriores; no usar una clave de debug ni desactivar Play Protect.
- `YAPE_LIVE_MODE=setup` permite exclusivamente ping autenticado del receptor y actualizar su heartbeat, sin crear ni verificar depósitos, sin registrar recibos ni exponer el destinatario. Permite comprobar la aplicación firmada antes de habilitar review.
- Base D1 aislada de validación `vortex-yape-readiness`: esquema ensayado en Cloudflare; operación QA sintética S/10.55 pasó de verified/saldo 0 a credited/saldo 1055/1 abono, incluso al repetir la transición. No usar esta base de QA como billetera de clientes.
