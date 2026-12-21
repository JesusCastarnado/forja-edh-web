import assert from "node:assert/strict";
import test from "node:test";
import nodemailer from "nodemailer";
import handler from "../../api/novedades.js";

test("Solo el administrador envía, y cada mensaje tiene un único destinatario", async t => {
  const original = {...process.env};
  t.after(() => {process.env=original;});
  Object.assign(process.env,{FORJA_MAIL_FROM:"news@example.invalid",FORJA_SMTP_USER:"demo",FORJA_SMTP_PASS:"fake",FORJA_SMTP_HOST:"example.invalid",VERCEL_ENV:"production"});
  let admin=false, sends=[], pending=true;
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    if (url.endsWith("/user")) return Response.json({email:"admin@example.invalid",email_confirmed_at:"2026-01-01"});
    if (url.endsWith("/is_admin")) return Response.json(admin);
    const {op}=JSON.parse(options.body);
    if (op==="claim") {
      if (!pending) return Response.json(null);
      pending=false;
      return Response.json({uid:"1",address:"sub@example.invalid",ticket:"test"});
    }
    return Response.json({eligible:1,waiting:pending?1:0});
  });
  t.mock.method(nodemailer,"createTransport",()=>({sendMail:async m=>{sends.push(m);return {accepted:[m.to[0].address]};}}));
  const call=async(action,subject="Resumen")=>{
    const res={code:200,setHeader(){},status(code){this.code=code;return this;},json(data){this.data=data;}};
    await handler({method:"POST",headers:{authorization:"Bearer demo"},body:{action,subject,content:"Hola",to:"outside@example.invalid",expected:1}},res);
    return res;
  };
  assert.equal((await call("next")).code,403);
  admin=true;
  assert.equal((await call("test","Hola\nBcc: other")).code,400);
  assert.equal((await call("review")).data.eligible,1);
  assert.equal(sends.length,0);
  await call("test"); await call("start"); await call("next"); await call("next");
  assert.deepEqual(sends.map(m=>m.to.map(a=>a.address)),[["admin@example.invalid"],["sub@example.invalid"]]);
  assert.match(sends[1].text,/#baja-correo/);
  assert.equal(sends[1].from.address,"news@example.invalid");
});
