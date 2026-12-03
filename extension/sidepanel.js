// Core Logistic Scanner – panel lateral de la extensión
const FORM_URL = 'https://corehub.biz/admin/received/for';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let code = '', es = null, queue = [], busy = false, waiting = false, printerOk = false, printerName = '';
let orion = []; // nombres de clientes que van como "Orion Services"

// ---- Reglas de grupos ----
// Clientes de GEO que se registran como "Orion Services" (se pueden poner aquí fijos
// para que lleguen a todas las computadoras, o agregarlos desde el panel).
const ORION_FIJOS = [];
const ORION_CUSTOMER = 'Orion Services';
const MS_CUSTOMER = 'Steffie Mando';
const DESC = { PBM: 'General Cargo', PE: 'Personal Effects' };

const up = s => String(s || '').toUpperCase();
const words = s => up(s).replace(/[^A-Z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
// Busca el código de grupo pegado o separado: "GEO5013", "PBMOCEANCOREO", "JLX JUAN".
// No cuenta si sigue otra letra (así "GEORGE" no es GEO).
const hasGroup = (s, g) => new RegExp('(^|[^A-Z])(' + g + ')(?=[^A-Z]|$|AIR|OCEAN)').test(up(s));
function groupOf(s) {
  if (!s) return '';
  if (hasGroup(s, 'PBM|MS')) return 'PBM';
  if (hasGroup(s, 'JALEX|JLX|GEO|DSR')) return 'PE';
  return '';
}
const scanText = scan => [scan.group, scan.raw, scan.label, scan.search].filter(Boolean).join(' ');
const isMS = scan => hasGroup(scanText(scan), 'MS');
// Orion: todas las palabras del nombre de la lista aparecen en la etiqueta (el orden no importa)
function isOrion(scan) {
  const have = new Set(words(scanText(scan)));
  return [...ORION_FIJOS, ...orion].some(n => { const w = words(n); return w.length >= 2 && w.every(x => have.has(x)); });
}

function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = crypto.getRandomValues(new Uint8Array(10));
  return [...r].map(b => A[b % A.length]).join('');
}

async function init() {
  const s = await chrome.storage.local.get(['code', 'queue', 'printerOk', 'printerName', 'orion']);
  printerOk = !!s.printerOk; printerName = s.printerName || '';
  orion = s.orion || [];
  $('orion').value = orion.join('\n'); $('on').textContent = orion.length ? `(${orion.length})` : '';
  renderPrinter();
  code = s.code || newCode();
  queue = s.queue || [];
  await chrome.storage.local.set({ code });
  $('code').textContent = code;
  renderQueue();
  connect();
  setInterval(tick, 1500);
}

$('osave').onclick = async () => {
  orion = $('orion').value.split('\n').map(x => x.trim()).filter(Boolean);
  await chrome.storage.local.set({ orion });
  $('on').textContent = orion.length ? `(${orion.length})` : '';
  $('osaved').textContent = 'Guardado ✓'; setTimeout(() => $('osaved').textContent = '', 2000);
};

function connect() {
  if (es) es.close();
  es = new EventSource(`https://ntfy.sh/cls-${code}/sse`);
  es.onopen = () => { $('conn').textContent = 'Conectado. Escanea con el iPhone.'; $('conn').className = 'ok'; };
  es.onerror = () => { $('conn').textContent = 'Sin conexión, reintentando…'; $('conn').className = 'err'; };
  es.onmessage = e => {
    try {
      const d = JSON.parse(e.data);
      if (d.event !== 'message') return;
      const scan = JSON.parse(d.message);
      if (!scan.tracking) return;
      if (queue.some(q => q.tracking === scan.tracking && scan.tracking !== 'delivery by Walmart')) return;
      queue.push(scan); save(); renderQueue();
    } catch (x) {}
  };
}

function save() { chrome.storage.local.set({ queue }); }
function renderQueue() {
  $('qn').textContent = queue.length;
  $('queue').innerHTML = queue.map((q, i) =>
    `<div class="item">${esc(q.search)} · ${esc(q.supplier)} · ${esc(q.tracking)} <a href="#" data-del="${i}" class="mut">quitar</a></div>`).join('');
}
$('queue').onclick = e => {
  const i = e.target.dataset.del; if (i === undefined) return;
  e.preventDefault(); queue.splice(+i, 1); save(); renderQueue();
  if (+i === 0) { waiting = false; $('pick').innerHTML = ''; $('cur').textContent = 'Esperando un escaneo del iPhone.'; }
};
$('newcode').onclick = async () => {
  code = newCode(); await chrome.storage.local.set({ code });
  $('code').textContent = code; connect();
};

async function formTab() {
  const tabs = await chrome.tabs.query({ url: 'https://corehub.biz/admin/received/for*' });
  return tabs.find(t => t.active) || tabs[0] || null;
}

// ---- Impresora: prueba y confirmación ----
function renderPrinter(step) {
  const el = $('printer');
  if (printerOk && !step) {
    el.innerHTML = `<b>Impresora:</b> ${esc(printerName || 'confirmada')} <span class="ok">✓</span><br><a href="#" id="pchange" class="mut">Cambiar impresora</a>`;
    $('pchange').onclick = e => { e.preventDefault(); renderPrinter('ask'); };
    return;
  }
  if (step === 'check') {
    el.innerHTML = `<b>¿Salió la prueba en la impresora correcta?</b>
      <div class="mut">Escribe el nombre de la impresora (para acordarte):</div>
      <input id="pname" style="width:100%;margin-top:4px;padding:6px;border-radius:6px;border:1px solid #2c3b4a;background:#0c131a;color:#eef3f7;box-sizing:border-box" value="${esc(printerName)}">
      <button id="pyes">Sí, es esta</button> <button class="sec" id="pno">No, probar otra</button>`;
    $('pyes').onclick = async () => {
      printerName = $('pname').value.trim(); printerOk = true;
      await chrome.storage.local.set({ printerOk, printerName }); renderPrinter();
    };
    $('pno').onclick = () => testPrint();
    return;
  }
  el.innerHTML = `<b>Primero: elige la impresora de labels</b>
    <div class="mut">Voy a imprimir una etiqueta de prueba. En la ventana de imprimir, en <b>Destino</b>, elige la impresora de labels. Chrome la recuerda para los próximos labels.</div>
    <button id="ptest">Imprimir prueba</button>`;
  $('ptest').onclick = () => testPrint();
}
async function testPrint() {
  await chrome.tabs.create({ url: chrome.runtime.getURL('testprint.html'), active: true });
  renderPrinter('check');
}

// Cada 1.5 s: si hay algo en cola y el formulario está vacío, lo llena.
async function tick() {
  if (busy || waiting || !queue.length) return;
  if (!printerOk) { $('cur').innerHTML = '<span class="warn">Antes de empezar, confirma la impresora (arriba).</span>'; return; }
  const tab = await formTab();
  if (!tab) { $('cur').innerHTML = '<span class="warn">Abre Core Hub en "Received For" para llenar el siguiente paquete.</span>'; return; }
  if (tab.status !== 'complete') return;
  busy = true;
  try {
    const [{ result: empty }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => { const t = document.querySelector('[name="boxes[0][tracking]"]'); return !t || !t.value; }
    });
    if (empty) await fill(tab, queue[0]);
  } catch (x) {
    $('cur').innerHTML = `<span class="err">Error: ${esc(x.message)}</span>`;
  } finally { busy = false; }
}

