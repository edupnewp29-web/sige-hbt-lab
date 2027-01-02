import { COEF as C, Vt } from './constants';
import type { DeviceParams } from './params';

export const junctions = (p: DeviceParams) => ({ je: p.We, jc: p.We + p.Wb, sub: p.We + p.Wb + p.Wc, L: p.We + p.Wb + p.Wc + p.Wsub });

/** Ge profile 的四個轉折點（nm） */
export function geKnots(p: DeviceParams): [number, number][] {
  const { je, jc, L } = junctions(p);
  const r = Math.max(p.geRamp, 0.5);
  const a = Math.min(Math.max(je + p.geOffE, r + 1), L - r - 3);
  const b = Math.min(Math.max(jc + p.geOffC, a + 1), L - r - 1);
  return [[a - r, 0], [a, p.geE], [b, p.geC], [b + r, 0]];
}
export function geFraction(p: DeviceParams, x: number): number {
  const k = geKnots(p);
  if (x <= k[0][0] || x >= k[3][0]) return 0;
  for (let i = 0; i < 3; i++) if (x <= k[i + 1][0]) {
    const t = (x - k[i][0]) / (k[i + 1][0] - k[i][0]);
    return k[i][1] + t * (k[i + 1][1] - k[i][1]);
  }
  return 0;
}
/** 淨摻雜 Nd − Na（cm⁻³），x 為 nm；在 junction 為 abrupt */
export function netDoping(p: DeviceParams, x: number): number {
  const { je, jc, sub } = junctions(p);
  if (x < je) return p.Ne;
  if (x < jc) return -baseDoping(p, x);
  if (x < sub) return p.Nc;
  return p.Nsub;
}
/** Gaussian、Triangular、Trapezoidal 的邊緣下限（cm⁻³，本專案設定），與滑桿下限相同 */
export const NB_FLOOR = 1e16;
export function baseDoping(p: DeviceParams, x: number): number {
  const t = Math.min(1, Math.max(0, (x - p.We) / p.Wb));
  if (p.nbShape !== 'log') {
    // d = 距 peak 的距離／FWHM；三種形狀在 d = 0.5 都恰為一半
    const d = Math.abs(t - p.nbPos) / p.nbW, f = p.nbShape === 'gauss' ? 2 ** (-4 * d * d) : p.nbShape === 'tri' ? 1 - d : Math.min(1, 1.5 - 2 * d);
    return Math.max(NB_FLOOR, p.nbPk * f);
  }
  return p.NbE * Math.exp(t * Math.log(p.NbC / p.NbE));
}
/** E-B 與 C-B junction 內側的 boron 濃度 */
export const baseEdges = (p: DeviceParams): [number, number] => (p.nbShape === 'log' ? [p.NbE, p.NbC] : [baseDoping(p, p.We), baseDoping(p, p.We + p.Wb)]);
/** 剖面斜率改變的位置（nm），含 peak；供 mesh 與繪圖使用 */
export function baseKnots(p: DeviceParams): number[] {
  if (p.nbShape === 'log') return []; const k = p.nbShape === 'gauss' ? [0] : p.nbShape === 'tri' ? [0, 1 - NB_FLOOR / p.nbPk] : [0, 0.25, 0.75 - NB_FLOOR / p.nbPk / 2];
  return k.flatMap((d) => (d ? [p.nbPos - d * p.nbW, p.nbPos + d * p.nbW] : [p.nbPos])).map((t) => p.We + t * p.Wb).filter((x) => x > p.We + 0.15 && x < p.We + p.Wb - 0.15).sort((a, b) => a - b);
}
/** apparent bandgap narrowing（eV） */
export function bgn(net: number): number {
  if (net > 0) return net > C.bgnNref.value ? C.bgnN.value * Math.log(net / C.bgnNref.value) : 0;
  const na = -net;
  if (na <= C.bgnPref.value) return 0;
  const F = Math.log(na / C.bgnPref.value);
  return C.bgnP.value * (F + Math.sqrt(F * F + 0.5));
}
/** 低電場 mobility（cm²/V·s）；少數載子與多數載子用不同經驗式 */
export function mobility(p: DeviceParams, net: number, x: number, T = 300): { mun: number; mup: number } {
  const N = Math.abs(net);
  let mun: number, mup: number;
  const r = T / 300, l = r ** C.muT0.value, kn = r ** C.muTn.value, kp = r ** C.muTp.value, nr = r ** C.muTN.value, al = r ** C.muTa.value;
  if (net < 0) {
    mun = C.munMin0.value * l + (C.munMin1.value * kn) / (1 + (N / (C.munMinN.value * nr)) ** (C.munMinA.value * al));
    mup = C.mupMaj0.value * l + (C.mupMaj1.value * kp) / (1 + (N / (C.mupMajN.value * nr)) ** (C.majA.value * al));
  } else {
    mun = C.munMaj0.value * l + (C.munMaj1.value * kn) / (1 + (N / (C.munMajN.value * nr)) ** (C.majA.value * al));
    mup = C.mupMin0.value * l + (C.mupMin1.value * kp) / (1 + (N / (C.mupMinN.value * nr)) ** (C.mupMinA.value * al));
  }
  if (p.geMob) {
    const g = geFraction(p, x);
    mun *= Math.max(0.2, 1 + C.Kn.value * g);
    mup *= 1 + C.Kp.value * g;
  }
  return { mun, mup };
}
export const epsR = (p: DeviceParams, x: number) =>
  C.epsSi.value + (p.geEps ? (C.epsGe.value - C.epsSi.value) * geFraction(p, x) : 0);

