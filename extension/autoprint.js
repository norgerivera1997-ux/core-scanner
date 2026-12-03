// Core Logistic Scanner – imprime el label sola después de cada Publish en "Received For".
// Core Hub, al publicar, muestra un cuadro verde dentro de la página:
//   "Package(s) added successfully. Do you want to print label?  [Yes] [No]"
// El "Yes" abre un PDF en otra pestaña (/admin/print/label/all?received_id=…) y hay que imprimir a mano.
// Aquí se baja ese PDF y se imprime desde un marco invisible, sin abrir pestañas.
// Para que salga sin la ventana de imprimir, Chrome debe abrirse con --kiosk-printing
// (imprime directo en la impresora predeterminada de Windows).
(function () {
  const PRINTED = 'cls_printed';
  const done = () => { try { return JSON.parse(sessionStorage.getItem(PRINTED) || '[]'); } catch (e) { return []; } };
  const mark = id => { try { sessionStorage.setItem(PRINTED, JSON.stringify(done().concat(id).slice(-50))); } catch (e) {} };
  const palomita = () => { try { window.postMessage({ __clsPalomita: true }, '*'); } catch (e) {} };

  async function printPdf(href) {
    const r = await fetch(href, { credentials: 'include' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const blob = await r.blob();
    const head = await blob.slice(0, 5).text();
    if (head !== '%PDF-') throw new Error('no es PDF');
    const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:10px;height:10px;border:0;opacity:0;pointer-events:none';
    f.onload = () => {
      setTimeout(() => {
        try { f.contentWindow.focus(); f.contentWindow.print(); }
        catch (e) { window.open(href, '_blank'); }
        // se quita el marco un rato después (la impresión ya quedó en cola)
        setTimeout(() => { f.remove(); URL.revokeObjectURL(url); }, 60000);
      }, 300);
    };
    f.src = url;
    document.body.appendChild(f);
  }

  function check() {
    const a = document.querySelector('.alert-success a[href*="/print/label"]');
    if (!a || a.dataset.clsDone) return;
    a.dataset.clsDone = '1';
    const id = (a.href.match(/received_id=([^&]+)/) || [])[1] || a.href;
    if (done().includes(id)) return;            // ya se imprimió (por ejemplo al recargar)
    mark(id);
    palomita();
    const box = a.closest('.alert');
    const note = document.createElement('div');
    note.style.cssText = 'margin-top:6px;font-weight:600';
    note.textContent = 'Imprimiendo el label…';
    if (box) box.appendChild(note);
    printPdf(a.href)
      .then(() => { note.textContent = 'Label enviado a la impresora ✓'; })
      .catch(() => { note.textContent = 'No pude imprimir solo: toca Yes.'; a.dataset.clsDone = ''; });
  }

  // Versión vieja del aviso (ventanita del navegador o SweetAlert): aceptar "imprimir"
  const isPrint = t => /print|imprim/i.test(t || '');
  const origConfirm = window.confirm;
  window.confirm = function (msg) { if (isPrint(msg)) return true; return origConfirm.apply(this, arguments); };
  const swal = () => {
    const pop = document.querySelector('.swal2-popup');
    if (!pop || !isPrint(pop.innerText) || pop.dataset.clsDone) return;
    const btn = pop.querySelector('.swal2-confirm');
    if (btn) { pop.dataset.clsDone = '1'; palomita(); btn.click(); }
  };

  const run = () => { check(); swal(); };
  const start = () => {
    run();
    new MutationObserver(run).observe(document.documentElement, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
