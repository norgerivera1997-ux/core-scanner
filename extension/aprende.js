// Core Logistic Scanner – aprende también de los paquetes que se publican a mano en "Received For"
// (sin el escáner del teléfono). Al darle a Publish se guarda lo que tiene el formulario
// (cliente elegido de la lista de Core Hub, descripción, tracking, supplier) y, cuando Core Hub
// confirma que se publicó, se manda al panel de la extensión para subirlo a la base de datos compartida.
(function () {
  if (window.__clsAprende) return; window.__clsAprende = true;
  const KEY = 'cls_manual_snap';
  const q = s => document.querySelector(s);
  const txt = el => !el ? '' : String(el.tagName === 'SELECT' ? (el.selectedOptions[0] ? el.selectedOptions[0].text : '') : el.value || '').trim();

  function snapshot() {
    const u = document.getElementById('user_id'), o = u && u.selectedOptions && u.selectedOptions[0];
    if (!u || !u.value || !o) return null;                 // solo clientes elegidos de la lista de Core Hub
    const s = {
      id: String(u.value), name: String(o.text || '').trim(),
      d: txt(q('[name="boxes[0][detail]"]')),
      tr: txt(q('[name="boxes[0][tracking]"]')),
      sup: txt(q('#supplier_id')),
      at: Date.now()
    };
    return s.name ? s : null;
  }
  function save() { const s = snapshot(); try { if (s) sessionStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }

  // Se guarda justo al darle a Publish (antes de que Core Hub vacíe el formulario)
  document.addEventListener('submit', save, true);
  document.addEventListener('click', e => {
    const b = e.target && e.target.closest && e.target.closest('button, input[type=submit]');
    if (b && /publish/i.test(b.textContent || b.value || '')) save();
  }, true);

  // Cuando sale el aviso verde de Core Hub ("added successfully… print label?"), se manda lo guardado
  function check() {
    let s = null;
    try { s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) {}
    if (!s) return;
    if (Date.now() - s.at > 2 * 60e3) { sessionStorage.removeItem(KEY); return; }
    const ok = q('.alert-success a[href*="/print/label"]') ||
      [...document.querySelectorAll('.alert-success, .swal2-popup, .toast-success')].find(n => /success/i.test(n.innerText || ''));
    if (!ok) return;
    sessionStorage.removeItem(KEY);
    try { chrome.runtime.sendMessage({ cls: 'manualPublish', item: s }); } catch (e) {}
  }
  const start = () => { check(); new MutationObserver(check).observe(document.documentElement, { childList: true, subtree: true }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
