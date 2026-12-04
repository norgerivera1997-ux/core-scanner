// Core Logistic Scanner — lector de la pantalla de la báscula (números de 7 segmentos).
// Recibe la imagen en gris (un byte por pixel) del recuadro donde se ve el número
// y devuelve el texto leído, por ejemplo "10.25". Funciona con pantallas LCD (números
// oscuros sobre fondo claro) y LED (números claros sobre fondo oscuro), y con números
// inclinados (cursiva), que es como salen en casi todas las básculas.
(function (root) {
  // segmentos en orden a b c d e f g
  //    aaa
  //   f   b
  //    ggg
  //   e   c
  //    ddd
  const SEG = {
    '1111110': '0', '0110000': '1', '1101101': '2', '1111001': '3', '0110011': '4',
    '1011011': '5', '1011111': '6', '0011111': '6', '1110000': '7', '1110010': '7',
    '1111111': '8', '1111011': '9', '1110011': '9'
  };

  function otsu(g) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < g.length; i++) hist[g[i]]++;
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sB = 0, wB = 0, best = -1, th = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue;
      const wF = g.length - wB; if (!wF) break;
      sB += t * hist[t];
      const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; th = t; }
    }
    return th;
  }

  // Suaviza un poco (caja 3x3) para quitar el granito de la cámara
  function blur(g, w, h) {
    const o = new Uint8Array(g.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx < 0 || xx >= w) continue; s += g[yy * w + xx]; n++; } }
      o[y * w + x] = s / n;
    }
    return o;
  }

  // Umbral local: compara cada pixel con el promedio de su zona (aguanta sombras y reflejos)
  function localMask(g, w, h, dark) {
    const r = Math.max(8, Math.round(Math.min(w, h) / 4));
    const W = w + 1, I = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += g[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; } }
    // niveles: fondo (la mediana) y lo más fuerte (percentil 1 / 99). Así los segmentos apagados
    // que se ven un poquito (pasa mucho en las pantallas rojas) no cuentan como prendidos.
    const hist = new Uint32Array(256); for (let i = 0; i < g.length; i++) hist[g[i]]++;
    const pct = q => { let a = 0; for (let v = 0; v < 256; v++) { a += hist[v]; if (a >= g.length * q) return v; } return 255; };
    const p1 = pct(0.01), med = pct(0.5), p99 = pct(0.99);
    const lo = p1, hi = p99;
    const minDiff = Math.max(10, (hi - lo) * 0.12);
    const cut = dark ? med - 0.45 * (med - p1) : med + 0.45 * (p99 - med);
    if ((dark ? med - p1 : p99 - med) < 25) return new Uint8Array(w * h); // casi sin contraste
    const m = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const mean = (I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0]) / ((y1 - y0) * (x1 - x0));
        const v = g[y * w + x];
        // el pixel tiene que destacar de su zona y además estar del lado correcto del umbral general
        m[y * w + x] = dark ? (v < mean - minDiff && v < cut ? 1 : 0) : (v > mean + minDiff && v > cut ? 1 : 0);
      }
    }
    return m;
  }

  // Manchas conectadas de la máscara
  function components(m, w, h) {
    const lab = new Int32Array(w * h).fill(-1), comps = [], stack = [];
    for (let i = 0; i < m.length; i++) {
      if (!m[i] || lab[i] >= 0) continue;
      const id = comps.length, c = { id, x0: w, y0: h, x1: -1, y1: -1, px: [] };
      lab[i] = id; stack.push(i);
      while (stack.length) {
        const p = stack.pop(), x = p % w, y = (p - x) / w;
        c.px.push(p);
        if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const q = yy * w + xx;
          if (m[q] && lab[q] < 0) { lab[q] = id; stack.push(q); }
        }
      }
      comps.push(c);
    }
    return comps;
  }

  // Lee una máscara (1 = parte del número). Devuelve el texto o null.
  function readMask(m, w, h) {
    const minA = Math.max(5, w * h * 0.00015);
    const comps = components(m, w, h).filter(c => {
      const cw = c.x1 - c.x0 + 1, ch = c.y1 - c.y0 + 1;
      if (c.px.length < minA) return false;
      if (c.x0 <= 0 || c.y0 <= 0 || c.x1 >= w - 1 || c.y1 >= h - 1) return false; // borde de la pantalla, sombras
      if (cw > w * 0.6 || ch > h * 0.97) return false;
      if (c.px.length > cw * ch * 0.92 && cw > w * 0.15 && ch > h * 0.3) return false; // bloque macizo (reflejo)
      return true;
    });
    if (!comps.length) return null;

    // Inclinación (cursiva): se prueba cuál deja más columnas vacías entre números
    const cy = h / 2;
    let bestS = 0, bestGaps = -1;
    for (const s of [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, -0.05]) {
      const occ = new Uint8Array(w * 2);
      let lo = 1e9, hi = -1;
      for (const c of comps) for (const p of c.px) { const x = p % w, y = (p - x) / w; const xs = Math.round(x + s * (y - cy)) + (w >> 1); occ[xs] = 1; if (xs < lo) lo = xs; if (xs > hi) hi = xs; }
      let gaps = 0; for (let x = lo; x <= hi; x++) if (!occ[x]) gaps++;
      if (gaps > bestGaps + 1) { bestGaps = gaps; bestS = s; }
    }
    const W2 = w * 2, off = w >> 1;
    const sx = (p) => { const x = p % w, y = (p - x) / w; return [Math.round(x + bestS * (y - cy)) + off, y]; };
    for (const c of comps) {
      c.sx0 = 1e9; c.sx1 = -1;
      for (const p of c.px) { const [x] = sx(p); if (x < c.sx0) c.sx0 = x; if (x > c.sx1) c.sx1 = x; }
    }

    const runsOf = (list, merge) => {
      const colMin = new Int32Array(W2).fill(1e9), colMax = new Int32Array(W2).fill(-1);
      for (const c of list) for (const p of c.px) { const [x, y] = sx(p); if (y < colMin[x]) colMin[x] = y; if (y > colMax[x]) colMax[x] = y; }
      const runs = [];
      let cur = null, gap = 0;
      for (let x = 0; x < W2; x++) {
        if (colMax[x] >= 0) {
          if (cur && gap <= merge) { cur.x1 = x; cur.y0 = Math.min(cur.y0, colMin[x]); cur.y1 = Math.max(cur.y1, colMax[x]); }
          else { cur = { x0: x, x1: x, y0: colMin[x], y1: colMax[x] }; runs.push(cur); }
          gap = 0;
        } else gap++;
      }
      return runs;
    };

    // Alto de los números = la columna-grupo más alta
    let runs = runsOf(comps, 1);
    if (!runs.length) return null;
    let H = 0, tall = null;
    for (const r of runs) { const e = r.y1 - r.y0 + 1; if (e > H) { H = e; tall = r; } }
    if (H < 10) return null;
    const digitRuns = runs.filter(r => r.y1 - r.y0 + 1 >= H * 0.6 && r.y1 >= tall.y0 && r.y0 <= tall.y1);
    let top = Math.min(...digitRuns.map(r => r.y0)), bot = Math.max(...digitRuns.map(r => r.y1));
    H = bot - top + 1;
    if (H > h * 0.88) return null; // tan alto como el recuadro: es el marco o un reflejo, no números

    // Punto decimal: manchita cuadrada abajo, a la altura de la base de los números
    const dots = [], rest = [];
    for (const c of comps) {
      const cw = c.sx1 - c.sx0 + 1, ch = c.y1 - c.y0 + 1;
      const isDot = cw <= H * 0.22 && ch <= H * 0.22 && cw >= H * 0.06 && ch >= H * 0.06 && c.px.length >= cw * ch * 0.45 && cw / ch < 2.5 && ch / cw < 2.5 &&
        c.y0 >= top + H * 0.62 && c.y1 <= bot + H * 0.12;
      if (isDot) dots.push((c.sx0 + c.sx1) / 2); else rest.push(c);
    }
    // solo lo que está dentro de la franja de los números
    const inBand = rest.filter(c => c.px.length >= (H * 0.08) * (H * 0.08) && c.y1 >= top - H * 0.05 && c.y0 <= bot + H * 0.05);
    runs = runsOf(inBand, Math.max(1, Math.round(H * 0.06)));

    // Máscara enderezada para revisar los segmentos
    const sm = new Uint8Array(W2 * h);
    for (const c of inBand) for (const p of c.px) { const [x, y] = sx(p); sm[y * W2 + x] = 1; }
    const hitRows = (x0, x1, y0, y1) => { let n = 0, t = 0; for (let y = y0; y <= y1; y++) { t++; for (let x = x0; x <= x1; x++) if (sm[y * W2 + x]) { n++; break; } } return t ? n / t : 0; };
    const hitCols = (x0, x1, y0, y1) => { let n = 0, t = 0; for (let x = x0; x <= x1; x++) { t++; for (let y = y0; y <= y1; y++) if (sm[y * W2 + x]) { n++; break; } } return t ? n / t : 0; };

    // columna x: fila más alta con algo pintado (o -1 si está vacía)
    const colTop = x => { for (let y = top; y <= bot; y++) if (sm[y * W2 + x]) return y; return -1; };
    const lowOnly = x => { const t = colTop(x); return t >= 0 && t >= top + H * 0.72; };
    const chars = [];
    for (const r of runs) {
      const e = r.y1 - r.y0 + 1;
      if (e < H * 0.55) continue; // letras chicas (lb, kg, oz) u otra cosa
      // punto decimal pegado al número (a la derecha o a la izquierda): se separa
      let n = 0; while (r.x1 - n > r.x0 && lowOnly(r.x1 - n)) n++;
      if (n >= H * 0.04 && n <= H * 0.3) { dots.push(r.x1 - n / 2); r.x1 -= n; while (r.x1 > r.x0 && colTop(r.x1) < 0) r.x1--; }
      n = 0; while (r.x0 + n < r.x1 && lowOnly(r.x0 + n)) n++;
      if (n >= H * 0.04 && n <= H * 0.3) { dots.push(r.x0 + n / 2); r.x0 += n; while (r.x0 < r.x1 && colTop(r.x0) < 0) r.x0++; }
      const rw = r.x1 - r.x0 + 1;
      if (rw < H * 0.3) { chars.push({ ch: '1', x0: r.x0, x1: r.x1 }); continue; }
      const X = f => Math.round(r.x0 + f * (rw - 1)), Y = f => Math.round(top + f * (H - 1));
      const segs = [
        hitCols(X(0.3), X(0.7), Y(0), Y(0.2)),      // a
        hitRows(X(0.68), X(1), Y(0.17), Y(0.42)),   // b
        hitRows(X(0.68), X(1), Y(0.58), Y(0.83)),   // c
        hitCols(X(0.3), X(0.7), Y(0.8), Y(1)),      // d
        hitRows(X(0), X(0.32), Y(0.58), Y(0.83)),   // e
        hitRows(X(0), X(0.32), Y(0.17), Y(0.42)),   // f
        hitCols(X(0.3), X(0.7), Y(0.38), Y(0.62))   // g
      ];
      const key = segs.map(v => (v >= 0.5 ? '1' : '0')).join('');
      const ch = SEG[key];
      if (!ch) return null; // un número que no se entiende: mejor no inventar
      chars.push({ ch, x0: r.x0, x1: r.x1 });
    }
    if (!chars.length) return null;
    let out = '';
    for (let i = 0; i < chars.length; i++) {
      out += chars[i].ch;
      if (i < chars.length - 1 && dots.some(d => d > chars[i].x1 - H * 0.02 && d < chars[i + 1].x0 + H * 0.02)) out += '.';
    }
    return out;
  }

  // gray: Uint8Array (un byte por pixel), w × h
  function read(gray, w, h) {
    const g = blur(gray, w, h);
    const tries = [];
    for (const dark of [true, false]) {
      const t = readMask(localMask(g, w, h, dark), w, h);
      if (t) tries.push(t);
    }
    // la lectura que tenga punto decimal y más números
    tries.sort((a, b) => (b.replace('.', '').length - a.replace('.', '').length) || (b.includes('.') - a.includes('.')));
    return tries[0] || '';
  }

  // Convierte lo leído en un peso válido (lbs) o '' si no tiene sentido
  function toWeight(t) {
    t = String(t || '').replace(/[^0-9.]/g, '').replace(/^\.+|\.+$/g, '');
    if (!/^\d{1,3}\.\d{1,3}$/.test(t)) return ''; // la báscula siempre muestra el punto (ej. 10.25, 3.00)
    const v = parseFloat(t);
    if (!(v > 0) || v > 300) return '';
    return String(Math.round(v * 1000) / 1000);
  }

  root.CLSScale = { read, toWeight };
})(typeof window !== 'undefined' ? window : globalThis);
