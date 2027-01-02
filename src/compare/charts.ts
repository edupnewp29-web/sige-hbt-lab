import { catalog, COL, compose, elSpec, EL_CHARTS, posSpec, POS_CHARTS, regions, type ElKey, type Item, type Pick, type PosKey } from '../charts/defs';
import { keyOf, refKey, visible, type Series, type Spec } from '../charts/plot';
import type { Bias, DeviceParams } from '../physics/params';
import { sweepKind, type SweepKind } from '../physics/sweep';
import type { OutCurve, PointResult, SweepRow } from '../solver/jobs';
import type { CmpGroup } from './items';
/** 一項比較結果；順序決定顏色 */
export interface CmpRow { id: string; name: string; p: DeviceParams; color: string; pt: PointResult | null; g: SweepRow[] | null; /** f_T 類與 capacitance 的 sweep；沒有時同 g */ gf?: SweepRow[] | null; gc?: SweepRow[] | null; /** V_BE 固定為 operating point 的 output curve */ o?: OutCurve | null }
export const CMP_COL = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--x1)'];
/** 顏色跟著項目：留下的項目不換色，新項目取第一個沒用到的顏色 */
export function colors(ids: string[], old: ReadonlyMap<string, string>): string[] {
  const used = new Set(ids.map((k) => old.get(k)).filter(Boolean)), free = CMP_COL.filter((c) => !used.has(c)); return ids.map((k) => old.get(k) ?? free.shift()!);
}
export type ChartK = PosKey | ElKey;
/** 比較頁的分類；每類左右各一張圖，列表只有表格 */
export const CATS = [['dop', 'Doping profile'], ['dc', 'DC'], ['ac', 'AC'], ['list', '列表']] as const;
export type Cat = (typeof CATS)[number][0];
export const SLOTS: Record<Exclude<Cat, 'list'>, [readonly ChartK[], readonly ChartK[]]> = { dop: [['dop', 'ge'], ['band', 'np', 'field', 'recomb', 'charge']], dc: [['gummel', 'ibp'], ['beta', 'output', 'tj']], ac: [['ft', 'fmax'], ['cap', 'tau']] };
export const isPos = (k: ChartK): k is PosKey => POS_CHARTS.some((v) => v[0] === k);
export const chartName = (k: ChartK) => [...POS_CHARTS, ...EL_CHARTS].find((v) => v[0] === k)![1];
/** 元件結構相同時，Ge 與 doping 圖沒有比較意義 */
export const hasChart = (g: CmpGroup, k: ChartK) => g === 'body' || (k !== 'ge' && k !== 'dop');
/** 橫軸以 E-B junction 為 0；厚度懸殊時以最薄元件的 4 倍為限 */
export function cmpRange(ps: DeviceParams[], all: boolean): { x: [number, number]; cut: boolean } {
  const end = (p: DeviceParams) => p.Wb + p.Wc + p.Wsub; if (all) return { x: [-Math.max(...ps.map((p) => p.We)), Math.max(...ps.map(end))], cut: false };
  const own = ps.map((p) => Math.min(end(p), p.Wb + 1.6 * Math.max(25, 0.7 * p.Wb))), hi = Math.max(...own), cap = 4 * Math.min(...own);
  return { x: [-Math.min(25, Math.max(...ps.map((p) => p.We))), Math.min(hi, cap)], cut: hi > cap };
}
export interface CmpCtx { bias: Bias; /** 各類 sweep 固定的 V_CB */ vcb: Record<SweepKind, number>; all: boolean }
/** 這張圖使用的 sweep 結果 */
export const rowsFor = (r: CmpRow, k: SweepKind) => (k === 'ft' ? r.gf ?? r.g : k === 'cap' ? r.gc ?? r.g : r.g);
/** 一張圖選了哪些項目：own 為圖本身的項目（沒有時用預設），add 為由其他圖疊加的項目 */
export interface CmpSel { own?: string[]; add?: Pick[] }
/** 3 項以上並列時線很多，只預設顯示主要項目 */
const MAIN: Partial<Record<ChartK, string[]>> = { band: ['Ec', 'Ev'], field: ['electrostatic field −dψ/dx'], fmax: ['含 parasitic 假設'], cap: ['C_in 合計'], tau: ['τ_EC 合計'] };
const REF = refKey(''), plain = (k: string) => (k.endsWith(REF) ? k.slice(0, -REF.length) : k);
/** 線旁的短標籤 */
const short = (n: string) => ({ 'Ge（%，右軸）': 'Ge', 'n-type（Nd）': 'Nd', 'p-type（Na）': 'Na', 'electrostatic field −dψ/dx': 'electrostatic', 'band grading 造成（只作用於 electron）': 'band grading', '只含 intrinsic r_b 與 C_μ（上限）': 'intrinsic', '含 parasitic 假設': '含 parasitic' })[n] ?? n.replace('（右軸）', '');
/** 「探索」頁的同一張圖；ref 為 null 時只畫一個元件 */
function explore(k: ChartK, r: CmpRow, ref: CmpRow | null, c: CmpCtx, axis?: 'vbe' | 'ic'): Spec {
  if (isPos(k)) return posSpec(k, { dev: r.pt!, ref: ref?.pt ?? null, refName: ref?.name ?? '', zoom: c.all ? 'all' : 'base' });
  const w = sweepKind(k), g = { dev: rowsFor(r, w) ?? [], ref: (ref && rowsFor(ref, w)) ?? [] }, s = elSpec(k, { g, o: { dev: r.o ? [r.o] : [], ref: ref?.o ? [ref.o] : [] }, p: ref?.p.selfHeat ? ref.p : r.p, showRef: !!ref, refName: ref?.name ?? '', vbe: c.bias.vbe, vce: c.bias.vce, vcb: c.vcb[w], ic: r.pt?.ok ? r.pt.metrics.ic : NaN, outMode: 'vbe', norm: false, axis });
  if (k === 'output') s.series = s.series.map((q) => ({ ...q, label: undefined, name: q.ref ? q.name : r.name }));
  if (k !== 'tau' && k !== 'cap') return s;
  // 各元件先比合計，再看各段
  const name = k === 'tau' ? 'τ_EC 合計' : 'C_in 合計', f = (q: SweepRow) => (k === 'cap' ? q.cin * 1e15 : q.tau.length ? q.tau.reduce((a, b) => a + b, 0) * 1e12 : NaN), X = (l: SweepRow[]) => l.map((q) => (axis === 'vbe' ? q.vbe : q.ic * 1e3));
  return { ...s, series: [{ name, color: COL.z, x: X(g.dev), y: g.dev.map(f), width: 2.4 }, ...(ref ? [{ name: `${name}（${ref.name}）`, key: refKey(name), color: COL.z, x: X(g.ref), y: g.ref.map(f), ref: true, width: 1.8 }] : []), ...s.series] };
}
const usable = (k: ChartK, r: CmpRow) => (isPos(k) ? !!r.pt?.ok : k === 'output' ? !!r.o : !!rowsFor(r, sweepKind(k))?.some((q) => q.ok));
/** 剛好 2 項且都有結果時，畫法與「探索」相同：顏色代表物理量，實線為元件，虛線為 ref. */
export const pairOf = (k: ChartK, rows: CmpRow[], ref: CmpRow) => (rows.length === 2 && rows.every((r) => usable(k, r)) ? rows.find((r) => r !== ref)! : null);
/** 這張圖本身的項目、可疊加的項目，以及目前選取的內容；選單與圖共用 */
export function cmpItemsOf(k: ChartK, rows: CmpRow[], ref: CmpRow, c: CmpCtx, sel: CmpSel): { base: Spec; own: { key: string; name: string; on: boolean }[]; items: Item[] } {
  const r = pairOf(k, rows, ref) ?? rows.find((v) => usable(k, v))!, base = explore(k, r, null, c), on = new Set(sel.own ?? (pairOf(k, rows, ref) ? undefined : MAIN[k]) ?? base.series.map(keyOf));
  return { base, own: k === 'output' ? [] : base.series.filter((q) => q.name).map((q) => ({ key: keyOf(q), name: q.name, on: on.has(keyOf(q)) })), items: others(k, r, null, c, base) };
}
function others(k: ChartK, r: CmpRow, ref: CmpRow | null, c: CmpCtx, base: Spec): Item[] {
  if (k === 'output') return []; const axis = base.xLabel.startsWith('V_BE') ? 'vbe' as const : 'ic' as const, list: readonly (readonly [ChartK, string])[] = isPos(k) ? POS_CHARTS : EL_CHARTS.filter((v) => v[0] !== 'output');
  return catalog(list.filter((v) => v[0] !== k).map(([key, title]) => ({ key, title, spec: explore(key, r, ref, c, axis) })));
}
/** 比較圖。remove：點圖例移除疊加的項目 */
export function cmpSpec(k: ChartK, rows: CmpRow[], ref: CmpRow, c: CmpCtx, sel: CmpSel = {}, remove: (id: string) => void = () => {}): Spec | null {
  const L = rows.filter((r) => usable(k, r)); if (!L.length) return null;
  const pair = pairOf(k, rows, ref), chosen = k === 'output' ? undefined : sel.own ?? (pair ? undefined : MAIN[k]), keep = (q: Series) => !chosen || chosen.includes(plain(keyOf(q))), add = sel.add ?? [];
  const build = (r: CmpRow, f: CmpRow | null) => { const b = explore(k, r, f, c), s = { ...b, series: visible(b.series, keep) }; return add.length ? compose(s, add.flatMap((p) => [p, { ...p, id: `${p.id}${REF}` }]), others(k, r, f, c, b), (id) => remove(plain(id))) : s; };
  if (pair) {
    const s = build(pair, ref), t = (s.note ?? '').replace(`虛線為「${ref.name}」，以`, '以').replace(`虛線為${ref.name}。`, '').replaceAll('目前元件', `「${pair.name}」`).replaceAll('對照元件', 'ref. ');
    return { ...s, height: 270, marks: s.marks?.map((m) => ({ ...m, label: m.label.replace('對照', 'Ref.') })), note: `實線為「${pair.name}」，虛線為 ref.「${ref.name}」。${t}` };
  }
  const all = L.map((r) => ({ r, s: build(r, null) })), z = all[0].s, pos = isPos(k), R = pos ? cmpRange(rows.map((r) => r.p), c.all) : null, ys = all.map((v) => v.s.y), mv = (r: CmpRow, x: number) => (pos ? x - r.p.We : x);
  const series = all.flatMap(({ r, s }, n) => { const isRef = r === ref, many = new Set(s.series.map((q) => q.name).filter(Boolean)).size > 1; let nm = '';
    return s.series.map((q, i): Series => { nm = q.name || nm; const t = k === 'output' ? 'I_C' : short(nm); return { ...q, x: pos ? Float64Array.from(q.x, (x) => mv(r, x)) : q.x, drops: q.drops?.map((d) => ({ x: mv(r, d.x), y: d.y })), name: i ? '' : r.name, key: i ? undefined : r.id, tip: many ? `${r.name} ${t}` : r.name, color: r.color, ref: isRef, dash: undefined, width: isRef ? 1.8 : i ? 1.6 : 2.2, fill: false, off: false, remove: undefined, label: many && !n && q.name ? t : undefined }; }); });
  const hot = L.some((r) => r.p.selfHeat), own = k === 'dop' ? '' : k === 'tj' ? (hot ? '曲線中斷處為 thermal runaway。' : '沒有任何一項開啟 self-heating，全部固定 300 K。') : k === 'output' ? (hot ? '曲線中斷處為 thermal runaway。' : '沒有 avalanche breakdown。') : z.note ?? '';
  const note = [L.includes(ref) ? `虛線為 ref.「${ref.name}」。` : '', pos && rows.some((r) => r.p.Wb !== ref.p.Wb || r.p.Wc !== ref.p.Wc) ? `底色分區為「${ref.name}」。` : '', R?.cut ? '較厚的元件超出範圍，按「顯示全元件」可看全部。' : '', own].join('');
  return { ...z, series, note, height: 270, y2: z.y2 && { ...z.y2, color: COL.z }, y: ys.every((y) => y) ? [Math.min(...ys.map((y) => y![0])), Math.max(...ys.map((y) => y![1]))] : undefined, marks: z.xLabel.startsWith('I_C') ? undefined : z.marks,
    ...(R ? { xLabel: '距 E-B junction（nm）', x: R.x, regions: regions(ref.p).map((q) => ({ ...q, x0: q.x0 - ref.p.We, x1: q.x1 - ref.p.We })) } : {}) };
}
