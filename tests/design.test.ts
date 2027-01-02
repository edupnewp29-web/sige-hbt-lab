import { expect, test } from 'vitest';
import { bodySpec, paramPts, REGIONS, regions } from '../src/charts/defs';
import { checkParams } from '../src/content/designs';
import { baseDoping, geFraction, junctions } from '../src/physics/material';
import { PRESETS, type DeviceParams } from '../src/physics/params';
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
const MOVES: [string, 'base' | 'emitter' | 'collector' | 'sub', Partial<DeviceParams>[]][] = [['We', 'emitter', [{ We: 10 }, { We: 500 }]], ['Ne', 'emitter', [{ Ne: 1e18 }, { Ne: 2e20 }]], ['Wb', 'base', [{ Wb: 5 }, { Wb: 300 }]], ['NbE', 'base', [{ NbE: 1e16 }, { NbE: 3e20 }]], ['NbC', 'base', [{ NbC: 1e16 }, { NbC: 3e20 }]],
  ...(['gauss', 'tri', 'trap'] as const).flatMap((nbShape): [string, 'base', Partial<DeviceParams>[]][] => [['nbPk', 'base', [{ nbShape, nbPk: 1e18 }, { nbShape, nbPk: 3e20 }]], ['nbPos', 'base', [{ nbShape, nbPos: 0.1 }, { nbShape, nbPos: 0.9 }]], ['nbW', 'base', [{ nbShape, nbW: 0.2 }, { nbShape, nbW: 0.9 }, { nbShape, nbW: 2 }]]]),
  ['geE', 'base', [{ geE: 0 }, { geE: 0.4 }]], ['geC', 'base', [{ geC: 0 }, { geC: 0.4 }]], ['geOffE', 'base', [{ geOffE: -20 }, { geOffE: 4 }]], ['geOffC', 'base', [{ geOffC: -4 }, { geOffC: 80 }]], ['geRamp', 'base', [{ geRamp: 1 }, { geRamp: 30 }]],
  ['Wc', 'collector', [{ Wc: 10 }, { Wc: 1000 }]], ['Nc', 'collector', [{ Nc: 1e15 }, { Nc: 5e18 }]], ['Wsub', 'sub', [{ Wsub: 10 }, { Wsub: 500 }]], ['Nsub', 'sub', [{ Nsub: 1e18 }, { Nsub: 5e19 }]]];
test.each(MOVES)('拖動 %s：profile 圖與參數一致，標示點落在曲線上，調整前的線仍是原本的元件', (key, sel, ds) => {
  const prev = PRESETS.IHP; for (const d of ds) { const p = { ...prev, ...d }, s = bodySpec(p, sel, { prev, key }), j = junctions(p), [ge, nd, na, o1, o2, oGe] = s.series, dx = p.We - prev.We;
    for (let i = 0; i < na.x.length; i++) expect(na.y[i]).toBe(baseDoping(p, na.x[i])); expect(Array.from(ge.x, (x) => geFraction(p, x) * 100)).toEqual(Array.from(ge.y)); expect([nd.y[0], nd.y[4], nd.y[7]]).toEqual([p.Ne, p.Nc, p.Nsub]); expect(nd.x[7]).toBe(j.L);
    const pts = paramPts(p, key); expect(pts.length).toBeGreaterThan(0); expect(s.pts).toEqual(pts); for (const q of pts) { expect(q.x).toBeGreaterThanOrEqual(s.x![0]); expect(q.x).toBeLessThanOrEqual(s.x![1]); }
    for (const q of pts) { const near = (v: number, w: number) => Math.abs(v / w - 1) < 1e-9; expect(q.right ? Math.abs(geFraction(p, q.x) * 100 - q.y) < 1e-9 : [p.Ne, p.Nc, p.Nsub, p.NbE, p.NbC].includes(q.y) || near(baseDoping(p, q.x), q.y), `${key} ${q.x}`).toBe(true); }
    expect(o1.name).toBe('調整前'); expect(o1.x[1]).toBe(j.je); expect([o1.y[0], o1.y[4]]).toEqual([prev.Ne, prev.Nc]); expect(Array.from(o2.y).every((v) => v === prev.NbE)).toBe(true); expect(Array.from(oGe.x, (x) => geFraction(prev, x - dx) * 100)).toEqual(Array.from(oGe.y));
    for (const q of [nd, na, o1, o2]) for (const y of Array.from(q.y)) if (isFinite(y)) { expect(y).toBeGreaterThanOrEqual(s.y![0]); expect(y).toBeLessThanOrEqual(s.y![1]); } }
});
