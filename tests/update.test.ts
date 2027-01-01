import { expect, test } from 'vitest';
import { afterUpdate, APP_ID, newer, pageAssets, pageVersion, parseInfo, SNOOZE_MS, Updater, type Env, type Info, type Kv } from '../src/update/check';
import { merge, oneOf, parse, within } from '../src/update/keep';
const kv = (ok = true): Kv & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, get: (k) => m.get(k) ?? null, set: (k, v) => { if (ok) m.set(k, v); return ok; }, del: (k) => { m.delete(k); } }; };
const info = (v: string) => JSON.stringify({ app: APP_ID, v, date: '2027-01-02' }), page = (v: string) => `<meta name="app-version" content="${v}"><script type="module" src="./assets/index-a.js"></script><link rel="stylesheet" href="./assets/index-b.css">`;
function setup(o: { online?: string; html?: string; fail?: boolean; asset?: boolean; save?: boolean } = {}) {
  const s = { t: 1e9, online: o.online ?? '1.10.0', html: o.html ?? page('1.10.0'), fail: !!o.fail, calls: [] as string[], gone: [] as string[], shown: [] as [string, boolean][], local: kv(), session: kv(o.save ?? true) };
  const e: Env = { version: '1.9.0', now: () => s.t, local: s.local, session: s.session, go: (v) => s.gone.push(v), warm: () => (o.asset === false ? Promise.reject(new Error('404')) : Promise.resolve()), fetchText: async (u) => { s.calls.push(u); if (s.fail) throw new Error('offline'); return u.startsWith('./version.json') ? (s.online.startsWith('1') ? info(s.online) : s.online) : s.html; } };
  return { s, e, u: new Updater(e, (i: Info, p) => s.shown.push([i.v, p])) };
}
test('版本逐段以數字比較；格式不合不算較新', () => {
  expect(newer('1.10.0', '1.9.0')).toBe(true); expect(newer('1.9.0', '1.10.0')).toBe(false); expect(newer('2.0.0', '1.99.99')).toBe(true); expect(newer('1.9.1', '1.9.0')).toBe(true); expect(newer('1.9.0', '1.9.0')).toBe(false);
  for (const v of ['', '1.10', 'v1.10.0', '1.10.0-beta', '<b>']) expect(newer(v, '1.9.0')).toBe(false);
});
test('版本資訊必須是本站的格式；其他內容（例如 404 頁面）一律略過', () => {
  expect(parseInfo(info('1.10.0'))).toEqual({ v: '1.10.0', date: '2027-01-02' }); for (const t of ['', '<!doctype html>', 'null', '{}', '{"app":"other","v":"9.0.0","date":"2027-01-02"}', `{"app":"${APP_ID}","v":"9","date":"2027-01-02"}`]) expect(parseInfo(t)).toBeNull();
  expect(pageVersion(page('1.10.0'))).toBe('1.10.0'); expect(pageVersion('<html>')).toBe(''); expect(pageAssets(page('1.10.0'))).toEqual(['./assets/index-a.js', './assets/index-b.css']);
});
test('同版與較舊不提示，較新才提示；檢查時網址每次不同', async () => {
  for (const v of ['1.9.0', '1.8.5']) { const { s, u } = setup({ online: v }); await u.check(); expect(s.shown).toEqual([]); }
  const { s, u } = setup(); await u.check(); s.t += 61e3; await u.check(); expect(s.shown).toEqual([['1.10.0', true], ['1.10.0', true]]); expect(new Set(s.calls).size).toBe(2); expect(s.gone).toEqual([]);
});
test('一分鐘內不重複檢查', async () => { const { s, u } = setup(); await u.check(); s.t += 59e3; await u.check(); expect(s.calls.length).toBe(1); });
test('稍後：同一版 24 小時內不再跳出，重新開啟也一樣；更新的版本仍會跳出', async () => {
  const { s, e, u } = setup(); await u.check(); u.later(); s.t += 2 * 3600e3; await u.check(); expect(s.shown.at(-1)).toEqual(['1.10.0', false]);
  const again = new Updater(e, (i, p) => s.shown.push([i.v, p])); await again.check(); expect(s.shown.at(-1)).toEqual(['1.10.0', false]);
  s.t += 61e3; s.online = '1.11.0'; await u.check(); expect(s.shown.at(-1)).toEqual(['1.11.0', true]); s.online = '1.10.0'; s.t += SNOOZE_MS; await u.check(); expect(s.shown.at(-1)).toEqual(['1.10.0', true]);
});
test('離線或內容不對時安靜略過，恢復連線後可立即再檢查', async () => {
  const { s, u } = setup({ fail: true }); await u.check(); expect(s.shown).toEqual([]); s.fail = false; await u.check(); expect(s.shown).toEqual([['1.10.0', true]]);
  const x = setup({ online: '<html>404</html>' }); await x.u.check(); expect(x.s.shown).toEqual([]);
});
test('更新：線上頁面是新版才暫存並載入一次，載入後只還原一次', async () => {
  const { s, u } = setup(); await u.check(); expect(await u.apply('{"a":1}')).toBe('reloading'); expect(await u.apply('{}')).toBe('busy'); expect(s.gone).toEqual(['1.10.0']);
  expect(afterUpdate('1.10.0', s.session)).toEqual({ ok: true, snap: '{"a":1}' }); expect(afterUpdate('1.10.0', s.session)).toBeNull();
});
test('載入後仍是舊版：回報尚未發布、保留暫存狀態，不會自動再載入', async () => {
  const { s, e, u } = setup(); await u.check(); await u.apply('{"a":1}'); expect(afterUpdate('1.9.0', s.session)).toEqual({ ok: false, snap: '{"a":1}' });
  const re = new Updater(e, (i, p) => s.shown.push([i.v, p])); await re.check(); expect(afterUpdate('1.9.0', s.session)).toBeNull(); expect(s.gone.length).toBe(1);
});
test('頁面或資源還沒發布、離線、無法暫存時都不載入，之後可再試', async () => {
  for (const [o, r] of [[{ html: page('1.9.0') }, 'publishing'], [{ html: '<html>' }, 'publishing'], [{ asset: false }, 'publishing'], [{ fail: true }, 'offline'], [{ save: false }, 'nosave']] as const) { const { s, u } = setup(o); expect(await u.apply('{}')).toBe(r); expect(s.gone).toEqual([]); expect(s.session.m.size).toBe(0); expect(await u.apply('{}')).toBe(r); }
  const { s, u } = setup({ save: false }); expect(await u.apply('{}', true)).toBe('reloading'); expect(s.gone).toEqual(['1.10.0']);
});
test('還原狀態時只採用型別相同的欄位，多餘或缺少的欄位維持預設', () => {
  expect(merge({ a: 1, b: NaN, c: { d: 'x', e: true } }, { a: 2, b: null, c: { d: 3, e: false }, z: 1 })).toEqual({ a: 2, b: NaN, c: { d: 'x', e: false } }); expect(merge({ a: 1 }, null)).toEqual({ a: 1 }); expect(merge({ a: 1 }, [5])).toEqual({ a: 1 });
  expect(oneOf('q', ['a', 'b'], 'a')).toBe('a'); expect(within(5, 0, 1, 0.5)).toBe(0.5); expect(within('1', 0, 1, 0.5)).toBe(0.5); expect(parse('[1]')).toBeNull(); expect(parse('{')).toBeNull(); expect(parse(null)).toBeNull();
});
