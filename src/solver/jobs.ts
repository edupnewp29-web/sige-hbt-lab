import type { Bias, DeviceParams } from '../physics/params';
import { Device, type State } from './device';
import { highFreq, type HF } from '../circuit/fromSolver';
import { ibParts, pointMetrics, smallSignal, type PointMetrics } from './extract';
import { solveAt, solveOp, T_MAX, thermalRoot, type Op } from './thermal';

export interface Profile {
  x: Float64Array; ge: Float64Array; dop: Float64Array; nie: Float64Array;
  Ec: Float64Array; Ev: Float64Array; Efn: Float64Array; Efp: Float64Array; n: Float64Array; p: Float64Array;
  /** edge 中點座標與電場（kV/cm）：Ees = 靜電場；Eqn = band grading 造成、只作用在 electron 的 quasi-electric field */
  xm: Float64Array; Ees: Float64Array; Eqn: Float64Array; jn: Float64Array; jp: Float64Array;
  srh: Float64Array; aug: Float64Array; dn: Float64Array; dp: Float64Array;
  depE: [number, number]; depC: [number, number];
}
export interface PointResult { ok: boolean; status: string; metrics: PointMetrics; profile: Profile; params: DeviceParams; runaway?: boolean; /** 只在 ac = true 時計算 */ hf?: HF; /** 0 V（V_BE = V_CE = 0）熱平衡能帶，300 K；E_F = 0 */ eq?: { x: Float64Array; Ec: Float64Array; Ev: Float64Array } }
export interface SweepRow { vbe: number; ok: boolean; runaway?: boolean; tj: number; alt?: boolean; ic: number; ib: number; beta: number; fT: number; gm: number; cin: number; cdiff: number; cdep: number; tau: number[]; ibp: number[]; hf?: HF }
export interface OutCurve { label: string; vbe: number; ib: number; pts: { vce: number; ic: number; ok: boolean; tj: number; runaway?: boolean }[] }

