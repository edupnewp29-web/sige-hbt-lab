import { expect, test } from 'vitest';
import { GE_MAX, PRESET_A } from '../src/physics/params';
import { Device } from '../src/solver/device';
import { gummelSweep, solvePoint } from '../src/solver/jobs';
const shapes = [['box', GE_MAX, GE_MAX], ['triangular', 0, GE_MAX], ['retrograde', GE_MAX, 0]] as const;
test.each(shapes)('Ge 上限 40%%：%s equilibrium、守恆與整條 Gummel 都收斂', (geShape, geE, geC) => {
  const p = { ...PRESET_A, geShape, geE, geC }, d = new Device(p), eq = d.equilibrium();
  expect(eq.converged).toBe(true); expect(Math.abs(d.currents(eq).ic)).toBeLessThan(1e-18);
  const s = d.solve({ vbe: 0.65, vce: 1.65 }), c = d.currents(s); expect(s.converged).toBe(true); expect(Math.abs(c.kcl / c.ib)).toBeLessThan(1e-6);
  for (const r of gummelSweep(p, 1)) expect(r.ok, `V_BE ${r.vbe}`).toBe(true);
});
test('Ge 由 25% 增到 40%：emitter 側提高使 β 上升，collector 側提高使 V_A 上升', () => {
  const m = (geE: number, geC: number) => solvePoint({ ...PRESET_A, geE, geC }, { vbe: 0.6, vce: 1.6 }).metrics;
  expect(m(0.4, 0.4).beta).toBeGreaterThan(m(0.25, 0.25).beta); expect(m(0, 0.4).va).toBeGreaterThan(m(0, 0.25).va);
});
