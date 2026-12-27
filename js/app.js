// Page logic: loading, views, tour, cuts, name labels, selection, panels.
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { AXES, BASIS_COLOUR, BrainScene } from './scene.js?v=2';
import { layout, paint } from './labels.js';
import { TOUR, VIEWS } from './views.js';

const $ = id => document.getElementById(id), all = q => [...document.querySelectorAll(q)];
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); for (const k of kids) if (k != null) e.append(k); return e; };
const press = (b, on) => b.setAttribute('aria-pressed', !!on);
const SIDE = { L: 'left', R: 'right', '': '' };
const BASIS = {
  spec: ['Mapped on this brain', 'Researchers drew or computed this map on the BigBrain sections themselves.', 'Mapped on this brain by researchers'],
  own: ['Outlined by AI for this project', 'Drawn on the BigBrain sections by the AI system that built this model. No anatomist has checked it.', 'Outlined on this brain by AI, not reviewed'],
  avg: ['Approximate: average-brain atlas', 'Moved from an atlas of an average brain onto this brain, so its place and shape are approximate.', 'From an average-brain atlas, approximate'],
  other: ['Approximate: another person', 'Taken from another person’s anatomy and fitted to this brain, so its place and shape are approximate.', 'From another person, approximate'],
};
const BRIEF = { spec: 'Mapped by researchers', own: 'Outlined by AI', avg: 'Average brain', other: 'Another person' };
const media = q => typeof matchMedia === 'function' && matchMedia(q).matches;
const still = media('(prefers-reduced-motion: reduce)'), touch = media('(pointer: coarse)'), phone = () => media('(max-width: 760px)');
const ease = u => u < .5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2, clamp = (v, a, b) => Math.min(Math.max(v, a), b);

// ---- loading ---------------------------------------------------------------
let need = 0, got = 0, quietly = false;
const status = (t, bar) => { $('loadtext').textContent = t; $('load').hidden = !t; $('loadbar').style.width = `${Math.round((bar ?? 0) * 100)}%`; $('loadbar').parentElement.hidden = bar == null; };
async function load(path) {
  const r = await fetch(path); if (!r.ok) throw new Error(`${path}: ${r.status}`);
  const size = window.__model?.packs?.[path.replace(/^data\/|\.bin$/g, '')], silent = quietly || path.startsWith('data/slices_');
  if (!size || !r.body || silent) return r.arrayBuffer();
  need += size; const rd = r.body.getReader(), out = new Uint8Array(size); let o = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; if (o + value.length > size) throw new Error(`${path}: size`); out.set(value, o); o += value.length; got += value.length; status(`Loading ${(got / 1e6).toFixed(1)} of ${(need / 1e6).toFixed(1)} MB`, got / need); }
  if (got >= need) { status(''); need = got = 0; }
  return out.buffer;
}
/** one section out of a file of eight. Where the server or the browser can't send part of a file, the whole file is loaded once and kept for the others */
const whole = new Map(); let ranges = true;
async function part(path, off, len, signal) {
  let r = null;
  if (ranges && !whole.has(path)) {
    try { r = await fetch(path, { headers: { Range: `bytes=${off}-${off + len - 1}` }, signal }); if (r.status === 206) { const b = new Uint8Array(await r.arrayBuffer()); if (b.length === len) return b; } } catch (e) { if (e.name === 'AbortError') throw e; }
    if (r?.status !== 200) r = null; ranges = !!r;
  }
  if (!whole.has(path)) {
    const p = (r ? Promise.resolve(r) : fetch(path)).then(a => { if (!a.ok) throw new Error(`${path}: ${a.status}`); return a.arrayBuffer(); }).then(b => new Uint8Array(b));
    whole.set(path, p); if (whole.size > 8) whole.delete(whole.keys().next().value);
  }
  try { return (await whole.get(path)).subarray(off, off + len); } catch (e) { whole.delete(path); if (e.name !== 'AbortError') ranges = true; throw e; }
}
async function image(bytes, fine) {
  const blob = new Blob([bytes], { type: 'image/webp' }), u = URL.createObjectURL(blob), i = new Image(); i.src = u;
  try { await i.decode(); } finally { URL.revokeObjectURL(u); }
  if (!fine || !touch) return i;
  const c = el('canvas', { width: Math.round(i.naturalWidth / 2), height: Math.round(i.naturalHeight / 2) }), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height); return c; // phones and tablets: less memory
}
const inflate = async bytes => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
async function decoder() {
  try { const { MeshoptDecoder } = await import('./vendor/meshopt_decoder.js'); await MeshoptDecoder.ready; return MeshoptDecoder; }
  catch { const { MeshoptDecoder } = await import('./vendor/meshopt_decoder_plain.js'); await MeshoptDecoder.ready; return MeshoptDecoder; } // where WebAssembly is switched off
}

