import katex from 'katex';
import { h, tex } from './dom';
/** 出處的核對程度：ok 已開啟原文核對；sec 經其他文件轉引或只看到書目、摘要；own 本專案推導、設定或教學假設 */
export type Check = 'ok' | 'sec' | 'own';
export interface Src { id: string; text: string; use: string; check: Check; url?: string }
export interface Sec { t: string; p?: string[]; eq?: string[]; tab?: { head: string[]; rows: string[][] }; /** 公式後的符號說明 */ note?: string[]; ref?: string[] }
export interface Theory { sum: string; flow: string[]; secs: Sec[]; /** 數值方法（詳細） */ num: Sec[]; limits: string[]; verify: string[]; srcs: Src[] }
export const CHECK: Record<Check, string> = { ok: '✓ 已開啟原文核對', sec: '△ 轉引，未讀原文', own: '○ 本專案推導或假設' };
/** 文字中以 $...$ 包住的部分轉成行內公式 */
export const line = (t: string): (Node | string)[] => t.split('$').map((s, i) => (i % 2 ? h('span', { html: katex.renderToString(s, { throwOnError: false, strict: false }) }) : s));
export function theoryView(T: Theory, extra: Node[] = []): HTMLElement {
  const n = new Map(T.srcs.map((s, i) => [s.id, i + 1])), p = (t: string, c = '') => h('p', c ? { class: c } : {}, ...line(t)), li = (t: string) => h('li', {}, ...line(t));
  const jump = (id: string) => h('button', { class: 'cite', 'aria-label': `出處 ${n.get(id)}`, onclick: () => { const r = el.querySelector<HTMLElement>(`[data-src="${id}"]`); r?.scrollIntoView({ block: 'center' }); r?.focus({ preventScroll: true }); } }, `[${n.get(id)}]`);
  const table = (t: { head: string[]; rows: string[][] }) => h('div', { class: 'scroll' }, h('table', { class: 'left plain' }, h('thead', {}, h('tr', {}, ...t.head.map((x) => h('th', {}, x)))), h('tbody', {}, ...t.rows.map((r) => h('tr', {}, ...r.map((x) => h('td', {}, ...line(x))))))));
  const secs = (l: Sec[], pre: string) => l.flatMap((s, i) => [h('h3', {}, `${pre}${i + 1}. ${s.t}`), ...(s.p ?? []).map((t) => p(t)), ...(s.eq ?? []).map(tex), s.tab ? table(s.tab) : '', ...(s.note ?? []).map((t) => p(t)), s.ref?.length ? h('p', { class: 'hint' }, '出處：', ...s.ref.map(jump)) : '']);
  const go = (id: string, t: string) => h('button', { onclick: () => el.querySelector(`[data-go="${id}"]`)?.scrollIntoView({ block: 'start' }) }, t);
  const el = h('div', { class: 'theory' }, p(T.sum, 'core'), h('div', { class: 'jump' }, go('phys', '方程式與原理'), go('num', '數值方法'), go('lim', '限制'), go('ver', '驗證'), go('src', '出處')), h('h3', { 'data-go': 'phys' }, '計算流程'), h('ol', {}, ...T.flow.map(li)),
    ...secs(T.secs, ''), h('h2', { 'data-go': 'num' }, '數值方法：程式怎麼把方程式算出來'), ...secs(T.num, 'N'),
    h('h3', { 'data-go': 'lim' }, '假設與不適用範圍'), h('ul', {}, ...T.limits.map(li)), h('h3', { 'data-go': 'ver' }, '如何確認程式解對了'), h('ul', {}, ...T.verify.map(li)), ...extra,
    h('h3', { 'data-go': 'src' }, '出處'), h('p', { class: 'hint' }, `${CHECK.ok}：這次實際打開該頁對過公式。${CHECK.sec}：由其他文件引用，或只看到書目、摘要。${CHECK.own}：沒有直接文獻依據。`),
    h('div', { class: 'scroll' }, h('table', { class: 'left' }, h('thead', {}, h('tr', {}, ...['#', '文獻與位置', '用在哪裡', '核對程度'].map((t) => h('th', {}, t)))), h('tbody', {}, ...T.srcs.map((s, i) => h('tr', { 'data-src': s.id, tabindex: '-1' }, h('td', {}, String(i + 1)), h('td', {}, s.url ? h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.text) : s.text), h('td', {}, ...line(s.use)), h('td', {}, CHECK[s.check])))))));
  return el;
}
