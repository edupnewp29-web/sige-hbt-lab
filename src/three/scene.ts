import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { geFraction, junctions } from '../physics/material';
import { GE_MAX, type DeviceParams } from '../physics/params';
import { delayOf, fs, pct, type Delay } from '../solver/delay';
import type { PointResult } from '../solver/jobs';

const LEN = 12, HH = 2.2, DD = 2.6; // 顯示尺寸
/** nm → 顯示座標：base 區放大，使 40 nm 的 base 在 540 nm 的元件中仍看得見 */
export function mapper(p: DeviceParams) {
  const j = junctions(p), X = [0, j.je, j.jc, j.sub, j.L], raw = [Math.sqrt(p.We), 2.2 * Math.sqrt(p.Wb), Math.sqrt(p.Wc), 0.6 * Math.sqrt(p.Wsub)], t = raw.reduce((a, b) => a + b, 0), U = [0];
  for (const r of raw) U.push(U[U.length - 1] + (r / t) * LEN);
  const f = (a: number[], b: number[]) => (v: number) => { let i = 0; while (i < 3 && v > a[i + 1]) i++; return b[i] + ((v - a[i]) / (a[i + 1] - a[i])) * (b[i + 1] - b[i]); };
  return { to: (v: number) => f(X, U)(v) - LEN / 2, inv: (u: number) => f(U, X)(u + LEN / 2), U: U.map((v) => v - LEN / 2) };
}
/** 延遲著色：單一色相，占比越高越深（深色主題越亮）；60% 以上為最深 */
export const HEAT_MAX = 0.6, HEAT = { light: ['#f6e7dc', '#ee9a5f', '#a63603'], dark: ['#43362f', '#b5561f', '#ffb27a'] };
export function heat(share: number, dark: boolean) { const c = HEAT[dark ? 'dark' : 'light'].map((v) => new THREE.Color(v)), t = Math.min(1, share / HEAT_MAX) * 2; return t < 1 ? c[0].lerp(c[1], t) : c[1].lerp(c[2], t - 1); }
export interface Look { /** 延遲著色（否則顯示結構與 Ge） */ delay: boolean; cut: boolean; dep: boolean; particles: boolean; band: boolean }
const NP = 260, LOW = 1.3; // LOW：窄區標籤往下移的距離
class DeviceView {
  readonly g = new THREE.Group(); private body: THREE.Mesh[] = []; private dep: THREE.Mesh[] = []; private band: THREE.Mesh | null = null; private cur: THREE.Mesh;
  private eP: THREE.InstancedMesh; private hP: THREE.InstancedMesh; private eS = new Float32Array(NP * 3); private hS = new Float32Array(NP * 3); private nE = 0; private nH = 0; private vE = 0; private vH = 0;
  map = mapper({ We: 100, Wb: 40, Wc: 300, Wsub: 100 } as DeviceParams); private r: PointResult | null = null;
  hit: THREE.Mesh[] = []; /** 並排的小圖只標最慢的一段 */ tiny = false; delay: Delay | null = null;
  constructor() {
    const s = new THREE.SphereGeometry(0.055, 8, 6);
    this.eP = new THREE.InstancedMesh(s, new THREE.MeshBasicMaterial(), NP); this.hP = new THREE.InstancedMesh(s, new THREE.MeshBasicMaterial(), NP);
    this.eP.frustumCulled = this.hP.frustumCulled = false; this.g.add(this.eP, this.hP);
    for (let i = 0; i < NP * 3; i++) { this.eS[i] = Math.random(); this.hS[i] = Math.random(); }
    this.cur = new THREE.Mesh(new THREE.BoxGeometry(0.03, HH + 0.25, DD + 0.25), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false })); this.cur.visible = false; this.g.add(this.cur);
  }
  private clear(a: THREE.Mesh[]) { for (const m of a) { this.g.remove(m); m.geometry.dispose(); const mt = m.material as THREE.MeshStandardMaterial; mt.map?.dispose(); mt.dispose(); } a.length = 0; }
  update(r: PointResult, look: Look, dark: boolean) {
    this.r = r; const p = r.params, m = (this.map = mapper(p)); this.clear(this.body); this.clear(this.dep); if (this.band) { this.clear([this.band]); this.band = null; } this.hit = [];
    const C = dark ? ['#3d6fa8', '#8b5a3c', '#35628f', '#274a70'] : ['#8fb8e6', '#d9b49a', '#a9cbef', '#7da7d6'];
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 4; const cx = cv.getContext('2d')!;
    const D = (this.delay = look.delay ? delayOf(r) : null), zc = D?.zones.map((z) => heat(z.share, dark));
    const geC = new THREE.Color(dark ? '#f05a9b' : '#c81e6e'), t = new THREE.Color();
    for (let i = 0; i < 1024; i++) { const u = -LEN / 2 + ((i + 0.5) / 1024) * LEN, x = m.inv(u), k = u < m.U[1] ? 0 : u < m.U[2] ? 1 : u < m.U[3] ? 2 : 3; if (D && zc) t.copy(zc[Math.max(0, D.zones.findIndex((z) => x < z.b))] ?? zc[4]); else t.set(C[k]).lerp(geC, Math.min(1, geFraction(p, x) / GE_MAX) ** 0.7); cx.fillStyle = `#${t.getHexString()}`; cx.fillRect(i, 0, 1, 4); }
    // 分區之間留細線，相鄰顏色相近時仍分得開
    if (D) for (const z of D.zones.slice(0, 4)) { cx.fillStyle = dark ? '#1b1b1b' : '#ffffff'; cx.fillRect(Math.round(((m.to(z.b) + LEN / 2) / LEN) * 1024) - 2, 0, 4, 4); }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const box = (h: number, d: number, y: number, z: number, op: number) => {
      const g = new THREE.BoxGeometry(LEN, h, d), uv = g.attributes.uv, pos = g.attributes.position; for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / LEN + 0.5, 0.5);
      const me = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65, metalness: 0.05, transparent: op < 1, opacity: op, depthWrite: op === 1 })); me.position.set(0, y, z); this.g.add(me); this.body.push(me); this.hit.push(me); return me; };
    if (look.cut) { box(HH * 0.5, DD, -HH * 0.25, 0, 1); box(HH * 0.5, DD * 0.45, HH * 0.25, -DD * 0.275, 1); } else box(HH, DD, 0, 0, 0.42);
    const pad = (x0: number, x1: number, y: number, h: number) => { const me = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, h > 1 ? DD * 0.92 : DD * 0.35), new THREE.MeshStandardMaterial({ color: dark ? 0xc9ced6 : 0x8c949e, metalness: 0.6, roughness: 0.35 })); me.position.set((x0 + x1) / 2, y, h > 1 ? 0 : -DD * 0.3); this.g.add(me); this.body.push(me); };
    pad(m.U[0] - 0.22, m.U[0], 0, HH * 0.92); pad(m.U[4], m.U[4] + 0.22, 0, HH * 0.92); const mid = (m.U[1] + m.U[2]) / 2; pad(mid - 0.25, mid + 0.25, HH / 2 + 0.1, 0.2);
    if (D && !this.tiny) for (const z of [D.zones[1], D.zones[3]]) { const me = new THREE.Mesh(new THREE.BoxGeometry(0.025, LOW + 0.2, 0.025), new THREE.MeshBasicMaterial({ color: dark ? 0xb8b8b8 : 0x666666 })); me.position.set((m.to(z.a) + m.to(z.b)) / 2, -HH / 2 - (LOW + 0.2) / 2, DD / 2); this.g.add(me); this.body.push(me); }
    if (look.dep && r.ok) for (const [a, b] of [r.profile.depE, r.profile.depC]) { const u0 = m.to(a), u1 = m.to(b); if (!(u1 > u0)) continue; const me = new THREE.Mesh(new THREE.BoxGeometry(u1 - u0, HH + 0.06, DD + 0.06), new THREE.MeshBasicMaterial({ color: 0xf2a600, transparent: true, opacity: 0.28, depthWrite: false })); me.position.set((u0 + u1) / 2, 0, 0); this.g.add(me); this.dep.push(me); }
    if (look.band && r.ok) {
      const q = r.profile, n = 220, v: number[] = [], ix: number[] = []; let j = 0; let hi = -Infinity, lo = Infinity; for (const e of q.Ec) { hi = Math.max(hi, e); lo = Math.min(lo, e); } const sc = 2.0 / Math.max(1.2, hi - lo);
      for (let i = 0; i <= n; i++) { const u = -LEN / 2 + (i / n) * LEN, x = m.inv(u); while (j < q.x.length - 2 && q.x[j + 1] < x) j++; const y = HH / 2 + 0.75 + (q.Ec[j] + ((q.Ec[j + 1] - q.Ec[j]) * (x - q.x[j])) / (q.x[j + 1] - q.x[j]) - lo) * sc; v.push(u, y, -DD / 2, u, y, -DD * 0.05); if (i) { const k = i * 2; ix.push(k - 2, k - 1, k, k, k - 1, k + 1); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.computeVertexNormals();
      this.band = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: dark ? 0x338ced : 0x257de0, side: THREE.DoubleSide, transparent: true, opacity: 0.8, roughness: 0.6 })); this.g.add(this.band);
    }
    (this.eP.material as THREE.MeshBasicMaterial).color.set(dark ? '#9fd0ff' : '#0b4fa8'); (this.hP.material as THREE.MeshBasicMaterial).color.set(dark ? '#ffb27a' : '#b83c00');
    // 粒子為示意：數量與速度隨 log(I) 變化
    const lv = (i: number) => (r.ok && i > 0 ? Math.max(0, Math.min(1, (Math.log10(i) + 12) / 10)) : 0), a = lv(r.metrics.ic), b = lv(r.metrics.ib);
    this.nE = look.particles ? Math.round(NP * a) : 0; this.vE = 0.05 + 0.32 * a; this.nH = look.particles ? Math.round(NP * 0.5 * b) : 0; this.vH = 0.08 + 0.3 * b;
  }
  tick(dt: number) {
    const M = new THREE.Matrix4(), m = this.map, mid = (m.U[1] + m.U[2]) / 2;
    for (let i = 0; i < NP; i++) {
      if (i < this.nE) { const s = (this.eS[i * 3] = (this.eS[i * 3] + dt * this.vE * (0.8 + 0.4 * this.eS[i * 3 + 1])) % 1); M.makeTranslation(-LEN / 2 + s * LEN, (this.eS[i * 3 + 1] - 0.5) * HH * 0.86, (this.eS[i * 3 + 2] - 0.5) * DD * 0.9); } else M.makeTranslation(0, -999, 0);
      this.eP.setMatrixAt(i, M);
      if (i < this.nH) { const s = (this.hS[i * 3] = (this.hS[i * 3] + dt * this.vH) % 1), y1 = (this.hS[i * 3 + 1] - 0.5) * HH * 0.8, z = -DD * 0.3 + (this.hS[i * 3 + 2] - 0.5) * DD * 0.35; const k = 0.25; if (s < k) M.makeTranslation(mid, HH / 2 + (y1 - HH / 2) * (s / k), z); else M.makeTranslation(mid + (-LEN / 2 - mid) * ((s - k) / (1 - k)), y1, z + 0.6 * ((s - k) / (1 - k)) * this.hS[i * 3 + 2]); } else M.makeTranslation(0, -999, 0);
      this.hP.setMatrixAt(i, M);
    }
    this.eP.instanceMatrix.needsUpdate = this.hP.instanceMatrix.needsUpdate = true;
  }
  cursor(x: number | null) { this.cur.visible = x != null && !!this.r; if (x != null) this.cur.position.x = this.map.to(x); }
  anchors(): [string, THREE.Vector3, boolean?][] { const U = this.map.U, y = -HH / 2 - 0.3, z = DD / 2; const c = (a: number, b: number) => new THREE.Vector3((U[a] + U[b]) / 2, y, z).add(this.g.position); const mid = (U[1] + U[2]) / 2, D = this.delay;
    // 窄的 E-B、C-B 區放到第二列，避免與左右標籤重疊
    if (D) return [...D.zones.filter((v) => !this.tiny || v === D.top).map((v): [string, THREE.Vector3, boolean] => { const two = v.key === 'EB' || v.key === 'BC'; return [`${v.name} ${fs(v.tau)}・${pct(v.share)}`, new THREE.Vector3((this.map.to(v.a) + this.map.to(v.b)) / 2, y - (two && !this.tiny ? LOW : 0), z).add(this.g.position), v === D.top]; }), ['B', new THREE.Vector3(mid, HH / 2 + 0.45, -DD * 0.3).add(this.g.position)]];
    return [['Emitter n⁺', c(0, 1)], ['Base p', c(1, 2)], ['Collector n', c(2, 3)], ['Sub n⁺', c(3, 4)], ['B', new THREE.Vector3(mid, HH / 2 + 0.45, -DD * 0.3).add(this.g.position)]]; }
}
export class Scene3D {
  look: Look = { delay: true, cut: true, dep: false, particles: false, band: true };
  private r!: THREE.WebGLRenderer; private s = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(36, 1, 0.1, 200); private ctl!: OrbitControls; private a = new DeviceView(); private b = new DeviceView();
  private labels = document.createElement('div'); private pool: HTMLElement[] = []; private data: { dev: PointResult; ref: PointResult | null; names: [string, string] } | null = null; private dark = false; private t0 = 0; private vis = true; private home = true;
  readonly ok: boolean;
  /** 比較、教學等模式的矮版面：兩個元件左右並排 */ compact = false; private side = false;
  constructor(private host: HTMLElement, onHover: (x: number | null) => void) {
    try { this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true }); this.ok = true; } catch { this.ok = false; host.insertAdjacentHTML('beforeend', '<p class="nogl">此瀏覽器無法啟用 WebGL，3D 元件不顯示；其餘圖表與計算不受影響。</p>'); return; }
    this.r.setPixelRatio(Math.min(2, devicePixelRatio)); host.append(this.r.domElement, this.labels); this.labels.className = 'labels3d'; this.r.domElement.setAttribute('aria-label', '3D 元件，可拖曳旋轉、滾輪或雙指縮放');
    this.s.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 2.1)); const d = new THREE.DirectionalLight(0xffffff, 1.8); d.position.set(4, 9, 8); this.s.add(d, this.a.g, this.b.g); this.b.g.visible = false;
    this.ctl = new OrbitControls(this.cam, this.r.domElement); this.ctl.enableDamping = true; this.ctl.minDistance = 6; this.ctl.maxDistance = 60; this.ctl.addEventListener('start', () => (this.home = false));
    this.r.domElement.style.touchAction = 'pan-y';
    new ResizeObserver(() => this.size()).observe(host); new IntersectionObserver((e) => (this.vis = e[0].isIntersecting)).observe(host);
    const ray = new THREE.Raycaster(), v = new THREE.Vector2(); let down = false;
    this.r.domElement.addEventListener('pointerdown', () => (down = true)); addEventListener('pointerup', () => (down = false));
    this.r.domElement.addEventListener('pointermove', (e) => { if (down) return; const q = this.r.domElement.getBoundingClientRect(); v.set(((e.clientX - q.left) / q.width) * 2 - 1, 1 - ((e.clientY - q.top) / q.height) * 2); ray.setFromCamera(v, this.cam); const h = ray.intersectObjects(this.a.hit)[0]; onHover(h ? this.a.map.inv(h.point.x - this.a.g.position.x) : null); });
    this.r.domElement.addEventListener('pointerleave', () => onHover(null));
    this.reset(); requestAnimationFrame((t) => this.loop(t));
  }
  reset() { if (!this.ok) return; this.home = true; this.size(); }
  private size() {
    const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    if (this.home) { const two = this.b.g.visible, sd = two && this.side, k = Math.max((sd ? 31 : two ? 16 : 14.2) / (2 * Math.tan((18 * Math.PI) / 180) * this.cam.aspect), two && !sd ? 24 : 12.6); this.cam.position.set(sd ? 0 : k * 0.3, k * (sd ? 0.35 : 0.42), k * 0.9); this.ctl.target.set(0, sd ? 0.35 : two ? 0.9 : 1.0, 0); this.ctl.update(); }
  }
  set(dev: PointResult, ref: PointResult | null, names: [string, string], dark: boolean) { this.data = { dev, ref, names }; this.dark = dark; this.refresh(); }
  refresh() {
    if (!this.ok || !this.data) return; const { dev, ref } = this.data, was = this.b.g.visible, ws = this.side; this.side = this.compact && this.host.clientWidth > 1.5 * this.host.clientHeight;
    this.a.tiny = this.b.tiny = !!ref && this.side; this.a.update(dev, this.look, this.dark); this.b.g.visible = !!ref; if (ref) this.b.update(ref, this.look, this.dark);
    const sd = !!ref && this.side; this.a.g.position.set(sd ? -7.6 : 0, ref && !sd ? 2.5 : this.look.delay && !this.look.band ? 1.7 : 0, 0); // 沒有 Ec 地形時上移置中，留出下方標籤的空間
    this.b.g.position.set(sd ? 7.6 : 0, sd ? 0 : -3.3, 0); if ((was !== !!ref || ws !== this.side) && this.home) this.size();
  }
  cursor(x: number | null) { if (this.ok) { this.a.cursor(x); this.b.cursor(x); } }
  private loop(t: number) {
    requestAnimationFrame((u) => this.loop(u)); const dt = Math.min(0.05, (t - this.t0) / 1000); this.t0 = t; if (!this.vis || document.hidden) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches; this.a.tick(still ? 0 : dt); if (this.b.g.visible) this.b.tick(still ? 0 : dt);
    this.ctl.update(); this.r.render(this.s, this.cam);
    const L: [string, THREE.Vector3, boolean?][] = [...this.a.anchors()]; let dv = Infinity; if (this.b.g.visible && this.data) { L.push(...this.b.anchors()); dv = L.length; const at = (v: DeviceView) => (this.side ? new THREE.Vector3(v.g.position.x, -2.5, 1.3) : new THREE.Vector3(4.6, v.g.position.y + 2.6, 0)); L.push([this.data.names[0], at(this.a)], [this.data.names[1], at(this.b)]); }
    const w = this.host.clientWidth, h = this.host.clientHeight;
    while (this.pool.length < L.length) { const e = document.createElement('span'); this.labels.append(e); this.pool.push(e); }
    // 元件名稱先放，其餘標籤若與已放置的重疊就不顯示
    const placed: [number, number, number, number][] = [];
    const rank = (i: number) => (i >= dv ? 2 : L[i]?.[2] ? 1 : 0);
    [...this.pool.keys()].sort((a, b) => rank(b) - rank(a)).forEach((i) => { const e = this.pool[i], l = L[i]; e.hidden = !l; if (!l) return; if (e.textContent !== l[0]) e.textContent = l[0]; e.className = i >= dv ? 'dev' : l[2] ? 'slow' : ''; const p = l[1].clone().project(this.cam); const X = ((p.x + 1) / 2) * w, Y = ((1 - p.y) / 2) * h, bw = e.offsetWidth / 2, bh = e.offsetHeight / 2; e.style.transform = `translate(-50%,-50%) translate(${X.toFixed(1)}px,${Y.toFixed(1)}px)`; const hit = placed.some((q) => Math.abs(q[0] - X) < q[2] + bw && Math.abs(q[1] - Y) < q[3] + bh - 2); e.style.visibility = hit ? 'hidden' : ''; if (!hit) placed.push([X, Y, bw, bh]); });
  }
}
