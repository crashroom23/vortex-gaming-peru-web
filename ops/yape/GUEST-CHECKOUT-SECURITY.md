# Candidato aislado: pedido único y conciliación sin doble acreditación

**No ejecutar la migración en producción todavía.** No existe un endpoint
público para guest-checkout-ledger.js y /api/recargas/buy sigue bloqueado.
El código es la capa interna de persistencia para integrar posteriormente.

- Un pedido activo por UID, prueba de validación única y clave privada de
  acceso de invitado. La identidad, precio, importe exacto, paquete y
  producto de proveedor no se pueden cambiar una vez reservados.
- Precio tomado de configuración del comercio y mapa del proveedor del lado
  servidor. Solo seis paquetes tienen identificadores confirmados en la
  documentación del repositorio; los restantes necesitan mapeo comprobado.
- Reserva de 1–10 céntimos. Si no hay ninguno disponible, no crear pedido ni
  aumentar el importe. La reserva se protege contra colisiones con la
  billetera anterior y se conserva 24 h para evitar reusar importes.
- No se aceptan capturas como prueba de pago. Solo el futuro adaptador
  autenticado del receptor puede registrar el evento; no el visitante.
- Nombre y código de comprobante se normalizan y convierten a HMAC, nunca se
  almacenan en claro. Verificación requiere clave del pedido, importe,
  ventana, nombre y código de tres dígitos y máximo tres intentos.
- Una notificación y una referencia bancaria se pueden usar una sola vez
  incluso entre billetera antigua y checkout invitado. La aprobación exige
  que el adaptador administrativo confirme el movimiento real independiente
  del aviso. No interpretar una huella o captura como confirmación bancaria.
- Solo un trabajador gana la transición de entrega y guarda una clave
  permanente de idempotencia en la base. Si hay timeout, no se debe emitir
  una nueva orden: reconciliar por la referencia original del proveedor.
  Una referencia de entrega no puede pertenecer a dos pedidos.

## Pruebas
node --test tests/guest-checkout-ledger.test.mjs tests/storefront-paused.test.mjs tests/yape-live.test.mjs tests/recarga-preview.test.mjs

## Activación pendiente
1. Probar migración 0005 únicamente en D1 aislada con copias de esquema,
   concurrencia real, límites de abuso, conciliación y retención.
2. Construir adaptadores de sesión invitada y prueba criptográfica firmada
   de UID; no aceptar UID, precio, referencia bancaria ni identidad de
   receptor como datos confiables de un navegador público. Autenticar y
   limitar tanto el receptor como el operador. Derivar settings del servidor.
3. Validar destinatario, condiciones comerciales, permisos legítimos del
   receptor y los avisos reales de Yape. Si el aviso está protegido o falta
   información, mantener revisión, no inventar el código.
4. Integrar proveedor en sandbox; comprobar costos, producto id, compatibilidad
   de región, clave de idempotencia y consulta de estado en caso de timeout.
5. Agregar reconciliación controlada de pendientes, expirados, pagos tardíos,
   referencia duplicada, devoluciones y estado desconocido, con auditoría
   y controles de reclamación. No eliminar órdenes ni abonos existentes.
6. Solo tras pruebas y aprobación abrir compras reales. No usar como prueba
   bancaria una captura de pantalla, ni pedir PIN o código de inicio de sesión.
