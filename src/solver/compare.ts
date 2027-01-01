import type { SweepRow } from './jobs';
import type { DeviceParams } from '../physics/params';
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
const without = (p: DeviceParams, re: RegExp) => JSON.stringify(Object.entries(p).filter(([k]) => !re.test(k)).sort());
/** 除了 Ge profile 與自發熱之外完全相同：低注入解析式只在這個條件下成立 */
export const sameExceptGe = (a: DeviceParams, b: DeviceParams) => without(a, /^(geShape|geE|geC|geRamp|geOffE|geOffC|selfHeat|rth)$/) === without(b, /^(geShape|geE|geC|geRamp|geOffE|geOffC|selfHeat|rth)$/);
export const sameDevice = (a: DeviceParams, b: DeviceParams) => without(a, /^$/) === without(b, /^$/);
