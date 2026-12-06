// Core Logistic Scanner — voz en inglés (dictado de la descripción, dimensiones y peso).
// Usa el reconocimiento de voz que trae el propio teléfono (Safari en iPhone, Chrome en Android),
// siempre en inglés (en-US). No hay que descargar nada.
(function (root) {
  // ===== Números dichos en inglés → cifras =====
  const ONES = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
    // lo que a veces escribe el teléfono en vez del número
    won: 1, to: 2, too: 2, for: 4, fore: 4, ate: 8 };
  const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  // palabras que separan un número del otro: "16 by 40 by 56", "16 x 40 x 56", "16, 40 and 56"
  const SEP = /^(by|x|times|and|comma|per|buy|bye|then|next)$/;

  // Convierte el texto en una lista de números (en el orden dicho)
  function numbersIn(text) {
    let t = String(text || '').toLowerCase()
      .replace(/(\d)\s*[x×*]\s*(?=\d)/g, '$1 by ')   // 16x40x56
      .replace(/(\d),(?=\d{3}\b)/g, '$1')            // 1,200 → 1200
      .replace(/[,;:/\\]+/g, ' , ')
      .replace(/-/g, ' ')
      .replace(/\.(?!\d)/g, ' , ');                   // punto final de la frase
    const toks = t.split(/\s+/).filter(Boolean);
    const out = [];
    let cur = null, dec = null, afterPoint = false;
    const flush = () => {
      if (cur !== null) out.push(dec !== null ? parseFloat(cur + '.' + dec) : cur);
      cur = null; dec = null; afterPoint = false;
    };
    for (let i = 0; i < toks.length; i++) {
      const w = toks[i];
      if (/^\d+(\.\d+)?$/.test(w)) {
        // "16 40 56" dicho con cifras: cada cifra es un número aparte
        if (afterPoint && cur !== null && dec === null && /^\d+$/.test(w)) { dec = w; afterPoint = false; continue; }
        flush(); const v = parseFloat(w); out.push(v); continue;
      }
      if (w === 'point' || w === 'dot') { if (cur !== null) afterPoint = true; continue; }
      if (w === ',' || SEP.test(w)) { flush(); continue; }
      if (w === 'hundred') { cur = (cur === null ? 1 : cur) * 100; continue; }
      if (w === 'half' && cur !== null) { cur += 0.5; continue; }
      if (w in TENS) {
        if (afterPoint && cur !== null) { dec = (dec || '') + String(TENS[w]); continue; }
        if (cur !== null && cur % 100 !== 0) flush();
        cur = (cur || 0) + TENS[w]; continue;
      }
      if (w in ONES) {
        const v = ONES[w];
        // "to"/"for"/"won" solo cuentan como número si no hay otra forma de entenderlos
        if (/^(to|too|for|fore|won|ate)$/.test(w) && !(i > 0 && SEP.test(toks[i - 1]) || i === 0 || out.length || cur !== null)) continue;
        if (afterPoint && cur !== null) { dec = (dec || '') + String(v); continue; }
        if (cur !== null && cur % 10 === 0 && cur % 100 !== 0 && v < 10) { cur += v; continue; } // forty six
        if (cur !== null && cur >= 100 && cur % 100 === 0) { cur += v; continue; }             // one hundred twelve
        flush(); cur = v; continue;
      }
      flush(); // cualquier otra palabra corta el número
    }
    flush();
    return out;
  }

  // Tres medidas (largo, ancho, alto) en el orden que se digan. Devuelve [a, b, c] o null.
  function dimsIn(text) {
    const n = numbersIn(text).filter(v => v > 0 && v <= 200);
    if (n.length !== 3) return null;
    return n.map(v => String(Math.round(v * 100) / 100));
  }

  // Un peso dicho ("twelve point five", "12.5 pounds")
  function weightIn(text) {
    const n = numbersIn(text).filter(v => v > 0 && v <= 300);
    return n.length === 1 ? String(Math.round(n[0] * 1000) / 1000) : '';
  }

  // Palabra para terminar la descripción y enviar
  const SUBMIT = /\b(submit|submits|submitted|submitting|summit|sub mit|some it)\b/i;
  // Palabra para borrar lo dictado y empezar otra vez
  const CLEAR = /\b(clear|cleared|clean)\b/i;

  // Descripción lista para Core Hub: sin puntos ni la palabra SUBMIT, primera letra en mayúscula
  function cleanDesc(text) {
    let t = String(text || '').split(SUBMIT)[0];
    t = t.replace(/[.!?;:"]+/g, ' ').replace(/\s+,/g, ',').replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '');
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
  }

  // Peso escrito en la etiqueta (solo para Ocean): "WT: 12.5 LBS", "Weight 3 lb", "5.2 KG"
  function weightFromLabel(text) {
    const s = String(text || '').toUpperCase().replace(/(\d),(\d)/g, '$1.$2');
    const pats = [
      /(?:\bWT|\bWGT|WEIGHT|\bPESO|ACT(?:UAL)?\s*WGT|SHP\s*WT)\s*[:.#]?\s*(\d{1,3}(?:\.\d{1,3})?)\s*(LBS?|KGS?|KG|OZ)?/,
      /\b(\d{1,3}(?:\.\d{1,3})?)\s*(LBS|LB|KGS|KG)\b/
    ];
    for (const re of pats) {
      const m = s.match(re);
      if (!m) continue;
      let v = parseFloat(m[1]); const u = m[2] || 'LB';
      if (/KG/.test(u)) v = v * 2.20462;
      else if (/OZ/.test(u)) v = v / 16;
      v = Math.round(v * 100) / 100;
      if (v > 0 && v <= 300) return String(v);
    }
    return '';
  }

  // ===== Micrófono =====
  // listen(onText) abre el micrófono en inglés y llama onText(textoCompleto, esFinal) mientras hablas.
  // Si el teléfono corta el micrófono por silencio, se vuelve a abrir solo hasta que se llame stop().
  const SR = root.SpeechRecognition || root.webkitSpeechRecognition;
  let gen = 0, rec = null, on = false, said = '', cb = null, errCb = null, restartT = null;
  function supported() { return !!SR; }
  function start() {
    if (!on || !SR) return;
    const me = rec = new SR();
    rec.lang = 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    const base = said;
    rec.onstart = () => { granted = true; };
    rec.onresult = e => {
      let fin = '', mid = '';
      for (let i = 0; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) fin += ' ' + t; else mid += ' ' + t;
      }
      const all = (base + ' ' + fin + ' ' + mid).replace(/\s+/g, ' ').trim();
      if (!mid.trim()) said = (base + ' ' + fin).replace(/\s+/g, ' ').trim();
      if (cb) cb(all, !mid.trim());
    };
    rec.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture') { on = false; if (errCb) errCb(e.error); }
    };
    rec.onend = () => {
      if (rec !== me) return; // era un micrófono viejo que ya se cerró
      rec = null;
      if (on) { clearTimeout(restartT); restartT = setTimeout(start, 150); }
    };
    try { rec.start(); } catch (e) { rec = null; if (on) { clearTimeout(restartT); restartT = setTimeout(start, 400); } }
  }
  function listen(onText, onError) {
    stop();
    if (!SR) { if (onError) onError('unsupported'); return 0; }
    on = true; said = ''; cb = onText; errCb = onError || null;
    start();
    return ++gen;
  }
  // stop(id): solo apaga si sigue siendo ese mismo micrófono (sin id: apaga siempre)
  function stop(id) {
    if (id && id !== gen) return;
    on = false; cb = null; clearTimeout(restartT);
    if (rec) { const r = rec; rec = null; try { r.abort(); } catch (e) {} }
  }
  function clearSaid() { said = ''; if (rec) { try { rec.abort(); } catch (e) {} } }
  function listening() { return on; }

  // Aviso hablado (en español) antes de abrir el micrófono; luego llama done()
  function say(text, done) {
    let called = false;
    const go = () => { if (!called) { called = true; if (done) done(); } };
    try {
      const S = root.speechSynthesis;
      if (!S) return go();
      S.cancel();
      // con la pantalla en inglés (🌐 English) el aviso se dice en inglés
      const L = root.CLSi18n, en = !!(L && L.lang() === 'en');
      const u = new SpeechSynthesisUtterance(en ? L.t(text) : text);
      u.lang = en ? 'en-US' : 'es-US'; u.rate = 1.05;
      u.onend = () => setTimeout(go, 150); u.onerror = go;
      S.speak(u);
      setTimeout(go, 2500); // por si el teléfono no avisa que terminó
    } catch (e) { go(); }
  }

  // ===== ¿Qué micrófono está usando el teléfono? =====
  // El reconocimiento de voz usa el micrófono que el teléfono tenga activo: si hay audífonos
  // (AirPods, Bluetooth o de cable) conectados, el teléfono usa el de ellos; si no, el del teléfono.
  // detectMic() lo averigua y devuelve { kind: 'headset' | 'phone' | 'unknown', label }.
  const HEADSET = /airpods|beats|bluetooth|\bbt\b|headset|headphone|earphone|earbud|\bbuds\b|auricular|aud[ií]fono|hands.?free|\bhfp\b|wired|\busb\b|jabra|bose|sony|jbl|soundcore|skullcandy|plantronics|poly\b/i;
  const PHONE = /iphone|ipad|built.?in|internal|speakerphone|tel[eé]fono|bottom|front|back|micr[oó]fono del|phone microphone/i;
  function kindOf(label) {
    const l = String(label || '');
    if (!l) return 'unknown';
    if (HEADSET.test(l)) return 'headset';
    if (PHONE.test(l)) return 'phone';
    return 'unknown';
  }
  let micInfo = { kind: 'unknown', label: '' };
  // Permiso del micrófono ya dado en esta visita (para no volver a pedirlo)
  let granted = false, probed = false;
  // Estado guardado en el teléfono, sin preguntar nada: 'granted' | 'denied' | 'prompt' | 'unknown'
  async function savedState() {
    try { return (await navigator.permissions.query({ name: 'microphone' })).state; } catch (e) { return 'unknown'; }
  }
  async function micState() { const s = await savedState(); return s === 'granted' || granted ? 'granted' : s; }
  // detectMic(ask): solo abre el micrófono si ask es true y todavía no hay permiso en esta visita.
  // Sin ask nunca muestra el aviso de permiso: usa la lista de micrófonos que ya conoce el teléfono.
  async function detectMic(ask) {
    const md = root.navigator && navigator.mediaDevices;
    if (!md || !md.enumerateDevices) return micInfo = { kind: 'unknown', label: '' };
    let label = '', inputs = [];
    try { inputs = (await md.enumerateDevices()).filter(d => d.kind === 'audioinput'); } catch (e) {}
    const saved = await savedState();
    // Abrir el micrófono un instante para saber cuál está activo, pero solo si el teléfono ya tiene
    // el permiso guardado (no sale ningún aviso) o, si no, una sola vez por visita cuando se pide la voz.
    if (md.getUserMedia && !rec && saved !== 'denied' && (saved === 'granted' || (ask && !probed))) {
      probed = true;
      try {
        const s = await md.getUserMedia({ audio: true });
        granted = true;
        const t = s.getAudioTracks()[0];
        label = t ? t.label : '';
        s.getTracks().forEach(x => x.stop());
        inputs = (await md.enumerateDevices()).filter(d => d.kind === 'audioinput');
      } catch (e) {}
    }
    // Android a veces dice solo "Default": se mira la lista de micrófonos conectados
    if (!label || /^default$/i.test(label.trim())) {
      const def = inputs.find(d => d.deviceId === 'default');
      if (def && def.label && !/^default$/i.test(def.label.trim())) label = def.label;
    }
    let kind = kindOf(label);
    if (kind === 'unknown') {
      const hs = inputs.find(d => HEADSET.test(d.label || ''));
      if (hs) { kind = 'headset'; label = hs.label; }
      else if (inputs.some(d => d.label)) kind = 'phone';
    }
    return micInfo = { kind, label: (label || '').replace(/^default\s*-\s*/i, '') };
  }
  function mic() { return micInfo; }
  // Llama cb(info) cada vez que se conectan o desconectan audífonos
  function onMicChange(cb) {
    const md = root.navigator && navigator.mediaDevices;
    if (!md || !md.addEventListener) return;
    let t = null;
    md.addEventListener('devicechange', () => { clearTimeout(t); t = setTimeout(async () => cb(await detectMic()), 600); });
  }

  root.CLSVoice = { numbersIn, dimsIn, weightIn, cleanDesc, weightFromLabel, SUBMIT, CLEAR, supported, listen, stop, clearSaid, listening, say, detectMic, micState, mic, onMicChange };
})(typeof window !== 'undefined' ? window : globalThis);
