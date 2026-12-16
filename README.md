# Notaria-sample

Portal Notarial Torres Zevallos. Aplicación piloto para una sede con gestión de trámites, Caja, Cobranzas, documentos con verificación QR, alertas y registros internos.

## Inicio local

Con Node.js 24 o posterior y Python 3:

```sh
npm ci
npm run build
npm run init -- admin
npm start
```

Abre [http://127.0.0.1:8787](http://127.0.0.1:8787). El comando de inicialización crea la primera cuenta administradora.

Consulta [LEEME.md](LEEME.md) para ver los flujos disponibles, el procedimiento de respaldo y el alcance del piloto.
