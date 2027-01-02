import { expect, test } from 'vitest';
import { elSpec, posSpec, type ElKey, type PosKey } from '../src/charts/defs';
import { chartName, cmpItemsOf, cmpRange, cmpSpec, CMP_COL, colors, hasChart, isPos, SLOTS, type CmpRow } from '../src/compare/charts';
import { BODY_KEYS, cmpItems, defaultCmp, fromRef, GE_ITEMS, MAX_CMP, MODEL_KEYS, modelItem, parseCmp, sameBody, setRef } from '../src/compare/items';
import { LESSONS } from '../src/content/lessons';
import { QAS } from '../src/content/qa';
import { BASELINES, DEFAULT_BIAS, noGe, PRESETS, type DeviceParams, type PresetKey } from '../src/physics/params';
import { gummelSweep, outputSweep, solvePoint } from '../src/solver/jobs';

const look = (k: string) => (Object.hasOwn(PRESETS, k) ? { name: k, p: PRESETS[k as PresetKey] } : null), P = PRESETS.IHP;
const diff = (a: DeviceParams, b: DeviceParams) => (Object.keys(a) as (keyof DeviceParams)[]).filter((k) => a[k] !== b[k]);
test('每個參數只屬於 device body 或 parameter & model 其中一組', () => {
  expect([...BODY_KEYS, ...MODEL_KEYS].sort()).toEqual(Object.keys(P).sort());
});
test('Device body：只換結構，parameter 與 model 沿用目前設定', () => {
  const p = { ...P, bgn: false, selfHeat: true, rth: 5000 }, it = cmpItems({ ...defaultCmp(), body: ['cur', 'GF', 'C', 'ge:none'] }, p, 'IHP', look);
  expect(it.map((v) => v.name)).toEqual(['IHP', 'GF', 'C', '無 Ge']);
  for (const v of it) for (const k of MODEL_KEYS) expect(v.p[k]).toBe(p[k]);
  expect(sameBody(it[1].p, PRESETS.GF)).toBe(true); expect(sameBody(it[2].p, PRESETS.C)).toBe(true); expect(it[3].p).toEqual(noGe(p));
});
test('Parameter & model：第一欄是目前設定，其餘每欄只改一項', () => {
  const s = defaultCmp(), p = { ...P, selfHeat: true };
  for (const k of MODEL_KEYS) expect(diff(p, modelItem(k, p, s.vals).p), k).toEqual([k]);
  const it = cmpItems({ ...s, group: 'model', model: ['vsat', 'rth'] }, p, 'IHP', look); expect(it[0].p).toBe(p); expect(it.map((v) => v.name)).toEqual(['目前設定', 'Velocity saturation 關', 'R_th 6400 K/W']);
  expect(cmpItems({ ...s, group: 'model', model: ['rth'] }, P, 'IHP', look)).toHaveLength(1);
});
test('最多 6 項；已刪除的設計與壞資料略過', () => {
  const s = { ...defaultCmp(), body: ['d:gone', 'IHP', 'GF', 'IFX', 'A', 'B', 'C', 'cur'] }; expect(cmpItems(s, P, 'x', look)).toHaveLength(MAX_CMP); expect(CMP_COL).toHaveLength(MAX_CMP);
  expect(parseCmp('{壞')).toEqual(defaultCmp()); expect(parseCmp('null')).toEqual(defaultCmp());
  const r = parseCmp(JSON.stringify({ group: 'model', body: ['GF', 'GF', 3], model: ['vsat', 'zzz'], vals: { tau: 99, rth: 500 }, extra: { name: 'x', p: {} } }));
  expect(r.body).toEqual(['GF']); expect(r.model).toEqual(['vsat']); expect(r.vals.tau).toBe(1e-9); expect(r.vals.rth).toBe(500); expect(r.extra).toBeNull();
  const t = { ...defaultCmp(), body: ['A'], base: 'A', extra: { name: 'N', p: PRESETS.A } }; expect(parseCmp(JSON.stringify(t))).toEqual(t);
});
test('教學與提問的對照都能完整帶到比較頁，兩邊參數與原本相同', () => {
  let n = 0;
  for (const a of [...LESSONS, ...QAS].flatMap((v) => v.acts)) {
    if (!a.ref) continue; const p = { ...(a.preset ? BASELINES[a.preset] : P), ...a.p }, ref = a.ref === 'si' ? noGe(p) : a.ref === 'cold' ? { ...p, selfHeat: false } : { ...BASELINES[a.ref.preset ?? 'A'], ...a.ref.p };
    if (diff(p, ref).length === 0) continue; n++;
    const it = cmpItems(fromRef(defaultCmp(), p, { name: '對照', p: ref }), p, '目前', look), skip = (q: DeviceParams) => ({ ...q, geShape: '' }); expect(it, a.label).toHaveLength(2); expect(skip(it[0].p)).toEqual(skip(p)); expect(skip(it[1].p), a.label).toEqual(skip(ref));
  }
  expect(n).toBeGreaterThan(20);
});
const KS = Object.values(SLOTS).flat(2), CC = { bias: DEFAULT_BIAS, vcb: { dc: 0.4, ft: 0.4, cap: 0.4 }, all: false };
let cache: CmpRow[] | null = null;
const rows3 = () => (cache ??= cmpItems(defaultCmp(), P, 'IHP', look).map((v, i) => ({ ...v, color: CMP_COL[i], pt: solvePoint(v.p, DEFAULT_BIAS, true), g: [...gummelSweep(v.p, 0.4, 0.8, 0.86, 0.02, true)], o: [...outputSweep(v.p, DEFAULT_BIAS, 'vbe', 3, undefined, true)][0] })));
test('比較圖，3 項並列：曲線以 E-B junction 對齊，一項一個圖例與顏色，只有 ref. 是虛線', () => {
  const rows = rows3(), ref = rows[1];
  for (const k of KS) { const s = cmpSpec(k, rows, ref, CC)!, own = new Map(rows.map((r) => [r.color, r]));
    expect(s.series.filter((q) => q.name).map((q) => q.name), k).toEqual(['IHP', 'GF', 'IFX']); expect(new Set(s.series.map((q) => q.color)).size, k).toBe(3);
    for (const q of s.series) { expect(!!q.ref, k).toBe(own.get(q.color) === ref); expect(q.dash, k).toBeUndefined(); } expect(s.note, k).toContain('虛線為 ref.「GF」'); }
  const b = cmpSpec('band', rows, ref, CC)!; expect(b.series).toHaveLength(6); expect(b.series[2].y).toBe(ref.pt!.profile.Ec); expect(b.series[2].x[0]).toBe(-PRESETS.GF.We); expect(b.regions![1].x1).toBe(PRESETS.GF.Wb);
  const t = cmpSpec('tau', rows, ref, CC)!; expect(t.series).toHaveLength(3); expect(t.series[0].y[0]).toBeCloseTo(rows[0].g![0].tau.reduce((a, c) => a + c, 0) * 1e12, 9);
  expect(KS.filter((k) => hasChart('model', k)).filter((k) => ['dop', 'ge'].includes(k))).toEqual([]);
  expect(cmpRange([P, PRESETS.C], false).cut).toBe(true); expect(cmpRange([P, PRESETS.C], true)).toEqual({ x: [-300, 300 + 1000 + PRESETS.C.Wsub], cut: false });
});
test('比較圖，2 項：曲線、顏色與線型和「探索」頁同一張圖相同', () => {
  const rows = rows3().slice(0, 2), [ref, dev] = rows, look2 = (l: { name: string; color: string; ref?: boolean; dash?: string; y: ArrayLike<number> }[]) => l.map((q) => [q.name, q.color, !!q.ref, q.dash, Array.from(q.y)]);
  for (const k of KS.filter((v) => v !== 'output')) { const s = cmpSpec(k, rows, ref, CC)!;
    const e = isPos(k) ? posSpec(k as PosKey, { dev: dev.pt!, ref: ref.pt, refName: ref.name, zoom: 'base' }) : elSpec(k as ElKey, { g: { dev: dev.g!, ref: ref.g! }, o: null, p: P, showRef: true, refName: ref.name, vbe: DEFAULT_BIAS.vbe, vce: DEFAULT_BIAS.vce, vcb: 0.4, ic: 1e-3, outMode: 'vbe', norm: false });
    expect(look2(s.series.filter((q) => !q.name.includes('合計'))), k).toEqual(look2(e.series)); expect(s.note, k).toContain(`實線為「GF」，虛線為 ref.「IHP」`); expect(s.note, k).not.toMatch(/目前元件|對照/); }
  expect(cmpSpec('output', rows, ref, CC)!.series.map((q) => [q.name, !!q.ref])).toEqual([['GF', false], ['IHP', true]]);
});
test('比較圖：AC 圖使用自己的 sweep 與 V_CB，DC 圖不受影響', () => {
  const g = [...gummelSweep(P, 1, 0.8, 0.82, 0.02, true)], rows = rows3().map((r) => ({ ...r, gf: g, gc: null })), s = (k: 'ft' | 'beta' | 'cap') => cmpSpec(k, rows, rows[0], { ...CC, vcb: { dc: 0.4, ft: 1, cap: 0.4 } })!;
  expect(s('ft').series[0].y).toEqual(g.map((q) => q.fT / 1e9)); expect(s('ft').title).toContain('V_CB 固定 1.00 V'); expect(s('beta').series[0].y).toEqual(rows3()[0].g!.map((q) => q.beta)); expect(s('beta').title).toContain('0.40 V'); expect(s('cap').series[0].y).toHaveLength(rows3()[0].g!.length);
});
test('比較圖的「選擇項目」：選取的項目套用到每一個元件，ref. 仍是虛線', () => {
  for (const rows of [rows3(), rows3().slice(0, 2)]) { const ref = rows[0], n = rows.length, c = cmpItemsOf('band', rows, ref, CC, {}), id = c.items.find((i) => i.id === 'np|n')!.id;
    expect(c.own.map((q) => q.key)).toEqual(['Ec', 'Ev', 'Efn', 'Efp']); expect(c.items.every((i) => !i.id.includes('對照'))).toBe(true); expect(new Set(c.items.map((i) => i.group)).has(chartName('field'))).toBe(true);
    let gone = ''; const s = cmpSpec('band', rows, ref, CC, { own: ['Ev'], add: [{ id, slot: 0 }] }, (k) => (gone = k))!; expect(s.series).toHaveLength(2 * n); expect(s.y2!.log).toBe(true);
    const r = s.series.filter((q) => q.right); expect(r).toHaveLength(n); expect(r.filter((q) => q.ref)).toHaveLength(1); expect(new Set(r.map((q) => q.y))).toEqual(new Set(rows.map((v) => v.pt!.profile.n)));
    if (n === 2) { expect(new Set(r.map((q) => q.color)).size).toBe(1); r.find((q) => q.ref)!.remove!(); expect(gone).toBe(id); } }
  for (const k of KS) { const c = cmpItemsOf(k, rows3(), rows3()[0], CC, {}); for (const i of c.items) expect(cmpSpec(k, rows3(), rows3()[0], CC, { add: [{ id: i.id, slot: 0 }] }), `${k} ${i.id}`).toBeTruthy(); }
});
test('Ref.：可選清單內外的元件；清單外的一併加入，已滿時不變', () => {
  const s = defaultCmp(), ids = s.body; expect(setRef(s, 'IFX', ids)).toEqual({ ...s, base: 'IFX' }); expect(setRef(s, 'B', ids)).toEqual({ ...s, body: [...ids, 'B'], base: 'B' });
  const full = { ...s, body: ['cur', 'IHP', 'GF', 'IFX', 'A', 'B'] }; expect(setRef(full, 'C', full.body)).toBe(full); const m = { ...s, group: 'model' as const }; expect(setRef(m, 'selfHeat', ['cur', 'selfHeat']).base).toBe('selfHeat'); expect(setRef(m, 'vsat', ['cur', 'selfHeat'])).toBe(m);
});
test('移除或新增項目時，其他項目不換色', () => {
  const ids = ['a', 'b', 'c'], c = colors(ids, new Map()); expect(c).toEqual(CMP_COL.slice(0, 3)); const m = new Map(ids.map((k, i) => [k, c[i]]));
  expect(colors(['b', 'c'], m)).toEqual([c[1], c[2]]); expect(colors(['b', 'c', 'd', 'e'], m)).toEqual([c[1], c[2], c[0], CMP_COL[3]]);
});
test.each(GE_ITEMS.map((g) => g[0]))('Ge profile 選項 %s 收斂', (k) => {
  const p = cmpItems({ ...defaultCmp(), body: [k] }, BASELINES.A, 'A', look)[0].p; expect(solvePoint(p, { vbe: 0.65, vce: 1.65 }).ok).toBe(true);
});
test.each(['IHP', 'GF', 'IFX', 'A', 'B', 'C'] as PresetKey[])('%s：每一項 parameter 與 model 比較在預設 bias 收斂', (n) => {
  const s = defaultCmp(); for (const k of MODEL_KEYS) expect(solvePoint(modelItem(k, PRESETS[n], s.vals).p, DEFAULT_BIAS).ok, k).toBe(true);
});
