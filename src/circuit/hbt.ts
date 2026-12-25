import { abs, c, inv } from './cplx';
import { masonU, Net, noiseParams, QE, stability, type Node } from './net';
/** 整個元件（非單位面積）的 hybrid-π 與 noise 所需電流；SI 單位 */
export interface Hbt {
  ic: number; ib: number; gm: number; gpi: number; go: number;
  /** cpi = cje + gm·tauF */
  cpi: number; cje: number; tauF: number; cmu: number;
  rbi: number; rbx: number; re: number; rc: number; T: number;
  /** 寄生電容：接在 r_bx 與 r_bi 之間的節點，因此會經由 r_bx 充電 */ cbex: number; ccbx: number; ccs: number; /** 與 ccs 串聯的基板電阻 */ rsub?: number;
}
export const rb = (h: Hbt) => h.rbi + h.rbx;
export const cpiTot = (h: Hbt) => h.cpi + h.cbex;
export const cmuTot = (h: Hbt) => h.cmu + h.ccbx;
/** 把一個 HBT 接進電路；電阻為 0 時直接併節點 */
export function stamp(n: Net, h: Hbt, B: Node, C: Node, E: Node, tag = 'Q1') {
  const mk = (x: Node, r: number, T: number, t: string) => { if (r <= 0) return x; const i = n.node(); n.r(x, i, r, T, `${tag} ${t}`); return i; };
  // noise 依規格只含 r_b、r_e 的 thermal noise 與 I_B、I_C 的 shot noise；r_c 不計
  const bx = mk(B, h.rbx, h.T, 'r_b'), b = mk(bx, h.rbi, h.T, 'r_b'), e = mk(E, h.re, h.T, 'r_e'), cc = mk(C, h.rc, 0, 'r_c');
  n.y(b, e, c(h.gpi, n.w * h.cpi)); n.y(b, cc, c(0, n.w * h.cmu)); n.y(cc, e, c(h.go)); n.gm(cc, e, b, e, h.gm);
  if (h.cbex) n.c(bx, E, h.cbex); if (h.ccbx) n.c(bx, C, h.ccbx); if (h.ccs) n.y(C, 0, inv(c(h.rsub ?? 0, -1 / (n.w * h.ccs))));
  n.inoise(b, e, 2 * QE * h.ib, `${tag} I_B`); n.inoise(cc, e, 2 * QE * h.ic, `${tag} I_C`);
}
export function ce(h: Hbt, f: number) { const n = new Net(f), B = n.node(), C = n.node(); stamp(n, h, B, C, 0); return n.twoPort(1, 2); }
export interface Extrap { f: number; at: number; slope: number; ok: boolean }
/** 在 f·g^(1/k) 的平坦區外插：找局部斜率最接近 −20 dB/decade 的頻率；ok = 斜率誤差 < 1 dB/decade */
export function extrap(g: (f: number) => number, lo = 1e8, hi = 3e12): Extrap {
  let best: Extrap = { f: NaN, at: NaN, slope: NaN, ok: false }; const n = 90, s = Math.log(hi / lo) / n;
  // g 為功率增益（|h21|² 或 U）
  for (let i = 0; i <= n; i++) {
    const f = lo * Math.exp(i * s), a = g(f / 1.05), b = g(f * 1.05), m = g(f); if (!(a > 0 && b > 0 && m > 1) || !isFinite(a * b * m)) continue;
    const k = (10 * Math.log10(b / a)) / Math.log10(1.05 ** 2); if (!best.ok && isNaN(best.f) || Math.abs(k + 20) < Math.abs(best.slope + 20)) best = { f: f * Math.sqrt(m), at: f, slope: k, ok: Math.abs(k + 20) < 1 };
  }
  return best;
}
export const h21 = (h: Hbt, f: number) => { const { Y } = ce(h, f); return abs(Y[1][0]) / abs(Y[0][0]); };
export const fT = (h: Hbt) => extrap((f) => h21(h, f) ** 2);
export const fmax = (h: Hbt) => extrap((f) => masonU(ce(h, f).Y));
/** 近似式：f_T/(8π·r_b·C_μ) 開根號；r_b·C_μ 取各電容實際充電路徑的時間常數和 */
export const fmaxApprox = (h: Hbt, ft = fT(h).f) => Math.sqrt(ft / (8 * Math.PI * (rb(h) * h.cmu + h.rbx * h.ccbx)));
export function at(h: Hbt, f: number) { const t = ce(h, f), s = stability(t.Y); return { ...t, ...s, U: masonU(t.Y), h21: abs(t.Y[1][0]) / abs(t.Y[0][0]), noise: noiseParams(t) }; }
/** 等比例並聯 m 個元件 */
export function parallel(h: Hbt, m: number): Hbt { return { ...h, ic: h.ic * m, ib: h.ib * m, gm: h.gm * m, gpi: h.gpi * m, go: h.go * m, cpi: h.cpi * m, cje: h.cje * m, cmu: h.cmu * m, rbi: h.rbi / m, rbx: h.rbx / m, re: h.re / m, rc: h.rc / m, cbex: h.cbex * m, ccbx: h.ccbx * m, ccs: h.ccs * m, rsub: h.rsub && h.rsub / m }; }
