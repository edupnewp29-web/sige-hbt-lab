import { expect, test } from 'vitest';
import { cmpEl, cmpPos, cmpRange, CMP_COL, colors, EL, posList, type CmpRow } from '../src/compare/charts';
import { BODY_KEYS, cmpItems, defaultCmp, fromRef, GE_ITEMS, MAX_CMP, MODEL_KEYS, modelItem, parseCmp, sameBody } from '../src/compare/items';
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
test('比較圖：曲線以 E-B junction 對齊，一項一個圖例，資料與求解結果相同', () => {
  const it = cmpItems(defaultCmp(), P, 'IHP', look), rows: CmpRow[] = it.map((v, i) => ({ ...v, color: CMP_COL[i], pt: solvePoint(v.p, DEFAULT_BIAS, true), g: [...gummelSweep(v.p, 0.4, 0.8, 0.86, 0.02, true)], o: [...outputSweep(v.p, DEFAULT_BIAS, 'vbe', 3, undefined, true)][0] }));
  for (const [k] of posList('body')) { const s = cmpPos(k, rows, rows[0], false); expect(s.series.filter((q) => q.name).map((q) => q.name)).toEqual(['IHP', 'GF', 'IFX']); expect(new Set(s.series.map((q) => q.color)).size).toBe(3); }
  const b = cmpPos('band', rows, rows[0], false); expect(b.series[2].y).toBe(rows[1].pt!.profile.Ec); expect(b.series[2].x[0]).toBe(-PRESETS.GF.We);
  for (const [k] of EL) expect(cmpEl(k, rows, 0.85, 0.4).series.filter((q) => q.name)).toHaveLength(3);
  expect(posList('model').map((c) => c[0])).toEqual(['band', 'np', 'field']);
  expect(cmpRange([P, PRESETS.C], false).cut).toBe(true); expect(cmpRange([P, PRESETS.C], true)).toEqual({ x: [-300, 300 + 1000 + PRESETS.C.Wsub], cut: false });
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
