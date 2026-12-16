# Portal Notarial Torres Zevallos

Aplicación piloto para una sede. Incluye servidor HTTP, base SQLite persistente y usuarios con permisos. El paquete se entrega con datos vacíos. La base activa y las credenciales de prueba quedan fuera.

## Iniciar

1. Descomprime el proyecto y abre una terminal en la carpeta que contiene package.json.
2. Con Node.js 24 o posterior, ejecuta `npm ci` para instalar las dependencias del servidor. Luego ejecuta `npm run init -- admin` y crea una contraseña de al menos 12 caracteres. El nombre admin se puede sustituir por otro identificador.
3. Ejecuta `npm start`. Abre [http://127.0.0.1:8787](http://127.0.0.1:8787) en el navegador e ingresa con tu cuenta.
4. En Mantenimiento registra cuentas para las funciones de la sede. La cuenta administradora también puede desactivar usuarios.

Si partes del repositorio de código fuente, ejecuta primero `npm run build` con Python 3 para generar el HTML. La aplicación usa el módulo SQLite incluido en Node.js. El HTML empaquetado se sirve desde Node. Para regenerarlo desde los archivos de src, ejecuta `python3 build.py`. La base por defecto se guarda en `data/notaria.sqlite`.

## Recorrido operativo

- **Operaciones y Legal.** Alta de ticket con varios servicios, creación de uno o varios trámites por línea según configuración y liquidación por servicio. Kardex, índices cronológico y alfabético, participantes, revisión, devolución con motivo, documentos internos, saldo y cierre. El cierre legal pide una referencia de instrumento que no se haya usado. Para concluir se exige saldo cero y una versión documental aprobada.
- **Caja y Cobranzas.** Apertura, cobro de varios trámites en un ticket, pagos parciales, orden y conversión por el saldo, comprobante interno imprimible, anulación dentro de la caja de origen abierta, egresos y arqueo. Cada cierre guarda cobros por forma de pago, egresos, anulaciones, diferencia y comprobantes de su sesión. La ficha se puede imprimir o exportar como CSV. Una diferencia de arqueo requiere justificación.
- **Documentos.** Borrador editable, aprobación por perfil autorizado, versiones y retiro con motivo. La versión aprobada registra una huella SHA-256. Administración o Notario puede habilitar un enlace QR, revocarlo y emitir un enlace nuevo sin reactivar el anterior. Sustituir o retirar una versión invalida su enlace vigente. El reporte muestra publicaciones y consultas web, incluidas las realizadas directamente por enlace. La aprobación del portal es interna.
- **Registros Públicos.** Despacho a partir de un kardex concluido. Registro manual de referencias y estados de presentación, observación, inscripción o cierre. Cada transición queda en el historial.
- **Visita Notarial.** Asientos internos de cartas, libros, autorizaciones de viaje y poderes. Consultas cronológica y alfabética.
- **Administración.** Directorio de personas naturales y jurídicas con documento, referencia interna, ubicación, contacto y activación. El alta de trámites permite buscar la ficha por tipo y número de documento en el directorio local. Los trámites nuevos pueden vincularse a una ficha existente. Los nombres guardados en trámites históricos se preservan.
- **Alertas.** Recordatorios asociados a expedientes, prioridad, fecha límite, vistas de pendientes, vencidas y resueltas, y registro de la respuesta en el historial.
- **Gestión.** Producción por servicio, expedientes concluidos y saldos pendientes, con filtros por fecha de ingreso, área y búsqueda.
- **CNL y UIF / RO.** Validación interna por selección de kardex y registro manual de constancias y rechazos externos. Lotes de revisión con fechas, tipo de cambio, umbral y valor declarado del acto. Los casos con datos faltantes quedan visibles para corrección y el lote puede descargarse en CSV.
- **Reportes y Mantenimiento.** Cruce de tickets con comprobantes, resumen por servicio, CSV, servicios, tarifas, conceptos, configuración de registros, usuarios y auditoría.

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

### Contraste funcional de la v0.7

| Pantalla revisada en LEGASYS | Flujo incorporado al portal | Alcance pendiente |
| --- | --- | --- |
| Crear Ticket de Operaciones y sus reglas | Ticket común con varias líneas, cantidad de trámites por servicio, registro requerido y liquidación desglosada, conceptos fijos o editables y cantidades opcionales. Búsqueda de ficha por tipo y número de documento. | Validación externa de identidad, tarifas por convenio y reglas especiales de cada acto. |
| Caja → Pendientes de pago → Formulario de Cobro | El JSON registra Pendientes de pago. Se verificó un ticket histórico con dos trámites, conceptos cobrados y saldo cero. El formulario muestra selección de conceptos, importe editable, pago parcial y total común. La bandeja de LEGASYS muestra fechas Desde y Hasta. El piloto filtra por fecha de ingreso, conserva una fila por ticket agrupado y guarda el desglose en un comprobante interno por pago. | Validar reglas tributarias y emisión fiscal. |
| Plataforma Legal → Pases a escriturar | La lista de Legal falló. Se volvió a abrir el cuadro desde las fichas de dos kárdex en etapas distintas, **Ticket generado** y **Documento almacenado**. Ambos devolvieron el error de columna faltante `SQLSTATE[42S22]`. El segundo kárdex se abrió desde el reporte operativo. | Verificar en LEGASYS la generación de borrador, el pase efectivo, las transiciones y los permisos antes de incorporar la operación. |
| Reportes → Pendientes escriturar | La ruta del menú coincide con la del JSON. Se comprobó la búsqueda por servicio, la apertura del kárdex desde los resultados y las vistas **Datos** y **Gráficos**. La pantalla ofrece filtros por usuario y fechas. El piloto lista un resultado por kárdex y resume por fecha, servicio, usuario y registro. | Conciliar las reglas de selección y los usuarios atribuidos por LEGASYS durante la migración. |
| Legal → Ficha del kárdex → Acciones → Notas legales | Se verificó el formulario con tipo y detalle, y las vistas de activas y desactivadas. El piloto permite registrar y consultar **Nota interna** y **Urgente**, con desactivación justificada e historial. | Validar el comportamiento de las demás categorías, menciones y permisos que aplica LEGASYS. |
| Bandeja CNL | Filtros por registro, kardex, fechas y estados. Prevalidación masiva de datos mínimos y bitácora de resultados ingresados manualmente. | Reglas oficiales del validador, transmisión y acuses automáticos. El estado registrado por un usuario refleja su constancia externa. |
| Importación UIF | Lote interno con periodo, tipo de cambio, umbral en USD, casos pendientes y revisión. El valor del acto se ingresa en Legal. | Los requisitos del formato oficial, las reglas por acto y la presentación ante las entidades requieren validación. |

Configura el registro notarial de cada servicio personalizado en Mantenimiento antes de crear trámites nuevos. Los tickets, documentos y cobros anteriores conservan sus identificadores, importes y rutas. Los registros históricos sin datos de escritura pueden completarse desde la ficha Legal. Para recabar requisitos pendientes se necesita acceso a las pantallas de referencia y ejemplos autorizados de cada flujo.

En el cobro agrupado, cada importe queda asignado a su concepto y trámite. Para pagos antiguos del portal que solo guardan un total, Caja distribuye ese total en el orden de la tarifa después de reservar las asignaciones explícitas. Si una orden pendiente queda saldada, pasa a **Pagada en Caja**. Al anular se revierten todos los importes de ese comprobante, siempre que su caja de origen siga abierta y que ningún trámite del comprobante esté concluido.

**Pendientes de escriturar** y **Notas legales** están disponibles para Administración, Notario y Legal. El reporte usa la última minuta interna o parte de trabajo vigente de cada kárdex abierto sin instrumento. Filtra por la fecha y el usuario del último guardado en el piloto. En documentos de versiones anteriores que todavía no tienen ese registro, usa los datos del alta documental. Las notas se desactivan en kárdex abiertos por su autor, Administración o Notario. La nota conserva su texto, autor, fecha y motivo de desactivación.

En Mantenimiento, crea los conceptos, indica si la cantidad es editable y si se puede omitir, y asígnalos a la tarifa de un servicio. El sistema calcula los importes en el servidor y conserva el desglose del alta. Si desactivas un concepto asignado, revisa la composición de la tarifa del servicio antes de utilizarla en tickets nuevos.

En **Registros por notaría**, el modo manual conserva el ingreso de instrumento al cierre. El modo automático asigna un correlativo al concluir, con un prefijo propio del registro y la opción de reinicio anual. La numeración automática se genera para esta sede dentro de la transacción de cierre. La configuración de series de LEGASYS debe conciliarse antes de una migración operativa.
