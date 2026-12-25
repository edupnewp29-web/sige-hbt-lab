import { COEF as C } from '../physics/constants';
import type { Bias, DeviceParams } from '../physics/params';
import { Device, type State } from './device';

/** 接面溫度的搜尋上限（K）；超過此溫度本模型的係數已不可信，視為找不到熱穩態 */
export const T_AMB = C.T.value, T_MAX = 500, T_TOL = 1e-4;
/** 一個工作點：device 帶有自己的溫度，整個元件均溫 */
export interface Op { d: Device; s: State; ok: boolean; runaway?: boolean }

/** 端點輸入功率（W） */
export function power(d: Device, s: State) { const c = d.currents(s); return c.ic * s.bias.vce + c.ib * s.bias.vbe; }

/** 把某溫度的解換成另一溫度的初值：保留實際的 quasi-Fermi potential 與各節點的主要載子濃度 */
export function retemp(a: Device, s: State, b: Device): State {
  const r = a.Vt / b.Vt, { n, p } = a.carriers(s), N = a.N, o: State = { ...s, psi: s.psi.slice(), dn: s.dn.slice(), dp: s.dp.slice(), bias: { ...s.bias }, converged: false, iterations: 0 };
  for (let i = 0; i < N; i++) { o.dn[i] *= r; o.dp[i] *= r; }
  const fn = b.phin(o), fp = b.phip(o);
  for (let i = 0; i < N; i++) {
    const w = n[i] / (n[i] + p[i]);
    o.psi[i] = w * (Math.log(n[i]) + fn[i] - b.Vn[i]) + (1 - w) * (fp[i] + b.Vp[i] - Math.log(p[i]));
  }
  return o;
}
/** 固定溫度 T 解指定偏壓；from 可來自不同溫度與偏壓 */
export function solveAt(p: DeviceParams, T: number, b: Bias, from?: Op, refine = 1): Op {
  const d = new Device(p, refine, T); let g: State | undefined;
  if (from?.s.converged && from.d.N === d.N) { g = d.newton(retemp(from.d, from.s, d), 30); if (!g.converged) g = undefined; }
  let s = d.solve(b, g); if (!s.converged && g) s = d.solve(b);
  return { d, s, ok: s.converged };
}
/**
 * 求 T = T_AMB + Rth·P(T) 的穩態解。由環境溫度（或較低的猜測值）往上找，因此得到溫度最低、熱穩定的解；
 * 到 T_MAX 仍有 T_AMB + Rth·P > T 時回報熱失控，不當成收斂。
 */
export function thermalRoot(at: (T: number, from?: Op) => Op, rth: number, guess = T_AMB, from?: Op): Op {
  let lo = NaN, hi = NaN, T0 = NaN, g0 = NaN, T = Math.min(T_MAX, Math.max(T_AMB, guess)), last = from;
  for (let k = 0; k < 60; k++) {
    const o = at(T, last); if (!o.ok) return o; last = o;
    const g = T_AMB + rth * power(o.d, o.s) - T;
    if (Math.abs(g) < T_TOL) return o;
    if (g > 0) { if (T >= T_MAX) return { ...o, ok: false, runaway: true }; lo = T; } else hi = T;
    const sl = (g - g0) / (T - T0); let nx = isFinite(sl) ? T - g / sl : T + g; T0 = T; g0 = g;
    if (isNaN(hi)) nx = isFinite(sl) && sl >= 0 ? lo + 25 : Math.min(Math.max(nx, lo + 1e-5), lo + 50);
    else { const a = isNaN(lo) ? T_AMB : lo; if (!(nx > a && nx < hi) || k > 25) nx = 0.5 * (a + hi); }
    T = Math.min(T_MAX, Math.max(T_AMB, nx));
  }
  return { ...last!, ok: false };
}
/** 依 p.selfHeat 決定是否與溫度耦合；固定 V_BE、V_CE */
export function solveOp(p: DeviceParams, b: Bias, from?: Op, refine = 1): Op {
  if (!p.selfHeat) return solveAt(p, T_AMB, b, from, refine);
  return thermalRoot((T, f) => solveAt(p, T, b, f, refine), p.rth, from?.ok ? from.d.T : T_AMB, from);
}
