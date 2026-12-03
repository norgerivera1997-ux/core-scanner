// Core Logistic Scanner – después de Publish, acepta solo el aviso "¿Deseas imprimir?"
(function () {
  let flag = null;
  try { flag = sessionStorage.getItem('cls_autoprint'); sessionStorage.removeItem('cls_autoprint'); } catch (e) {}
  if (flag !== '1') return;
  const isPrint = t => /print|imprim/i.test(t || '');
  // Si es un confirm() del navegador
  const origConfirm = window.confirm;
  window.confirm = function (msg) { if (isPrint(msg)) return true; return origConfirm.apply(this, arguments); };
  // Si es un cartel de SweetAlert (o parecido)
  const tryClick = () => {
    const pop = document.querySelector('.swal2-popup, .modal.show');
    if (!pop || !isPrint(pop.innerText)) return false;
    const btn = pop.querySelector('.swal2-confirm') ||
      [...pop.querySelectorAll('button, a')].find(b => /^(yes|s[ií]|ok|print|imprimir)/i.test(b.textContent.trim()));
    if (btn) { try { window.postMessage({ __clsPalomita: true }, '*'); } catch (e) {} btn.click(); return true; }
    return false;
  };
  const obs = new MutationObserver(() => { if (tryClick()) obs.disconnect(); });
  const start = () => { if (!tryClick()) obs.observe(document.documentElement, { childList: true, subtree: true, attributes: true }); };
  if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
  setTimeout(() => obs.disconnect(), 20000);
})();
