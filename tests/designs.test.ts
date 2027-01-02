import { expect, test } from 'vitest';
import { dopingLines, elSpec, POS_CHARTS, posSpec, toCsv, xRange, type ElCtx } from '../src/charts/defs';
import { esc, keyOf, oldKeys } from '../src/charts/plot';
import { checkParams, cleanName, MAX_DESIGNS, MAX_NAME, nameError, parseDesigns } from '../src/content/designs';
import { noGe, PRESETS } from '../src/physics/params';
import { sameDevice, sameExceptGe } from '../src/solver/compare';
import { gummelSweep, solvePoint } from '../src/solver/jobs';
const ok = (id: string, name: string, p: unknown = PRESETS.GF) => ({ id, name, p });
test('所有 preset 都能存成設計，讀回後數值不變', () => {
  for (const p of Object.values(PRESETS)) { const r = parseDesigns(JSON.stringify([ok('a', 'x', p)])); expect(r.bad).toBe(0); expect(r.list[0].p).toEqual(p); }
});
test('壞資料略過並計數，好的資料保留', () => {
  for (const s of ['{', 'null', '{}', '3']) expect(parseDesigns(s)).toEqual({ list: [], bad: 1 }); expect(parseDesigns(null)).toEqual({ list: [], bad: 0 });
  const G = PRESETS.GF, { Wb: _, ...noWb } = G;
  const bad = [null, 5, ok('b', ''), ok('<b>', 'x1'), ok('c', 'x2', noWb), ok('d', 'x3', { ...G, Wb: -5 }), ok('e', 'x4', { ...G, geC: 0.9 }), ok('f', 'x5', { ...G, Ne: '1e19' }), ok('g', 'x6', { ...G, Nc: null }), ok('h', 'x7', { ...G, vsat: 1 }), ok('i', 'x8', { ...G, geShape: 'zig' }), ok('good', 'x9'), ok('j', '好')];
  const r = parseDesigns(JSON.stringify([ok('good', '好'), ...bad])); expect(r.list.map((d) => d.name)).toEqual(['好']); expect(r.bad).toBe(bad.length);
  expect(checkParams({ ...G, Wb: NaN })).toBeNull(); expect(checkParams({ ...G, extra: 1 })).toEqual(G);
});
test('名稱清理、重複與數量上限', () => {
  expect(cleanName('  a\n\tb ')).toBe('a b'); expect(cleanName('x'.repeat(99)).length).toBe(MAX_NAME); const l = [{ id: 'a', name: '我', p: PRESETS.A }];
  expect(nameError(l, '我')).not.toBe(''); expect(nameError(l, '我', 'a')).toBe(''); expect(nameError(l, '')).not.toBe('');
  expect(parseDesigns(JSON.stringify(Array.from({ length: MAX_DESIGNS + 3 }, (_, i) => ok(`k${i}`, `n${i}`)))).list.length).toBe(MAX_DESIGNS);
});
const B = { vbe: 0.7, vce: 1.7 }, A = solvePoint(PRESETS.A, B, true), C = solvePoint(PRESETS.C, B, true), S = solvePoint(noGe(PRESETS.A), B, true), ctx = (ref: typeof A, refName: string) => ({ dev: A, ref, refName, zoom: 'base' as const, zero: true });
test('厚度不同時以 E-B junction 對齊，只平移不改數值；範圍涵蓋兩者', () => {
  const dx = PRESETS.A.We - PRESETS.C.We; expect(dx).not.toBe(0);
  for (const [k] of POS_CHARTS) { const s = posSpec(k, ctx(C, 'Preset C')), refs = s.series.filter((q) => q.ref); expect(s.note).toContain('E-B junction 對齊'); for (const q of refs) { const L = dopingLines(PRESETS.C, C.profile.x), src: ArrayLike<number> = q.name.startsWith('Nd') ? L.nd.x : q.name.startsWith('Na') ? L.na.x : q.x.length === C.profile.x.length ? C.profile.x : C.profile.xm; expect(q.x[0]).toBeCloseTo(src[0] + dx, 9); expect(q.x[q.x.length - 1]).toBeCloseTo(src[src.length - 1] + dx, 9); } }
  const ec = posSpec('band', ctx(C, 'c')).series.find((q) => q.name === 'Ec（c）')!; expect(ec.y).toBe(C.profile.Ec);
  const na = posSpec('dop', ctx(C, 'c')).series.find((q) => q.name === 'Na（c）')!, first = Array.from(na.y).findIndex((v) => v > 0); expect(Math.abs(na.x[first] - PRESETS.A.We)).toBeLessThan(2);
  expect(xRange(PRESETS.IHP, 'base', PRESETS.IFX)[1]).toBeGreaterThan(PRESETS.IHP.We + PRESETS.IFX.Wb); expect(xRange(PRESETS.A, 'all', PRESETS.C)).toEqual([dx, 1500]); expect(xRange(PRESETS.A, 'base', noGe(PRESETS.A))).toEqual(xRange(PRESETS.A, 'base'));
});
test('Doping 不同時對照線要畫；相同結構才顯示「不重複畫」', () => {
  const d = posSpec('dop', ctx(C, 'Preset C')); expect(d.series.filter((q) => q.ref).map((q) => q.name)).toEqual(['Nd（Preset C）', 'Na（Preset C）']); expect(d.note).not.toContain('不重複畫');
  const s = posSpec('dop', ctx(S, 'Si BJT')); expect(s.series.some((q) => q.ref)).toBe(false); expect(s.note).toContain('不重複畫'); expect(s.marks).toBeUndefined(); expect(s.note).not.toContain('對齊');
});
test('更換對照元件時圖例與疊圖的代號不變，舊儲存值可沿用', () => {
  const k = (n: string) => posSpec('np', ctx(C, n)).series.map(keyOf); expect(k('IHP')).toEqual(k('我的設計')); expect(k('IHP')).toContain(oldKeys('n（Si BJT）'));
});
test('電性圖與 CSV 使用所選的對照名稱', () => {
  const g = { dev: [...gummelSweep(PRESETS.A, 1, 0.6, 0.7, 0.05)], ref: [...gummelSweep(PRESETS.C, 1, 0.6, 0.7, 0.05)] }, c: ElCtx = { g, o: null, p: PRESETS.A, showRef: true, refName: 'GlobalFoundries 9HP', vbe: 0.7, vce: 1.7, vcb: 1, ic: 1e-5, outMode: 'vbe', norm: false };
  expect(elSpec('gummel', c).series.map((q) => q.name)).toContain('I_C（GlobalFoundries 9HP）'); const t = toCsv(A, [{ name: 'gummel', vcb: 0.4, ...g }], null, '我的設計', { name: 'GlobalFoundries 9HP', p: PRESETS.GF }); expect(t).toContain('# device: 我的設計'); expect(t).toContain('# reference: GlobalFoundries 9HP');
});
test('解析式只用在除了 Ge 之外相同的元件；名稱放進 HTML 前會轉義', () => {
  const p = PRESETS.A; expect(sameExceptGe(p, noGe(p))).toBe(true); expect(sameExceptGe(p, { ...noGe(p), Ne: 1e19 })).toBe(false); expect(sameDevice(p, { ...p })).toBe(true); expect(sameDevice(p, noGe(p))).toBe(false); expect(esc('<img src="x">&')).not.toMatch(/[<>"]/);
});
