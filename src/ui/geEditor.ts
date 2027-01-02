import { geKnots, junctions } from '../physics/material';
import { GE_MAX, GE_TRUST, type DeviceParams } from '../physics/params';
import { h } from './dom';
const NS = 'http://www.w3.org/2000/svg', W = 280, H = 150, M = { l: 30, r: 10, t: 12, b: 26 };
/** 可拖動 4 個控制點的 Ge profile 編輯器；也支援鍵盤方向鍵 */
export class GeEditor {
  readonly el = h('div', { class: 'geed' }); private svg = document.createElementNS(NS, 'svg'); private p!: DeviceParams; private drag = -1; private dom: [number, number] = [0, 1];
  constructor(private on: (d: Partial<DeviceParams>) => void) {
    this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`); this.svg.setAttribute('role', 'group'); this.svg.setAttribute('aria-label', 'Ge profile 編輯器，可拖動控制點'); this.el.append(this.svg);
    this.svg.addEventListener('pointerdown', (e) => {
      const q = this.pt(e), k = geKnots(this.p); let b = 1e9; k.forEach((v, i) => { const d = Math.hypot(this.X(v[0]) - q[0], this.Y(v[1]) - q[1]); if (d < b) { b = d; this.drag = i; } });
      if (b > 30) { this.drag = -1; return; } this.svg.setPointerCapture(e.pointerId); e.preventDefault();
    });
    this.svg.addEventListener('pointermove', (e) => { if (this.drag < 0) return; const [x, y] = this.pt(e); this.move(this.drag, this.dom[0] + ((x - M.l) / (W - M.l - M.r)) * (this.dom[1] - this.dom[0]), (1 - (y - M.t) / (H - M.t - M.b)) * GE_MAX); });
    const up = () => (this.drag = -1); this.svg.addEventListener('pointerup', up); this.svg.addEventListener('pointercancel', up);
  }
  private X(v: number) { return M.l + ((v - this.dom[0]) / (this.dom[1] - this.dom[0])) * (W - M.l - M.r); }
  private Y(g: number) { return M.t + (1 - g / GE_MAX) * (H - M.t - M.b); }
  private pt(e: PointerEvent): [number, number] { const r = this.svg.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]; }
  private move(i: number, x: number, g: number) {
    const p = this.p, j = junctions(p), G = Math.round(Math.max(0, Math.min(GE_MAX, g)) * 200) / 200, cl = (v: number, a: number, b: number) => Math.round(Math.max(a, Math.min(b, v)));
    if (i === 1) this.on({ geE: G, geOffE: cl(x - j.je, -20, Math.min(40, p.Wb - 4)), geShape: 'trapezoidal' });
    else if (i === 2) this.on({ geC: G, geOffC: cl(x - j.jc, -Math.min(40, p.Wb - 4), 80), geShape: 'trapezoidal' });
    else if (i === 0) this.on({ geRamp: cl(j.je + p.geOffE - x, 1, 30) }); else this.on({ geRamp: cl(x - (j.jc + p.geOffC), 1, 30) });
  }
  set(p: DeviceParams) {
    this.p = p; const j = junctions(p), pad = Math.max(Math.min(35, p.Wb + 8), p.Wb * 0.4); if (this.drag < 0) this.dom = [Math.max(0, j.je - Math.max(pad, p.geRamp - p.geOffE + 5)), Math.min(j.L, j.jc + Math.max(pad, p.geOffC + p.geRamp + 5))];
    const k = geKnots(p), X = (v: number) => this.X(v).toFixed(1), Y = (v: number) => this.Y(v).toFixed(1), f = document.activeElement?.getAttribute('data-k');
    let s = ''; for (const g of [0, 0.1, 0.2, 0.3, 0.4]) s += `<line class="grid" x1="${M.l}" x2="${W - M.r}" y1="${Y(g)}" y2="${Y(g)}"/><text class="tick" x="${M.l - 4}" y="${+Y(g) + 4}" text-anchor="end">${Math.round(g * 100)}%</text>`;
    s += `<rect class="r-x" x="${M.l}" y="${Y(GE_MAX)}" width="${W - M.l - M.r}" height="${+Y(GE_TRUST) - +Y(GE_MAX)}"/><text class="tick" x="${M.l + 4}" y="${+Y(GE_TRUST) - 4}">extrapolation</text>`;
    s += `<rect class="r-b" x="${X(j.je)}" y="${M.t}" width="${+X(j.jc) - +X(j.je)}" height="${H - M.t - M.b}"/><text class="reg-t" x="${(+X(j.je) + +X(j.jc)) / 2}" y="${M.t + 10}" text-anchor="middle">Base</text>`;
    for (const [v, n] of [[j.je, 'E-B'], [j.jc, 'C-B']] as [number, string][]) s += `<text class="tick" x="${X(v)}" y="${H - 8}" text-anchor="middle">${n} ${v}</text>`;
    s += `<path d="M${X(this.dom[0])} ${Y(0)}${k.map((v) => `L${X(v[0])} ${Y(v[1])}`).join('')}L${X(this.dom[1])} ${Y(0)}" fill="none" stroke="var(--s5)" stroke-width="2.2"/>`;
    const nm = ['Emitter 側 ramp', 'Emitter 側 Ge', 'Collector 側 Ge', 'Collector 側 ramp'];
    k.forEach((v, i) => (s += `<circle data-k="${i}" tabindex="0" role="slider" aria-label="${nm[i]}" aria-valuetext="${v[0].toFixed(0)} nm，${(v[1] * 100).toFixed(1)}%" class="knob" cx="${X(v[0])}" cy="${Y(v[1])}" r="${i === 1 || i === 2 ? 7 : 5}"/>`));
    this.svg.innerHTML = s;
    this.svg.querySelectorAll('circle').forEach((c, i) => c.addEventListener('keydown', (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 0.005], ArrowDown: [0, -0.005] }[e.key]; if (d) { e.preventDefault(); this.move(i, k[i][0] + d[0], k[i][1] + d[1]); } }));
    if (f) (this.svg.querySelector(`[data-k="${f}"]`) as SVGElement | null)?.focus();
  }
}
