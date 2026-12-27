// 3D scene: loads the compact meshes, draws the brain, the cuts and the tissue sections.
// No DOM code here, so the same file can be run outside a browser for testing.
import * as THREE from 'three';

const SPAN = 300, LOW = -150, Q = 32767;          // positions: 15 bit over 300 mm
export const AXES = { x: 0, y: 1, z: 2 };
const OFF = () => new THREE.Vector4(0, 0, 0, -1);  // a plane that removes nothing by itself
export const BASIS_COLOUR = { spec: '#7fd6a2', own: '#7fa9ff', avg: '#ffab6b', other: '#ff86a6' };

const VERT = /* glsl */`
attribute vec4 pos; attribute vec4 nrm; attribute vec3 tint; invariant gl_Position;
uniform sampler2D uPal; uniform float uAreas, uAreaSel;
varying vec3 vP, vN, vC, vE; varying vec4 vArea; varying float vAO, vSel; flat varying float vA;
void main(){
  vec4 a = texture2D(uPal, vec2((pos.w + .5) / 64., .5)); a.a *= step(.5, pos.w) * uAreas;
  vArea = vec4(a.rgb * a.a, a.a); vSel = uAreaSel > .5 && abs(pos.w - uAreaSel) < .5 ? 1. : 0.;
  vP = pos.xyz * ${(SPAN / Q).toFixed(10)} + ${LOW.toFixed(1)};
  vA = pos.w; vC = tint; vAO = nrm.w; vN = normalMatrix * nrm.xyz;
  vec4 e = viewMatrix * vec4(vP, 1.); vE = -e.xyz; gl_Position = projectionMatrix * e;
}`;
// a point is cut away when it lies beyond all three planes at once
const CLIP = /* glsl */`
#ifdef CUT
uniform vec4 uCut[3]; uniform float uCutOn;
bool beyond(vec3 p, vec4 c){ return dot(p, c.xyz) > c.w; }
void clipCut(vec3 p){ if (uCutOn > .5 && beyond(p, uCut[0]) && beyond(p, uCut[1]) && beyond(p, uCut[2])) discard; }
#else
void clipCut(vec3 p){}
#endif
`;
const DEPTH = /* glsl */`precision highp float; varying vec3 vP; ${CLIP}
void main(){ clipCut(vP); gl_FragColor = vec4(1.); }`;
const FRAG = /* glsl */`
precision highp float;
varying vec3 vP, vN, vC, vE; varying vec4 vArea; varying float vAO, vSel;
uniform vec3 uColor, uHi; uniform float uTint, uAlpha, uGlass, uSel, uDim, uGloss, uFold;
${CLIP}
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
void main(){
  clipCut(vP);
  vec3 n = normalize(vN), v = normalize(vE); if (!gl_FrontFacing) n = -n;
  vec3 base = mix(uColor, lin(vC), uTint);
  float ao = clamp(vAO, 0., 1.), deep = 1. - smoothstep(.12, .86, ao);
  base = mix(base, base * vec3(.74, .40, .36), deep * uFold);                 // furrows are redder than crowns
  base = base * (1. - vArea.a) + vArea.rgb * mix(1., .72, deep);
  float shade = mix(.30, 1., pow(ao, 1.15));
  vec3 K = normalize(vec3(-.48, .66, .58));
  float key = clamp((dot(n, K) + .18) / 1.18, 0., 1.), fill = max(dot(n, normalize(vec3(.80, .02, .50))), 0.), low = max(dot(n, normalize(vec3(.1, -.9, .3))), 0.);
  vec3 light = vec3(1.10, 1.03, .95) * key * key * 1.02 + vec3(.62, .66, .95) * fill * .34 + vec3(.95, .62, .66) * low * .14 + mix(vec3(.20, .13, .20), vec3(.36, .32, .38), .5 + .5 * n.y);
  vec3 c = mix(base, uHi, max(uSel, vSel) * .82) * light * shade;
  vec3 h = normalize(K + v); float nh = max(dot(n, h), 0.), f = pow(1. - clamp(dot(n, v), 0., 1.), 3.);
  c += shade * uGloss * (pow(nh, 60.) * .9 + pow(nh, 14.) * .16) * vec3(1., .96, .92);
  c += f * shade * vec3(.17, .11, .20);
  if (!gl_FrontFacing) c *= .5;
  c = c / (1. + max(max(c.r, max(c.g, c.b)) - .82, 0.) * .55);                // soft shoulder, keeps the lit side from burning out
  c = mix(c, vec3(dot(c, vec3(.3, .6, .1))) * .5 + vec3(.014, .008, .018), uDim);
  float g = pow(1. - clamp(dot(n, v), 0., 1.), 2.4), a = mix(uAlpha, mix(.05, .60, g) + .03, uGlass);
  c = mix(c, c * .55 + vec3(.20, .13, .23) * g, uGlass);
  gl_FragColor = vec4(pow(clamp(c, 0., 1.), vec3(1. / 2.2)), a);
}`;
const PICK = /* glsl */`
precision highp float; varying vec3 vP; flat varying float vA; uniform float uId; ${CLIP}
void main(){ clipCut(vP); gl_FragColor = vec4(mod(uId, 256.), floor(uId / 256.), floor(vA + .5), 255.) / 255.; }`;
const SVERT = /* glsl */`varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;
const SFRAG = /* glsl */`
precision highp float; varying vec2 vUv; varying vec3 vP;
uniform sampler2D uTex, uLab, uLut; uniform vec2 uPx, uSize; uniform float uHasLab, uPick, uLit; uniform vec4 uOther[2];
float code(vec2 q){ return floor(texture2D(uLab, q).r * 255. + .5); }
vec4 look(vec2 q){ return texture2D(uLut, vec2((code(q) + .5) / 256., .5)); }
// smooth, sharp enlargement (Catmull-Rom) once a picture point is bigger than a screen point
float grey(vec2 uv){
  vec2 s = uv * uSize, w = fwidth(s); if (max(w.x, w.y) > .9) return texture2D(uTex, uv).r;
  vec2 b = floor(s - .5) + .5, f = s - b, w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), m = w1 + w2;
  vec2 t0 = (b - 1.) / uSize, t3 = (b + 2.) / uSize, tm = (b + w2 / m) / uSize;
  float r = texture2D(uTex, vec2(tm.x, t0.y)).r * m.x * w0.y + texture2D(uTex, vec2(t0.x, tm.y)).r * w0.x * m.y + texture2D(uTex, tm).r * m.x * m.y + texture2D(uTex, vec2(t3.x, tm.y)).r * w3.x * m.y + texture2D(uTex, vec2(tm.x, t3.y)).r * m.x * w3.y;
  return r / (m.x * w0.y + w0.x * m.y + m.x * m.y + w3.x * m.y + m.x * w3.y);
}
void main(){
  if (dot(vP, uOther[0].xyz) <= uOther[0].w || dot(vP, uOther[1].xyz) <= uOther[1].w) discard;
  float t = texture2D(uTex, vUv).r, a = 1. - smoothstep(.90, .955, t); if (a < .4) discard;
  if (uPick > .5) { gl_FragColor = vec4(uHasLab > .5 ? code(vUv) / 255. : 0., 1., 0., 1.); return; }
  float g = grey(vUv), wide = texture2D(uTex, vUv, 3.5).r, near = texture2D(uTex, vUv, 1.2).r;
  g = min(g, .89); g += (g - min(near, .89)) * .35 + (g - min(wide, .89)) * .30;    // clearer layers and edges
  g = clamp((g - .10) / .78, 0., 1.);
  vec3 c = g < .55 ? mix(vec3(.060, .035, .070), vec3(.50, .425, .455), g / .55) : mix(vec3(.50, .425, .455), vec3(.985, .965, .935), (g - .55) / .45);
  c *= mix(1., .42, smoothstep(.85, .945, near)) * uLit;                            // a fine dark contour instead of a pale fringe
  if (uHasLab > .5) {
    vec2 q = vUv / uPx - .5, f = smoothstep(0., 1., fract(q)), b = (floor(q) + .5) * uPx;
    vec4 m00 = look(b), m10 = look(b + vec2(uPx.x, 0.)), m01 = look(b + vec2(0., uPx.y)), m11 = look(b + uPx);
    vec4 w = vec4((1. - f.x) * (1. - f.y), f.x * (1. - f.y), (1. - f.x) * f.y, f.x * f.y);
    vec4 A = vec4(m00.a, m10.a, m01.a, m11.a), T = step(.04, A) * w, H = step(.9, A) * w;
    float tint = dot(T, vec4(1.)), sel = dot(H, vec4(1.));
    vec3 col = (m00.rgb * T.x + m10.rgb * T.y + m01.rgb * T.z + m11.rgb * T.w) / max(tint, .001);
    float lum = dot(c, vec3(.3, .6, .1)); vec3 dyed = col * (.22 + 1.02 * lum) + .10 * lum * lum;
    c = mix(c, dyed, smoothstep(.25, .75, tint) * mix(.58, .26, step(.5, sel)));
    float e = fwidth(sel) * 1.6 + .02; c = mix(c, vec3(1., .83, .30), (1. - smoothstep(e * .5, e * 1.5, abs(sel - .5))) * step(.001, sel));
  }
  gl_FragColor = vec4(c, a);
}`;
const BVERT = /* glsl */`varying vec2 vU; void main(){ vU = position.xy; gl_Position = vec4(position.xy, 1., 1.); }`;
const BFRAG = /* glsl */`precision highp float; varying vec2 vU; uniform vec3 uIn, uOut; uniform float uAsp;
void main(){ float r = length(vec2((vU.x - .02) * mix(1., uAsp, .5) * .72, vU.y - .10)); vec3 c = mix(uIn, uOut, smoothstep(.05, 1.25, r)); float d = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); gl_FragColor = vec4(c + (d - .5) / 255., 1.); }`;

export class BrainScene {
  /** @param {{renderer:THREE.WebGLRenderer, model:object, load:(p:string)=>Promise<ArrayBuffer>, part:(p:string,o:number,n:number,s?:AbortSignal)=>Promise<Uint8Array>, image:(b:Uint8Array,fine:boolean)=>Promise<any>, inflate:(b:Uint8Array)=>Promise<Uint8Array>, decoder:object, dirty:()=>void}} o */
  constructor(o) {
    Object.assign(this, o);
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(28, 1, 5, 2000); this.camera.position.set(-260, 120, 330); this.target = new THREE.Vector3();
    this.items = new Map(this.model.items.map((it, i) => [it.id, Object.assign(it, { num: i + 1 })])); this.byNum = [null, ...this.model.items];
    this.meshes = new Map(); this.packs = new Map(); this.visible = new Set(); this.selected = new Set();
    this.cuts = {}; this.light = false; this.cutDeep = false; this.areas = false; this.cortex = 'solid'; this.bySource = false; this.sliceColour = false; this.hovered = null;
    this.shared = { uCut: { value: [OFF(), OFF(), OFF()] }, uHi: { value: new THREE.Color('#ffd34d') }, uPal: { value: this.#palette() } };
    this.pickTarget = new THREE.WebGLRenderTarget(1, 1); this.slices = {}; this.slicePacks = {};
    this.renderer.setOpaqueSort((a, b) => a.renderOrder - b.renderOrder || (a.object.userData.near ?? 0) - (b.object.userData.near ?? 0) || a.id - b.id); // nearest first: what lies behind is then skipped
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const col = h => { const c = parseInt(h.slice(1), 16); return new THREE.Vector3(c >> 16, c >> 8 & 255, c & 255).divideScalar(255); };
    this.back = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: BVERT, fragmentShader: BFRAG, uniforms: { uIn: { value: col('#43294f') }, uOut: { value: col('#1e1024') }, uAsp: { value: 1 } }, depthTest: false, depthWrite: false }));
    this.back.frustumCulled = false; this.back.renderOrder = -10; this.scene.add(this.back);
    this.lut = new THREE.DataTexture(new Uint8Array(1024), 256, 1); this.lut.needsUpdate = true;
  }
  #palette() {
    const d = new Uint8Array(64 * 4), c = new THREE.Color();
    for (const it of this.model.items) if (it.area) { c.set(it.c); d.set([c.r * 255, c.g * 255, c.b * 255, 235], it.area * 4); }
    const t = new THREE.DataTexture(d, 64, 1); t.needsUpdate = true; return t;
  }
  packOf(id) { const it = this.items.get(id); return it.area ? this.items.get(it.on).p : it.p; }
  basis(it) { return this.model.basis[it.src]; }
  /** load one pack of meshes, once */
  loadPack(name) {
    if (!this.packs.has(name)) this.packs.set(name, (async () => {
      const buf = new Uint8Array(await this.load(`data/${name}.bin`)); let n = 0;
      for (const it of this.model.items) if (it.p === name && it.m) { this.#build(it, buf); if (++n % 12 === 0) await new Promise(r => setTimeout(r)); }
      this.refresh();
    })().catch(e => { this.packs.delete(name); throw e; }));
    return this.packs.get(name);
  }
  /** triangles for drawing while the picture moves: a tenth of the full number, over the same points */
  async loadLight() { this.lightBuf = new Uint8Array(await this.load('data/light.bin')); for (const m of this.meshes.values()) this.#lighter(m); if (this.light) this.#swap(true); }
  #lighter(mesh) {
    const d = mesh.userData, { it } = d; if (!it.l || !this.lightBuf || d.geo[1] !== d.geo[0]) return; const [ni, o, n] = it.l, big = it.m[0] > 65535, ix = new Uint8Array(ni * (big ? 4 : 2)); this.decoder.decodeIndexBuffer(ix, ni, big ? 4 : 2, this.lightBuf.subarray(o, o + n));
    const g = d.geo[0], l = new THREE.BufferGeometry(); for (const k in g.attributes) l.setAttribute(k, g.attributes[k]); l.setIndex(new THREE.BufferAttribute(big ? new Uint32Array(ix.buffer) : new Uint16Array(ix.buffer), 1)); l.boundingBox = g.boundingBox; l.boundingSphere = g.boundingSphere; d.geo[1] = l;
  }
  /** full or light triangles */
  setLight(on) { if (on === this.light) return; this.light = on; this.#swap(on); for (const m of this.meshes.values()) for (const x of [...m.userData.mats, m.userData.pre?.material]) if (x) x.side = on ? THREE.FrontSide : THREE.DoubleSide; }
  #swap(on, keep) { for (const m of this.meshes.values()) { const d = m.userData, g = d.geo[on && d.it.g !== keep ? 1 : 0]; m.geometry = g; d.ghost.geometry = g; if (d.pre) d.pre.geometry = g; } }
  #build(it, buf) {
    const [nv, ni, off, len] = it.m, D = this.decoder; let o = off;
    const take = n => { const s = buf.subarray(o, o + n); o += n; return s; };
    const pos = new Uint8Array(nv * 8); D.decodeVertexBuffer(pos, nv, 8, take(len[0]));
    const nrm = new Uint8Array(nv * 4); D.decodeVertexBuffer(nrm, nv, 4, take(len[1]));
    let col = null; if (len.length === 4) { col = new Uint8Array(nv * 4); D.decodeVertexBuffer(col, nv, 4, take(len[2])); }
    const big = nv > 65535, idx = new Uint8Array(ni * (big ? 4 : 2)); D.decodeIndexBuffer(idx, ni, big ? 4 : 2, take(len[len.length - 1]));
    const g = new THREE.BufferGeometry(), P = new Uint16Array(pos.buffer);
    g.setAttribute('pos', new THREE.BufferAttribute(P, 4, false)); g.setAttribute('nrm', new THREE.BufferAttribute(new Int8Array(nrm.buffer), 4, true));
    if (col) g.setAttribute('tint', new THREE.BufferAttribute(col, 4, true));
    g.setIndex(new THREE.BufferAttribute(big ? new Uint32Array(idx.buffer) : new Uint16Array(idx.buffer), 1));
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < P.length; i += 4) for (let d = 0; d < 3; d++) { const v = P[i + d]; if (v < lo[d]) lo[d] = v; if (v > hi[d]) hi[d] = v; }
    const box = new THREE.Box3(new THREE.Vector3(...lo.map(v => v * SPAN / Q + LOW)), new THREE.Vector3(...hi.map(v => v * SPAN / Q + LOW)));
    g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const S = this.shared, folded = it.g === 'cortex' || it.id === 'cb_cortex', u = {
      uCut: S.uCut, uHi: S.uHi, uPal: S.uPal, uAreaSel: { value: 0 }, uCutOn: { value: 0 }, uColor: { value: new THREE.Color(it.c) }, uTint: { value: col ? 1 : 0 },
      uAlpha: { value: 1 }, uGlass: { value: 0 }, uSel: { value: 0 }, uDim: { value: 0 }, uAreas: { value: 0 }, uGloss: { value: it.g === 'art' ? .5 : folded ? .20 : .26 }, uFold: { value: folded ? .85 : .35 }, uId: { value: it.num } };
    const made = CUT => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, side: THREE.DoubleSide, defines: CUT ? { CUT } : {} }), mats = [made(0), made(1)];
    const mesh = new THREE.Mesh(g, mats[0]); mesh.matrixAutoUpdate = false; mesh.visible = false;
    Object.assign(mesh.userData, { it, uni: u, mats, folded, geo: [g, g], own: new THREE.Color(it.c), src: new THREE.Color(BASIS_COLOUR[this.basis(it)]), tint: col ? 1 : 0, pick: new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: PICK, uniforms: u, side: THREE.DoubleSide, defines: { CUT: 1 } }) });
    this.scene.add(mesh); this.meshes.set(it.id, mesh);
    // when selected, the part hidden behind other structures shines through
    const ghost = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...u, uAlpha: { value: .55 } }, defines: { CUT: 1 }, side: THREE.FrontSide, transparent: true, depthWrite: false, depthFunc: THREE.GreaterDepth }));
    ghost.renderOrder = 1; ghost.matrixAutoUpdate = false; ghost.visible = false; mesh.userData.ghost = ghost; this.scene.add(ghost);
    if (it.g === 'cortex') { // depth first, so that glass shows only its nearest surface
      const pre = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: DEPTH, uniforms: u, side: THREE.DoubleSide, colorWrite: false, transparent: true, defines: { CUT: 1 } }));
      pre.renderOrder = 10; pre.matrixAutoUpdate = false; pre.visible = false; mesh.userData.pre = pre; this.scene.add(pre);
    }
    this.#lighter(mesh); if (this.light) { this.light = false; this.setLight(true); }
  }
  get cutAxes() { return Object.keys(this.cuts); }
  /** push the state into the meshes */
  refresh() {
    const axes = this.cutAxes, P = this.shared.uCut.value; ['x', 'y', 'z'].forEach((a, i) => { const c = this.cuts[a]; P[i].copy(OFF()); if (c) { P[i].setComponent(i, c.keep); P[i].w = c.keep * c.mm; } });
    const areaSel = {}; for (const id of this.selected) { const it = this.items.get(id); if (it?.area) areaSel[it.on] = it.area; }
    for (const [id, m] of this.meshes) {
      const d = m.userData, it = d.it, U = d.uni, pial = id.startsWith('cx_L0'), outer = it.g === 'cortex', sel = this.selected.has(id), glass = pial && this.cortex === 'glass';
      m.visible = this.visible.has(id) && !(pial && this.cortex === 'off') && !(id === 'cb_white' && !axes.length && !sel && this.visible.has('cb_cortex'));
      U.uSel.value = sel ? 1 : id === this.hovered ? .28 : 0;
      U.uCutOn.value = axes.length && (outer || id === 'cb_cortex' || id === 'cb_white' || this.cutDeep) ? 1 : 0;
      U.uAreas.value = pial && this.areas && !this.bySource ? 1 : 0; U.uAreaSel.value = areaSel[id] ?? 0; U.uGlass.value = glass ? 1 : 0;
      const src = this.bySource && !pial; U.uColor.value.copy(src ? m.userData.src : m.userData.own); U.uTint.value = src ? 0 : m.userData.tint;
      const cut = U.uCutOn.value, tr = glass || sel, mat = m.material = d.mats[cut]; if (mat.transparent !== tr) { mat.transparent = tr; mat.needsUpdate = true; } mat.depthWrite = !glass; if (d.pre) d.pre.visible = m.visible && glass;
      m.renderOrder = glass ? 11 : sel ? 2 : 0; m.userData.ghost.visible = m.visible && sel && !outer && !(this.cutDeep && axes.length);
    }
    for (const a in this.slices) { const s = this.slices[a], o = axes.filter(b => b !== a); s.mesh.visible = !!this.cuts[a] && s.ready; o.length = 2; [0, 1].forEach(i => s.uni.uOther.value[i].copy(o[i] ? P[AXES[o[i]]] : OFF())); }
    this.#lut(); this.dirty();
  }
  hover(id) { if (id === this.hovered) return; this.hovered = id; for (const [k, m] of this.meshes) if (!this.selected.has(k)) m.userData.uni.uSel.value = k === id ? .28 : 0; this.dirty(true); }
  // ---- tissue sections --------------------------------------------------
  sliceList(axis) { return this.model.slices.axes[axis].n; }
  sliceMM(axis, k) { const s = this.model.slices; return s.origin[AXES[axis]] + (k + .5) * s.sp; }
  nearest(axis, mm) { const L = this.sliceList(axis); let b = 0; for (let i = 1; i < L.length; i++) if (Math.abs(this.sliceMM(axis, L[i][0]) - mm) < Math.abs(this.sliceMM(axis, L[b][0]) - mm)) b = i; return b; }
  #slice(axis) {
    if (this.slices[axis]) return this.slices[axis];
    const a = AXES[axis], S = this.model.slices, o = [0, 1, 2].filter(i => i !== a), E = i => S.ext[i].map(v => S.origin[i] + v * S.sp), [u0, u1] = E(o[0]), [v0, v1] = E(o[1]);
    const uni = { uTex: { value: null }, uLab: { value: null }, uLut: { value: this.lut }, uPx: { value: new THREE.Vector2() }, uSize: { value: new THREE.Vector2(1, 1) }, uHasLab: { value: 0 }, uPick: { value: 0 }, uLit: { value: [.86, 1, .95][a] }, uOther: { value: [OFF(), OFF()] } };
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: SVERT, fragmentShader: SFRAG, uniforms: uni, side: THREE.DoubleSide, transparent: true, depthWrite: true }));
    mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.visible = false; this.scene.add(mesh);
    const w = Math.ceil((S.ext[o[0]][1] - S.ext[o[0]][0]) / 2), h = Math.ceil((S.ext[o[1]][1] - S.ext[o[1]][0]) / 2); uni.uPx.value.set(1 / w, 1 / h);
    return this.slices[axis] = { axis, a, o, u0, u1, v0, v1, w, h, mesh, uni, ready: false, want: -1, low: -1, fine: -1, lab: null };
  }
  #lut() {
    const d = this.lut.image.data, c = new THREE.Color(); d.fill(0);
    this.model.slices.items.forEach((L, i) => { if (!L || !L[0]) return; const it = this.items.get(L[0]); if (!it) return;
      if (this.selected.has(L[0]) || it.g === 'hippo' && this.selected.has('hippocampus_' + it.s)) { // the hippocampus lights up with all its subfields
         c.set('#ffd34d'); d.set([c.r * 255, c.g * 255, c.b * 255, 255], i * 4); }
      else if (this.sliceColour && !['cortex', 'cereb', 'vent'].includes(it.g) || this.sliceColour && it.g === 'cereb' && !it.id.startsWith('cb_c') && it.id !== 'cb_white') { c.set(it.c); d.set([Math.sqrt(c.r) * 255, Math.sqrt(c.g) * 255, Math.sqrt(c.b) * 255, 110], i * 4); } });
    this.lut.needsUpdate = true;
  }
  /** cuts: list of {axis, index, keep, mm?}; keep 1 removes the + side. mm places the plane between two sections while it moves */
  setCuts(list) {
    const was = this.cuts; this.cuts = {};
    for (const c of list) {
      const k = this.sliceList(c.axis)[c.index][0], mm = c.mm ?? this.sliceMM(c.axis, k), s = this.#slice(c.axis);
      this.cuts[c.axis] = { axis: c.axis, index: c.index, keep: c.keep, k, mm };
      const p = s.mesh.geometry.attributes.position; [[s.u0, s.v0], [s.u1, s.v0], [s.u1, s.v1], [s.u0, s.v1]].forEach(([u, v], i) => { const q = [0, 0, 0]; q[s.a] = mm; q[s.o[0]] = u; q[s.o[1]] = v; p.setXYZ(i, ...q); }); p.needsUpdate = true;
      if (s.want !== c.index || !was[c.axis]) { s.want = c.index; this.#fetch(s); }
    }
    this.refresh();
  }
  #small(axis) { return (this.later ?? Promise.resolve()).then(() => this.slicePack(axis)); }
  slicePack(axis) { return this.slicePacks[axis] ??= this.load(`data/slices_${axis}.bin`).then(b => { const u = new Uint8Array(b); this.slicePacks[axis].done = true; return u; }).catch(e => { delete this.slicePacks[axis]; throw e; }); }
  /** small picture first (or the sharp one at once when the small ones are not here yet), names, then the sharp picture */
  #fetch(s) {
    const pack = this.#small(s.axis), quick = !!this.slicePacks[s.axis]?.done, A = this.model.slices.axes[s.axis];
    clearTimeout(s.timer); s.abort?.abort(); s.abort = null;
    const sharp = async () => {
      const i = s.want; if (s.fine === i || !this.cuts[s.axis]) return; const ab = s.abort = new AbortController(), [f, o, n] = A.f[i];
      try {
        const im = await this.image(await this.part(`data/full_${s.axis}${String(f).padStart(2, '0')}.bin`, o, n, ab.signal), true); if (s.want !== i) return;
        this.#tex(s, im); s.fine = i; s.low = -1; s.ready = true; this.refresh();
      } catch (e) { if (e.name !== 'AbortError') throw e; }
    };
    const small = async () => {
      if (s.busy) return; s.busy = true;
      try { const b = await pack; while (s.named !== s.want) { const i = s.want, [, lo, ln, la, lnn] = A.n[i];
        const [im, lab] = await Promise.all([s.fine === i ? null : this.image(b.subarray(A.imgStart + lo, A.imgStart + lo + ln), false), this.inflate(b.subarray(la, la + lnn))]);
        if (im && s.fine !== i) { this.#tex(s, im); s.low = i; s.fine = -1; }
        const t = new THREE.DataTexture(lab, s.w, s.h, THREE.RedFormat); t.unpackAlignment = 1; t.needsUpdate = true; s.uni.uLab.value?.dispose(); s.uni.uLab.value = t; s.uni.uHasLab.value = 1; s.lab = lab; s.named = i; s.ready = true; this.refresh(); this.named?.(); } }
      finally { s.busy = false; }
    };
    const wait = quick ? new Promise(r => { s.timer = setTimeout(r, this.fineDelay ?? 140); }).then(sharp) : sharp();
    s.sharp = wait; s.done = Promise.all([small(), wait]); s.done.catch(e => this.failed?.(e)); wait.catch(() => {});
  }
  settled() { return Promise.all(this.cutAxes.map(a => this.slices[a].done)); }
  /** the sharp pictures are here; names may still be on their way */
  seen() { return Promise.all(this.cutAxes.map(a => this.slices[a].sharp)); }
  #tex(s, img) {
    const t = img.data ? new THREE.DataTexture(img.data, img.width, img.height, img.data.length === img.width * img.height ? THREE.RedFormat : THREE.RGBAFormat) : new THREE.Texture(img);
    if (img.data) t.unpackAlignment = 1;
    t.flipY = false; t.premultiplyAlpha = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
    s.uni.uTex.value?.dispose(); s.uni.uTex.value = t; s.uni.uSize.value.set(img.width, img.height);
  }
  // ---- picking ------------------------------------------------------------
  /** draw structure numbers instead of colours into a small picture; returns RGBA bytes, bottom row first */
  #ids(target, w, h, view) {
    const cam = this.camera, r = this.renderer, old = r.getClearColor(new THREE.Color()), oa = r.getClearAlpha(), hid = [this.back].filter(m => m.visible); this.back.visible = false; this.#swap(true, 'tract'); // light meshes tell the names just as well, but thinned-out fibres don't
    cam.setViewOffset(...view); r.setClearColor(0, 0); r.setRenderTarget(target);
    for (const m of this.meshes.values()) { const d = m.userData; d.now = m.material; m.material = d.pick; for (const x of [d.ghost, d.pre]) if (x?.visible) { x.visible = false; hid.push(x); } if (m.visible && d.uni.uGlass.value) { m.visible = false; hid.push(m); } }
    const S = Object.values(this.slices); for (const s of S) { s.uni.uPick.value = 1; s.mesh.material.transparent = false; }
    r.clear(); r.render(this.scene, cam); const px = new Uint8Array(w * h * 4); r.readRenderTargetPixels(target, 0, 0, w, h, px);
    for (const m of this.meshes.values()) m.material = m.userData.now; this.#swap(this.light); for (const s of S) { s.uni.uPick.value = 0; s.mesh.material.transparent = true; } hid.forEach(m => { m.visible = true; });
    r.setRenderTarget(null); r.setClearColor(old, oa); this.#window(); return px;
  }
  #name(r, g, b) {
    if (g === 255) { const L = this.model.slices.items[r]; return L ? { id: L[0], name: L[1], side: L[2], slice: true } : null; }
    const it = this.byNum[r + g * 256]; if (!it) return null;
    if (b && this.areas) { const a = this.items.get(`area_${b}_${it.s}`); if (a) return { id: a.id, name: a.n, side: a.s }; }
    return { id: it.id, name: it.n, side: it.s };
  }
  /** what is under the point (CSS px)? returns {id, name, side} or null */
  pick(x, y, w, h) { const p = this.#ids(this.pickTarget, 1, 1, [w, h, x + (this.off?.[0] ?? 0), y + (this.off?.[1] ?? 0), 1, 1]); return p[3] ? this.#name(p[0], p[1], p[2]) : null; }
  /** which structure is where on the screen, coarse; for the name labels */
  map(w, h, cols) {
    const rows = Math.max(1, Math.round(cols * h / w)); if (!this.mapTarget || this.mapTarget.width !== cols || this.mapTarget.height !== rows) { this.mapTarget?.dispose(); this.mapTarget = new THREE.WebGLRenderTarget(cols, rows); }
    const p = this.#ids(this.mapTarget, cols, rows, [w, h, this.off?.[0] ?? 0, this.off?.[1] ?? 0, w, h]), ids = new Int32Array(cols * rows), names = [null], seen = new Map();
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const q = ((rows - 1 - j) * cols + i) * 4; if (!p[q + 3]) continue; const key = p[q] | p[q + 1] << 8 | (this.areas && p[q + 1] < 255 ? p[q + 2] : 0) << 16; let n = seen.get(key); if (n === undefined) { const o = this.#name(p[q], p[q + 1], p[q + 2]); n = o ? names.push(o) - 1 : 0; seen.set(key, n); } ids[j * cols + i] = n || -1; }
    return { cols, rows, ids, names };
  }
  bounds(ids) { const b = new THREE.Box3(); for (const id of ids) { const m = this.meshes.get(id); if (m) b.union(m.geometry.boundingBox); } return b; }
  /** move the picture so that panels do not cover it: [left px, up px, width, height] */
  offset(o) { this.off = o; this.#window(); this.dirty(); }
  #window() { const o = this.off; if (o?.[0] || o?.[1]) this.camera.setViewOffset(o[2], o[3], o[0], o[1], o[2], o[3]); else this.camera.clearViewOffset(); }
  render() {
    const c = this.camera.position; for (const m of this.meshes.values()) if (m.visible) { const b = m.geometry.boundingSphere; m.userData.near = b.center.distanceTo(c) - (m.userData.folded ? b.radius : 0); }
    this.back.material.uniforms.uAsp.value = this.camera.aspect; this.camera.lookAt(this.target); this.renderer.render(this.scene, this.camera);
  }
}
