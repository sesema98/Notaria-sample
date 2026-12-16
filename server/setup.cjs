"use strict";
const {storage,addUser,passwordRecord}=require("./storage.cjs");
const {collectPassword}=require("./terminal.cjs");
(async()=>{
  const [mode,user="admin"]=process.argv.slice(2);
  if(!["init","reset"].includes(mode))throw new Error("Uso: node server/setup.cjs init|reset usuario");
  const db=storage();
  if(mode==="init"&&db.prepare("SELECT 1 FROM users LIMIT 1").get())throw new Error("Ya existe un usuario. Usa la administración o el comando reset.");
  if(mode==="reset"&&!db.prepare("SELECT 1 FROM users WHERE user=?").get(user))throw new Error("No se encontró el usuario.");
  const password=await collectPassword("Contraseña (mínimo 12 caracteres): ");
  if(mode==="init")addUser(db,user,password,"administrador");
  else{
    const [salt,digest]=passwordRecord(password);
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("UPDATE users SET salt=?,digest=? WHERE user=?").run(salt,digest,user);
      db.prepare("DELETE FROM sessions WHERE user_id=(SELECT id FROM users WHERE user=?)").run(user);
      db.exec("COMMIT");
    }catch(e){db.exec("ROLLBACK");throw e;}
  }
  console.log("Credencial guardada para "+user+".");
  db.close();
})().catch(e=>{console.error(e.message);process.exitCode=1;});
