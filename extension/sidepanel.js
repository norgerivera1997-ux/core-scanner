// Core Logistic Scanner – panel lateral de la extensión
// Funciona con cualquier usuario de Core Hub: no se asume la ruta /admin/,
// se usa la que tenga la pestaña abierta (cada tipo de cuenta puede tener la suya).
const isFormUrl = u => /^https:\/\/corehub\.biz\/.*received\/for/i.test(u || '');
const isLogin = u => /\/login/i.test(u || '');
const prefixOf = u => { try { const seg = new URL(u).pathname.split('/').filter(Boolean)[0]; return seg && !/^received$/i.test(seg) ? '/' + seg : ''; } catch (e) { return '/admin'; } };
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let listKey = '';
let code = '', es = null, queue = [], busy = false, waiting = false, printerOk = false, printerName = '';
let lastPub = null; // último paquete del escáner que se mandó a publicar (para avisarle al teléfono cuando Core Hub lo confirme)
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


// ---- Lista de clientes de Core Hub ----
// La extensión la descarga sola de la sección Customers (con la sesión abierta en Core Hub)
// y con ella corrige el nombre que leyó el iPhone y pone el grupo según el agente del cliente.
// Así ningún teléfono necesita configurarse: todo vive en la PC.
let learned = {}; // grupos que se aprendieron escaneando (cliente → PBM/DSR/GEO/JALEX)
let clientRows = [], clientsAt = 0, knownNames = [], knownGroups = {}, knownFis = new Set(), syncing = false, stopSync = false;
let manual = []; // clientes agregados a mano: [{ name, group }] (group: PBM/DSR/GEO/JALEX/FIS)
function agentGroup(a) {
  const u = up(a).replace(/[^A-Z]/g, '');
  if (u.includes('SHIPME') || u === 'JALEX') return 'JALEX';
  if (u.startsWith('DSR') || ['RIO', 'ZNGVUNLIMITED', 'WISH', 'PRIMEIMPORTS', 'LBA'].includes(u)) return 'DSR';
  if (['TARGETLOGISTICSINC', 'BERBICE', 'PARIKA', 'LEDESTIN', 'ECCLES'].includes(u)) return 'GEO';
  if (['CORENV', 'COREONENV', 'MANDOSTEFFIE', 'ALPHAXELLIGENTNV', 'CCCGROUPINC'].includes(u) || u.startsWith('FERNANDES') || u.startsWith('FUTURETRADING')) return 'PBM';
  return '';
}
// quita los códigos de agente que Core Hub pega al nombre (GEO5153, BB, PRK, LED, LBA, ZIN…)
const CODES = '(?:BB|GEO\\d*|GE\\d+|PRK|LED|ECC|FIZ|LBA|WISH|RIO|ZIN|XYM|PRM|NCM|PHAN|TSC|WIGI|EIS|ACE|VD|TCC|ONE\\d+|\\d+)';
const RE_HEAD = new RegExp('^' + CODES + '\\b[\\s\\-:]*'), RE_TAIL = new RegExp('[\\s\\-:]*\\b' + CODES + '$');
function cleanClient(n) {
  n = String(n || '').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 2; i++) n = n.replace(RE_HEAD, '').replace(RE_TAIL, '').trim();
  return CLS.stripGroups(n);
}
function buildKnown() {
  const names = [], seen = new Map();
  for (const [, agent, raw] of clientRows) {
    for (const part of String(raw).split(/\s*\/\s*/)) {
      const n = cleanClient(part);
      if (n.split(' ').length < 2 || /test|proxi|unknown/i.test(n)) continue;
      const k = n.toLowerCase(), g = agentGroup(agent);
      if (seen.has(k)) { if (seen.get(k) !== g) seen.set(k, '?'); continue; } // mismo nombre en dos grupos: no adivinar
      seen.set(k, g); names.push(n);
      if (/^(FERNANDES|FUTURE\s*TRADING)/i.test(String(agent).trim())) knownFis.add(k);   // FIS y FT: descripción a mano
    }
  }
  knownNames = names; knownFis = new Set([...knownFis].filter(k => seen.has(k)));
  knownGroups = {};
  for (const [k, g] of seen) if (g && g !== '?') knownGroups[k] = g;
  // los clientes agregados a mano mandan sobre la lista descargada
  for (const m of manual) {
    const n = cleanClient(m.name) || m.name.trim(), k = n.toLowerCase();
    if (!seen.has(k)) knownNames.push(n);
    knownGroups[k] = m.group === 'FIS' ? 'PBM' : m.group;
    if (m.group === 'FIS') knownFis.add(k); else knownFis.delete(k);
  }
}
function renderManual() {
  $('mn').textContent = manual.length ? `(${manual.length})` : '';
  $('mlist').innerHTML = manual.map((m, i) => `<div class="item">${esc(m.name)} <span class="mut">· ${m.group === 'FIS' ? 'PBM (FIS/FT)' : esc(m.group)}</span> <button class="sec" data-del="${i}" style="padding:2px 8px;margin:0 0 0 6px">Quitar</button></div>`).join('');
}
$('mlist').onclick = async e => {
  const i = e.target.dataset && e.target.dataset.del; if (i === undefined) return;
  manual.splice(+i, 1); await chrome.storage.local.set({ manual }); buildKnown(); renderManual();
};
$('madd').onclick = async () => {
  const name = $('mname').value.replace(/\s+/g, ' ').trim(), group = $('mgroup').value;
  const say = (t, c) => { $('mmsg').innerHTML = `<span class="${c}">${t}</span>`; setTimeout(() => $('mmsg').textContent = '', 2500); };
  if (name.split(' ').length < 2) return say('Escribe nombre y apellido.', 'warn');
  if (!group) return say('Elige el grupo.', 'warn');
  manual = manual.filter(m => m.name.toLowerCase() !== name.toLowerCase());
  manual.unshift({ name, group });
  await chrome.storage.local.set({ manual });
  buildKnown(); renderManual();
  $('mname').value = ''; $('mgroup').value = ''; $('mname').focus();
  say('Agregado ✓', 'ok');
};
$('mname').onkeydown = e => { if (e.key === 'Enter') $('madd').click(); };
// ---- Clientes que llegan con otro nombre ----
// "En el label sale X → en Core Hub es el cliente Y". Se guarda en la base de datos compartida
// marcado como registrado a mano, así lo usan todas las computadoras y el escáner del teléfono.
function renderAlias() {
  if (!$('alist')) return;
  const man = Object.values((shared && shared.e) || {}).filter(x => x.m && x.l && x.n).sort((a, b) => a.l.localeCompare(b.l));
  $('an').textContent = man.length ? `(${man.length})` : '';
  $('alist').innerHTML = man.map(a => `<div class="item">${esc(a.l)} <span class="mut">→</span> <b>${esc(a.n)}</b>${a.g ? ` <span class="mut">· ${esc(a.g)}</span>` : ''} <button class="sec" data-al="${esc(a.l)}" style="padding:2px 8px;margin:0 0 0 6px">Quitar</button></div>`).join('');
}
$('alist').onclick = e => {
  const l = e.target.dataset && e.target.dataset.al; if (l === undefined) return;
  learnShared({ l, del: true });
};
const aSay = (t, c, keep) => { $('amsg').innerHTML = `<span class="${c}">${t}</span>`; if (!keep) setTimeout(() => $('amsg').textContent = '', 3500); };
async function saveAlias(label, cust, g) {
  const n = cleanClient(cust.name) || cust.name;
  await learnShared({ l: label, n, cn: cust.name, id: String(cust.id), g: g || groupFor(n.toLowerCase()) || '', d: '', m: 1 });
  $('apick').innerHTML = ''; $('alabel').value = ''; $('areal').value = ''; $('alabel').focus();
  aSay(`Guardado ✓ ${esc(label)} → ${esc(n)}${ghToken ? '' : ' (solo en esta PC hasta que pongas el token)'}`, 'ok');
}
function askAliasGroup(label, cust) {
  $('apick').innerHTML = `<div class="mut">No sé de qué grupo es <b>${esc(cust.name)}</b>. Elígelo:</div>`
    + ['PBM', 'DSR', 'GEO', 'JALEX'].map(g => `<button data-ag="${g}">${g}</button>`).join(' ');
  $('apick').onclick = e => { const g = e.target.dataset.ag; if (g) saveAlias(label, cust, g); };
}
function pickAliasCust(label, cust) {
  const n = cleanClient(cust.name) || cust.name;
  if (groupFor(n.toLowerCase())) saveAlias(label, cust); else askAliasGroup(label, cust);
}
$('afind').onclick = async () => {
  const label = $('alabel').value.replace(/\s+/g, ' ').trim(), real = $('areal').value.replace(/\s+/g, ' ').trim();
  $('apick').innerHTML = '';
  if (CLSData.norm(label).split(' ').filter(Boolean).length < 2) return aSay('Escribe el nombre del label con al menos 2 palabras.', 'warn');
  if (!real) return aSay('Escribe el cliente real de Core Hub.', 'warn');
  if (!listKey) return aSay('Primero pon la clave de la lista de clientes (abajo).', 'warn');
  const tabs = await chrome.tabs.query({ url: 'https://corehub.biz/*' });
  const tab = (await formTab()) || tabs.find(t => !isLogin(t.url)) || null;
  if (!tab) return aSay('Abre Core Hub en "Received For" con tu sesión.', 'warn');
  aSay('Buscando…', 'mut', true);
  let res;
  try { res = await findCustomers(tab, real); } catch (x) { return aSay(esc(x.message), 'err'); }
  const list = res.list || [];
  if (!list.length) return aSay(`No encontré "${esc(real)}" en Core Hub.`, 'err');
  $('amsg').textContent = '';
  if (res.exact && list.length === 1) return pickAliasCust(label, list[0]);
  $('apick').innerHTML = `<div class="mut">¿Cuál es el cliente real?</div>` + list.map((c, i) => `<button class="sec" data-ai="${i}">${esc(c.name)}</button>`).join(' ');
  $('apick').onclick = e => { const i = e.target.dataset.ai; if (i !== undefined) pickAliasCust(label, list[+i]); };
};
$('areal').onkeydown = e => { if (e.key === 'Enter') $('afind').click(); };
$('alabel').onkeydown = e => { if (e.key === 'Enter') $('areal').focus(); };
// ---- Base de datos compartida (GitHub, cifrada con la clave de la lista) ----
let shared = { e: {}, g: {} }, ghToken = '', toUpload = [], sharedAliases = [], pending = null;
const groupFor = k => (k && (knownGroups[k] || learned[k] || shared.g[k])) || '';
function renderShared(msg, cls) {
  const n = Object.keys(shared.e || {}).length;
  $('dst').textContent = !listKey ? '(falta la clave)' : ghToken ? `✓ ${n} aprendidos${toUpload.length ? ' · ' + toUpload.length + ' por subir' : ''}` : `(falta el token) · ${n} aprendidos`;
  $('dst').className = listKey && ghToken ? 'ok' : 'warn';
  if (msg) { $('dmsg').innerHTML = `<span class="${cls || 'ok'}">${esc(msg)}</span>`; setTimeout(() => $('dmsg').textContent = '', 4000); }
}
function setShared(d) {
  shared = d || { e: {}, g: {} };
  // lo registrado a mano en esta PC que todavía no se sube (o que se quitó) se aplica igual
  for (const it of toUpload) {
    const k = CLSData.norm(it.l); if (!k) continue;
    if (it.del) delete shared.e[k];
    else if (it.m) { shared.e[k] = { l: it.l, n: it.n, cn: it.cn, id: it.id, g: it.g, d: it.d, m: 1 }; if (it.g) shared.g[it.n.toLowerCase()] = it.g; }
  }
  sharedAliases = CLSData.aliases(shared); renderShared(); renderAlias();
}
async function loadShared() {
  if (!listKey) return renderShared();
  try { setShared(await CLSData.load(listKey)); } catch (x) { renderShared(); }
  if (!ghToken) { try { ghToken = await CLSData.getToken(listKey); if (ghToken) await chrome.storage.local.set({ ghToken }); } catch (x) {} }
  renderShared(); flushShared();
}
let flushing = false;
async function flushShared() {
  if (flushing || !listKey || !ghToken || !toUpload.length) return;
  flushing = true;
  try {
    while (toUpload.length) {
      setShared(await CLSData.add(toUpload[0], listKey, ghToken));
      toUpload.shift(); await chrome.storage.local.set({ toUpload });
    }
  } catch (x) { renderShared('No pude guardar en GitHub: ' + x.message, 'err'); }
  finally { flushing = false; renderShared(); }
}
// item: { l: nombre como se leyó en la etiqueta, n: cliente limpio, cn: como sale en Core Hub, id, g, d }
async function learnShared(item) {
  if (!item || (!item.n && !item.del)) return;
  toUpload.push(Object.assign({ at: Date.now() }, item)); await chrome.storage.local.set({ toUpload });
  // ya se usa en esta computadora aunque todavía no se haya subido
  const k = CLSData.norm(item.l), old = k && shared.e[k];
  if (item.del) { if (k) delete shared.e[k]; }
  else {
    if (item.g) shared.g[item.n.toLowerCase()] = item.g;
    if (k && k.split(' ').length >= 2 && !(old && old.m && !item.m && old.n !== item.n))
      shared.e[k] = { l: item.l, n: item.n, cn: item.cn, id: item.id, g: item.g, d: item.d, m: item.m || (old && old.n === item.n && old.m) ? 1 : 0 };
  }
  sharedAliases = CLSData.aliases(shared);
  renderShared(); renderAlias(); flushShared();
}
// Clientes que llegan con otro nombre (registrados a mano): mandan sobre todo lo demás
function fromAlias(scan) {
  const man = Object.values(shared.e || {}).filter(x => x.m && x.l && x.n && x.id);
  if (!man.length) return null;
  const labels = [scan.readName, scan.fullName, scan.search, ...(scan.cands || [])].filter(Boolean);
  for (const l of labels) { const e = CLSData.lookup(shared, l); if (e && e.m && e.id) return e; }
  const kn = CLS.matchKnown(labels.join('\n'), man.map(a => a.l));
  if (!kn.length || !kn[0].all || (kn[1] && kn[1].all && kn[1].dist <= kn[0].dist)) return null;
  return man.find(a => a.l === kn[0].name) || null;
}
// Corrección aprendida para lo que leyó el teléfono
function fromShared(scan) {
  const labels = [scan.readName, scan.fullName].filter(Boolean);
  for (const l of labels) { const e = CLSData.lookup(shared, l); if (e) return e; }
  if (!sharedAliases.length || !labels.length) return null;
  const kn = CLS.matchKnown(labels.join('\n'), sharedAliases.map(a => a.l));
  if (!kn.length || !kn[0].all || (kn[1] && kn[1].all && kn[1].dist <= kn[0].dist)) return null;
  return CLSData.lookup(shared, kn[0].name);
}
const DESC_GROUP = d => /general\s*cargo/i.test(d || '') ? 'PBM' : '';
// grupo para guardar: el de las listas; si no, por la descripción; si no, el que mandó el teléfono
function groupToLearn(cust, scan, desc) {
  const k = cleanClient(cust.name).toLowerCase();
  const g = groupFor(k) || DESC_GROUP(desc);
  if (g) return g;
  const sent = String(scan.group || '').toUpperCase().replace('JLX', 'JALEX');
  if (!/^(PBM|DSR|GEO|JALEX)$/.test(sent)) return '';
  // si la descripción dice Personal Effects, el grupo no puede ser PBM
  return /personal\s*effects/i.test(desc || '') && sent === 'PBM' ? '' : sent;
}
function learnChoice(scan, cust, desc) {
  if (!cust || !cust.id || !cust.name) return;
  if (/^(Orion Services|Steffie Mando)$/i.test(cleanClient(cust.name))) return;
  learnShared({ l: scan.readName || '', n: cleanClient(cust.name) || cust.name, cn: cust.name, id: String(cust.id), g: groupToLearn(cust, scan, desc), d: desc || '' });
}
// Después del botón naranja (o si falta algo), se mira qué cliente pusiste en Core Hub hasta que publiques
async function watchPending() {
  if (!pending) return;
  const p = pending;
  if (Date.now() - p.at > 20 * 60e3) { pending = null; return; }
  let st = null;
  try {
    [{ result: st }] = await chrome.scripting.executeScript({
      target: { tabId: p.tabId }, world: 'MAIN',
      func: () => {
        const u = document.getElementById('user_id'), o = u && u.selectedOptions && u.selectedOptions[0];
        const tr = document.querySelector('[name="boxes[0][tracking]"]'), de = document.querySelector('[name="boxes[0][detail]"]');
        let d = de ? (de.tagName === 'SELECT' ? (de.selectedOptions[0] ? de.selectedOptions[0].text : '') : de.value) : '';
        return { id: u ? u.value : '', name: o ? o.text : '', tr: tr ? tr.value : '', d: String(d || '').trim() };
      }
    });
  } catch (x) { st = null; }
  if (st && st.tr === p.tracking) { if (st.id && st.name) p.cust = { id: st.id, name: st.name }; if (st.d) p.desc = st.d; return; }
  // el formulario ya no tiene este paquete (se publicó): guardar lo que elegiste
  pending = null;
  if (!lastPub || lastPub.tracking !== p.tracking) lastPub = { tracking: p.tracking, name: p.cust ? cleanClient(p.cust.name) : '', at: Date.now() };
  if (p.cust && String(p.cust.id) !== String(p.autoId || '')) {
    learnChoice(p.scan, p.cust, p.desc);
    $('cur').insertAdjacentHTML('beforeend', `<br><span class="ok">Aprendido ✓ ${esc(cleanClient(p.cust.name))}</span>`);
  }
}

