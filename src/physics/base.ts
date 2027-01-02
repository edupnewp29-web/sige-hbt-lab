import { baseDoping, baseEdges, NB_FLOOR } from './material';
import { NB0, type DeviceParams, type NbShape } from './params';
/** 介面上的 boron 形狀；uniform、graded、retro 都是 log-linear，只差兩側濃度 */
export type BoronKey = 'uniform' | 'graded' | 'retro' | Exclude<NbShape, 'log'>;
export const BORON: readonly (readonly [BoronKey, string])[] = [['uniform', 'Uniform'], ['graded', 'Graded'], ['retro', 'Retrograde'], ['gauss', 'Gaussian'], ['tri', 'Triangular'], ['trap', 'Trapezoidal']];
/** 濃度上下限（cm⁻³）與 peak 位置、FWHM（占 base width 的比例） */
export const NB_RANGE = { n: [1e16, 3e20], pos: [0.1, 0.9], w: [0.2, 2] } as const;
/** Graded 與 Retrograde 預設的兩側濃度比（本專案設定） */
export const NB_RATIO = 5;
export const boronKey = (p: DeviceParams): BoronKey => (p.nbShape !== 'log' ? p.nbShape : p.NbE === p.NbC ? 'uniform' : p.NbE > p.NbC ? 'graded' : 'retro');
export const boronName = (p: DeviceParams) => BORON.find((b) => b[0] === boronKey(p))![1];
export const basePeak = (p: DeviceParams) => (p.nbShape === 'log' ? Math.max(p.NbE, p.NbC) : p.nbPk);
/** Base 總劑量 ∫N_A dx（cm⁻²） */
export function baseDose(p: DeviceParams): number {
  if (p.nbShape === 'log') { const r = Math.log(p.NbE / p.NbC); return (Math.abs(r) < 1e-9 ? p.NbE : (p.NbE - p.NbC) / r) * p.Wb * 1e-7; }
  const n = 2000; let s = 0; for (let i = 0; i < n; i++) s += baseDoping(p, p.We + (p.Wb * (i + 0.5)) / n); return ((s * p.Wb) / n) * 1e-7;
}
/** 沒有用到的欄位固定為同一組值，使相同的剖面有相同的參數 */
export const canonBase = (p: DeviceParams): DeviceParams => (p.nbShape === 'log' ? { ...p, ...NB0 } : { ...p, NbE: p.nbPk, NbC: p.nbPk });
/** 改變形狀、位置或寬度後，調整濃度使 peak 或總劑量與 p 相同；受濃度上下限限制時盡量接近 */
export function reshape(p: DeviceParams, d: Partial<DeviceParams>, keep: 'dose' | 'peak'): DeviceParams {
  const f = keep === 'dose' ? baseDose : basePeak, t = f(p), [lo, hi] = NB_RANGE.n, cl = (v: number) => +Math.max(lo, Math.min(hi, v)).toPrecision(7); let q = canonBase({ ...p, ...d });
  for (let i = 0; i < 12; i++) { const k = t / f(q); if (Math.abs(k - 1) < 1e-7) break; q = canonBase(q.nbShape === 'log' ? { ...q, NbE: cl(q.NbE * k), NbC: cl(q.NbC * k) } : { ...q, nbPk: cl(q.nbPk * k) }); }
  return q;
}
export function toBoron(p: DeviceParams, k: BoronKey, keep: 'dose' | 'peak'): DeviceParams {
  if (k === boronKey(p)) return p; const a = basePeak(p), lo = Math.max(NB_RANGE.n[0], a / NB_RATIO);
  if (k === 'uniform') return reshape(p, { nbShape: 'log', NbE: a, NbC: a }, keep);
  if (k === 'graded') return reshape(p, { nbShape: 'log', NbE: Math.max(a, 2 * lo), NbC: lo }, keep);
  if (k === 'retro') return reshape(p, { nbShape: 'log', NbE: lo, NbC: Math.max(a, 2 * lo) }, keep);
  const was = p.nbShape !== 'log'; return reshape(p, { nbShape: k, nbPk: a, nbPos: was ? p.nbPos : 0.5, nbW: was ? p.nbW : k === 'trap' ? 0.7 : 0.5 }, keep);
}
/** 剖面是否超出適用範圍（不需要求解） */
export function boronNotes(p: DeviceParams): string[] {
  const r: string[] = [], [e, c] = baseEdges(p);
  if (basePeak(p) > 1e20) r.push('Boron peak 超過 1e20 cm⁻³：Boltzmann statistics、mobility 與 bandgap narrowing 都是外插，結果只看趨勢。');
  if (c < p.Nc) r.push(`C 側邊緣的 boron（${c.toExponential(1)}）低於 collector doping（${p.Nc.toExponential(1)}）：depletion region 主要往 base 內延伸，V_A 會降低，也較容易 punch-through。`);
  if (e <= NB_FLOOR * 1.0001 || c <= NB_FLOOR * 1.0001) r.push('邊緣的 boron 已到本工具設定的下限 1e16 cm⁻³，不再往下降。');
  return r;
}
