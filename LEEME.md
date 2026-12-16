# Portal Notarial Torres Zevallos

Aplicación piloto para una sede. Incluye servidor HTTP, base SQLite persistente y usuarios con permisos. El paquete se entrega con datos vacíos. La base activa y las credenciales de prueba quedan fuera.

## Iniciar

1. Descomprime el proyecto y abre una terminal en la carpeta que contiene package.json.
2. Con Node.js 24 o posterior, ejecuta `npm ci` para instalar las dependencias del servidor. Luego ejecuta `npm run init -- admin` y crea una contraseña de al menos 12 caracteres. El nombre admin se puede sustituir por otro identificador.
3. Ejecuta `npm start`. Abre [http://127.0.0.1:8787](http://127.0.0.1:8787) en el navegador e ingresa con tu cuenta.
4. En Mantenimiento registra cuentas para las funciones de la sede. La cuenta administradora también puede desactivar usuarios.

Si partes del repositorio de código fuente, ejecuta primero `npm run build` con Python 3 para generar el HTML. La aplicación usa el módulo SQLite incluido en Node.js. El HTML empaquetado se sirve desde Node. Para regenerarlo desde los archivos de src, ejecuta `python3 build.py`. La base por defecto se guarda en `data/notaria.sqlite`.

## Recorrido operativo

- **Operaciones y Legal.** Alta de ticket o kardex, servicio con tarifa histórica, participantes, revisión, devolución con motivo, documentos internos, saldo y cierre. El cierre legal pide una referencia de instrumento que no se haya usado. Para concluir se exige saldo cero y una versión documental aprobada.
- **Caja y Cobranzas.** Apertura, pagos parciales, orden y conversión por el saldo, comprobante interno imprimible, anulación dentro de la caja de origen abierta, egresos y arqueo. Cada cierre guarda cobros por forma de pago, egresos, anulaciones, diferencia y comprobantes de su sesión. La ficha se puede imprimir o exportar como CSV. Una diferencia de arqueo requiere justificación.
- **Documentos.** Borrador editable, aprobación por perfil autorizado, versiones y retiro con motivo. La versión aprobada registra una huella SHA-256. Administración o Notario puede habilitar un enlace QR, revocarlo y emitir un enlace nuevo sin reactivar el anterior. Sustituir o retirar una versión invalida su enlace vigente. El reporte muestra publicaciones y consultas web, incluidas las realizadas directamente por enlace. La aprobación del portal es interna.
- **Registros Públicos.** Despacho a partir de un kardex concluido. Registro manual de referencias y estados de presentación, observación, inscripción o cierre. Cada transición queda en el historial.
- **Visita Notarial.** Asientos internos de cartas, libros, autorizaciones de viaje y poderes. Consultas cronológica y alfabética.
- **Administración.** Directorio con referencias internas, datos de contacto y activación. Los trámites nuevos pueden vincularse a una ficha existente. Los nombres guardados en trámites históricos se preservan.
- **Alertas.** Recordatorios asociados a expedientes, prioridad, fecha límite, vistas de pendientes, vencidas y resueltas, y registro de la respuesta en el historial.
- **Gestión.** Producción por servicio, expedientes concluidos y saldos pendientes, con filtros por fecha de ingreso, área y búsqueda.
- **Reportes y Mantenimiento.** Cruce de tickets con comprobantes, resumen por servicio, CSV, servicios, tarifas, usuarios y auditoría.

## Perfiles

Administrador gestiona usuarios y servicios. Notario revisa y aprueba documentos y puede concluir trámites. Operaciones y Legal gestionan casos de su área. Caja atiende cobros y órdenes. Archivo atiende documentos y registros. El servidor valida las acciones y filtra el acceso al estado para cada perfil. La numeración de comprobantes y los cambios concurrentes se controlan transaccionalmente.

## Verificación documental QR

En Documentos, abre una versión aprobada y usa **Publicar enlace QR**. La consulta pública muestra tipo, versión, fecha de publicación y huella. Los expedientes, nombres, títulos y el contenido quedan en el portal autenticado. Un enlace revocado comunica que la publicación está inactiva.

En modo local, el QR apunta a 127.0.0.1 y funciona desde la máquina que aloja el servidor. Para utilizarlo desde otros equipos, configura `NOTARIA_PUBLIC_ORIGIN` con el origen HTTPS de la sede y `NOTARIA_SECURE_COOKIE=1` detrás del proxy TLS. El informe de consultas cuenta visitas web a enlaces vigentes, incluidas las que no comienzan con un escaneo.

## Respaldo y restauración

- Genera una copia consistente con `npm run backup -- ruta/a/copia.sqlite`. El comando exige un archivo de destino nuevo.
- Para probar una copia en otra instancia, inicia Node con `NOTARIA_DB` apuntando al archivo copiado y `NOTARIA_PORT` en un puerto libre.
- Para restaurar la base activa, detén el servidor, conserva una copia de la base original y sus archivos auxiliares, y arranca con `NOTARIA_DB` apuntando a la copia validada.
- `npm run reset-password -- usuario` cambia una credencial desde la máquina del servidor y cierra las sesiones de esa cuenta.

## Alcance y pendientes

El Catálogo de módulos contrasta las opciones observadas con flujos locales disponibles. Las etiquetas locales indican cobertura en este piloto, con lógica y nombres de estados propios. Para una sustitución de LEGASYS quedan pendientes las reglas y excepciones por acto, las funciones heredadas, la migración conciliada de datos y la aceptación por la notaría.

También quedan pendientes la firma digital acreditada, la emisión tributaria, los intercambios entre notarías y las integraciones autorizadas con SUNARP, RENIEC, SUNAT, UIF y CNL. El registro de despacho manual no comunica con SUNARP. El comprobante de caja es interno.

Esta versión está diseñada para evaluación local y enlaza a 127.0.0.1. Antes de exponerla fuera de la computadora se requiere configurar un despliegue con HTTPS, cookies seguras, respaldos, separación operativa, pruebas de seguridad y aprobación de los flujos reales. El archivo SQLite guarda un estado transaccional de una sola sede. No se ha dimensionado para múltiples oficinas ni para alto volumen concurrente.
