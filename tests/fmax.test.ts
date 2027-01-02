import { expect, test } from 'vitest';
import { GEO, highFreq, rbIntrinsic, solveFor } from '../src/circuit/fromSolver';
import { visible, type Series } from '../src/charts/plot';
import { PRESETS } from '../src/physics/params';
import { Device } from '../src/solver/device';
import { gummelSweep, solvePoint } from '../src/solver/jobs';
const P = PRESETS.IHP, B = { vbe: 0.85, vce: 1.25 };
test('intrinsic f_max 符合手算 √(f_T／8π·r_b·C_μ)（f_T 含 C_μ），誤差 5% 以內', () => {
  const i = solveFor(P, B), A = GEO.we * GEO.le * GEO.n, ft = i.gm / (2 * Math.PI * (i.cpi + i.cmu)), hand = Math.sqrt(ft / (8 * Math.PI * rbIntrinsic(i.rbs, GEO) * i.cmu * A));
  const h = solvePoint(P, B, true).hf!; expect(Math.abs(h.fmaxI / hand - 1)).toBeLessThan(0.05); expect(h.fmax).toBeLessThan(h.fmaxI);
});
test('Sweep 與單點的 f_max 一致，且不改變原本的 sweep 結果', () => {
  const a = [...gummelSweep(P, 0.4, 0.83, 0.85, 0.01, true)].at(-1)!, b = [...gummelSweep(P, 0.4, 0.83, 0.85, 0.01)].at(-1)!, h = solvePoint(P, B, true).hf!;
  expect(Math.abs(a.hf!.fmax / h.fmax - 1)).toBeLessThan(1e-3); expect(b.hf).toBeUndefined(); expect(a.fT).toBe(b.fT); expect(a.ic).toBe(b.ic);
});
test('r_bx 或 C_BCx 加倍時 f_max 下降', () => {
  const d = new Device(P), s = d.solve(B), f = (g: Partial<typeof GEO>) => highFreq(d, s, false, { ...GEO, ...g }).fmax, f0 = f({});
  expect(f({ rbx: GEO.rbx * 2 })).toBeLessThan(0.9 * f0); expect(f({ ccbx: GEO.ccbx * 2 })).toBeLessThan(0.97 * f0);
});
test('0 V energy band 為 thermal equilibrium：與直接求解 V_BE = V_CE = 0 相同，且中性區 E_F 位置符合 doping', () => {
  const e = solvePoint(P, B, true).eq!, z = solvePoint(P, { vbe: 0, vce: 0 }), q = z.profile; expect(z.ok).toBe(true);
  expect(Math.max(...e.Ec.map((v, i) => Math.abs(v - q.Ec[i])))).toBeLessThan(1e-4); expect(Math.max(...q.Efn.map(Math.abs), ...q.Efp.map(Math.abs))).toBeLessThan(1e-6);
  // Substrate 為 n-type 中性區：n = Nd，且 Ec − Ev 等於偏壓下同位置的 bandgap
  const i = e.x.length - 2; expect(Math.abs(q.n[i] / q.dop[i] - 1)).toBeLessThan(1e-3); const r = solvePoint(P, B).profile; expect(Math.abs(e.Ec[i] - e.Ev[i] - (r.Ec[i] - r.Ev[i]))).toBeLessThan(1e-9);
});
test('圖例隱藏：沒有名稱的系列跟隨前一個有名稱的系列', () => {
  const l = ['a', '', 'b', ''].map((name) => ({ name, color: '', x: [], y: [] })) as Series[];
  expect(visible(l, (q) => q.name !== 'a')).toEqual(l.slice(2)); expect(visible(l, () => false)).toEqual([]);
});