function setSyncing(on) {
  syncing = on;
  $('clstop').style.display = on ? '' : 'none';
  $('clnew').disabled = $('clsync').disabled = on;
  $('clnew').style.opacity = $('clsync').style.opacity = on ? .5 : 1;
}
function renderClients(msg) {
  $('cln').textContent = clientRows.length ? `(${clientRows.length.toLocaleString()}${Object.keys(learned).length ? ' · ' + Object.keys(learned).length + ' grupos aprendidos' : ''})` : '';
  const ago = clientsAt ? Math.round((Date.now() - clientsAt) / 60000) : 0;
  $('clst').innerHTML = msg || (clientRows.length
    ? `Actualizada ${ago < 60 ? 'hace ' + ago + ' min' : ago < 1440 ? 'hace ' + Math.round(ago / 60) + ' h' : 'hace ' + Math.round(ago / 1440) + ' días'}.`
    : 'Todavía no hay lista. Abre Core Hub con tu sesión y toca "Actualizar lista".');
}
// Lee páginas de Customers desde una pestaña de Core Hub (con tu sesión)
async function fetchPages(tab, pages) {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id }, args: [pages, prefixOf(tab.url)],
    func: async (pages, prefix) => {
      let maxPage = 0, i = 0, login = false, denied = false;
      const res = {};
      const one = async p => {
        let r = await fetch(prefix + '/customers?customers-tablePage=' + p, { credentials: 'include' });
        if (r.status === 404 && prefix !== '/admin') r = await fetch('/admin/customers?customers-tablePage=' + p, { credentials: 'include' });
        if (r.status === 401 || r.status === 403) { denied = true; return []; }
        if (!r.ok) throw new Error('HTTP ' + r.status);
        if (/\/login/.test(r.url)) { login = true; return []; }
        const d = new DOMParser().parseFromString(await r.text(), 'text/html');
        for (const b of d.querySelectorAll('[wire\\:click^="gotoPage"]')) { const n = +b.textContent.trim(); if (n > maxPage) maxPage = n; }
        const rows = [];
        for (const tr of d.querySelectorAll('tbody tr')) {
          const td = tr.children; if (td.length < 3) continue;
          const code = td[0].textContent.trim(); if (!/^\d+$/.test(code)) continue;
          rows.push([+code, td[1].textContent.trim().replace(/\s+/g, ' '), (td[2].querySelector('a.text-primary') || td[2]).textContent.trim().replace(/\s+/g, ' ')]);
        }
        return rows;
      };
      const w = async () => { while (i < pages.length) { const p = pages[i++]; for (let a = 0; a < 3; a++) { try { res[p] = await one(p); break; } catch (e) {} } } };
      await Promise.all([w(), w(), w(), w()]);
      return { res, maxPage, login, denied };
    }
  });
  return result;
}
// full = toda la lista; si no, solo los clientes nuevos (salen primero en la página 1)
async function syncClients(full) {
  if (syncing) return;
  const tabs = await chrome.tabs.query({ url: 'https://corehub.biz/*' });
  const ok = tabs.filter(t => t.status === 'complete' && !isLogin(t.url));
  const tab = ok.find(t => isFormUrl(t.url)) || ok[0];
  if (!tab) { renderClients(clientRows.length ? '' : '<span class="warn">Abre Core Hub (con tu sesión) para descargar la lista.</span>'); return; }
  setSyncing(true); stopSync = false;
  if (!full) renderClients('Buscando clientes nuevos…');
  try {
    full = full || !clientRows.length;
    const byCode = new Map(clientRows.map(r => [r[0], r]));
    const first = await fetchPages(tab, [1]);
    if (first.denied) { renderClients(clientRows.length ? '<span class="warn">Este usuario de Core Hub no puede ver la sección Customers; uso la lista guardada.</span>' : '<span class="warn">Este usuario de Core Hub no puede ver la sección Customers. El escáner sigue funcionando: busca cada cliente directo en el formulario.</span>'); return; }
    if (first.login || !first.res[1] || !first.res[1].length) { renderClients('<span class="warn">Inicia sesión en Core Hub para actualizar la lista.</span>'); return; }
    const max = first.maxPage || 1;
    let got = first.res[1];
    if (full) {
      for (let p = 2; p <= max + 3 && !stopSync; p += 40) {
        renderClients(`Descargando clientes… ${Math.min(100, Math.round(p / max * 100))}%`);
        const pages = []; for (let k = p; k < p + 40 && k <= max + 3; k++) pages.push(k);
        const r = await fetchPages(tab, pages);
        if (r.login) { renderClients('<span class="warn">Se cerró la sesión de Core Hub.</span>'); return; }
        for (const k of pages) got = got.concat(r.res[k] || []);
      }
      if (!stopSync) byCode.clear(); // si lo detuviste, se guarda lo que bajó sin borrar la lista vieja
    } else {
      // nuevos: seguir páginas hasta encontrar una sin clientes nuevos
      for (let p = 2; p <= max && !stopSync && got.some(r => !byCode.has(r[0])); p++) {
        const r = await fetchPages(tab, [p]);
        const rows = r.res[p] || []; got = got.concat(rows);
        if (!rows.some(x => !byCode.has(x[0]))) break;
      }
    }
    const before = byCode.size;
    for (const r of got) byCode.set(r[0], r);
    const added = Math.max(0, byCode.size - before);
    clientRows = [...byCode.values()].sort((a, b) => b[0] - a[0]);
    clientsAt = Date.now();
    await chrome.storage.local.set({ clientRows, clientsAt });
    buildKnown();
    renderClients(stopSync ? `<span class="warn">Detenido.</span> Guardé lo que se alcanzó a descargar (${got.length.toLocaleString()} clientes).`
      : !full ? `<span class="ok">Listo ✓</span> ${added ? added + ' cliente' + (added > 1 ? 's' : '') + ' nuevo' + (added > 1 ? 's' : '') : 'No hay clientes nuevos'}.` : '');
  } catch (x) {
    renderClients(`<span class="err">No pude actualizar la lista: ${esc(x.message)}</span>`);
  } finally { setSyncing(false); stopSync = false; }
}
$('clsync').onclick = () => syncClients(true);
$('clnew').onclick = () => syncClients(false);
$('clstop').onclick = () => { stopSync = true; renderClients('Deteniendo…'); };
// Corrige el nombre con la lista: solo si un cliente coincide claramente
function fromList(scan) {
  if (!knownNames.length) return null;
  const text = [scan.search, scan.fullName, ...(scan.cands || [])].filter(Boolean).join('\n');
  const kn = CLS.matchKnown(text, knownNames);
  if (!kn.length) return null;
  const top = kn[0], second = kn[1];
  if (!top.all || (second && second.all && second.dist <= top.dist)) return null;
  return { name: top.name, group: knownGroups[top.name.toLowerCase()] || '', fis: knownFis.has(top.name.toLowerCase()) };
}