/** conduction band 下降量、valence band 上升量（eV）與 DOS 比 */
export function bandShift(p: DeviceParams, x: number, net: number) {
  const g = geFraction(p, x);
  const dGe = p.dEg * g;
  const b = p.bgn ? bgn(net) : 0;
  return {
    dEgGe: dGe, dEgBgn: b,
    dEc: (1 - p.evRatio) * dGe + C.bgnSplit.value * b,
    dEv: p.evRatio * dGe + (1 - C.bgnSplit.value) * b,
    fc: p.geDos ? 1 / (1 + C.dosC.value * g) : 1,
    fv: p.geDos ? 1 / (1 + C.dosV.value * g) : 1,
  };
}

/** 給定 SiGe 厚度 h 與 Si cap 厚度 H（nm），回傳平衡臨界「平均 Ge fraction」；Cressler 式 (2.13) */
export function criticalGe(h: number, H: number): number {
  const b = C.hcB.value, cl = C.hcCosL.value, cp = C.hcCosP.value, nu = C.hcNu.value;
  const gam = h / (h + H), del = H / (h + H);
  const k = (1 - nu / 4) / (4 * Math.PI * cl * cl * cp * (1 + nu));
  let s = Math.log((h + H) / b);
  if (H > b) s += del * Math.log(H / b) - del * Math.log(1 / gam);
  return (b * cl) / (2 * C.hcMis.value * h) * (gam + k * s);
}
export function strainCheck(p: DeviceParams) {
  const k = geKnots(p);
  const h = k[3][0] - k[0][0];
  let dose = 0;
  for (let i = 0; i < 3; i++) dose += 0.5 * (k[i][1] + k[i + 1][1]) * (k[i + 1][0] - k[i][0]);
  const avg = dose / h;
  const cap = Math.max(0, k[0][0]);
  const crit = criticalGe(h, cap), critNoCap = criticalGe(h, 0);
  const level: 'none' | 'ok' | 'caution' | 'relax' = avg < 1e-6 ? 'none' : avg > crit ? 'relax' : avg > critNoCap ? 'caution' : 'ok';
  return { h, avg, crit, critNoCap, level };
}
export { Vt };
