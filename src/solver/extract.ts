import { AREA, COEF, Vt, q } from '../physics/constants';
import { bgn } from '../physics/material';
import type { Bias } from '../physics/params';
import type { Device, State } from './device';

export interface NeutralBase { xE: number; xC: number; W: number; ok: boolean }
/** neutral base 邊界：由 base contact 節點往兩側找 p = Na/2（線性內插，nm） */
export function neutralBase(d: Device, s: State): NeutralBase {
  const { p } = d.carriers(s), x = d.x, nu = d.p.nbShape !== 'log', { n } = d.carriers(s);
  // 非均勻剖面的低濃度尾端會被 peak 溢出的 hole 填滿（p ≫ Na），並非中性，因此另要求淨電荷小於 Na/2
  const f = (i: number) => { const a = p[i] + 0.5 * Math.min(d.dop[i], 0); return nu ? Math.min(a, n[i] - p[i] - 1.5 * Math.min(d.dop[i], 0)) : a; };
  const c = d.iB;
  if (f(c) <= 0) return { xE: x[c], xC: x[c], W: 0, ok: false };
  let i = c, j = c;
  while (i > d.iE && f(i - 1) > 0) i--;
  while (j < d.iC && f(j + 1) > 0) j++;
  const xE = i > d.iE ? x[i] - ((x[i] - x[i - 1]) * f(i)) / (f(i) - f(i - 1)) : x[i];
  const xC = j < d.iC ? x[j] + ((x[j + 1] - x[j]) * f(j)) / (f(j) - f(j + 1)) : x[j];
  return { xE, xC, W: xC - xE, ok: true };
}
export function interp(x: ArrayLike<number>, y: ArrayLike<number>, v: number): number {
  let a = 0, b = x.length - 1;
  if (v <= x[0]) return y[0];
  if (v >= x[b]) return y[b];
  while (b - a > 1) { const m = (a + b) >> 1; if (x[m] <= v) a = m; else b = m; }
  return y[a] + ((y[b] - y[a]) * (v - x[a])) / (x[b] - x[a]);
}
/** 在 nm 座標 [a,b] 對節點函數做梯形積分（回傳 ∫ y dx，dx 以 cm 計） */
export function integrate(x: Float64Array, y: ArrayLike<number>, a: number, b: number): number {
  let s = 0;
  for (let i = 0; i < x.length - 1; i++) {
    const l = Math.max(a, x[i]), r = Math.min(b, x[i + 1]);
    if (r <= l) continue;
    s += 0.5 * (interp(x, y, l) + interp(x, y, r)) * (r - l);
  }
  return s * 1e-7;
}
/** Moll–Ross／Kroemer 積分：I_C = qA·exp(V_BE/Vt)/∫ p/(Dn·nie²) dx，p 取自數值解 */
export function kroemerIc(d: Device, s: State): number {
  const { p } = d.carriers(s); let F = 0;
  // 積分區間：E-B junction 到 C-B junction 附近（區外 p/nie² 可忽略）
  for (let i = 0; i < d.N - 1; i++) {
    const f = 0.5 * (p[i] / d.nie[i] ** 2 + p[i + 1] / d.nie[i + 1] ** 2);
    if (d.x[i] >= d.p.We * 0.9 && d.x[i] < d.p.We + d.p.Wb * 1.5) F += (f * d.h[i]) / (d.mun[i] * d.Vt);
  }
  return (q * AREA * Math.exp(s.bias.vbe / d.Vt)) / F;
}

