import { expect, test } from 'vitest';
import { PRESET_A } from '../src/physics/params';
import { Device, type State } from '../src/solver/device';
// base punch-through 後的 S 形 I–V：同一偏壓有兩個都滿足守恆的穩態解；折返點須由備援路徑解出
const p = { ...PRESET_A, Ne: 4.6e19, NbE: 8.3e17, NbC: 6.5e17, Nc: 4.1e18, Wb: 57, geE: 0.145, geC: 0.07, tau: 4.5e-8, vsat: true };
test('S 形 I–V：上掃與下掃得到兩個守恆解，折返點仍收斂', () => {
  const d = new Device(p); let s: State = d.equilibrium(); const up = new Map<number, number>();
  for (let k = 86; k <= 100; k += 2) { s = d.solve({ vbe: k / 100, vce: k / 100 + 2 }, s); expect(s.converged).toBe(true); up.set(k, d.currents(s).ic); }
  for (let k = 98; k >= 90; k -= 2) s = d.solve({ vbe: k / 100, vce: k / 100 + 2 }, s);
  const c = d.currents(s); expect(s.converged).toBe(true); expect(Math.abs(c.kcl / c.ic)).toBeLessThan(1e-10); expect(c.ic / up.get(90)!).toBeGreaterThan(2);
});
test('極端參數、最高 bias V_BE 1 V、V_CE 3 V 收斂', () => { const d = new Device(p), s = d.solve({ vbe: 1, vce: 3 }); expect(s.converged).toBe(true); expect(s.altPath).toBe(true); });