const cache = new Map<string, { d: Device; s: State | null; op?: Op; eq?: PointResult['eq'] }>();
function dev(p: DeviceParams): { d: Device; s: State | null; op?: Op; eq?: PointResult['eq'] } {
  const k = JSON.stringify(p); let c = cache.get(k);
  if (!c) { c = { d: new Device(p), s: null }; cache.set(k, c); if (cache.size > 12) cache.delete(cache.keys().next().value!); }
  return c;
}
const RUN = `Thermal runaway：到 ${T_MAX} K 仍找不到 thermal steady state 解（輸入功率持續大於散熱）`;
export function solvePoint(p: DeviceParams, b: Bias, ac = false): PointResult {
  const c = dev(p); let d = c.d, s: State, runaway = false, heat = '';
  const near = (q?: Bias) => !!q && Math.abs(q.vbe - b.vbe) + Math.abs(q.vce - b.vce) < 0.6;
  if (p.selfHeat) {
    let o = solveOp(p, b, near(c.op?.s.bias) ? c.op : undefined);
    if (!o.ok && c.op) o = solveOp(p, b);
    if (o.ok) c.op = o; d = o.d; s = { ...o.s, converged: o.ok }; runaway = !!o.runaway; heat = `・Tj ${d.T.toFixed(1)} K`;
  } else {
    // 太遠的偏壓從平衡態重新 continuation 比較可靠
    const from = c.s && near(c.s.bias) ? c.s : undefined;
    s = d.solve(b, from);
    if (!s.converged && from) s = d.solve(b);
    if (s.converged) c.s = s;
  }
  const { n, p: h } = d.carriers(s), { srh, aug } = d.recomb(s), { jn, jp } = d.fluxes(s), bd = d.bands(s), N = d.N;
  const xm = new Float64Array(N - 1), Ees = new Float64Array(N - 1), Eqn = new Float64Array(N - 1);
  for (let i = 0; i < N - 1; i++) {
    xm[i] = 0.5 * (d.x[i] + d.x[i + 1]);
    Ees[i] = (-(s.psi[i + 1] - s.psi[i]) * d.Vt) / d.h[i] / 1e3;
    Eqn[i] = (-(d.Vn[i + 1] - d.Vn[i]) * d.Vt) / d.h[i] / 1e3;
    jn[i] *= 1.602176634e-19; jp[i] *= 1.602176634e-19;
  }
  if (ac && !c.eq) { const e = c.d.equilibrium(); if (e.converged) { const v = c.d.bands(e); c.eq = { x: c.d.x, Ec: v.Ec, Ev: v.Ev }; } }
  const m = pointMetrics(d, s), zero = new Float64Array(N);
  const ss = s.converged && b.vbe > 0.2 ? smallSignal(d, s) : null;
  // depletion region 邊界：多數載子降到摻雜一半
  let e0 = d.iE, c1 = d.iC;
  while (e0 > 0 && n[e0] < 0.5 * d.p.Ne) e0--;
  while (c1 < N - 1 && n[c1] < 0.5 * d.dop[Math.min(N - 1, c1 + 1)]) c1++;
  // 高電流時流過的 electron 可超過 0.5·N_C，上式會誤判為中性；改取電場由接面往外連續高於 C-B 峰值 5% 的範圍，兩者取大
  let pk = 0; for (let i = d.iB; i < N - 1; i++) pk = Math.max(pk, -Ees[i]);
  let f1 = d.iC; while (f1 < N - 2 && -Ees[f1] > 0.05 * pk) f1++;
  c1 = Math.max(c1, f1);
  return { ok: s.converged, runaway, status: runaway ? RUN : s.converged ? `已收斂（${s.method}，residual ${s.residual.toExponential(1)}）${s.altPath ? '・由 saturation 側求得，此 bias 可能有 multiple steady states 解' : ''}${heat}` : `未收斂（residual ${s.residual.toExponential(1)}）`, metrics: m, params: p, hf: ac && ss ? highFreq(d, s, true) : undefined, eq: ac ? c.eq : undefined,
    profile: { x: d.x, ge: d.ge, dop: d.dop, nie: d.nie, ...bd, n, p: h, xm, Ees, Eqn, jn, jp, srh, aug, dn: ss?.ok ? ss.regional.dn : zero, dp: ss?.ok ? ss.regional.dp : zero, depE: [d.x[e0], m.nb.xE], depC: [m.nb.xC, d.x[c1]] } };
}
/** V_CB 固定的 Gummel sweep；generator 讓 worker 可在每點之間檢查是否已過期 */
export function* gummelSweep(p: DeviceParams, vcb: number, v0?: number, v1 = 1.0, dv = 0.02, ac = false): Generator<SweepRow> {
  const c0 = dev(p).d; let o: Op = { d: c0, s: c0.equilibrium(), ok: true }, runaway = false;
  // 預設：低電流區較疏、f_T peak 與 Kirk 區（> 0.7 V）加密
  const vs = v0 === undefined ? Array.from({ length: 41 }, (_, k) => (k < 10 ? 0.3 + k * 0.04 : 0.7 + (k - 10) * 0.01)) : Array.from({ length: Math.round((v1 - v0) / dv) + 1 }, (_, k) => v0 + k * dv);
  for (const v of vs) {
    // 一旦熱失控，更高的 V_BE 不再計算
    const b = { vbe: v, vce: v + vcb }; let r: Op | null = null;
    if (!runaway) { if (p.selfHeat) r = solveOp(p, b, o); else { const s = o.d.solve(b, o.s); r = { d: o.d, s, ok: s.converged }; } runaway = !!r.runaway; }
    if (!r?.ok) { yield { vbe: v, ok: false, runaway, tj: NaN, ic: NaN, ib: NaN, beta: NaN, fT: NaN, gm: NaN, cin: NaN, cdiff: NaN, cdep: NaN, tau: [], ibp: [NaN, NaN, NaN] }; continue; }
    o = r;
    // 小訊號在固定溫度下取：射頻下溫度來不及變化
    const { d, s } = o, c = d.currents(s), q = smallSignal(d, s), t = q.regional, g = q.ok ? 1 : NaN;
    yield { vbe: v, ok: true, alt: s.altPath, tj: d.T, ic: c.ic, ib: c.ib, beta: c.ic > 0 && c.ib > 0 ? c.ic / c.ib : NaN, fT: q.fT * g, gm: q.gm * g, cin: q.cin * g,
      cdiff: (t.tauE + t.tauB + t.tauC) * q.gm * g, cdep: (t.tauEB + t.tauBC) * q.gm * g, tau: [t.tauE, t.tauEB, t.tauB, t.tauBC, t.tauC], ibp: ibParts(d, s), hf: ac ? highFreq(d, s) : undefined };
  }
}
/** 固定溫度的元件，由 r 出發對 V_BE 用有上下界的 secant 求 I_B = tgt；最後誤差仍大於 0.1% 即標為未收斂 */
function atIb(d: Device, r: State, tgt: number, tol: number): State {
  let v0 = NaN, e0 = NaN, e = 0, lo = NaN, hi = NaN;
  for (let it = 0; it < 40 && r.converged; it++) {
    const i = d.currents(r).ib, v = r.bias.vbe; e = i > 0 ? Math.log(i / tgt) : -4;
    if (Math.abs(e) < tol) return r;
    const k = (e - e0) / (v - v0), dv = i > 0 && isFinite(k) && k > 0.02 / d.Vt && k < 3 / d.Vt ? e / k : e * d.Vt; v0 = v; e0 = e;
    if (e > 0) hi = v; else lo = v;
    let nx = Math.max(0.1, v - Math.max(-0.05, Math.min(0.05, dv)));
    if (lo < hi && (nx <= lo || nx >= hi || it % 4 === 3)) nx = 0.5 * (lo + hi);
    r = d.solve({ vbe: nx, vce: r.bias.vce }, r, 0.2);
  }
  return Math.abs(e) < 1e-3 ? r : { ...r, converged: false };
}
/** output curve：mode 'vbe' 固定 V_BE；'ib' 固定 I_B。I_B 的目標值一律取 300 K 的解，使自發熱開與關可在相同 I_B 下比較 */
export function* outputSweep(p: DeviceParams, b: Bias, mode: 'vbe' | 'ib'): Generator<OutCurve> {
  const { d } = dev(p), ref = d.solve({ vbe: b.vbe, vce: 1 });
  if (!ref.converged) return;
  const ib0 = d.currents(ref).ib, vces = Array.from({ length: 25 }, (_, i) => (i < 13 ? i * 0.05 : 0.6 + (i - 12) * 0.2));
  const ks = mode === 'vbe' ? [-0.03, -0.015, 0, 0.015, 0.03] : [0.25, 0.5, 1, 1.5, 2];
  for (const k of ks) {
    const vb = mode === 'vbe' ? Math.max(0, b.vbe + k) : b.vbe + d.Vt * Math.log(k), tgt = ib0 * k, pts: OutCurve['pts'] = [];
    const s0 = d.solve({ vbe: vb, vce: 1 }, ref); let o: Op = { d, s: s0, ok: s0.converged };
    for (let j = vces.length - 1; j >= 0; j--) {
      const vce = vces[j]; let r: Op;
      if (!p.selfHeat) { let s = d.solve({ vbe: o.s.bias.vbe, vce }, o.s, 0.2); if (mode === 'ib') s = atIb(d, s, tgt, 1e-3); r = { d, s, ok: s.converged }; }
      else if (mode === 'vbe') r = solveOp(p, { vbe: vb, vce }, o);
      else r = thermalRoot((T, f) => { const a = solveAt(p, T, { vbe: f?.s.bias.vbe ?? vb, vce }, f); if (!a.ok) return a; const s = atIb(a.d, a.s, tgt, 1e-7); return { d: a.d, s, ok: s.converged }; }, p.rth, o.d.T, o);
      if (r.ok) { o = r; pts.unshift({ vce, ic: r.d.currents(r.s).ic, ok: true, tj: r.d.T }); } else pts.unshift({ vce, ic: NaN, ok: false, tj: NaN, runaway: r.runaway });
    }
    yield { label: mode === 'vbe' ? `V_BE ${vb.toFixed(3)} V` : `I_B ${(tgt * 1e6).toPrecision(3)} µA`, vbe: vb, ib: tgt, pts };
  }
}
export interface Variant { name: string; geE: number; geC: number }
export interface VariantRow { name: string; geE: number; geC: number; ok: boolean; ic: number; ib: number; beta: number; va: number; bva: number; tauB: number; fTpk: number }
/** Ge 形狀總比較：固定摻雜，只換 Ge profile */
export function* variantSweep(p: DeviceParams, vs: Variant[]): Generator<VariantRow> {
  for (const v of vs) {
    const r = solvePoint({ ...p, geShape: 'trapezoidal', geE: v.geE, geC: v.geC }, { vbe: 0.65, vce: 1.65 }), m = r.metrics;
    let pk = 0;
    for (const g of gummelSweep({ ...p, geShape: 'trapezoidal', geE: v.geE, geC: v.geC }, 1, 0.74, 1.0, 0.02)) if (g.fT > pk) pk = g.fT;
    yield { ...v, ok: r.ok, ic: m.ic, ib: m.ib, beta: m.beta, va: m.va, bva: m.beta * m.va, tauB: m.tauB, fTpk: pk };
  }
}
