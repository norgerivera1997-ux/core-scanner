// Core Logistic Scanner – reglas para leer etiquetas.
// Entrada: lista de códigos de barras leídos + texto OCR de la etiqueta.
// Salida: { supplier, supplierId, tracking, name, search, group, needsReview, notes, candidates }
(function (root) {
  const SUPPLIERS = {
    'Amazon.com': 9, 'Fedex': 12, 'DHL': 40, 'Walmart': 488, 'Gofo Express': 887,
    'Lasership': 85, 'SwiftX': 1003, 'Ups': 33, 'USPS': 32, 'UniUni': 594,
    'SpeedX': 522, 'Veho': 521, 'ONTRAC': 7181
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
  const D = '[0-9OQDILSBZG|! ]'; // un "dígito" tal como lo puede leer el OCR

  // ---------- 1) Códigos de barras (lo más confiable) ----------
  function fromBarcodes(codes, T) {
    // quitar separadores invisibles de PDF417 / MaxiCode
    const C = codes.map(c => c.toUpperCase().replace(/[\s\x00-\x1f]/g, ''));
    const find = re => { for (const c of C) { const m = c.match(re); if (m) return m[1] || m[0]; } return null; };
    let t;
    if ((t = find(/TBA\d{9,14}/))) return { supplier: 'Amazon.com', tracking: t };
    if ((t = find(/GFUS\d{10,20}/))) return { supplier: 'Gofo Express', tracking: t };
    if ((t = find(/1Z[A-Z0-9]{16}/))) return { supplier: 'Ups', tracking: t };
    if ((t = find(/1LS[A-Z0-9]{10,20}/))) return { supplier: 'Lasership', tracking: t };
    if ((t = find(/^UUS[A-Z0-9]{10,20}$/))) return { supplier: 'UniUni', tracking: t };
    if ((t = find(/^D\d{14}$/))) return { supplier: /LASERSHIP/.test(T) ? 'Lasership' : 'ONTRAC', tracking: t };
    // FedEx: código largo (22 que empieza con 96, o 32-34 dígitos) → los últimos 12
    if ((t = find(/^(?:96\d{20}|\d{32,34})$/))) {
      // si el TRK# del texto está dentro del código largo, ese es el bueno
      const tx = T.replace(/[ \t]+/g, ' ').match(new RegExp('TRK\\W{0,3}(' + D + '{12,18})'));
      const trk = tx ? digits(tx[1]).replace(/\D/g, '').slice(0, 12) : '';
      if (trk.length === 12 && t.includes(trk)) return { supplier: 'Fedex', tracking: trk };
      const twelve = C.find(c => /^\d{12}$/.test(c) && t.includes(c));
      if (twelve) return { supplier: 'Fedex', tracking: twelve };
      if (t.startsWith('96')) return { supplier: 'Fedex', tracking: t.slice(-12) };
      return { supplier: 'Fedex', tracking: t.slice(-12), review: 'Revisa que el tracking sea el TRK#' };
    }
    // USPS: 420 + zip (+4) + número que empieza con 9, o el número solo
    if ((t = find(/^420\d{5}(?:\d{4})?(9[1-5]\d{18,24})$/))) return { supplier: 'USPS', tracking: t };
    if ((t = find(/^(9[2-5]\d{20,24})$/))) return { supplier: 'USPS', tracking: t };
    // DHL: el Waybill es un código de 10 dígitos
    if (/DHL|WAYBILL/.test(T) && (t = find(/^\d{10}$/))) return { supplier: 'DHL', tracking: t };
    // FedEx: 12 dígitos sueltos si la etiqueta dice FedEx
    if (/FEDEX|FED EX|TRK/.test(T) && (t = find(/^\d{12}$/))) return { supplier: 'Fedex', tracking: t };
    // Swift: el que empieza con S (por confirmar)
    if (/SWIFT/.test(T) && (t = find(/^S[A-Z0-9]{8,30}$/))) return { supplier: 'SwiftX', tracking: t, review: 'Revisa el tracking de SwiftX' };
    return null;
  }

  // ---------- 2) Texto de la etiqueta (OCR) ----------
  function fromText(T) {
    const S = T.replace(/[ \t]+/g, ' ');
    let m;
    if ((m = S.match(new RegExp('T[B8]A(' + D + '{9,16})')))) {
      const n = digits(m[1]).replace(/\D.*$/, '');
      if (n.length >= 9) return { supplier: 'Amazon.com', tracking: 'TBA' + n.slice(0, 12), review: 'Tracking leído del texto, revísalo' };
    }
    if ((m = S.match(new RegExp('[G6]FU[S5](' + D + '{10,22})')))) {
      const n = digits(m[1]).replace(/\D.*$/, '');
      if (n.length >= 10) return { supplier: 'Gofo Express', tracking: 'GFUS' + n, review: 'Tracking leído del texto, revísalo' };
    }
    if ((m = S.match(/\b1Z ?([A-Z0-9 ]{16,22})/))) {
      const n = m[1].replace(/\s/g, '').slice(0, 16);
      if (n.length === 16) return { supplier: 'Ups', tracking: '1Z' + n, review: 'Tracking leído del texto, revísalo' };
    }
    if (/DHL|WAYBILL/.test(S)) {
      if ((m = S.match(new RegExp('WAYB[I1L]LL[^0-9OQDILSBZG]{0,6}(' + D + '{10,16})')))) {
        const n = digits(m[1]).replace(/\D/g, '');
        if (n.length >= 10) return { supplier: 'DHL', tracking: n.slice(0, 10), review: 'Waybill leído del texto, revísalo' };
      }
      return { supplier: 'DHL', tracking: '', review: 'No encontré el Waybill' };
    }
    if ((m = S.match(new RegExp('TRK\\W{0,3}(' + D + '{12,18})')))) {
      const n = digits(m[1]).replace(/\D/g, '');
      if (n.length >= 12) return { supplier: 'Fedex', tracking: n.slice(0, 12), review: 'Tracking leído del texto, revísalo' };
    }
    if ((m = S.match(new RegExp('\\b1L[S5](' + D + '{8,20})')))) {
      return { supplier: 'Lasership', tracking: '1LS' + digits(m[1]), review: 'Tracking leído del texto, revísalo' };
    }
    if ((m = S.match(new RegExp('USPS[^\\n]{0,25}?(9[1-5]' + D + '{18,30})')))) {
      const n = digits(m[1]).replace(/\D/g, '');
      if (n.length >= 20) return { supplier: 'USPS', tracking: n.slice(0, 22), review: 'Tracking leído del texto, revísalo' };
    }
    return null;
  }

  // ---------- 3) Solo el nombre del transportista ----------
  function supplierByWords(T) {
    if (/AMAZON|PRIME/.test(T)) return 'Amazon.com';
    if (/FEDEX|FED EX/.test(T)) return 'Fedex';
    if (/\bUPS\b|UNITED PARCEL/.test(T)) return 'Ups';
    if (/USPS|POSTAL SERVICE|PRIORITY MAIL|GROUND ADVANTAGE/.test(T)) return 'USPS';
    if (/\bDHL\b/.test(T)) return 'DHL';
    if (/GOFO/.test(T)) return 'Gofo Express';
    if (/LASERSHIP/.test(T)) return 'Lasership';
    if (/ONTRAC/.test(T)) return 'ONTRAC';
    if (/SWIFT/.test(T)) return 'SwiftX';
    if (/UNIUNI/.test(T)) return 'UniUni';
    if (/SPEEDX/.test(T)) return 'SpeedX';
    if (/\bVEHO\b/.test(T)) return 'Veho';
    return '';
  }

  function findTracking(codes, text) {
    const T = text.toUpperCase();
    // Walmart: etiqueta de bolsa con Trip / AMBIENT / W+ → "delivery by Walmart"
    const walmart = /TRIP[:\s]*\d+|AMBIENT|CHILLED|FROZEN|\bW\+|WALMART/.test(T) || codes.some(c => /^2000\d{12,}$/.test(c));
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
  const GROUP_RE = /(?:^|[^A-Z]|[O0]C[E3]A[NM]|A[I1L|]R)(P[B8]M|D[S5]R|[G6][E3][O0]|J[A4]L[E3]X|JLX)(?=OCEAN|AIR|CORE|[^A-Z]|$)/i;
  // grupo pegado a otras letras pero seguido de OCEAN/AIR (ej. "Pedro RamosPBMAIR")
  const GROUP_GLUED = /(P[B8]M|D[S5]R|[G6][E3][O0]|J[A4]L[E3]X|JLX)(?=[O0]C[E3]A[NM]|A[I1L|]R)/i;
  function normGroup(g) {
    g = g.toUpperCase();
    if (/^P/.test(g)) return 'PBM';
    if (/^D/.test(g)) return 'DSR';
    if (/^[G6]/.test(g)) return 'GEO';
    return 'JALEX';
  }
  const MODE = '(?:[O0]C[E3]A[NM]|A[I1L|]R)';
  function cleanName(s) {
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

  function findName(text) {
    const lines = text.split(/\n/).map(clean).filter(Boolean);
    const ms = findMS(lines);
    if (ms) return ms;
    // 1) Línea con el grupo (PBM, DSR, GEO, JALEX/JLX)
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const m = l.match(GROUP_RE) || l.match(GROUP_GLUED);
      if (!m) continue;
      const group = normGroup(m[1]);
      const at = l.toUpperCase().indexOf(m[1].toUpperCase());
      let rest = l.slice(at + m[1].length);
      // Walmart pega todo: PBMOCEANCOREO → CoreONE
      if (/^\s*(OCEAN|AIR)?\s*CORE\s*(O|ONE|0)\b/i.test(rest)) return { group, name: 'CoreONE', search: 'CoreONE' };
      let name = cleanName(rest);
      if (name.length < 3) name = cleanName(l.slice(0, at));                 // nombre antes del grupo
      if (name.length < 3 && lines[i + 1] && !/\d{3,}/.test(lines[i + 1])) name = cleanName(lines[i + 1]); // en la línea de abajo
      if (name.length >= 3) return { group, name, search: name };
      return { group, name: '', search: '' };
    }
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
      let name = after.length >= before.length ? after : before;
      if (name.length < 3 && lines[i + 1] && !/\d{3,}/.test(lines[i + 1])) name = cleanName(lines[i + 1]);
      if (name.length >= 3) return { group: '', name, search: name };
    }
    // 3) La línea de nombre arriba de la dirección 10900 NW 146
    const i = lines.findIndex(l => /1[0O]9[0O][0O]|NW\s*14[6G]/i.test(l));
    for (let k = i - 1; k >= 0 && k >= i - 3; k--) {
      const l = cleanName(lines[k]);
      if (l.length >= 4 && !/FROM|SHIP DATE|BILL|LLC|INC\b|SUITE|STE\b/i.test(l)) {
        // FedEx: la primera línea después de TO
        const toIdx = lines.findIndex(x => /^TO\b/i.test(x));
        const pick = toIdx >= 0 && toIdx < i ? cleanName(lines[toIdx].replace(/^TO\b/i, '')) || l : l;
        return { group: '', name: pick, search: pick };
      }
    }
    return { group: '', name: '', search: '' };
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
  const JUNK = /^(OCEAN|OCEAM|0CEAN|AIR|A1R|PBM|DSR|GEO|JALEX|JLX|CORE|COREO|COREONE|ONE|MR|MRS|MS|SR|SRA|TO|ATTN|SHIP|DELIVER|MIAMI|DORAL|FL|NW|SUITE|STE|APT|UNIT|LLC|INC|CORP|USA|US|BOX|PO|RECIPIENT|NAME|CUSTOMER|CLIENTE)$/i;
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
  function fullNameFrom(name) {
    // una inicial con punto ("Jose A. Rodriguez") se queda dentro del nombre
    const ws = clean((name || '').replace(/\b([A-Za-z])\./g, '$1§').replace(/[.,]/g, ' '))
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

  function parseLabel(codes, text) {
    codes = [...new Set((codes || []).map(c => String(c).trim()).filter(Boolean))];
    text = text || '';
    const tr = findTracking(codes, text);
    const nm = findName(text);
    // Si se reconoce nombre + apellido se manda solo eso (sin basura alrededor);
    // si no, una sola palabra para elegir el cliente en la PC.
    let unsure = false;
    if (nm.search && nm.search !== 'CoreONE') {
      const fn = fullNameFrom(nm.search);
      if (fn.real >= 2) { nm.search = fn.words.join(' '); nm.name = nm.search; }
      else { nm.search = bestWord(nm.search) || nm.search; unsure = true; }
    }
    const notes = [];
    if (tr.review) notes.push(tr.review);
    if (!nm.search && !nm.ms) notes.push('No encontré el nombre del cliente');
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
    // otros códigos que podrían ser el tracking, para elegir con un toque
    const candidates = codes.filter(c => c !== tr.tracking && c.length >= 8 && c.length <= 40);
    return {
      supplier: tr.supplier, supplierId: SUPPLIERS[tr.supplier] || null,
      tracking: tr.tracking, name: nm.name, search: nm.search, group: nm.group,
      msGroup: !!nm.ms, fallbackClient: nm.ms ? MS_CLIENT : '',
      needsReview: notes.length > 0, notes, codes, candidates,
      nameWords: unsure ? nameWords(nm.name) : [], nameUnsure: unsure
    };
  }

  root.CLS = { MS_CLIENT, parseLabel, SUPPLIERS, bestWord, nameWords, nameLooksGood, fullNameFrom };
  if (typeof module !== 'undefined') module.exports = root.CLS;
})(typeof window !== 'undefined' ? window : globalThis);
