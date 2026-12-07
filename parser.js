// Core Logistic Scanner – reglas para leer etiquetas.
// Entrada: lista de códigos de barras leídos + texto OCR de la etiqueta.
// Salida: { supplier, supplierId, tracking, name, search, group, needsReview, notes, candidates }
(function (root) {
  const SUPPLIERS = {
    'Amazon.com': 9, 'Fedex': 12, 'DHL': 40, 'Walmart': 488, 'Gofo Express': 887,
    'Lasership': 85, 'SwiftX': 1003, 'Ups': 33, 'USPS': 32, 'UniUni': 594,
    'SpeedX': 522, 'Veho': 521, 'ONTRAC': 7181,
    // Target: no sé su número en Core Hub; la extensión lo busca por el nombre en la lista de suppliers
    'Target': 'Target',
    // Tempes Delivery: igual que Target, se busca por el nombre
    'Tempes': 'Tempes'
  };
  const MS_CLIENT = 'Steffie Mando'; // cliente de PBM para el grupo MS cuando el nombre no sale
  const NOISE = /\b(A[I1L|]R|[O0]C[E3]A[NM]|SHIP\s*TO:?|TO:?|DELIVER\s*TO:?)\b/gi;

  function clean(s) { return (s || '').replace(/\s+/g, ' ').trim(); }

  // El OCR confunde letras con números. Dentro de un número: O→0, I/L→1, S→5, B→8, Z→2, G→6.
  function digits(s) {
    return s.toUpperCase().replace(/\s/g, '')
      .replace(/[OQD]/g, '0').replace(/[IL|!]/g, '1').replace(/S/g, '5')
      .replace(/B/g, '8').replace(/Z/g, '2').replace(/G/g, '6');
  }
  // Palabras de etiqueta USPS (las de DHL eCommerce dicen "DHL eCommerce" pero son USPS)
  const USPS_WORDS = /USPS|U5P5|POSTAL SERVICE|PRIORITY MAIL|GROUND ADVANTAGE|BOUND PRINTED|PRINTED MATTER|DHL ECOMMERCE|POSTAGE PAID/;
  const D = '[0-9OQDILSBZG|! ]'; // un "dígito" tal como lo puede leer el OCR
  // FedEx: al lado de "TRK#" va una cajita con el código del formulario (0201, 0430, 0215…).
  // El OCR la lee pegada al tracking ("0201 8600 5808 7998"): si sobran dígitos y empiezan con 0, se quita.
  function fedexTrk(raw) {
    let n = digits(raw).replace(/\D/g, '');
    if (n.length >= 16 && n[0] === '0') n = n.slice(4);
    if (n.length < 12) return '';
    // si sobran números (la cajita leída como "221 |"), el tracking va al final de la línea: los últimos 12 si cuadran
    if (n.length > 12) {
      const first = n.slice(0, 12), lastT = n.slice(-12);
      if (trkCheck('Fedex', lastT)) return lastT;
      if (trkCheck('Fedex', first)) return first;
    }
    return n.slice(0, 12);
  }

  // "WAYBILL 56 4665 8662", "Waybill No.: 5646658662", "WAYBILL #: …" (el OCR puede leer la I como 1 o L)
  const WAYBILL_RE = new RegExp('WAYB[I1L]LL(?:\\s*(?:N[O0]\\.?|NUMBER|#))?[^0-9OQDILSBZG\\n]{0,6}(' + D + '{10,16})');

  // ---------- 1) Códigos de barras (lo más confiable) ----------
  function fromBarcodes(codes, T) {
    // quitar separadores invisibles de PDF417 / MaxiCode
    // El lector devuelve los códigos GS1 de USPS con paréntesis: "(420)33018(92)41990422816103038419".
    // Se quitan para que quede 420 + ZIP + tracking.
    const C = codes.map(c => c.toUpperCase().replace(/[\s\x00-\x1f()]/g, ''));
    const find = re => { for (const c of C) { const m = c.match(re); if (m) return m[1] || m[0]; } return null; };
    let t;
    if ((t = find(/TBA\d{9,14}/))) return { supplier: 'Amazon.com', tracking: t };
    if ((t = find(/GFUS\d{10,20}/))) return { supplier: 'Gofo Express', tracking: t };
    // SpeedX: siempre empieza con SPX (ej. SPX + 15 dígitos, o SPX + 3 letras + 12 dígitos)
    if ((t = find(/SPX[A-Z0-9]{8,25}/))) return { supplier: 'SpeedX', tracking: t };
    if ((t = find(/1Z[A-Z0-9]{16}/))) return { supplier: 'Ups', tracking: t };
    if ((t = find(/1LS[A-Z0-9]{10,20}/))) return { supplier: 'Lasership', tracking: t };
    if ((t = find(/^UUS[A-Z0-9]{10,20}$/))) return { supplier: 'UniUni', tracking: t };
    // Veho: el tracking es un código de letras a-f y números (ej. b22f65817baa581bb), impreso de lado junto al código de barras.
    // El número de CARTON (solo dígitos) no es el tracking.
    for (const c of C) {
      const v = c.includes('VEHO') ? (c.match(/[0-9A-F]{14,20}(?![0-9A-Z])/) || [])[0] : (/^[0-9A-F]{14,20}$/.test(c) ? c : '');
      if (v && /[A-F]/.test(v) && /\d/.test(v) && (v.match(/[A-F]/g) || []).length >= 3) return { supplier: 'Veho', tracking: v.toLowerCase() };
    }
    if ((t = find(/^D\d{14}$/))) return { supplier: /LASERSHIP/.test(T) ? 'Lasership' : 'ONTRAC', tracking: t };
    // USPS: el tracking siempre son 22 dígitos que empiezan con 92-95 (ej. 9219 7904 1642 2200 1381 65).
    // El código de barras trae delante 420 + el ZIP (5 o 9 dígitos): se quitan y quedan los últimos 22.
    // Va antes que FedEx porque con ZIP de 9 dígitos el código mide 34 y parecía de FedEx.
    const uspsLabel = USPS_WORDS.test(T);
    // USPS de DHL eCommerce: siempre 22 dígitos, empieza con 9241 y termina en 19 (ej. 9241 9904 2281 6103 0384 19)
    for (const c of C) {
      const m = c.match(/^(?:420(?:\d{5}|\d{9}))?(9241\d{16}19)$/);
      if (m) return { supplier: 'USPS', tracking: m[1] };
    }
    if (uspsLabel || !/FEDEX|FED EX/.test(T)) {
      for (const c of C) {
        const m = c.match(/^420(\d{5}|\d{9})(9[2-5]\d{20})$/);
        if (m) return { supplier: 'USPS', tracking: m[2] };
      }
      if ((t = find(/^(9[2-5]\d{20})$/))) return { supplier: 'USPS', tracking: t };
      // código largo raro de USPS: los últimos 22 si empiezan con 92-95
      if (uspsLabel) for (const c of C) {
        if (/^\d{24,40}$/.test(c) && /^9[2-5]/.test(c.slice(-22))) return { supplier: 'USPS', tracking: c.slice(-22), review: 'Revisa el tracking de USPS' };
      }
    }
    // FedEx: código largo (22 que empieza con 96, o 32-34 dígitos) → los últimos 12
    if ((t = find(/^(?:96\d{20}|\d{32,34})$/))) {
      // si el TRK# del texto está dentro del código largo, ese es el bueno
      const tx = T.replace(/[ \t]+/g, ' ').match(new RegExp('T[RA][KX]\\W{0,3}(' + D + '{12,24})'));
      const trk = tx ? fedexTrk(tx[1]) : '';
      if (trk.length === 12 && t.includes(trk)) return { supplier: 'Fedex', tracking: trk };
      const twelve = C.find(c => /^\d{12}$/.test(c) && t.includes(c));
      if (twelve) return { supplier: 'Fedex', tracking: twelve };
      if (t.startsWith('96')) return { supplier: 'Fedex', tracking: t.slice(-12) };
      return { supplier: 'Fedex', tracking: t.slice(-12), review: 'Revisa que el tracking sea el TRK#' };
    }
    // DHL: el Waybill es un código de 10 dígitos
    // Las etiquetas de DHL traen muchos números juntos; el bueno es siempre el que va con la palabra WAYBILL.
    // Si hay varios códigos de 10 dígitos, gana el que coincide con el número impreso junto a WAYBILL.
    if (/DHL|WAYBILL/.test(T)) {
      const tens = C.filter(c => /^\d{10}$/.test(c));
      if (tens.length) {
        const wm = T.replace(/[ \t]+/g, ' ').match(WAYBILL_RE);
        const wb = wm ? digits(wm[1]).replace(/\D/g, '').slice(0, 10) : '';
        if (wb && tens.includes(wb)) return { supplier: 'DHL', tracking: wb };
        if (tens.length === 1) return { supplier: 'DHL', tracking: tens[0] };
        return { supplier: 'DHL', tracking: tens[0], review: 'Hay varios números de DHL: revisa que sea el del Waybill' };
      }
    }
    // FedEx: 12 dígitos que empiezan con 38 (su tracking de siempre)
    if (!/USPS|\bUPS\b.*1Z/.test(T) && (t = find(/^(38\d{10})$/))) return { supplier: 'Fedex', tracking: t };
    // FedEx: 12 dígitos sueltos si la etiqueta dice FedEx
    if (/FEDEX|FED EX|TRK/.test(T) && (t = find(/^\d{12}$/))) return { supplier: 'Fedex', tracking: t };
    // Swift: el que empieza con S (por confirmar)
    if (/SWIFT/.test(T) && (t = find(/^S[A-Z0-9]{8,30}$/))) return { supplier: 'SwiftX', tracking: t, review: 'Revisa el tracking de SwiftX' };
    return null;
  }

  // ---------- Dígito de verificación ----------
  // FedEx (12), USPS (22) y UPS (1Z) traen al final un número que se calcula con los demás.
  // Si no cuadra, el OCR leyó mal algún número. Devuelve true (cuadra), false (no cuadra) o null (no se sabe).
  const BAD_CHECK = 'El tracking no pasa la verificación (algún número salió mal): revísalo o acerca la cámara';
  function trkCheck(supplier, t) {
    t = String(t || '').toUpperCase();
    if (supplier === 'Fedex' && /^\d{12}$/.test(t)) {
      const w = [1, 3, 7]; let sum = 0;
      for (let i = 0; i < 11; i++) sum += +t[10 - i] * w[i % 3];
      return (sum % 11) % 10 === +t[11];
    }
    if (supplier === 'USPS' && /^\d{22}$/.test(t)) {
      let sum = 0;
      for (let i = 0; i < 21; i++) sum += +t[20 - i] * (i % 2 ? 1 : 3);
      return (10 - sum % 10) % 10 === +t[21];
    }
    if (supplier === 'Ups' && /^1Z[A-Z0-9]{15}\d$/.test(t)) {
      let sum = 0;
      for (let i = 0; i < 15; i++) {
        const c = t[2 + i], v = /\d/.test(c) ? +c : (c.charCodeAt(0) - 63) % 10;
        sum += i % 2 ? v * 2 : v;
      }
      return (10 - sum % 10) % 10 === +t[17];
    }
    return null;
  }

  // ---------- 2) Texto de la etiqueta (OCR) ----------
  // Amazon: el tracking es TBA + 12 dígitos. Puede salir en la etiqueta principal (a veces partido en 2 líneas
  // o tapado por la etiqueta amarilla) o en la etiqueta amarilla pegada encima (letra chiquita y al revés).
  // Solo se acepta con los 12 dígitos completos: un pedazo (lo que queda visible debajo de la amarilla) no sirve.
  function amazonFromText(S) {
    const whole = new Map(), joined = new Map();
    let partial = false, m;
    const add = (map, n) => map.set(n, (map.get(n) || 0) + 1);
    const reOne = new RegExp('[T7I][B8]A ?(' + D + '{4,20})', 'g');
    while ((m = reOne.exec(S))) {
      const n = digits(m[1]).replace(/\D.*$/, '');
      if (n.length >= 12) add(whole, n.slice(0, 12));
      else partial = true;
    }
    // número partido en dos líneas: TBA3371288 / 45501… (solo si junto da exactamente 12)
    const reTwo = new RegExp('[T7I][B8]A ?(' + D + '{4,11}) *\\n *(' + D + '{1,11})(?![0-9])', 'g');
    while ((m = reTwo.exec(S))) {
      const a = digits(m[1]).replace(/\D/g, ''), b = digits(m[2]).replace(/\D/g, '');
      if (a.length < 12 && (a + b).length === 12) add(joined, a + b);
    }
    const best = map => [...map.entries()].sort((x, y) => y[1] - x[1])[0];
    const w = best(whole), j = best(joined);
    if (w) return { supplier: 'Amazon.com', tracking: 'TBA' + w[0], review: 'Tracking leído del texto, revísalo' };
    if (j) return { supplier: 'Amazon.com', tracking: 'TBA' + j[0], review: 'Tracking de Amazon leído en 2 líneas, revísalo' };
    if (partial) return { supplier: 'Amazon.com', tracking: '', review: 'Tracking de Amazon incompleto: acerca la cámara a la etiqueta amarilla' };
    return null;
  }

  function fromText(T) {
    const S = T.replace(/[ \t]+/g, ' ');
    let m, fallback = null;
    // Un tracking leído del texto que no pasa su dígito de verificación casi seguro tiene un número mal leído:
    // se sigue buscando otro; si no hay otro, se devuelve marcado para revisar (y el teléfono no lo da por bueno).
    const chk = (supplier, tracking, review) => {
      if (trkCheck(supplier, tracking) !== false) return { supplier, tracking, review };
      if (!fallback) fallback = { supplier, tracking, review: BAD_CHECK, badCheck: true };
      return null;
    };
    {
      const a = amazonFromText(S);
      if (a) return a;
    }
    if ((m = S.match(new RegExp('[G6]FU[S5](' + D + '{10,22})')))) {
      const n = digits(m[1]).replace(/\D.*$/, '');
      if (n.length >= 10) return { supplier: 'Gofo Express', tracking: 'GFUS' + n, review: 'Tracking leído del texto, revísalo' };
    }
    // SpeedX impreso: SPX… (el OCR puede leer la S como 5)
    if ((m = S.match(/[S5]P[XK] ?([A-Z0-9](?: ?[A-Z0-9]){9,24})/))) {
      let rest = m[1].replace(/\s/g, '');
      // lo que va después de las letras iniciales son números: corregir O→0, I→1…
      const lead = (rest.match(/^[A-Z]{0,4}/) || [''])[0];
      rest = lead + digits(rest.slice(lead.length)).replace(/\D.*$/, '');
      if (rest.length >= 12) return { supplier: 'SpeedX', tracking: 'SPX' + rest, review: 'Tracking leído del texto, revísalo' };
    }
    // UPS: 1Z + 16 (6 letras/números del remitente + 10 números). El OCR lee a veces la Z como 2 ("12 A7R 942…"):
    // eso solo se acepta si la etiqueta dice UPS o "TRACKING #". Los últimos 10 son números: O→0, I→1…
    {
      const upsCtx = /\bUPS\b|UNITED PARCEL|TRACKING\s*#/.test(S);
      const re = upsCtx ? /(?:^|[^A-Z0-9])1[Z2] ?((?:[A-Z0-9] ?){16})/g : /\b1Z ?((?:[A-Z0-9] ?){16})/g;
      while ((m = re.exec(S))) {
        const n = m[1].replace(/\s/g, '');
        const fixed = n.slice(0, 6) + digits(n.slice(6));
        if (/^[A-Z0-9]{6}\d{10}$/.test(fixed) && (/[A-Z]/.test(n.slice(0, 6)) || upsCtx)) { const _r = chk('Ups', '1Z' + fixed, 'Tracking leído del texto, revísalo'); if (_r) return _r; }
      }
    }
    // Veho impreso: letras a-f y números juntos (ej. b22f65817baa581bb); el OCR puede leer la b como 6 o la f como t.
    if (/VEH[O0]/.test(S)) {
      const re = /(?:^|[^0-9A-Z])([0-9A-F]{14,20})(?![0-9A-Z])/g;
      while ((m = re.exec(S))) {
        const v = m[1];
        if ((v.match(/[A-F]/g) || []).length >= 3 && (v.match(/\d/g) || []).length >= 3) return { supplier: 'Veho', tracking: v.toLowerCase(), review: 'Tracking leído del texto, revísalo' };
      }
      return { supplier: 'Veho', tracking: '', review: 'No encontré el tracking de Veho (el código con letras y números junto al código de barras)' };
    }
    // USPS de DHL eCommerce: 9241 … 19 (22 dígitos). Va antes que DHL porque la etiqueta dice "DHL eCommerce".
    {
      const re = new RegExp('(?:^|[^0-9])(9 ?2 ?4 ?1(?: ?' + D + '){16} ?1 ?9)(?![0-9])', 'g');
      while ((m = re.exec(S))) {
        const n = digits(m[1]).replace(/\D/g, '');
        if (n.length === 22 && /^9241\d{16}19$/.test(n)) { const _r = chk('USPS', n, 'Tracking leído del texto, revísalo'); if (_r) return _r; }
      }
    }
    if (/DHL|WAYBILL/.test(S) && !USPS_WORDS.test(S)) {
      if ((m = S.match(WAYBILL_RE))) {
        const n = digits(m[1]).replace(/\D/g, '');
        if (n.length >= 10) return { supplier: 'DHL', tracking: n.slice(0, 10), review: 'Waybill leído del texto, revísalo' };
      }
      return { supplier: 'DHL', tracking: '', review: 'No encontré el Waybill' };
    }
    if ((m = S.match(new RegExp('T[RA][KX]\\W{0,3}(' + D + '{12,24})')))) {
      const n = fedexTrk(m[1]);
      if (n) { const _r = chk('Fedex', n, 'Tracking leído del texto, revísalo'); if (_r) return _r; }
    }
    // La cajita del formulario junto a TRK# a veces sale como basura ("TRK#1_]", "TRK#21_)"):
    // en esa misma línea se toma el último grupo 4-4-4 (el tracking siempre va al final).
    if ((m = S.match(/T[RA][KX][^\n]*/))) {
      const all = [...m[0].matchAll(new RegExp('(?:^|[^0-9])(' + D.replace(' ', '') + '{4} ' + D.replace(' ', '') + '{4} ' + D.replace(' ', '') + '{4})(?![0-9])', 'g'))];
      for (let k = all.length - 1; k >= 0; k--) {
        const n = digits(all[k][1]).replace(/\D/g, '');
        if (n.length === 12 && n[0] !== '0') { const _r = chk('Fedex', n, 'Tracking leído del texto, revísalo'); if (_r) return _r; }
      }
    }
    // Número largo de FedEx debajo del código de barras: empieza con 96 y termina con el tracking (12)
    {
      const re = /(?:^|\n)[^\S\n]*(9[6G][0-9OQDILSBZG|! ]{30,60})/g;
      while ((m = re.exec(S))) {
        const n = digits(m[1]).replace(/\D/g, '');
        if (n.length >= 30 && n.length <= 36 && /^96/.test(n)) { const _r = chk('Fedex', n.slice(-12), 'Tracking leído del número largo, revísalo'); if (_r) return _r; }
      }
    }
    // FedEx: el tracking (12 dígitos) casi siempre empieza con 38, ej. 3858 0855 4633. Sirve cuando no se leyó "TRK#".
    // También sale al final del número largo de abajo: 9632 0019 6 (000 000 0000) 0 00 3858 0855 4633
    if (/FEDEX|FED EX|F[E3]D[E3]X/.test(S)) {
      const re = new RegExp('(?:^|[^0-9])(3[8B] ?' + D + '{2} ?' + D + '{4} ?' + D + '{4})(?![0-9])', 'g');
      while ((m = re.exec(S))) {
        const n = digits(m[1]).replace(/\D/g, '');
        if (n.length === 12) { const _r = chk('Fedex', n, 'Tracking leído del texto, revísalo'); if (_r) return _r; }
      }
      // cualquier tracking impreso en 3 grupos de 4 (ej. 8600 5808 7998), que no empiece con 0
      const re2 = new RegExp('(?:^|[^0-9])([1-9]' + D + '{3} ' + D + '{4} ' + D + '{4})(?![0-9])', 'g');
      while ((m = re2.exec(S))) {
        const n = digits(m[1]).replace(/\D/g, '');
        if (n.length === 12) { const _r = chk('Fedex', n, 'Tracking leído del texto, revísalo'); if (_r) return _r; }
      }
    }
    if ((m = S.match(new RegExp('\\b1L[S5](' + D + '{8,20})')))) {
      return { supplier: 'Lasership', tracking: '1LS' + digits(m[1]), review: 'Tracking leído del texto, revísalo' };
    }
    // OnTrac impreso: D (o C) + 14 números, solo en su propia palabra (ej. D10012345678901)
    if ((m = S.match(/(?:^|[^A-Z0-9])([DC][0-9OQILSBZG]{14})(?![A-Z0-9])/))) {
      const n = digits(m[1].slice(1));
      if (/^\d{14}$/.test(n) && (n.match(/\d/g) || []).length === 14 && /[0-9]{8}/.test(m[1])) return { supplier: /LASERSHIP/.test(S) ? 'Lasership' : 'ONTRAC', tracking: m[1][0] + n, review: 'Tracking leído del texto, revísalo' };
    }
    // USPS: el número impreso debajo del código de barras, 22 dígitos en grupos: 9219 7904 1642 2200 1381 65
    if (USPS_WORDS.test(S)) {
      const re = new RegExp('(?:^|[^0-9])(9[2-5]' + D + '{2}(?: ?' + D + '{4}){4} ?' + D + '{2})(?![0-9])', 'g');
      while ((m = re.exec(S))) {
        const n = digits(m[1]).replace(/\D/g, '');
        if (n.length === 22 && /^9[2-5]/.test(n)) { const _r = chk('USPS', n, 'Tracking leído del texto, revísalo'); if (_r) return _r; }
      }
    }
    // Veho sin leer la palabra "veho": un código suelto de 17 letras a-f y números (ej. 6a3bf9232cdf287ea)
    {
      const re = /(?:^|[^0-9A-Z])([0-9A-F]{16,18})(?![0-9A-Z])/g;
      while ((m = re.exec(S))) {
        const v = m[1];
        if ((v.match(/[A-F]/g) || []).length >= 4 && (v.match(/\d/g) || []).length >= 4) return { supplier: 'Veho', tracking: v.toLowerCase(), review: 'Tracking de Veho leído del texto, revísalo' };
      }
    }
    return fallback;
  }

  // ---------- 3) Solo el nombre del transportista ----------
  function supplierByWords(T) {
    if (/AMAZON|PRIME/.test(T)) return 'Amazon.com';
    if (/FEDEX|FED EX/.test(T)) return 'Fedex';
    if (/\bUPS\b|UNITED PARCEL/.test(T)) return 'Ups';
    if (USPS_WORDS.test(T)) return 'USPS';
    if (/\bDHL\b/.test(T)) return 'DHL';
    if (/GOFO/.test(T)) return 'Gofo Express';
    if (/LASERSHIP/.test(T)) return 'Lasership';
    if (/ONTRAC/.test(T)) return 'ONTRAC';
    if (/SWIFT/.test(T)) return 'SwiftX';
    if (/UNIUNI/.test(T)) return 'UniUni';
    if (/SPEEDX/.test(T)) return 'SpeedX';
    if (/VEH[O0]/.test(T)) return 'Veho';
    if (/TARGET/.test(T)) return 'Target';
    if (/TEMPES/.test(T)) return 'Tempes';
    return '';
  }

  function findTracking(codes, text) {
    const T = text.toUpperCase();
    // Walmart: etiqueta de bolsa con Trip / AMBIENT / W+ → "delivery by Walmart"
    const walmart = /TRIP[:\s]*\d+|AMBIENT|CHILLED|FROZEN|\bW\+|WALMART/.test(T) || codes.some(c => /^2000\d{12,}$/.test(c));
    // Target (TLMD = Target Local Delivery): en Core Hub no se pone ningún número (ni el TLMD… ni el CNTR#),
    // se escribe "Dropped off by Target". Va primero para que no agarre el CNTR ni el Order de los códigos.
    if (/T[L1I]MD|TARGET\s*L[O0]CAL|TARGET\.C[O0]M/.test(T)) return { supplier: 'Target', tracking: 'Dropped off by Target' };
    // Tempes Delivery: igual que Target, no se pone el número (FA-ZN-…): se escribe "Delivered by Tempes Delivery"
    if (/TEMPES|TEMPE5|FA-?ZN-?\d/.test(T) || codes.some(c => /^FA-?ZN-?\d/i.test(c))) return { supplier: 'Tempes', tracking: 'Delivered by Tempes Delivery' };
    const b = fromBarcodes(codes, T);
    if (b) return b;
    if (walmart && !/FEDEX|\bUPS\b|AMAZON|USPS|DHL|GOFO/.test(T)) return { supplier: 'Walmart', tracking: 'delivery by Walmart' };
    const t = fromText(T);
    if (t) return t;
    const sup = supplierByWords(T);
    const guess = codes.find(c => c.length >= 10 && c.length <= 30) || '';
    if (sup) return { supplier: sup, tracking: guess, review: guess ? 'Revisa el tracking' : 'No encontré el tracking' };
    return { supplier: '', tracking: guess, review: 'No reconocí el transportista' };
  }

  // ---------- Nombre del cliente ----------
  // Grupos con las confusiones típicas del OCR. Deben ir separados de letras normales
  // (para que "GEORGE" no cuente como GEO), salvo que les sigan OCEAN/AIR/CORE pegados (Walmart).
  const GROUP_RE = /(?:^|[^A-Z]|[O0]C[E3]A[NM]|A[I1L|]R)(P[B8]M|D[S5]R|[G6][E3][O0]|J[A4]L[E3]X|JLX|F[I1]S|CCC)(?=OCEAN|AIR|CORE|[^A-Z]|$)/i;
  // grupo pegado a otras letras pero seguido de OCEAN/AIR (ej. "Pedro RamosPBMAIR")
  const GROUP_GLUED = /(P[B8]M|D[S5]R|[G6][E3][O0]|J[A4]L[E3]X|JLX|F[I1]S|CCC)(?=[O0]C[E3]A[NM]|A[I1L|]R)/i;
  function normGroup(g) {
    g = g.toUpperCase();
    if (/^(P|F|CCC)/.test(g)) return 'PBM';   // FIS y CCC son de PBM
    if (/^D/.test(g)) return 'DSR';
    if (/^[G6]/.test(g)) return 'GEO';
    return 'JALEX';
  }
  const MODE = '(?:[O0]C[E3]A[NM]|A[I1L|]R)';
  // El OCR mete números o símbolos dentro de los nombres: "J0SE", "Mar1a", "R0DR1GUEZ", "Ma$ias".
  // En una palabra que es casi toda letras, cambia esos caracteres por la letra que parecen.
  const LOOK = { '0': 'o', '1': 'i', '|': 'i', '!': 'i', '5': 's', '$': 's', '8': 'b', '6': 'g', '4': 'a', '@': 'a', '3': 'e', '7': 't', '2': 'z' };
  function fixNameChars(s) {
    return (s || '').replace(/[A-Za-zÀ-ÿ0-9|!$@]+/g, tok => {
      const letters = (tok.match(/[A-Za-zÀ-ÿ]/g) || []).length;
      const odd = tok.length - letters;
      if (!odd || letters < 2 || odd > 2 || odd >= letters) return tok;
      let out = '';
      for (let i = 0; i < tok.length; i++) {
        const ch = tok[i], m = LOOK[ch];
        if (!m) { out += ch; continue; }
        // misma forma (mayúscula/minúscula) que la letra de al lado
        const near = (out.slice(-1).match(/[A-Za-zÀ-ÿ]/) ? out.slice(-1) : '') || (tok.slice(i + 1).match(/[A-Za-zÀ-ÿ]/) || [''])[0];
        out += near && near === near.toLowerCase() ? m : m.toUpperCase();
      }
      return out;
    });
  }
  function cleanName(s) {
    s = fixNameChars(s);
    // quitar OCEAN/AIR pegados al principio o al final (ej. "AIRJuan Perez", "Juan PerezOCEAN")
    s = (s || '').replace(new RegExp('^[\\s\\-_:./]*' + MODE + '+', 'i'), ' ')
      .replace(new RegExp(MODE + '[\\s\\-_:./]*$', 'i'), ' ')
      // separar palabras pegadas tipo "JuanPerez" → "Juan Perez"
      .replace(/([a-zà-ÿ])([A-ZÀ-Þ])/g, '$1 $2');
    s = clean(s.replace(NOISE, ' ').replace(/[^A-Za-zÀ-ÿ' .\-]/g, ' '));
    // quitar letras sueltas de basura al inicio y al final
    s = s.replace(/^([A-Za-z][ .\-]+)+/, '').replace(/([ .\-]+[A-Za-z])+$/, '');
    return clean(s.replace(/^[.\-' ]+|[.\-' ]+$/g, ''));
  }

  // Grupo MS (pertenece a PBM). Solo cuenta si va junto a OCEAN/AIR o al inicio de la línea
  // sin punto (para no confundirlo con "Ms." de señora ni con MS de Mississippi).
  const MS_RE = /(?:^|[^A-Z])(M[S5])\s*(?=[O0]C[E3]A[NM]|A[I1L|]R)|(?:[O0]C[E3]A[NM]|A[I1L|]R)\s*(M[S5])(?![A-Z.])|^(M[S5])(?=\s+[A-Za-z]{3})/i;
  function findMS(lines) {
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (/\b[A-Z]{3,}[ ,]+MS\s+\d{5}/i.test(l)) continue;      // "JACKSON, MS 39201" = dirección
      const m = l.match(MS_RE);
      if (!m) continue;
      const g = m[1] || m[2] || m[3];
      const at = m.index + m[0].toUpperCase().lastIndexOf(g.toUpperCase());
      let name = cleanName(l.slice(at + g.length));
      if (name.length < 3) name = cleanName(l.slice(0, at));
      if (name.length < 3 && lines[i + 1] && !/\d{3,}/.test(lines[i + 1])) name = cleanName(lines[i + 1]);
      return { group: 'PBM', ms: true, name: name.length >= 3 ? name : '', search: name.length >= 3 ? name : '' };
    }
    return null;
  }

  // Junta todos los nombres posibles de la etiqueta, del más probable al menos probable.
  function findName(text) {
    const lines = text.split(/\n/).map(clean).filter(Boolean);
    const ms = findMS(lines);
    if (ms) return Object.assign(ms, { options: ms.name ? [ms.name] : [] });
    const cands = [];
    let group = '';
    const add = n => { if (n && n.length >= 3) cands.push(n); };
    // 1) Línea con el grupo (PBM, DSR, GEO, JALEX/JLX)
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const m = l.match(GROUP_RE) || l.match(GROUP_GLUED);
      if (!m) continue;
      const g = normGroup(m[1]);
      const at = l.toUpperCase().indexOf(m[1].toUpperCase());
      const rest = l.slice(at + m[1].length);
      // Walmart pega todo: PBMOCEANCOREO → CoreONE
      if (/^\s*(OCEAN|AIR)?\s*CORE\s*(O|ONE|0)\b/i.test(rest)) return { group: g, name: 'CoreONE', search: 'CoreONE', options: [] };
      if (!group) group = g;
      // primero: la línea entera sin el grupo ni OCEAN/AIR ("Juan GEO Perez" → "Juan Perez")
      add(cleanName(stripGroups(l)));
      let name = cleanName(rest);
      if (name.length < 3) name = cleanName(l.slice(0, at));                 // nombre antes del grupo
      add(name);
      if (lines[i + 1] && !/\d{3,}/.test(lines[i + 1])) add(cleanName(lines[i + 1])); // en la línea de abajo
    }
    const rest = findNameNoGroup(lines);
    for (const n of rest) add(n);
    // 4) Cualquier línea que parezca "Nombre Apellido" (para dar opciones)
    for (const l of lines) {
      if (/\d{3,}|FROM|SHIP DATE|LLC|INC\b|CORP|SUITE|STE\b|WEIGHT|LBS|TRACK|AMAZON|WALMART|FEDEX|\bUPS\b|USPS|DHL|DELIVER|RETURN|POSTAGE|SERVICE/i.test(l)) continue;
      const n = cleanName(l);
      if (fullNameFrom(n).real >= 2) add(n);
    }
    const uniq = [...new Set(cands)];
    const name = uniq[0] || '';
    return { group, name, search: name, options: uniq };
  }

  function findNameNoGroup(lines) {
    const out = [];
    // 2) Sin grupo: el nombre casi siempre va junto a OCEAN o AIR
    //    (con las confusiones del OCR: 0CEAN, OCEAM, A1R, AlR…). Se ignoran servicios
    //    como "NEXT DAY AIR" o "2DAY AIR" de UPS/FedEx.
    const MODE_RE = /(?:^|[^A-Z])([O0]C[E3]A[NM]|A[I1lL|]R)(?=[^A-Z]|$)/i;
    const SERVICE = /DAY|PRIORITY|EXPRESS|FEDEX|\bUPS\b|SAVER|WAYBILL|FREIGHT|INTL|INTERNATIONAL|AIRPORT|AIRWAY|CARGO/i;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const m = l.match(MODE_RE);
      if (!m || SERVICE.test(l)) continue;
      const at = l.toUpperCase().indexOf(m[1].toUpperCase());
      const after = cleanName(l.slice(at + m[1].length));
      const before = cleanName(l.slice(0, at));
      const [a, b] = after.length >= before.length ? [after, before] : [before, after];
      out.push(a, b);
      if (lines[i + 1] && !/\d{3,}/.test(lines[i + 1])) out.push(cleanName(lines[i + 1]));
    }
    // 3) La línea de nombre arriba de la dirección 10900 NW 146
    const i = lines.findIndex(l => /1[0O]9[0O][0O]|NW\s*14[6G]/i.test(l));
    // FedEx / UPS: la línea después de TO / SHIP TO
    const toIdx = lines.findIndex(x => /^(SHIP\s*)?TO\b/i.test(x));
    if (toIdx >= 0) {
      out.push(cleanName(lines[toIdx].replace(/^(SHIP\s*)?TO\b:?/i, '')));
      if (lines[toIdx + 1] && !/\d{3,}/.test(lines[toIdx + 1])) out.push(cleanName(lines[toIdx + 1]));
    }
    for (let k = i - 1; k >= 0 && k >= i - 3; k--) {
      const l = cleanName(lines[k]);
      if (l.length >= 4 && !/FROM|SHIP DATE|BILL|LLC|INC\b|SUITE|STE\b/i.test(l)) out.push(l);
    }
    return out.filter(n => n && n.length >= 3);
  }

  // De un nombre completo (que el OCR puede leer con errores) escoge UNA sola palabra
  // para buscar en Core Hub. Con una palabra salen más clientes y se elige el correcto en la PC.
  const STOP = /^(OCEAN|AIR|PBM|DSR|GEO|JALEX|JLX|MR|MRS|MS|SR|SRA|DE|DEL|LA|LOS|LAS|Y|THE|TO|ATTN|SHIP|MIAMI|DORAL|FL|NW|SUITE|STE)$/i;
  function nameWords(name) {
    return clean(name || '').split(/[\s.\-]+/).map(w => w.replace(/^'+|'+$/g, ''))
      .filter(w => w.length >= 3 && !STOP.test(w) && /[aeiouáéíóúAEIOUÁÉÍÓÚ]/.test(w));
  }
  function bestWord(name) {
    const ws = nameWords(name);
    if (!ws.length) return '';
    const score = w => {
      let sc = Math.min(w.length, 10);
      if (/[^A-Za-zÀ-ÿ']/.test(w)) sc -= 4;                 // símbolos raros
      if (/[bcdfghjklmnpqrstvwxz]{4,}/i.test(w)) sc -= 4;     // consonantes seguidas = basura del OCR
      if (/([A-Za-z])\1\1/.test(w)) sc -= 3;                  // letras repetidas 3 veces
      if (w.length > 14) sc -= 3;
      return sc;
    };
    // ante empate gana la última palabra (casi siempre el apellido)
    let best = ws[0];
    for (const w of ws) if (score(w) >= score(best)) best = w;
    return best;
  }

  // ¿El OCR leyó bien el nombre completo? Solo si todas las palabras se ven limpias.
  function nameLooksGood(name) {
    const ws = clean(name || '').split(/\s+/).filter(Boolean);
    if (ws.length < 2 || ws.length > 5) return false;
    return ws.every(w => /^[A-Za-zÀ-ÿ'.\-]{2,14}$/.test(w)
      && (w.length <= 3 || /[aeiouyáéíóúAEIOUYÁÉÍÓÚ]/.test(w))
      && !/[bcdfghjklmnpqrstvwxz]{4,}/i.test(w)
      && !/([A-Za-z])\1\1/.test(w)
      && !/[a-z][A-Z]/.test(w));                         // mayúsculas en medio = basura
  }


  // ---------- Clientes de ORION SERVICES (grupo GEO) ----------
  // Si la etiqueta trae uno de estos nombres, en Core Hub se escribe "Orion Services".
  const ORION_CLIENT = 'Orion Services';
  const ORION_NAMES = [
    'Ruel Simon', 'Aseef Balmacoon', 'Patrice Sudarsan', 'Rehanna Alli', 'Fizal Jameer',
    'Paul Roopnarine', 'Imran Mohamed', 'Mark Singh', 'Shakeem Huzifah', 'Mary Dublin',
    'Sahadeo Raghunanan', 'R M Lindore', 'Fawwaz Mohamed', 'Beshkumar Sudarsan'
  ];
  function lev(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  // OCR → letras: 0→O, 1→I, 5→S, 8→B…
  const ocrLetters = s => s.toUpperCase().replace(/0/g, 'O').replace(/[1|!]/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B').replace(/[^A-Z\s]/g, ' ');
  const near = (w, t) => w === t || (t.length >= 4 && Math.abs(w.length - t.length) <= 2 && lev(w, t) <= (t.length >= 7 ? 2 : 1));
  function findOrion(text) {
    for (const raw of text.split(/\n/)) {
      const line = ocrLetters(raw);
      const words = line.split(/\s+/).filter(Boolean);
      const glued = line.replace(/\s+/g, '');
      for (const full of ORION_NAMES) {
        const parts = full.toUpperCase().split(' ');
        const last = parts[parts.length - 1], first = parts[0];
        if (parts.length === 3) {                     // R. M. Lindore: basta el apellido
          if (words.some(w => near(w, last))) return full;
          continue;
        }
        const li = words.findIndex(w => near(w, last));
        if (li >= 0 && words.some((w, k) => k !== li && near(w, first))) return full;
        // nombre pegado: "RUELSIMON", "AIRRUELSIMON"
        if (glued.length >= 8) {
          const target = first + last;
          for (let k = 0; k + target.length - 1 <= glued.length; k++)
            if (lev(glued.substr(k, target.length), target) <= (target.length >= 12 ? 1 : 0)) return full;
        }
      }
    }
    return '';
  }

  // ---------- Nombre + apellido limpios ----------
  // Del texto leído saca solo las palabras que parecen nombre o apellido y descarta
  // la basura (OCEAN, AIR, grupo, letras sueltas, CORE, palabras ilegibles…).
  // Devuelve el tramo seguido más largo de palabras buenas: "Juan Perez", "Maria De La Cruz".
  const JUNK = new RegExp('^(OCEAN|OCEAM|0CEAN|AIR|A1R|PBM|DSR|GEO|JALEX|JLX|CORE|COREO|COREONE|ONE|MR|MRS|MS|SR|SRA|TO|ATTN|SHIP|DELIVER|' +
    'MIAMI|DORAL|MEDLEY|HIALEAH|FLORIDA|FL|NW|SW|NE|SE|SUITE|STE|APT|UNIT|LLC|INC|CORP|USA|US|BOX|PO|RECIPIENT|NAME|CUSTOMER|CLIENTE|' +
    'STREET|AVE|AVENUE|BLVD|ROAD|RD|DR|DRIVE|LN|LANE|CT|HWY|TERRACE|UNITED|STATES|FROM|SENDER|RETURN|REF|INV|DEPT|PKG|PACKAGE|' +
    'WEIGHT|LBS|LB|KG|DATE|SHIPPED|AMAZON|WALMART|FEDEX|UPS|USPS|DHL|GOFO|ONTRAC|LASERSHIP|SWIFT|UNIUNI|SPEEDX|VEHO|GROUND|HOME|DELIVERY|' +
    'PRIORITY|MAIL|EXPRESS|STANDARD|TRACKING|NUMBER|ROUTE|ZONE|SORT|CODE|ORDER|CYCLE|SMARTPOST|PRIME|LOGISTICS|SERVICES|SERVICE|' +
    'WAREHOUSE|CARGO|HUB|LABEL|TRK|MPS|BILL|SENDER|PHONE|TEL|AMBIENT|TRIP)$', 'i');
  const PARTICLE = /^(DE|DEL|LA|LAS|LOS|DA|DO|DOS|DI|VAN|VON|Y|E|MC|MAC|SAN|ST|[A-Z])$/i;
  // (las partículas y las iniciales se quedan solo entre dos palabras buenas y no cuentan como nombre)
  function goodNameWord(w) {
    if (JUNK.test(w)) return false;
    if (!/^[A-Za-zÀ-ÿ'\-]{2,15}$/.test(w)) return false;
    if (w.replace(/['\-]/g, '').length < 2) return false;
    if (!/[aeiouyáéíóúAEIOUYÁÉÍÓÚ]/.test(w)) return false;            // sin vocales = basura
    if (/[bcdfghjklmnpqrstvwxz]{4,}/i.test(w)) return false;           // 4 consonantes seguidas
    if (/([A-Za-z])\1\1/.test(w)) return false;                        // misma letra 3 veces
    if (/[a-z][A-Z]/.test(w.replace(/^(Mc|Mac|O')/, ''))) return false; // mayúsculas en medio
    if (w.length === 2 && !/^(AL|EL|LI|LU|WU|NG|YU|JO|BO|ED|AN|OH|OK|LE)$/i.test(w)) return false;
    return true;
  }
  // ---------- Quitar el grupo del nombre ----------
  // El grupo (PBM, DSR, GEO, JALEX/JLX, MS) y OCEAN/AIR a veces vienen dentro del nombre:
  // "Avinash Harpal PBM", "Juan GEO Perez", "PBMAIR Juan Perez", "HarpalPBM".
  // El grupo se detecta aparte; al nombre del cliente solo le queda nombre y apellido.
  const G_ALL = 'P[B8]M|D[S5]R|[G6][E3][O0]|J[A4]L[E3]X|JLX|F[I1]S|CCC|FT|M[S5]';
  const G_SAFE = 'P[B8]M|D[S5]R|J[A4]L[E3]X|JLX|CCC';      // ningún nombre real empieza así
  const M_ANY = '(?:[O0]C[E3]A[NM]|A[I1L|]R)';
  const TOKEN_JUNK = new RegExp('^(?:' + G_ALL + '|' + M_ANY + '|CORE[O0]?|COREONE)+$', 'i');
  function stripGroups(name) {
    if (!name) return '';
    const out = [];
    for (let w of String(name).split(/\s+/)) {
      if (!w) continue;
      const bare = w.replace(/[^A-Za-z0-9|]/g, '');
      if (bare && TOKEN_JUNK.test(bare)) continue;                            // "PBM", "GEO", "AIR", "PBMAIR"
      // pegado al principio: "PBMAvinash", "PBMAIRJuan", "GEOAIRPerez" (GEO solo si le sigue OCEAN/AIR, por "George")
      w = w.replace(new RegExp('^(?:(?:' + G_SAFE + ')' + M_ANY + '?|(?:' + G_ALL + ')' + M_ANY + ')(?=[A-Za-zÀ-ÿ]{3})', 'i'), '');
      // pegado al final: "HarpalPBM", "PerezAIRGEO", "PEREZGEO"
      w = w.replace(new RegExp('(?<=[A-Za-zÀ-ÿ]{3})' + M_ANY + '?(?:' + G_ALL.replace('|M[S5]', '') + ')' + M_ANY + '?$', 'i'), '');
      if (w) out.push(w);
    }
    return clean(out.join(' '));
  }

  // ---------- El grupo leído con errores del OCR ----------
  // El OCR a veces lee el grupo un poco mal ("CEO", "GFO", "OSR", "DSK", "PBN", "ILX"), con guion
  // ("Juan GEO-Perez") o con las letras separadas ("G E O"). Antes de buscar el nombre se deja
  // escrito bien ("GEO", "DSR"…) y suelto, así se quita del nombre y se sabe el grupo.
  // Solo se acepta un cambio por letras que se parecen (para no tocar nombres como "Leo" o "Rex").
  const LOOKS = {
    P: 'PFR', B: 'B8ER3', M: 'MNHW', D: 'DO0B', S: 'S5$', R: 'RKPB', G: 'GC6OQ', E: 'EF3B', O: 'O0QDCU',
    J: 'JI1LT|', L: 'LI1|', X: 'XKY', F: 'FEP', I: 'I1LT|', C: 'CGO('
  };
  const USUAL = { O: '0', B: '8', S: '5$', G: '6', E: '3', I: '1|', L: '1|' };
  const GROUP_CODES = ['PBM', 'DSR', 'GEO', 'JLX', 'FIS', 'CCC'];
  const NOT_GROUP = /^(LEO|REX|DEO|FEO|GEE|SEO|BEO|CEE|FIX|DIS|PER|DOR|DOS|SON|DEL|RIO|GOO|ROS|BOO|OCC|EIS|DIX|JIM|LIX)$/i;
  function fuzzyGroup(tok) {
    const t = tok.toUpperCase();
    if (t.length !== 3 || NOT_GROUP.test(t)) return '';
    for (const code of GROUP_CODES) {
      let off = 0, ok = true;
      for (let k = 0; k < 3 && ok; k++) {
        if (t[k] === code[k]) continue;
        if (USUAL[code[k]] && USUAL[code[k]].includes(t[k])) continue;   // 0→O, 5→S, 8→B… no cuentan
        if (LOOKS[code[k]] && LOOKS[code[k]].includes(t[k])) off++; else ok = false;
      }
      if (ok && off <= 1) return code;
    }
    return '';
  }
  const GRP_WORD = 'P[B8]M|D[S5]R|[G6][E3][O0]|J[A4]L[E3]X|JLX|F[I1]S|CCC';
  function fixGroupTokens(text) {
    return String(text || '').split('\n').map(line => {
      // letras separadas: "G E O", "D S R", "P B M"
      line = line.replace(/(^|[^A-Za-z])([GgDdPpJj6])[ .]([EeSsBbLl35])[ .]([OoRrMmXx0])(?![A-Za-z])/g, (m, a, x, y, z) => {
        const g = fuzzyGroup(x + y + z); return g ? a + g : m;
      });
      // pegado con guion o barra: "GEO-Perez", "Juan-GEO-Perez", "Perez/DSR"
      line = line.replace(new RegExp('(^|[^A-Za-z])(' + GRP_WORD + ')[\\-/_](?=[A-Za-z])', 'gi'), '$1$2 ')
        .replace(new RegExp('([A-Za-z])[\\-/_](' + GRP_WORD + ')(?![A-Za-z])', 'gi'), '$1 $2');
      // palabra suelta de 3 letras que es el grupo leído con un error
      line = line.replace(/(^|[^A-Za-z0-9$|(])([A-Za-z0-9$|(]{3})(?![A-Za-z0-9])/g, (m, a, tok) => {
        if (!/[A-Za-z]/.test(tok) || /^\d+$/.test(tok)) return m;
        // solo palabras en mayúsculas (como vienen los grupos en la etiqueta)
        if (/[a-z]/.test(tok)) return m;
        const g = fuzzyGroup(tok); return g ? a + g : m;
      });
      return line;
    }).join('\n');
  }

  function fullNameFrom(name) {
    // una inicial con punto ("Jose A. Rodriguez") se queda dentro del nombre
    // el grupo en medio del nombre se salta (no parte el nombre en dos)
    const ws = clean(stripGroups(name).replace(/\b([A-Za-z])\./g, '$1§').replace(/[.,]/g, ' '))
      .split(/\s+/).filter(Boolean).map(w => /^[A-Za-z]§$/.test(w) ? w.charAt(0).toUpperCase() : w.replace(/§/g, ''));
    let best = [], cur = [];
    const flush = () => {
      while (cur.length && PARTICLE.test(cur[cur.length - 1])) cur.pop(); // no terminar en "De"
      const real = cur.filter(w => !PARTICLE.test(w)).length;
      const bestReal = best.filter(w => !PARTICLE.test(w)).length;
      if (real > bestReal) best = cur.slice();
      cur = [];
    };
    for (const w of ws) {
      if (PARTICLE.test(w)) { if (cur.length) cur.push(w); continue; }  // "De La" solo dentro del nombre
      if (goodNameWord(w)) cur.push(w); else flush();
    }
    flush();
    // máximo 4 palabras reales (nombre, segundo nombre, dos apellidos)
    let real = 0; const out = [];
    for (const w of best) { if (!PARTICLE.test(w) && ++real > 4) break; out.push(w); }
    while (out.length && PARTICLE.test(out[out.length - 1])) out.pop();
    const cap = w => PARTICLE.test(w) ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
      : w.split(/(['\-])/).map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join('');
    return { words: out.map(cap), real: Math.min(real, 4) };
  }

  // ---------- Clientes conocidos ----------
  // Lista de clientes que la app ya vio (o que el usuario pegó). Si el texto de la etiqueta
  // se parece a uno de ellos, aunque el OCR lea letras mal, se usa el nombre bien escrito.
  const plain = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  // Con miles de clientes no se puede comparar cada nombre con cada palabra de la etiqueta
  // (en el iPhone tardaría segundos). Se arma un índice una sola vez: palabra → clientes,
  // y solo se revisan a fondo los clientes que tienen alguna palabra parecida en la etiqueta.
  let kIndex = null;
  const IDX_SKIP = /^(PBM|DSR|GEO|JALEX|JLX|MS|BB|PRK|LED|ECC|LBA|ZIN|OCEAN|AIR|CORE|COREONE|NV|LLC|INC)$/;
  function buildIndex(known) {
    const names = [], byTok = new Map();
    for (const raw of known) {
      const full = stripGroups(raw);
      // sin códigos de grupo/agente (GEO, BB, PRK…) ni OCEAN/AIR: solo nombre y apellido
      const toks = ocrLetters(plain(full)).split(/\s+/).filter(t => t.length >= 2 && !IDX_SKIP.test(t));
      if (toks.length < 2) continue;
      const i = names.push({ full, toks }) - 1;
      for (const t of new Set(toks)) { if (!byTok.has(t)) byTok.set(t, []); byTok.get(t).push(i); }
    }
    const byLen = new Map();               // largo → palabras de clientes con ese largo
    for (const t of byTok.keys()) { if (!byLen.has(t.length)) byLen.set(t.length, []); byLen.get(t.length).push(t); }
    return { src: known, len: known.length, names, byTok, byLen, memo: new Map() };
  }
  // palabras de clientes parecidas a una palabra leída (con los mismos límites que near())
  function similarToks(w, X) {
    let r = X.memo.get(w);
    if (r) return r;
    r = [];
    if (X.byTok.has(w)) r.push(w);
    if (w.length >= 2) {
      for (let L = Math.max(4, w.length - 2); L <= w.length + 2; L++) {
        const tol = L >= 7 ? 2 : 1;
        if (Math.abs(L - w.length) > tol) continue;
        for (const t of X.byLen.get(L) || []) if (t !== w && lev(w, t) <= tol) r.push(t);
      }
    }
    if (X.memo.size > 5000) X.memo.clear();
    X.memo.set(w, r);
    return r;
  }
  // un índice por lista (clientes conocidos y nombres aprendidos), para no rehacerlo en cada lectura
  const kIdx = new WeakMap();
  function getIndex(known) {
    let x = kIdx.get(known);
    if (!x || x.len !== known.length) { x = buildIndex(known); kIdx.set(known, x); }
    return x;
  }
  // ---------- Nombres pegados ----------
  // "CINDYAKHELLAWAN" → "CINDYA KHELLAWAN", "PBMAIRJUANPEREZ" → "PBM AIR JUAN PEREZ".
  // Se parte la palabra en nombres y apellidos que existen en la lista de clientes de Core Hub
  // (y los códigos de grupo / OCEAN / AIR que vienen pegados). Gana la forma con menos pedazos.
  const GLUE_NOISE = /^(PBM|DSR|GEO|JALEX|JLX|MS|FIS|CCC|OCEAN|AIR|CORE|COREO|COREONE|SHIPTO)$/;
  function segmentWord(w, X) {
    const n = w.length;
    if (n < 6 || X.byTok.has(w)) return null;
    const best = new Array(n + 1).fill(null);
    best[0] = { cost: 0, real: 0, parts: [] };
    for (let i = 0; i < n; i++) {
      if (!best[i]) continue;
      for (let j = i + 2; j <= Math.min(n, i + 16); j++) {
        const piece = w.slice(i, j);
        const noise = GLUE_NOISE.test(piece), tok = piece.length >= 3 && X.byTok.has(piece);
        if (!noise && !tok) continue;
        const c = { cost: best[i].cost + 1, real: best[i].real + (tok && !noise ? 1 : 0), parts: best[i].parts.concat(piece) };
        if (!best[j] || c.cost < best[j].cost || (c.cost === best[j].cost && c.real > best[j].real)) best[j] = c;
      }
    }
    const r = best[n];
    return r && r.real >= 1 && r.parts.length >= 2 ? r.parts : null;
  }
  function splitGlued(text, known) {
    if (!known || !known.length || !text) return text;
    const X = getIndex(known);
    return text.split(/\n/).map(line => line.replace(/[A-Za-zÀ-ÿ0-9|!]{6,}/g, word => {
      const w = ocrLetters(plain(word));
      if (/\s/.test(w)) return word;          // trae números de verdad: no es un nombre
      const parts = segmentWord(w, X);
      return parts ? parts.join(' ') : word;
    })).join('\n');
  }

  function matchKnown(text, known) {
    if (!known || !known.length || !text) return [];
    const X = getIndex(known);
    const raw = text.split(/\n/).map(l => ocrLetters(plain(fixNameChars(l)))).filter(l => l.trim());
    // también dos líneas juntas, por si el nombre quedó partido
    const lines = raw.concat(raw.slice(0, -1).map((l, i) => l + ' ' + raw[i + 1]));
    // 1) clientes con al menos una palabra parecida en la etiqueta
    const hits = new Map();
    const words = new Set(raw.join(' ').split(/\s+/).filter(w => w.length >= 2));
    for (const w of words) for (const t of similarToks(w, X)) for (const i of X.byTok.get(t)) hits.set(i, (hits.get(i) || 0) + 1);
    // palabras largas (nombres pegados): cuenta cada nombre/apellido de la lista que esté dentro
    for (const w of words) {
      if (w.length < 8) continue;
      const inside = new Set();
      for (let a = 0; a < w.length; a++) for (let b = a + 4; b <= Math.min(w.length, a + 16); b++) {
        const piece = w.slice(a, b);
        if (X.byTok.has(piece)) inside.add(piece);
      }
      for (const t of inside) for (const i of X.byTok.get(t)) hits.set(i, (hits.get(i) || 0) + 1);
    }
    // los que tienen 2+ palabras primero; si hay pocos, también los de 1 (por nombres pegados)
    let cand = [...hits].filter(([, n]) => n >= 2).map(([i]) => i);
    if (cand.length < 400) cand = cand.concat([...hits].filter(([, n]) => n === 1).map(([i]) => i).slice(0, 400 - cand.length));
    // 2) revisión a fondo, igual que antes, solo con esos
    const res = [];
    for (const i of cand) {
      const { full, toks } = X.names[i];
      let best = null;
      for (const line of lines) {
        const ws = line.split(/\s+/).filter(Boolean);
        let hit = 0, dist = 0;
        const used = new Set();
        for (const t of toks) {
          let bk = -1, bd = 99;
          ws.forEach((w, k) => {
            if (used.has(k)) return;
            if (near(w, t) || (t.length <= 3 && w === t)) { const d = lev(w, t); if (d < bd) { bd = d; bk = k; } }
          });
          if (bk >= 0) { used.add(bk); hit++; dist += bd; }
        }
        // nombre pegado: "JUANPEREZ", "PBMAIRJUANPEREZ"
        // en los dos órdenes: en Core Hub muchos nombres están al revés que en la etiqueta
        if (hit < 2) {
          const glued = line.replace(/\s+/g, '');
          for (const target of [toks.join(''), toks.slice().reverse().join('')]) {
            if (target.length < 8 || glued.length < target.length) continue;
            // filtro rápido: algún pedazo del nombre tiene que estar tal cual
            if (!glued.includes(target.slice(0, 3)) && !glued.includes(target.slice(-3)) && !glued.includes(target.slice(3, 6))) continue;
            const tol = target.length >= 12 ? 2 : 1;
            for (let k = 0; k + target.length <= glued.length; k++) {
              const d = lev(glued.substr(k, target.length), target);
              if (d <= tol) { hit = toks.length; dist = d + 1; break; }
            }
            if (hit >= 2) break;
          }
        }
        if (hit >= 2 && (!best || hit > best.hit || (hit === best.hit && dist < best.dist))) best = { hit, dist };
      }
      if (best) res.push({ name: full, hit: best.hit, all: best.hit === toks.length, dist: best.dist });
    }
    // con nombres repetidos en la lista, quedarse con uno
    const seenN = new Set();
    res.sort((a, b) => (b.all - a.all) || (b.hit - a.hit) || (a.dist - b.dist));
    return res.filter(r => { const k = r.name.toLowerCase(); if (seenN.has(k)) return false; seenN.add(k); return true; });
  }

  function parseLabel(codes, text, opts) {
    codes = [...new Set((codes || []).map(c => String(c).trim()).filter(Boolean))];
    text = text || '';
    opts = opts || {};
    const tr = findTracking(codes, text);
    // con la lista de clientes, los nombres pegados se separan antes de buscar el nombre
    // el grupo leído con errores ("CEO", "G E O", "GEO-Perez") se deja bien escrito antes de buscar el nombre
    const gText = fixGroupTokens(text);
    const nameText = opts.known && opts.known.length ? splitGlued(gText, opts.known) : gText;
    const nm = findName(nameText);
    // Todas las opciones de nombre que parecen "Nombre Apellido", limpias
    const options = [];
    for (const o of nm.options || []) {
      const fn = fullNameFrom(o);
      if (fn.real >= 2) { const s = fn.words.join(' '); if (!options.includes(s)) options.push(s); }
    }
    // Si se reconoce nombre + apellido se manda solo eso (sin basura alrededor);
    // si no, una sola palabra para elegir el cliente en la PC.
    let unsure = false, knownHit = false;
    if (nm.search && nm.search !== 'CoreONE') {
      if (options.length) { nm.search = options[0]; nm.name = nm.search; }
      else { nm.search = bestWord(nm.search) || nm.search; unsure = true; }
    }
    // lo que se leyó en la etiqueta, antes de corregirlo con las listas (para aprender las correcciones)
    const readName = unsure ? '' : stripGroups(nm.search || '');
    // Corrección aprendida (base de datos compartida): "en la etiqueta se lee así → en Core Hub es este cliente".
    // opts.aliases = [{ l: nombre como sale en la etiqueta, n: cliente en Core Hub, g: grupo }]
    let aliasHit = null;
    if (opts.aliases && opts.aliases.length && nm.search !== 'CoreONE') {
      if (!opts.aliases._labels) Object.defineProperty(opts.aliases, '_labels', { value: opts.aliases.map(a => a.l) });
      const am = matchKnown(nameText, opts.aliases._labels);
      if (am.length && am[0].all && (!am[1] || !am[1].all || am[1].dist > am[0].dist)) aliasHit = opts.aliases.find(a => a.l === am[0].name) || null;
    }
    // Cliente conocido: gana si coincide claramente
    const kn = nm.search === 'CoreONE' || aliasHit ? [] : matchKnown(nameText, opts.known);
    if (aliasHit) {
      nm.search = aliasHit.n; nm.name = aliasHit.n; unsure = false; knownHit = true;
      if (aliasHit.g) nm.group = aliasHit.g;
    }
    if (kn.length) {
      const top = kn[0], second = kn[1];
      const clear = top.all && (!second || !second.all || second.dist > top.dist);
      for (const k of kn.slice(0, 3).reverse()) {
        const i = options.indexOf(k.name); if (i >= 0) options.splice(i, 1);
        options.unshift(k.name);
      }
      if (clear) {
        nm.search = top.name; nm.name = top.name; unsure = false; knownHit = true;
        // el grupo del cliente en Core Hub (según su agente) manda sobre lo leído en la etiqueta
        const kg = opts.groups && opts.groups[top.name.toLowerCase()];
        if (kg) nm.group = kg;
      }
    }
    if (!nm.group && nm.search) {
      // el grupo puede venir en otra línea aunque el nombre salga de la lista
      const g = gText.match(GROUP_RE) || gText.match(GROUP_GLUED)
        // pegado al nombre sin espacio: "DSRJUAN PEREZ", "JUAN PEREZDSR"
        || gText.match(/(?:^|[^A-Z])(P[B8]M|D[S5]R|J[A4]L[E3]X|JLX)(?=[A-Z]{3})/i)
        || gText.match(/(?<=[A-Z]{3})(P[B8]M|D[S5]R|[G6][E3][O0]|J[A4]L[E3]X|JLX)(?![A-Z])/i);
      if (g) nm.group = normGroup(g[1]);
    }
    const notes = [];
    // En Core Hub muchos nombres están al revés ("Carlos Choice" → "Choice Carlos"), en todos los grupos.
    // Se pasa el primer nombre al final; el orden de la etiqueta queda como opción.
    // Si salió de la lista de clientes conocidos, ya está escrito como en el sistema y no se toca.
    if (!knownHit && !unsure && nm.search && nm.search.split(' ').length >= 2) {
      const ws = nm.search.split(' ');
      const flipped = ws.slice(1).concat(ws[0]).join(' ');
      const oi = options.indexOf(nm.search); if (oi >= 0) options.splice(oi, 1);
      options.unshift(nm.search);
      nm.search = flipped; nm.name = flipped;
    }
    if (tr.review) notes.push(tr.review);
    if (!nm.search && !nm.ms) notes.push('No encontré el nombre del cliente');
    // FIS (Fernandes Industrial Services NV, de PBM): la descripción no es la de siempre,
    // hay que escribirla a mano. CCC también es de PBM (descripción normal).
    // FT (Future Trading Impex NV, "Future", de PBM): igual que FIS, descripción a mano.
    const isFIS = /(?:^|[^A-Z]|[O0]C[E3]A[NM]|A[I1L|]R)F[I1]S(?=[O0]C[E3]A[NM]|A[I1L|]R|[^A-Z]|$)/i.test(text) || /FERNANDES\s+INDUSTRIAL/i.test(text);
    // "FT" solo cuenta como palabra suelta o pegada a OCEAN/AIR; no "10 FT" ni "FT LAUDERDALE/MYERS…"
    const isFT = /(?:^|[^A-Z0-9]|[O0]C[E3]A[NM]|A[I1L|]R)FT(?=[O0]C[E3]A[NM]|A[I1L|]R|[^A-Z]|$)(?![\s.]*(?:LAUDERDALE|MYERS|PIERCE|WORTH|LEE|WALTON|COLLINS|WAYNE))/i.test(text.replace(/\d\s*FT\b/gi, ' ')) || /FUTURE\s+TRADING/i.test(text);
    const fis = isFIS || isFT;
    const fisTag = isFIS ? 'FIS' : isFT ? 'FT' : '';
    if (fis) { nm.group = 'PBM'; notes.push('Paquete ' + fisTag + ': escribe la descripción del paquete'); }
    else if (!nm.group && /(?:^|[^A-Z])CCC(?=[^A-Z]|$|AIR|OCEAN)/i.test(text)) nm.group = 'PBM';
    // Clientes de Orion Services → se busca "Orion Services" (grupo GEO)
    const orion = findOrion(text);
    if (orion) {
      nm.search = ORION_CLIENT; nm.name = ORION_CLIENT; nm.group = 'GEO'; nm.ms = false; unsure = false;
      notes.push(orion + ' es de ' + ORION_CLIENT);
    }
    // Grupo MS: si no hay nombre, o si en Core Hub no aparece, el cliente es Steffie Mando
    if (nm.ms && !nm.search) { nm.search = MS_CLIENT; nm.name = MS_CLIENT; unsure = false; }
    if (nm.ms) notes.push('Grupo MS (PBM): si el cliente no sale en Core Hub, se usa ' + MS_CLIENT);
    if (unsure) notes.push('El nombre no se leyó claro: se busca una sola palabra, elige el cliente en la PC');
    // Al nombre que se manda a la PC nunca le queda el grupo ni OCEAN/AIR pegado
    if (nm.search && !/^(CoreONE|Orion Services|Steffie Mando)$/.test(nm.search)) {
      const fixed = stripGroups(nm.search);
      if (fixed) { if (nm.name === nm.search) nm.name = fixed; nm.search = fixed; }
    }
    for (let i = 0; i < options.length; i++) options[i] = stripGroups(options[i]);
    // otros códigos que podrían ser el tracking, para elegir con un toque
    const candidates = codes.filter(c => c !== tr.tracking && c.length >= 8 && c.length <= 40);
    return {
      supplier: tr.supplier, supplierId: SUPPLIERS[tr.supplier] || null,
      tracking: tr.tracking, trkBad: !!tr.badCheck, name: nm.name, search: nm.search, group: nm.group, readName, learned: !!aliasHit,
      fis, fisTag, msGroup: !!nm.ms, fallbackClient: nm.ms ? MS_CLIENT : '',
      needsReview: notes.length > 0, notes, codes, candidates,
      nameWords: unsure ? nameWords(nm.name) : [], nameUnsure: unsure,
      nameOptions: [...new Set(options)].filter(o => o && o !== nm.search).slice(0, 4), knownHit,
      // qué tan bien se leyó el nombre (para escoger entre dos lecturas)
      nameScore: knownHit ? 3 : (!nm.search ? 0 : unsure ? 1 : nameLooksGood(nm.search) ? 2.5 : 2)
    };
  }

  root.CLS = { MS_CLIENT, parseLabel, trkCheck, SUPPLIERS, bestWord, nameWords, nameLooksGood, fullNameFrom, matchKnown, fixNameChars, stripGroups };
  if (typeof module !== 'undefined') module.exports = root.CLS;
})(typeof window !== 'undefined' ? window : globalThis);
