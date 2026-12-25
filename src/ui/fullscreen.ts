import { h } from './dom';
/** 全螢幕：整頁用瀏覽器 Fullscreen API；單一區塊以 .max 蓋滿視窗，瀏覽器不支援 API（例如 iPhone）時仍可放大 */
const root = document.documentElement, can = () => !!document.fullscreenEnabled && !!root.requestFullscreen;
interface Max { el: HTMLElement; btn: HTMLButtonElement; own: boolean }
let cur: Max | null = null;
const enter = (): Promise<boolean> => (can() ? root.requestFullscreen({ navigationUI: 'hide' }).then(() => true, () => false) : Promise.resolve(false));
const leave = () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); };
const label = (b: HTMLButtonElement, on: boolean) => { b.textContent = on ? '還原' : '放大'; b.setAttribute('aria-pressed', String(on)); };
const notify = () => dispatchEvent(new Event('resize'));

export function restore() {
  if (!cur) return; const { el, btn, own } = cur; cur = null;
  el.classList.remove('max'); document.body.classList.remove('has-max'); label(btn, false); if (own) leave(); notify();
}
/** 放大某一區塊的按鈕；before 在放大前執行（例如展開已收合的面板） */
export function maxButton(el: () => HTMLElement, name: string, before?: () => void): HTMLButtonElement {
  const btn: HTMLButtonElement = h('button', { class: 'mini', title: `全螢幕顯示${name}（Esc 還原）`, 'aria-pressed': 'false', onclick: () => {
    if (cur?.el === el()) return restore();
    restore(); before?.(); const me: Max = { el: el(), btn, own: false }; cur = me; me.el.classList.add('max'); document.body.classList.add('has-max'); label(btn, true); notify();
    if (!document.fullscreenElement) void enter().then((ok) => { if (cur === me) me.own = ok; else if (ok) leave(); });
  } }, '放大');
  return btn;
}
/** 已從主畫面圖示開啟（沒有網址列） */
const installed = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || (navigator as { standalone?: boolean }).standalone === true;
/** 不支援 Fullscreen API 的瀏覽器（主要是 iPhone）：說明如何加入主畫面 */
function howTo() {
  const d = h('dialog', { class: 'howto', 'aria-label': '手機全螢幕' }, h('h2', {}, '這個瀏覽器無法直接全螢幕'), h('p', {}, 'iPhone：加入主畫面後，從圖示開啟就沒有網址列。'),
    h('ol', {}, h('li', {}, '用 Safari 開啟本頁，點「分享」'), h('li', {}, '選「加入主畫面」，再點「加入」'), h('li', {}, '從主畫面的「SiGe HBT」圖示開啟')), h('p', {}, 'Android：請改用 Chrome 開啟本頁，再按「全螢幕」。LINE 等 App 內建的瀏覽器可能不支援。'), h('button', { onclick: () => d.close() }, '知道了')) as HTMLDialogElement;
  d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal();
}
export function pageButton(): HTMLButtonElement {
  const btn: HTMLButtonElement = h('button', { onclick: () => { if (!can()) howTo(); else if (document.fullscreenElement) leave(); else void enter().then((ok) => { if (!ok) howTo(); }); }, class: 'fs' }, '全螢幕');
  btn.hidden = installed();
  document.addEventListener('fullscreenchange', () => { const on = !!document.fullscreenElement; btn.textContent = on ? '離開全螢幕' : '全螢幕'; if (!on) restore(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') restore(); });
  return btn;
}
