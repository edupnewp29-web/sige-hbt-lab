import { dopingLines, regions } from '../charts/defs';
import type { Series, Spec } from '../charts/plot';
import type { DeviceParams } from '../physics/params';
import type { OutCurve, PointResult, SweepRow } from '../solver/jobs';
import type { CmpGroup } from './items';
/** 一項比較結果；順序決定顏色 */
export interface CmpRow { id: string; name: string; p: DeviceParams; color: string; pt: PointResult | null; g: SweepRow[] | null; /** V_BE 固定為 operating point 的 output curve */ o?: OutCurve | null }
export const CMP_COL = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--x1)'];
/** 顏色跟著項目：留下的項目不換色，新項目取第一個沒用到的顏色 */
export function colors(ids: string[], old: ReadonlyMap<string, string>): string[] {
  const used = new Set(ids.map((k) => old.get(k)).filter(Boolean)), free = CMP_COL.filter((c) => !used.has(c)); return ids.map((k) => old.get(k) ?? free.shift()!);
}
export const POS = [['ge', 'Ge profile'], ['dop', 'Doping'], ['band', 'Band diagram'], ['np', 'n／p'], ['field', 'E-field']] as const;
export const EL = [['gummel', 'Gummel'], ['beta', 'β'], ['out', 'Output'], ['tj', 'T_j'], ['ft', 'f_T'], ['fmax', 'f_max'], ['cap', 'Capacitance'], ['tau', 'τ_EC']] as const;
export type PosK = (typeof POS)[number][0]; export type ElK = (typeof EL)[number][0];
/** 比較頁的分類；每類左右各一張圖，列表只有表格 */
export const CATS = [['dop', 'Doping profile'], ['dc', 'DC'], ['ac', 'AC'], ['list', '列表']] as const;
export type Cat = (typeof CATS)[number][0];
export const SLOTS: Record<Exclude<Cat, 'list'>, [readonly (PosK | ElK)[], readonly (PosK | ElK)[]]> = { dop: [['dop', 'ge'], ['band', 'np', 'field']], dc: [['gummel'], ['beta', 'out', 'tj']], ac: [['ft', 'fmax'], ['cap', 'tau']] };
export const isPos = (k: PosK | ElK): k is PosK => POS.some((v) => v[0] === k);
/** 元件結構相同時，Ge 與 doping 圖沒有比較意義 */
export const posList = (g: CmpGroup) => POS.filter((c) => g === 'body' || (c[0] !== 'ge' && c[0] !== 'dop'));
/** 橫軸以 E-B junction 為 0；厚度懸殊時以最薄元件的 4 倍為限 */
export function cmpRange(ps: DeviceParams[], all: boolean): { x: [number, number]; cut: boolean } {
  const end = (p: DeviceParams) => p.Wb + p.Wc + p.Wsub; if (all) return { x: [-Math.max(...ps.map((p) => p.We)), Math.max(...ps.map(end))], cut: false };
  const own = ps.map((p) => Math.min(end(p), p.Wb + 1.6 * Math.max(25, 0.7 * p.Wb))), hi = Math.max(...own), cap = 4 * Math.min(...own);
  return { x: [-Math.min(25, Math.max(...ps.map((p) => p.We))), Math.min(hi, cap)], cut: hi > cap };
}
/** 兩條線共用一個圖例：第二條不命名，跟著第一條開關 */
const pair = (r: CmpRow, a: Omit<Series, 'name' | 'color'>, b: Omit<Series, 'name' | 'color'>, n1: string, n2: string): Series[] => [{ ...a, name: r.name, key: r.id, tip: `${r.name} ${n1}`, color: r.color }, { ...b, name: '', tip: `${r.name} ${n2}`, color: r.color, dash: '5 3', width: 1.6 }];
const one = (r: CmpRow, a: Omit<Series, 'name' | 'color'>): Series => ({ ...a, name: r.name, key: r.id, color: r.color });
export function cmpPos(k: PosK, rows: CmpRow[], base: CmpRow, all: boolean): Spec {
  const L = rows.filter((r) => r.pt?.ok), R = cmpRange(rows.map((r) => r.p), all), at = (r: CmpRow, x: ArrayLike<number>) => Float64Array.from(x, (v) => v - r.p.We), pr = (r: CmpRow) => r.pt!.profile;
  const c = { xLabel: '距 E-B junction（nm）', x: R.x, positional: true, fx: (v: number) => `${v.toFixed(1)} nm`, height: 270, regions: regions(base.p).map((q) => ({ ...q, x0: q.x0 - base.p.We, x1: q.x1 - base.p.We })) };
  const note = (t = '') => [t, rows.length > 1 && rows.some((r) => r.p.Wb !== base.p.Wb || r.p.Wc !== base.p.Wc) ? `底色分區為「${base.name}」。` : '', R.cut ? '較厚的元件超出範圍，按「顯示全元件」可看全部。' : ''].join('') || undefined;
  switch (k) {
    case 'ge': return { ...c, title: 'Ge profile', yLabel: 'Ge（%）', y: [0, 40], series: L.map((r) => one(r, { x: at(r, pr(r).x), y: Float64Array.from(pr(r).ge, (v) => v * 100) })), note: note() };
    case 'dop': return { ...c, title: 'Doping profile', yLabel: '|Nd − Na|（cm⁻³）', ylog: true, note: note('實線為 n-type，虛線為 p-type base。'), series: L.flatMap((r) => { const d = dopingLines(r.p, pr(r).x), s = (q: typeof d.nd) => ({ x: at(r, q.x), y: q.y, drops: q.drops.map((v) => ({ x: v.x - r.p.We, y: v.y })) }); return pair(r, s(d.nd), s(d.na), 'Nd', 'Na'); }) };
    case 'band': return { ...c, title: 'Band diagram', yLabel: '能量（eV）', note: note('實線為 Ec，虛線為 Ev。'), series: L.flatMap((r) => pair(r, { x: at(r, pr(r).x), y: pr(r).Ec }, { x: at(r, pr(r).x), y: pr(r).Ev }, 'Ec', 'Ev')) };
    case 'np': return { ...c, title: 'Electron／hole 濃度', yLabel: '濃度（cm⁻³）', ylog: true, minDecades: 14, note: note('實線為 electron，虛線為 hole。'), series: L.flatMap((r) => pair(r, { x: at(r, pr(r).x), y: pr(r).n }, { x: at(r, pr(r).x), y: pr(r).p }, 'n', 'p')) };
    case 'field': return { ...c, title: 'Electrostatic field', yLabel: 'Electric field（kV/cm）', note: note('負值代表把 electron 推向 collector。'), series: L.map((r) => one(r, { x: at(r, pr(r).xm), y: pr(r).Ees })) };
  }
}
export function cmpEl(k: ElK, rows: CmpRow[], vbe: number, vcb: number): Spec {
  const L = rows.filter((r) => r.g), cb = `V_CB 固定 ${vcb.toFixed(2)} V`, V = (r: CmpRow) => r.g!.map((q) => q.vbe), I = (r: CmpRow) => r.g!.map((q) => q.ic * 1e3), ln = (X: (r: CmpRow) => number[], f: (q: SweepRow) => number) => L.map((r) => one(r, { x: X(r), y: r.g!.map(f) }));
  const v = { xLabel: 'V_BE（V）', marks: [{ x: vbe, label: '目前 bias' }], height: 270 }, i = { xLabel: 'I_C（mA，1 µm²）', xlog: true, x: [1e-3, 20] as [number, number], height: 270 };
  switch (k) {
    case 'gummel': return { ...v, title: `Gummel plot（${cb}）`, yLabel: '電流（A，1 µm²）', ylog: true, note: '實線為 I_C，虛線為 I_B。', series: L.flatMap((r) => pair(r, { x: V(r), y: r.g!.map((q) => q.ic) }, { x: V(r), y: r.g!.map((q) => q.ib) }, 'I_C', 'I_B')) };
    case 'beta': return { ...i, x: [1e-5, 20], title: `β 對 I_C（${cb}）`, yLabel: 'β = I_C/I_B', ylog: true, series: ln(I, (q) => q.beta) };
    case 'out': { const Q = rows.filter((r) => r.o); return { xLabel: 'V_CE（V）', height: 270, title: `Output curve（V_BE 固定 ${vbe.toFixed(3)} V）`, yLabel: 'I_C（mA，1 µm²）', series: Q.map((r) => one(r, { x: r.o!.pts.map((q) => q.vce), y: r.o!.pts.map((q) => q.ic * 1e3) })), note: Q.some((r) => r.o!.pts.some((q) => q.runaway)) ? '曲線中斷處為 thermal runaway。' : '沒有 avalanche breakdown。' }; }
    case 'cap': return { ...v, title: `Input capacitance（${cb}）`, yLabel: 'C_in（fF，1 µm²）', ylog: true, series: ln(V, (q) => q.cin * 1e15), note: '含 diffusion 與 depletion 兩部分；不含 parasitic。' };
    case 'tau': return { ...i, title: `Total delay τ_EC 對 I_C（${cb}）`, yLabel: 'τ_EC（ps）', ylog: true, series: ln(I, (q) => (q.tau.length ? q.tau.reduce((a, b) => a + b, 0) * 1e12 : NaN)), note: '各段 delay 的數值在「列表」。' };
    case 'ft': return { ...i, title: `1D intrinsic f_T 對 I_C（${cb}）`, yLabel: 'f_T（GHz）', series: ln(I, (q) => q.fT / 1e9), note: 'Quasi-static，不含 parasitic RC、base resistance 與 2D 效應，不能預測實際製程。' };
    case 'fmax': return { ...i, title: `f_max 對 I_C（${cb}）`, yLabel: 'f_max（GHz）', series: ln(I, (q) => (q.hf?.fmax ?? NaN) / 1e9), note: '含 parasitic 教學假設值，非量測值；各元件使用同一組假設。' };
    case 'tj': return { ...v, title: `Junction temperature T_j（${cb}）`, yLabel: 'T_j（K）', y: L.every((r) => r.g!.every((q) => !(q.tj > 301))) ? [295, 310] : undefined, series: ln(V, (q) => q.tj), note: L.some((r) => r.p.selfHeat) ? '曲線中斷處為 thermal runaway。' : '沒有任何一項開啟 self-heating，全部固定 300 K。' };
  }
}
