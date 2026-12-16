"use strict";
const {existsSync,chmodSync} = require("node:fs");
const {resolve} = require("node:path");
const {storage} = require("./storage.cjs");
try {
  if(!process.argv[2])throw new Error("Indica el destino del respaldo: node server/backup.cjs copia.sqlite");
  const target=resolve(process.argv[2]);
  if(existsSync(target))throw new Error("El archivo de destino ya existe.");
  const db=storage();
  db.prepare("VACUUM INTO ?").run(target);
  chmodSync(target,0o600);
  db.close();
  console.log("Respaldo guardado en "+target+".");
} catch(e) {
  console.error(e.message);
  process.exitCode=1;
}
