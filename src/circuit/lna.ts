/** Cascode LNA：CE（Q1）＋ CB（Q2），輸入與輸出各用一段有限 Q 的 L-section 做 matching */
import { abs, add, c, conj, div, inv, scale, type C } from './cplx';
import { stamp, type Hbt } from './hbt';
import { dB10, Net, noiseParams, stability, yin, yout, type Node } from './net';
export interface LnaSet { f0: number; Q: number; /** emitter degeneration 電感（H） */ le: number; goal: 'noise' | 'gain'; vcc: number }
export const LNA0: LnaSet = { f0: 140e9, Q: 20, le: 2e-12, goal: 'noise', vcc: 2.5 };
/** 一個 matching 元件：電抗 x（串聯）或電納 b（並聯），以 f0 的值換成 L 或 C */
export interface Elem { at: 'series' | 'shunt'; kind: 'L' | 'C'; v: number }
/** port 側到元件側的兩個元件 */
export type Section = [Elem, Elem];
const el = (at: Elem['at'], v: number, w: number): Elem => at === 'series' ? (v >= 0 ? { at, kind: 'L', v: v / w } : { at, kind: 'C', v: -1 / (v * w) }) : v >= 0 ? { at, kind: 'C', v: v / w } : { at, kind: 'L', v: -1 / (v * w) };
/** 讓 R0 經兩個無損元件後呈現導納 Y；最多四個解 */
export function lSections(Y: C, w: number, R0 = 50): Section[] {
  const Z = inv(Y), out: Section[] = [];
  if (Z.re > 0 && Z.re < R0) { const q = Math.sqrt(R0 / Z.re - 1); for (const s of [1, -1]) out.push([el('shunt', (s * q) / R0, w), el('series', Z.im + s * q * Z.re, w)]); }
  if (Y.re > 0 && Y.re < 1 / R0) { const q = Math.sqrt(1 / (R0 * Y.re) - 1); for (const s of [1, -1]) out.push([el('series', s * q * R0, w), el('shunt', Y.im + s * q * Y.re, w)]); }
  return out;
}
function place(n: Net, port: Node, dev: Node, s: Section, S: LnaSet) {
  const put = (e: Elem, a: Node, b: Node) => (e.kind === 'L' ? n.lq(a, b, e.v, S.Q, S.f0) : n.cq(a, b, e.v, S.Q, S.f0));
  for (const e of s) e.at === 'series' ? put(e, port, dev) : put(e, e === s[0] ? port : dev, 0);
}
function core(n: Net, h: Hbt, S: LnaSet, B: Node, O: Node) { const m = n.node(), e = S.le > 0 ? n.node() : 0; if (e) n.lq(e, 0, S.le, S.Q, S.f0); stamp(n, h, B, m, e, 'Q1'); stamp(n, h, 0, O, m, 'Q2'); return m; }
export interface LnaDesign { inp: Section; out: Section; iIn: number; iOut: number }
export interface LnaPoint { f: number; s11: number; s21: number; s22: number; s12: number; nf: number; nfmin: number; K: number }
export interface Lna { ok: boolean; status: string; d?: LnaDesign; gain: number; nf: number; nfmin: number; nfminDev: number; bw: number; flo: number; fhi: number; edge: boolean; power: number; K: number; s11: number; s22: number; parts: Record<string, number>; miller: Miller }
export interface Miller { avCe: number; avCas: number; cinCe: number; cinCas: number; s12Ce: number; s12Cas: number }
export function lnaPoint(h: Hbt, S: LnaSet, d: LnaDesign, f: number): LnaPoint & { parts: Record<string, number> } {
  const n = new Net(f), I = n.node(), O = n.node(), B = n.node(), C = n.node(); core(n, h, S, B, C); place(n, I, B, d.inp, S); place(n, O, C, d.out, S);
  const t = n.twoPort(I, O), r = n.nf(I, O, c(1 / 50)), p = (v: C) => 2 * dB10(abs(v));
  return { f, s11: p(t.S[0][0]), s21: p(t.S[1][0]), s12: p(t.S[0][1]), s22: p(t.S[1][1]), nf: dB10(r.F), nfmin: dB10(noiseParams(t).Fmin), K: stability(t.Y).K, parts: r.parts };
}
const NONE = { avCe: NaN, avCas: NaN, cinCe: NaN, cinCas: NaN, s12Ce: NaN, s12Cas: NaN };
const fail = (status: string): Lna => ({ ok: false, status, gain: NaN, nf: NaN, nfmin: NaN, nfminDev: NaN, bw: NaN, flo: NaN, fhi: NaN, edge: false, power: NaN, K: NaN, s11: NaN, s22: NaN, parts: {}, miller: NONE });
/** 自動 matching。fixed 指定沿用哪一種 L-section 解，讓靈敏度比較不會因換拓撲而跳動 */
export function lna(h: Hbt, S: LnaSet, fixed?: { iIn: number; iOut: number }): Lna {
  const w = 2 * Math.PI * S.f0, n = new Net(S.f0), B = n.node(), O = n.node(); core(n, h, S, B, O); const t = n.twoPort(B, O), np = noiseParams(t);
  // gain 目標：輸入與輸出互相影響，疊代求 simultaneous conjugate match
  let Ys = np.Yopt; if (S.goal === 'gain') { for (let k = 0; k < 200; k++) { const YL = conj(yout(t.Y, Ys)); if (YL.re <= 0) break; const nx = conj(yin(t.Y, YL)); if (nx.re <= 0) return fail('輸入端呈現 negative resistance，無法做 conjugate match；請加大 L_E 或改用 noise match'); Ys = scale(add(Ys, nx), 0.5); } }
  const Yo = yout(t.Y, Ys); if (Yo.re <= 0) return fail('輸出端呈現 negative resistance（可能自激）：請加大 L_E 或降低 bias 電流');
  const inp = lSections(Ys, w), out = lSections(conj(Yo), w); if (!inp.length || !out.length) return fail('找不到 matching 解');
  let best: { d: LnaDesign; m: number } | null = null;
  for (let i = 0; i < inp.length; i++) for (let j = 0; j < out.length; j++) {
    if (fixed && inp[fixed.iIn] && out[fixed.iOut] && (i !== fixed.iIn || j !== fixed.iOut)) continue;
    const d: LnaDesign = { inp: inp[i], out: out[j], iIn: i, iOut: j }, p = lnaPoint(h, S, d, S.f0);
    // 取捨：gain 扣掉 noise 代價（noise match 時以 NF 為主）
    const m = p.s21 - (S.goal === 'noise' ? 6 : 1) * p.nf; if (!best || m > best.m) best = { d, m };
  }
  const d = best!.d, p = lnaPoint(h, S, d, S.f0), cut = p.s21 - 3.0103, g = (f: number) => lnaPoint(h, S, d, f).s21 - cut;
  const edge = (dir: 1 | -1) => { let a = S.f0; for (let k = 1; k <= 120; k++) { const b = S.f0 * (1 + dir * k * 0.01); if (b < S.f0 * 0.05 || b > S.f0 * 2) break; if (g(b) < 0) { let lo = a, hi = b; for (let q = 0; q < 30; q++) { const m = (lo + hi) / 2; if (g(m) < 0) hi = m; else lo = m; } return { f: (lo + hi) / 2, e: false }; } a = b; } return { f: a, e: true }; };
  const lo = edge(-1), hi = edge(1);
  return { ok: true, status: p.s11 > 0 || p.s22 > 0 ? '⚠ |S11| 或 |S22| > 1：呈現 negative resistance，會自激' : !(p.K >= 1) ? '△ K < 1：在某些 load 下可能自激' : '✓ K ≥ 1：f0 處無條件穩定', d, gain: p.s21, nf: p.nf, nfmin: p.nfmin, nfminDev: dB10(np.Fmin), bw: hi.f - lo.f, flo: lo.f, fhi: hi.f, edge: lo.e || hi.e, power: h.ic * S.vcc, K: p.K, s11: p.s11, s22: p.s22, parts: p.parts, miller: miller(h, S) };
}
/** Miller effect 的經典比較：同一個電阻負載、1 GHz（相位可忽略），看 Q1 的 base → collector 電壓增益與等效輸入電容；反向隔離取 f0 */
export const MILLER_RL = 100;
export function miller(h: Hbt, S: LnaSet): Miller {
  const S0 = { ...S, le: 0 }, f = (cas: boolean) => {
    const n = new Net(1e9), B = n.node(), O = n.node(), m = cas ? core(n, h, S0, B, O) : (stamp(n, h, B, O, 0), O), Y = n.twoPort(B, O).Y; n.r(O, 0, MILLER_RL);
    return { av: abs(div(n.trans(m, B), n.trans(B, B))), cin: yin(Y, c(1 / MILLER_RL)).im / n.w };
  }, a = f(false), b = f(true), iso = (cas: boolean) => { const n = new Net(S.f0), B = n.node(), O = n.node(); if (cas) core(n, h, S0, B, O); else stamp(n, h, B, O, 0); return 2 * dB10(abs(n.twoPort(B, O).S[0][1])); };
  return { avCe: a.av, avCas: b.av, cinCe: a.cin, cinCas: b.cin, s12Ce: iso(false), s12Cas: iso(true) };
}
export function lnaSweep(h: Hbt, S: LnaSet, d: LnaDesign, n = 61): LnaPoint[] { return Array.from({ length: n }, (_, i) => lnaPoint(h, S, d, S.f0 * (0.6 + (0.8 * i) / (n - 1)))); }
