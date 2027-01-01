import { beforeEach, expect, test } from 'vitest';
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } };
const { isShown, resetShown, setShown, tipPos } = await import('../src/charts/plot');
const { CARD_CHARTS, resetCharts } = await import('../src/charts/reset');
const { EL_CHARTS, POS_CHARTS } = await import('../src/charts/defs');
const q = (name: string, off = false) => ({ name, color: '', x: [], y: [], off }), P = (id: string) => [{ id, slot: 0 }];
beforeEach(() => { resetShown(true); mem.clear(); });
test('重設一張圖只清該圖的圖例與疊圖，其他圖與其他儲存值不變；儲存內容同步更新', () => {
  mem.set('hbtlab.designs', '[1]'); setShown('x:band', 'Ec', false); setShown('x:np', 'n', false); setShown('x:band', 'Efn（對照）', true); setShown('x:dop', 'Ge', false); setShown('x:gummel', 'I_B', false); setShown('band', 'Ec', false);
  const picks = { band: P('np|n'), np: P('dop|a'), dop: P('np|n'), gummel: P('beta|β') }, keep = structuredClone(picks), r = resetCharts('band', picks);
  expect(r).toEqual({ dop: keep.dop, gummel: keep.gummel }); expect(picks).toEqual(keep);
  expect(isShown('x:band', q('Ec'))).toBe(true); expect(isShown('x:band', q('Efn（對照）', true))).toBe(false); expect(isShown('x:np', q('n'))).toBe(true);
  expect(isShown('x:dop', q('Ge'))).toBe(false); expect(isShown('x:gummel', q('I_B'))).toBe(false); expect(isShown('band', q('Ec'))).toBe(false);
  expect(JSON.parse(mem.get('hbtlab.series')!)).toEqual({ 'x:dop|Ge': false, 'x:gummel|I_B': false }); expect(mem.get('hbtlab.designs')).toBe('[1]');
});
test('其他頁的圖重設時，不影響探索頁的圖例與疊圖', () => {
  setShown('x:band', 'Ec', false); setShown('band', 'Ec', false); setShown('gummel', 'I_B', false); const picks = { band: P('np|n') };
  expect(resetCharts('pos', picks)).toEqual(picks); expect(isShown('band', q('Ec'))).toBe(true); expect(isShown('x:band', q('Ec'))).toBe(false); expect(isShown('gummel', q('I_B'))).toBe(false);
});
test('探索頁每種圖只屬於一張卡片；其他頁的兩張圖涵蓋全部', () => {
  const a = [...CARD_CHARTS.dop, ...CARD_CHARTS.band, ...CARD_CHARTS.dc, ...CARD_CHARTS.ac]; expect(new Set(a).size).toBe(a.length);
  expect([...a, 'ge'].sort()).toEqual([...POS_CHARTS, ...EL_CHARTS].map((c) => c[0]).sort());
});
test('觸控時數值框不蓋住手指的高度，也不超出左右邊界', () => {
  for (const [w, h, bw, bh] of [[200, 90, 330, 220], [240, 230, 330, 180], [180, 260, 560, 150]]) for (const X of [60, bw / 2 - 5, bw / 2 + 5, bw - 20]) for (const fy of [5, bh / 2 - 1, bh / 2 + 1, bh - 5]) {
    const p = tipPos(X, X > bw / 2, w, h, bw, bh, fy); expect(p.top >= fy + 20 || p.top + h <= fy - 20).toBe(true); expect(p.left).toBeGreaterThanOrEqual(0); expect(p.left + w).toBeLessThanOrEqual(bw);
  }
  expect(tipPos(100, false, 80, 50, 400, 200)).toEqual({ left: 112, top: 14 });
});
