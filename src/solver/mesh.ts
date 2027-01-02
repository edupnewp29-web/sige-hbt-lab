import type { DeviceParams } from '../physics/params';
import { baseKnots, geKnots, junctions } from '../physics/material';

export interface Mesh { x: Float64Array; iBase: number }
/** 在 junction、Ge ramp、contact 附近加密的非均勻網格（nm）。refine=2 時每格對半切。 */
export function buildMesh(p: DeviceParams, refine = 1, x0Base?: number): Mesh {
  const { je, jc, sub, L } = junctions(p);
  // base contact 放在 boron peak，避免落在耗盡的低濃度區
  const nb = p.nbShape !== 'log', mid = x0Base ?? (nb ? je + p.nbPos * p.Wb : (je + jc) / 2);
  // [位置, 最小間距, 網格成長率]
  const foc: [number, number, number][] = [
    [0, 0.8, 0.12], [je, 0.12, 0.07], [jc, 0.3, 0.07], [sub, 1, 0.1], [L, 2, 0.15],
  ];
  const fixed = [0, je, mid, jc, sub, L];
  if (p.geE > 0 || p.geC > 0) for (const [k] of geKnots(p)) { foc.push([k, 0.25, 0.08]); fixed.push(k); }
  if (nb) for (const k of baseKnots(p)) { foc.push([k, Math.min(0.25, (p.nbW * p.Wb) / 40), 0.08]); if (k !== mid) fixed.push(k); }
  const hb = nb ? Math.min(Math.max(0.6, p.Wb / 80), (p.nbW * p.Wb) / 25) : Math.max(0.6, p.Wb / 80);
  const hmax = (x: number) => (x > je && x < jc ? hb : Math.max(4, L / 120));
  const h = (x: number) => { let m = hmax(x); for (const [c, h0, g] of foc) m = Math.min(m, h0 + g * Math.abs(x - c)); return m; };
  const pts = [...new Set(fixed)].sort((a, b) => a - b).filter((v, i, a) => i === 0 || v - a[i - 1] > 0.05);
  const xs: number[] = [pts[0]];
  for (let s = 0; s < pts.length - 1; s++) {
    const a = pts[s], b = pts[s + 1], seg: number[] = [];
    let x = a;
    while (x < b) { const d = h(Math.min(b, x + 0.5 * h(x))); x += d; seg.push(x); }
    const f = (b - a) / (x - a);
    for (const v of seg) xs.push(a + (v - a) * f);
    xs[xs.length - 1] = b;
  }
  let out = xs;
  for (let r = refine; r > 1; r >>= 1) {
    const n: number[] = [];
    for (let i = 0; i < out.length - 1; i++) n.push(out[i], 0.5 * (out[i] + out[i + 1]));
    n.push(out[out.length - 1]); out = n;
  }
  const x = Float64Array.from(out);
  let iBase = 0;
  for (let i = 1; i < x.length; i++) if (Math.abs(x[i] - mid) < Math.abs(x[iBase] - mid)) iBase = i;
  return { x, iBase };
}