function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = crypto.getRandomValues(new Uint8Array(10));
  return [...r].map(b => A[b % A.length]).join('');
}

async function init() {
  const s = await chrome.storage.local.get(['listKey', 'code', 'queue', 'printerOk', 'printerName', 'orion', 'clientRows', 'clientsAt', 'learned', 'manual', 'ghToken', 'toUpload']);
  ghToken = s.ghToken || ''; toUpload = s.toUpload || [];
  listKey = s.listKey || ''; renderKey();
  learned = s.learned || {}; manual = s.manual || []; renderManual();
  clientRows = s.clientRows || []; clientsAt = s.clientsAt || 0; buildKnown(); renderClients();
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
  // lista de clientes: completa si no hay, y cada 24 h los clientes nuevos
  const autoSync = () => { if (!clientRows.length || Date.now() - clientsAt > 24 * 3600e3) syncClients(false); else renderClients(); };
  setTimeout(autoSync, 3000); setInterval(autoSync, 10 * 60e3);
  loadShared(); setInterval(loadShared, 5 * 60e3);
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
  es.onopen = () => { $('conn').textContent = 'Conectado. Escanea con el iPhone.'; $('conn').className = 'ok'; sendKey(); };
  es.onerror = () => { $('conn').textContent = 'Sin conexión, reintentando…'; $('conn').className = 'err'; };
  es.onmessage = e => {
    try {
      const d = JSON.parse(e.data);
      if (d.event !== 'message') return;
      const scan = JSON.parse(d.message);
      if (scan.type === 'needKey') { sendKey(); return; }
      if (!scan.tracking) return;
      if (queue.some(q => q.tracking === scan.tracking && !/^(delivery|drop off|dropped off) by /i.test(scan.tracking))) return;
      if (!scan.readName) scan.readName = scan.fullName || '';
      queue.push(scan); save(); renderQueue();
    } catch (x) {}
  };
}

