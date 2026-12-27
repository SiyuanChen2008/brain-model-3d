// Name labels with leader lines: finds the best spot on each structure and lays the names out around the brain.
const SHORT = { 'Globus pallidus, external segment': 'Globus pallidus (outer)', 'Globus pallidus, internal segment': 'Globus pallidus (inner)', 'Fimbria of the hippocampus': 'Fimbria', 'Commissure of the fornix': 'Fornix commissure', 'Velum interpositum and nearby cisterns': 'Velum interpositum', 'Choroid plexus (lateral ventricle)': 'Choroid plexus', 'Interposed nuclei (emboliform and globose)': 'Interposed nuclei', 'Cerebellar white matter': 'White matter of the cerebellum', 'Stria medullaris of the thalamus': 'Stria medullaris' };
const SKIP = /not named|not subdivided|White matter surface|^White matter$|outside/i;
const short = n => { n = SHORT[n] ?? n; const code = /^(?:TE [\d.]+|(?=\S*[a-z]\S*[\dA-Z]|\S*\d)\S+), (.+)$/.exec(n); if (code) n = code[1][0].toUpperCase() + code[1].slice(1); return n.length > 34 ? n.slice(0, 32).replace(/[\s,(]+\S*$/, '') + ' …' : n; };

/** map: from BrainScene.map; o: {w, h, area:{l,t,r,b}, max, group(id)->string, keep:Set of ids, wide(text)->px, off:{l,t,r,b} a corner no name may cover} */
export function layout(map, o) {
  const { cols, rows, ids, names } = map, sx = o.w / cols, sy = o.h / rows, N = names.length, D = new Float32Array(ids.length), best = Array.from({ length: N }, () => ({ n: 0, d: 0, i: -1 }));
  const at = (i, j) => i < 0 || j < 0 || i >= cols || j >= rows ? 0 : ids[j * cols + i];
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  // distance to the edge of each structure, in two passes
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const k = j * cols + i, c = ids[k]; if (!c) continue; if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; if (c < 0) continue; let m = 1e9; for (const [a, b, w] of [[-1, 0, 1], [0, -1, 1], [-1, -1, 1.4], [1, -1, 1.4]]) m = Math.min(m, at(i + a, j + b) === c ? D[(j + b) * cols + i + a] + w : w); D[k] = m; }
  for (let j = rows - 1; j >= 0; j--) for (let i = cols - 1; i >= 0; i--) { const k = j * cols + i, c = ids[k]; if (c <= 0) continue; let m = D[k]; for (const [a, b, w] of [[1, 0, 1], [0, 1, 1], [1, 1, 1.4], [-1, 1, 1.4]]) m = Math.min(m, at(i + a, j + b) === c ? D[(j + b) * cols + i + a] + w : w); D[k] = m; const q = best[c]; q.n++; if (m > q.d) { q.d = m; q.i = k; } }
  if (x1 < x0) return [];
  const byName = new Map();
  best.forEach((q, c) => {
    if (!c || q.i < 0 || q.d < 1.6 || SKIP.test(names[c].name)) return;
    const p = names[c]; if (o.skip?.(p)) return; const x = (q.i % cols + .5) * sx, y = (Math.floor(q.i / cols) + .5) * sy; if (x < o.area.l || x > o.area.r || y < o.area.t || y > o.area.b) return;
    const sel = p.id && o.keep.has(p.id), g = p.id ? o.group(p.id) : '', w = sel ? 1e6 : { cortex: 1, areas: 3, cereb: 2, white: 1.4, vent: 2, stem: 2.4 }[g] ?? 4, L = { id: p.id, name: p.name, slice: p.slice, text: short(p.name), x, y, sel, score: w * Math.sqrt(q.n) * (q.d > 2.4 ? 1 : .6) };
    const old = byName.get(p.name); if (!old || L.score > old.score) byName.set(p.name, L);
  });
  let L = [...byName.values()].sort((a, b) => b.score - a.score).slice(0, o.max); if (!L.length) return L;
  for (const l of L) l.wide = Math.ceil(o.wide(l.text)) + 14;
  const box = { l: x0 * sx, r: (x1 + 1) * sx, t: y0 * sy, b: (y1 + 1) * sy }, A = o.area, gap = o.gap ?? 30, F = o.off, H = 16, over = (a, b) => !!F && a < F.r && b > F.l, inF = (y, a, b) => over(a, b) && y + H > F.t && y - H < F.b;
  if (Math.min(box.r, A.r) - Math.max(box.l, A.l) > (A.r - A.l) * .97 && o.close) { // zoomed in: each name stands beside its part
    const out = [], hit = (x, y, w) => out.some(q => Math.abs(q.ly - y) < gap - 2 && x < q.x1 + 8 && x + w > q.x0 - 8);
    for (const l of L) {
      search: for (const d of [0, 1, -1, 2, -2]) for (const right of l.x < (A.l + A.r) / 2 + 60 ? [true, false] : [false, true]) {
        const y = l.y + d * gap, x = right ? l.x + 30 : l.x - 30 - l.wide; if (x < A.l || x + l.wide > A.r || y < A.t + 14 || y > A.b - 14 || inF(y, x, x + l.wide) || hit(x, y, l.wide)) continue;
        Object.assign(l, { lx: right ? l.x + 30 : l.x - 30, ly: y, x0: x, x1: x + l.wide, align: right ? 'l' : 'r' }); l.path = [[l.lx, y], [l.x, l.y]]; out.push(l); break search;
      }
    }
    return out;
  }
  if (o.small || (A.b - A.t) > (A.r - A.l) * 1.12) { // tall screens: names above and below
    const mid = (Math.max(box.t, A.t) + Math.min(box.b, A.b)) / 2, out = [];
    for (const up of [true, false]) {
      const lines = [], edge = up ? Math.max(box.t - 22, A.t + 3 * gap) : Math.min(box.b + 22, A.b - 3 * gap);
      for (const l of L.filter(l => (l.y < mid) === up).sort((a, b) => up ? b.y - a.y : a.y - b.y)) {
        for (let k = 0; k < 3; k++) { const row = lines[k] ??= [], y = edge + (up ? -1 : 1) * k * gap; l.lx = Math.min(Math.max(l.x, A.l + l.wide / 2 + 6), A.r - l.wide / 2 - 6); if (inF(y, l.lx - l.wide / 2, l.lx + l.wide / 2)) l.lx = F.l - l.wide / 2; if (l.lx < A.l + l.wide / 2) continue; if (row.some(q => Math.abs(q.lx - l.lx) < (q.wide + l.wide) / 2 + 8)) continue; if (lines.slice(0, k).flat().some(q => Math.abs(q.lx - l.x) < q.wide / 2 + 4) || lines.slice(k + 1).flat().some(q => Math.abs(q.x - l.lx) < l.wide / 2 + 4)) continue; row.push(l); l.ly = edge + (up ? -1 : 1) * k * gap; l.path = [[l.x, l.ly + (up ? 13 : -13)], [l.x, l.y]]; l.align = 'c'; out.push(l); break; }
      }
    }
    return out;
  }
  const mid = (box.l + box.r) / 2, side = { a: [], b: [] }; L.sort((a, b) => a.x - b.x).forEach(l => side[l.x < mid ? 'a' : 'b'].push(l));
  const cap = Math.floor((A.b - A.t) / gap); while (side.a.length > side.b.length + 2 || side.a.length > cap) side.b.unshift(side.a.pop()); while (side.b.length > side.a.length + 2) side.a.push(side.b.shift());
  for (const [k, S] of Object.entries(side)) {
    if (!S.length) continue; const left = k === 'a', far = Math.max(...S.map(l => l.wide)); S.sort((a, b) => a.y - b.y);
    const col = left ? Math.max(box.l - 22, A.l + far + 8) : Math.min(box.r + 22, A.r - far - 8);
    for (const l of S) {
      l.align = left ? 'r' : 'l'; l.past = left ? l.x < col + 18 : l.x > col - 18; // a part outside the column: its name moves out with it
      l.lx = l.past ? left ? Math.max(l.x - 26, A.l + l.wide + 4) : Math.min(l.x + 26, A.r - l.wide - 4) : col; l.ly = l.y;
    }
    // how high and how low each name may go: inside the area, in order, and clear of the corner that must stay free
    const n = S.length, top = !!F && F.t + F.b < A.t + A.b, lo = S.map((l, i) => A.t + 14 + i * gap), hi = S.map((l, i) => A.b - 14 - (n - 1 - i) * gap);
    S.forEach((l, i) => { if (!over(left ? l.lx - l.wide : l.lx, left ? l.lx : l.lx + l.wide)) return; if (top) for (let j = i; j < n; j++) lo[j] = Math.max(lo[j], F.b + H + (j - i) * gap); else for (let j = 0; j <= i; j++) hi[j] = Math.min(hi[j], F.t - H - (i - j) * gap); });
    for (let k = 0; k < 60; k++) for (let i = 0; i < n; i++) { if (i && S[i].ly - S[i - 1].ly < gap) { const d = (gap - S[i].ly + S[i - 1].ly) / 2; S[i].ly += d; S[i - 1].ly -= d; } S[i].ly = top ? Math.min(Math.max(S[i].ly, lo[i]), hi[i]) : Math.max(Math.min(S[i].ly, hi[i]), lo[i]); }
    for (const l of S) l.path = l.past ? [[l.lx, l.ly], [l.x, l.y]] : [[col, l.ly], [col + (left ? 12 : -12), l.ly], [l.x, l.y]];
  }
  return L;
}

/** draw the laid-out names into the page */
export function paint(L, box, svg, pick) {
  const NS = 'http://www.w3.org/2000/svg'; box.replaceChildren(); svg.replaceChildren();
  for (const l of L) {
    const g = document.createElementNS(NS, 'g'), d = 'M' + l.path.map(p => p.map(v => v.toFixed(1)).join(' ')).join('L'); if (l.sel) g.setAttribute('class', 'sel');
    g.innerHTML = `<path class="under" d="${d}"/><path d="${d}"/><circle cx="${l.x.toFixed(1)}" cy="${l.y.toFixed(1)}" r="3.2"/>`; svg.append(g);
    const b = document.createElement('button'); b.type = 'button'; b.textContent = l.text; b.className = 'at-' + l.align + (l.sel ? ' sel' : ''); b.style.left = l.lx.toFixed(1) + 'px'; b.style.top = l.ly.toFixed(1) + 'px'; b.disabled = !l.id; b.addEventListener('click', () => pick(l)); box.append(b);
  }
}
