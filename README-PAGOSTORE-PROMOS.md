# Verificador de descuentos PayPal (RD) — Vortex Perú

Esta integración añade `/verificador` y un enlace debajo del verificador UID existente, sin reemplazar los servicios de recargas, pagos, billetera, ruleta o administración. La página consulta `/api/freefire/paypal-promos` (GET disponibilidad / POST consulta). Recibe únicamente un UID autorizado, usa Turnstile y llama a un Worker privado por Service Binding.

**Estado: prototipo de integración.** Las pruebas unitarias no son pruebas en vivo de PagoStore, del navegador Cloudflare ni del despliegue Pages. No activar en producción sin confirmar permiso para automatizar consultas y validar paquetes de un UID autorizado con y sin promoción real. La API no compra ni accede a PayPal, no guarda UIDs, no resuelve CAPTCHA ni elude bloqueos. Si se detecta una denegación, detiene la consulta.

## Configuración inicial en Cloudflare (una sola vez)

La tienda usa Pages con salida `public` y funciones en `functions/`. No se añade una configuración Wrangler a la raíz, porque podría sustituir los bindings y variables del proyecto existente.

### 1. Worker de prueba, privado

- En tu cuenta de Cloudflare crea un Worker nuevo desde el subdirectorio `workers/pagostore-promos`, sin asociarle un dominio público. Comprueba que `vortex-pagostore-promos` sea un nombre nuevo, o cambia el nombre en el Wrangler del subdirectorio antes de desplegar.
- Puedes usar el CLI en tu equipo autorizado: desde ese directorio, `npm install`, `npm test`, `npx wrangler login`, `npm run deploy`. Si usas la integración Git de Workers, apunta el directorio de compilación al subdirectorio y el comando de despliegue a `npx wrangler deploy`. No cambies el plan de la cuenta sin decidirlo explícitamente.
- El Worker utiliza Browser Run (binding BROWSER) y un Durable Object con almacenamiento SQLite para limitar consultas sin guardar UIDs. Se publica con `workers_dev: false`, sin URL pública, y la variable `PAGOSTORE_AUTOMATION_ENABLED=0`.

### 2. En el proyecto Pages existente, entorno Preview

En Settings > Bindings > Add > Service binding, crea `PAGOSTORE_PROMOS_SERVICE` y selecciona el Worker privado. No modifiques los bindings de la tienda existentes.

Crea un sitio/widget Turnstile para el dominio correspondiente y define sus variables en Pages:

- `PAGOSTORE_TURNSTILE_SITE_KEY`: sitekey público.
- `PAGOSTORE_TURNSTILE_SECRET`: secreto del widget, exclusivamente en Cloudflare (Secret). Nunca en GitHub ni en archivos.
- `PAGOSTORE_PROMOS_ENABLED=true`: habilitar exclusivamente en Preview cuando esté listo.

Si no se definió ninguna de las dos variables dedicadas, se reutiliza el par existente RA_TURNSTILE_SITE_KEY / RA_TURNSTILE_SECRET, siempre con acción pagostore_promos y hostname exacto; no se mezclan pares. El widget debe admitir el hostname específico de la vista previa. Si no está habilitado o configurado, el formulario informa que el servicio aún no está disponible. Solo si ya está autorizada la consulta automatizada y el entorno de pruebas está listo, cambia `PAGOSTORE_AUTOMATION_ENABLED` a `1` en el Worker. El valor por defecto del repositorio sigue en `0`.

### 3. Prueba de integración

Abre /verificador en el despliegue Preview e ingresa un UID que tengas autorización para consultar; verifica visualmente contra el precio de PagoStore para República Dominicana / PayPal. Prueba un UID con descuento y otro sin descuento. Si PagoStore rechaza automatizaciones, no intentes sortearlas; desactiva el servicio y utiliza una integración autorizada. Ajusta selectores únicamente si el flujo permitido de la página cambió. El escaneo intenta leer cantidades, precio DOP y precio tachado o comparación anónima. Se distingue el bono de diamantes del descuento porcentual. Cualquier paquete que no se pueda leer queda sin confirmar; no se presenta como ausencia de promociones.

### 4. Activar en producción

Después de una prueba exitosa, configura los mismos bindings/variables de Pages para Production, un widget Turnstile que admita el dominio real y activa la consulta solo tras validar los permisos. Revisa la vista previa antes de fusionar la rama. Cloudflare desplegará la rama de producción según la configuración Git de la cuenta.

### Cuota del piloto

El Worker limita a ocho consultas globales por día UTC y separa inicios por 65 s; cuenta incluso los intentos fallidos. El navegador tiene un objetivo de cierre a 45 s y se cierra en finally. Este límite es conservador y está pensado para pruebas, no tráfico comercial. La cuota Browser Run se comparte con otros proyectos de la cuenta; el código no garantiza cero facturación en un plan de pago. Antes de aumentar el tráfico, evalúa tiempos reales y cuotas. No se activa ningún plan de pago desde este repositorio.

## Pruebas locales sin acceder a PagoStore

Desde la raíz del repositorio (Node 24 recomendado para las pruebas ESM de Pages):

```sh
node --test workers/pagostore-promos/*.test.mjs tests/paypal-promos-api.test.mjs
```

Verifica detección del 50 %, rechazo del bono del 10 %, errores/paquetes sin confirmar, cuota y protección de la ruta Pages. Antes de desplegar, instala dependencias del Worker y ejecuta un dry run de Wrangler; GitHub Actions ya confirmó la compilación y el despliegue inicial del Worker desactivado, así como el enlace de servicio exclusivo en Preview. La consulta real en PagoStore sigue pendiente.

## Documentación oficial

- https://developers.cloudflare.com/pages/functions/bindings/
- https://developers.cloudflare.com/browser-run/playwright/
- https://developers.cloudflare.com/browser-run/pricing/
- https://developers.cloudflare.com/durable-objects/

### Ventana de prueba temporal

El piloto de integración usa `PAGOSTORE_PROMOS_PILOT_UNTIL` con un vencimiento de 15 minutos en Preview y en el Worker privado. Las consultas dejan de estar disponibles al vencer la ventana. La publicación en producción permanece deshabilitada; no se habilitan planes de pago.
