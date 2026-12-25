import type { SweepRow } from './jobs';
/** 在 Gummel sweep 中以 log(I_C) 內插指定 I_C 的 f_T；超出範圍回傳 NaN */
export function fTat(rows: SweepRow[], ic: number): number {
  const r = rows.filter((q) => q.ok && q.ic > 0 && isFinite(q.fT));
  for (let i = 1; i < r.length; i++) if (r[i - 1].ic <= ic && ic <= r[i].ic) { const t = Math.log(ic / r[i - 1].ic) / Math.log(r[i].ic / r[i - 1].ic); return r[i - 1].fT + t * (r[i].fT - r[i - 1].fT); }
  return NaN;
}
/** peak f_T；edge = 最大值落在掃描邊界，真正的 peak 可能更高 */
export function fTpeak(rows: SweepRow[]): { fT: number; ic: number; edge: boolean } {
  const r = rows.filter((q) => q.ok && isFinite(q.fT)); let k = -1;
  r.forEach((q, i) => { if (k < 0 || q.fT > r[k].fT) k = i; });
  return k < 0 ? { fT: NaN, ic: NaN, edge: false } : { fT: r[k].fT, ic: r[k].ic, edge: k === r.length - 1 };
}
