# Portal Notarial Torres Zevallos

**v0.7 · Piloto para una sede notarial**

Portal web para gestionar trámites, expedientes, cobros y documentos en una sola sede. Usa un servidor Node.js, una base SQLite persistente y perfiles de acceso por función. La instalación local comienza con una base vacía y una cuenta administradora creada por el operador.

## Instalación local

Requisitos: Node.js 24 o posterior, npm y Python 3.

```sh
git clone https://github.com/sesema98/Notaria-sample.git
cd Notaria-sample
npm ci
npm run build
npm run init -- admin
npm start
```

El comando `init` se ejecuta una vez por base de datos y solicita una contraseña de al menos 12 caracteres. Abre [http://127.0.0.1:8787](http://127.0.0.1:8787) e inicia sesión con la cuenta creada. La base se guarda en `data/notaria.sqlite` por defecto.

Si ya tienes una instalación, respalda la base antes de actualizar. Después de incorporar los cambios, ejecuta `npm ci`, `npm run build` y reinicia el servidor con la misma configuración de base de datos.

## Módulos disponibles

| Módulo | Flujo disponible |
| --- | --- |
| Operaciones y Legal | Tickets con varios servicios y trámites, liquidación por conceptos, kárdex, notas internas y urgentes, datos de escritura, índices, revisión y cierre. |
| Caja y Cobranzas | Apertura, órdenes y cobro de varios trámites del mismo ticket con saldo y pago parcial por concepto. Comprobantes internos, anulaciones, egresos y arqueo por forma de pago. |
| Documentos y QR | Borradores, aprobación interna, versiones, huella SHA-256, publicación de enlaces de verificación, revocación e historial de consultas web. |
| Registros Públicos y Visita Notarial | Seguimiento manual de despachos y asientos internos de cartas, libros, viajes y poderes. |
| Clientes, Alertas y Gestión | Directorio de personas naturales y jurídicas, búsqueda local por documento, alertas con vencimiento, producción y saldos. |
| CNL y UIF / RO | Prevalidación de kardex, registro manual del resultado externo, lotes por periodo y umbral en USD y CSV de revisión interna. |
| Reportes, Mantenimiento y Auditoría | Pendientes de escriturar, cruce de tickets y comprobantes, exportación CSV de reportes operativos, servicios, tarifas, conceptos, series de instrumento, usuarios y auditoría. |

## Verificar un documento por QR

1. En **Documentos**, abre una versión aprobada y selecciona **Publicar enlace QR**.
2. Abre el enlace o escanea el código. La página de verificación muestra tipo, versión, fecha de publicación y huella. El contenido del documento y los datos del expediente permanecen en el portal autenticado.
3. En **Reportes → Documentos Digitales QR**, consulta el historial y el total de visitas web de cada enlace. Revocar el enlace, retirar el documento o sustituir su versión invalida el enlace vigente.

En modo local, el código apunta a la computadora que aloja el servidor. Para verificar desde otros equipos, el despliegue requiere un proxy con TLS, `NOTARIA_PUBLIC_ORIGIN` con el origen HTTPS de la sede y `NOTARIA_SECURE_COOKIE=1`.

## Cobrar varios trámites de un ticket

1. Abre Caja y selecciona **Cobrar** en el ticket de **Pendientes de pago**.
2. Selecciona los conceptos y ajusta los importes para un pago parcial. El formulario muestra el presupuesto, lo cobrado y el total a pagar.
3. Registra el pago con la forma de pago y, si corresponde, la referencia bancaria. Se abre un comprobante interno con el desglose por trámite. Los saldos quedan disponibles para el próximo cobro.

La anulación revierte el comprobante completo dentro de la caja de origen abierta. En el arqueo se cuenta una vez y se suma el total cobrado. Consulta el contraste con LEGASYS y el bloqueo de **Pases a escriturar** en [LEEME.md](LEEME.md).

## Consultar pendientes de escriturar

En **Reportes → Pendientes de escriturar**, filtra por fecha de guardado, usuario, servicio o kárdex. **Datos** lista los expedientes con minuta interna o parte de trabajo vigente, abiertos y sin instrumento. **Gráficos** muestra la evolución diaria y los totales por servicio, usuario y registro. Puedes abrir el expediente desde su número de kárdex.

## Operación y respaldo

| Configuración | Uso |
| --- | --- |
| `NOTARIA_DB` | Ruta de la base SQLite. El valor predeterminado es `data/notaria.sqlite`. |
| `NOTARIA_HOST` / `NOTARIA_PORT` | Dirección y puerto del servidor. Por defecto, `127.0.0.1:8787`. |
| `NOTARIA_PUBLIC_ORIGIN` | Origen HTTPS usado para generar los enlaces QR públicos. |
| `NOTARIA_SECURE_COOKIE` | Usa `1` en un despliegue con HTTPS para habilitar cookies de sesión seguras. |

Para crear un respaldo consistente, ejecuta `npm run backup -- ruta/a/copia.sqlite` con un destino que todavía no exista. Para cambiar una credencial y cerrar las sesiones de esa cuenta, ejecuta `npm run reset-password -- usuario`. Consulta [LEEME.md](LEEME.md) para ver los perfiles, el recorrido operativo y la recuperación de respaldos.

## Alcance del piloto

La versión está preparada para evaluación local en una sede. Quedan pendientes la firma digital acreditada, la emisión tributaria, la interconexión entre notarías y las integraciones oficiales con SUNARP, RENIEC, SUNAT, UIF y CNL. CNL y UIF / RO cubren la preparación interna. Las transmisiones y los formatos oficiales siguen pendientes de validación. El **Catálogo de módulos**, dentro del portal, identifica los flujos locales disponibles y las opciones pendientes.
