/** Differential pair／CML：理想 tail current source，兩個相同元件 */
import { abs, scale } from './cplx';
import { rb, stamp, type Hbt } from './hbt';
import { KB, Net, QE } from './net';
export interface DiffSet { itail: number; rl: number; cl: number; /** 前一級的輸出電阻 */ rs: number; vcc: number }
export const DIFF0: DiffSet = { itail: 6e-3, rl: 50, cl: 20e-15, rs: 50, vcc: 2.5 };
/** I_C 的 ideality factor，由工作點 g_m 反推：n = I_C/(g_m·V_T) */
export const ideality = (h: Hbt) => h.ic / (h.gm * ((KB * h.T) / QE));
/** 給定差動輸入，解兩側 I_C（含 r_b、r_e 壓降與有限 β） */
export function diffDC(h: Hbt, vid: number, n = ideality(h)): { i1: number; i2: number } {
  const vt = (n * KB * h.T) / QE, b = h.ic / h.ib, a = b / (b + 1), it = 2 * h.ic / a, R = h.re + rb(h) / (b + 1);
  // x = I_E1／I_tail：V_id = n·V_T·ln(x/(1−x)) + I_tail·(2x−1)·(r_e + r_b/(β+1))；右側對 x 單調
  let lo = -60, hi = 60; for (let k = 0; k < 80; k++) { const u = (lo + hi) / 2, x = 1 / (1 + Math.exp(-u)); if (vt * u + it * (2 * x - 1) * R > vid) hi = u; else lo = u; }
  const x = 1 / (1 + Math.exp(-(lo + hi) / 2)); return { i1: a * it * x, i2: a * it * (1 - x) };
}
/** 差動半電路：輸入 R_S、輸出 R_L‖C_L 的電壓增益 */
export function diffGain(h: Hbt, S: DiffSet, f: number) { const n = new Net(f), B = n.node(), C = n.node(); stamp(n, h, B, C, 0); n.r(B, 0, S.rs); n.r(C, 0, S.rl); n.c(C, 0, S.cl); return abs(scale(n.trans(C, B), 1 / S.rs)); }
export interface Diff { gain: number; bw: number; swing: number; gbw: number; power: number; sat: boolean }
export function diffpair(h: Hbt, S: DiffSet): Diff {
  const g0 = diffGain(h, S, 1e6), t = g0 / Math.SQRT2; let lo = 1e6, hi = 1e6; while (hi < 1e14 && diffGain(h, S, hi) > t) { lo = hi; hi *= 1.5; }
  for (let k = 0; k < 50; k++) { const m = Math.sqrt(lo * hi); if (diffGain(h, S, m) > t) lo = m; else hi = m; }
  const bw = Math.sqrt(lo * hi), swing = 2 * h.ic * S.rl;
  // CML：下一級 base 最高到 V_CC、本級 collector 最低 V_CC − swing，B-C 順偏約等於 swing
  return { gain: g0, bw, swing, gbw: g0 * bw, power: (2 * h.ic + 2 * h.ib) * S.vcc, sat: swing > 0.4 };
}