export interface Regional { tauE: number; tauEB: number; tauB: number; tauBC: number; tauC: number; /** 顯示用分區邊界（nm）：E｜E-B｜B｜C-B｜C；E-B 與 C-B 區各含該項延遲的 98% */ edge: [number, number, number, number]; dn: Float64Array; dp: Float64Array }
export interface SmallSignal {
  ok: boolean; gm: number; dQ: number; tauEC: number; fT: number;
  /** 由 ΔQ/ΔV_BE 得到的總輸入電容（V_CB 固定，F） */
  cin: number; regional: Regional;
}
/** quasi-static：V_CB 固定，V_BE + dV */
export function smallSignal(d: Device, s: State, dV = 1e-3): SmallSignal {
  const s2 = d.solve({ vbe: s.bias.vbe + dV, vce: s.bias.vce + dV }, s);
  const c1 = d.currents(s), c2 = d.currents(s2), a = d.carriers(s), b = d.carriers(s2);
  const N = d.N, dn = new Float64Array(N), dp = new Float64Array(N);
  let Q = 0;
  for (let i = 0; i < N; i++) { dn[i] = b.n[i] - a.n[i]; dp[i] = b.p[i] - a.p[i]; Q += dn[i] * d.vol[i]; }
  const dI = c2.ic - c1.ic, dQ = q * AREA * Q, tau = dQ / dI;
  // Regional analysis（Cressler 12.3.3）：以 dn 與 dp 曲線在 space-charge region 內側的交點為電性接面
  let i0 = d.iB, i1 = d.iB;
  // Ge 轉折處 dn 會比 dp 多幾 %（準中性 base 內的微小極化），不是接面；因此往外走到 dn 明顯大於 dp（×1.2）才停，取最後一個交點
  for (let i = d.iB; i > 0 && dn[i] <= dp[i] * 1.2; i--) if (dn[i] <= dp[i] * 1.02) i0 = Math.max(1, i);
  for (let i = d.iB; i < N - 1 && dn[i] <= dp[i] * 1.2; i++) if (dn[i] <= dp[i] * 1.02) i1 = Math.min(N - 2, i);
  // emitter 側：找 dn 再次等於 dp（emitter 內準中性）
  const K = (q * AREA) / dI;
  let tE = 0, tEB = 0, tB = 0, tBC = 0, tC = 0; const ex = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const v = d.vol[i] * K;
    if (i < i0) { const m = Math.max(0, Math.min(dp[i], dn[i])); tE += m * v; tEB += (dn[i] - m) * v; ex[i] = Math.max(0, dn[i] - m) * v; }
    else if (i <= i1) tB += dn[i] * v;
    else { const m = Math.max(0, Math.min(dp[i], dn[i])); tC += m * v; tBC += (dn[i] - m) * v; ex[i] = Math.max(0, dn[i] - m) * v; }
  }
  // 由 base 往外累積到 98% 的位置
  const reach = (from: number, st: 1 | -1) => { let sum = 0, acc = 0, i = from; for (let k = from; k >= 0 && k < N; k += st) sum += ex[k]; while (i + st >= 0 && i + st < N && (acc += ex[i]) < 0.98 * sum) i += st; return i; };
  const edge: Regional['edge'] = [d.x[reach(i0 - 1, -1)], d.x[i0], d.x[i1], d.x[reach(i1 + 1, 1)]];
  return { ok: s2.converged && s.converged && dI > 0 && tau > 0, gm: dI / dV, dQ, tauEC: tau, fT: 1 / (2 * Math.PI * tau), cin: dQ / dV,
    regional: { tauE: tE, tauEB: tEB, tauB: tB, tauBC: tBC, tauC: tC, edge, dn, dp } };
}
/** V_BE 固定下由 dI_C/dV_CE 得到的 V_A = I_C/g_o（V） */
export function earlyVoltage(d: Device, s: State, dV = 0.05) {
  const s2 = d.solve({ vbe: s.bias.vbe, vce: s.bias.vce + dV }, s);
  const i1 = d.currents(s).ic, i2 = d.currents(s2).ic, g = (i2 - i1) / dV;
  return { ok: s2.converged && g > 0, va: (0.5 * (i1 + i2)) / g, go: g };
}
/** τ_B：neutral base 內過量 electron 電荷／I_C */
export function baseTransit(d: Device, s: State, nb = neutralBase(d, s)): number {
  if (!nb.ok) return NaN;
  const { n } = d.carriers(s), n0 = n.map((v, i) => (d.dop[i] < 0 ? v - d.nie[i] ** 2 / Math.max(1e14, -d.dop[i]) : v));
  return (q * AREA * integrate(d.x, n0, nb.xE, nb.xC)) / d.currents(s).ic;
}
/** intrinsic base sheet resistance（Ω/□） */
export function baseSheet(d: Device, s: State): number {
  const { p } = d.carriers(s); let g = 0;
  for (let i = d.iE; i < d.iC; i++) g += 0.5 * (p[i] + p[i + 1]) * d.mup[i] * d.h[i];
  return 1 / (q * g);
}
/** I_B 的去處（A）：emitter（hole 注入，含 emitter 內復合與 contact）、base（含 E-B 區）、collector（recombination 與流出） */
export function ibParts(d: Device, s: State): [number, number, number] {
  const { srh, aug } = d.recomb(s), { jp } = d.fluxes(s), r = [-jp[0], 0, jp[d.N - 2]];
  for (let i = 1; i < d.N - 1; i++) r[i < d.iE ? 0 : i <= d.iC ? 1 : 2] += (srh[i] + aug[i]) * d.vol[i];
  return r.map((v) => v * q * AREA) as [number, number, number];
}
export interface PointMetrics {
  ibp: [number, number, number];
  /** 接面溫度（K）與輸入功率（W）；fT、VA 皆在固定溫度下計算 */
  tj: number; pow: number;
  bias: Bias; converged: boolean; ic: number; ib: number; beta: number; va: number; tauB: number; tauEC: number; fT: number; gm: number; cin: number;
  rbs: number; nb: NeutralBase; dE0: number; dEw: number; regional: Omit<Regional, 'dn' | 'dp'> | null; pmaxInj: number;
}
export function pointMetrics(d: Device, s: State): PointMetrics {
  const c = d.currents(s), nb = neutralBase(d, s), ok = s.converged, on = ok && s.bias.vbe > 0.2 && c.ic > 0;
  const ss = on ? smallSignal(d, s) : null, ea = on ? earlyVoltage(d, s) : null, { n } = d.carriers(s);
  let inj = 0; for (let i = d.iE; i <= d.iC; i++) if (d.x[i] > nb.xE && d.x[i] < nb.xC) inj = Math.max(inj, n[i] / -d.dop[i]);
  const ge = d.ge.map((v) => v * d.p.dEg);
  return {
    bias: s.bias, converged: ok, ic: c.ic, ib: c.ib, beta: on && c.ib > 0 ? c.ic / c.ib : NaN, va: ea?.ok ? ea.va : NaN,
    tauB: on ? baseTransit(d, s, nb) : NaN, tauEC: ss?.ok ? ss.tauEC : NaN, fT: ss?.ok ? ss.fT : NaN, gm: ss?.ok ? ss.gm : NaN, cin: ss?.ok ? ss.cin : NaN,
    tj: d.T, pow: c.ic * s.bias.vce + c.ib * s.bias.vbe,
    ibp: ibParts(d, s), rbs: baseSheet(d, s), nb, dE0: interp(d.x, ge, nb.xE), dEw: interp(d.x, ge, nb.xC),
    regional: ss?.ok ? (({ dn: _a, dp: _b, ...r }) => (void _a, void _b, r))(ss.regional) : null, pmaxInj: inj,
  };
}

/** I_C 相對於 q·v_sat·N_C·A 的比例；接近 1 時 collector 內的載子必須以飽和速度移動，低電場 mobility 不再成立 */
export const vsatRatio = (ic: number, Nc: number) => ic / (q * COEF.vsatN.value * Nc * AREA);
/** 解析倍率；u→0 用級數 */
export function analyticRatios(dE0: number, dEw: number) {
  const u = (dEw - dE0) / Vt;
  const g = Math.abs(u) < 1e-4 ? 1 - u / 2 + (u * u) / 6 : (1 - Math.exp(-u)) / u; // (1−e^−u)/u
  const tb = Math.abs(u) < 1e-3 ? 1 - u / 3 + (u * u) / 12 : (2 / u) * (1 - g);
  return { u, ic: Math.exp(dE0 / Vt) / g, va: Math.exp(u) * g, tauB: tb };
}
export { bgn };
