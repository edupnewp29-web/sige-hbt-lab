import { expect, test, describe } from 'vitest';
import { PRESETS, type DeviceParams } from '../src/physics/params';
import { advice, delayOf } from '../src/solver/delay';
import { solvePoint } from '../src/solver/jobs';
const I = PRESETS.IHP, at = (p: DeviceParams, vbe: number, vce = 1.25) => { const r = solvePoint(p, { vbe, vce }), d = delayOf(r)!; expect(r.ok).toBe(true); return { r, d, t: Object.fromEntries(d.zones.map((z) => [z.key, z.tau])) }; };
describe('3D 圖的 delay 分區', () => {
  test('五區相加等於 τ_EC，邊界依序排列且蓋滿元件', () => {
    for (const [k, v] of [['IHP', 0.7], ['IHP', 0.85], ['IHP', 0.95], ['A', 0.8], ['B', 0.85], ['C', 0.8]] as const) {
      const { r, d } = at(PRESETS[k], v, k === 'IHP' ? 1.25 : 1.65); expect(Math.abs(d.total / r.metrics.tauEC - 1)).toBeLessThan(1e-9); expect(d.zones[0].a).toBe(0); expect(d.zones[4].b).toBe(r.profile.x[r.profile.x.length - 1]);
      d.zones.forEach((z, i) => { expect(z.b).toBeGreaterThan(z.a); expect(z.tau).toBeGreaterThanOrEqual(0); if (i) expect(z.a).toBe(d.zones[i - 1].b); });
    }
  });
  test('說明文字的建議方向：實際求解後對應的 delay 確實變短', () => {
    const b = at(I, 0.85); expect(b.d.top.key).toBe('B'); expect(advice(b.d)).toContain('縮短 base width');
    expect(at({ ...I, Wb: I.Wb * 0.8 }, 0.85).t.B).toBeLessThan(b.t.B); expect(at({ ...I, geC: I.geC + 0.04 }, 0.85).t.B).toBeLessThan(b.t.B);
    expect(at({ ...I, Wc: I.Wc * 0.75 }, 0.85).t.BC).toBeLessThan(b.t.BC); expect(at({ ...I, Nc: I.Nc * 2 }, 0.85).t.BC).toBeLessThan(b.t.BC);
    const lo = at(I, 0.7); expect(lo.d.top.key).toBe('EB'); expect(b.t.EB).toBeLessThan(lo.t.EB);
    const hi = at(I, 0.95); expect(advice(hi.d)).toContain('Kirk'); expect(at(I, 0.92).d.total).toBeLessThan(hi.d.total); expect(at({ ...I, Nc: I.Nc * 2 }, 0.95).d.total).toBeLessThan(hi.d.total);
  });
  test('高電流時 C-B depletion region 仍涵蓋有 electric field 的範圍，不會縮成一條線', () => { const { r } = at(I, 0.85); expect(r.profile.depC[1] - r.profile.depC[0]).toBeGreaterThan(I.Wc); });
});
test('Ge 在 base 內有轉折時（IFX），base 邊界仍在兩個 junction 附近，不會在轉折處中斷', () => {
  for (const vbe of [0.7, 0.75, 0.8, 0.85, 0.9]) {
    const r = solvePoint(PRESETS.IFX, { vbe, vce: vbe + 0.4 }, true), g = r.metrics.regional!, je = PRESETS.IFX.We, jc = je + PRESETS.IFX.Wb;
    expect(Math.abs(g.edge[1] - je)).toBeLessThan(1.5); expect(Math.abs(g.edge[2] - jc)).toBeLessThan(1.5); expect(g.tauB).toBeGreaterThan(0.8 * r.metrics.tauB);
    expect((g.tauE + g.tauEB + g.tauB + g.tauBC + g.tauC) / r.metrics.tauEC).toBeCloseTo(1, 1);
  }
});
