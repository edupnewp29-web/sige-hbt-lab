import { expect, test } from 'vitest';
import { bodySpec, dopingLines, posSpec, toCsv } from '../src/charts/defs';
import { BORON_ITEMS, cmpItems, defaultCmp, parseCmp, sameBody } from '../src/compare/items';
import { checkParams } from '../src/content/designs';
import { baseDose, basePeak, BORON, boronKey, canonBase, NB_RANGE, reshape, toBoron } from '../src/physics/base';
import { baseDoping, baseEdges, NB_FLOOR } from '../src/physics/material';
import { NB0, PRESETS, type DeviceParams } from '../src/physics/params';
import { Device } from '../src/solver/device';
import { baseSheet, kroemerIc, neutralBase, smallSignal } from '../src/solver/extract';
import { solvePoint } from '../src/solver/jobs';
const KEYS = ['IHP', 'GF', 'IFX', 'A', 'B', 'C'] as const, SHAPES = BORON.map((b) => b[0]), rel = (a: number, b: number) => Math.abs(a / b - 1);
/** 由求解器節點加總的 base 劑量；junction 節點扣除另一側的一半 */
const meshDose = (d: Device) => { let s = 0; for (let i = d.iE; i <= d.iC; i++) s -= d.dop[i] * d.vol[i]; return s + (d.p.Ne * d.h[d.iE - 1]) / 2 + (d.p.Nc * d.h[d.iC]) / 2; };
test('preset 都是原本的 uniform，沒有新增的欄位影響', () => { for (const p of Object.values(PRESETS)) { expect(boronKey(p)).toBe('uniform'); expect(p).toMatchObject(NB0); expect(canonBase(p)).toEqual(p); expect(baseDoping(p, p.We + p.Wb / 3)).toBe(p.NbE); } });
test('形狀定義：peak 在設定的位置，兩側 FWHM 處都是一半', () => {
  for (const k of ['gauss', 'tri', 'trap'] as const) { const p: DeviceParams = { ...PRESETS.A, nbShape: k, nbPk: 1e19, nbPos: 0.4, nbW: 0.5 }, f = (t: number) => baseDoping(p, p.We + t * p.Wb); expect(f(0.4)).toBe(1e19); expect(f(0.15) / 1e19).toBeCloseTo(0.5, 9); expect(f(0.65) / 1e19).toBeCloseTo(0.5, 9); }
  const g: DeviceParams = { ...PRESETS.C, nbShape: 'gauss', nbPk: 1e20, nbPos: 0.5, nbW: 0.25 }; expect(rel(baseDose(g), 1e20 * 0.25 * 300e-7 * Math.sqrt(Math.PI / (4 * Math.LN2)))).toBeLessThan(0.01);
  const t: DeviceParams = { ...g, nbShape: 'tri', nbPk: 1e20, nbW: 0.3 }; expect(rel(baseDose(t), 1e20 * 0.3 * 300e-7)).toBeLessThan(1e-3);
});
test.each(KEYS)('%s：換形狀時總劑量或 peak 保持相同，來回不累積誤差', (k) => {
  const p = PRESETS[k]; for (const a of SHAPES) for (const b of SHAPES) { const q = toBoron(toBoron(p, a, 'dose'), b, 'dose'); expect(boronKey(q)).toBe(b); expect(rel(baseDose(q), baseDose(p)), `${a}→${b}`).toBeLessThan(1e-5); const r = toBoron(p, b, 'peak'); expect(rel(basePeak(r), basePeak(p))).toBeLessThan(1e-6); expect(checkParams(q)).toEqual(q); }
  const g = toBoron(p, 'gauss', 'dose'); expect(rel(baseDose(reshape(g, { nbPos: 0.3, nbW: 0.35 }, 'dose')), baseDose(p))).toBeLessThan(1e-5); expect(toBoron(toBoron(p, 'gauss', 'peak'), 'uniform', 'peak')).toEqual(p);
});
test.each(KEYS)('%s：各形狀收斂、劑量守恆、網格加倍誤差小，I_C 符合使用實際剖面的 Kroemer 積分', (k) => {
  const v = k.length > 1 ? 0.8 : 0.7, B = { vbe: v, vce: v + 0.5 };
  for (const b of SHAPES) {
    const p = toBoron(PRESETS[k], b, 'dose'), r = [1, 2].map((n) => { const d = new Device(p, n), s = d.solve(B); expect(s.converged, b).toBe(true); expect(rel(meshDose(d), baseDose(p)), b).toBeLessThan(1e-3); return { c: d.currents(s), f: smallSignal(d, s).fT, rb: baseSheet(d, s), nb: neutralBase(d, s) }; });
    expect(r[0].nb.ok).toBe(true); if (p.nbShape !== 'log') { expect(rel(r[0].c.ic, r[1].c.ic), b).toBeLessThan(0.01); expect(rel(r[0].f, r[1].f), b).toBeLessThan(0.01); expect(rel(r[0].rb, r[1].rb), b).toBeLessThan(0.01); }
    const q = new Device({ ...p, vsat: false }), s = q.solve({ vbe: 0.6, vce: 1.6 }); expect(rel(q.currents(s).ic, kroemerIc(q, s)), b).toBeLessThan(0.02);
    const e = q.currents(q.equilibrium()); expect(Math.abs(e.ic)).toBeLessThan(1e-20); expect(Math.abs(e.ib)).toBeLessThan(1e-20);
  }
});
test.each(KEYS)('%s：位置與寬度在上下限、低到高 bias 都收斂', (k) => {
  for (const s of ['gauss', 'tri', 'trap'] as const) for (const nbPos of NB_RANGE.pos) for (const nbW of NB_RANGE.w) { const p = reshape(toBoron(PRESETS[k], s, 'dose'), { nbPos, nbW }, 'dose'); for (const vbe of [0, 0.7, 0.9]) expect(solvePoint(p, { vbe, vce: 1.25 }).ok, `${s} ${nbPos} ${nbW} ${vbe}`).toBe(true); }
});
test('內建電場方向：E 側高把 electron 推向 collector，τ_B 較短；E 側低則相反', () => {
  const t = (b: 'graded' | 'retro' | 'uniform') => solvePoint({ ...toBoron(PRESETS.B, b, 'dose'), bgn: false }, { vbe: 0.65, vce: 1.65 }).metrics.tauB; expect(t('graded')).toBeLessThan(t('uniform')); expect(t('retro')).toBeGreaterThan(t('uniform'));
});
test('舊設計沒有 boron 欄位時視為原本的剖面；只有部分欄位或壞值不採用', () => {
  const p = { ...PRESETS.GF, NbE: 5e19, NbC: 2e19 }, { nbShape: _a, nbPk: _b, nbPos: _c, nbW: _d, ...old } = p; expect(checkParams(old)).toEqual(p); expect(checkParams({ ...old, nbShape: 'gauss' })).toBeNull(); expect(checkParams({ ...p, nbShape: 'zig' })).toBeNull(); expect(checkParams({ ...p, nbW: 9 })).toBeNull();
});
test('Doping 圖與 CSV 使用實際剖面', () => {
  const p = toBoron(PRESETS.A, 'gauss', 'dose'), r = solvePoint(p, { vbe: 0.7, vce: 1.2 }), { na } = dopingLines(p, r.profile.x); expect(Math.max(...na.y)).toBe(p.nbPk); expect(na.drops.map((d) => d.y)).toEqual(baseEdges(p)); na.x.forEach((x, i) => expect(na.y[i]).toBe(baseDoping(p, x)));
  expect(Math.max(...Array.from(bodySpec(p, 'base').series[2].y))).toBe(p.nbPk); const s = posSpec('dop', { dev: r, ref: null, refName: '', zoom: 'base' }); expect(s.note).toContain('Boron 為 Gaussian'); expect(s.y![1]).toBeGreaterThanOrEqual(p.nbPk); expect(toCsv(r, null, null, 'x')).toContain('Gaussian, peak');
  expect(baseEdges({ ...p, nbPk: 1e17, nbW: 0.2 })).toEqual([NB_FLOOR, NB_FLOOR]);
});
test('比較頁：六種 boron 形狀只差 boron，劑量相同，可存回', () => {
  const p = PRESETS.IHP, ids = BORON_ITEMS.map((b) => b[0]), it = cmpItems({ ...defaultCmp(), body: ids }, p, 'IHP', () => null); expect(it).toHaveLength(6); expect(sameBody(it[0].p, p)).toBe(true);
  for (const v of it) { expect(rel(baseDose(v.p), baseDose(p))).toBeLessThan(1e-5); expect({ ...v.p, ...NB0, NbE: 0, NbC: 0 }).toEqual({ ...p, NbE: 0, NbC: 0 }); } expect(parseCmp(JSON.stringify({ ...defaultCmp(), body: ids })).body).toEqual(ids);
});