function save() { chrome.storage.local.set({ queue }); }

// ---- Aviso al teléfono: el paquete quedó PUBLICADO en Core Hub ----
// autoprint.js (ve el cuadro verde de Core Hub) → palomita.js → aquí → ntfy (canal cls-CÓDIGO-r) → teléfono.
// No depende de la impresión: si el label falla no importa, el paquete ya está en el sistema.
chrome.runtime.onMessage.addListener(m => {
  if (!m || m.type !== 'clsPublished' || !code) return;
  // ¿qué paquete era? el último publicado desde el escáner, o el que estaba esperando que le dieras a Publish
  let p = lastPub && Date.now() - lastPub.at < 5 * 60e3 ? lastPub : null;
  if (!p && pending) p = { tracking: pending.tracking, name: pending.cust ? cleanClient(pending.cust.name) : '' };
  if (!p) return; // paquete puesto a mano en Core Hub, sin el escáner: no se avisa al teléfono
  lastPub = null;
  fetch(`https://ntfy.sh/cls-${code}-r`, { method: 'POST', body: JSON.stringify({ type: 'published', tracking: p.tracking, name: p.name || '', at: Date.now() }) }).catch(() => {});
  $('cur').insertAdjacentHTML('beforeend', '<br><span class="ok">Publicado ✓ (avisado al teléfono)</span>');
});

