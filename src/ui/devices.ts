import { SOURCES } from '../content/foundries';
import { cleanName, MAX_DESIGNS, MAX_NAME, nameError, parseDesigns, type Design } from '../content/designs';
import { INDUSTRY, isIndustry, PRESETS, type DeviceParams, type PresetKey } from '../physics/params';
import { h, store } from './dom';
const KEY = 'designs', TEACH = [['A', 'A：教學 SiGe HBT'], ['B', 'B：Si BJT'], ['C', 'C：傳統 Si BJT']] as const;
/** 儲存的設計；所有寫入都先重讀，避免覆蓋另一個分頁剛存的內容 */
export class DesignStore {
  list: Design[] = []; bad = 0; private subs: (() => void)[] = [];
  constructor() { this.load(); addEventListener('storage', (e) => { if (e.key === `hbtlab.${KEY}`) { this.load(); this.emit(); } }); }
  private load() { const r = parseDesigns(store.get(KEY)); this.list = r.list; this.bad = r.bad; }
  private emit() { this.subs.forEach((f) => f()); }
  onChange(f: () => void) { this.subs.push(f); }
  get(id: string) { return this.list.find((d) => d.id === id); }
  /** 套用變更並寫回；回傳空字串代表成功 */
  private write(f: (l: Design[]) => Design[] | string): string {
    const s = store.get(KEY); if (s !== null) this.load(); const r = f(this.list); if (typeof r === 'string') return r;
    this.list = r; this.bad = 0; const t = JSON.stringify(r); store.set(KEY, t); this.emit(); return store.get(KEY) === t ? '' : '這個瀏覽器不允許儲存，關閉頁面後設計會消失。';
  }
  add(raw: string, p: DeviceParams): { err: string; id?: string } {
    const name = cleanName(raw), id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); let ok = false;
    const err = this.write((l) => { const e = nameError(l, name) || (l.length >= MAX_DESIGNS ? `最多存 ${MAX_DESIGNS} 組，請先刪除不用的設計。` : ''); if (e) return e; ok = true; return [...l, { id, name, p: { ...p } }]; });
    return { err, id: ok ? id : undefined };
  }
  rename(id: string, raw: string) { const name = cleanName(raw); return this.write((l) => nameError(l, name, id) || l.map((d) => (d.id === id ? { ...d, name } : d))); }
  update(id: string, p: DeviceParams) { return this.write((l) => l.map((d) => (d.id === id ? { ...d, p: { ...p } } : d))); }
  remove(id: string) { return this.write((l) => l.filter((d) => d.id !== id)); }
}
/** 元件代號：PresetKey、'd:<id>'（我的設計） */
export const presetName = (k: PresetKey) => (k === 'IHP' ? 'IHP' : isIndustry(k) ? SOURCES[k].label : `Preset ${k}`);
export function lookup(k: string, s: DesignStore): { name: string; p: DeviceParams } | null {
  if (k.startsWith('d:')) { const d = s.get(k.slice(2)); return d ? { name: d.name, p: d.p } : null; }
  return Object.hasOwn(PRESETS, k) ? { name: presetName(k as PresetKey), p: PRESETS[k as PresetKey] } : null;
}
/** 元件下拉選單；head 為最前面的額外選項 */
export class DeviceSelect {
  readonly el: HTMLElement; private sel: HTMLSelectElement; private sig = '';
  constructor(label: string, private s: DesignStore, on: (k: string) => void) { this.sel = h('select', { 'aria-label': label, onchange: () => on(this.sel.value) }); this.el = h('label', { class: 'dev-sel' }, h('span', {}, label), this.sel); }
  set(value: string, head: [string, string][], group = '') {
    const sig = JSON.stringify([head, this.s.list.map((d) => [d.id, d.name])]);
    if (sig !== this.sig) {
      this.sig = sig; const o = (k: string, n: string) => h('option', { value: k }, n), G = (t: string, k: Node[]) => h('optgroup', { label: t }, ...k), first = head.map(([k, n]) => o(k, n));
      this.sel.replaceChildren(...(group && first.length ? [G(group, first)] : first), G('業界（由公開文獻換算）', INDUSTRY.map((k) => o(k, presetName(k)))), G('教學', TEACH.map(([k, n]) => o(k, n))), ...(this.s.list.length ? [G('我的設計', this.s.list.map((d) => o(`d:${d.id}`, d.name)))] : []));
    }
    this.sel.value = value;
  }
}
/** 第一次按下變成確認字樣，4 秒內再按才執行 */
function twice(text: string, ask: string, run: () => void) {
  let t = 0; const b: HTMLButtonElement = h('button', { class: 'mini', onclick: () => { if (t) { clearTimeout(t); t = 0; run(); return; } b.textContent = ask; b.classList.add('warn'); t = window.setTimeout(() => { t = 0; b.textContent = text; b.classList.remove('warn'); }, 4000); } }, text); return b;
}
/** 「我的設計」清單：儲存、載入、改名、更新、刪除 */
export class DesignBox {
  readonly el = h('div', { class: 'designs' }); private msg = h('p', { class: 'hint', role: 'status' }); private rows = h('div'); private inp = h('input', { type: 'text', maxlength: MAX_NAME, placeholder: '設計名稱', 'aria-label': '設計名稱', onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && !e.isComposing) this.save(); } }); private edit = ''; private cur = '';
  constructor(private s: DesignStore, private get: () => DeviceParams, private onLoad: (k: string) => void) {
    this.el.append(h('div', { class: 'd-save' }, this.inp, h('button', { class: 'mini', onclick: () => this.save() }, '儲存目前參數')), this.msg, this.rows, h('p', { class: 'hint' }, '只存元件參數，不含 bias。資料只在這個瀏覽器，換裝置看不到；清除網站資料後會消失。'));
    if (s.bad) this.say(`有 ${s.bad} 筆儲存的資料格式不正確，已略過。`); else this.say(''); s.onChange(() => this.draw()); this.draw();
  }
  private say(t: string, bad = true) { this.msg.hidden = !t; this.msg.textContent = t; this.msg.classList.toggle('bad', bad); }
  private save() { const n = cleanName(this.inp.value), r = this.s.add(this.inp.value, this.get()); if (r.id) { this.inp.value = ''; this.onLoad(`d:${r.id}`); } this.say(r.err || `已儲存「${n}」。`, !!r.err); }
  /** 標出目前元件 */
  mark(k: string) { if (k !== this.cur) { this.cur = k; this.draw(); } }
  private draw() {
    this.rows.replaceChildren(...this.s.list.map((d) => {
      if (this.edit === d.id) {
        const i = h('input', { type: 'text', maxlength: MAX_NAME, value: d.name, 'aria-label': `${d.name} 的新名稱` }), done = () => { const t = cleanName(i.value), e = this.s.rename(d.id, i.value); this.say(e || `已改名為「${t}」。`, !!e); if (!e) { this.edit = ''; this.draw(); } };
        i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) done(); if (e.key === 'Escape') { this.edit = ''; this.draw(); } });
        return h('div', { class: 'd-row' }, i, h('button', { class: 'mini', onclick: done }, '確定'), h('button', { class: 'mini', onclick: () => { this.edit = ''; this.draw(); } }, '取消'));
      }
      const on = this.cur === `d:${d.id}`;
      return h('div', { class: 'd-row' }, h('button', { class: on ? 'on' : '', 'aria-pressed': String(on), title: '載入為目前元件', onclick: () => this.onLoad(`d:${d.id}`) }, d.name), h('button', { class: 'mini', onclick: () => { this.edit = d.id; this.draw(); this.rows.querySelector('input')?.focus(); } }, '改名'),
        twice('更新', '確定覆蓋？', () => { const e = this.s.update(d.id, this.get()); if (!e) this.onLoad(`d:${d.id}`); this.say(e || `「${d.name}」已更新為目前參數。`, !!e); }), twice('刪除', '確定刪除？', () => { const e = this.s.remove(d.id); this.say(e || `已刪除「${d.name}」。`, !!e); }));
    }));
  }
}
