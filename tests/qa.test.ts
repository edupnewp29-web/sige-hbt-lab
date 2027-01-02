/** 「我的提問」中每個實測結論都要由求解器重現；數字容許 ±6%（四捨五入與網格） */
import { describe, expect, it } from 'vitest';
import { gummelSweep, outputSweep, solvePoint } from '../src/solver/jobs';
import { PRESET_A as A, PRESET_B as B, type DeviceParams } from '../src/physics/params';
const L = { vbe: 0.65, vce: 1.65 }, m = (p: Partial<DeviceParams>, b = L, base = A) => solvePoint({ ...base, ...p }, b).metrics;
const near = (v: number, t: number, tol = 0.06) => expect(Math.abs(v / t - 1), `${v} vs ${t}`).toBeLessThan(tol);
describe('Ge 形狀', () => {
  const si = m({}, L, B), box = m({ geE: 0.15, geC: 0.15 }), tri = m({ geE: 0 }), trap = m({}), inv = m({ geE: 0.15, geC: 0 }), b75 = m({ geE: 0.075, geC: 0.075 });
  it('β', () => { near(si.beta, 48); near(trap.beta, 794); near(tri.beta, 376); near(box.beta, 2862); near(inv.beta, 189); near(b75.beta, 382); });
  it('V_A', () => { near(si.va, 30); near(trap.va, 94); near(tri.va, 182); near(box.va, 29); near(inv.va, 10); near(b75.va, 29); });
  it('τ_B', () => { near(si.tauB, 0.68e-12); near(inv.tauB, 3.3e-12); near(tri.tauB, 0.3e-12); near(b75.tauB, 0.72e-12); });
  it('β·V_A 由出口 Ge 決定', () => { near(tri.beta * tri.va, 6.8e4); near(trap.beta * trap.va, 7.5e4); near(box.beta * box.va, 8.4e4); });
});
it('Boron 梯度與 Ge 位置', () => {
  const a = m({ NbE: 1e19, NbC: 2e18 }), b = m({ NbE: 2e18, NbC: 1e19 }), c = m({ geOffC: -15 }), d = m({ geOffE: 10 });
  near(a.tauB, 0.33e-12); near(a.va, 70); near(b.tauB, 0.41e-12); near(b.va, 86); near(c.va, 8); near(c.tauB, 5.6e-12); near(c.beta, 180); near(d.beta, 467);
});
it('N_C：低電流不影響 I_B；高電流影響 I_C', () => {
  const a = m({ Nc: 1e16 }), b = m({ Nc: 1e18 }); near(a.ib, b.ib, 0.01); near(a.ib, 2.4e-9); near(b.va, 24);
  const H = { vbe: 0.9, vce: 1.9 }, c = m({ vsat: true }, H), d = m({ vsat: true, Nc: 1e18 }, H);
  near(c.ic, 2.43e-3); near(c.beta, 71); near(d.ic, 8.28e-3); near(d.beta, 291); near(c.ib, 34.2e-6); near(d.ib, 28.4e-6); near(c.ibp[1], 0.77e-6); expect(c.ibp[0] / c.ib).toBeGreaterThan(0.96);
  const e = m({ vsat: true, geOffC: 40 }, H); near(c.tauB, 10.1e-12); near(e.tauB, 4.8e-12); expect(e.ic).toBeGreaterThan(c.ic);
});
it('High injection：R_B 下降、β 下降；I_B 不因 modulation 上升', () => { const a = m({}), b = m({}, { vbe: 0.95, vce: 1.95 }); near(a.rbs, 5357); near(b.rbs, 1334); near(b.beta, 51); });
it('Output curve 轉折', () => {
  for (const [n, t] of [[1e16, 0.63], [1e17, 0.91], [1e18, 0.96]]) { const c = [...outputSweep({ ...A, Nc: n, vsat: true }, { vbe: 0.8, vce: 1 }, 'vbe')][2].pts, g = (v: number) => c.find((p) => Math.abs(p.vce - v) < 1e-6)!.ic; near(g(0.15) / g(0.6), t, 0.03); }
});
it('f_T peak 的 capacitance 與 C_te 隨 V_BE 上升', () => {
  const r = [...gummelSweep(A, 1, 0.8, 0.9, 0.01)].reduce((a, b) => (b.fT > a.fT ? b : a)); near(r.fT, 163e9); near(r.cdiff, 64e-15); near(r.cdep, 37e-15); near(r.gm, 0.103);
  const c = [...gummelSweep(A, 1, 0.3, 0.8, 0.1)].map((v) => v.cdep * 1e15); near(c[0], 7.8); near(c[2], 9.5); near(c[4], 13.1); near(c[5], 18.7); for (let i = 1; i < c.length; i++) expect(c[i]).toBeGreaterThan(c[i - 1]);
});
it('N_C 越高，C-B 峰值 electric field 越高', () => {
  for (const [n, t] of [[1e16, 127], [1e17, 286], [1e18, 842]]) { const q = solvePoint({ ...A, Nc: n }, { vbe: 0.65, vce: 2.65 }).profile; let k = 0; q.Ees.forEach((v, i) => { if (q.xm[i] > 125) k = Math.max(k, Math.abs(v)); }); near(k, t); }
});
it('ΔEv 比例只改變 electric field 的分配，不改變 I_C', () => near(m({ evRatio: 0.5 }).ic, m({}).ic, 0.02));
