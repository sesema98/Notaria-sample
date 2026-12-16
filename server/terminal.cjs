"use strict";
const {createInterface}=require("node:readline/promises");
const {Writable}=require("node:stream");
async function collectPassword(label){
  if(process.env.NOTARIA_SETUP_PASSWORD)return process.env.NOTARIA_SETUP_PASSWORD;
  if(!process.stdin.isTTY)throw new Error("Ejecuta desde una terminal interactiva.");
  const rl=createInterface({input:process.stdin,output:new Writable({write(_chunk,_enc,done){done();}}),terminal:true});
  try{
    process.stdout.write(label);
    return await rl.question("");
  }finally{rl.close();process.stdout.write("\n");}
}
module.exports={collectPassword};
