// Core Logistic Scanner – avisa a palomita.js si el aviso de publicado/imprimir es una ventanita del navegador
// avisa a palomita.js antes de que se abra.
(function () {
  const wrap = (name) => {
    const orig = window[name];
    if (typeof orig !== 'function') return;
    window[name] = function (msg) {
      try { if (/success|print|label|do you want|imprim|publi|éxito|exito|guardad/i.test(String(msg || ''))) window.postMessage({ __clsPalomita: true }, '*'); } catch (e) {}
      return orig.apply(this, arguments);
    };
  };
  wrap('confirm'); wrap('alert');
})();