/** what the browser says it draws with */
const chip = r => { try { const g = r.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'); return String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); } catch { return ''; } };

// ---- start -----------------------------------------------------------------
export async function start(env = {}) {
  const stage = $('stage'), canvas = $('view'); let renderer;
  try { renderer = env.renderer ?? new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch { status(''); document.body.classList.add('flat'); $('nogl').hidden = false; return; }
  const model = await (await fetch('data/model.json?v=2')).json(); window.__model = model;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.setClearColor(new THREE.Color().setRGB(37 / 255, 20 / 255, 44 / 255), 1);
  let dirty = true, stale = true, moved = 0, go2 = null;
  const later = new Promise(r => { go2 = r; });
  const S = new BrainScene({ renderer, model, later, load: env.load ?? load, part: env.part ?? part, image: env.image ?? image, inflate: env.inflate ?? inflate, decoder: env.decoder ?? await decoder(), dirty: quiet => { dirty = true; if (!quiet) { stale = true; moved = performance.now(); } }, failed: e => { status('A section did not load. Check the connection and try again.'); console.error(e); } });
  const ctl = new OrbitControls(S.camera, canvas); ctl.target = S.target; ctl.enableDamping = !still; ctl.rotateSpeed = 1; ctl.minDistance = 24; ctl.maxDistance = 900; ctl.zoomSpeed = .9; ctl.zoomToCursor = true;
  ctl.minPolarAngle = .002; ctl.maxPolarAngle = Math.PI - .002;
  ctl.addEventListener('change', () => { S.dirty(); }); ctl.addEventListener('start', () => { fly = sway = null; held = true; }); ctl.addEventListener('end', () => { held = false; });
  for (const t of ['click', 'wheel']) document.addEventListener(t, e => { if (e.target !== $('tour-next')) $('hint').hidden = true; }, { passive: true });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); status('The 3D view stopped. Reload the page to go on.'); });

  // ---- space that panels leave free -----------------------------------------
  let sheet = ''; // phones: the one panel that is open
  const free = () => {
    const w = stage.clientWidth || 800, h = stage.clientHeight || 600, small = phone(), size = (id, k) => $(id).hidden ? 0 : $(id)[k];
    if (small) { const low = sheet === 'card' ? size('card', 'offsetHeight') : sheet === 'tour' ? size('tour', 'offsetHeight') : sheet === 'cut' ? $('cut').offsetHeight : sheet === 'views' ? $('s-views').parentElement.offsetHeight : sheet === 'parts' ? h : 0; return { w, h, small, l: 0, r: 0, t: 52 + ($('legend').hidden ? 0 : $('legend').offsetHeight + 6), b: Math.min(low, h * .62) }; }
    return { w, h, small, l: 0, r: w > 860 ? size('card', 'offsetWidth') && size('card', 'offsetWidth') + 18 : 0, t: 58, b: ($('tour').hidden ? $('cut').offsetHeight : $('tour').offsetHeight) + 18 };
  };
  const fit = () => { const f = free(); return Math.max(.90 / Math.max(.4, (f.h - f.b - f.t * .5) / f.h), 1.32 / S.camera.aspect * (f.small ? .93 : 1)); };
  const aside = () => { const f = free(); S.offset([Math.round(Math.min(f.r / 2, Math.max(0, f.w - 620) / 3)), Math.round((f.b - f.t * .5) / 2), f.w, f.h]); };
  // While the picture moves it is drawn with light meshes and fewer points, so that it follows the hand; a moment after it stops it is drawn in full.
  const RATIO = [1.5, 1.25, 1, .75, .5], SOFT = /swiftshader|llvmpipe|softpipe|basic render|software/i.test(chip(renderer)); // SOFT: the browser draws without the graphics card
  let dpr = 1, held = false, quick = false, level = SOFT ? 4 : touch ? 1 : 0, late = 0, soon = 0, last = 0, before = 0, seen = null, turned = -1e9, stepped = -1e9;
  const ratio = () => quick ? Math.min(dpr, RATIO[level]) : dpr;
  const tune = () => { S.setLight(quick); if (renderer.getPixelRatio() !== ratio()) renderer.setPixelRatio(ratio()); };
  const size = () => { dpr = Math.min(window.devicePixelRatio || 1, 2); renderer.setPixelRatio(ratio()); renderer.setSize(stage.clientWidth || 800, stage.clientHeight || 600, false); S.camera.aspect = (stage.clientWidth || 800) / (stage.clientHeight || 600); S.camera.updateProjectionMatrix(); aside(); };
  new ResizeObserver(size).observe(stage); size();

  // ---- camera ------------------------------------------------------------------
  let fly = null, sweep = null, sway = null;
  const pose = () => new THREE.Spherical().setFromVector3(S.camera.position.clone().sub(S.target));
  function go({ dir, dist, at = [0, 0, 0] }, ms = 900, exact) {
    const from = pose(), to = new THREE.Spherical().setFromVector3(new THREE.Vector3(...dir)); to.radius = clamp(dist * (exact ? 1 : fit()), 24, 900); to.phi = clamp(to.phi, .003, Math.PI - .003);
    let d = to.theta - from.theta; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
    sway = null; fly = { from, d, to, a: S.target.clone(), b: new THREE.Vector3(...at), t0: performance.now(), ms: still ? 0 : ms }; S.dirty();
  }
  function step(now) {
    if (fly) {
      const f = fly, u = f.ms ? Math.min(1, (now - f.t0) / f.ms) : 1, e = ease(Math.max(u, 0));
      const sp = new THREE.Spherical(f.from.radius * (f.to.radius / f.from.radius) ** e, f.from.phi + (f.to.phi - f.from.phi) * e, f.from.theta + f.d * e);
      S.target.lerpVectors(f.a, f.b, e); S.camera.position.setFromSpherical(sp).add(S.target); if (u >= 1) fly = null; if (!f.ms) seen = null; S.dirty();
    } else if (sway) { // one slow swing at the start shows that the picture can be turned
      const u = (now - sway.t0) / sway.ms; if (u > 0) { const p = sway.p.clone(); p.theta += .20 * Math.sin(Math.PI * 2 * Math.min(u, 1)) * (1 - .3 * u); S.camera.position.setFromSpherical(p).add(S.target); S.dirty(); if (u >= 1) sway = null; }
    } else glide(now);
    if (sweep) { const s = sweep, u = Math.min(1, (now - s.t0) / s.ms), e = ease(Math.max(u, 0)); if (u >= 1) { sweep = null; S.setCuts(s.close ? [] : s.list); s.done(); } else S.setCuts(s.list.map((c, i) => { const mm = s.from[i] + (s.to[i] - s.from[i]) * e; return { ...c, mm, index: S.nearest(c.axis, mm) }; })); syncCut(); }
    watch(now); if (dirty) { dirty = false; tune(); S.render(); compass(); scale(); if (stale && $('labels').classList.contains('on')) { $('labels').classList.remove('on'); $('lines').classList.remove('on'); } }
    if (stale && !quick && !fly && !sweep && now - moved > 220) { stale = false; name(); }
  }
  /** the turn follows the mouse at once and runs out softly, in the same time on fast and slow machines */
  function glide(now) {
    const dt = clamp(now - before, 8, 250); before = now; ctl.dampingFactor = SOFT || level > 3 ? 1 : 1 - Math.exp(-dt / 40);
    const d = ctl._sphericalDelta; if (!held && ctl.enableDamping && Math.abs(d.theta) + Math.abs(d.phi) < 4e-4) ctl.dampingFactor = 1; // the rest is under half a point on the screen
    ctl.update();
  }
  /** is the view on the move? and how fast can this machine draw it? */
  function watch(now) {
    const c = S.camera.position, t = S.target, k = [c.x, c.y, c.z, t.x, t.y, t.z], m = Object.values(S.cuts).map(c => c.mm), far = seen && Math.hypot(...k.map((v, i) => v - seen.k[i])) > 1e-4, cut = seen && m.length === seen.m.length && m.some((v, i) => v !== seen.m[i]); seen = { k, m };
    const drag = cut && now - stepped < 250; if (cut) stepped = now; // one step to the next section is drawn in full, dragging through many is not
    if (far || drag || fly && fly.ms || sweep) turned = now; const go = now - turned < (held ? 500 : SOFT || level > 3 ? 350 : 170);
    if (go !== quick) { quick = go; last = 0; late = soon = 0; dirty = true; }
    if (!quick || !dirty) { last = 0; return; }
    if (last) { const ms = now - last; late = ms > 120 ? 4 : ms > 38 ? late + 1 : Math.max(0, late - .5); soon = ms < 19 ? soon + 1 : 0; if (late >= 4 && level < RATIO.length - 1) { const r = ratio(); do level++; while (level < RATIO.length - 1 && ratio() === r); late = soon = 0; } else if (soon > 240 && level > 0 && !SOFT) { level--; soon = 0; } }
    last = now;
  }

  // ---- name labels -------------------------------------------------------------
  let names = true; const ink = document.createElement('canvas').getContext?.('2d') ?? null;
  const wide = t => { if (!ink?.measureText) return t.length * 7.3; ink.font = '500 14px "Atkinson Hyperlegible Next", system-ui, sans-serif'; return ink.measureText(t).width; };
  function name() {
    if (!names || !document.body.classList.contains('ready') || phone() && sheet === 'parts') { paint([], $('labels'), $('lines')); return; }
    const f = free(), m = S.map(f.w, f.h, clamp(Math.round(f.w / 5), 80, 260));
    const area = { l: 10, t: f.small ? f.t + 6 : 66, r: f.w - f.r - 10, b: f.h - f.b - 12 };
    const p = stage.getBoundingClientRect(), q = $('compass').getBoundingClientRect(), off = q.width ? { l: q.left - p.left - 4, t: q.top - p.top, r: q.right - p.left + 4, b: q.bottom - p.top } : null;
    const L = layout(m, { w: f.w, h: f.h, area, off, max: f.small ? (area.b - area.t < 330 ? 4 : 6) : area.b - area.t < 380 ? 7 : 10, gap: f.small ? 31 : 32, group: id => S.items.get(id)?.g ?? '', keep: S.selected, wide, close: pose().radius < 190, small: f.small, skip: p => p.slice && mode === 'c' && S.items.get(p.id)?.g === 'areas' });
    $('lines').setAttribute('viewBox', `0 0 ${f.w} ${f.h}`); paint(L, $('labels'), $('lines'), l => select([l.id], false, l)); $('labels').classList.add('on'); $('lines').classList.add('on');
  }
  const setNames = on => { names = on; press($('t-labels'), on); stale = true; if (!on) name(); };
  S.named = () => { stale = true; };

  // small compass: which way the head is facing
  const DIRS = [['Front', [0, 0, 1]], ['Back', [0, 0, -1]], ['Left', [1, 0, 0]], ['Right', [-1, 0, 0]], ['Top', [0, 1, 0]], ['Bottom', [0, -1, 0]]];
  const marks = DIRS.map(([n]) => { const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.innerHTML = `<line/><text>${n}</text>`; $('compass').append(g); return g; });
  function compass() {
    const m = S.camera.matrixWorldInverse;
    DIRS.forEach(([, d], i) => { const v = new THREE.Vector3(...d).transformDirection(m), g = marks[i], show = v.z > -.35 && Math.hypot(v.x, v.y) > .3; g.style.display = show ? '' : 'none'; if (!show) return; const l = g.firstChild, t = g.lastChild, x = v.x * 30, y = -v.y * 30; l.setAttribute('x2', x); l.setAttribute('y2', y); t.setAttribute('x', v.x * 42); t.setAttribute('y', y * 1.4 + 4); });
  }
  // a ruler, only while a section is seen straight on
  function scale() {
    const c = Object.values(S.cuts), v = S.camera.position.clone().sub(S.target).normalize(), s = c.length === 1 && Math.abs(v.getComponent(AXES[c[0].axis])) > .985; $('scale').hidden = !s; if (!s) return;
    const d = Math.abs(S.camera.position[c[0].axis] - c[0].mm), px = (stage.clientHeight || 600) / (2 * d * Math.tan(S.camera.fov * Math.PI / 360)), n = [50, 20, 10, 5, 2, 1, .5].find(n => n * px < 130) ?? .5;
    $('scale').firstChild.style.width = `${(n * px).toFixed(1)}px`; $('scale').lastChild.textContent = `${n} mm`;
  }

  // ---- panel: groups and structures ---------------------------------------------
  const G = model.groups.map(([id, name]) => ({ id, name, items: model.items.filter(i => i.g === id) })), rows = new Map();
  const packsFor = ids => [...new Set(ids.map(i => S.packOf(i)))];
  async function ensure(ids) { try { await Promise.all(packsFor(ids).map(p => S.loadPack(p))); } catch (e) { status('Part of the model did not load. Check the connection and reload the page.'); console.error(e); } }
  function setVisible(ids, on) { for (const id of ids) { const it = S.items.get(id); if (it.area) S.areas = on; else on ? S.visible.add(id) : S.visible.delete(id); } sync(); S.refresh(); if (on) ensure(ids); }
  function build() {
    for (const g of G) {
      const body = el('div', { className: 'rows' }), box = el('input', { type: 'checkbox', id: `g-${g.id}` }), byName = new Map();
      for (const it of g.items) (byName.get(it.n) ?? byName.set(it.n, []).get(it.n)).push(it);
      box.setAttribute('aria-label', `Show ${g.name}`); box.addEventListener('change', () => setVisible(g.items.map(i => i.id), box.checked));
      for (const [n, its] of byName) {
        const eye = el('input', { type: 'checkbox' }); eye.setAttribute('aria-label', `Show ${n}`);
        const sw = el('span', { className: 'sw' }); sw.style.background = its[0].c;
        const b = el('button', { type: 'button', className: 'pick' }, sw, n); b.addEventListener('click', () => select(its.map(i => i.id), true));
        const r = el('div', { className: 'row' }, b, its[0].area ? null : eye); eye.addEventListener('change', () => setVisible(its.map(i => i.id), eye.checked));
        rows.set(g.id + n, { r, eye, its, n, g }); body.append(r);
      }
      const d = el('details', { id: `d-${g.id}` }, el('summary', {}, el('span', { className: 'gname' }, g.name), el('span', { className: 'num' }, String(byName.size))), body);
      const w = el('div', { className: 'group' }, d, el('label', { className: 'tog' }, box, el('span'))); g.box = box; g.d = d; g.w = w; $('groups').append(w);
    }
  }
  function sync() {
    for (const g of G) { if (g.id === 'areas') { g.box.checked = S.areas; g.box.indeterminate = false; continue; } const n = g.items.filter(i => S.visible.has(i.id)).length; g.box.checked = n === g.items.length; g.box.indeterminate = n > 0 && n < g.items.length; }
    for (const { r, eye, its } of rows.values()) { const n = its.filter(i => S.visible.has(i.id)).length; eye.checked = n === its.length; eye.indeterminate = n > 0 && n < its.length; r.classList.toggle('on', its.some(i => S.selected.has(i.id))); }
    for (const b of all('[data-cortex]')) press(b, b.dataset.cortex === S.cortex);
    press($('t-source'), S.bySource); $('legend').hidden = !S.bySource; $('deep').checked = S.cutDeep; $('tint').checked = S.sliceColour;
  }
  const rank = (n, q) => { n = n.toLowerCase(); return n === q ? 0 : n.startsWith(q) ? 1 + n.length / 100 : 3 + n.indexOf(q) / 100; };
  $('find').addEventListener('input', () => {
    const q = $('find').value.trim().toLowerCase().split(/\s+/).filter(Boolean), has = t => q.every(w => t.toLowerCase().includes(w)), byName = [...rows.values()].some(x => has(x.n)); let n = 0;
    for (const g of G) { let k = 0; for (const x of rows.values()) if (x.g === g) { const ok = has(byName ? x.n : x.n + ' ' + g.name); x.r.hidden = !ok; k += ok; } g.w.hidden = !k; n += k; g.d.open = q.length > 0 && k > 0; }
    $('none').hidden = n > 0;
  });
  $('find').addEventListener('keydown', e => { if (e.key === 'Enter') { const q = $('find').value.trim().toLowerCase(), x = [...rows.values()].filter(x => !x.r.hidden).sort((a, b) => rank(a.n, q) - rank(b.n, q))[0]; if (x && q) select(x.its.map(i => i.id), true); } });
  for (const b of all('[data-cortex]')) b.addEventListener('click', () => { S.cortex = b.dataset.cortex; if (S.cortex !== 'off') { S.visible.add('cx_L0_left'); S.visible.add('cx_L0_right'); ensure(['cx_L0_left', 'cx_L0_right']); } sync(); S.refresh(); });

  // ---- selection and card --------------------------------------------------------
  const inSection = new Set(model.slices.items.filter(L => L?.[0]).map(L => L[0]));
  function select(ids, reveal, p) {
    ids = ids.filter(Boolean); S.selected = new Set(ids);
    if (ids.length && reveal) {
      ids.filter(i => !S.items.get(i).area).forEach(i => S.visible.add(i));
      const it = S.items.get(ids[0]); if (S.cortex === 'solid' && !it.area && !['cortex', 'cereb', 'stem', 'art', 'vein'].includes(it.g) && !(mode === 'c' && core.has(ids[0]))) S.cortex = 'glass';
      if (it.area) { S.areas = true; if (S.cortex !== 'solid') S.cortex = 'solid'; }
      ensure(ids.concat(it.area ? [it.on] : []));
    }
    card(ids, p); sync(); S.refresh();
  }
  function card(ids, plain) {
    const c = $('card'), was = c.hidden; if (!ids.length && !plain) { c.hidden = true; if (sheet === 'card') open(''); if (!was) aside(); return; }
    const it = ids.length ? S.items.get(ids[0]) : null, sides = [...new Set(ids.map(i => S.items.get(i).s))].filter(Boolean);
    const deepWhite = plain?.slice && it?.id.startsWith('cx_L6'); $('c-name').textContent = it && !deepWhite ? it.n : plain.name;
    $('c-side').textContent = [it && model.groups.find(g => g[0] === it.g)[1], sides.length === 2 ? 'left and right' : SIDE[sides[0] ?? plain?.side ?? '']].filter(Boolean).join(', ');
    $('c-text').textContent = deepWhite ? 'Bundles of nerve fibres that connect areas of the cortex with each other and with the rest of the brain.' : it ? (model.desc[it.n] ?? '') : 'This tissue has no separate name in the model.'; $('c-text').hidden = !$('c-text').textContent;
    $('c-basis').hidden = $('c-actions').hidden = !it;
    if (it) { const k = model.basis[it.src], src = model.sources[it.src]; $('c-kind').textContent = BASIS[k][0]; $('c-kind').className = k; $('c-why').textContent = BASIS[k][1]; $('c-src').textContent = it.src === 'own' ? '' : `Source: ${src[0]}, ${src[1]}.`; $('c-src').hidden = it.src === 'own'; $('c-hide').hidden = $('c-only').hidden = !!it.area; $('c-tint').hidden = it.g !== 'tract'; $('c-tissue').hidden = !ids.some(i => inSection.has(i)) || ['cortex', 'white'].includes(it.g) && it.id !== 'corpus_callosum' || it.id === 'cb_cortex' || it.id === 'cb_white'; }
    c.hidden = false; $('hint').hidden = true; c.scrollTop = 0; if (phone()) open('card'); if (was) aside();
  }
  $('c-close').addEventListener('click', () => select([]));
  $('c-hide').addEventListener('click', () => { const ids = [...S.selected]; select([]); setVisible(ids, false); });
  $('c-only').addEventListener('click', async () => { const ids = [...S.selected]; await ensure(ids); endTour(); cutTo(''); S.visible = new Set([...ids, 'cx_L0_left', 'cx_L0_right']); S.cortex = 'glass'; S.areas = false; sync(); S.refresh(); ensure([...S.visible]); });
  async function closer(ids, dir) { await ensure(ids); const b = S.bounds(ids); if (b.isEmpty()) return; const r = b.getSize(new THREE.Vector3()).length(); go({ dir: dir ?? S.camera.position.clone().sub(S.target).toArray(), dist: Math.max(70, r * 2.7), at: b.getCenter(new THREE.Vector3()).toArray() }); }
  $('c-zoom').addEventListener('click', () => { const it = S.items.get([...S.selected][0]), id = it?.area ? it.on : null; closer(id ? [id] : [...S.selected]); });
  // a section through the middle of the structure, which is outlined there
  $('c-tissue').addEventListener('click', async () => {
    const ids = [...S.selected].filter(i => inSection.has(i)); await ensure(ids); const b = S.bounds([ids[0]]), c = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()); endTour();
    S.cortex = 'solid'; S.visible = new Set([...model.items.filter(i => i.id.startsWith('cx_L0') || i.g === 'cereb' || i.g === 'stem').map(i => i.id), ...S.selected]); S.cutDeep = true; sync(); ensure([...S.visible]);
    await cutTo('z', { z: c.z }, { z: 1 }, 700); S.refresh(); go({ dir: [0, .001, 1], dist: Math.max(95, Math.hypot(r.x, r.y) * 3.4), at: [c.x, c.y, c.z] });
  });

  // ---- pointer ----------------------------------------------------------------------
  let down = null, hoverT = 0; const tip = $('tip'), at = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top, r.width, r.height]; };
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; tip.hidden = true; });
  canvas.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 7) { down = null; return; } down = null;
    const p = S.pick(...at(e)); if (!p) return select([]);
    if (p.id) select([p.id], false, p); else { S.selected = new Set(); sync(); S.refresh(); card([], p); }
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || down || e.buttons || fly || sweep || quick) return; const now = performance.now(); if (now - hoverT < 80) return; hoverT = now;
    const a = at(e), p = S.pick(...a); canvas.style.cursor = p ? 'pointer' : ''; tip.hidden = !p; if (p) { tip.textContent = p.name + (p.side ? `, ${SIDE[p.side]}` : ''); tip.style.transform = `translate(${Math.min(a[0] + 14, a[2] - 230)}px, ${Math.max(a[1] - 34, 6)}px)`; }
    if (!SOFT) S.hover(p?.id && !p.slice && !p.id.startsWith('cx_L0') ? p.id : null);
  });
  canvas.addEventListener('pointerleave', () => { tip.hidden = true; S.hover(null); });
  canvas.addEventListener('dblclick', e => {
    const [x, y, w, h] = at(e), ray = new THREE.Raycaster(), o = S.off ?? [0, 0]; ray.setFromCamera(new THREE.Vector2((x + o[0]) / w * 2 - 1, 1 - (y + o[1]) / h * 2), S.camera);
    const c = Object.values(S.cuts), hits = c.map(k => ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3().setComponent(AXES[k.axis], 1), -k.mm), new THREE.Vector3())).filter(q => q && Math.abs(q.x) < 70 && q.y > -57 && q.y < 60 && Math.abs(q.z) < 80);
    const q = hits[0] ?? ray.ray.closestPointToPoint(S.target, new THREE.Vector3()), d = pose(); go({ dir: S.camera.position.clone().sub(S.target).toArray(), dist: d.radius * .55, at: q.toArray() }, 500, true);
  });

  // ---- cut --------------------------------------------------------------------------
  const WORD = { z: ['behind', 'in front of'], y: ['below', 'above'], x: ['right of', 'left of'] }, AX = { c: ['x', 'y', 'z'], x: ['x'], y: ['y'], z: ['z'], '': [] }, LONG = { x: 'Side to side', y: 'Up and down', z: 'Front to back' };
  const START = { c: { x: 2, y: -14, z: -26 }, x: { x: 3 }, y: { y: 2 }, z: { z: 10 } };
  let mode = '', fine = false; // fine: the corner's three sliders are open
  const sliders = Object.fromEntries(['x', 'y', 'z'].map(a => {
    const r = el('input', { type: 'range', id: `slide-${a}`, min: 0, max: S.sliceList(a).length - 1, step: 1 }), o = el('output'), w = el('div', { className: 'slide' }, el('label', { htmlFor: r.id }, LONG[a]), r, o); $('slides').append(w);
    r.addEventListener('input', () => { sweep = null; const c = S.cuts; S.setCuts(AX[mode].map(b => ({ axis: b, keep: c[b].keep, index: b === a ? +r.value : c[b].index }))); syncCut(); });
    return [a, { r, o, w }];
  }));
  const where = c => { const v = Math.round(c.mm); return v === 0 ? 'at the centre' : `${Math.abs(v)} mm ${WORD[c.axis][v > 0 ? 1 : 0]} the centre`; };
  function syncCut() {
    for (const b of all('[data-cut]')) press(b, b.dataset.cut === mode); $('cutmore').hidden = !mode || mode === 'c' && !fine; all('[data-cut="c"] small')[0].textContent = mode === 'c' && !fine ? 'adjust' : 'taken off'; $('face').hidden = mode === 'c'; $('flip').textContent = mode === 'c' ? 'Other corner' : 'Other side';
    for (const a in sliders) { const c = S.cuts[a], s = sliders[a]; s.w.hidden = !AX[mode].includes(a); if (c && !s.w.hidden) { if (+s.r.value !== c.index) s.r.value = c.index; s.o.textContent = where(c); s.r.setAttribute('aria-valuetext', where(c)); } }
  }
  /** open, move or close the cut. at: {axis: mm}, keep: {axis: 1|-1}; ms > 0 lets the planes travel */
  function cutTo(m, at = START[m], keep = {}, ms = 0) {
    const old = S.cuts, was = mode, edge = c => { const L = S.sliceList(c.axis); return S.sliceMM(c.axis, L[c.keep > 0 ? L.length - 1 : 0][0]); }; mode = m; sweep = null;
    const list = AX[m].map(a => ({ axis: a, keep: keep[a] ?? 1, index: S.nearest(a, at[a]) })), ready = l => ms > 0 && !still && l.length && l.every(c => S.slicePacks[c.axis]?.done);
    const run = (l, from, to, close) => new Promise(done => { sweep = { list: l, from, to, close, t0: performance.now(), ms, done }; S.setCuts(l.map((c, i) => ({ ...c, mm: from[i], index: S.nearest(c.axis, from[i]) }))); syncCut(); aside(); });
    const now = AX[was].map(a => old[a]).filter(Boolean);
    if (!m && ready(now)) return run(now.map(c => ({ axis: c.axis, keep: c.keep, index: c.index })), now.map(c => c.mm), now.map(edge), true);
    if (m && ready(list)) return run(list, list.map(c => was && old[c.axis]?.keep === c.keep ? old[c.axis].mm : edge(c)), list.map(c => S.sliceMM(c.axis, S.sliceList(c.axis)[c.index][0])), false);
    S.setCuts(list); syncCut(); aside(); return S.seen();
  }
  const FACE = c => ({ dir: { x: [c.keep, 0, 0], y: [0, c.keep, -.004 * c.keep], z: [0, .001, c.keep] }[c.axis], dist: c.axis === 'x' ? 330 : 300, at: { x: [c.mm, -2, -2], y: [0, c.mm, 0], z: [0, c.mm > -40 ? 2 : -8, c.mm] }[c.axis] });
  const face = ms => { const c = S.cuts[mode]; if (c) go(FACE({ ...c, mm: S.sliceMM(c.axis, c.k) }), ms); };
  for (const b of all('[data-cut]')) b.addEventListener('click', () => {
    const m = b.dataset.cut; fine = m === 'c'; if (m === mode) { syncCut(); aside(); return; } if (S.cortex !== 'solid') { S.cortex = 'solid'; ['cx_L0_left', 'cx_L0_right'].forEach(i => S.visible.add(i)); } endTour(); stopView();
    if (!m) { cutTo('', {}, {}, 800); return; }
    if (m === 'c') { S.cutDeep = false; core.forEach(i => S.visible.add(i)); sync(); ensure([...core]); cutTo('c', START.c, {}, 1100); go({ ...VIEWS[0].cam }, 1100); return; }
    S.cutDeep = true; sync(); cutTo(m, START[m], {}, 900).then(() => {}); const mm = START[m][m]; go(FACE({ axis: m, keep: 1, mm }), 900);
  });
  $('flip').addEventListener('click', () => {
    if (mode === 'c') { const c = S.cuts, k = -c.x.keep; cutTo('c', { x: -c.x.mm, y: c.y.mm, z: c.z.mm }, { x: k }, 900); const d = VIEWS[0].cam.dir; go({ ...VIEWS[0].cam, dir: [d[0] * k, d[1], d[2]] }, 900); return; }
    const c = S.cuts[mode]; S.setCuts([{ axis: mode, index: c.index, keep: -c.keep }]); syncCut(); face();
  });
  $('face').addEventListener('click', () => face());
  $('deep').addEventListener('change', () => { S.cutDeep = $('deep').checked; S.refresh(); });
  $('tint').addEventListener('change', () => { S.sliceColour = $('tint').checked; S.refresh(); });

  // ---- views ------------------------------------------------------------------------
  const core = new Set(model.items.filter(i => !i.area && VIEWS[0].show(i)).map(i => i.id));
  const stopView = () => { for (const b of $('views').children) press(b, false); $('caption').textContent = ''; };
  async function show(v, ms = 900) {
    S.visible = new Set(model.items.filter(i => !i.area && v.show(i)).map(i => i.id)); S.cortex = v.cortex; S.areas = !!v.areas; S.selected = new Set(); $('card').hidden = true; if (sheet === 'card') open('');
    S.cutDeep = !!v.deep; S.sliceColour = !!v.tint; S.bySource = !!v.bySource; sync(); S.refresh();
    const m = !v.cut ? '' : v.cut.length === 3 ? 'c' : v.cut[0][0], at = Object.fromEntries((v.cut ?? []).map(c => [c[0], c[1]])), keep = Object.fromEntries((v.cut ?? []).map(c => [c[0], c[2]]));
    const cut = cutTo(m, at, keep, ms); go(v.cam, ms, v.cam.dist < 100); await Promise.all([ensure([...S.visible]), Promise.resolve(cut).catch(() => {})]);
  }
  function view(v, push) {
    endTour(true); fine = false; for (const b of $('views').children) press(b, b.dataset.view === v.id); $('caption').textContent = v.text; if (push) history.replaceState(null, '', '#' + v.id);
    return show(v);
  }
  for (const v of VIEWS) { const b = el('button', { type: 'button' }, el('img', { src: `img/${v.id}.webp`, alt: '', width: 220, height: 150, loading: 'lazy' }), el('span', {}, v.name)); b.dataset.view = v.id; press(b, false); b.addEventListener('click', () => view(v, true)); $('views').append(b); }

  // ---- tour -------------------------------------------------------------------------
  let stop = -1; TOUR.forEach(() => $('tour-dots').append(el('li')));
  function tour(i) {
    if (i < 0 || i >= TOUR.length) return endTour(); const t = TOUR[i], first = stop < 0; stop = i; document.body.classList.add('touring'); stopView(); $('hint').hidden = true;
    $('tour-h').textContent = t.title; $('tour-p').textContent = t.text; $('tour-back').disabled = i === 0; $('tour-next').textContent = i === TOUR.length - 1 ? 'Start exploring' : 'Next'; [...$('tour-dots').children].forEach((d, k) => { d.className = k === i ? 'now' : k < i ? 'past' : ''; });
    $('tour').hidden = false; $('cut').classList.add('away'); if (phone()) open('tour'); aside(); if (first) $('tour-h').focus?.({ preventScroll: true }); return show(t.view, 1200);
  }
  function endTour(keepSheet) { if (stop < 0) return; stop = -1; document.body.classList.remove('touring'); $('tour').hidden = true; $('cut').classList.remove('away'); if (sheet === 'tour' && !keepSheet) open(''); aside(); }
  $('tourgo').addEventListener('click', () => tour(0)); $('tour-next').addEventListener('click', () => { if (stop === TOUR.length - 1) { endTour(); hint(); } else tour(stop + 1); }); $('tour-back').addEventListener('click', () => tour(stop - 1)); $('tour-x').addEventListener('click', () => endTour());

  // ---- phones: one panel at a time ----------------------------------------------------
  function open(t) { sheet = t; document.body.dataset.sheet = t; for (const b of $('tabs').children) press(b, b.dataset.tab === t); aside(); S.dirty(); }
  for (const b of $('tabs').children) { press(b, false); b.addEventListener('click', () => { const t = b.dataset.tab; if (t === sheet) { if (t === 'tour') endTour(); open(''); return; } if (t === 'tour') { tour(0); return; } if (stop >= 0) endTour(true); if (!$('card').hidden) { $('card').hidden = true; S.selected = new Set(); sync(); S.refresh(); } if (t === 'cut' && mode === 'c') { fine = true; syncCut(); } open(t); }); }

  // ---- toolbar, help, keyboard ----------------------------------------------------------
  const reset = () => { S.bySource = fine = false; view(VIEWS[0]); history.replaceState(null, '', location.pathname); };
  const source = on => { S.bySource = on; if (on && S.cortex === 'solid' && !mode) S.cortex = 'glass'; sync(); S.refresh(); };
  const full = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
  const help = $('help'), helpOpen = on => { if (on) help.showModal ? help.showModal() : help.setAttribute('open', ''); else help.close ? help.close() : help.removeAttribute('open'); };
  $('t-reset').addEventListener('click', reset); $('t-labels').addEventListener('click', () => setNames(!names)); $('t-source').addEventListener('click', () => source(!S.bySource)); $('t-help').addEventListener('click', () => helpOpen(true)); $('help-x').addEventListener('click', () => helpOpen(false)); help.addEventListener('click', e => { if (e.target === help) helpOpen(false); });
  if (document.fullscreenEnabled) $('t-full').addEventListener('click', full); else $('t-full').hidden = true;
  const count = {}; for (const i of model.items) if (!i.area) { const k = model.basis[i.src]; count[k] = (count[k] ?? 0) + 1; }
  for (const k in BASIS) { const d = el('i'); d.style.background = BASIS_COLOUR[k]; $('legend').append(el('li', {}, d, el('span', { className: 'full' }, BASIS[k][2]), el('span', { className: 'brief' }, BRIEF[k]), el('b', {}, String(count[k])))); }
  const turn = k => { fly = sway = null; const s = pose(); if (Array.isArray(k)) { s.theta += k[0]; s.phi = clamp(s.phi + k[1], .01, Math.PI - .01); } else s.radius = clamp(s.radius * k, 24, 900); S.camera.position.setFromSpherical(s).add(S.target); S.dirty(); };
  const nudge = d => { const a = mode === 'c' ? 'z' : mode, s = sliders[a]; if (!s) return; s.r.value = clamp(+s.r.value + d, 0, +s.r.max); s.r.dispatchEvent(new Event('input')); };
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; const t = e.target, typing = /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName ?? '') && t.type !== 'checkbox';
    if (e.key === 'Escape') { if (help.open) return; if (typing) { t.blur(); return; } if (S.selected.size || !$('card').hidden) select([]); else endTour(); return; }
    if (typing || help.open) return;
    const arrow = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, -.12], ArrowDown: [0, .12] }[e.key], zoom = { '+': 1 / 1.15, '=': 1 / 1.15, '-': 1.15, _: 1.15 }[e.key];
    if (arrow) { if (t !== canvas && t !== document.body) return; e.preventDefault(); turn(arrow); return; } if (zoom) { e.preventDefault(); turn(zoom); return; }
    const f = { '[': () => nudge(-1), ']': () => nudge(1), l: () => setNames(!names), r: reset, s: () => source(!S.bySource), t: () => tour(0), f: () => document.fullscreenEnabled && full(), '?': () => helpOpen(true), '/': () => { if (phone()) open('parts'); $('find').focus(); } }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (f) { e.preventDefault(); f(); }
  });
  const hint = () => { $('hint').classList.toggle('long', SOFT); $('hint').textContent = SOFT ? 'This browser is not using the graphics card, so the brain turns less smoothly. Switching on graphics acceleration in the browser settings helps.' : touch ? 'Drag to turn. Pinch to zoom. Tap a part for its name.' : 'Drag to turn. Scroll to zoom. Click a part for its name.'; $('hint').hidden = !$('card').hidden; };

  // ---- go ----------------------------------------------------------------------------------
  build(); syncCut(); sync(); document.body.dataset.sheet = '';
  const named = location.hash.slice(1), first = VIEWS.find(v => v.id === named) ?? VIEWS[0], cam = first.cam;
  S.target.set(...cam.at); S.camera.position.set(...cam.dir).setLength(clamp(cam.dist * (cam.dist < 100 ? 1 : fit()), 24, 900)).add(S.target); S.camera.lookAt(S.target);
  if (first !== VIEWS[0]) $('poster').hidden = true;
  const step0 = h => { const m = /^tour(?:-([1-6]))?$/.exec(h); return m ? (m[1] ?? 1) - 1 : -1; }; // #tour, or #tour-4 for one of its steps
  addEventListener('hashchange', () => { const h = location.hash.slice(1), v = VIEWS.find(v => v.id === h); if (step0(h) >= 0) tour(step0(h)); else if (v) view(v); });
  status('Loading the model', 0); S.loadLight().catch(() => {}); const shown = view(first); fly = null; S.dirty(); await shown;
  document.body.classList.add('ready'); status(''); stale = true; $('tourgo').disabled = false; quietly = true;
  (function loop(now) { step(now ?? performance.now()); requestAnimationFrame(loop); })();
  if (step0(named) >= 0) tour(step0(named)); else { hint(); if (first === VIEWS[0] && !still) sway = { p: pose(), t0: performance.now() + 700, ms: 3200 }; }
  // names on the sections and the small pictures come once the model is up
  if (navigator.connection?.saveData) all('#cut button, #tabs button').forEach(b => b.addEventListener('click', () => go2(), { once: true })); else setTimeout(go2, 300);
  for (const a of ['z', 'x', 'y']) later.then(() => S.slicePack(a)).catch(() => {});
  return { S, view, select, tour, cutTo, step, ctl, go2, get mode() { return mode; } };
}
