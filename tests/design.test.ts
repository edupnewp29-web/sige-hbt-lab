import { expect, test } from 'vitest';
import { bodySpec, REGIONS, regions } from '../src/charts/defs';
import { checkParams } from '../src/content/designs';
import { geFraction, junctions } from '../src/physics/material';
import { PRESETS } from '../src/physics/params';
import { solvePoint } from '../src/solver/jobs';
test.each(Object.entries(PRESETS))('%s：設定畫面的 profile 圖與主畫面使用相同的 doping 與分區，只標示所選區域', (_, p) => {
  for (const { key } of REGIONS) {
    const s = bodySpec(p, key), j = junctions(p), nd = s.series[1], f = (q: typeof nd, x: number) => q.y[Array.from(q.x).indexOf(x)];
    expect(s.regions!.filter((r) => r.sel).map((r) => r.tint)).toEqual([REGIONS.find((r) => r.key === key)!.tint]); expect(s.regions!.map((r) => [r.x0, r.x1])).toEqual(regions(p).map((r) => [r.x0, r.x1]));
    expect(f(nd, 0)).toBe(p.Ne); expect(f(nd, j.L)).toBe(p.Nsub); expect(nd.drops).toEqual([{ x: j.je, y: p.Ne }, { x: j.jc, y: p.Nc }]); expect(s.series[2].drops).toEqual([{ x: j.je, y: p.NbE }, { x: j.jc, y: p.NbC }]);
    s.series[0].x.length && expect(Array.from(s.series[0].y)).toEqual(Array.from(s.series[0].x, (x) => geFraction(p, x) * 100));
  }
});
test.each(Object.entries(PRESETS))('%s：新開放的 Emitter、Subcollector 厚度在上下限都收斂，也能存成設計', (k, p) => {
  for (const d of [{ We: 10 }, { We: 500 }, { Wsub: 10 }, { Wsub: 500 }]) { const q = { ...p, ...d }; expect(checkParams(q)).toEqual(q); for (const vbe of [0.6, 0.8, 0.9]) expect(solvePoint(q, { vbe, vce: 1.25 }).ok, `${k} ${JSON.stringify(d)} ${vbe}`).toBe(true); }
});
