/** 輕量 SVG 線圖：單一 y 軸、log/linear、hover crosshair + tooltip、外部游標同步、表格檢視 */
import { rich, richSvg, store } from '../ui/dom';
/** 圖例的顯示狀態：鍵為「圖 id|系列名」。id 以 x: 開頭（探索頁）者寫入 localStorage */
const shown = new Map<string, boolean>(); try { for (const [k, v] of Object.entries(JSON.parse(oldKeys(store.get('series') ?? '{}')))) shown.set(k, !!v); } catch { /* 格式錯誤時用預設 */ }
const save = () => store.set('series', JSON.stringify(Object.fromEntries([...shown].filter(([k]) => k.startsWith('x:')))));
/** 恢復預設顯示項目；all = false 時保留探索頁的選擇 */
export function resetShown(all: boolean) { for (const k of [...shown.keys()]) if (all || !k.startsWith('x:')) shown.delete(k); save(); }
/** 對照系列的固定代號：更換對照元件時，圖例開關與疊圖選擇維持不變 */
export const refKey = (name: string) => `${name}（對照）`;
export const keyOf = (q: Series) => q.key ?? q.name;
/** v1.13.0 以前以「Si BJT」命名的儲存值 */
export function oldKeys(s: string) { return s.replaceAll('（Si BJT）', '（對照）'); }
/** 元件名稱可由使用者輸入，放進 innerHTML 前先轉義 */
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export const isShown = (id: string, q: Series) => shown.get(`${id}|${keyOf(q)}`) ?? !q.off;
export function setShown(id: string, name: string, v: boolean) { shown.set(`${id}|${name}`, v); save(); }
/** 更新版本前後保留全部圖例狀態（含只在本次有效的其他頁） */
export const dumpShown = () => Object.fromEntries(shown);
export function loadShown(o: unknown) { if (!o || typeof o !== 'object') return; shown.clear(); for (const [k, v] of Object.entries(o)) if (typeof v === 'boolean') shown.set(k, v); save(); }
/** 只恢復指定圖 id 的預設顯示項目 */
export function clearShown(ids: string[]) { for (const k of [...shown.keys()]) if (ids.includes(k.slice(0, k.indexOf('|')))) shown.delete(k); save(); }
/** 依圖例狀態篩選；沒有名稱的系列跟隨前一個有名稱的系列 */
export function visible(l: Series[], on: (q: Series) => boolean): Series[] { let keep = true; return l.filter((q) => { if (q.name) keep = on(q); return keep; }); }
export interface Series { name: string; /** 數值框與表格用的名稱；沒有時用 name */ tip?: string; /** 固定代號；沒有時用 name */ key?: string; color: string; x: ArrayLike<number>; y: ArrayLike<number>; ref?: boolean; width?: number; label?: string; dots?: boolean; dash?: string; /** 畫在右軸（y2）；fill 為由 0 起的半透明色塊 */ right?: boolean; fill?: boolean; /** 由該點垂直畫到軸底；只是畫法，不進表格與游標 */ drops?: { x: number; y: number }[]; /** 預設隱藏，可由圖例打開 */ off?: boolean; /** 淡色 */ dim?: boolean; /** 由其他圖疊加進來：點圖例即移除 */ remove?: () => void }
export interface Spec {
  title: string; xLabel: string; yLabel: string; xlog?: boolean; ylog?: boolean;
  x?: [number, number]; y?: [number, number]; /** 右軸；沒有 range 時依資料縮放 */ y2?: { label: string; range?: [number, number]; color: string; log?: boolean; minDecades?: number }; series: Series[];
  regions?: { x0: number; x1: number; label: string; tint?: string; /** 以外框標示 */ sel?: boolean }[];
  marks?: { x: number; y?: number; label: string }[]; /** 以圓圈標出的點 */ pts?: { x: number; y: number; right?: boolean }[]; note?: string; height?: number;
  fx?: (v: number) => string; fy?: (v: number) => string; positional?: boolean; minDecades?: number;
}
const NS = 'http://www.w3.org/2000/svg';
export const fmt = (v: number, d = 3): string => {
  if (!isFinite(v)) return '—'; if (v === 0) return '0';
  const a = Math.abs(v); return a >= 1e5 || a < 1e-2 ? v.toExponential(d - 1).replace('e+', 'e') : String(+v.toPrecision(d));
};
const sup = (n: number) => String(n).split('').map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c] ?? '⁻').join('');
function ticks(a: number, b: number, n: number): number[] {
  const s = (b - a) / n, m = 10 ** Math.floor(Math.log10(s)), k = [1, 2, 2.5, 5, 10].find((v) => v * m >= s)! * m, r: number[] = [];
  for (let v = Math.ceil(a / k - 1e-9) * k; v <= b + 1e-9 * k; v += k) r.push(Math.abs(v) < k * 1e-9 ? 0 : v);
  return r;
}
export class Plot {
  readonly el = document.createElement('figure');
  private body = document.createElement('div'); private tip = document.createElement('div'); private head = document.createElement('figcaption'); private legend = document.createElement('div'); private foot = document.createElement('div');
  private svg: SVGSVGElement | null = null; private cross: SVGLineElement | null = null; private dots: SVGGElement | null = null;
  private spec: Spec | null = null; private id = ''; private static n = 0; private uid = `p${Plot.n++}`; private vis: Series[] = []; private table = false; private msg = '';
  private g = { l: 58, r: 14, t: 10, b: 38, w: 400, h: 230 }; private sx = (v: number) => v; private sy = (v: number) => v; private sy2 = (v: number) => v; private ix = (v: number) => v;
  private ro: ResizeObserver;
  /** fit：桌機時高度填滿所在的卡片 */
  /** 由圖例切換後通知 */ onLegend: (() => void) | null = null;
  /** 標題列的附加按鈕 */ tool: HTMLElement | null = null;
  constructor(private onHover?: (x: number | null) => void, private fit = false) {
    this.el.className = 'plot'; this.body.className = 'plot-body'; this.tip.className = 'plot-tip'; this.legend.className = 'plot-legend'; this.foot.className = 'plot-note';
    this.tip.hidden = true;
    this.el.append(this.head, this.legend, this.body, this.foot, this.tip);
    let w0 = 0, h0 = 0; this.ro = new ResizeObserver((e) => { const w = Math.round(e[0].contentRect.width), H = this.fit && innerWidth > 900 ? Math.round(e[0].contentRect.height) : 0; if (w && (Math.abs(w - w0) > 1 || Math.abs(H - h0) > 1)) { w0 = w; h0 = H; this.draw(); } }); this.ro.observe(this.body);
    addEventListener('resize', () => { if (this.spec && !this.table && this.el.isConnected && this.height(this.spec) !== this.g.h) this.draw(); });
    // 滑鼠：移開即消失。觸控：放開後游標線留著，點圖外或在原處再點一次收起；捲動頁面時不留
    const mouse = (e: PointerEvent) => e.pointerType === 'mouse'; let again = false, x0 = 0, y0 = 0;
    this.body.addEventListener('pointermove', (e) => this.move(e));
    this.body.addEventListener('pointerdown', (e) => { const r = this.body.getBoundingClientRect(); x0 = e.clientX; y0 = e.clientY; again = this.pin != null && Math.abs(e.clientX - r.left - this.pin) < 24; this.move(e); });
    this.body.addEventListener('pointerup', (e) => { if (!mouse(e) && again && Math.hypot(e.clientX - x0, e.clientY - y0) < 8) this.clearCursor(); });
    this.body.addEventListener('pointercancel', () => this.clearCursor());
    this.body.addEventListener('pointerleave', (e) => { if (mouse(e) || this.pin == null) this.clearCursor(); });
    document.addEventListener('pointerdown', (e) => { if (this.pin != null && !this.body.contains(e.target as Node)) this.clearCursor(); }, true);
  }
  /** 觸控留住的游標位置（相對於圖的 px） */ private pin: number | null = null;
  /** 收起游標線與數值框，同步的圖也一起收起 */
  clearCursor() { this.pin = null; this.setCursor(null); this.onHover?.(null); }
  /** 回到圖形檢視並收起游標線；圖例選擇由呼叫端以 clearShown 清除 */
  resetView() { this.table = false; this.clearCursor(); }
  /** 獨立的圖（不屬於卡片）自行重設：圖例、表格檢視、游標線 */
  resetSelf() { clearShown([this.uid]); this.resetView(); this.draw(); }
  /** id：記住圖例選擇用的固定名稱 */
  set(spec: Spec, id = this.uid) { this.spec = spec; this.id = id; this.msg = ''; this.draw(); }
  /** 未收斂或尚無資料：清空曲線，只顯示訊息 */
  message(title: string, m: string) { this.spec = null; this.msg = m; this.head.replaceChildren(rich(title)); this.draw(); }
  busy(b: boolean) { this.el.classList.toggle('busy', b); }
  /** 圖表面板全螢幕時依視窗高度放大，其餘用固定高度 */
  private height(s: Spec) {
    if (this.fit && innerWidth > 900) return Math.max(130, this.body.clientHeight);
    if (this.fit && this.el.closest('.max')) return Math.max(230, Math.round(innerHeight * 0.55));
    if (this.el.closest('.panel-right.max')) return Math.max(230, Math.round(innerWidth > 900 ? innerHeight - 270 : innerHeight * 0.45));
    return Math.round((s.height ?? 230) * (innerWidth > 900 && innerHeight < 1000 ? 0.82 : 1));
  }
  private draw() { this.pin = null;
    this.svg?.remove(); this.svg = null; this.body.querySelector('table')?.remove(); this.body.querySelector('.plot-msg')?.remove(); this.tip.hidden = true;
    const full = this.spec;
    if (!full) { this.legend.replaceChildren(); this.foot.textContent = ''; const d = document.createElement('div'); d.className = 'plot-msg'; d.textContent = this.msg; this.body.append(d); return; }
    const on = (q: Series) => !!q.remove || isShown(this.id, q);
    const s: Spec = { ...full, series: visible(full.series, on) }; this.vis = s.series;
    this.head.replaceChildren(document.createElement('span'));
    this.head.firstElementChild!.append(rich(s.title));
    const tb = document.createElement('button'); tb.className = 'mini'; tb.textContent = this.table ? '圖形' : '表格'; tb.onclick = () => { this.table = !this.table; this.draw(); }; if (this.tool) this.head.append(this.tool); this.head.append(tb);
    const seen = new Set<string>(), many = new Set(full.series.map((q) => q.name).filter(Boolean)).size > 1;
    this.legend.replaceChildren(...full.series.filter((q) => q.name && !seen.has(q.name) && seen.add(q.name)).map((q) => {
      const d = document.createElement(many ? 'button' : 'span'); if (many) { const v = on(q); d.setAttribute('aria-pressed', String(v)); d.title = q.remove ? '點一下移除' : v ? '點一下隱藏' : '點一下顯示'; d.onclick = () => { if (q.remove) return q.remove(); setShown(this.id, keyOf(q), !v); this.draw(); this.onLegend?.(); }; } d.innerHTML = `<svg width="22" height="8" aria-hidden="true"><line x1="1" x2="21" y1="4" y2="4" stroke="${q.color}" stroke-width="2.5" ${q.dash || q.ref ? `stroke-dasharray="${q.dash ?? '5 3'}"` : ''}/></svg>`; const t = document.createElement('b'); t.append(rich(q.name)); d.append(t); return d;
    }));
    this.foot.replaceChildren(rich(s.note ?? ''));
    if (full.series.length && !s.series.length) { const d = document.createElement('div'); d.className = 'plot-msg'; d.textContent = '所有項目都已隱藏。點上方圖例可再顯示。'; this.body.append(d); return; }
    if (this.table) return this.drawTable(s);
    const W = Math.max(240, this.body.clientWidth || 400), H = this.height(s), g = (this.g = { ...this.g, t: s.regions ? 22 : 10, r: s.y2 ? 56 : 14, w: W, h: H });
    const all: number[] = [], xs: number[] = [];
    for (const q of s.series) for (let i = 0; i < q.x.length && !q.right; i++) { const x = q.x[i], y = q.y[i]; if (!isFinite(x) || !isFinite(y) || (s.x && (x < s.x[0] || x > s.x[1])) || (s.xlog && x <= 0)) continue; xs.push(x); if (!s.ylog || y > 0) all.push(y); }
    // 只剩右軸的項目時不畫左軸刻度
    const noL = s.series.length > 0 && s.series.every((q) => q.right); if (noL) { all.push(1, 10); for (const q of s.series) for (let i = 0; i < q.x.length; i++) if (isFinite(q.x[i]) && isFinite(q.y[i])) xs.push(q.x[i]); }
    if (!all.length) { this.spec = null; this.msg = '沒有可顯示的資料'; const t = s.title; this.draw(); this.head.replaceChildren(rich(t)); return; }
    let [x0, x1] = s.x ?? [xs.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b))];
    let y0 = all.reduce((a, b) => Math.min(a, b)), y1 = all.reduce((a, b) => Math.max(a, b));
    if (s.ylog) { y1 = 10 ** Math.ceil(Math.log10(y1) - 0.02); y0 = 10 ** Math.floor(Math.log10(y0) + 0.02); if (s.minDecades) y0 = Math.max(y0, y1 / 10 ** s.minDecades); if (y0 >= y1) y0 = y1 / 10; }
    else { const p = (y1 - y0) * 0.07 || Math.abs(y1) * 0.1 || 1; y1 += p; y0 = y0 >= 0 && y0 < 0.4 * y1 ? 0 : y0 - p; }
    if (s.y) [y0, y1] = s.y;
    if (x0 === x1) x1 = x0 + 1;
    const pw = W - g.l - g.r, ph = H - g.t - g.b, lx = (v: number) => (s.xlog ? Math.log10(v) : v), ly = (v: number) => (s.ylog ? Math.log10(v) : v);
    this.sx = (v) => g.l + ((lx(v) - lx(x0)) / (lx(x1) - lx(x0))) * pw; this.sy = (v) => g.t + (1 - (ly(v) - ly(y0)) / (ly(y1) - ly(y0))) * ph;
    let r2: [number, number] = s.y2?.range ?? [0, 1];
    if (s.y2) {
      const L2 = s.y2.log;
      if (!s.y2.range) {
        let a = Infinity, b = -Infinity; for (const q of s.series) if (q.right) for (let i = 0; i < q.x.length; i++) { const x = q.x[i], y = q.y[i]; if (!isFinite(x) || !isFinite(y) || x < x0 || x > x1 || (L2 && y <= 0)) continue; a = Math.min(a, y); b = Math.max(b, y); }
        if (!(b >= a)) [a, b] = L2 ? [1, 10] : [0, 1];
        else if (L2) { b = 10 ** Math.ceil(Math.log10(b) - 0.02); a = 10 ** Math.floor(Math.log10(a) + 0.02); if (s.y2.minDecades) a = Math.max(a, b / 10 ** s.y2.minDecades); if (a >= b) a = b / 10; }
        else { const p = (b - a) * 0.07 || Math.abs(b) * 0.1 || 1; b += p; a = a >= 0 && a < 0.4 * b ? 0 : a - p; }
        r2 = [a, b];
      }
      const f = (v: number) => (L2 ? Math.log10(v) : v), [a, b] = r2; this.sy2 = (v) => g.t + (1 - (f(v) - f(a)) / (f(b) - f(a))) * ph;
    }
    this.ix = (p) => { const t = lx(x0) + ((p - g.l) / pw) * (lx(x1) - lx(x0)); return s.xlog ? 10 ** t : t; };
    const mk = (n: string, a: Record<string, string | number>, p?: Element, txt?: string) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, String(a[k])); if (txt != null) { if (txt.includes('_')) richSvg(e, txt); else e.textContent = txt; } p?.append(e); return e; };
    const svg = (this.svg = mk('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${s.title}；橫軸 ${s.xLabel}，縱軸 ${s.yLabel}` }) as SVGSVGElement);
    const id = `c${Math.random().toString(36).slice(2)}`;
    mk('rect', { x: g.l, y: g.t, width: pw, height: ph }, mk('clipPath', { id }, svg));
    for (const r of s.regions ?? []) {
      const a = Math.max(g.l, this.sx(Math.max(r.x0, x0))), b = Math.min(g.l + pw, this.sx(Math.min(r.x1, x1))); if (!(b > a)) continue;
      mk('rect', { x: a, y: g.t, width: b - a, height: ph, class: `${r.tint ?? 'region'}${r.sel ? ' r-sel' : ''}` }, svg);
      if (b - a > 24 && r.label) mk('text', { x: (a + b) / 2, y: g.t - 7, class: `reg-t${r.sel ? ' sel' : ''}`, 'text-anchor': 'middle' }, svg, b - a > r.label.length * 7 ? r.label : r.label[0]);
    }
    const logT = (a: number, b: number, max: number) => { const r: number[] = [], e0 = Math.ceil(Math.log10(a) - 1e-9), e1 = Math.floor(Math.log10(b) + 1e-9), st = Math.max(1, Math.ceil((e1 - e0) / max)); for (let e = e0; e <= e1; e += st) r.push(10 ** e); return r; };
    const lab = (v: number, log?: boolean) => { if (log) return `10${sup(Math.round(Math.log10(v)))}`; return Math.abs(v) >= 1e4 || (v !== 0 && Math.abs(v) < 1e-3) ? v.toExponential(1).replace('e+', 'e') : String(+v.toPrecision(4)); };
    if (!noL) for (const v of s.ylog ? logT(y0, y1, 7) : ticks(y0, y1, 5)) { const y = this.sy(v); mk('line', { x1: g.l, x2: g.l + pw, y1: y, y2: y, class: 'grid' }, svg); mk('text', { x: g.l - 6, y: y + 4, class: 'tick', 'text-anchor': 'end' }, svg, lab(v, s.ylog)); }
    for (const v of s.xlog ? logT(x0, x1, Math.floor(pw / 45)) : ticks(x0, x1, Math.max(3, Math.floor(pw / 70)))) { const x = this.sx(v); mk('line', { x1: x, x2: x, y1: g.t + ph, y2: g.t + ph + 4, class: 'axis' }, svg); mk('text', { x, y: g.t + ph + 16, class: 'tick', 'text-anchor': 'middle' }, svg, lab(v, s.xlog)); }
    mk('line', { x1: g.l, x2: g.l + pw, y1: g.t + ph, y2: g.t + ph, class: 'axis' }, svg);
    mk('text', { x: g.l + pw / 2, y: H - 4, class: 'ax-t', 'text-anchor': 'middle' }, svg, s.xLabel);
    if (!noL) mk('text', { x: 12, y: g.t + ph / 2, class: 'ax-t', 'text-anchor': 'middle', transform: `rotate(-90 12 ${g.t + ph / 2})` }, svg, s.yLabel);
    if (s.y2) { // 右軸刻度與文字旁的色條都用該系列的顏色，避免與左軸混淆
      const X = g.l + pw; mk('line', { x1: X, x2: X, y1: g.t, y2: g.t + ph, stroke: s.y2.color, 'stroke-width': 1.5 }, svg);
      for (const v of s.y2.log ? logT(r2[0], r2[1], 7) : ticks(r2[0], r2[1], 4)) { const y = this.sy2(v); mk('line', { x1: X, x2: X + 4, y1: y, y2: y, stroke: s.y2.color, 'stroke-width': 1.5 }, svg); mk('text', { x: X + 7, y: y + 4, class: 'tick' }, svg, lab(v, s.y2.log)); }
      mk('text', { x: W - 13, y: g.t + ph / 2, class: 'ax-t', 'text-anchor': 'middle', transform: `rotate(90 ${W - 13} ${g.t + ph / 2})` }, svg, s.y2.label);
    }
    const pl = mk('g', { 'clip-path': `url(#${id})` }, svg), used: number[] = [];
    for (const q of s.series) {
      const sy = q.right ? this.sy2 : this.sy; let d = '', pen = false, last: [number, number] | null = null;
      for (let i = 0; i < q.x.length; i++) {
        const x = q.x[i], y = q.y[i]; if (!isFinite(x) || !isFinite(y) || ((q.right ? s.y2?.log : s.ylog) && y <= 0) || (s.xlog && x <= 0)) { pen = false; continue; }
        const X = this.sx(x), Y = Math.max(-1e4, Math.min(1e4, sy(y))); d += `${pen ? 'L' : 'M'}${X.toFixed(1)} ${Y.toFixed(1)}`; pen = true; if (x <= x1 + 1e-9) last = [X, Y];
      }
      for (const v of q.drops ?? []) d += `M${this.sx(v.x).toFixed(1)} ${Math.max(-1e4, Math.min(1e4, sy(v.y))).toFixed(1)}V${g.t + ph}`;
      if (q.fill && d && !(q.right && s.y2?.log)) mk('path', { d: `${d}L${this.sx(q.x[q.x.length - 1]).toFixed(1)} ${sy(0).toFixed(1)}L${this.sx(q.x[0]).toFixed(1)} ${sy(0).toFixed(1)}Z`, fill: q.color, opacity: 0.22 }, pl);
      mk('path', { d, fill: 'none', stroke: q.color, 'stroke-width': q.width ?? 2, 'stroke-linejoin': 'round', 'stroke-dasharray': q.dash ?? (q.ref ? '5 3' : 'none'), opacity: q.dim ? 0.5 : q.ref ? 0.85 : 1 }, pl);
      if (q.label && last) { let Y = Math.min(g.t + ph - 4, Math.max(g.t + 22, last[1] - 5)); for (let k = 0; k < 6 && used.some((u) => Math.abs(u - Y) < 12); k++) Y -= 12; used.push(Y); mk('text', { x: Math.min(last[0], g.l + pw) - 4, y: Y, class: 'dl', 'text-anchor': 'end' }, svg, q.label); }
    }
    for (const m of s.marks ?? []) { if (m.x < x0 || m.x > x1 || !isFinite(m.x)) continue; const X = this.sx(m.x); mk('line', { x1: X, x2: X, y1: g.t, y2: g.t + ph, class: 'mark' }, svg); mk('text', { x: X > W * 0.65 ? X - 4 : X + 4, y: g.t + ph - 6, class: 'dl', 'text-anchor': X > W * 0.65 ? 'end' : 'start' }, svg, m.label); }
    for (const q of s.pts ?? []) if (q.x >= x0 - 1e-9 && q.x <= x1 + 1e-9) mk('circle', { cx: this.sx(q.x), cy: Math.max(g.t, Math.min(g.t + ph, (q.right ? this.sy2 : this.sy)(q.y))), r: 6, class: 'pt' }, svg);
    this.cross = mk('line', { y1: g.t, y2: g.t + ph, class: 'cross', visibility: 'hidden' }, svg) as SVGLineElement; this.dots = mk('g', {}, svg) as SVGGElement;
    this.body.prepend(svg);
  }
  private drawTable(s: Spec) {
    const base = s.series[0], n = base.x.length, step = Math.max(1, Math.floor(n / 40)), t = document.createElement('table');
    const rows: number[] = []; for (let i = 0; i < n; i += step) if (!s.x || (base.x[i] >= s.x[0] && base.x[i] <= s.x[1])) rows.push(i);
    const same = s.series.filter((q) => q.name || q.label || q.tip);
    t.innerHTML = `<thead><tr><th>${s.xLabel}</th>${same.map((q) => `<th>${esc(q.tip ?? q.name)} ${esc(q.label ?? '')}</th>`).join('')}</tr></thead><tbody>${rows.map((i) => `<tr><td>${fmt(base.x[i], 4)}</td>${same.map((q) => `<td>${fmt(at(q, base.x[i]))}</td>`).join('')}</tr>`).join('')}</tbody>`;
    this.body.append(t);
  }
  private move(e: PointerEvent) {
    if (!this.svg || !this.spec) return;
    const r = this.svg.getBoundingClientRect(), p = ((e.clientX - r.left) / r.width) * this.g.w;
    if (p < this.g.l || p > this.g.w - this.g.r) { this.clearCursor(); return; }
    const x = this.ix(p), touch = e.pointerType !== 'mouse', B = this.body.getBoundingClientRect(); this.pin = touch ? e.clientX - B.left : null; this.setCursor(x, true, touch ? e.clientY - B.top : undefined); this.onHover?.(x);
  }
  /** fy：手指在圖內的高度；有值時數值框放到對側並避開手指的高度 */
  setCursor(x: number | null, tip = false, fy?: number) {
    if (!this.svg || !this.spec || !this.cross || !this.dots) return;
    this.dots.replaceChildren();
    const s = this.spec, g = this.g, X = x == null ? NaN : this.sx(x);
    if (x == null || !(X >= g.l - 0.5 && X <= g.w - g.r + 0.5)) { this.cross.setAttribute('visibility', 'hidden'); this.tip.hidden = true; return; }
    this.cross.setAttribute('x1', String(X)); this.cross.setAttribute('x2', String(X)); this.cross.setAttribute('visibility', 'visible');
    let h = `<b>${s.xLabel.replace(/（.*/, '')} ${s.fx ? s.fx(x) : fmt(x, 4)}</b>`;
    for (const q of this.vis) {
      const y = at(q, x); if (!isFinite(y)) continue; const Y = (q.right ? this.sy2 : this.sy)(y);
      if (Y > g.t && Y < g.h - g.b) { const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', String(X)); c.setAttribute('cy', String(Y)); c.setAttribute('r', '4'); c.setAttribute('fill', q.color); c.setAttribute('class', 'ring'); this.dots.append(c); }
      h += `<div><i style="background:${q.color};${q.ref ? 'opacity:.55' : ''}"></i>${esc(q.tip ?? q.name)} ${q.name && q.label ? '' : esc(q.label ?? '')}<span>${s.fy ? s.fy(y) : fmt(y)}</span></div>`;
    }
    if (!tip) { this.tip.hidden = true; return; }
    this.tip.innerHTML = h; this.tip.hidden = false;
    const w = this.tip.offsetWidth, H = this.tip.offsetHeight, bw = this.body.clientWidth, bh = this.body.clientHeight, k = bw / g.w, right = X * k > bw / 2, p = tipPos(X * k, right, w, H, bw, bh, fy); this.tip.style.left = `${this.body.offsetLeft + p.left}px`; this.tip.style.top = `${this.body.offsetTop + p.top}px`;
  }
}
/** 數值框相對於圖的位置。滑鼠：緊鄰游標線。觸控：靠對側邊緣，且上下避開手指 20 px 以上 */
export function tipPos(X: number, right: boolean, w: number, h: number, bw: number, bh: number, fy?: number): { left: number; top: number } {
  if (fy == null) return { left: right ? Math.max(0, X - w - 12) : X + 12, top: 14 };
  return { left: right ? 4 : Math.max(0, bw - w - 4), top: fy > bh / 2 ? Math.min(4, fy - 20 - h) : Math.max(bh - h - 4, fy + 20) };
}
/** 線性內插；x 可為遞增或遞減，遇 NaN 回傳 NaN */
function at(q: Series, x: number): number {
  const n = q.x.length; if (!n) return NaN;
  for (let i = 0; i < n - 1; i++) { const a = q.x[i], b = q.x[i + 1]; if ((x >= a && x <= b) || (x <= a && x >= b)) return b === a ? q.y[i] : q.y[i] + ((q.y[i + 1] - q.y[i]) * (x - a)) / (b - a); }
  return x === q.x[n - 1] ? q.y[n - 1] : NaN;
}
