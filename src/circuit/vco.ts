/** Cross-coupled LC VCO：線性起振分析；phase noise 只用 Leeson 模型估算 */
import { stamp, type Hbt } from './hbt';
import { KB, Net } from './net';
export interface VcoSet { f0: number; /** 差動電感 */ l: number; Q: number; /** 每側的 buffer 負載電容 */ cbuf: number; vmax: number; F: number; df: number; vcc: number }
export const VCO0: VcoSet = { f0: 120e9, l: 20e-12, Q: 15, cbuf: 5e-15, vmax: 0.6, F: 5, df: 1e6, vcc: 1.5 };
/** cross-coupled pair 的差動導納（含 buffer 電容） */
export function pairY(h: Hbt, S: VcoSet, f: number) { const n = new Net(f), P = n.node(), N = n.node(); stamp(n, h, N, P, 0); stamp(n, h, P, N, 0, 'Q2'); n.c(P, 0, S.cbuf); n.c(N, 0, S.cbuf); const Y = n.twoPort(P, N).Y; return { g: (Y[0][0].re - Y[0][1].re) / 2, b: (Y[0][0].im - Y[0][1].im) / 2 }; }
const coil = (S: VcoSet, f: number) => { const x = 2 * Math.PI * f * S.l, r = (2 * Math.PI * S.f0 * S.l) / S.Q, d = r * r + x * x; return { g: r / d, b: -x / d }; };
export interface Vco { ok: boolean; status: string; margin: number; fosc: number; ctank: number; cdev: number; gneg: number; gtank: number; rp: number; amp: number; limited: boolean; pn: number; power: number }
const BAD = (status: string, x: Partial<Vco> = {}): Vco => ({ ok: false, status, margin: NaN, fosc: NaN, ctank: NaN, cdev: NaN, gneg: NaN, gtank: NaN, rp: NaN, amp: NaN, limited: false, pn: NaN, power: NaN, ...x });
export function vco(h: Hbt, S: VcoSet, ctank?: number): Vco {
  const w0 = 2 * Math.PI * S.f0, a0 = pairY(h, S, S.f0), cdev = a0.b / w0, C = ctank ?? -(a0.b + coil(S, S.f0).b) / w0;
  if (!(C > 0)) return BAD('元件與 buffer 的 capacitance 已超過 f0 允許的總 capacitance：請減小 L 或縮小元件', { cdev, ctank: C });
  const im = (f: number) => pairY(h, S, f).b + coil(S, f).b + 2 * Math.PI * f * C;
  let fosc = NaN; for (let k = 0; k < 200 && isNaN(fosc); k++) for (const s of [1, -1]) { const a = S.f0 * (1 + s * k * 0.004), b = S.f0 * (1 + s * (k + 1) * 0.004); if (b > 0 && im(a) * im(b) <= 0) { let lo = a, hi = b; const sg = Math.sign(im(a)) || 1; for (let q = 0; q < 50; q++) { const m = (lo + hi) / 2; if (im(m) * sg > 0) lo = m; else hi = m; } fosc = Math.abs(im(a)) < 1e-14 ? a : (lo + hi) / 2; break; } }
  if (isNaN(fosc)) return BAD('在 f0 附近找不到 resonance frequency');
  const y = pairY(h, S, fosc), g = coil(S, fosc).g, margin = -y.g / g, it = 2 * h.ic, rp = 1 / g;
  // 方波切換 I_tail/2 流過差動 R_p，基波振幅 (2/π)·I_tail·R_p；超過 vmax 時由電壓限制
  const a = (2 / Math.PI) * it * rp, amp = Math.min(a, S.vmax), ps = (amp * amp) / (2 * rp);
  const pn = 10 * Math.log10(((2 * S.F * KB * h.T) / ps) * (1 + (fosc / (2 * S.Q * S.df)) ** 2)), start = margin > 1;
  return { ok: true, status: start ? (margin < 2 ? '△ 可起振，但餘裕低於常用的 2 倍' : '✓ 可起振') : y.g >= 0 ? '✗ 不起振：pair 在此頻率已不提供 negative resistance' : '✗ 不起振：negative resistance 不足以抵銷 tank 損耗', margin, fosc, ctank: C, cdev, gneg: -y.g, gtank: g, rp, amp, limited: a > S.vmax, pn: start ? pn : NaN, power: it * S.vcc };
}
