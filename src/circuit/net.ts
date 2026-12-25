import { abs2, add, c, conj, div, inv, minv, mul, scale, sub, type C, type M } from './cplx';
export const KB = 1.380649e-23, QE = 1.602176634e-19, T0 = 290, Z0 = 50;
/** 節點；0 為接地 */
export type Node = number;
interface Noise { a: Node; b: Node; s: number; tag: string }
export interface TwoPort { Y: M; S: M; /** 短路 noise current correlation matrix（A²/Hz） */ CY: M }
export interface NoiseParams { Fmin: number; Rn: number; Yopt: C; Gopt: C }
/** 線性交流電路：複數 nodal analysis，單一頻率 */
export class Net {
  private n = 0; private e: [Node, Node, C][] = []; private g: [Node, Node, Node, Node, C][] = []; readonly noise: Noise[] = [];
  constructor(readonly f: number) {}
  get w() { return 2 * Math.PI * this.f; }
  node(): Node { return ++this.n; }
  y(a: Node, b: Node, v: C) { this.e.push([a, b, v]); }
  /** 電阻；T > 0 時加入 thermal noise */
  r(a: Node, b: Node, R: number, T = 0, tag = 'R') { this.y(a, b, c(1 / R)); if (T > 0) this.noise.push({ a, b, s: (4 * KB * T) / R, tag }); }
  c(a: Node, b: Node, C: number) { this.y(a, b, c(0, this.w * C)); }
  /** 有限 Q 的理想化電感與電容：串聯電阻固定為 f0 時的電抗／Q */
  lq(a: Node, b: Node, L: number, Q: number, f0: number, T = 300, tag = 'matching') { this.lossy(a, b, c(isFinite(Q) ? (2 * Math.PI * f0 * L) / Q : 0, this.w * L), T, tag); }
  cq(a: Node, b: Node, C: number, Q: number, f0: number, T = 300, tag = 'matching') { this.lossy(a, b, c(isFinite(Q) ? 1 / (2 * Math.PI * f0 * C * Q) : 0, -1 / (this.w * C)), T, tag); }
  private lossy(a: Node, b: Node, z: C, T: number, tag: string) { const y = inv(z); this.y(a, b, y); if (y.re > 0) this.noise.push({ a, b, s: 4 * KB * T * y.re, tag }); }
  /** 電流 gm·(V_cp − V_cn) 由 a 流向 b */
  gm(a: Node, b: Node, cp: Node, cn: Node, g: C | number) { this.g.push([a, b, cp, cn, typeof g === 'number' ? c(g) : g]); }
  inoise(a: Node, b: Node, s: number, tag: string) { this.noise.push({ a, b, s, tag }); }
  matrix(): M {
    const m: M = Array.from({ length: this.n }, () => Array.from({ length: this.n }, () => c(0)));
    const st = (i: Node, j: Node, v: C) => { if (i && j) m[i - 1][j - 1] = add(m[i - 1][j - 1], v); };
    for (const [a, b, v] of this.e) { st(a, a, v); st(b, b, v); const u = scale(v, -1); st(a, b, u); st(b, a, u); }
    for (const [a, b, p, q, v] of this.g) { const u = scale(v, -1); st(a, p, v); st(b, q, v); st(a, q, u); st(b, p, u); }
    return m;
  }
  /** 各節點對 port 的開路阻抗矩陣（含 port 端的參考導納） */
  private z(ports: Node[], g: number) { const m = this.matrix(); for (const p of ports) m[p - 1][p - 1] = add(m[p - 1][p - 1], c(g)); return minv(m); }
  twoPort(p1: Node, p2: Node): TwoPort {
    const g = 1 / Z0, Z = this.z([p1, p2], g), P = [p1 - 1, p2 - 1], Zp = P.map((i) => P.map((j) => Z[i][j]));
    const S = Zp.map((r, i) => r.map((v, j) => sub(scale(v, 2 * g), c(i === j ? 1 : 0)))), Yt = minv(Zp), Y = Yt.map((r, i) => r.map((v, j) => sub(v, c(i === j ? g : 0))));
    // 每個 noise source 在兩個 port 的電壓，再換成短路電流
    const CY: M = [[c(0), c(0)], [c(0), c(0)]];
    for (const s of this.noise) {
      const v = P.map((i) => sub(s.a ? Z[i][s.a - 1] : c(0), s.b ? Z[i][s.b - 1] : c(0))), i = [0, 1].map((k) => add(mul(Yt[k][0], v[0]), mul(Yt[k][1], v[1])));
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) CY[a][b] = add(CY[a][b], scale(mul(i[a], conj(i[b])), s.s));
    }
    return { Y, S, CY };
  }
  /** 節點 out 對注入 in 的 transimpedance（不加參考導納） */
  trans(out: Node, inp: Node): C { return minv(this.matrix())[out - 1][inp - 1]; }
  /** 直接計算：source Ys 接在 p1、輸出取 p2 電壓；回傳 noise factor 與各來源的貢獻 */
  nf(p1: Node, p2: Node, Ys: C): { F: number; parts: Record<string, number> } {
    const m = this.matrix(); m[p1 - 1][p1 - 1] = add(m[p1 - 1][p1 - 1], Ys); m[p2 - 1][p2 - 1] = add(m[p2 - 1][p2 - 1], c(1 / Z0));
    const Z = minv(m), o = p2 - 1, src = 4 * KB * T0 * Ys.re * abs2(Z[o][p1 - 1]), parts: Record<string, number> = {}; let F = 1;
    for (const s of this.noise) { const h = sub(s.a ? Z[o][s.a - 1] : c(0), s.b ? Z[o][s.b - 1] : c(0)), v = (s.s * abs2(h)) / src; parts[s.tag] = (parts[s.tag] ?? 0) + v; F += v; }
    return { F, parts };
  }
}
/** 由 CY 換成 chain noise correlation，再得 F_min、R_n、Y_opt */
export function noiseParams(t: TwoPort): NoiseParams {
  const { Y, CY } = t, y21 = Y[1][0], y11 = Y[0][0], k = 4 * KB * T0;
  // e_n = −i2/y21；i_n = i1 − i2·y11/y21
  const vv = CY[1][1].re / abs2(y21), a = div(y11, y21);
  const ii = CY[0][0].re + abs2(a) * CY[1][1].re - 2 * mul(conj(a), CY[0][1]).re;
  const iv = add(scale(div(CY[0][1], conj(y21)), -1), scale(div(a, conj(y21)), CY[1][1].re)); // <i_n e_n*>
  const Rn = vv / k, Yc = scale(iv, 1 / vv), Gu = Math.max(0, ii - abs2(iv) / vv) / k;
  const Gopt = Math.sqrt(Gu / Rn + Yc.re * Yc.re), Yopt = c(Gopt, -Yc.im), y = scale(Yopt, Z0);
  return { Fmin: 1 + 2 * Rn * (Gopt + Yc.re), Rn, Yopt, Gopt: div(sub(c(1), y), add(c(1), y)) };
}
export const nfAt = (n: NoiseParams, Ys: C) => n.Fmin + (n.Rn / Ys.re) * abs2(sub(Ys, n.Yopt));
/** Mason's unilateral gain */
export function masonU(Y: M) { const [[a, b], [d, e]] = Y; return abs2(sub(d, b)) / (4 * (a.re * e.re - b.re * d.re)); }
export function stability(Y: M) {
  const [[a, b], [d, e]] = Y, p = mul(b, d), K = (2 * a.re * e.re - p.re) / Math.hypot(p.re, p.im), msg = Math.sqrt(abs2(d) / abs2(b));
  return { K, msg, mag: K >= 1 ? msg * (K - Math.sqrt(K * K - 1)) : NaN };
}
/** 輸出端接 YL 時的輸入導納；輸入端接 YS 時的輸出導納 */
export const yin = (Y: M, YL: C) => sub(Y[0][0], div(mul(Y[0][1], Y[1][0]), add(Y[1][1], YL)));
export const yout = (Y: M, YS: C) => sub(Y[1][1], div(mul(Y[0][1], Y[1][0]), add(Y[0][0], YS)));
export const dB10 = (v: number) => 10 * Math.log10(v);
