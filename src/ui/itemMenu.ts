import { canPick, MAX_PICK, type Item, type Pick } from '../charts/defs';
import type { Spec } from '../charts/plot';
import { h, rich } from './dom';
export interface MenuCtx { base: Spec; items: Item[]; picks: Pick[]; own: { key: string; name: string; on: boolean }[]; pick: (id: string, on: boolean) => void; setOwn: (key: string, on: boolean) => void; clear: [string, () => void] | null; close: () => void }
export const menuBox = () => h('div', { class: 'pick', role: 'dialog', 'aria-label': '選擇項目' });
/** 加入或移除一個疊加項目；新項目取第一個沒用到的顏色位置，已滿時回傳 null */
export function togglePick(l: Pick[], items: Item[], id: string, on: boolean): Pick[] | null {
  l = l.filter((p) => p.id !== id); if (!on) return l; l = l.filter((p) => items.some((i) => i.id === p.id)); if (l.length >= MAX_PICK) return null; let slot = 0; while (l.some((p) => p.slot === slot)) slot++; return [...l, { id, slot }];
}
/** 「選擇項目」選單的內容；探索頁與比較頁共用 */
export function drawItemMenu(menu: HTMLElement, c: MenuCtx) {
  const top = menu.scrollTop, foc = (document.activeElement as HTMLElement | null)?.dataset?.pick, l = c.picks.filter((p) => c.items.some((i) => i.id === p.id));
  const row = (key: string, name: string, on: boolean, dis: boolean, set: (v: boolean) => void) => { const i = h('input', { type: 'checkbox', 'data-pick': key, onchange: (e: Event) => set((e.target as HTMLInputElement).checked) }); i.checked = on; i.disabled = dis; return h('label', { class: dis ? 'dis' : '' }, i, h('span', {}, rich(name))); };
  const full = l.length >= MAX_PICK, groups = [...new Set(c.items.map((i) => i.group))];
  menu.replaceChildren(h('header', {}, h('b', {}, '選擇要畫的項目'), c.clear ? h('button', { class: 'mini', onclick: c.clear[1] }, c.clear[0]) : '', h('button', { class: 'mini', 'aria-label': '關閉選單', onclick: c.close }, '完成')),
    ...groups.map((t) => h('fieldset', {}, h('legend', {}, '疊加：', rich(t)), ...c.items.filter((i) => i.group === t).map((i) => { const on = l.some((p) => p.id === i.id); return row(i.id, i.name, on, !on && (full || !canPick(c.base, l, c.items, i)), (v) => c.pick(i.id, v)); }))),
    c.own.length ? h('fieldset', {}, h('legend', {}, '這張圖原有的項目'), ...c.own.map((q) => row(`own|${q.key}`, q.name, q.on, false, (v) => c.setOwn(q.key, v)))) : '',
    h('p', { class: 'hint' }, c.items.length ? `單位不同的項目畫在右軸。一張圖最多兩種單位、疊加 ${MAX_PICK} 項；灰色項目需先取消其他單位的項目。` : 'Output curve 的橫軸是 V_CE，不能與其他圖疊加。'));
  menu.scrollTop = top; if (foc) [...menu.querySelectorAll('input')].find((x) => x.dataset.pick === foc)?.focus({ preventScroll: true });
}
