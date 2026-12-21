import nodemailer from "nodemailer";
import { createHash } from "node:crypto";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "../js/config.js";

const origin = "https://forjaedh.com";
const addressOK = s => typeof s === "string" && /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/.test(s);
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const fail = (n, error) => res.status(n).json({error});
  const env = process.env;
  const from = env.FORJA_MAIL_FROM;
  const port = Number(env.FORJA_SMTP_PORT || 587);
  const ready = !!(addressOK(from) && env.FORJA_SMTP_HOST && env.FORJA_SMTP_USER && env.FORJA_SMTP_PASS && [465,587].includes(port));
  if (req.method !== "POST") return fail(405,"Usa POST.");
  const auth = req.headers.authorization || "";
  if (!/^Bearer \S+$/.test(auth)) return fail(401,"Inicia sesión.");
  const headers = {apikey:SUPABASE_ANON_KEY, Authorization:auth, "Content-Type":"application/json"};
  const {action,subject,content,expected} = req.body || {};
  if (!["review","test","start","next"].includes(action) || typeof subject !== "string" ||
      !subject.trim() || subject.length > 150 || /[\r\n]/.test(subject) ||
      typeof content !== "string" || !content.trim() || content.length > 10000)
    return fail(400,"Revisa el asunto y el contenido.");
  const batch = createHash("sha256").update(JSON.stringify([subject.trim(),content.trim()])).digest("hex");
  async function rpc(name, data) {
    const r = await fetch(SUPABASE_URL + "/rest/v1/rpc/" + name, {method:"POST",headers,body:JSON.stringify(data)});
    if (!r.ok) throw Error("database");
    return r.json();
  }
  const dispatch = (op,recipient=null) => rpc("forja_news_dispatch",{op,batch,recipient,expected:op==="start"?expected:null});
  try {
    const verify = await fetch(SUPABASE_URL + "/auth/v1/user",{headers});
    if (!verify.ok) return fail(401,"Sesión caducada.");
    const user = await verify.json();
    if (!user.email_confirmed_at || !addressOK(user.email) || await rpc("is_admin",{}) !== true)
      return fail(403,"Solo administradores.");
    if (action === "review") return res.json({ready,from:addressOK(from)?from:null,...await dispatch("review")});
    if (!ready || env.VERCEL_ENV && env.VERCEL_ENV !== "production" && action !== "test")
      return fail(409,"Envío desactivado. Revisa el entorno y la configuración SMTP.");
    if (action === "start") {
      if (!Number.isSafeInteger(expected) || expected < 1) return fail(400,"Revisa los destinatarios.");
      return res.json(await dispatch("start"));
    }
    const test = action === "test";
    const person = test ? {address:user.email} : await dispatch("claim");
    if (!person) return res.json({...await dispatch("review"),done:true});
    const transport = nodemailer.createTransport({host:env.FORJA_SMTP_HOST,port,secure:port===465,requireTLS:true,
      auth:{user:env.FORJA_SMTP_USER,pass:env.FORJA_SMTP_PASS},disableFileAccess:true,disableUrlAccess:true,
      connectionTimeout:8000,greetingTimeout:8000,socketTimeout:12000});
    try {
      if (!addressOK(person.address)) throw Error("address");
      const footer = test ? "Prueba privada. En el envío real aparecerá el enlace de baja." :
        "Recibes estas novedades porque las activaste en Forja EDH. Para dejar de recibirlas, abre " + origin + "/#baja-correo/" + person.ticket;
      const info = await transport.sendMail({from:{name:"Forja EDH",address:from},to:[{address:person.address,name:""}],
        subject:(test?"[Prueba] ":"")+subject.trim(), text:content.trim()+"\n\n—\n"+footer});
      if (info.accepted?.length !== 1) throw Error("rejected");
    } catch {
      if (!test) await dispatch("uncertain",person.uid);
      return fail(502,"Envío detenido. Comprueba el proveedor antes de continuar. No se repiten entregas dudosas.");
    }
    return res.json(test ? {tested:true} : await dispatch("sent", person.uid));
  } catch { return fail(503,"No se pudo verificar el envío. Revisa Supabase y vuelve a comprobar los destinatarios."); }
}
