import { describe, expect, it } from 'vitest';
import { Device } from '../src/solver/device';
import { gummelSweep, outputSweep, solvePoint } from '../src/solver/jobs';
import { PRESET_A, PRESET_B, PRESET_C } from '../src/physics/params';
import { criticalGe, geFraction, strainCheck } from '../src/physics/material';

describe('元件物理趨勢（由求解自然出現）', () => {
  it('Early effect、base doping 取捨', () => {
    const lo = solvePoint({ ...PRESET_B, NbE: 1e18, NbC: 1e18 }, { vbe: 0.65, vce: 1.65 }).metrics, hi = solvePoint(PRESET_B, { vbe: 0.65, vce: 1.65 }).metrics;
    expect(hi.beta).toBeLessThan(lo.beta); expect(hi.rbs).toBeLessThan(lo.rbs); expect(hi.va).toBeGreaterThan(lo.va);
  });
  it('高電流時 β 與 f_T 下降（Kirk／high-level injection）', () => {
    const r = [...gummelSweep(PRESET_A, 1, 0.6, 1, 0.04)], b = r.map((v) => v.beta), f = r.map((v) => v.fT);
    expect(b.at(-1)!).toBeLessThan(0.2 * Math.max(...b)); expect(f.at(-1)!).toBeLessThan(0.2 * Math.max(...f));
  });
  it('output curve：固定 I_B 時電流對 I_B 單調', () => {
    const c = [...outputSweep(PRESET_A, { vbe: 0.7, vce: 1 }, 'ib')];
    expect(c.length).toBe(5); for (const k of c) expect(k.pts.every((p) => p.ok)).toBe(true);
    for (let i = 1; i < 5; i++) expect(c[i].pts.at(-1)!.ic).toBeGreaterThan(c[i - 1].pts.at(-1)!.ic);
  });
});
describe('未收斂與極端值', () => {
  it('滑桿極端 bias 皆收斂（三個 preset）', () => {
    for (const p of [PRESET_A, PRESET_B, PRESET_C]) for (const b of [{ vbe: 0, vce: 0 }, { vbe: 1, vce: 0 }, { vbe: 0, vce: 3 }, { vbe: 1, vce: 3 }]) expect(solvePoint(p, b).ok).toBe(true);
  });
  it('無法收斂時必須回報 converged = false', () => {
    const d = new Device(PRESET_A), s = d.equilibrium(); s.psi.fill(NaN);
    expect(d.newton(s, 5).converged).toBe(false);
  });
});
describe('Ge profile 與 critical thickness', () => {
  it('trapezoidal profile 取值', () => { expect(geFraction(PRESET_A, 100)).toBeCloseTo(0.05); expect(geFraction(PRESET_A, 140)).toBeCloseTo(0.15); expect(geFraction(PRESET_A, 50)).toBe(0); });
  it('越厚容許的 Ge 越低；有 Si cap 較穩定；極端設定要警告', () => {
    expect(criticalGe(100, 0)).toBeLessThan(criticalGe(30, 0)); expect(criticalGe(50, 100)).toBeGreaterThan(criticalGe(50, 0));
    expect(strainCheck({ ...PRESET_A, geE: 0.25, geC: 0.25, Wb: 200 }).level).toBe('relax');
  });
});
