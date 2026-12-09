// La web se mudó de forja-edh-web.vercel.app a forjaedh.com. En la dirección antigua, esta página se va a la nueva
// (misma página y misma pestaña: #mazos, #analizar…) y se lleva lo que hay guardado en el navegador (mazos,
// colección, contador de vidas, ajustes), porque cada dirección tiene su propio almacenamiento: sin esto, quien
// usa la web sin cuenta perdería sus mazos al cambiar de dirección. Con cuenta, la nube los trae igual.
// Va en un <script> normal al principio de cada página, antes que la web. En la dirección nueva no hace nada.
(function () {
  var OLD = "forja-edh-web.vercel.app", NEW = "https://forjaedh.com";
  if (location.hostname !== OLD) return;
  document.documentElement.style.visibility = "hidden"; // que no se vea la web vieja un instante
  var target = location.pathname + location.search + location.hash, go = function (hash) { location.replace(NEW + "/migrar.html#" + hash); };
  var plain = function () { location.replace(NEW + target); };
  try {
    // Lo que no viaja: la sesión (se entra otra vez; con cuenta, la nube trae todo), el inicio de sesión a medias
    // y las partidas online guardadas (son de una semana y de cada sala).
    var skip = /^forja-(auth|login-|play-|sala-|lobby|pass)/, data = {};
    for (var k = 0; k < localStorage.length; k++) { var key = localStorage.key(k); if (/^forja-/.test(key) && !skip.test(key)) data[key] = localStorage.getItem(key); }
    if (!Object.keys(data).length || !window.CompressionStream) { plain(); return; }
    var bytes = new TextEncoder().encode(JSON.stringify({ v: 1, data: data }));
    new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer().then(function (buf) {
      var b = new Uint8Array(buf), s = "";
      for (var i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
      var d = btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      if (d.length > 1500000) { plain(); return; } // demasiado para una dirección: solo se va (con cuenta, la nube lo trae)
      go("d=" + d + "&ir=" + encodeURIComponent(target));
    }, plain);
  } catch (e) { plain(); }
})();
