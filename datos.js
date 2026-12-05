// Core Logistic Scanner – base de datos compartida de lo aprendido (en GitHub, cifrada)
// Guarda las correcciones que se hacen en la PC: "en la etiqueta se leyó así → en Core Hub es este cliente",
// con su grupo y su descripción. Todas las extensiones y todos los escáneres la leen y aprenden de ella.
// Está cifrada con la misma clave de la lista de clientes: en GitHub nadie puede leer los nombres.
// Para escribir hace falta un token de GitHub; también va cifrado en el repo (token.enc),
// así cada computadora que tenga la clave de la lista lo saca sola, sin configurar nada.
(function (root) {
  const REPO = 'norgerivera1997-ux/core-scanner-datos';
  const FILE = 'aprendido.enc', TOKFILE = 'token.enc', IT = 150000;
  const API = 'https://api.github.com/repos/' + REPO + '/contents/';

  const b64e = u => { let s = ''; const a = new Uint8Array(u); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
  const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const utf8b64 = str => b64e(new TextEncoder().encode(str));
  const b64utf8 = s => new TextDecoder().decode(b64d(s.replace(/\s/g, '')));

  async function keyFor(pw, salt, it, use) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: it, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, [use]);
  }
  async function enc(obj, pw) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await keyFor(pw, salt, IT, 'encrypt');
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
    return { v: new Date().toISOString(), it: IT, salt: b64e(salt), iv: b64e(iv), ct: b64e(ct) };
  }
  async function dec(file, pw) {
    const key = await keyFor(pw, b64d(file.salt), file.it, 'decrypt');
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(file.iv) }, key, b64d(file.ct));
    return JSON.parse(new TextDecoder().decode(plain));
  }

  // lectura pública (sin token): el archivo cifrado tal cual está en GitHub
  async function readPublic(name) {
    const r = await fetch('https://raw.githubusercontent.com/' + REPO + '/main/' + name + '?t=' + Date.now(), { cache: 'no-store' });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error('GitHub ' + r.status);
    return r.json();
  }
  const empty = () => ({ e: {}, g: {} });
  // { e: { clave: { l, n, id, g, d, c, t } }, g: { cliente en minúsculas: grupo } }
  async function load(pw) {
    const f = await readPublic(FILE);
    if (!f) return empty();
    const d = await dec(f, pw);
    d.e = d.e || {}; d.g = d.g || {};
    return d;
  }
  async function getToken(pw) {
    const f = await readPublic(TOKFILE);
    if (!f) return '';
    try { return (await dec(f, pw)).t || ''; } catch (e) { return ''; }
  }

  async function gh(path, token, opts) {
    const r = await fetch(API + path, Object.assign({}, opts, {
      headers: Object.assign({ Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, (opts && opts.headers) || {})
    }));
    return r;
  }
  // explica en palabras claras por qué GitHub dijo que no
  async function why(r) {
    let m = ''; try { m = (await r.json()).message || ''; } catch (e) {}
    if (r.status === 401) return 'El token no sirve (está mal copiado, vencido o borrado). Crea uno nuevo y pégalo otra vez.';
    if (r.status === 403) return 'El token no tiene permiso de escribir en ' + REPO + '. Al crearlo elige ese repo y "Contents: Read and write".';
    if (r.status === 404) return 'El token no puede ver el repo ' + REPO + '. Al crearlo, en "Repository access" elige core-scanner-datos.';
    return 'GitHub respondió ' + r.status + (m ? ': ' + m : '');
  }
  async function getMeta(name, token) {
    // primero se revisa que el token pueda ver el repo (si no, GitHub dice 404 aunque el repo exista)
    const rr = await fetch('https://api.github.com/repos/' + REPO, { cache: 'no-store', headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' } });
    if (!rr.ok) throw new Error(await why(rr));
    const r = await gh(name + '?t=' + Date.now(), token, { cache: 'no-store' });
    if (r.status === 404) return null;   // el archivo todavía no existe o el repo está vacío: es normal la primera vez
    if (!r.ok) throw new Error(await why(r));
    return r.json();
  }
  async function put(name, token, obj, sha, msg) {
    // sin "branch": así también funciona con el repo recién creado y vacío (GitHub crea la rama main sola)
    const body = { message: msg, content: utf8b64(JSON.stringify(obj)) };
    if (sha) body.sha = sha;
    return gh(name, token, { method: 'PUT', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
  }

  // Prueba el token y lo guarda cifrado en el repo para que las demás computadoras lo usen
  async function saveToken(token, pw) {
    const meta = await getMeta(TOKFILE, token);
    const r = await put(TOKFILE, token, await enc({ t: token }, pw), meta && meta.sha, 'token');
    if (!r.ok) throw new Error(await why(r));
  }

  const norm = s => String(s || '').toUpperCase().replace(/[^A-Z ]+/g, ' ').split(/\s+/).filter(w => w.length > 1).sort().join(' ');
  // Agrega lo aprendido (lee, junta y vuelve a guardar; si otra PC guardó al mismo tiempo, reintenta)
  async function add(item, pw, token) {
    for (let i = 0; i < 4; i++) {
      const meta = await getMeta(FILE, token);
      let data = empty();
      if (meta && meta.content) data = await dec(JSON.parse(b64utf8(meta.content)), pw);
      data.e = data.e || {}; data.g = data.g || {};
      if (item.n && item.g) data.g[item.n.toLowerCase()] = item.g;
      const k = norm(item.l);
      if (k && item.n && k.split(' ').length >= 2) {
        const old = data.e[k];
        data.e[k] = { l: item.l, n: item.n, id: item.id || '', g: item.g || (old && old.n === item.n ? old.g : '') || '', d: item.d || '', c: old && old.n === item.n ? (old.c || 1) + 1 : 1, t: Date.now() };
      }
      const r = await put(FILE, token, await enc(data, pw), meta && meta.sha, 'aprendido: ' + new Date().toISOString().slice(0, 16));
      if (r.ok) return data;
      if (r.status !== 409 && r.status !== 422) throw new Error(await why(r));
      await new Promise(res => setTimeout(res, 500 + Math.random() * 1500));
    }
    throw new Error('GitHub ocupado, no pude guardar');
  }
  // Para el escáner: lista de correcciones { l, n, g } y grupos por cliente
  function aliases(data) { return Object.values((data && data.e) || {}).filter(x => x.l && x.n).map(x => ({ l: x.l, n: x.n, g: x.g || '', id: x.id || '' })); }
  // busca una corrección aprendida para lo que se leyó en la etiqueta (mismas palabras, en cualquier orden)
  function lookup(data, label) { const k = norm(label); return k && data && data.e ? data.e[k] || null : null; }

  root.CLSData = { REPO, load, getToken, saveToken, add, aliases, lookup, norm };
})(typeof window !== 'undefined' ? window : globalThis);
