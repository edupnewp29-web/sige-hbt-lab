import { Vt } from '../physics/constants';
import type { Bias, DeviceParams } from '../physics/params';
import { Device, type State } from './device';
import { ibParts, pointMetrics, smallSignal, type PointMetrics } from './extract';

export interface Profile {
  x: Float64Array; ge: Float64Array; dop: Float64Array; nie: Float64Array;
  Ec: Float64Array; Ev: Float64Array; Efn: Float64Array; Efp: Float64Array; n: Float64Array; p: Float64Array;
  /** edge 中點座標與電場（kV/cm）：Ees = 靜電場；Eqn = band grading 造成、只作用在 electron 的 quasi-electric field */
  xm: Float64Array; Ees: Float64Array; Eqn: Float64Array; jn: Float64Array; jp: Float64Array;
  srh: Float64Array; aug: Float64Array; dn: Float64Array; dp: Float64Array;
  depE: [number, number]; depC: [number, number];
}
export interface PointResult { ok: boolean; status: string; metrics: PointMetrics; profile: Profile; params: DeviceParams }
export interface SweepRow { vbe: number; ok: boolean; alt?: boolean; ic: number; ib: number; beta: number; fT: number; gm: number; cin: number; cdiff: number; cdep: number; tau: number[]; ibp: number[] }
export interface OutCurve { label: string; vbe: number; ib: number; pts: { vce: number; ic: number; ok: boolean }[] }

