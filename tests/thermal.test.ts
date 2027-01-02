import { expect, test } from 'vitest';
import { DEFAULT_BIAS, PRESETS, PRESET_IHP, type DeviceParams } from '../src/physics/params';
import { ni0, niAt, vsatScale } from '../src/physics/constants';
import { gummelSweep, outputSweep, solvePoint } from '../src/solver/jobs';
import { VALIDATIONS } from '../src/solver/validation';
const H: DeviceParams = { ...PRESET_IHP, selfHeat: true };
test('300 K 時溫度模型還原為原值；ni 隨溫度上升、vsat 下降', () => { expect(niAt(300)).toBe(ni0); expect(vsatScale(300)).toBe(1); expect(niAt(400) / ni0).toBeGreaterThan(100); expect(vsatScale(400)).toBeLessThan(1); });
test('所有 preset 預設關閉 self-heating', () => { for (const p of Object.values(PRESETS)) expect(p.selfHeat).toBe(false); });
test.each(VALIDATIONS.find((v) => v.id === 'thermal')!.run().map((c) => [c.name, c] as const))('%s', (_n, c) => { expect(c.pass, `${c.value} vs ${c.target}`).toBe(true); });
test('固定 I_B：SiGe 在 self-heating 下出現負斜率，關閉時沒有', () => {
  const f = (p: DeviceParams) => { const c = [...outputSweep(p, DEFAULT_BIAS, 'ib')]; for (const q of c.flatMap((v) => v.pts)) expect(q.ok).toBe(true); const g = (v: number) => c[2].pts.find((q) => Math.abs(q.vce - v) < 1e-6)!.ic; return g(3) / g(1); };
  expect(f(H)).toBeLessThan(0.85); expect(f(PRESET_IHP)).toBeGreaterThan(1);
});
test('固定 V_BE：thermal runaway 的點標為 runaway，不當成收斂', () => {
  const r = solvePoint(H, { vbe: 0.85, vce: 2.5 }); expect(r.ok).toBe(false); expect(r.runaway).toBe(true); expect(r.status).toContain('Thermal runaway');
  const g = [...gummelSweep(H, 0.4)], k = g.findIndex((q) => q.runaway); expect(k).toBeGreaterThan(0); for (const [i, q] of g.entries()) { expect(q.ok).toBe(i < k); if (i && q.ok) expect(q.tj).toBeGreaterThanOrEqual(g[i - 1].tj - 1e-3); }
});
