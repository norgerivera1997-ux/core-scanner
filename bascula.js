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
    const comps = components(m, w, h).filter(c => {
      const cw = c.x1 - c.x0 + 1, ch = c.y1 - c.y0 + 1;
      if (c.px.length < minA) return false;
      if (c.x0 <= 0 || c.y0 <= 0 || c.x1 >= w - 1 || c.y1 >= h - 1) return false; // borde de la pantalla, sombras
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
    let runs = runsOf(comps, 1).filter(r => r.y1 - r.y0 + 1 <= h * 0.85);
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

    // Números pegados (el brillo de las pantallas LED los une): si un grupo es mucho más ancho que un
    // número, se corta en las columnas con menos pixeles cerca de donde debería ir cada corte.
    {
      const cnt = new Int32Array(W2);
      for (const c of inBand) for (const p of c.px) cnt[sx(p)[0]]++;
      const unit = H * 0.5, out = [];
      for (const r of runs) {
        const rw = r.x1 - r.x0 + 1, k = Math.round(rw / unit);
        if (r.y1 - r.y0 + 1 < H * 0.55 || k < 2 || rw < unit * 1.45) { out.push(r); continue; }
        let x0 = r.x0;
        for (let i = 1; i < k; i++) {
          const want = r.x0 + (rw * i) / k, lo = Math.round(want - rw / k * 0.3), hi = Math.round(want + rw / k * 0.3);
          let bx = lo; for (let x = lo; x <= hi; x++) if (cnt[x] < cnt[bx]) bx = x;
          out.push({ x0, x1: bx - 1, y0: r.y0, y1: r.y1 }); x0 = bx + 1;
        }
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
    const chars = [];
    // ancho normal de un número (los "1" son mucho más flacos). Hay pantallas de números altos y flacos
    // (ej. Vision Tech), así que se compara con el número más ancho y no solo con el alto.
    let digW = 0;
    for (const r of runs) if (r.y1 - r.y0 + 1 >= H * 0.55) digW = Math.max(digW, r.x1 - r.x0 + 1);
    digW = Math.max(digW, H * 0.3);
    // Rayitas flacas sueltas en las orillas (la "l" de "lb", el borde de la pantalla): el último número
    // nunca es un 1 (la báscula termina en 0 o 5), y un 1 al principio va pegadito al siguiente número.
    {
      const big = runs.filter(r => r.y1 - r.y0 + 1 >= H * 0.55);
      while (big.length > 1 && big[big.length - 1].x1 - big[big.length - 1].x0 + 1 < digW * 0.55) runs.splice(runs.indexOf(big.pop()), 1);
      while (big.length > 1 && big[0].x1 - big[0].x0 + 1 < digW * 0.55 && big[1].x0 - big[0].x1 > digW * 0.9) runs.splice(runs.indexOf(big.shift()), 1);
    }
    for (const r of runs) {
      const e = r.y1 - r.y0 + 1;
      if (e < H * 0.55) continue; // letras chicas (lb, kg, oz) u otra cosa
      // punto decimal pegado al número (a la derecha o a la izquierda): se separa
      let n = 0; while (r.x1 - n > r.x0 && lowOnly(r.x1 - n)) n++;
      if (n >= H * 0.04 && n <= H * 0.3) { dots.push(r.x1 - n / 2); r.x1 -= n; while (r.x1 > r.x0 && colTop(r.x1) < 0) r.x1--; }
      n = 0; while (r.x0 + n < r.x1 && lowOnly(r.x0 + n)) n++;
      if (n >= H * 0.04 && n <= H * 0.3) { dots.push(r.x0 + n / 2); r.x0 += n; while (r.x0 < r.x1 && colTop(r.x0) < 0) r.x0++; }
      const rw = r.x1 - r.x0 + 1;
      if (rw < digW * 0.55) {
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
              let best = -1e9;
              for (let y = Math.max(0, Math.round(top - H * 0.12)); y <= Math.round(top + H * 0.16); y++) { const v = gv(x, y); if (v !== null && v > best) best = v; }
              tot++; if (best > bgL + (inkL - bgL) * 0.6) hit++;
            }
            const lowHalf = hitRows(Math.round(cx0), cx1, Math.round(top + H * 0.6), Math.round(top + H * 0.95));
            is7 = tot >= 3 && hit / tot >= 0.75 && lowHalf < 0.2;
            // ni claramente 1 ni claramente 7: mejor no adivinar
            if (!is7 && tot >= 3 && hit / tot > 0.2) { if (globalThis.DBG) console.log('1o7?', hit, tot); return null; }
          }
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
      const unsure = [];
      segs.forEach((v, i) => { if (v > 0.3 && v < 0.72) unsure.push(i); });
      if (unsure.length > 2) { if (globalThis.DBG) console.log("unsure", segs.map(v => v.toFixed(2)).join(",")); return null; }
      const opts = new Set();
      for (let mask = 0; mask < (1 << unsure.length); mask++) {
        const bits = segs.map(v => (v >= 0.5 ? '1' : '0'));
        unsure.forEach((si, b) => { bits[si] = (mask >> b) & 1 ? '1' : '0'; });
        const c = SEG[bits.join('')]; if (c) opts.add(c);
      }
      if (opts.size !== 1) { if (globalThis.DBG) console.log("bad/unsure", segs.map(v => v.toFixed(2)).join(","), [...opts]); return null; }
      const ch = [...opts][0];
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

  // Lee directo de la imagen a color (RGBA del canvas). Reconoce el tipo de pantalla:
  //  - LED roja (Xtremepower): el brillo rojo de la cámara llena todo el vidrio, así que el número se
  //    saca de lo MÁS brillante de lo rojo (el centro del segmento es casi blanco: rojo alto y algo de verde)
  //  - LCD (Vision Tech, fondo azul claro y números oscuros): números oscuros en gris
  function readRGBA(d, w, h) {
    const n = w * h, rs = [];
    let redPx = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 110 && d[i] - d[i + 1] > 80) { redPx++; rs.push(d[i]); }
    const tries = [], masks = [];
    const lum = new Uint8Array(n);
    for (let i = 0, j = 0; j < n; i += 4, j++) lum[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    if (redPx > n * 0.04) {
      rs.sort((a, b) => a - b);
      const Rmax = rs[Math.floor(rs.length * 0.98)];
      const led = new Uint8Array(n), red = new Uint8Array(n);
      for (let i = 0, j = 0; j < n; i += 4, j++) {
        red[j] = d[i];
        led[j] = (d[i] > 110 && d[i] - d[i + 1] > 80) ? Math.min(255, Math.max(0, d[i] - (Rmax - 70)) * 2 + Math.min(d[i + 1], 105)) : 0;
      }
      tries.push([led, false, 0.45], [red, false, 0.45]);
      // además: umbral calculado solo con lo rojo (el vidrio negro no cuenta), a dos alturas
      const lb = blur(led, w, h), vals = [];
      for (let j = 0; j < n; j++) if (lb[j] > 0) vals.push(lb[j]);
      if (vals.length > 50) {
        const th = otsu(Uint8Array.from(vals));
        for (const extra of [0, 0.35]) {
          const t2 = th + extra * (255 - th) * 0.5, mm = new Uint8Array(n);
          for (let j = 0; j < n; j++) mm[j] = lb[j] > t2 ? 1 : 0;
          masks.push(mm);
        }
      }
    } else {
      // LCD: no tiene segmentos apagados que se vean, así que se puede aceptar lo gris claro (reflejos)
      tries.push([lum, true, 0.25], [lum, true, 0.45], [lum, false, 0.45]);
    }
    // se prueban todas las formas; si dos lecturas no coinciden, no se confía en ninguna
    const got = [];
    for (const [g, dark, k] of tries) masks.push(localMask(blur(g, w, h), w, h, dark, k));
    for (const mm of masks) {
      const t = toWeight(readMask(mm, w, h));
      if (t) got.push(t);
    }
    // gana la lectura que más se repite; si hay empate entre dos distintas, no se confía
    if (!got.length) return '';
    const cnt = {};
    for (const t of got) cnt[t] = (cnt[t] || 0) + 1;
    const best = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
    if (best.length > 1 && cnt[best[0]] === cnt[best[1]]) return '';
    return best[0];
  }

  // Convierte lo leído en un peso válido (lbs) o '' si no tiene sentido.
  // Las dos básculas del trabajo marcan SIEMPRE 2 decimales y suben de 0.05 en 0.05 lb
  // (ej. 2.80, 4.75, 56.90), así que una lectura como "2.1" o "4.13" es un error y se descarta.
  function toWeight(t) {
    t = String(t || '').replace(/[^0-9.]/g, '').replace(/^\.+|\.+$/g, '');
    if (!/^\d{1,3}\.\d[05]$/.test(t)) return '';
    if (/^0\d/.test(t)) return '';
    const v = parseFloat(t);
    if (!(v > 0) || v > 300) return '';
    return String(Math.round(v * 1000) / 1000);
  }

  root.CLSScale = { read, readRGBA, toWeight };
})(typeof window !== 'undefined' ? window : globalThis);
