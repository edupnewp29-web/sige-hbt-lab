import { expect, test } from 'vitest';
import { dopingLines, posSpec, toCsv } from '../src/charts/defs';
import { geKnots, junctions, netDoping } from '../src/physics/material';
import { PRESETS, type PresetKey } from '../src/physics/params';
import { solvePoint } from '../src/solver/jobs';
const KEYS = Object.keys(PRESETS) as PresetKey[], B = { vbe: 0.75, vce: 1.15 }, pts = Object.fromEntries(KEYS.map((k) => [k, solvePoint(PRESETS[k], B, true)])) as Record<PresetKey, ReturnType<typeof solvePoint>>;
/** 由 v1.13.0（4b83366）求得：I_C、I_B、f_T、V_A。改畫法不可影響計算 */
const GOLD: Record<PresetKey, number[]> = {
  IHP: [0.0008984855964456092, 1.7198478847231432e-7, 137040223821.05894, 18.526658288640565], GF: [0.0001403214423481313, 1.1808292314699534e-7, 27766272098.98363, 303.85253992685097],
  IFX: [0.00020782467341858617, 1.6860835356166072e-7, 49316573102.32595, 177.9206550232069], A: [0.0000590548000612557, 1.0875824981516328e-7, 18898588198.556423, 41.05688885658782],
  B: [0.000003784684691825662, 1.060555315037789e-7, 1653355315.233581, 11.376430868941707], C: [0.000005738608451913852, 6.166924189980847e-8, 4473380939.757585, 15.170736864613282],
};
test.each(KEYS)('%s：doping 線在 junction 兩側等於設定值，n、p 到達同一個 x，且沒有平均值', (k) => {
  const p = PRESETS[k], { je, jc, sub } = junctions(p), { nd, na } = dopingLines(p, pts[k].profile.x), at = (d: typeof nd, x: number) => d.y.filter((v, i) => d.x[i] === x && isFinite(v));
  expect(at(nd, je)).toEqual([netDoping(p, je - 1e-6)]); expect(at(na, je)[0]).toBeCloseTo(-netDoping(p, je + 1e-9), -12); expect(at(na, jc)[0] / p.NbC).toBeCloseTo(1, 9); expect(at(nd, jc)).toEqual([p.Nc]); expect(at(nd, sub)).toEqual([p.Nc, p.Nsub]);
  expect(nd.y.filter(isFinite).every((v) => [p.Ne, p.Nc, p.Nsub].includes(v))).toBe(true); expect(na.y.every((v) => v >= Math.min(p.NbE, p.NbC) * (1 - 1e-9))).toBe(true);
  for (const d of [nd, na]) expect(d.drops.map((q) => q.x)).toEqual([je, jc]);
});
test('漸變 base 的線沿設定的 log-linear 分布', () => {
  const p = { ...PRESETS.A, NbE: 1e19, NbC: 2e18 }, { na } = dopingLines(p, solvePoint(p, B).profile.x); na.x.slice(1, -1).forEach((x, i) => expect(na.y[i + 1]).toBeCloseTo(-netDoping(p, x), -6)); expect(na.y[0]).toBeCloseTo(1e19, -6); expect(na.y.at(-1)! / 2e18).toBeCloseTo(1, 9);
});
test('對照元件用同一種畫法並平移；Ge 終點與圖說符合參數', () => {
  const s = posSpec('dop', { dev: pts.A, ref: pts.C, refName: 'C', zoom: 'base' }), na = s.series.find((q) => q.name === 'Na（C）')!, dx = PRESETS.A.We - PRESETS.C.We;
  expect(na.drops!.map((q) => q.x)).toEqual([PRESETS.C.We + dx, PRESETS.C.We + PRESETS.C.Wb + dx]); expect(na.x[0]).toBe(PRESETS.A.We);
  for (const k of ['IHP', 'GF', 'IFX', 'A'] as const) {
    const p = PRESETS[k], t = posSpec('dop', { dev: pts[k], ref: null, refName: '', zoom: 'base' }), ge = t.series[0], end = geKnots(p)[3][0]; expect(end - junctions(p).jc).toBeCloseTo(p.geOffC + p.geRamp, 9); expect(t.note).toContain(`延伸進 collector ${p.geOffC + p.geRamp} nm`); expect(t.note).toContain('abrupt junction');
    Array.from(ge.x).forEach((x, i) => { if (x >= end) expect(ge.y[i]).toBe(0); }); expect(Math.max(...Array.from(ge.y)) / 100).toBeCloseTo(Math.max(p.geE, p.geC), 6);
  }
  expect(posSpec('dop', { dev: pts.B, ref: null, refName: '', zoom: 'base' }).note).not.toContain('延伸進');
});
test('CSV 註明 junction node 為平均值並列出設定值', () => { const t = toCsv(pts.IHP, null, null, 'IHP'); expect(t).toContain('control-volume average'); expect(t).toContain('x = 100, 109, 125 nm'); expect(t).toContain('20000000000000000000 | -64000000000000000000 to'); });
test.each(KEYS)('%s：求解結果與 v1.13.0 相同', (k) => { const m = pts[k].metrics; [m.ic, m.ib, m.fT, m.va].forEach((v, i) => expect(Math.abs(v / GOLD[k][i] - 1)).toBeLessThan(1e-6)); });
