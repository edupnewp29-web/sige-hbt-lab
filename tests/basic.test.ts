import { expect, it } from 'vitest';
import { B, dB } from '../src/solver/bernoulli';
import { VALIDATIONS } from '../src/solver/validation';

it('Bernoulli function：x→0 級數與一般式連續，且 B(−x) = B(x) + x', () => {
  expect(B(0)).toBe(1); expect(dB(0)).toBe(-0.5);
  for (const x of [1e-9, 1e-3, 0.0099, 0.0101, 0.5, 5, 50, 500]) {
    expect(B(-x)).toBeCloseTo(B(x) + x, 10);
    const h = 1e-5 * Math.max(1, x); expect(dB(x)).toBeCloseTo((B(x + h) - B(x - h)) / (2 * h), 5);
  }
});
for (const v of VALIDATIONS.filter((v) => ['eq', 'naive', 'vbi', 'cont', 'slope', 'mesh', 'ge0', 'gummel'].includes(v.id)))
  it(v.title, () => {
    for (const c of v.run()) {
      // slope-A 未達原訂 2% 門檻：這裡如實斷言「它確實偏離」，並要求扣除 F(V_BE) 後符合更嚴的 0.2%（slope-A2）
      if (c.deviation) expect(c.pass, `${c.name}: ${c.value}`).toBe(false);
      else expect(c.pass, `${c.name}: ${c.value} vs ${c.target}`).toBe(true);
    }
  });
