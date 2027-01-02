import { expect, test } from 'vitest';
import { NOT_ADDED, SOURCES } from '../src/content/foundries';
import { BASELINES, DEFAULT_BIAS, INDUSTRY, PRESETS, type DeviceParams } from '../src/physics/params';
import { Device } from '../src/solver/device';
import { outputSweep, solvePoint } from '../src/solver/jobs';
const NEW = [['GF', PRESETS.GF], ['IFX', PRESETS.IFX]] as const;
test('原有 preset 的數值沒有改變', () => {
  const pick = (p: DeviceParams) => [p.Ne, p.We, p.NbE, p.NbC, p.Wb, p.Nc, p.Wc, p.Nsub, p.Wsub, p.geE, p.geC, p.geRamp, p.geOffE, p.geOffC];
  expect(pick(BASELINES.IHP)).toEqual([2e19, 100, 6.4e19, 6.4e19, 9, 1e18, 16, 1.3e19, 80, 0.22, 0.28, 4, 2, 1]);
  expect(pick(BASELINES.A)).toEqual([5e19, 100, 5e18, 5e18, 40, 1e17, 300, 1e19, 100, 0.05, 0.15, 5, 0, 0]);
  expect(pick(BASELINES.B)).toEqual([5e19, 100, 5e18, 5e18, 40, 1e17, 300, 1e19, 100, 0, 0, 5, 0, 0]);
  expect(pick(BASELINES.C)).toEqual([1e19, 300, 1e17, 1e17, 300, 1e16, 1000, 1e19, 100, 0, 0, 5, 0, 0]);
});
test.each(NEW)('%s：預設 bias 與 output curve 全部收斂', (_k, p) => {
  expect(solvePoint(p, DEFAULT_BIAS).ok).toBe(true);
  for (const m of ['vbe', 'ib'] as const) for (const c of outputSweep(p, DEFAULT_BIAS, m)) for (const q of c.pts) expect(q.ok, `${m} ${c.label} V_CE ${q.vce}`).toBe(true);
});
test.each(NEW)('%s：mesh 加倍 I_C、I_B 變化 < 1%%（低、高電流）', (_k, p) => {
  for (const b of [{ vbe: 0.7, vce: 1.25 }, { vbe: 0.85, vce: 1.25 }]) { const [x, y] = [1, 2].map((k) => { const d = new Device(p, k), s = d.solve(b); expect(s.converged).toBe(true); return d.currents(s); }); expect(Math.abs(x.ic / y.ic - 1)).toBeLessThan(0.01); expect(Math.abs(x.ib / y.ib - 1)).toBeLessThan(0.01); }
});
test('出處表的採用值與 preset 一致，且每列都有性質與來源', () => {
  for (const k of INDUSTRY) {
    const p = PRESETS[k], v = (n: string) => SOURCES[k].rows.find((r) => r[0].startsWith(n))![1], num = (s: string) => parseFloat(s);
    expect(num(v('Base width'))).toBe(p.Wb); expect(num(v('Base doping'))).toBe(p.NbE); expect(num(v('Emitter doping'))).toBe(p.Ne);
    expect(v('Collector')).toMatch(new RegExp(`、${p.Wc} nm$`)); expect(num(v('Collector'))).toBe(p.Nc); expect(num(v('Subcollector'))).toBe(p.Nsub); expect(v('Subcollector')).toMatch(new RegExp(`、${p.Wsub} nm$`));
    expect(v('Ge profile').startsWith(`${+(p.geE * 100).toFixed(1)}% → ${+(p.geC * 100).toFixed(1)}%`)).toBe(true); expect(v('Ge profile')).toContain(`邊緣 ${p.geRamp} nm`);
    for (const r of SOURCES[k].rows) { expect(['文獻', '讀圖換算', '推估']).toContain(r[2]); expect(r[3].length).toBeGreaterThan(5); }
    expect(SOURCES[k].spec.some((r) => r[0].includes('BV_CEO'))).toBe(true); expect(SOURCES[k].note).toContain('不是');
  }
  for (const r of NOT_ADDED) expect(r.every((t) => t.length > 0)).toBe(true);
});
