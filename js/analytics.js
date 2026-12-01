// Vercel Web Analytics, sin empaquetador: la web carga los .js tal cual en el navegador, así que no
// se puede hacer `import "@vercel/analytics"` (el navegador no sabe resolver ese nombre y deja de
// cargar app.js, play.js y vidas.js). Se pone el script que sirve Vercel en /_vercel/insights/,
// como en su guía para sitios estáticos. En local (localhost) no existe y no pasa nada.
if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !document.querySelector('script[src="/_vercel/insights/script.js"]')) {
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  const s = document.createElement("script");
  s.defer = true;
  s.src = "/_vercel/insights/script.js";
  document.head.appendChild(s);
}
