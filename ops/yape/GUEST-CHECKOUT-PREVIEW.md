# Vista previa de recarga sin registro

Ruta: /recarga.html (también desde Compra de prueba desde la portada).
No se activa ninguna compra ni se muestran destinatarios ni QR reales. El jugador
ficticio y el código 123 prueban únicamente la interfaz. Si la verificación real
está configurada, la ruta reutiliza la API y Turnstile actuales. No se guarda el
UID ni el comprobante en el navegador y no se envían los datos del recibo de prueba.

Los paquetes corresponden al catálogo de la tienda y respetan su configuración
pública cuando la API está disponible. Si no lo está, se muestran los precios de
referencia del repositorio, solamente para probar el diseño.

La diferencia en la nueva plantilla es de uno a diez céntimos de prueba.
En el candidato de billetera autenticada el servidor también limita nuevas
reservas a 10 céntimos; conserva la validación antigua para pagos ya emitidos.
Si las 10 variantes están reservadas, el servidor no asigna un monto mayor.

## Pendiente antes de habilitar compras de invitados
- Pedido persistente con token privado aleatorio, precio del catálogo del lado
  servidor, UID verificado y proveedor/producto de recarga autorizado.
- Reserva de importe atómica, expiración, conciliación de pagos tardíos y
  prevención de duplicados; el importe de la interfaz no es una reserva real.
- Separar el receptor del teléfono, la confirmación bancaria y la ejecución de
  la recarga; introducir controles de revisión y referencias idempotentes.
- Confirmar la recepción estable de avisos del comercio y la API de entrega
  con pruebas autorizadas. Mantener /api/recargas/buy bloqueado mientras tanto.
- Revisar protección contra abuso, privacidad, límites, condiciones del
  proveedor y manejo de devoluciones. No solicitar PIN ni OTP de inicio de sesión.

Pruebas: node --test tests/yape-live.test.mjs tests/recarga-preview.test.mjs
