/** 來源 A：由 1D solver 取出 quasi-static 小訊號量（每 µm²），再依 emitter 幾何與使用者輸入的寄生組成 hybrid-π */
import { AREA, q } from '../physics/constants';
import type { Bias, DeviceParams } from '../physics/params';
import { baseSheet, smallSignal } from '../solver/extract';
import { Device, type State } from '../solver/device';
import { fmax, fT, type Hbt } from './hbt';
export interface Intrinsic {
  ok: boolean; status: string; bias: Bias; ic: number; ib: number; beta: number; betaAc: number; gm: number; gpi: number; go: number; va: number;
  cpi: number; cmu: number; cje: number; tauF: number; rbs: number; gmIdeal: number; fTvcb: number; tau: { E: number; EB: number; B: number; BC: number; C: number };
}
const BAD = (bias: Bias, status: string): Intrinsic => ({ ok: false, status, bias, ic: NaN, ib: NaN, beta: NaN, betaAc: NaN, gm: NaN, gpi: NaN, go: NaN, va: NaN, cpi: NaN, cmu: NaN, cje: NaN, tauF: NaN, rbs: NaN, gmIdeal: NaN, fTvcb: NaN, tau: { E: NaN, EB: NaN, B: NaN, BC: NaN, C: NaN } });
/** 對 V_BE 與 V_CE 各做一次小擾動，取 ΔI_C、ΔI_B 與 base 端 hole 電荷 ΔQ */
export function intrinsic(d: Device, s: State, dV = 1e-3): Intrinsic {
  if (!s.converged) return BAD(s.bias, '未收斂');
  const a = d.solve({ vbe: s.bias.vbe + dV, vce: s.bias.vce }, s), b = d.solve({ vbe: s.bias.vbe, vce: s.bias.vce + 10 * dV }, s); if (!a.converged || !b.converged) return BAD(s.bias, 'Small-signal 擾動未收斂');
  const c0 = d.currents(s), Q = (x: State, y: State) => { const p = d.carriers(x).p, r = d.carriers(y).p; let t = 0; for (let i = 0; i < d.N; i++) t += (p[i] - r[i]) * d.vol[i]; return q * AREA * t; };
  const g = (x: State, v: number) => { const c = d.currents(x); return { ic: (c.ic - c0.ic) / v, ib: (c.ib - c0.ib) / v, q: Q(x, s) / v }; }, A = g(a, dV), B = g(b, 10 * dV), ss = smallSignal(d, s);
  const cmu = -B.q, cpi = A.q - cmu, r = ss.regional, sum = r.tauE + r.tauEB + r.tauB + r.tauBC + r.tauC;
  // E-B 區間的電荷視為 C_je，其餘為 τ_F；比例取自既有的 regional analysis
  const cje = (cpi * r.tauEB) / sum, ok = ss.ok && A.ic > 0 && A.ib > 0 && B.ic > 0 && cmu > 0 && cpi > 0;
  return { ok, status: ok ? '已收斂' : 'Small-signal 參數不合理（可能在 saturation 或 punch-through）', bias: s.bias, ic: c0.ic, ib: c0.ib, beta: c0.ic / c0.ib, betaAc: A.ic / A.ib, gm: A.ic, gpi: A.ib, go: B.ic, va: c0.ic / B.ic, cpi, cmu, cje, tauF: (cpi - cje) / A.ic,
    rbs: baseSheet(d, s), gmIdeal: c0.ic / d.Vt, fTvcb: ss.fT, tau: { E: r.tauE, EB: r.tauEB, B: r.tauB, BC: r.tauBC, C: r.tauC } };
}
/** 解到指定 I_C（每 µm²）的 V_BE；達不到時回傳 ok = false。電路分頁固定 300 K，不含自發熱 */
export function solveFor(p: DeviceParams, bias: Bias, icTarget?: number): Intrinsic {
  const d = new Device({ ...p, selfHeat: false }); let s = d.solve(bias); if (!s.converged) return BAD(bias, '未收斂');
  if (icTarget) {
    let lo = NaN, hi = NaN;
    for (let k = 0; k < 40; k++) {
      const i = d.currents(s).ic, e = i > 0 ? Math.log(i / icTarget) : -5, v = s.bias.vbe; if (Math.abs(e) < 1e-6) break;
      if (e > 0) hi = v; else lo = v; let nx = v - Math.max(-0.06, Math.min(0.06, e * d.Vt * (k > 6 ? 1.6 : 1.1))); if (lo < hi && (nx <= lo || nx >= hi || k % 4 === 3)) nx = 0.5 * (lo + hi);
      if (nx > 1.1 || nx < 0.3) return BAD(s.bias, `無法達到 I_C ${(icTarget * 1e3).toPrecision(3)} mA/µm²（V_BE 已超出 0.3–1.1 V）`);
      s = d.solve({ vbe: nx, vce: bias.vce }, s); if (!s.converged) return BAD(s.bias, '未收斂');
    }
    if (Math.abs(d.currents(s).ic / icTarget - 1) > 1e-3) return BAD(s.bias, `無法達到 I_C ${(icTarget * 1e3).toPrecision(3)} mA/µm²`);
  }
  return intrinsic(d, s);
}
/** 幾何與寄生：皆為使用者輸入，預設值為教學假設 */
export interface Geometry { we: number; le: number; n: number; /** Ω·µm（除以總 emitter 長度） */ rbx: number; /** Ω·µm²（除以 emitter 面積） */ re: number; rc: number; /** fF/µm */ cbex: number; ccbx: number }
export const GEO: Geometry = { we: 0.12, le: 1, n: 8, rbx: 40, re: 2, rc: 10, cbex: 0.5, ccbx: 0.5 };
/** intrinsic r_b：兩側 base contact、均勻電流，R_B,sheet·W_E/(12·L_E·N) */
export const rbIntrinsic = (rbs: number, g: Geometry) => (rbs * g.we) / (12 * g.le * g.n);
export function toHbt(i: Intrinsic, g: Geometry): Hbt {
  const L = g.le * g.n, A = g.we * L;
  return { ic: i.ic * A, ib: i.ib * A, gm: i.gm * A, gpi: i.gpi * A, go: i.go * A, cpi: i.cpi * A, cje: i.cje * A, tauF: i.tauF, cmu: i.cmu * A, rbi: rbIntrinsic(i.rbs, g), rbx: g.rbx / L, re: g.re / A, rc: g.rc / A, T: 300, cbex: g.cbex * 1e-15 * L, ccbx: g.ccbx * 1e-15 * L, ccs: 0 };
}
/** AC 主圖用的高頻指標（Hz）：fmax、ft 含 GEO 的寄生假設；fmaxI 只留 intrinsic r_b 與 C_μ（上限）。斜率偏離 −20 dB/decade 時為 NaN */
export interface HF { /** 只在單點計算 */ ft?: number; fmax: number; fmaxI: number }
export function highFreq(d: Device, s: State, withFt = false, g: Geometry = GEO): HF {
  const i = intrinsic(d, s), v = (e: { f: number; ok: boolean }) => (e.ok ? e.f : NaN); if (!i.ok) return { fmax: NaN, fmaxI: NaN };
  const h = toHbt(i, g); return { ft: withFt ? v(fT(h)) : undefined, fmax: v(fmax(h)), fmaxI: v(fmax({ ...h, rbx: 0, re: 0, rc: 0, cbex: 0, ccbx: 0 })) };
}