// ---- Clave de la lista de clientes del escáner ----
// El escáner del teléfono trae la lista de clientes cifrada (clientes.enc). La clave no está en GitHub:
// se guarda aquí, en cada computadora, y se le manda al teléfono emparejado cuando la pide.
function renderKey() { $('kst').textContent = listKey ? '✓ puesta' : '(falta)'; $('kst').className = listKey ? 'ok' : 'warn'; }
async function sendKey() {
  if (!listKey || !code) return;
  try { await fetch(`https://ntfy.sh/cls-${code}-k`, { method: 'POST', body: JSON.stringify({ type: 'key', pw: listKey }) }); } catch (x) {}
}
$('lksave').onclick = async () => {
  listKey = $('lkey').value.trim(); $('lkey').value = '';
  await chrome.storage.local.set({ listKey }); renderKey(); sendKey(); loadShared();
  $('lkmsg').textContent = listKey ? 'Guardada ✓' : 'Borrada'; setTimeout(() => $('lkmsg').textContent = '', 2000);
};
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
  const tabs = (await chrome.tabs.query({ url: 'https://corehub.biz/*' })).filter(t => isFormUrl(t.url));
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
  if (!busy && pending) { busy = true; try { await watchPending(); } finally { busy = false; } }
  if (busy || waiting || !queue.length) return;
  if (pending) return; // espera a que publiques el anterior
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
      // Usa la misma dirección que usa el buscador de clientes del formulario para este usuario
      const urls = [];
      try {
        const s2 = window.jQuery && window.jQuery('#user_id').data('select2');
        const a = s2 && s2.options && s2.options.options && s2.options.options.ajax;
        if (a && typeof a.url === 'string') urls.push(a.url);
      } catch (e) {}
      const seg = location.pathname.split('/').filter(Boolean)[0];
      if (seg && seg !== 'received') urls.push('/' + seg + '/get-customers');
      urls.push('/admin/get-customers');
      let base = null;
      const get = async s => {
        for (const u of base ? [base] : [...new Set(urls)]) {
          const url = new URL(u, location.origin);
          url.searchParams.set('search', s); url.searchParams.set('q', s); url.searchParams.set('term', s); url.searchParams.set('page', '1');
          let r; try { r = await fetch(url, { credentials: 'include', headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' } }); } catch (e) { continue; }
          if (!r.ok || /\/login/.test(r.url) || !/json/i.test(r.headers.get('content-type') || '')) continue;
          const j = await r.json().catch(() => null); if (!j) continue;
          base = u;
          return (j.data || j.results || []).map(c => ({ id: c.id, name: c.full_name || c.text || c.name || '' })).filter(c => c.id);
        }
        throw new Error('Core Hub no deja buscar clientes con este usuario (revisa que la sesión siga abierta y que este usuario pueda elegir clientes en Received For).');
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
    if (i !== 'none') scan.pickedByHand = true;
    fill(tab, scan, i === 'none' ? null : list[+i])
      .catch(x => { $('cur').innerHTML = `<span class="err">Error: ${esc(x.message)}</span>`; })
      .finally(() => { busy = false; });
  };
  waiting = true; // espera tu elección, sin volver a buscar
}

function askGroup(tab, scan, cust, ckey) {
  $('cur').innerHTML = `<span class="warn">No sé de qué grupo es <b>${esc(cust.name)}</b>.</span> Elígelo y lo aprendo para la próxima:`;
  $('pick').innerHTML = ['PBM', 'DSR', 'GEO', 'JALEX'].map(g => `<button data-g="${g}">${g}</button>`).join(' ')
    + ` <button class="sec" data-g="">Lo pongo yo en Core Hub</button>`;
  $('pick').onclick = async e => {
    const g = e.target.dataset.g; if (g === undefined || busy) return;
    if (g) { if (ckey) { learned[ckey] = g; await chrome.storage.local.set({ learned }); renderClients(); learnShared({ l: '', n: cleanClient(cust.name), g }); } scan.listGroup = g; }
    else scan.skipAsk = true;
    waiting = false; busy = true;
    fill(tab, scan, cust).catch(x => { $('cur').innerHTML = `<span class="err">Error: ${esc(x.message)}</span>`; }).finally(() => { busy = false; });
  };
  waiting = true;
}

// chosen: undefined = buscar; null = llenar sin cliente; objeto = cliente elegido
async function fill(tab, scan, chosen) {
  $('pick').innerHTML = '';
  let cust = chosen, forced = '';
  // si elegiste un cliente a mano, el grupo es el de ese cliente en la lista
  if (chosen) { const k = cleanClient(chosen.name).toLowerCase(); scan.listGroup = knownGroups[k] || ''; if (knownFis.has(k)) scan.listFis = true; }
  if (cust === undefined) {
    const al = fromAlias(scan);
    if (al) {
      cust = { id: al.id, name: al.cn || al.n }; if (al.g) scan.listGroup = al.g; scan.fromShared = true;
      $('cur').innerHTML = `<b>${esc(scan.readName || scan.search)}</b> → cliente real <b>${esc(al.n)}</b>`;
    } else if (isOrion(scan)) {
      $('cur').innerHTML = `<b>${esc(scan.search)}</b> es de Orion Services. Buscando…`;
      cust = await findNamed(tab, ORION_CUSTOMER); forced = 'PE';
      if (!cust) return showPicker(tab, scan, [], `<span class="err">No encontré "${ORION_CUSTOMER}" en Core Hub.</span>`);
    } else {
      // primero lo aprendido (correcciones hechas antes en cualquier computadora)
      const sh = fromShared(scan);
      if (sh && sh.id) { cust = { id: sh.id, name: sh.cn || sh.n }; if (sh.g) scan.listGroup = sh.g; scan.fromShared = true; }
    }
  }
  if (cust === undefined) {
    {
      // nombre y grupo según la lista de clientes de Core Hub
      const hit = fromList(scan);
      if (hit) { scan.search = hit.name; if (hit.group) scan.listGroup = hit.group; if (hit.fis) scan.listFis = true; }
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
  // Grupo del cliente: el de la lista (según su agente) o el que se aprendió escaneando
  const ckey = cust && cust.name ? cleanClient(cust.name).toLowerCase() : '';
  const known = groupFor(ckey) || scan.listGroup || '';
  // Aprender: cliente sin grupo en la lista + el teléfono mandó el grupo → se guarda para la próxima
  const sentG = String(scan.group || '').toUpperCase().replace('JLX', 'JALEX');
  if (ckey && !knownGroups[ckey] && /^(PBM|DSR|GEO|JALEX)$/.test(sentG) && learned[ckey] !== sentG && !forced) {
    learned[ckey] = sentG; chrome.storage.local.set({ learned }); renderClients();
  }
  const listG = known ? (known === 'PBM' ? 'PBM' : 'PE') : '';
  const group = forced || listG || groupOf(cust && cust.name) || groupOf(scanText(scan));
  // FIS (Fernandes Industrial Services, de PBM): la descripción la escribe el que escanea; sin ella no se publica
  const fisPkg = !!(scan.fis || scan.listFis || (cust && /(^|\s)(F[I1]S|FT)(\s|$)/i.test(cust.name || '')));
  // Descripción dictada por voz en el teléfono (en inglés): tiene prioridad; si no, la del grupo
  const voiceDesc = String(scan.voiceDesc || '').trim();
  const desc = fisPkg ? String(voiceDesc || (scan.fis && scan.description) || '').trim() : (voiceDesc || DESC[group] || '');
  const descFallback = fisPkg ? '' : (DESC[group] || '');
  // No sé el grupo de este cliente: preguntar aquí y aprenderlo para la próxima
  if (cust && !fisPkg && !desc && !scan.skipAsk) return askGroup(tab, scan, cust, ckey);
  // Peso: PBM y JALEX se suben a la libra entera (10.25 → 11); DSR y GEO quedan igual que en la báscula.
  // El teléfono ya lo manda redondeado; aquí se vuelve a calcular con el grupo real del cliente en Core Hub.
  const exactG = forced || (fisPkg ? 'PBM' : '') || up(known) || sentG ||
    (hasGroup(scanText(scan), 'JALEX|JLX') ? 'JALEX' : group === 'PBM' ? 'PBM' : '');
  const rawW = parseFloat(String(scan.weightRaw || '').replace(',', '.'));
  if (rawW > 0 && /^(PBM|JALEX|DSR|GEO)$/.test(exactG)) {
    scan.weight = /^(PBM|JALEX)$/.test(exactG) ? String(Math.ceil(Math.round(rawW * 1000) / 1000)) : String(scan.weightRaw).trim();
  }

  const [{ result: outcome }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id }, world: 'MAIN',
    args: [cust, scan, desc, fisPkg, descFallback],
    func: async (cust, scan, desc, fisPkg, descFallback) => {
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
      // si el número no está en la lista (ej. Target), se busca el supplier por su nombre
      const supSel = q('#supplier_id');
      let supVal = String(scan.supplierId);
      if (supSel && ![...supSel.options].some(o => o.value === supVal)) {
        const want = String(scan.supplier || supVal).toLowerCase().trim();
        const opt = [...supSel.options].find(o => o.text.toLowerCase().trim() === want) || [...supSel.options].find(o => o.value && o.text.toLowerCase().includes(want));
        if (opt) supVal = opt.value;
      }
      $j('#supplier_id').val(supVal).trigger('change');
      // Number of boxes = 1
      const nb = document.getElementById('number_of_boxes');
      nb.value = '1'; fire(nb, 'input', 'change'); $j(nb).trigger('change');
      await waitFor('[name="boxes[0][tracking]"]');
      await waitFor('[name="boxes[0][detail]"]');
      await sleep(300);
      const setDesc = () => {
        const de = q('[name="boxes[0][detail]"]');
        if (!de) return;
        // FIS sin descripción: dejar el campo vacío para que no se publique con otra descripción
        if (!desc) { if (fisPkg && de.tagName !== 'SELECT') { de.value = ''; fire(de, 'input', 'change'); } return; }
        if (de.tagName === 'SELECT') {
          // si es una lista y lo dictado no está en ella, se usa la descripción del grupo
          const find = t0 => [...de.options].find(o => [o.text, o.value].some(t => t.trim().toLowerCase() === String(t0).toLowerCase()));
          const o = find(desc) || (descFallback ? find(descFallback) : null);
          if (o) de.value = o.value;
        } else de.value = desc;
        fire(de, 'input', 'change'); if ($j) $j(de).trigger('change');
      };
      const ocean = scan.mode === 'ocean';
      // Tipo: Air, o Ocean si el teléfono está en modo Ocean
      const setType = () => {
        const ty = q('[name="boxes[0][type]"]');
        if (!ty) return;
        let v = ocean ? 'ocean' : 'air';
        if (ty.tagName === 'SELECT') {
          const o = [...ty.options].find(o => (ocean ? /ocean|sea|mar/i : /air|a[eé]reo/i).test(o.value + ' ' + o.text));
          if (o) v = o.value;
        } else if (ty.type === 'radio') {
          const r = [...document.querySelectorAll('[name="boxes[0][type]"]')].find(r => (ocean ? /ocean|sea/i : /air/i).test(r.value));
          if (r) { r.checked = true; fire(r, 'input', 'change', 'click'); }
          return;
        }
        ty.value = v; fire(ty, 'input', 'change'); if ($j) $j(ty).trigger('change');
      };
      // Dimensiones (solo Ocean): los 3 recuadros de largo, ancho y alto, en el orden dicho
      const dimEls = () => {
        const all = [...document.querySelectorAll('input[name^="boxes[0]"]')];
        const pick = re => all.find(e => re.test(e.name));
        const l = pick(/\[(length|long|largo|l)\]$/i), w = pick(/\[(width|wide|ancho|w)\]$/i), h = pick(/\[(height|high|alto|h)\]$/i);
        if (l && w && h) return [l, w, h];
        const rest = all.filter(e => /length|width|height|dim|largo|ancho|alto/i.test(e.name));
        return rest.length >= 3 ? rest.slice(0, 3) : null;
      };
      const setDims = () => {
        if (!ocean || !scan.dims || scan.dims.length !== 3) return;
        const els = dimEls(); if (!els) return;
        els.forEach((e, i) => { e.value = scan.dims[i]; fire(e, 'input', 'change'); });
      };
      const dimsOk = () => { if (!ocean) return true; const els = dimEls(); return !!(els && els.every(e => String(e.value || '').trim())); };
      const setAll = () => {
        setType();
        setDims();
        const tr = q('[name="boxes[0][tracking]"]');
        if (tr) { tr.value = scan.tracking; fire(tr, 'input', 'change'); }
        setDesc();
        const w = q('[name="boxes[0][weight]"]');
        if (w && scan.weight) { w.value = scan.weight; fire(w, 'input', 'change'); }
      };
      const descOk = () => { const de = q('[name="boxes[0][detail]"]'); return !!(de && String(de.value || '').trim()); };
      setAll();
      // en Ocean los recuadros de las medidas pueden salir después de elegir el tipo
      if (ocean && !dimsOk()) { for (let i = 0; i < 20 && !dimEls(); i++) await sleep(100); setAll(); await sleep(200); }
      const de = q('[name="boxes[0][detail]"]');
      const w = q('[name="boxes[0][weight]"]');
      const focus = el => { el.scrollIntoView({ block: 'center' }); el.focus(); if (el.select) el.select(); };
      if (!cust) return 'nocustomer';
      if (!descOk()) { if (de) focus(de); return 'nodesc'; }
      if (w && !scan.weight) { focus(w); return 'weight'; }
      if (!dimsOk()) { const els = dimEls(); if (els) focus(els[0]); return 'dims'; }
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
  // Aprender: elegiste el cliente de la lista → se guarda ya; si lo vas a poner o cambiar en Core Hub,
  // se mira qué cliente queda cuando publicas (botón naranja, falta peso, falta descripción…)
  if (scan.pickedByHand && cust) learnChoice(scan, cust, desc);
  if (outcome === 'published') lastPub = { tracking: scan.tracking, name: cust ? cleanClient(cust.name) : '', at: Date.now() };
  if (outcome !== 'published') pending = { tabId: tab.id, tracking: scan.tracking, scan, autoId: cust ? (scan.pickedByHand ? '' : String(cust.id)) : '', cust: cust ? { id: cust.id, name: cust.name } : null, desc, at: Date.now() };
  if (pending && scan.pickedByHand) pending.autoId = String(cust.id); // ya se aprendió; solo si lo cambias en Core Hub
  const msg = {
    published: 'Publicado. Imprimiendo…',
    weight: 'Escribe el peso y dale a Publish.',
    dims: '<span class="warn">Ocean: no encontré dónde poner las dimensiones. Escríbelas en Core Hub y dale a Publish.</span>',
    nodesc: fisPkg ? '<span class="warn">Paquete FIS / FT: no publiqué. Escribe la Description del paquete en Core Hub y dale a Publish.</span>' : '<span class="warn">No publiqué: falta la Description (no supe el grupo). Elígela y dale a Publish.</span>',
    nocustomer: '<span class="warn">Elige el cliente en Core Hub, revisa la Description y dale a Publish.</span>',
  }[outcome] || 'Revisa y dale a Publish.';
  $('cur').innerHTML = `<span class="ok">Listo:</span> ${esc(cust ? cust.name : '(sin cliente)')} · ${esc(scan.supplier)} · ${esc(scan.tracking)}${scan.mode === 'ocean' ? ' · 🚢 Ocean ' + esc((scan.dims || []).join('×')) : ''}${scan.weight ? ' · ' + esc(scan.weight) + ' lbs' : ''}${desc ? ' · ' + esc(desc) : ''}<br>${msg}`;
}

$('dsave').onclick = async () => {
  const t = $('dtok').value.trim();
  if (!listKey) return renderShared('Primero pon la clave de la lista de clientes.', 'warn');
  if (!t) return renderShared('Pega el token.', 'warn');
  renderShared('Probando el token…', 'mut');
  try {
    await CLSData.saveToken(t, listKey);
    ghToken = t; $('dtok').value = ''; await chrome.storage.local.set({ ghToken });
    renderShared('Token guardado ✓ Las demás computadoras lo usarán solas.'); loadShared();
  } catch (x) { renderShared(x.message, 'err'); }
};

init();
