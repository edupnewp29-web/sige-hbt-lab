import type { Bias } from './params';
/** 一組 V_BE sweep；vcb 為 null 時跟隨 operating point 的 V_CE − V_BE */
export interface VbeSweep { v0: number; v1: number; vcb: number | null }
/** DC 與 AC 圖使用的 sweep 條件；operating point 另由 Bias 決定 */
export interface SweepSet {
  /** Gummel、β 的 V_BE 範圍（V） */ v0: number; v1: number;
  /** 上述 sweep 固定的 V_CB；null = 跟隨 operating point 的 V_CE − V_BE */ vcb: number | null;
  /** Output curve 的 V_CE 上限（V）與固定 V_BE 時相鄰曲線的間距（V） */ vceMax: number; dvbe: number;
  /** f_T、f_max、τ_EC 與 capacitance 各自的 sweep；null = 同 Gummel */ ft: VbeSweep | null; cap: VbeSweep | null;
}
export const DEFAULT_SWEEP: SweepSet = { v0: 0.3, v1: 1, vcb: null, vceMax: 3, dvbe: 0.015, ft: null, cap: null };
/** 介面範圍 */
export const SWEEP_RANGE = { v0: [0.2, 0.65], v1: [0.75, 1], vcb: [0, 2], vceMax: [1, 3], dvbe: [0.005, 0.03] } as const;
export const followVcb = (b: Bias) => Math.max(0, Math.round((b.vce - b.vbe) * 100) / 100);
/** 各張圖使用哪一組 sweep */
export type SweepKind = 'dc' | 'ft' | 'cap';
export const sweepKind = (chart: string): SweepKind => (chart === 'ft' || chart === 'fmax' || chart === 'tau' ? 'ft' : chart === 'cap' ? 'cap' : 'dc');
export interface SweepJob { range: [number, number]; vcb: number }
/** 實際要算的 sweep；條件相同的只算一次，at 為各類圖對應的位置 */
export function sweepPlan(s: SweepSet, b: Bias): { jobs: SweepJob[]; at: Record<SweepKind, number> } {
  const jobs: SweepJob[] = [], put = (q: VbeSweep) => { const j: SweepJob = { range: [q.v0, q.v1], vcb: q.vcb ?? followVcb(b) }, i = jobs.findIndex((v) => JSON.stringify(v) === JSON.stringify(j)); return i >= 0 ? i : jobs.push(j) - 1; };
  return { at: { dc: put(s), ft: put(s.ft ?? s), cap: put(s.cap ?? s) }, jobs };
}
/** 低電流區較疏（40 mV），0.7 V 以上的 f_T peak 與 Kirk 區加密（10 mV） */
export function vbeGrid(v0 = DEFAULT_SWEEP.v0, v1 = DEFAULT_SWEEP.v1): number[] {
  const r: number[] = []; for (let k = 0, v = v0; v < 0.7 - 1e-6; v = v0 + ++k * 0.04) r.push(v);
  for (let k = 0, v = 0.7; v <= v1 + 1e-9; v = 0.7 + ++k * 0.01) r.push(v); return r;
}
/** 0.6 V 以下每 50 mV，以上每 0.2 V */
export const vceGrid = (max = DEFAULT_SWEEP.vceMax): number[] => Array.from({ length: 25 }, (_, i) => (i < 13 ? i * 0.05 : 0.6 + (i - 12) * 0.2)).filter((v) => v <= max + 1e-9);
/** 讀回儲存的條件；不合格的欄位用預設值 */
export function checkSweep(v: unknown): SweepSet {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, r = { ...DEFAULT_SWEEP };
  for (const k of Object.keys(SWEEP_RANGE) as (keyof typeof SWEEP_RANGE)[]) { const x = o[k], [a, b] = SWEEP_RANGE[k]; if (typeof x === 'number' && x >= a - 1e-9 && x <= b + 1e-9) r[k] = x; }
  for (const k of ['ft', 'cap'] as const) if (o[k] && typeof o[k] === 'object') { const { v0, v1, vcb } = checkSweep({ ...(o[k] as object), ft: null, cap: null }); r[k] = { v0, v1, vcb }; }
  return r;
}
