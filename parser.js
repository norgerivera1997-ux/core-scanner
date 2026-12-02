// Core Logistic Scanner – reglas para leer etiquetas.
// Entrada: lista de códigos de barras leídos + texto OCR de la etiqueta.
// Salida: { supplier, supplierId, tracking, name, search, group, needsReview, notes }
(function (root) {
  const SUPPLIERS = {
    'Amazon.com': 9, 'Fedex': 12, 'DHL': 40, 'Walmart': 488, 'Gofo Express': 887,
    'Lasership': 85, 'SwiftX': 1003, 'Ups': 33, 'USPS': 32, 'UniUni': 594,
    'SpeedX': 522, 'Veho': 521, 'ONTRAC': 7181
  };
  const GROUPS = ['PBM', 'DSR', 'GEO', 'JALEX'];
  const NOISE = /\b(AIR|OCEAN|SHIP\s*TO:?|TO:?)\b/gi;

  function clean(s) { return (s || '').replace(/\s+/g, ' ').trim(); }

  function findTracking(codes, text) {
    const T = text.toUpperCase();
    const all = codes.concat(T.split(/\s+/));
    const one = (re) => { for (const c of codes) { const m = c.toUpperCase().replace(/\s/g, '').match(re); if (m) return m[0]; } const m = T.replace(/[ ]/g, '').match(re); return m ? m[0] : null; };

    // Amazon: siempre empieza con TBA
    let t = one(/TBA\d{9,14}/);
    if (t) return { supplier: 'Amazon.com', tracking: t };
    // GOFO: siempre empieza con GFUS
    t = one(/GFUS\d{10,20}/);
    if (t) return { supplier: 'Gofo Express', tracking: t };
    // DHL: el número de WAYBILL
    if (/DHL|WAYBILL/.test(T)) {
      const m = T.match(/WAYBILL[:\s]*([\d ]{10,14})/);
      if (m) return { supplier: 'DHL', tracking: m[1].replace(/\s/g, '') };
      const b = codes.find(c => /^\d{10}$/.test(c));
      if (b) return { supplier: 'DHL', tracking: b };
      return { supplier: 'DHL', tracking: '', review: 'No encontré el Waybill' };
    }
    // FedEx: código largo que empieza con 96 → últimos 12 dígitos; o TRK#
    const fx = codes.find(c => /^96\d{20,32}$/.test(c));
    if (fx) return { supplier: 'Fedex', tracking: fx.slice(-12) };
    const trk = T.match(/TRK#?\s*([\d ]{12,16})/);
    if (trk || /FEDEX/.test(T)) {
      if (trk) return { supplier: 'Fedex', tracking: trk[1].replace(/\s/g, '').slice(-12) };
      const b = codes.find(c => /^\d{12}$/.test(c));
      return { supplier: 'Fedex', tracking: b || '', review: b ? null : 'No encontré el número de FedEx' };
    }
    // LaserShip: suele empezar con 1LS
    t = one(/1LS[A-Z0-9]{10,20}/);
    if (t || /LASERSHIP|LSO\b/.test(T)) return { supplier: 'Lasership', tracking: t || '', review: t ? 'Revisa el tracking de LaserShip' : 'No encontré el tracking de LaserShip' };
    // SwiftX
    if (/SWIFTX|SWIFT X/.test(T)) return { supplier: 'SwiftX', tracking: codes[0] || '', review: 'Revisa el tracking de SwiftX' };
    // UPS
    t = one(/1Z[A-Z0-9]{16}/);
    if (t) return { supplier: 'Ups', tracking: t };
    // Walmart: etiqueta de bolsa con Trip / AMBIENT / W+ → "delivery by Walmart"
    if (/TRIP[:\s]*\d+|AMBIENT|CHILLED|FROZEN|\bW\+/.test(T) || codes.some(c => /^2000\d{12,}$/.test(c))) {
      return { supplier: 'Walmart', tracking: 'delivery by Walmart' };
    }
    return { supplier: '', tracking: codes[0] || '', review: 'No reconocí el transportista' };
  }

  function findName(text) {
    const lines = text.split(/\n/).map(clean).filter(Boolean);
    // 1) Línea con el grupo (PBM, DSR, GEO, JALEX)
    const gre = new RegExp('\\b(' + GROUPS.join('|') + ')', 'i');
    for (const l of lines) {
      const m = l.match(gre);
      if (!m) continue;
      const group = m[1].toUpperCase();
      let rest = l.slice(l.toUpperCase().indexOf(group) + group.length);
      // Walmart pega todo: PBMOCEANCOREO → CoreONE
      if (/^\s*(OCEAN|AIR)?\s*CORE\s*(O|ONE|0)\b/i.test(rest)) return { group, name: 'CoreONE', search: 'CoreONE' };
      rest = clean(rest.replace(NOISE, ' ').replace(/[^A-Za-zÀ-ÿ' .\-]/g, ' '));
      if (rest.length >= 3) return { group, name: rest, search: rest };
    }
    // 2) Sin grupo: la línea de nombre arriba de la dirección 10900 NW 146
    const i = lines.findIndex(l => /10900/.test(l));
    for (let k = i - 1; k >= 0 && k >= i - 3; k--) {
      const l = clean(lines[k].replace(NOISE, ' ').replace(/[^A-Za-zÀ-ÿ' .\-]/g, ' '));
      if (l.length >= 4 && !/FROM|SHIP DATE|BILL|LLC|INC\b/i.test(l)) {
        // FedEx: "parveen gayadien" + "Beautify by Nalany" → la primera línea después de TO
        const toIdx = lines.findIndex(x => /^TO\b/i.test(x));
        const pick = toIdx >= 0 && toIdx < i ? clean(lines[toIdx].replace(/^TO\b/i, '').replace(/[^A-Za-zÀ-ÿ' .\-]/g, ' ')) || l : l;
        return { group: '', name: pick, search: pick };
      }
    }
    return { group: '', name: '', search: '' };
  }

  function parseLabel(codes, text) {
    codes = (codes || []).map(c => String(c).trim()).filter(Boolean);
    text = text || '';
    const tr = findTracking(codes, text);
    const nm = findName(text);
    const notes = [];
    if (tr.review) notes.push(tr.review);
    if (!nm.search) notes.push('No encontré el nombre del cliente');
    return {
      supplier: tr.supplier, supplierId: SUPPLIERS[tr.supplier] || null,
      tracking: tr.tracking, name: nm.name, search: nm.search, group: nm.group,
      needsReview: notes.length > 0, notes, codes
    };
  }

  root.CLS = { parseLabel, SUPPLIERS };
  if (typeof module !== 'undefined') module.exports = root.CLS;
})(typeof window !== 'undefined' ? window : globalThis);
