import { expect, it } from 'vitest';
import { analyticRatios } from '../src/solver/extract';
import { VALIDATIONS } from '../src/solver/validation';
import { Vt } from '../src/physics/constants';

it('解析倍率在 u→0 連續並趨近 1', () => {
  const z = analyticRatios(0, 0); expect([z.ic, z.va, z.tauB]).toEqual([1, 1, 1]);
  const a = analyticRatios(0.03, 0.03 + 0.99e-3 * Vt), b = analyticRatios(0.03, 0.03 + 1.01e-3 * Vt);
  expect(a.tauB).toBeCloseTo(b.tauB, 4); expect(a.ic).toBeCloseTo(b.ic, 3);
});
for (const v of VALIDATIONS.filter((v) => ['ratio', 'ibsrc', 'kroemer', 'taub', 'kirk'].includes(v.id)))
  it(v.title, () => { for (const c of v.run()) expect(c.pass, `${c.name}: ${c.value} vs ${c.target}`).toBe(true); });