// Busca clientes en Core Hub. exact = salió buscando el nombre completo (normal o invertido).
async function findCustomers(tab, search) {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    args: [search],
    func: async (q) => {
      const get = async s => {
        const r = await fetch('/admin/get-customers?' + new URLSearchParams({ search: s, page: 1 }), { headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' } });
        const j = await r.json();
        return (j.data || []).map(c => ({ id: c.id, name: c.full_name }));
      };
      const w = q.split(/\s+/).filter(Boolean);
      let list = await get(q);
      // En Core Hub muchos nombres salen al revés: "Carlos Choice" → "Choice Carlos"
      if (!list.length && w.length > 1) list = await get([...w].reverse().join(' '));
      if (list.length) return { list: list.slice(0, 15), exact: true };
      for (const x of w.filter(x => x.length > 2).sort((a, b) => b.length - a.length)) {
        list = await get(x); if (list.length) break;
      }
      return { list: list.slice(0, 15), exact: false };
    }
  });
  return result || { list: [], exact: false };
}

// Busca un cliente por nombre fijo (Orion Services, Steffie Mando), sin importar el orden de las palabras.
async function findNamed(tab, name) {
  const { list } = await findCustomers(tab, name);
  const want = words(name).sort().join(' ');
  return list.find(c => words(c.name).filter(x => !/\d/.test(x)).sort().join(' ').includes(want))
    || list.find(c => words(name).every(x => words(c.name).includes(x))) || null;
}

