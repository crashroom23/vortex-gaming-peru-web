# Portada nueva sin cobros reales (02/01/2027)

La web anterior está conservada íntegramente en la rama
`backup-web-anterior-2027-01-02` (commit b850cbb48260f59036949b8bed2b00fcbb9f4558).
No se borraron cuentas, saldos ni registros de pagos.

La portada principal muestra el flujo de demostración sin registro. El pago real
de invitados y la compra al proveedor están deshabilitados. Los datos de pago
públicos anteriores se ocultan por defecto, no se crean nuevos abonos en la
billetera anterior y se bloquean la creación y reporte de nuevos pedidos por las
rutas antiguas de ruleta. Las operaciones existentes siguen disponibles para
conciliar y deben verificarse con el historial del comercio; no se abonan
automáticamente durante la pausa.

`VORTEX_STOREFRONT_MODE` debe permanecer sin configurar (o en un valor distinto
de `legacy`) en producción. El valor `legacy` solo se utiliza para comprobar
la restauración de la ruta previa de forma controlada. No habilitarlo ni
activar la nueva integración real por error. Verificar también antiguos
despliegues y enlaces de terceros; no aceptar una captura como confirmación.
