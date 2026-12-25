import katex from 'katex';
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, unknown> = {}, ...kids: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener); else if (k === 'html') e.innerHTML = String(v); else e.setAttribute(k, v === true ? '' : String(v)); }
  e.append(...kids.filter((v): v is Node | string => !!v)); return e;
}
/** 下標記法 X_Y 轉成 <sub>（僅限本專案常用符號），其餘文字以 textContent 處理 */
export function rich(t: string): DocumentFragment {
  const f = document.createDocumentFragment(), re = /(?<![A-Za-z0-9])([A-Zτβf]{1,2}|Δ?E|gm|NF|BV|[ngpr])_((?:BE|CEO|Kirk|tail|tank|min|opt|out|in|knee|pp|PD|pd|be|bi|bx|CE|CB|BC|EC|EB|Kirk|te|tc|th|j|max|sat|[A-ZTEobecnmπμ])(?:,sheet)?)(?![A-Za-z])/g; let i = 0;
  for (const m of t.matchAll(re)) { f.append(t.slice(i, m.index), h('i', {}, m[1]), h('sub', {}, m[2])); i = m.index! + m[0].length; }
  f.append(t.slice(i)); return f;
}
/** 同上，SVG 版：把 <sub> 換成下移的 tspan */
export function richSvg(e: Element, t: string) {
  let off = false; const span = (s: string, a: Record<string, string>) => { const q = document.createElementNS('http://www.w3.org/2000/svg', 'tspan'); q.textContent = s; for (const k in a) q.setAttribute(k, a[k]); e.append(q); };
  for (const n of [...rich(t).childNodes]) { const s = n.textContent ?? ''; if (!s) continue; const back: Record<string, string> = off ? { dy: '-3' } : {}; if (n.nodeName === 'SUB') { span(s, { ...back, dy: '3', 'font-size': '80%' }); off = true; } else { span(s, n.nodeName === 'I' ? { ...back, 'font-style': 'italic' } : back); off = false; } }
}
export const tex = (s: string) => h('div', { class: 'tex', html: katex.renderToString(s, { displayMode: true, throwOnError: false, strict: false }) });
export function chips<T extends string>(list: readonly (readonly [T, string])[], cur: T, on: (v: T) => void, label: string) {
  return h('div', { class: 'chips', role: 'tablist', 'aria-label': label }, ...list.map(([k, n]) => h('button', { role: 'tab', 'aria-selected': k === cur ? 'true' : 'false', class: k === cur ? 'on' : '', onclick: () => on(k) }, rich(n))));
}
export const store = { get: (k: string) => { try { return localStorage.getItem(`hbtlab.${k}`); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(`hbtlab.${k}`, v); } catch { /* 私密瀏覽 */ } } };
/** 工程單位 */
export function eng(v: number, u: string, d = 3): string {
  if (!isFinite(v)) return '—'; if (v === 0) return `0 ${u}`;
  const p: [number, string][] = [[1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f'], [1e-18, 'a']];
  const [s, n] = p.find(([k]) => Math.abs(v) >= k * 0.9995) ?? p[p.length - 1]; return `${+(v / s).toPrecision(d)} ${n}${u}`;
}
