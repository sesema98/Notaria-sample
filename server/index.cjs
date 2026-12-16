"use strict";
const {createServer} = require("node:http");
const {existsSync,readFileSync} = require("node:fs");
const {join} = require("node:path");
const {randomBytes,randomUUID,createHash} = require("node:crypto");
const domain = require("../src/domain.js");
const {storage,validUser,matches,addUser} = require("./storage.cjs");
const db=storage();
const verification=require("./verification.cjs").publicRoutes(db,()=>JSON.parse(stateRow().state));
const root=join(__dirname,"..");
const artifact=join(root,"Portal Notarial.html");
if(!existsSync(artifact))throw new Error("Falta el HTML. Ejecuta python3 build.py.");
const html=readFileSync(artifact);
const cookieName="notaria_sid";
const secured=process.env.NOTARIA_SECURE_COOKIE==="1";
const duration=8*60*60*1000;
const digest=token=>createHash("sha256").update(token).digest("hex");
const noCache={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
function send(res,code,value,headers={}){
  const body=JSON.stringify(value);
  res.writeHead(code,{"Content-Type":"application/json; charset=utf-8",...noCache,...headers});
  res.end(body);
}
function cookie(value,max){
  return cookieName+"="+value+"; Path=/; HttpOnly; SameSite=Strict; Max-Age="+max+(secured?"; Secure":"");
}
function session(req){
  const token=(req.headers.cookie||"").split(";").map(s=>s.trim()).find(s=>s.startsWith(cookieName+"="))?.slice(cookieName.length+1);
  if(!token||!/^\w{64}$/.test(token))return null;
  return db.prepare(`SELECT sessions.hash, users.id, users.user, users.role
    FROM sessions JOIN users ON users.id=sessions.user_id WHERE hash=? AND expires>? AND users.active=1`).get(digest(token),Date.now()) || null;
}
function stateRow(){return db.prepare("SELECT state,revision FROM office WHERE id=1").get();}
const privileged = role => ["administrador","notario"].includes(role);
function project(full,row,user){
  const scoped=structuredClone(full);
  const area={operaciones:"Operaciones",legal:"Legal"}[user.role];
  if(area)scoped.tickets=scoped.tickets.filter(t=>t.area===area);
  if(!domain.legalRoles.includes(user.role)){
    scoped.tickets.forEach(t=>{delete t.legalNotes;});
  }
  const ids=new Set(scoped.tickets.map(t=>t.id));
  scoped.alerts=(scoped.alerts || []).filter(alert=>ids.has(alert.ticketId));
  scoped.uifBatches=privileged(user.role)?(scoped.uifBatches||[]):[];
  scoped.concepts??=[];
  scoped.registerRules??={};
  delete scoped.instrumentCounters;
  const clients=scoped.clients || [];
  if(privileged(user.role))scoped.clients=clients;
  else if(["operaciones","legal"].includes(user.role))scoped.clients=clients.filter(c=>c.active).map(({id,name})=>({id,name,active:true}));
  else scoped.clients=[];
  if(!["administrador","notario","caja"].includes(user.role)){
    scoped.cash=null;scoped.closures=[];scoped.orders=[];scoped.expenses=[];
  }
  if(user.role==="caja" || user.role==="archivo"){
    scoped.tickets=scoped.tickets.map(({participants,notes,act,cnl,...t})=>({...t,participants:[],notes:""}));
    if(user.role==="caja")scoped.tickets.forEach(t=>{t.history=[];});
  }
  scoped.documents=user.role==="caja"?[]:scoped.documents.filter(d=>ids.has(d.ticketId));
  verification.metadata(scoped.documents);
  if(!["administrador","notario","legal","archivo"].includes(user.role)){
    scoped.registry=[];scoped.visits=[];
  }
  if(!privileged(user.role))scoped.audit=[];
  if(user.role==="administrador")scoped.users=db.prepare("SELECT user,role,active FROM users ORDER BY user").all();
  return {state:scoped,revision:row.revision,account:{user:user.user,role:user.role},publicOrigin:verification.origin};
}
function current(user){const row=stateRow();return project(JSON.parse(row.state),row,user);}
function jsonBody(req){
  return new Promise((resolve,reject)=>{
    const chunks=[];let size=0;
    req.on("data",chunk=>{
      size+=chunk.length;
      if(size>64000){reject(new Error("Solicitud demasiado grande."));req.destroy();return;}
      chunks.push(chunk);
    });
    req.on("error",reject);
    req.on("end",()=>{try{resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));}catch{reject(new Error("Solicitud JSON inválida."));}});
  });
}
function command(user,data){
  const {command,payload={},revision}=data;
  if(!payload || typeof payload!=="object" || Array.isArray(payload))throw new Error("Datos de operación inválidos.");
  let result;
  db.exec("BEGIN IMMEDIATE");
  try{
    const row=stateRow();
    if(revision!==row.revision){db.exec("ROLLBACK");return null;}
    const state=JSON.parse(row.state);
    const now=new Date().toISOString(),id=randomUUID();
    if(["user.add","user.toggle"].includes(command)){
      if(user.role!=="administrador")throw new Error("Solo Administración gestiona usuarios.");
      const target=payload.user;
      if(!validUser(target))throw new Error("Especifica un usuario válido.");
      if(command==="user.add")addUser(db,target,payload.password,payload.role);
      else{
        if(target===user.user)throw new Error("No puedes desactivar tu cuenta actual.");
        const existing=db.prepare("SELECT id,active FROM users WHERE user=?").get(target);
        if(!existing)throw new Error("El usuario no existe.");
        db.prepare("UPDATE users SET active=? WHERE id=?").run(existing.active?0:1,existing.id);
        db.prepare("DELETE FROM sessions WHERE user_id=?").run(existing.id);
      }
      state.audit.unshift({id,date:now,user:user.user,role:user.role,command,resource:target});
      result={};
    }else{
      result=domain.act(state,command,payload,user,{now,id,digest});
    }
    db.prepare("UPDATE office SET state=?,revision=revision+1 WHERE id=1").run(JSON.stringify(state));
    db.exec("COMMIT");
  }catch(e){db.exec("ROLLBACK");throw e;}
  return {...current(user),result};
}
const attempts=new Map();
function limited(req){
  const address=req.socket.remoteAddress;
  const now=Date.now();
  for(const [key,value] of attempts)if(now-value.start>600000)attempts.delete(key);
  const record=attempts.get(address)||{start:now,count:0};
  if(record.count>=12)return true;
  record.count++;
  attempts.set(address,record);
  return false;
}
async function handle(req,res){
  const pathname=new URL(req.url,"http://localhost").pathname;
  if(await verification.serve(req,res,pathname))return;
  if(req.method==="GET" && pathname==="/"){
    res.writeHead(200,{"Content-Type":"text/html; charset=utf-8",...noCache,"X-Frame-Options":"DENY",
      "Content-Security-Policy":"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"});
    res.end(html);return;
  }
  if(req.method==="POST"){
    if(req.headers["x-notaria-request"]!=="1" || req.headers["sec-fetch-site"]==="cross-site" ||
      !String(req.headers["content-type"]).startsWith("application/json")){
      send(res,403,{error:"Origen de solicitud no permitido."});return;
    }
    if(pathname==="/api/login"){
      if(limited(req)){send(res,429,{error:"Demasiados intentos. Espera diez minutos."});return;}
      const data=await jsonBody(req);
      const row=validUser(data.user)?db.prepare("SELECT * FROM users WHERE user=?").get(data.user):null;
      if(!matches(data.password,row)){send(res,401,{error:"Usuario o contraseña incorrectos."});return;}
      attempts.delete(req.socket.remoteAddress);
      const token=randomBytes(32).toString("hex");
      db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
      db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(digest(token),row.id,Date.now()+duration);
      send(res,200,current(row),{"Set-Cookie":cookie(token,duration/1000)});return;
    }
  }
  if(!pathname.startsWith("/api/")){send(res,404,{error:"Ruta no encontrada."});return;}
  const user=session(req);
  if(!user){send(res,401,{error:"Inicia sesión para continuar."});return;}
  if(req.method==="GET" && pathname==="/api/state"){send(res,200,current(user));return;}
  if(req.method==="POST" && pathname==="/api/client-by-document"){
    if(!["administrador","notario","operaciones","legal"].includes(user.role)){
      send(res,403,{error:"Tu perfil no puede consultar clientes por documento."});return;
    }
    const input=await jsonBody(req);
    const doc=domain.clientDocument(input.documentType,input.documentNumber);
    const clients=JSON.parse(stateRow().state).clients||[];
    const client=clients.find(c=>c.active&&c.document?.type===doc.type&&c.document.number===doc.number);
    send(res,200,{client:client?{id:client.id,name:client.name}:null});return;
  }
  if(req.method==="POST" && pathname==="/api/logout"){
    db.prepare("DELETE FROM sessions WHERE hash=?").run(user.hash);
    send(res,200,{},{"Set-Cookie":cookie("",0)});return;
  }
  if(req.method==="POST" && pathname==="/api/command"){
    const result=command(user,await jsonBody(req));
    send(res,result?200:409,result||{...current(user),error:"Otro usuario actualizó los datos. Vuelve a abrir la operación."});return;
  }
  send(res,404,{error:"Ruta no encontrada."});
}
const server=createServer((req,res)=>handle(req,res).catch(e=>{
  if(!res.headersSent && !res.destroyed)send(res,400,{error:e.message});
}));
server.requestTimeout=15000;
server.listen(Number(process.env.NOTARIA_PORT||8787),process.env.NOTARIA_HOST||"127.0.0.1",()=>{
  console.log("Portal notarial en http://"+server.address().address+":"+server.address().port);
  if(!db.prepare("SELECT 1 FROM users LIMIT 1").get())console.log("Crea el primer administrador con node server/setup.cjs init admin");
});
