/** CPO 光收發的類比前端：單級 shunt-feedback TIA 與差動 cascode modulator driver */
import { abs, abs2, c, scale, sub } from './cplx';
import { rb, stamp, type Hbt } from './hbt';
import { KB, Net, QE } from './net';
/** −3 dB 頻率：g 為振幅，參考值取低頻 */
export function f3db(g: (f: number) => number): number { const t = g(1e6) / Math.SQRT2; let lo = 1e6, hi = 1e6; while (hi < 1e14 && g(hi) > t) { lo = hi; hi *= 1.25; } for (let k = 0; k < 40; k++) { const m = Math.sqrt(lo * hi); if (g(m) > t) lo = m; else hi = m; } return Math.sqrt(lo * hi); }
export interface TiaSet { ic: number; rf: number; rl: number; /** photodetector 電容 */ cpd: number; cl: number; rate: number; vcc: number }
export const TIA0: TiaSet = { ic: 3e-3, rf: 300, rl: 150, cpd: 40e-15, cl: 10e-15, rate: 50e9, vcc: 2 };
/** NRZ 接收端常用的頻寬經驗值：0.7 × 資料率 */
export const BW_RATIO = 0.7;
function tiaNet(h: Hbt, S: TiaSet, f: number) { const n = new Net(f), B = n.node(), C = n.node(); stamp(n, h, B, C, 0); n.r(B, C, S.rf, 300, 'R_F'); n.r(C, 0, S.rl, 300, 'R_L'); n.c(B, 0, S.cpd); n.c(C, 0, S.cl); return { n, B, C }; }
export const tiaZ = (h: Hbt, S: TiaSet, f: number) => { const { n, B, C } = tiaNet(h, S, f); return n.trans(C, B); };
/** 輸出 noise 電壓 PSD（V²/Hz）與各來源 */
export function outNoise(n: Net, out: number): { s: number; parts: Record<string, number> } { const parts: Record<string, number> = {}; let s = 0; for (const q of n.noise) { const z = sub(q.a ? n.trans(out, q.a) : c(0), q.b ? n.trans(out, q.b) : c(0)), v = q.s * abs2(z); parts[q.tag] = (parts[q.tag] ?? 0) + v; s += v; } return { s, parts }; }
export interface Tia { zt: number; bw: number; peak: number; inAvg: number; inRms: number; parts: Record<string, number>; rateMax: number; power: number; drop: number; sat: boolean }
export function tia(h: Hbt, S: TiaSet): Tia {
  const z0 = abs(tiaZ(h, S, 1e6)), g = (f: number) => abs(tiaZ(h, S, f)), bw = f3db(g), N = 40, parts: Record<string, number> = {}; let tot = 0, peak = 0;
  // 輸出 noise 積分到 3 倍頻寬，再除以低頻 transimpedance
  for (let i = 0; i < N; i++) { const f = ((i + 0.5) * 3 * bw) / N, { n, C } = tiaNet(h, S, f), o = outNoise(n, C), d = (3 * bw) / N; tot += o.s * d; for (const k in o.parts) parts[k] = (parts[k] ?? 0) + o.parts[k] * d; if (f < bw) peak = Math.max(peak, g(f) / z0); }
  for (const k in parts) parts[k] /= tot; const inRms = Math.sqrt(tot) / z0, drop = (h.ic + h.ib) * S.rl;
  return { zt: z0, bw, peak: 20 * Math.log10(Math.max(1, peak)), inRms, inAvg: inRms / Math.sqrt(bw), parts, rateMax: bw / BW_RATIO, power: (h.ic + h.ib) * S.vcc, drop, sat: S.vcc - drop < 0.5 };
}
/** 低頻解析式（r_b = r_e = r_c = 0）；R = R_L‖r_o */
export const tiaZ0 = (h: Hbt, S: TiaSet) => { const R = 1 / (1 / S.rl + h.go); return (R * (1 - h.gm * S.rf)) / (1 + h.gm * R + (S.rf + R) * h.gpi); };
export interface DrvSet { /** 差動 peak-to-peak 輸出電壓 */ vpp: number; rl: number; /** 調變器端的終端電阻（單端） */ rm: number; /** 調變器與 pad 電容（單端） */ cm: number; rs: number; rate: number; bv: number; vknee: number; vcc: number }
export const DRV0: DrvSet = { vpp: 2, rl: 50, rm: 50, cm: 30e-15, rs: 50, rate: 100e9, bv: 1.5, vknee: 0.3, vcc: 4 };
const reff = (S: DrvSet) => 1 / (1 / S.rl + 1 / S.rm);
/** 達到目標 swing 所需的 tail current：V_pp,diff = 2·I_tail·R_eff */
export const drvTail = (S: DrvSet) => S.vpp / (2 * reff(S));
export function drvGain(h: Hbt, S: DrvSet, f: number, cascode = true) { const n = new Net(f), B = n.node(), O = n.node(); if (cascode) { const m = n.node(); stamp(n, h, B, m, 0); stamp(n, h, 0, O, m, 'Q3'); } else stamp(n, h, B, O, 0); n.r(B, 0, S.rs); n.r(O, 0, reff(S)); n.c(O, 0, S.cm); return abs(scale(n.trans(O, B), 1 / S.rs)); }
export interface Drv { vpp: number; bw: number; gain: number; tr: number; rateMax: number; power: number; pjbit: number; vpk: number; bvm: number; vin: number }
export function driver(h: Hbt, S: DrvSet): Drv {
  const it = 2 * h.ic, sw = it * reff(S), g = drvGain(h, S, 1e6), bw = f3db((f) => drvGain(h, S, f)), power = it * S.vcc, vpk = S.vknee + sw, n = h.ic / (h.gm * ((KB * h.T) / QE));
  // 完全切換約需差動輸入 4·n·V_T 加上 I_tail·r_e
  return { vpp: 2 * sw, bw, gain: g, tr: 0.35 / bw, rateMax: bw / BW_RATIO, power, pjbit: power / S.rate, vpk, bvm: S.bv / vpk, vin: (4 * n * KB * h.T) / QE + it * (h.re + (rb(h) * h.ib) / h.ic) };
}
