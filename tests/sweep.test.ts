import { expect, test } from 'vitest';
import { PRESETS } from '../src/physics/params';
import { checkSweep, DEFAULT_SWEEP, sweepKind, sweepPlan, vbeGrid, vceGrid } from '../src/physics/sweep';
import { gummelSweep, outputSweep } from '../src/solver/jobs';
test('預設 sweep 與 v1.19.0 的 bias 點逐位元相同', () => {
  expect(vbeGrid()).toEqual(Array.from({ length: 41 }, (_, k) => (k < 10 ? 0.3 + k * 0.04 : 0.7 + (k - 10) * 0.01))); expect(vceGrid()).toEqual(Array.from({ length: 25 }, (_, i) => (i < 13 ? i * 0.05 : 0.6 + (i - 12) * 0.2)));
});
test('自訂範圍的起點、終點正確且遞增', () => {
  for (const [a, b] of [[0.2, 0.75], [0.65, 1], [0.37, 0.93]]) { const g = vbeGrid(a, b); expect(g[0]).toBe(a); expect(g.at(-1)).toBeCloseTo(b, 9); g.slice(1).forEach((v, i) => expect(v).toBeGreaterThan(g[i])); }
  for (const m of [1, 1.8, 3]) expect(vceGrid(m).at(-1)).toBeCloseTo(m, 9);
});
const KEYS = ['IHP', 'GF', 'IFX', 'A', 'B', 'C'] as const;
test.each(KEYS.flatMap((k) => [[k, 0], [k, 2]] as const))('%s：最大 V_BE 範圍、V_CB %s V 全部收斂', (k, vcb) => {
  const p = PRESETS[k], g = [...gummelSweep(p, vcb, undefined, undefined, undefined, true, [0.2, 1])]; expect(g.every((r) => r.ok), `${k} ${vcb}`).toBe(true); expect(g[0].vbe).toBe(0.2);
});
test.each(KEYS)('%s：output curve 的終點與間距依設定', (k) => {
  const p = PRESETS[k]; for (const d of [0.005, 0.03]) { const o = [...outputSweep(p, { vbe: 0.8, vce: 1.25 }, 'vbe', 1, d)]; expect(o).toHaveLength(5); expect(o.map((c) => c.vbe)).toEqual([0.8 - 2 * d, 0.8 - d, 0.8, 0.8 + d, 0.8 + 2 * d].map((v) => expect.closeTo(v, 9))); expect(o.every((c) => c.pts.every((q) => q.ok))).toBe(true); expect(o[0].pts.at(-1)!.vce).toBeCloseTo(1, 9); }
});
test('AC 的 sweep：預設與 Gummel 相同時只算一次；自訂後各自獨立', () => {
  const b = { vbe: 0.85, vce: 1.25 }; expect(sweepPlan(DEFAULT_SWEEP, b)).toEqual({ jobs: [{ range: [0.3, 1], vcb: 0.4 }], at: { dc: 0, ft: 0, cap: 0 } });
  const own = { v0: 0.5, v1: 0.9, vcb: 1 }; expect(sweepPlan({ ...DEFAULT_SWEEP, ft: own, cap: own }, b)).toEqual({ jobs: [{ range: [0.3, 1], vcb: 0.4 }, { range: [0.5, 0.9], vcb: 1 }], at: { dc: 0, ft: 1, cap: 1 } });
  expect(sweepPlan({ ...DEFAULT_SWEEP, cap: { ...own, vcb: null } }, b).at).toEqual({ dc: 0, ft: 0, cap: 1 }); expect(['gummel', 'beta', 'output', 'ibp', 'tj', 'ft', 'fmax', 'tau', 'cap'].map(sweepKind)).toEqual(['dc', 'dc', 'dc', 'dc', 'dc', 'ft', 'ft', 'ft', 'cap']);
});
test('讀回儲存的 sweep；壞值改用預設', () => {
  expect(checkSweep(null)).toEqual(DEFAULT_SWEEP); expect(checkSweep({ v0: 5, v1: 'x', vcb: NaN, vceMax: 1.8, dvbe: 0.02 })).toEqual({ ...DEFAULT_SWEEP, vceMax: 1.8, dvbe: 0.02 }); const s = { v0: 0.4, v1: 0.9, vcb: 0.6, vceMax: 2, dvbe: 0.01 }; expect(checkSweep(JSON.parse(JSON.stringify(s)))).toEqual({ ...s, ft: null, cap: null });
  const t = { ...s, ft: { v0: 0.5, v1: 0.95, vcb: null }, cap: { v0: 0.3, v1: 1, vcb: 1.5 } }; expect(checkSweep(JSON.parse(JSON.stringify(t)))).toEqual(t); expect(checkSweep({ ft: { v0: 9 }, cap: 3 })).toEqual({ ...DEFAULT_SWEEP, ft: { v0: 0.3, v1: 1, vcb: null } });
});
