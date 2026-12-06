// Core Logistic Scanner – palomita verde "PUBLICADO" + un "pling" cuando Core Hub confirma la publicación
// Cuando aparece en la página el cuadro que confirma la publicación
// (el que pregunta si deseas imprimir), muestra una palomita verde grande abajo.
(function () {
  if (window.__clsPalomitaLoaded) return; window.__clsPalomitaLoaded = true;

  const TEXT = /successful|successfully|success|print label|print|label|do you want|imprimir|imprima|publicad|published|éxito|exito|guardad|saved/i;
  const BOX = '.swal2-popup, .swal-modal, .sweet-alert, .modal.show, .modal.in, .modal-dialog, .toast, .toast-success, .alert-success, .noty_bar, .iziToast, .jconfirm-box, .bootbox, [role="dialog"], [role="alertdialog"], [role="alert"]';
  let lastShown = 0;
  const seen = new WeakSet();

  const css = document.createElement('style');
  css.textContent = `
  #cls-palomita{position:fixed;left:50%;bottom:24px;transform:translateX(-50%) scale(.6);opacity:0;
    z-index:2147483647;pointer-events:none;display:flex;align-items:center;gap:22px;
    background:#16a34a;color:#fff;border-radius:28px;padding:22px 44px 22px 30px;
    box-shadow:0 12px 40px rgba(0,0,0,.35);font:800 46px/1 system-ui,Segoe UI,Arial,sans-serif;
    transition:transform .25s cubic-bezier(.2,1.6,.4,1),opacity .2s}
  #cls-palomita.on{opacity:1;transform:translateX(-50%) scale(1)}
  #cls-palomita svg{width:120px;height:120px;flex:none}
  #cls-palomita small{display:block;font-size:22px;font-weight:600;opacity:.9;margin-top:8px}`;
  (document.head || document.documentElement).appendChild(css);

  function beep() {
    // Un solo "pling" corto (menos de medio segundo)
    try {
      const a = new (window.AudioContext || window.webkitAudioContext)();
      const o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
      o.type = 'sine'; o.frequency.setValueAtTime(1568, t);
      o.connect(g); g.connect(a.destination);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.start(t); o.stop(t + 0.36);
      setTimeout(() => a.close(), 500);
    } catch (e) {}
  }

  function show() {
    if (window.top !== window) { try { window.top.postMessage({ __clsPalomita: true }, '*'); } catch (e) {} return; }
    const now = Date.now();
    if (now - lastShown < 1500) return;
    lastShown = now;
    let el = document.getElementById('cls-palomita');
    if (!el) {
      el = document.createElement('div'); el.id = 'cls-palomita';
      el.innerHTML = '<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="25" fill="#fff"/><path d="M14 27l8 8 16-17" fill="none" stroke="#16a34a" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg><div>PUBLICADO<small>Ya puedes imprimir</small></div>';
      document.body.appendChild(el);
    }
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    beep();
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove("on"), 3000);
  }

  const visible = (n) => { const r = n.getBoundingClientRect(); const s = getComputedStyle(n);
    return r.width > 40 && r.height > 20 && s.visibility !== 'hidden' && s.display !== 'none' && parseFloat(s.opacity || '1') > 0.05; };

  function check() {
    document.querySelectorAll(BOX).forEach((n) => {
      if (n.id === 'cls-palomita' || n.closest('#cls-palomita')) return;
      if (!visible(n)) { seen.delete(n); return; }
      if (seen.has(n)) return;
      if (TEXT.test(n.innerText || '')) { seen.add(n); show(); }
    });
  }

  let pending = false;
  new MutationObserver(() => { if (pending) return; pending = true; queueMicrotask(() => { pending = false; check(); }); })
    .observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });

  window.addEventListener('message', (e) => { if (e.data && e.data.__clsPalomita) show(); });

  // autoprint.js avisa cuando Core Hub confirmó que el paquete se publicó: se le pasa al panel de la
  // extensión, que se lo manda al teléfono para que salga la palomita "PUBLICADO" en el escáner.
  if (window.top === window) {
    window.addEventListener('message', (e) => {
      if (e.source !== window || !e.data || !e.data.__clsPublished) return;
      try { chrome.runtime.sendMessage({ type: 'clsPublished' }).catch(() => {}); } catch (x) {}
    });
  }

  // Para probarla: escribe "palomita" en cualquier parte de Core Hub (sin estar en un campo).
  let buf = '';
  document.addEventListener('keydown', (e) => {
    if (/input|textarea|select/i.test(e.target.tagName)) return;
    buf = (buf + e.key).slice(-8); if (buf.toLowerCase() === 'palomita') show();
  });
})();
