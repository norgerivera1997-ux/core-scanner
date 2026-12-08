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

  // segmentos prendidos de cada número (orden a b c d e f g)
  const SEGON = { '0': '1111110', '1': '0110000', '2': '1101101', '3': '1111001', '4': '0110011', '5': '1011011', '6': '1011111', '7': '1110000', '8': '1111111', '9': '1111011' };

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
  function localMask(g, w, h, dark, k) {
    if (k == null) k = 0.45;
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
    const cut = dark ? med - k * (med - p1) : med + k * (p99 - med);
    // umbral flojito (solo pantallas de números oscuros, que no tienen segmentos apagados visibles)
    const cut2 = med - 0.2 * (med - p1);
    if ((dark ? med - p1 : p99 - med) < 25) return new Uint8Array(w * h); // casi sin contraste
    const m = new Uint8Array(w * h), gm = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const mean = (I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0]) / ((y1 - y0) * (x1 - x0));
        const v = g[y * w + x];
        // el pixel tiene que destacar de su zona y además estar del lado correcto del umbral general
        m[y * w + x] = dark ? (v < mean - minDiff && v < cut ? 1 : 0) : (v > mean + minDiff && v > cut ? 1 : 0);
        gm[y * w + x] = dark ? (v < cut2 ? 1 : 0) : (v > cut ? 1 : 0);
      }
    }
    m.global = gm; // solo con el umbral general (sirve para ver rayitas pegadas al borde)
    m.gray = g; m.dark = dark;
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
    const edgeComps = [];
    const comps = components(m, w, h).filter(c => {
      const cw = c.x1 - c.x0 + 1, ch = c.y1 - c.y0 + 1;
      if (c.px.length < minA) return false;
      if (c.x0 <= 0 || c.y0 <= 0 || c.x1 >= w - 1 || c.y1 >= h - 1) { edgeComps.push(c); return false; } // borde de la pantalla, sombras
      if (cw > w * 0.6 || ch > h * 0.85) return false;
      if (c.px.length > cw * ch * 0.92 && cw > w * 0.15 && ch > h * 0.3) return false; // bloque macizo (reflejo)
      return true;
    });
    if (!comps.length) return null;

    // Inclinación (cursiva): al enderezar bien, las rayitas verticales de los números caen en pocas
    // columnas, así que se elige la inclinación que más "concentra" los pixeles por columna.
    const cy = h / 2;
    let bestS = 0, bestScore = -1;
    for (let s = -0.2; s <= 0.401; s += 0.025) {
      const col = new Float64Array(w * 2);
      for (const c of comps) for (const p of c.px) { const x = p % w, y = (p - x) / w; col[Math.round(x + s * (y - cy)) + (w >> 1)]++; }
      let sc = 0; for (let x = 0; x < col.length; x++) sc += col[x] * col[x];
      if (sc > bestScore * 1.01) { bestScore = sc; bestS = s; }
    }
    const W2 = w * 2, off = w >> 1;
    const sx = (p) => { const x = p % w, y = (p - x) / w; return [Math.round(x + bestS * (y - cy)) + off, y]; };
    for (const c of comps) {
      c.sx0 = 1e9; c.sx1 = -1;
      for (const p of c.px) { const [x] = sx(p); if (x < c.sx0) c.sx0 = x; if (x > c.sx1) c.sx1 = x; }
    }

    // minCnt: columnas con menos pixeles que esto cuentan como vacías (en pantallas LED el brillo
    // deja puntitos entre número y número que si no los pegan)
    const runsOf = (list, merge, minCnt) => {
      const colMin = new Int32Array(W2).fill(1e9), colMax = new Int32Array(W2).fill(-1), cnt = new Int32Array(W2);
      for (const c of list) for (const p of c.px) { const [x, y] = sx(p); cnt[x]++; if (y < colMin[x]) colMin[x] = y; if (y > colMax[x]) colMax[x] = y; }
      const runs = [];
      let cur = null, gap = 0;
      for (let x = 0; x < W2; x++) {
        if (colMax[x] >= 0 && cnt[x] >= (minCnt || 1)) {
          if (cur && gap <= merge) { cur.x1 = x; cur.y0 = Math.min(cur.y0, colMin[x]); cur.y1 = Math.max(cur.y1, colMax[x]); }
          else { cur = { x0: x, x1: x, y0: colMin[x], y1: colMax[x] }; runs.push(cur); }
          gap = 0;
        } else gap++;
      }
      return runs;
    };

    // Alto de los números = la columna-grupo más alta
    // (las manchitas chicas no cuentan para medir el alto: el triangulito ▼ que algunas pantallas
    // tienen justo debajo de un número lo hacía ver más alto de lo que es)
    const maxCH = Math.max(...comps.map(c => c.y1 - c.y0 + 1));
    const bigComps = comps.filter(c => c.y1 - c.y0 + 1 >= maxCH * 0.25 || c.x1 - c.x0 + 1 >= maxCH * 0.25);
    let runs = runsOf(bigComps, 1).filter(r => r.y1 - r.y0 + 1 <= h * 0.85);
    if (!runs.length) return null;
    // lo que es casi tan alto como el recuadro es el marco de la pantalla o un reflejo: no cuenta
    runs = runs.filter(r => r.y1 - r.y0 + 1 <= h * 0.85);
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
    runs = runsOf(inBand, Math.max(1, Math.round(H * 0.02)), Math.max(2, Math.round(H * 0.04)));
    // ...pero las uniones entre segmentos de un mismo número también tienen pocas columnas con pixeles
    // (por ejemplo el 8): si dos pedazos están pegaditos y juntos miden lo de un solo número, se unen.
    for (let i = 0; i + 1 < runs.length; i++) {
      const a = runs[i], b = runs[i + 1];
      if (b.x0 - a.x1 - 1 <= Math.max(2, H * 0.06) && b.x1 - a.x0 + 1 <= H * 0.68 && Math.min(a.x1 - a.x0, b.x1 - b.x0) + 1 < H * 0.25) {
        runs.splice(i, 2, { x0: a.x0, x1: b.x1, y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1) }); i--;
      }
    }

    // Números pegados (el brillo de las pantallas LED los une): si un grupo es mucho más ancho que un
    // número, se corta en las columnas con menos pixeles cerca de donde debería ir cada corte.
    {
      const cnt = new Int32Array(W2);
      for (const c of inBand) for (const p of c.px) cnt[sx(p)[0]]++;
      // ancho de un número normal, sacado de los grupos que no están pegados
      const ws = runs.map(r => r.x1 - r.x0 + 1).filter(v => v >= H * 0.3 && v <= H * 0.75).sort((a, b) => a - b);
      const unit = ws.length ? ws[ws.length >> 1] : H * 0.5, out = [];
      for (const r of runs) {
        const rw = r.x1 - r.x0 + 1, gp = unit * 0.25, k = Math.round((rw + gp) / (unit + gp));
        if (r.y1 - r.y0 + 1 < H * 0.55 || k < 2 || rw < unit * 1.45) { out.push(r); continue; }
        let x0 = r.x0;
        for (let i = 1; i < k; i++) {
          const want = r.x0 + (rw * i) / k, lo = Math.round(want - rw / k * 0.3), hi = Math.round(want + rw / k * 0.3);
          let bx = lo; for (let x = lo; x <= hi; x++) if (cnt[x] < cnt[bx]) bx = x;
          if (bx - x0 < unit * 0.7) return null; // corte raro: mejor no leer
          out.push({ x0, x1: bx - 1, y0: r.y0, y1: r.y1 }); x0 = bx + 1;
        }
        if (r.x1 - x0 < unit * 0.7) return null;
        out.push({ x0, x1: r.x1, y0: r.y0, y1: r.y1 });
      }
      runs = out;
    }

    // Máscara enderezada para revisar los segmentos
    const sm = new Uint8Array(W2 * h);
    for (const c of inBand) for (const p of c.px) { const [x, y] = sx(p); sm[y * W2 + x] = 1; }
    // la máscara original (sin limpiar) vista ya enderezada
    const rawAt = (xs, y) => { const x = Math.round(xs - off - bestS * (y - cy)); return x >= 0 && x < w && y >= 0 && y < h ? (m.global || m)[y * w + x] : 0; };
    const hitRows = (x0, x1, y0, y1) => { let n = 0, t = 0; for (let y = y0; y <= y1; y++) { t++; for (let x = x0; x <= x1; x++) if (sm[y * W2 + x]) { n++; break; } } return t ? n / t : 0; };
    const hitCols = (x0, x1, y0, y1) => { let n = 0, t = 0; for (let x = x0; x <= x1; x++) { t++; for (let y = y0; y <= y1; y++) if (sm[y * W2 + x]) { n++; break; } } return t ? n / t : 0; };

    // columna x: fila más alta con algo pintado (o -1 si está vacía)
    const colTop = x => { for (let y = top; y <= bot; y++) if (sm[y * W2 + x]) return y; return -1; };
    const lowOnly = x => { const t = colTop(x); return t >= 0 && t >= top + H * 0.72; };
    const chars = [], skipped = [];
    // ancho normal de un número (los "1" son mucho más flacos). Hay pantallas de números altos y flacos
    // (ej. Vision Tech), así que se compara con el número más ancho y no solo con el alto.
    let digW = 0;
    for (const r of runs) if (r.y1 - r.y0 + 1 >= H * 0.55) digW = Math.max(digW, r.x1 - r.x0 + 1);
    digW = Math.max(digW, H * 0.3);
    const wsAll = runs.filter(r => r.y1 - r.y0 + 1 >= H * 0.55).map(r => r.x1 - r.x0 + 1).filter(v => v >= digW * 0.55).sort((a, b) => a - b);
    const medW = wsAll.length ? wsAll[wsAll.length >> 1] : digW;
    // Rayitas flacas sueltas en las orillas (el borde de la pantalla): muy separadas del número o
    // más altas que los números. Un 1 de verdad va a la distancia normal y del mismo alto.
    {
      const big = runs.filter(r => r.y1 - r.y0 + 1 >= H * 0.55);
      const odd = (r, nb) => r.x1 - r.x0 + 1 < digW * 0.55 && (r.y1 - r.y0 + 1 > H * 1.1 || Math.abs((nb.x0 + nb.x1) / 2 - (r.x0 + r.x1) / 2) > digW * 2.2);
      while (big.length > 1 && odd(big[big.length - 1], big[big.length - 2])) runs.splice(runs.indexOf(big.pop()), 1);
      while (big.length > 1 && odd(big[0], big[1])) runs.splice(runs.indexOf(big.shift()), 1);
    }
    for (const r of runs) {
      const e = r.y1 - r.y0 + 1;
      if (e < H * 0.55) { skipped.push(r); continue; } // letras chicas (lb, kg, oz) u otra cosa
      // punto decimal pegado al número (a la derecha o a la izquierda): se separa
      const wide = r.x1 - r.x0 + 1 > medW * 1.12; // solo si el grupo es más ancho que un número normal
      let n = 0; while (r.x1 - n > r.x0 && lowOnly(r.x1 - n)) n++;
      if (wide && n >= H * 0.04 && n <= H * 0.3) { dots.push(r.x1 - n / 2); r.x1 -= n; while (r.x1 > r.x0 && colTop(r.x1) < 0) r.x1--; }
      n = 0; while (r.x0 + n < r.x1 && lowOnly(r.x0 + n)) n++;
      if (wide && n >= H * 0.04 && n <= H * 0.3) { dots.push(r.x0 + n / 2); r.x0 += n; while (r.x0 < r.x1 && colTop(r.x0) < 0) r.x0++; }
      const rw = r.x1 - r.x0 + 1;
      if (rw < digW * 0.55) {
        // un 1 de verdad es tan alto como los demás números; una rayita más bajita es otra cosa (ej. la
        // "l" de "lb" pegada al último número)
        if (e < H * 0.78) { skipped.push(r); continue; }
        // ¿"1" o "7"? A veces la rayita de arriba del 7 queda pegada al borde de la pantalla y se pierde
        // al limpiar. Se revisa en la imagen sin limpiar si hay raya arriba a la izquierda del palito.
        const cx0 = Math.round(r.x1 - digW + 1), cx1 = r.x0 - 1;
        let is7 = false;
        if (m.gray && cx1 - cx0 >= 4) {
          // se compara lo oscuro/brillante de donde iría la raya del 7 con el fondo de la pantalla
          // y con el palito mismo, usando la foto en gris (no la máscara)
          const G = m.gray, inkS = m.dark ? -1 : 1;
          const gv = (xs, y) => { const x = Math.round(xs - off - bestS * (y - cy)); return x >= 0 && x < w && y >= 0 && y < h ? inkS * G[y * w + x] : null; };
          const med = a => { a = a.filter(v => v !== null).sort((p, q) => p - q); return a.length ? a[a.length >> 1] : null; };
          const stem = [], bg = [];
          for (let y = Math.round(top + H * 0.3); y <= Math.round(top + H * 0.7); y += 2) for (let x = r.x0; x <= r.x1; x++) if (sm[y * W2 + x]) stem.push(gv(x, y));
          for (let y = Math.round(top + H * 0.25); y <= Math.round(top + H * 0.75); y += 2) for (let x = Math.round(cx0 + (cx1 - cx0) * 0.2); x <= Math.round(cx0 + (cx1 - cx0) * 0.7); x++) bg.push(gv(x, y));
          const inkL = med(stem), bgL = med(bg);
          if (inkL !== null && bgL !== null && inkL - bgL > 15) {
            let hit = 0, tot = 0;
            for (let x = Math.round(cx0 + (cx1 - cx0) * 0.35); x <= cx1; x++) {
              let best = -1e9, yb = 0;
              for (let y = Math.max(0, Math.round(top - H * 0.15)); y <= Math.round(top + H * 0.16); y++) { const v = gv(x, y); if (v !== null && v > best) { best = v; yb = y; } }
              // la raya del 7 es delgadita: arriba y abajo de ella tiene que haber fondo (si no, es el marco)
              const lowV = bgL + (inkL - bgL) * 0.4, under = gv(x, Math.round(top + H * 0.35)), over = gv(x, Math.round(yb - H * (m.dark ? 0.15 : 0.28)));
              tot++; if (best > bgL + (inkL - bgL) * 0.6 && under !== null && under < lowV && (over === null || over < lowV)) hit++;
            }
            const lowHalf = hitRows(Math.round(cx0), cx1, Math.round(top + H * 0.6), Math.round(top + H * 0.95));
            is7 = tot >= 3 && hit / tot >= 0.75 && lowHalf < 0.2;
            // ni claramente 1 ni claramente 7: mejor no adivinar
            if (!is7 && tot >= 3 && hit / tot > 0.2) { if (globalThis.DBG) console.log('1o7?', hit, tot); return null; }
          }
        }
        // si parece 7, la raya de arriba también tiene que verse fuerte en la foto normal (un segmento
        // apagado que se ve un poquito, o el marco, no cuenta)
        if (is7 && m.lum) {
          const L = m.lum, sg = m.dark ? -1 : 1, val = (xs, y) => { const xo = Math.round(xs - off - bestS * (y - cy)); return xo >= 0 && xo < w && y >= 0 && y < h ? sg * L[y * w + xo] : null; };
          const pk = arr => { arr = arr.filter(v => v !== null).sort((p, q) => p - q); return arr.length ? arr[Math.floor(arr.length * 0.85)] : null; };
          const stemV = [], barV = [], bgV = [];
          for (let y = Math.round(top + H * 0.3); y <= Math.round(top + H * 0.7); y++) for (let x = r.x0; x <= r.x1; x++) stemV.push(val(x, y));
          for (let x = Math.round(cx0 + (cx1 - cx0) * 0.4); x <= cx1; x++) { let b = null; for (let y = Math.round(top - H * 0.15); y <= Math.round(top + H * 0.16); y++) { const v = val(x, y); if (v !== null && (b === null || v > b)) b = v; } barV.push(b); }
          for (let y = Math.round(top + H * 0.3); y <= Math.round(top + H * 0.7); y++) for (let x = Math.round(cx0 + (cx1 - cx0) * 0.2); x <= Math.round(cx0 + (cx1 - cx0) * 0.6); x++) bgV.push(val(x, y));
          const sv = pk(stemV), bgv = pk(bgV.map(v => v === null ? null : -v)), bv = barV.filter(v => v !== null).sort((p, q) => p - q);
          const bgLvl = bgv === null ? null : -bgv, barLow = bv.length ? bv[Math.floor(bv.length * 0.25)] : null;
          if (sv === null || bgLvl === null || barLow === null || barLow < bgLvl + (sv - bgLvl) * 0.6) { if (globalThis.DBG) console.log('7 no confirmado'); return null; }
        }
        chars.push({ ch: is7 ? '7' : '1', x0: r.x0, x1: r.x1 });
        continue;
      }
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
      // si algún segmento está "a medias" (ni claramente prendido ni apagado), se prueban las dos
      // opciones: si solo una da un número que existe (o todas dan el mismo), vale; si dan números
      // distintos (ej. 5 o 6), no se adivina y se espera a la siguiente foto. Así se evitan errores
      // como 2.80 → 2.1.
      // Segmento a medias: se vuelve a medir solo en el centro del segmento. Hay pantallas (Vision
      // Tech) donde las puntas de los segmentos de arriba y abajo llegan cerca del centro y parece
      // que la rayita del medio está "medio prendida" (0 u 8).
      const narrow = [
        () => hitCols(X(0.38), X(0.62), Y(0), Y(0.14)),
        () => hitRows(X(0.72), X(1), Y(0.22), Y(0.38)),
        () => hitRows(X(0.72), X(1), Y(0.62), Y(0.78)),
        () => hitCols(X(0.38), X(0.62), Y(0.86), Y(1)),
        () => hitRows(X(0), X(0.28), Y(0.62), Y(0.78)),
        () => hitRows(X(0), X(0.28), Y(0.22), Y(0.38)),
        () => hitCols(X(0.38), X(0.62), Y(0.44), Y(0.56))
      ];
      segs.forEach((v, i) => { if (v > 0.3 && v < 0.72) { const v2 = narrow[i](); if (v2 >= 0.8) segs[i] = 1; else if (v2 <= 0.15) segs[i] = 0; } });
      const unsure = [];
      segs.forEach((v, i) => { if (v > 0.3 && v < 0.72) unsure.push(i); });
      if (unsure.length > 2) { if (globalThis.DBG) console.log("unsure", segs.map(v => v.toFixed(2)).join(",")); return null; }
      const opts = new Set();
      for (let mask = 0; mask < (1 << unsure.length); mask++) {
        const bits = segs.map(v => (v >= 0.5 ? '1' : '0'));
        unsure.forEach((si, b) => { bits[si] = (mask >> b) & 1 ? '1' : '0'; });
        const c = SEG[bits.join('')]; if (c) opts.add(c);
      }
      // Revisión en la foto (brillo normal, no la máscara): los segmentos que este número tiene APAGADOS
      // tienen que verse como fondo. Si uno se ve casi tan fuerte como los prendidos (centro quemado,
      // reflejo, segmento perdido), no se confía. Esto evita leer un 8 como 0 o 5, etc.
      // Devuelve true (cuadra), false (no cuadra) o null (no se puede revisar).
      const lumOk = ch => {
        if (!m.lum) return null;
        const L = m.lum, sg = m.dark ? -1 : 1;
        const boxes = [[0.3, 0.7, 0, 0.2], [0.68, 1, 0.17, 0.42], [0.68, 1, 0.58, 0.83], [0.3, 0.7, 0.8, 1], [0, 0.32, 0.58, 0.83], [0, 0.32, 0.17, 0.42], [0.38, 0.62, 0.44, 0.56]]; // (la del medio, solo el centro: en algunas pantallas las puntas de los otros segmentos llegan cerca)
        const strength = bx => { const v = [];
          for (let y = Y(bx[2]); y <= Y(bx[3]); y++) for (let x = X(bx[0]); x <= X(bx[1]); x++) { const xo = Math.round(x - off - bestS * (y - cy)); if (xo >= 0 && xo < w && y >= 0 && y < h) v.push(sg * L[y * w + xo]); }
          v.sort((p, q) => p - q); return v.length ? v[Math.floor(v.length * 0.85)] : null; };
        const on = SEGON[ch], sOn = [], sOff = [];
        boxes.forEach((bx, i) => { const v = strength(bx); if (v !== null) (on[i] === '1' ? sOn : sOff).push(v); });
        if (!sOn.length || !sOff.length) return null;
        if (m.bgL == null) { const all = []; for (let i = 0; i < L.length; i += 5) all.push(sg * L[i]); all.sort((p, q) => p - q); m.bgL = all[all.length >> 1]; }
        const onMin = Math.min(...sOn), offMax = Math.max(...sOff);
        const onSorted = sOn.slice().sort((p, q) => p - q), onMed = onSorted[onSorted.length >> 1];
        // y los prendidos tienen que verse parejos (un segmento "fantasma" apagado se ve más débil)
        if (onMin < m.bgL + (onMed - m.bgL) * 0.55) { if (globalThis.DBG) console.log('onseg debil', ch); return false; }
        if (offMax > m.bgL + (onMin - m.bgL) * 0.6) { if (globalThis.DBG) console.log('offseg', ch, onMin, offMax, m.bgL); return false; }
        return true;
      };
      let ch;
      if (opts.size === 1) {
        ch = [...opts][0];
        if (lumOk(ch) === false) return null;
      } else {
        // dudoso (ej. 0 u 8): decide la foto, solo si exactamente una de las opciones cuadra con ella
        const good = [...opts].filter(c => lumOk(c) === true);
        if (good.length !== 1) { if (globalThis.DBG) console.log("bad/unsure", segs.map(v => v.toFixed(2)).join(","), [...opts], good); return null; }
        ch = good[0];
      }
      chars.push({ ch, x0: r.x0, x1: r.x1 });
    }
    if (!chars.length) return null;
    // Candados contra números perdidos (lo peor: leer 2.5 cuando dice 2.80):
    const fx0 = chars[0].x0, lx1 = chars[chars.length - 1].x1;
    // 1) entre el primer y el último número no puede haber pedazos de otro número que no se leyó
    for (const r of skipped) if (r.x1 > fx0 && r.x0 < lx1 && r.y1 - r.y0 + 1 >= H * 0.25) { if (globalThis.DBG) console.log('guard1'); return null; }
    // 2) justo antes o después tampoco (un número que no se entendió completo)
    for (const r of skipped) if ((r.x1 <= fx0 && fx0 - r.x1 < digW * 1.2) && r.y1 - r.y0 + 1 >= H * 0.45) { if (globalThis.DBG) console.log('guard2a'); return null; }
    for (const r of skipped) if ((r.x0 >= lx1 && r.x0 - lx1 < digW * 0.8) && r.y1 - r.y0 + 1 >= H * 0.6) { if (globalThis.DBG) console.log('guard2b'); return null; }
    // 3) un número cortado por la orilla del recuadro, pegado al primero o al último
    for (const c of edgeComps) {
      let cx0 = 1e9, cx1 = -1, inBandPx = 0;
      for (const p of c.px) { const [x, y] = sx(p); if (y < top || y > bot) continue; inBandPx++; if (x < cx0) cx0 = x; if (x > cx1) cx1 = x; }
      if (inBandPx < H * H * 0.02) continue;
      const near = (cx1 >= fx0 - digW * 1.3 && cx1 < fx0) || (cx0 <= lx1 + digW * 1.3 && cx0 > lx1);
      const ch = c.y1 - c.y0 + 1, cw = c.x1 - c.x0 + 1;
      if (near && ch < H * 1.15 && ch > H * 0.4 && cw < digW * 1.5) { if (globalThis.DBG) console.log('guard3'); return null; }
    }
    // 5) todos los números tienen que verse igual de fuertes: un número "fantasma" (segmentos apagados
    //    que se ven un poco, en LED y VFD) es más débil que los de verdad
    if (m.gray) {
      const G = m.gray, sg = m.dark ? -1 : 1, all = [];
      for (let i = 0; i < G.length; i += 7) all.push(sg * G[i]);
      all.sort((a, b) => a - b);
      const bgv = all[all.length >> 1], str = [];
      for (const c of chars) {
        let sum = 0, n = 0;
        for (let y = top; y <= bot; y++) for (let x = c.x0; x <= c.x1; x++) if (sm[y * W2 + x]) { const xo = Math.round(x - off - bestS * (y - cy)); if (xo >= 0 && xo < w) { sum += sg * G[y * w + xo]; n++; } }
        str.push(n ? sum / n - bgv : 0);
      }
      const mx = Math.max(...str);
      if (str.some(v => v < mx * 0.6)) { if (globalThis.DBG) console.log('weak', str.map(v=>v.toFixed(0)).join(',')); return null; }
    }
    // 4) los números van parejos: si entre dos hay un hueco como de un número entero, falta uno
    for (let i = 1; i < chars.length; i++) if (chars[i].x0 - chars[i - 1].x1 > digW * 0.9 && chars[i].x1 - chars[i].x0 + 1 >= digW * 0.55) { if (globalThis.DBG) console.log('guard4'); return null; }
    // Punto pegado a la esquina de abajo del número (pantallas LCD como la Vision Tech): no sale como
    // manchita aparte. Se ve porque abajo la tinta se sale a la derecha más que la rayita de la derecha
    // del número. Solo si no se encontró ningún punto y lo hace exactamente un número.
    const hasDot = i => dots.some(d => d > chars[i].x1 - H * 0.02 && d < chars[i + 1].x0 + H * 0.02);
    if (chars.length > 1 && !chars.some((c, i) => i < chars.length - 1 && hasDot(i))) {
      const cand = [];
      for (let i = 0; i < chars.length - 1; i++) {
        if (chars[i].ch === '1') continue;
        const rightmost = (y0, y1, xa, xb) => { let r = -1; for (let y = Math.round(y0); y <= Math.round(y1); y++) for (let x = xa; x <= xb; x++) if (rawAt(x, y) && x > r) r = x; return r; };
        const cR = rightmost(top + H * 0.6, top + H * 0.78, chars[i].x0, chars[i].x1);
        const bR = rightmost(bot - H * 0.1, bot, chars[i].x0, chars[i + 1].x0 - 2);
        if (cR >= 0 && bR - cR >= H * 0.05 && bR - cR <= H * 0.3) cand.push([i, (cR + bR) / 2]);
      }
      if (cand.length === 1) dots.push(cand[0][1] > chars[cand[0][0]].x1 ? cand[0][1] : chars[cand[0][0]].x1);
    }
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

  // Lee directo de la imagen a color (RGBA del canvas). Reconoce el tipo de pantalla:
  //  - LED roja (Xtremepower): el brillo rojo de la cámara llena todo el vidrio, así que el número se
  //    saca de lo MÁS brillante de lo rojo (el centro del segmento es casi blanco: rojo alto y algo de verde)
  //  - LCD (Vision Tech, fondo azul claro y números oscuros): números oscuros en gris
  function readRGBA(d, w, h) {
    const n = w * h;
    // ¿pantalla de color que brilla (LED / VFD: roja, verde, azul, ámbar…)? Se busca el color que más
    // se repite entre los pixeles bien coloreados.
    const hueOf = (r, g, b, minSat) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx - mn < 30 || mx < 100 || (mx - mn) / mx < minSat) return -1;
      let hh = mx === r ? (g - b) / (mx - mn) : mx === g ? 2 + (b - r) / (mx - mn) : 4 + (r - g) / (mx - mn); hh = (hh * 60 + 360) % 360; return Math.floor(hh / 30); };
    const hist = new Int32Array(12); let colored = 0, colLum = 0, colMax = 0;
    for (let i = 0; i < d.length; i += 4) { const hb = hueOf(d[i], d[i + 1], d[i + 2], 0.6); if (hb >= 0) { hist[hb]++; colored++; colLum += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; colMax += Math.max(d[i], d[i + 1], d[i + 2]); } }
    let dom = 0; for (let b = 1; b < 12; b++) if (hist[b] > hist[dom]) dom = b;
    const tries = [], masks = [];
    const lum = new Uint8Array(n);
    for (let i = 0, j = 0; j < n; i += 4, j++) lum[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    // (en LED lo de color es lo que brilla; en una LCD azul los números de color son lo oscuro)
    const lumSorted = Uint8Array.from(lum).sort();
    const isLed = colored > n * 0.04 && hist[dom] > colored * 0.35 && colMax / colored > lumSorted[n >> 1] + 40;
    if (colored > n * 0.02) {
      // solo cuenta lo que es de ESE color (los reflejos blancos de la luz no cuentan). El centro del
      // segmento sale casi blanco en la cámara (saturado), por eso se suma el 2º canal más fuerte.
      const ok = new Uint8Array(n), mxs = [];
      for (let i = 0, j = 0; j < n; i += 4, j++) {
        const hb = hueOf(d[i], d[i + 1], d[i + 2], 0.18);
        if (hb >= 0 && (Math.abs(hb - dom) <= 1 || Math.abs(hb - dom) === 11)) { ok[j] = 1; mxs.push(Math.max(d[i], d[i + 1], d[i + 2])); }
      }
      mxs.sort((a, b) => a - b);
      const Cmax = mxs[Math.floor(mxs.length * 0.98)];
      // centros quemados (blancos) de un segmento: quedan como hoyitos rodeados de color. Se rellenan.
      // Un reflejo blanco grande no queda encerrado, así que no se rellena.
      // (primero se cierra un poquito lo de color para que el granito de la cámara no abra caminos)
      const okc = new Uint8Array(n);
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const q = y * w + x; if (ok[q] || ok[q - 1] + ok[q + 1] + ok[q - w] + ok[q + w] >= 2) okc[q] = 1; }
      const reach = new Uint8Array(n), st = [];
      for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { const q = y * w + x; if (!okc[q] && !reach[q]) { reach[q] = 1; st.push(q); } }
      for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { const q = y * w + x; if (!okc[q] && !reach[q]) { reach[q] = 1; st.push(q); } }
      while (st.length) { const q = st.pop(), x = q % w, y = (q - x) / w;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const r2 = yy * w + xx; if (!okc[r2] && !reach[r2]) { reach[r2] = 1; st.push(r2); } } }
      const hole = new Uint8Array(n);
      for (let j = 0; j < n; j++) if (!okc[j] && !reach[j] && lum[j] > 150) hole[j] = 1;
      const led = new Uint8Array(n);
      for (let i = 0, j = 0; j < n; i += 4, j++) {
        if (hole[j]) { led[j] = 255; continue; }
        if (!ok[j]) continue;
        const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mid = r + g + b - mx - Math.min(r, g, b);
        led[j] = Math.min(255, Math.max(0, mx - (Cmax - 70)) * 2 + Math.min(mid, 105));
      }
      tries.push([led, false, 0.45, true]);
      const lb = blur(led, w, h), vals = [];
      for (let j = 0; j < n; j++) if (lb[j] > 0) vals.push(lb[j]);
      if (vals.length > 50) {
        const th = otsu(Uint8Array.from(vals));
        for (const extra of [0, 0.35]) {
          const t2 = th + extra * (255 - th) * 0.5, mm = new Uint8Array(n);
          for (let j = 0; j < n; j++) mm[j] = lb[j] > t2 ? 1 : 0;
          mm.gray = lb; mm.dark = false; mm.color = true;
          masks.push(mm);
        }
      }
    }
    // Siempre también por brillo normal (números oscuros sobre claro o claros sobre oscuro). Si la
    // cámara quemó el centro de un segmento LED (se ve blanco) el color no lo ve, y si hay un reflejo
    // blanco el brillo se equivoca: por eso todas las formas que lean algo tienen que coincidir.
    tries.push([lum, false, 0.45]);
    if (!isLed) tries.push([lum, true, 0.25], [lum, true, 0.45]);
    // se prueban todas las formas; si dos lecturas no coinciden, no se confía en ninguna
    const got = [];
    for (const [g, dark, k, color] of tries) { const mm = localMask(blur(g, w, h), w, h, dark, k); mm.color = !!color; masks.push(mm); }
    let gotColor = false;
    for (const mm of masks) {
      mm.lum = lum; if (mm.dark == null) mm.dark = false;
      const t = toWeight(readMask(mm, w, h));
      if (t) { got.push(t); if (mm.color) gotColor = true; }
    }
    // pantalla LED de color: lo leído por brillo solo vale si lo leído por color dice lo mismo
    // (un reflejo blanco engaña al brillo, no al color)
    if (isLed && got.length && !gotColor) return '';
    // reflejo blanco grande (luz del techo, linterna) en una pantalla LED: tapa números, no se lee
    if (isLed && got.length) {
      let glare = 0;
      for (let i = 0, j = 0; j < n; i += 4, j++) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); if (lum[j] > 215 && (mx - mn) / mx < 0.1) glare++; }
      if (glare > n * 0.01) return '';
    }
    // si dos formas de leer dan números distintos, no se confía en ninguna
    if (!got.length || got.some(t => t !== got[0])) return '';
    return got[0];
  }

  // Convierte lo leído en un peso válido o '' si no tiene sentido. Sirve para cualquier báscula:
  // siempre con punto decimal y de 1 a 3 decimales (ej. 2.8, 2.80, 2.800). Que el número de decimales
  // sea siempre el mismo en la misma báscula lo revisa la página (ver scaleFormatOk).
  function toWeight(t) {
    t = String(t || '').replace(/[^0-9.]/g, '').replace(/^\.+|\.+$/g, '');
    if (!/^\d{1,3}\.\d{1,3}$/.test(t)) return '';
    if (/^0\d/.test(t)) return '';
    const v = parseFloat(t);
    if (!(v > 0) || v > 999) return '';
    return t; // tal cual se ve (con sus decimales), ej. "2.80"
  }

  // ===== Lectura automática de la pantalla completa =====
  // Muchas básculas tienen varios recuadros (WEIGHT, UNIT PRICE, TOTAL PRICE). Aquí no hace falta
  // poner solo el número del peso: se buscan las franjas donde hay números, se lee cada una por su
  // lado, y se ignoran las que marcan 0.00 (unit price y total price siempre están en cero).
  // El peso es el recuadro que tiene un valor; si hay más de uno con valor, el de más arriba.
  // recorta (x0,y0)-(x1,y1), achica a maxW de ancho y endereza si la foto está torcida (slope = y/x)
  function sub(d, w, x0, y0, x1, y1, maxW, slope, up) {
    const h = d.length / 4 / w;
    const sw = x1 - x0, sh = y1 - y0, z = up ? maxW / sw : Math.min(1, maxW / sw);
    const ow = Math.max(1, Math.round(sw * z)), oh = Math.max(1, Math.round(sh * z));
    const o = new Uint8ClampedArray(ow * oh * 4);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, a = Math.atan(slope || 0), ca = Math.cos(a), sa = Math.sin(a);
    for (let y = 0; y < oh; y++) {
      for (let x = 0; x < ow; x++) {
        const dx = x0 + x / z - cx, dy = y0 + y / z - cy;
        const xx = Math.round(cx + dx * ca - dy * sa), yy = Math.round(cy + dx * sa + dy * ca), t = (y * ow + x) * 4;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) { o[t + 3] = 255; continue; }
        const s = (yy * w + xx) * 4;
        o[t] = d[s]; o[t + 1] = d[s + 1]; o[t + 2] = d[s + 2]; o[t + 3] = 255;
      }
    }
    // foto oscura (poca luz): se sube el brillo para que lo más fuerte llegue casi a blanco
    const hist = new Uint32Array(256);
    for (let i = 0; i < o.length; i += 4) hist[Math.max(o[i], o[i + 1], o[i + 2])]++;
    let acc = 0, top = 255; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= ow * oh * 0.005) { top = v; break; } }
    if (top > 40 && top < 235) { const k = 245 / top; for (let i = 0; i < o.length; i += 4) { o[i] *= k; o[i + 1] *= k; o[i + 2] *= k; } }
    return { d: o, w: ow, h: oh };
  }
  // franjas (de arriba a abajo) donde hay "tinta": lo que brilla de color (LED) o lo oscuro (LCD)
  function bands(d, w, h) {
    const n = w * h, lum = new Uint8Array(n);
    for (let i = 0, j = 0; j < n; i += 4, j++) lum[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    const maps = [];
    // LED: solo lo MÁS brillante de lo de color (el centro de los segmentos prendidos). El brillo
    // rojo que llena el vidrio no cuenta, si no las 3 pantallas se ven como una sola mancha.
    const mxs = [];
    for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); if (mx > 100 && (mx - mn) / mx > 0.45) mxs.push(mx); }
    if (mxs.length > n * 0.01) {
      mxs.sort((a, b) => a - b);
      const lim = Math.max(90, mxs[Math.floor(mxs.length * 0.97)] - 30);
      const led = new Uint8Array(n); let nl = 0;
      for (let i = 0, j = 0; j < n; i += 4, j++) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); if (mx >= lim && (mx - mn) / mx > 0.15) { led[j] = 1; nl++; } }
      if (nl > n * 0.003) maps.push(led);
    }
    // LCD: lo oscuro (umbral de Otsu)
    const th = otsu(lum), dk = new Uint8Array(n);
    for (let j = 0; j < n; j++) if (lum[j] < th - 10) dk[j] = 1;
    maps.push(dk);
    const out = [];
    maps.forEach((m, mi) => {
      const prof = new Float64Array(h);
      for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) s += m[y * w + x]; prof[y] = s; }
      let mx = 0; for (let y = 0; y < h; y++) mx = Math.max(mx, prof[y]);
      if (!mx) return;
      const cut = Math.max(2, mx * 0.12), gapMax = Math.max(2, Math.round(h * 0.012));
      let cur = null, gap = 0;
      const runs = [];
      for (let y = 0; y < h; y++) {
        if (prof[y] >= cut) { if (cur && gap <= gapMax) cur.y1 = y; else { cur = { y0: y, y1: y }; runs.push(cur); } gap = 0; }
        else gap++;
      }
      for (const r of runs) {
        const bh = r.y1 - r.y0 + 1;
        if (bh < Math.max(10, h * 0.04) || bh > h * 0.8) continue;
        // columnas con tinta dentro de la franja (para no meter teclado ni bordes)
        const col = new Int32Array(w);
        for (let y = r.y0; y <= r.y1; y++) for (let x = 0; x < w; x++) col[x] += m[y * w + x];
        let cmax = 0; for (let x = 0; x < w; x++) cmax = Math.max(cmax, col[x]);
        let x0 = 0, x1 = w - 1;
        while (x0 < w && col[x0] < cmax * 0.08) x0++;
        while (x1 > x0 && col[x1] < cmax * 0.08) x1--;
        if (x1 - x0 < bh * 0.5) continue;
        // inclinación de la franja (foto torcida): recta por el centro de la tinta de cada columna
        let sx = 0, sy = 0, sxx = 0, sxy = 0, k = 0;
        for (let x = x0; x <= x1; x++) {
          let s = 0, c = 0; for (let y = r.y0; y <= r.y1; y++) if (m[y * w + x]) { s += y; c++; }
          if (c >= 2) { const yc = s / c; sx += x; sy += yc; sxx += x * x; sxy += x * yc; k++; }
        }
        const den = k * sxx - sx * sx, slope = k > 10 && den ? (k * sxy - sx * sy) / den : 0;
        const py = Math.round(bh * 0.35), px = Math.round(bh * 0.5);
        out.push({ mi, slope: Math.abs(slope) > 0.02 && Math.abs(slope) < 0.3 ? slope : 0, x0: Math.max(0, x0 - px), x1: Math.min(w, x1 + px + 1), y0: Math.max(0, r.y0 - py), y1: Math.min(h, r.y1 + py + 1) });
      }
    });
    // primero las franjas de la pantalla LED (si hay), cada grupo de arriba a abajo
    out.sort((a, b) => (a.mi - b.mi) || (a.y0 - b.y0));
    return out;
  }
  // ===== Pantallas LCD con marco oscuro (Vision Tech) =====
  // El marco azul oscuro alrededor del vidrio es casi tan oscuro como los números (con la luz apagada
  // el vidrio también es gris oscuro), así que buscando "lo oscuro" se juntaba todo y no se leía nada.
  // Pero el vidrio siempre tiene un borde blanco alrededor (o, con la luz prendida, el vidrio mismo
  // brilla). Se buscan esas manchas claras con forma de rectángulo ancho y se lee solo lo de adentro.
  function lcdWindows(d, w, h) {
    const n = w * h, lum = new Uint8Array(n);
    for (let i = 0, j = 0; j < n; i += 4, j++) lum[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    const th0 = otsu(lum), out = [];
    for (const th of [th0, th0 + (255 - th0) * 0.35]) {
      const m = new Uint8Array(n);
      for (let j = 0; j < n; j++) m[j] = lum[j] > th ? 1 : 0;
      for (const c of components(m, w, h)) {
        const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1, ar = bw / bh, fill = c.px.length / (bw * bh);
        if (bw < w * 0.22 || bh < h * 0.08 || ar < 1.5 || ar > 5 || c.px.length < n * 0.004) continue;
        if (bw > w * 0.985 && bh > h * 0.9) continue; // toda la foto
        // ¿aro (borde blanco con el vidrio oscuro adentro) o mancha llena (vidrio con la luz prendida)?
        const ring = fill < 0.45;
        // un aro de verdad tiene el centro vacío (no claro)
        if (ring) {
          let cen = 0, tot = 0;
          for (let y = Math.round(c.y0 + bh * 0.3); y <= c.y0 + bh * 0.7; y += 2) for (let x = Math.round(c.x0 + bw * 0.2); x <= c.x0 + bw * 0.8; x += 2) { tot++; cen += m[y * w + x]; }
          if (!tot || cen / tot > 0.5) continue;
        } else if (fill < 0.55) continue;
        let x0, x1, y0, y1, ringSlope = null;
        if (ring) {
          // se mide el grosor del borde blanco en cada lado (en la parte del medio) y se recorta justo
          // por dentro: los números llegan casi hasta el borde del vidrio
          const med = a => { a.sort((p, q) => p - q); return a.length ? a[a.length >> 1] : 0; };
          // (desde el centro del vidrio hacia afuera, hasta topar con el borde blanco: así las letras
          // blancas que hay afuera del borde no confunden)
          const tT = [], tB = [], tL = [], tR = [], topPts = [];
          const ym = Math.round(c.y0 + bh * 0.5), xm = Math.round(c.x0 + bw * 0.5);
          for (let x = Math.round(c.x0 + bw * 0.12); x <= c.x0 + bw * 0.88; x += 2) {
            let y = ym; while (y > c.y0 && !m[y * w + x]) y--; if (y > c.y0) { topPts.push([x, y]); if (x >= c.x0 + bw * 0.3 && x <= c.x0 + bw * 0.7) tT.push(y); }
            y = ym; while (y < c.y1 && !m[y * w + x]) y++; if (y < c.y1 && x >= c.x0 + bw * 0.3 && x <= c.x0 + bw * 0.7) tB.push(y);
          }
          for (let y = Math.round(c.y0 + bh * 0.3); y <= c.y0 + bh * 0.7; y += 2) {
            let x = xm; while (x > c.x0 && !m[y * w + x]) x--; if (x > c.x0) tL.push(x);
            x = xm; while (x < c.x1 && !m[y * w + x]) x++; if (x < c.x1) tR.push(x);
          }
          if (tT.length < 3 || tB.length < 3 || tL.length < 3 || tR.length < 3) continue;
          // inclinación: recta por el borde de arriba (por dentro)
          let sx = 0, sy = 0, sxx = 0, sxy = 0; const k = topPts.length;
          const tm = med(topPts.map(p => p[1])), lim = bh * 0.08;
          let kk = 0; for (const [x, y] of topPts) if (Math.abs(y - tm) < lim + Math.abs(x - xm) * 0.3) { sx += x; sy += y; sxx += x * x; sxy += x * y; kk++; }
          const den = kk * sxx - sx * sx; ringSlope = kk > 10 && den ? (kk * sxy - sx * sy) / den : 0;
          const g = Math.max(1, Math.round(bh * 0.015));
          y0 = med(tT) + 1 + g; y1 = med(tB) - g; x0 = med(tL) + g; x1 = med(tR) - g;
        } else {
          const ins = Math.max(2, bh * 0.03);
          x0 = Math.round(c.x0 + ins); x1 = Math.round(c.x1 - ins); y0 = Math.round(c.y0 + ins); y1 = Math.round(c.y1 - ins);
        }
        if (x1 - x0 < 20 || y1 - y0 < 12) continue;
        // misma ventana encontrada con otro umbral
        if (out.some(o => Math.abs(o.x0 - x0) < bw * 0.06 && Math.abs(o.x1 - x1) < bw * 0.06 && Math.abs(o.y0 - y0) < bh * 0.12 && Math.abs(o.y1 - y1) < bh * 0.12)) continue;
        // inclinación (foto torcida): borde de arriba de la mancha, de izquierda a derecha
        let sx = 0, sy = 0, sxx = 0, sxy = 0, k = 0;
        const yLim = c.y0 + bh * 0.3, topY = new Int32Array(w).fill(-1);
        for (const p of c.px) { const x = p % w, y = (p - x) / w; if (y <= yLim && (topY[x] < 0 || y < topY[x])) topY[x] = y; }
        for (let x = Math.round(c.x0 + bw * 0.1); x <= c.x1 - bw * 0.1; x++) if (topY[x] >= 0) { sx += x; sy += topY[x]; sxx += x * x; sxy += x * topY[x]; k++; }
        const den = k * sxx - sx * sx, slope = ringSlope !== null ? ringSlope : k > 10 && den ? (k * sxy - sx * sy) / den : 0;
        out.push({ x0, y0, x1, y1, ring, area: (x1 - x0) * (y1 - y0), slope: Math.abs(slope) > 0.015 && Math.abs(slope) < 0.35 ? slope : 0 });
      }
    }
    // primero los aros (borde blanco del vidrio), y de cada tipo las más chicas (el vidrio está dentro
    // del marco crema de la báscula)
    out.sort((a, b) => (b.ring - a.ring) || (a.area - b.area));
    return out.slice(0, 8);
  }
  // pone un margen del color del fondo del vidrio alrededor del recorte: los números de esta pantalla
  // llegan casi hasta el borde del vidrio, y lo que toca la orilla del recorte no se cuenta
  function pad(s) {
    const m = Math.max(4, Math.round(s.h * 0.1)), W = s.w + 2 * m, H = s.h + 2 * m, o = new Uint8ClampedArray(W * H * 4);
    const ch = [[], [], []];
    for (let i = 0; i < s.d.length; i += 16) for (let k = 0; k < 3; k++) ch[k].push(s.d[i + k]);
    const bg = ch.map(a => { a.sort((p, q) => p - q); return a[Math.floor(a.length * 0.6)]; });
    for (let i = 0; i < o.length; i += 4) { o[i] = bg[0]; o[i + 1] = bg[1]; o[i + 2] = bg[2]; o[i + 3] = 255; }
    for (let y = 0; y < s.h; y++) o.set(s.d.subarray(y * s.w * 4, (y + 1) * s.w * 4), ((y + m) * W + m) * 4);
    // las orillas de los lados y de abajo se borran (ahí solo hay sombras del borde del vidrio; arriba
    // no, porque ahí llegan los números)
    const ex = Math.round(s.w * 0.025), eb = Math.round(s.h * 0.04);
    for (let y = m; y < m + s.h; y++) for (let x = m; x < m + s.w; x++) {
      if (x - m >= ex && x - m < s.w - ex && y - m < s.h - eb) continue;
      const i = (y * W + x) * 4; o[i] = bg[0]; o[i + 1] = bg[1]; o[i + 2] = bg[2];
    }
    return { d: o, w: W, h: H };
  }
  // Empareja la luz del vidrio: con la luz apagada un lado se ve más oscuro que el otro (sombras,
  // reflejos), y eso confunde. Se saca el "fondo" de cada zona (lo más claro alrededor, que borra
  // los números) y se divide entre él: el fondo queda blanco parejo y los números oscuros.
  function flatten(s) {
    const w = s.w, h = s.h, n = w * h, L = new Uint8Array(n);
    for (let j = 0; j < n; j++) L[j] = (s.d[j * 4] * 299 + s.d[j * 4 + 1] * 587 + s.d[j * 4 + 2] * 114) / 1000;
    const r = Math.max(3, Math.round(h * 0.09));
    const maxF = (src, horiz) => { const o = new Uint8Array(n);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0;
        if (horiz) { for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) if (src[y * w + k] > m) m = src[y * w + k]; }
        else { for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) if (src[k * w + x] > m) m = src[k * w + x]; }
        o[y * w + x] = m; }
      return o; };
    let bg = maxF(maxF(L, true), false);
    for (let i = 0; i < 2; i++) bg = blur(bg, w, h);
    const o = new Uint8ClampedArray(n * 4);
    for (let j = 0; j < n; j++) { const v = Math.min(255, (L[j] / Math.max(20, bg[j])) * 255); o[j * 4] = o[j * 4 + 1] = o[j * 4 + 2] = v; o[j * 4 + 3] = 255; }
    return { d: o, w, h };
  }
  // Lee una ventana de LCD ya emparejada (fondo blanco, números oscuros) con varios umbrales fijos.
  // Vale solo si al menos 2 umbrales leen lo mismo y ninguno lee otra cosa.
  function readFlat(f) {
    const { w, h } = f, n = w * h, L = new Uint8Array(n);
    for (let j = 0; j < n; j++) L[j] = f.d[j * 4];
    const g = blur(L, w, h), got = [];
    for (const t of [0.46, 0.5, 0.54, 0.58, 0.62, 0.66, 0.7]) {
      const m = new Uint8Array(n), cut = 255 * t;
      for (let j = 0; j < n; j++) m[j] = g[j] < cut ? 1 : 0;
      m.gray = g; m.lum = L; m.dark = true; m.global = m;
      const r = toWeight(readMask(m, w, h));
      if (globalThis.DBG) console.log('  flat', t, '->', r);
      if (r) got.push(r);
    }
    if (got.length < 2 || got.some(t => t !== got[0])) return '';
    return got[0];
  }
  function readLcd(d, w, h) {
    for (const r of lcdWindows(d, w, h)) {
      const s = pad(sub(d, w, r.x0, r.y0, r.x1, r.y1, 360, r.slope, true)); // (de lejos se agranda)
      const t = readFlat(flatten(s));
      if (t) return t;
    }
    // sin borde blanco a la vista (la cámara está tan cerca que solo se ve el vidrio): todo el recuadro
    return readFlat(flatten(pad(sub(d, w, 0, 0, w, h, 360, 0, true))));
  }

  function readAuto(d, w, h) {
    // primero como siempre (así la báscula roja sigue igual); si no sale nada, como pantalla LCD con
    // marco oscuro (Vision Tech)
    return readBands(d, w, h) || (looksLed(d) ? '' : readLcd(d, w, h));
  }
  // ¿pantalla de LED roja/naranja/verde prendida? (mucho color fuerte y brillante). Las LCD no brillan
  // así (la azul con la luz prendida es azul clarito y no cuenta como rojo/verde).
  function looksLed(d) {
    let c = 0;
    for (let i = 0; i < d.length; i += 16) {
      const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (mx > 150 && (mx - mn) / mx > 0.5 && mx !== b) c++;
    }
    return c > (d.length / 16) * 0.05;
  }
  function readBands(d, w, h) {
    const bs = bands(d, w, h), tried = [];
    for (const b of bs) {
      // misma franja ya probada (sale en el mapa LED y en el oscuro)
      if (tried.some(t => Math.abs(t.y0 - b.y0) < (b.y1 - b.y0) * 0.3 && Math.abs(t.y1 - b.y1) < (b.y1 - b.y0) * 0.3)) continue;
      tried.push(b);
      const s = sub(d, w, b.x0, b.y0, b.x1, b.y1, 360, b.slope);
      const t = readRGBA(s.d, s.w, s.h); // toWeight ya descarta 0.00
      if (t) return t;
    }
    // si no se encontraron franjas (o solo una), se prueba todo el recuadro (como antes)
    return bs.length > 1 ? '' : readRGBA(d, w, h);
  }

  root.CLSScale = { read, readRGBA, readAuto, toWeight };
})(typeof window !== 'undefined' ? window : globalThis);
