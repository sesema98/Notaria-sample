"use strict";
const QRCode=require("qrcode");
const tokenPattern=/^[a-f0-9]{32}$/;
const esc=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[ch]);
const dateText=value=>new Intl.DateTimeFormat("es-PE",{dateStyle:"long",timeZone:"America/Lima"}).format(new Date(value));

function configuredOrigin(value){
  if(!value)return null;
  const url=new URL(value);
  if(url.protocol!=="https:" || url.pathname!=="/" || url.username || url.password || url.search || url.hash){
    throw new Error("NOTARIA_PUBLIC_ORIGIN debe ser un origen HTTPS sin ruta ni credenciales.");
  }
  return url.origin;
}
function lookup(documents,token){
  if(!tokenPattern.test(token))return null;
  for(const doc of documents){
    const publication=(doc.publications||[]).find(entry=>entry.token===token);
    if(publication)return {doc,publication,current:!publication.revoked&&doc.state==="Aprobado"&&Boolean(doc.fingerprint)};
  }
  return null;
}
function verificationPage(match){
  const text=!match?"Código desconocido":match.current?"Publicación vigente":"Publicación inactiva";
  const body=match?.current?
    '<dl><dt>Tipo de documento</dt><dd>'+esc(match.doc.kind)+'</dd><dt>Versión</dt><dd>'+esc(match.doc.version)
    +'</dd><dt>Fecha de publicación</dt><dd>'+esc(dateText(match.publication.published))
    +'</dd><dt>Huella SHA-256</dt><dd><code>'+esc(match.doc.fingerprint)+'</code></dd></dl>'
    :'<p>'+(!match?'Verifica el enlace recibido.':'Solicita a la notaría un enlace vigente.')+'</p>';
  return '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Verificación documental · Notaría Torres Zevallos</title>'
    +'<style>body{background:#f7f4ec;color:#242016;font:16px system-ui;margin:0;padding:24px}main{background:#fffdf8;border:1px solid #e3d9c4;border-radius:14px;max-width:650px;padding:24px;margin:48px auto}h1{font:32px Georgia;margin:10px 0}p{line-height:1.5}dt{font-weight:700;margin-top:14px}dd{margin:4px 0 0}code{overflow-wrap:anywhere}.brand{color:#725420;font-weight:700}</style>'
    +'<main><span class="brand">NOTARÍA TORRES ZEVALLOS</span><h1>'+text+'</h1>'+body
    +'<p>La consulta valida el estado de una versión en el portal. La validación de firma digital acreditada se realiza por su canal correspondiente.</p></main></html>';
}
function publicRoutes(db,readState){
  const origin=configuredOrigin(process.env.NOTARIA_PUBLIC_ORIGIN);
  const counts=db.prepare("SELECT visits FROM verification_counts WHERE token=?");
  const count=db.prepare("INSERT INTO verification_counts(token,visits) VALUES(?,1) ON CONFLICT(token) DO UPDATE SET visits=MIN(visits+1,2147483647)");
  const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow",
    "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"};
  function metadata(documents){
    for(const doc of documents){
      for(const pub of doc.publications||[])pub.visits=counts.get(pub.token)?.visits||0;
    }
  }
  async function serve(req,res,pathname){
    if(req.method!=="GET")return false;
    const parts=/^\/(verificar|codigo-qr)\/([^/]*)$/.exec(pathname);
    if(!parts)return false;
    const [,kind,token]=parts;
    const match=tokenPattern.test(token)?lookup(readState().documents,token):null;
    if(kind==="verificar"){
      if(match?.current)count.run(token);
      res.writeHead(match?.current?200:match?410:404,{"Content-Type":"text/html; charset=utf-8",...headers});
      res.end(verificationPage(match));
    }else if(match?.current){
      const absolute=origin||"http://127.0.0.1:"+req.socket.localPort;
      const qr=await QRCode.toString(absolute+"/verificar/"+token,{type:"svg",errorCorrectionLevel:"M",margin:4});
      res.writeHead(200,{"Content-Type":"image/svg+xml; charset=utf-8",...headers});
      res.end(qr);
    }else{
      res.writeHead(404,headers);res.end();
    }
    return true;
  }
  return {serve,metadata,origin};
}
module.exports={publicRoutes};
