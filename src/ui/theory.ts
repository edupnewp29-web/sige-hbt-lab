import katex from 'katex';
import { h, tex } from './dom';
/** 出處的核對程度：ok 已開啟原文核對；sec 經其他文件轉引或只看到書目、摘要；own 本專案推導、設定或教學假設 */
export type Check = 'ok' | 'sec' | 'own';
export interface Src { id: string; text: string; use: string; check: Check; url?: string }
export interface Sec { t: string; p?: string[]; eq?: string[]; /** 公式後的符號說明 */ note?: string[]; ref?: string[] }
export interface Theory { sum: string; flow: string[]; secs: Sec[]; limits: string[]; verify: string[]; srcs: Src[] }
export const CHECK: Record<Check, string> = { ok: '✓ 已開啟原文核對', sec: '△ 轉引，未讀原文', own: '○ 本專案推導或假設' };
/** 文字中以 $...$ 包住的部分轉成行內公式 */
export const line = (t: string): (Node | string)[] => t.split('$').map((s, i) => (i % 2 ? h('span', { html: katex.renderToString(s, { throwOnError: false, strict: false }) }) : s));
export function theoryView(T: Theory, extra: Node[] = []): HTMLElement {
  const n = new Map(T.srcs.map((s, i) => [s.id, i + 1])), p = (t: string, c = '') => h('p', c ? { class: c } : {}, ...line(t)), li = (t: string) => h('li', {}, ...line(t));
  const jump = (id: string) => h('button', { class: 'cite', 'aria-label': `出處 ${n.get(id)}`, onclick: () => { const r = el.querySelector<HTMLElement>(`[data-src="${id}"]`); r?.scrollIntoView({ block: 'center' }); r?.focus({ preventScroll: true }); } }, `[${n.get(id)}]`);
  const el = h('div', { class: 'theory' }, p(T.sum, 'core'), h('h3', {}, '計算流程'), h('ol', {}, ...T.flow.map(li)),
    ...T.secs.flatMap((s, i) => [h('h3', {}, `${i + 1}. ${s.t}`), ...(s.p ?? []).map((t) => p(t)), ...(s.eq ?? []).map(tex), ...(s.note ?? []).map((t) => p(t)), s.ref?.length ? h('p', { class: 'hint' }, '出處：', ...s.ref.map(jump)) : '']),
    h('h3', {}, '假設與不適用範圍'), h('ul', {}, ...T.limits.map(li)), h('h3', {}, '如何確認程式解對了'), h('ul', {}, ...T.verify.map(li)), ...extra,
    h('h3', {}, '出處'), h('p', { class: 'hint' }, `${CHECK.ok}：這次實際打開該頁對過公式。${CHECK.sec}：由其他文件引用，或只看到書目、摘要。${CHECK.own}：沒有直接文獻依據。`),
    h('div', { class: 'scroll' }, h('table', { class: 'left' }, h('thead', {}, h('tr', {}, ...['#', '文獻與位置', '用在哪裡', '核對程度'].map((t) => h('th', {}, t)))), h('tbody', {}, ...T.srcs.map((s, i) => h('tr', { 'data-src': s.id, tabindex: '-1' }, h('td', {}, String(i + 1)), h('td', {}, s.url ? h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.text) : s.text), h('td', {}, ...line(s.use)), h('td', {}, CHECK[s.check])))))));
  return el;
}
