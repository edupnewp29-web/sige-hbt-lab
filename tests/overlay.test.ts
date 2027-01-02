import { expect, test } from 'vitest';
import { canPick, catalog, compose, EL_CHARTS, elSpec, POS_CHARTS, posSpec, type ElCtx } from '../src/charts/defs';
import { PRESETS } from '../src/physics/params';
import { gummelSweep, solvePoint } from '../src/solver/jobs';
const P = PRESETS.IHP, dev = solvePoint(P, { vbe: 0.85, vce: 1.25 }, true), pc = { dev, ref: null, refName: 'Si BJT', zoom: 'base' as const, zero: true }, none = () => {};
const pos = (key: string) => catalog(POS_CHARTS.filter((c) => c[0] !== key).map(([k, title]) => ({ key: k, title, spec: posSpec(k, pc) })));
test('Band diagram 疊 n 與 Ge：不同單位放右軸，資料原樣不變；第三種單位不能加', () => {
  const base = posSpec('band', pc), items = pos('band'), n = items.find((i) => i.id === 'np|n')!, ge = items.find((i) => i.chart === 'ge')!, dop = items.find((i) => i.chart === 'dop')!;
  const picks = [{ id: n.id, slot: 0 }]; expect(canPick(base, picks, items, dop)).toBe(true); expect(canPick(base, picks, items, ge)).toBe(false);
  const s = compose(base, [...picks, { id: ge.id, slot: 1 }], items, none), add = s.series.slice(base.series.length);
  expect(add.length).toBe(1); expect(add[0].right).toBe(true); expect(s.y2!.log).toBe(true); expect([...add[0].y as ArrayLike<number> & Iterable<number>]).toEqual([...dev.profile.n]); expect(compose(base, [], items, none)).toBe(base);
});
test('同單位的項目留在左軸：n 疊進 Doping 圖', () => {
  const base = posSpec('dop', pc), items = pos('dop'), s = compose(base, [{ id: 'np|n', slot: 0 }], items, none); expect(s.series.at(-1)!.right).toBe(false); expect(s.y).toBeUndefined(); expect(s.y2).toEqual(base.y2);
});
test('電性圖換成目前圖的橫軸：β 疊進 Gummel 時 x 為 V_BE，且等於 I_C／I_B', () => {
  const g = { dev: [...gummelSweep(P, 0.4, 0.7, 0.8, 0.05)], ref: [] }, c: ElCtx = { g, o: null, p: P, showRef: false, refName: '', vbe: 0.8, vce: 1.2, vcb: 0.4, ic: 1e-3, outMode: 'vbe', norm: false };
  const base = elSpec('gummel', c), items = catalog(EL_CHARTS.filter((v) => v[0] !== 'output' && v[0] !== 'gummel').map(([k, title]) => ({ key: k, title, spec: elSpec(k, { ...c, axis: 'vbe' }) }))), q = compose(base, [{ id: 'beta|β', slot: 0 }], items, none).series.at(-1)!;
  g.dev.forEach((r, i) => { expect(q.x[i]).toBe(r.vbe); expect(q.y[i]).toBeCloseTo(r.ic / r.ib, 6); }); expect(items.every((i) => i.list.every((s) => s.x[0] === g.dev[0].vbe))).toBe(true);
});
