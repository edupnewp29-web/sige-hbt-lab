/** 來源 B：IHP SG13G2 npn13G2。資料由 tools/sg13g2/gen.py 以 ngspice 離線掃描官方 VBIC model 取得 */
import raw from '../data/sg13g2.json';
import { abs2, c, type M } from './cplx';
import type { Hbt } from './hbt';
import { masonU } from './net';
export interface SgPoint { vbe: number; vce: number; ic: number; ib: number; T: number; h: Record<string, number>; tf: number; err: number; s: number[][]; n: number[][] }
interface Data { meta: { device: string; nx: number; model: string; corner: string; repo: string; commit: string; files: string[]; license: string; ngspice: string; temp: string; icMax: number; fitErr: number; official: Record<string, number> }; vbe: number[]; vce: number[]; f: number[]; pts: SgPoint[]; check: { vbe: number; vce: number; f: number; ic: number; s: number[]; nfmin: number }[] }
/** 資料缺漏時為 null，介面顯示「資料未取得」 */
export const SG: Data | null = (raw as unknown as Data).pts?.length ? (raw as unknown as Data) : null;
const key = (b: number, v: number) => `${b.toFixed(3)}/${v.toFixed(2)}`;
const map = new Map((SG?.pts ?? []).map((p) => [key(p.vbe, p.vce), p]));
/** 某個 V_CE 下 V_BE 的上限（model 註明的電流範圍內） */
export function vbeMax(vce: number): number { if (!SG) return NaN; const hi = SG.vce.find((v) => v >= vce - 1e-9) ?? SG.vce[SG.vce.length - 1]; return Math.max(...SG.pts.filter((p) => p.vce === hi).map((p) => p.vbe)); }
/** 最近的 n 個格點與 Lagrange 權重 */
function lag(g: number[], x: number, n = 4): [number, number][] { let i = g.findIndex((v) => v > x); if (i < 0) i = g.length; const a = Math.max(0, Math.min(g.length - n, i - n / 2)), q = g.slice(a, a + n); return q.map((v, k) => [v, q.reduce((w, u, j) => (j === k ? w : (w * (x - u)) / (v - u)), 1)]); }
function mix(vbe: number, vce: number, f: (p: SgPoint) => number[]): number[] | null {
  if (!SG) return null; let out: number[] | null = null;
  for (const [v, wv] of lag(SG.vce, vce)) { const g = SG.vbe.filter((b) => map.has(key(b, v))); if (g.length < 4 || vbe > g[g.length - 1] + 0.021) return null; for (const [b, wb] of lag(g, vbe)) { const r = f(map.get(key(b, v))!); out ??= r.map(() => 0); r.forEach((x, k) => (out![k] += wv * wb * x)); } }
  return out;
}
/** S-parameter 插值：V_BE、V_CE、log f 皆為三次 */
export function sgS(vbe: number, vce: number, f: number): M | null {
  if (!SG) return null; const lf = SG.f.map(Math.log), w = lag(lf, Math.log(f)).map(([l, x]) => [lf.indexOf(l), x]), r = mix(vbe, vce, (p) => { const o = Array(8).fill(0); for (const [i, x] of w) p.s[i].forEach((v, k) => (o[k] += x * v)); return o; });
  return r && [[c(r[0], r[1]), c(r[2], r[3])], [c(r[4], r[5]), c(r[6], r[7])]];
}
export function s2y(S: M, z0 = 50): M { const [[a, b], [d, e]] = S, p = (x: typeof a, k: number) => c(x.re + k, x.im), A = p(a, 1), D = p(e, 1), m = (x: typeof a, y: typeof a) => c(x.re * y.re - x.im * y.im, x.re * y.im + x.im * y.re), s = (x: typeof a, y: typeof a) => c(x.re - y.re, x.im - y.im), det = s(m(A, D), m(b, d)), q = (x: typeof a) => { const k = abs2(det) * z0; return c((x.re * det.re + x.im * det.im) / k, (x.im * det.re - x.re * det.im) / k); }, n = (x: typeof a) => c(-x.re, -x.im), I = (x: typeof a) => c(1 - x.re, -x.im);
  return [[q(s(m(D, I(a)), m(b, n(d)))), q(s(m(D, n(b)), m(b, I(e))))], [q(s(m(A, n(d)), m(d, I(a)))), q(s(m(A, I(e)), m(d, n(b))))]]; }
