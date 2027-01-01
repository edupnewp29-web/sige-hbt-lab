import { expect, test } from 'vitest';
import { PRESETS, PRESET_A, PRESET_B, DEFAULT_BIAS, noGe } from '../src/physics/params';
import { fTat, fTpeak } from '../src/solver/compare';
import { vsatRatio } from '../src/solver/extract';
import { gummelSweep, outputSweep, solvePoint } from '../src/solver/jobs';
// 每個 preset 各自一項：合在一起約 4.6 秒，電腦忙碌時會超過 5 秒時限
test.each(Object.entries(PRESETS))('介面 preset %s 預設開啟 velocity saturation，且 Gummel 與 output 全部收斂', (k, p) => {
  expect(p.vsat, k).toBe(true);
  for (const r of gummelSweep(p, 0.4)) expect(r.ok, `${k} V_BE ${r.vbe}`).toBe(true);
  for (const c of outputSweep(p, { vbe: 0.75, vce: 1.25 }, 'vbe')) for (const q of c.pts) expect(q.ok, `${k} ${c.label} ${q.vce}`).toBe(true);
});
test('關閉 velocity saturation 的警告只在高電流出現', () => {
  const f = (vbe: number) => vsatRatio(solvePoint(PRESET_A, { vbe, vce: 1.5 }).metrics.ic, PRESET_A.Nc);
  expect(f(0.65)).toBeLessThan(0.01); expect(f(0.95)).toBeGreaterThan(0.3);
});
test('f_T 比較：相同 I_C 與 peak f_T 由 sweep 取得', () => {
  const a = [...gummelSweep(PRESETS.IHP, 0.4)], b = [...gummelSweep(noGe(PRESETS.IHP), 0.4)], ic = solvePoint(PRESETS.IHP, DEFAULT_BIAS).metrics.ic;
  const direct = solvePoint(PRESETS.IHP, DEFAULT_BIAS).metrics.fT; expect(Math.abs(fTat(a, ic) / direct - 1)).toBeLessThan(0.01);
  expect(fTat(b, ic)).toBeGreaterThan(0); expect(fTat(a, 1e3)).toBeNaN(); expect(fTpeak(a).fT).toBeGreaterThanOrEqual(fTat(a, ic)); expect(PRESET_B.vsat).toBe(false);
});