const cache = new Map<string, { d: Device; s: State | null }>();
function dev(p: DeviceParams) {
  const k = JSON.stringify(p); let c = cache.get(k);
  if (!c) { c = { d: new Device(p), s: null }; cache.set(k, c); if (cache.size > 12) cache.delete(cache.keys().next().value!); }
  return c;
}
export function solvePoint(p: DeviceParams, b: Bias): PointResult {
  const c = dev(p), d = c.d;
  // 太遠的偏壓從平衡態重新 continuation 比較可靠
  const from = c.s && Math.abs(c.s.bias.vbe - b.vbe) + Math.abs(c.s.bias.vce - b.vce) < 0.6 ? c.s : undefined;
  let s = d.solve(b, from);
  if (!s.converged && from) s = d.solve(b);
  if (s.converged) c.s = s;
  const { n, p: h } = d.carriers(s), { srh, aug } = d.recomb(s), { jn, jp } = d.fluxes(s), bd = d.bands(s), N = d.N;
  const xm = new Float64Array(N - 1), Ees = new Float64Array(N - 1), Eqn = new Float64Array(N - 1);
  for (let i = 0; i < N - 1; i++) {
    xm[i] = 0.5 * (d.x[i] + d.x[i + 1]);
    Ees[i] = (-(s.psi[i + 1] - s.psi[i]) * Vt) / d.h[i] / 1e3;
    Eqn[i] = (-(d.Vn[i + 1] - d.Vn[i]) * Vt) / d.h[i] / 1e3;
    jn[i] *= 1.602176634e-19; jp[i] *= 1.602176634e-19;
  }
  const m = pointMetrics(d, s), zero = new Float64Array(N);
  const ss = s.converged && b.vbe > 0.2 ? smallSignal(d, s) : null;
  // depletion region 邊界：多數載子降到摻雜一半
  let e0 = d.iE, c1 = d.iC;
  while (e0 > 0 && n[e0] < 0.5 * d.p.Ne) e0--;
  while (c1 < N - 1 && n[c1] < 0.5 * d.dop[Math.min(N - 1, c1 + 1)]) c1++;
  return { ok: s.converged, status: s.converged ? `已收斂（${s.method}，殘差 ${s.residual.toExponential(1)}）${s.altPath ? '・由飽和側求得，此偏壓可能有多重穩態解' : ''}` : `未收斂（殘差 ${s.residual.toExponential(1)}）`, metrics: m, params: p,
    profile: { x: d.x, ge: d.ge, dop: d.dop, nie: d.nie, ...bd, n, p: h, xm, Ees, Eqn, jn, jp, srh, aug, dn: ss?.ok ? ss.regional.dn : zero, dp: ss?.ok ? ss.regional.dp : zero, depE: [d.x[e0], m.nb.xE], depC: [m.nb.xC, d.x[c1]] } };
}
/** V_CB 固定的 Gummel sweep；generator 讓 worker 可在每點之間檢查是否已過期 */
export function* gummelSweep(p: DeviceParams, vcb: number, v0?: number, v1 = 1.0, dv = 0.02): Generator<SweepRow> {
  const { d } = dev(p); let s = d.equilibrium();
  // 預設：低電流區較疏、f_T peak 與 Kirk 區（> 0.7 V）加密
  const vs = v0 === undefined ? Array.from({ length: 41 }, (_, k) => (k < 10 ? 0.3 + k * 0.04 : 0.7 + (k - 10) * 0.01)) : Array.from({ length: Math.round((v1 - v0) / dv) + 1 }, (_, k) => v0 + k * dv);
  for (const v of vs) {
    const r = d.solve({ vbe: v, vce: v + vcb }, s);
    if (!r.converged) { yield { vbe: v, ok: false, ic: NaN, ib: NaN, beta: NaN, fT: NaN, gm: NaN, cin: NaN, cdiff: NaN, cdep: NaN, tau: [], ibp: [NaN, NaN, NaN] }; continue; }
    s = r;
    const c = d.currents(s), q = smallSignal(d, s), t = q.regional, g = q.ok ? 1 : NaN;
    yield { vbe: v, ok: true, alt: r.altPath, ic: c.ic, ib: c.ib, beta: c.ic > 0 && c.ib > 0 ? c.ic / c.ib : NaN, fT: q.fT * g, gm: q.gm * g, cin: q.cin * g,
      cdiff: (t.tauE + t.tauB + t.tauC) * q.gm * g, cdep: (t.tauEB + t.tauBC) * q.gm * g, tau: [t.tauE, t.tauEB, t.tauB, t.tauBC, t.tauC], ibp: ibParts(d, s) };
  }
}
/** output curve：mode 'vbe' 固定 V_BE；'ib' 固定 I_B（對 V_BE 用 secant 求根） */
export function* outputSweep(p: DeviceParams, b: Bias, mode: 'vbe' | 'ib'): Generator<OutCurve> {
  const { d } = dev(p), ref = d.solve({ vbe: b.vbe, vce: 1 });
  if (!ref.converged) return;
  const ib0 = d.currents(ref).ib, vces = Array.from({ length: 25 }, (_, i) => (i < 13 ? i * 0.05 : 0.6 + (i - 12) * 0.2));
  const ks = mode === 'vbe' ? [-0.03, -0.015, 0, 0.015, 0.03] : [0.25, 0.5, 1, 1.5, 2];
  for (const k of ks) {
    const vb = mode === 'vbe' ? Math.max(0, b.vbe + k) : b.vbe + Vt * Math.log(k), tgt = ib0 * k, pts: OutCurve['pts'] = [];
    let v = vb, s = d.solve({ vbe: v, vce: 1 }, ref);
    for (let j = vces.length - 1; j >= 0; j--) {
      let r = d.solve({ vbe: v, vce: vces[j] }, s, 0.2);
      if (mode === 'ib') for (let it = 0; it < 6 && r.converged; it++) {
        const i = d.currents(r).ib, e = i > 0 ? Math.log(i / tgt) : -4;
        if (Math.abs(e) < 1e-3) break;
        v = Math.max(0.1, v - Math.max(-0.05, Math.min(0.05, e * Vt))); r = d.solve({ vbe: v, vce: vces[j] }, r, 0.2);
      }
      if (r.converged) { s = r; pts.unshift({ vce: vces[j], ic: d.currents(r).ic, ok: true }); } else pts.unshift({ vce: vces[j], ic: NaN, ok: false });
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