/** 由 S-parameter（ngspice 原始資料）取 f_T、f_max：資料格點中斜率最接近 −20 dB/decade 處外插 */
export function sgFt(vbe: number, vce: number): { fT: number; fmax: number } {
  const F = SG!.f.filter((f) => f <= 3e11), Y = F.map((f) => s2y(sgS(vbe, vce, f)!)), ex = (g: number[]) => { let best = NaN, e = Infinity; for (let i = 1; i < F.length - 1; i++) { if (!(g[i - 1] > 0 && g[i + 1] > 0 && g[i] > 1)) continue; const s = (10 * Math.log10(g[i + 1] / g[i - 1])) / Math.log10(F[i + 1] / F[i - 1]); if (Math.abs(s + 20) < e) { e = Math.abs(s + 20); best = F[i] * Math.sqrt(g[i]); } } return best; };
  return { fT: ex(Y.map((y) => abs2(y[1][0]) / abs2(y[0][0]))), fmax: ex(Y.map(masonU)) };
}
/** NF_min（dB）插值，取自 ngspice noise 分析 */
export function sgNfmin(vbe: number, vce: number, f: number): number { const lf = SG!.f.map(Math.log), w = lag(lf, Math.log(f)).map(([l, x]) => [lf.indexOf(l), x]); return mix(vbe, vce, (p) => [w.reduce((a, [i, x]) => a + x * p.n[i][0], 0)])?.[0] ?? NaN; }
const HK = ['gm', 'gpi', 'go', 'cpi', 'cmu', 'rbi', 'rbx', 're', 'rc', 'ccbx', 'cbex', 'ccs', 'rsub'];
/** 等效 hybrid-π（Nx = 4 的單一元件） */
export function sgHbt(vbe: number, vce: number): (Hbt & { err: number }) | null {
  const r = mix(vbe, vce, (p) => [Math.log(p.ic), Math.log(p.ib), p.T, p.tf, p.err, ...HK.map((k) => Math.log(p.h[k]))]); if (!r) return null;
  const h = Object.fromEntries(HK.map((k, i) => [k, Math.exp(r[5 + i])])) as unknown as Hbt, tauF = Math.min(r[3], (0.95 * h.cpi) / h.gm);
  return { ...h, ic: Math.exp(r[0]), ib: Math.exp(r[1]), T: r[2], tauF, cje: h.cpi - h.gm * tauF, err: r[4] };
}
export interface Kirk { icPeak: number; fTpeak: number; i90: number; edge: boolean }
/** peak f_T 之後 f_T 下降 10% 的 I_C，作為 Kirk effect 起始電流；掃描內沒降到就取最大電流並標記 */
export function kirkFrom(rows: { ic: number; fT: number }[]): Kirk {
  const r = rows.filter((q) => isFinite(q.fT) && q.ic > 0); if (!r.length) return { icPeak: NaN, fTpeak: NaN, i90: NaN, edge: false }; let k = 0; r.forEach((q, i) => { if (q.fT > r[k].fT) k = i; }); const t = 0.9 * r[k].fT;
  for (let i = k + 1; i < r.length; i++) if (r[i].fT < t) { const u = (r[i - 1].fT - t) / (r[i - 1].fT - r[i].fT); return { icPeak: r[k].ic, fTpeak: r[k].fT, i90: r[i - 1].ic * (r[i].ic / r[i - 1].ic) ** u, edge: false }; }
  return { icPeak: r[k].ic, fTpeak: r[k].fT, i90: r[r.length - 1].ic, edge: true };
}
const kc = new Map<number, Kirk & { fmaxPeak: number }>();
export function sgKirk(vce: number): Kirk & { fmaxPeak: number } { const v = SG!.vce.reduce((a, b) => (Math.abs(b - vce) < Math.abs(a - vce) ? b : a)); let r = kc.get(v); if (!r) { const P = SG!.pts.filter((p) => p.vce === v), q = P.map((p) => ({ ic: p.ic, ...sgFt(p.vbe, v) })); r = { ...kirkFrom(q), fmaxPeak: Math.max(...q.map((x) => x.fmax)) }; kc.set(v, r); } return r; }