function showPicker(tab, scan, list, msg) {
  $('cur').innerHTML = msg;
  $('pick').innerHTML = list.map((c, i) => `<button class="sec" data-i="${i}">${esc(c.name)}</button>`).join(' ')
    + ` <button data-i="none">Llenar sin cliente (lo elijo en Core Hub)</button>`;
  $('pick').onclick = e => {
    const i = e.target.dataset.i; if (i === undefined || busy) return;
    waiting = false; busy = true;
    fill(tab, scan, i === 'none' ? null : list[+i])
      .catch(x => { $('cur').innerHTML = `<span class="err">Error: ${esc(x.message)}</span>`; })
      .finally(() => { busy = false; });
  };
  waiting = true; // espera tu elección, sin volver a buscar
}

// chosen: undefined = buscar; null = llenar sin cliente; objeto = cliente elegido
async function fill(tab, scan, chosen) {
  $('pick').innerHTML = '';
  let cust = chosen, forced = '';
  if (cust === undefined) {
    if (isOrion(scan)) {
      $('cur').innerHTML = `<b>${esc(scan.search)}</b> es de Orion Services. Buscando…`;
      cust = await findNamed(tab, ORION_CUSTOMER); forced = 'PE';
      if (!cust) return showPicker(tab, scan, [], `<span class="err">No encontré "${ORION_CUSTOMER}" en Core Hub.</span>`);
    } else {
      $('cur').innerHTML = `Buscando <b>${esc(scan.search)}</b> en Core Hub…`;
      const { list, exact } = await findCustomers(tab, scan.search);
      if (exact && list.length === 1) cust = list[0]; // un solo cliente con el nombre completo: se elige solo
      else if (!exact && isMS(scan)) { // MS (PBM) que no sale en Core Hub → Steffie Mando
        cust = await findNamed(tab, MS_CUSTOMER); forced = 'PBM';
        if (!cust) return showPicker(tab, scan, list, `<span class="err">Paquete MS: no encontré "${MS_CUSTOMER}" en Core Hub.</span> Elige uno:`);
      } else {
        return showPicker(tab, scan, list, list.length
          ? `${exact ? 'Hay varios clientes' : 'No encontré el nombre exacto, pero hay parecidos'} para <b>${esc(scan.search)}</b>. Elige uno:`
          : `<span class="err">No encontré a "${esc(scan.search)}" en Core Hub.</span> Puedo llenar lo demás y tú eliges el cliente en Core Hub.`);
      }
    }
  }
  if (cust && cust.name && cust.name.toUpperCase().includes('STEFFIE')) forced = forced || 'PBM';
  const group = groupOf(cust && cust.name) || forced || groupOf(scanText(scan));
  const desc = DESC[group] || '';

  const [{ result: outcome }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id }, world: 'MAIN',
    args: [cust, scan, desc],
    func: async (cust, scan, desc) => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const fire = (el, ...ev) => ev.forEach(n => el.dispatchEvent(new Event(n, { bubbles: true })));
      const $j = window.jQuery;
      const q = s => document.querySelector(s);
      const waitFor = async s => { for (let i = 0; i < 30 && !q(s); i++) await sleep(100); return q(s); };
      // Cliente (select2 con búsqueda)
      if (cust) {
        const u = document.getElementById('user_id');
        $j(u).find('option[value="' + cust.id + '"]').remove();
        u.append(new Option(cust.name, cust.id, true, true));
        $j(u).trigger('change');
      }
      // Carrier: siempre vacío. Supplier: el transportista
      $j('#supplier_id').val(String(scan.supplierId)).trigger('change');
      // Number of boxes = 1
      const nb = document.getElementById('number_of_boxes');
      nb.value = '1'; fire(nb, 'input', 'change'); $j(nb).trigger('change');
      await waitFor('[name="boxes[0][tracking]"]');
      await waitFor('[name="boxes[0][detail]"]');
      await sleep(300);
      const setDesc = () => {
        const de = q('[name="boxes[0][detail]"]');
        if (!de || !desc) return;
        if (de.tagName === 'SELECT') {
          const o = [...de.options].find(o => [o.text, o.value].some(t => t.trim().toLowerCase() === desc.toLowerCase()));
          if (o) de.value = o.value;
        } else de.value = desc;
        fire(de, 'input', 'change'); if ($j) $j(de).trigger('change');
      };
      const setAll = () => {
        const ty = q('[name="boxes[0][type]"]'); // siempre Air
        if (ty) { ty.value = 'air'; fire(ty, 'input', 'change'); }
        const tr = q('[name="boxes[0][tracking]"]');
        if (tr) { tr.value = scan.tracking; fire(tr, 'input', 'change'); }
        setDesc();
        const w = q('[name="boxes[0][weight]"]');
        if (w && scan.weight) { w.value = scan.weight; fire(w, 'input', 'change'); }
      };
      const descOk = () => { const de = q('[name="boxes[0][detail]"]'); return !!(de && String(de.value || '').trim()); };
      setAll();
      const de = q('[name="boxes[0][detail]"]');
      const w = q('[name="boxes[0][weight]"]');
      const focus = el => { el.scrollIntoView({ block: 'center' }); el.focus(); if (el.select) el.select(); };
      if (!cust) return 'nocustomer';
      if (!descOk()) { if (de) focus(de); return 'nodesc'; }
      if (w && !scan.weight) { focus(w); return 'weight'; }
      const pub = [...document.querySelectorAll('button[type=submit]')].find(b => /publish/i.test(b.textContent));
      if (!pub) return 'nopublish';
      await sleep(400);
      // Última revisión justo antes de publicar: si algo se borró, se vuelve a poner una vez
      if (!descOk() || !q('[name="boxes[0][tracking]"]').value) { setAll(); await sleep(300); }
      if (!descOk()) { if (de) focus(de); return 'nodesc'; }
      try { sessionStorage.setItem('cls_autoprint', '1'); } catch (e) {}
      pub.click();
      return 'published';
    }
  });
  queue.shift(); save(); renderQueue();
  const msg = {
    published: 'Publicado. Imprimiendo…',
    weight: 'Escribe el peso y dale a Publish.',
    nodesc: '<span class="warn">No publiqué: falta la Description (no supe el grupo). Elígela y dale a Publish.</span>',
    nocustomer: '<span class="warn">Elige el cliente en Core Hub, revisa la Description y dale a Publish.</span>',
  }[outcome] || 'Revisa y dale a Publish.';
  $('cur').innerHTML = `<span class="ok">Listo:</span> ${esc(cust ? cust.name : '(sin cliente)')} · ${esc(scan.supplier)} · ${esc(scan.tracking)}${scan.weight ? ' · ' + esc(scan.weight) + ' lbs' : ''}${desc ? ' · ' + esc(desc) : ''}<br>${msg}`;
}

init();
