"use strict";
const {DatabaseSync} = require("node:sqlite");
const {mkdirSync,chmodSync} = require("node:fs");
const {dirname,resolve} = require("node:path");
const {randomBytes,scryptSync,timingSafeEqual} = require("node:crypto");
const {initial,roles} = require("../src/domain.js");

function storage() {
  const path=resolve(process.env.NOTARIA_DB || "data/notaria.sqlite");
  mkdirSync(dirname(path),{recursive:true,mode:0o700});
  const db=new DatabaseSync(path);
  chmodSync(path,0o600);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS office (id INTEGER PRIMARY KEY CHECK(id=1), state TEXT NOT NULL, revision INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, user TEXT UNIQUE NOT NULL, salt TEXT NOT NULL,
      digest TEXT NOT NULL, role TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS verification_counts (token TEXT PRIMARY KEY, visits INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
  `);
  db.prepare("INSERT OR IGNORE INTO office VALUES(1,?,0)").run(JSON.stringify(initial()));
  return db;
}
const validUser=user=>typeof user==="string" && /^[a-z][a-z0-9_.-]{2,39}$/.test(user);
function passwordRecord(password){
  if(typeof password!=="string" || password.length<12 || password.length>128)throw new Error("La contraseña debe tener entre 12 y 128 caracteres.");
  const salt=randomBytes(16).toString("hex");
  return [salt,scryptSync(password,salt,64).toString("hex")];
}
function matches(password,row){
  if(typeof password!=="string" || password.length>128)return false;
  const salt=row?.salt || "00000000000000000000000000000000";
  const expected=Buffer.from(row?.digest || "0".repeat(128),"hex");
  return timingSafeEqual(scryptSync(password,salt,64),expected) && Boolean(row?.active);
}
function addUser(db,user,password,role) {
  if(!validUser(user) || !roles.includes(role))throw new Error("Usuario o perfil inválido.");
  if(db.prepare("SELECT 1 FROM users WHERE user=?").get(user))throw new Error("Ese usuario ya existe.");
  const [salt,digest]=passwordRecord(password);
  db.prepare("INSERT INTO users(user,salt,digest,role) VALUES(?,?,?,?)").run(user,salt,digest,role);
}
module.exports={storage,validUser,matches,addUser,passwordRecord};
