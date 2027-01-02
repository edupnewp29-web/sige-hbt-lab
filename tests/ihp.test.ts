import { expect, test } from 'vitest';
import { DEFAULT_BIAS, DEFAULT_PRESET, PRESETS, PRESET_A, PRESET_IHP } from '../src/physics/params';
import { Device } from '../src/solver/device';
import { gummelSweep, outputSweep, solvePoint } from '../src/solver/jobs';
test('預設元件為 IHP，且在預設 bias 收斂', () => { expect(PRESETS[DEFAULT_PRESET]).toBe(PRESET_IHP); expect(solvePoint(PRESET_IHP, DEFAULT_BIAS).ok).toBe(true); });
test('IHP：Gummel 與 output curve 全部收斂', () => {
  for (const r of gummelSweep(PRESET_IHP, 0.4)) expect(r.ok, `V_BE ${r.vbe}`).toBe(true);
  for (const m of ['vbe', 'ib'] as const) for (const c of outputSweep(PRESET_IHP, DEFAULT_BIAS, m)) for (const q of c.pts) expect(q.ok, `${m} ${c.label} V_CE ${q.vce}`).toBe(true);
});
test.each([['IHP', PRESET_IHP], ['A＋vsat', { ...PRESET_A, vsat: true }]] as const)('%s：開啟 velocity saturation 後 mesh 加倍仍 < 1%%（低、高電流）', (_n, p) => {
  for (const b of [{ vbe: 0.7, vce: 1.25 }, { vbe: 0.85, vce: 1.25 }]) { const [x, y] = [1, 2].map((k) => { const d = new Device(p, k), s = d.solve(b); expect(s.converged).toBe(true); return d.currents(s); }); expect(Math.abs(x.ic / y.ic - 1)).toBeLessThan(0.01); expect(Math.abs(x.ib / y.ib - 1)).toBeLessThan(0.01); }
});
