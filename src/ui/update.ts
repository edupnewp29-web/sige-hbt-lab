import { VERSION } from '../content/version';
import { afterUpdate, EVERY_MS, Updater, type Info, type Kv } from '../update/check';
import { h } from './dom';
const kv = (s: () => Storage): Kv => ({
  get: (k) => { try { return s().getItem(`hbtlab.${k}`); } catch { return null; } },
  set: (k, v) => { try { s().setItem(`hbtlab.${k}`, v); return true; } catch { return false; } },
  del: (k) => { try { s().removeItem(`hbtlab.${k}`); } catch { /* 不可用 */ } },
});
const local = kv(() => localStorage), session = kv(() => sessionStorage);
const get = async (u: string, cache: RequestCache) => { const r = await fetch(u, { cache, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(String(r.status)); return r; };
/** 更新後載入的第一件事：取回暫存的畫面狀態，並去掉網址上的版本參數 */
export function resume() {
  const r = afterUpdate(VERSION, session); if (/[?&]v=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash); return r;
}
/** 新版提示：badge 放在頁首，按過「稍後」仍可由此更新 */
export function updateNotice(snapshot: () => string, res: ReturnType<typeof resume>): HTMLElement {
  const badge = h('button', { class: 'mini upd-b' }), box = h('div', { class: 'upd', role: 'status', 'aria-live': 'polite' }); badge.hidden = true; box.hidden = true; document.body.append(box);
  const hide = () => { box.hidden = true; }, show = (t: string, sub: string, ...b: HTMLElement[]) => { box.replaceChildren(h('div', {}, h('b', {}, t), sub && h('span', {}, sub)), h('div', { class: 'upd-a' }, ...b)); box.hidden = false; };
  const btn = (t: string, on: () => void, cls = '') => h('button', { class: cls, onclick: on }, t), close = () => btn('關閉', hide);
  const env = {
    version: VERSION, now: () => Date.now(), local, session, fetchText: async (u: string) => (await get(u, 'no-store')).text(),
    // GitHub Pages 的頁面可快取 10 分鐘：先更新「./」的快取，下次從主畫面圖示開啟才不會又是舊版
    warm: async (a: string[]) => { await Promise.all(a.map(async (u) => (await get(u, 'default')).arrayBuffer())); await get('./', 'reload').then((r) => r.text()).catch(() => ''); },
    // 換一個網址才會略過快取；也適用沒有重新整理鈕的主畫面模式
    go: (v: string) => location.replace(`${location.pathname}?v=${v}&t=${Date.now()}${location.hash}`),
  };
  const run = async (force = false) => {
    show('正在載入新版…', ''); const r = await up.apply(snapshot(), force);
    if (r === 'publishing') show('新版還在發布，請稍後再試。', '通常需要幾分鐘，目前可以繼續使用。', close());
    else if (r === 'offline') show('無法連線，請確認網路後再試。', '', btn('再試一次', () => void run(), 'on'), close());
    else if (r === 'nosave') show('這個瀏覽器無法暫存目前的參數。', '更新後未儲存的參數與 bias 會回到預設。', btn('仍要更新', () => void run(true), 'on'), btn('先不更新', hide));
  };
  const ask = (i: Info) => show(`有新版 v${i.v}（${i.date}）`, '更新後會保留目前的元件參數、bias 與圖表設定。', btn('立即更新', () => void run(), 'on'), btn('稍後', () => { up.later(); hide(); }));
  const up = new Updater(env, (i, popup) => { badge.textContent = `有新版 v${i.v}`; badge.hidden = false; badge.onclick = () => ask(i); if (popup && box.hidden) ask(i); });
  if (res) { if (res.ok) { show(`已更新為 v${VERSION}`, '', close()); const n = box.firstChild; setTimeout(() => { if (box.firstChild === n) hide(); }, 6000); } else show('新版還在發布，請稍後再試。', `目前仍是 v${VERSION}，可以繼續使用。`, close()); }
  if (location.protocol.startsWith('http')) {
    const go = () => { if (!document.hidden) void up.check(); };
    go(); setInterval(go, EVERY_MS); document.addEventListener('visibilitychange', go); addEventListener('pageshow', go); addEventListener('online', go);
  }
  return badge;
}
