import { bodySpec, type Region } from '../charts/defs';
import { Plot } from '../charts/plot';
import { SOURCES } from '../content/foundries';
import { baseDose, BORON, boronKey, boronNotes, NB_RANGE, reshape, toBoron } from '../physics/base';
import { strainCheck } from '../physics/material';
import { GE_MAX, GE_TRUST, INDUSTRY, isIndustry, type DeviceParams, type PresetKey } from '../physics/params';
import { Controls } from './controls';
import { chips, eng, h, rich } from './dom';
import { GeEditor } from './geEditor';
/** 下拉選單的調整項目：代號、名稱、圖上標示的區域 */
const ITEMS = [['emitter', 'Emitter', 'emitter'], ['boron', 'Base：width 與 boron', 'base'], ['ge', 'Base：Ge profile', 'base'], ['collector', 'Collector', 'collector'], ['sub', 'Subcollector', 'sub']] as const satisfies readonly (readonly [string, string, Region])[];
type Item = (typeof ITEMS)[number][0];
/** 上下排列（手機、iPad 直向）的條件，與 style.css 的 .dsg-w 相同 */
const STACK = '(max-width:600px),(max-width:900px) and (orientation:portrait)';
/** 一個下拉選單；值改變時才重設，避免打開中的選單被關掉 */
function picker<T extends string>(label: string, list: readonly (readonly [T, string, ...unknown[]])[], on: (v: T) => void) {
  const sel = h('select', { 'aria-label': label, onchange: () => on(sel.value as T) }, ...list.map(([k, n]) => h('option', { value: k }, n))); return { el: h('label', { class: 'sel-l' }, h('span', {}, label), sel), set: (v: T) => { if (sel.value !== v) sel.value = v; } };
}
/** Device body 設定畫面：用下拉選單選調整項目，profile 圖固定可見並即時更新。改動立即反映到主畫面 */
export class DesignPanel {
  private dlg = h('dialog', { class: 'dsg', 'aria-label': 'Device body 設定' }); private item = picker('調整項目', ITEMS, (k) => this.show(k)); private fig = h('div', { class: 'dsg-f' }); private pane = h('div', { class: 'dsg-c' }); private plot = new Plot(); private pre = h('div'); private note = h('p', { class: 'hint' });
  private ctl: Controls; private ge: GeEditor; private sel: Item = 'boron'; private cur: DeviceParams | null = null; /** 開啟畫面或換元件時的參數，圖上畫成「調整前」 */ private prev: DeviceParams | null = null; private own = false; /** 正在調整的參數 */ private key: string | null = null; private sec: Record<Item, HTMLElement>; private on: (p: Partial<DeviceParams>) => void;
  private shape = picker('Ge 形狀', [['box', 'Box'], ['triangular', 'Triangular'], ['trapezoidal', 'Trapezoidal'], ['retrograde', 'Retrograde'], ['none', '無 Ge']] as const, (q) => { const p = this.cur!, mx = Math.max(p.geE, p.geC) || 0.15; this.key = null; this.on({ geShape: q, ...{ box: { geE: mx, geC: mx }, triangular: { geE: 0, geC: mx }, trapezoidal: { geE: +(mx / 3).toFixed(3), geC: mx }, retrograde: { geE: mx, geC: 0 }, none: { geE: 0, geC: 0 } }[q] }); }); private strain = h('div', { class: 'strain' }); private extra = h('div', { class: 'strain caution', role: 'note' });
  private keep: 'dose' | 'peak' = 'dose'; private nbShape = picker('Boron 形狀', BORON, (q) => { this.key = null; this.on(toBoron(this.cur!, q, this.keep)); }); private nbKeep = h('div', { class: 'keep' }); private nbLog: HTMLElement; private nbPeak: HTMLElement; private nbInfo = h('p', { class: 'hint' }); private nbWarn = h('div', { class: 'strain caution', role: 'note' }); private res: { rbs: number; W: number; ok: boolean } | null = null;
  constructor(change: (p: Partial<DeviceParams>) => void, private onPreset: (k: PresetKey) => void, designs: HTMLElement) {
    const on = (this.on = (d) => { this.own = true; try { change(d); } finally { this.own = false; } }), c = (this.ctl = new Controls(on)); this.ge = new GeEditor(on);
    const N = NB_RANGE, move = (d: Partial<DeviceParams>) => this.cur && on(reshape(this.cur, d, this.keep));
    this.nbLog = h('div', {}, c.param('NbE', 'Base doping（E 側）', 'cm⁻³', ...N.n, 0), c.param('NbC', 'Base doping（C 側）', 'cm⁻³', ...N.n, 0));
    this.nbPeak = h('div', {}, c.param('nbPk', 'Boron peak', 'cm⁻³', ...N.n, 0), c.slider('nbPos', 'Peak 位置（由 E-B junction 起算，占 base width）', '%', N.pos[0] * 100, N.pos[1] * 100, 1, (v) => move({ nbPos: v / 100 })), c.slider('nbW', 'FWHM（占 base width）', '%', N.w[0] * 100, N.w[1] * 100, 1, (v) => move({ nbW: v / 100 })));
    const part = (t: string, ...k: (Node | string)[]) => h('div', { class: 'dsg-p' }, h('h4', {}, t), ...k), sec = (...k: Node[]) => h('div', { class: 'dsg-s' }, ...k);
    this.sec = {
      emitter: sec(part('Geometry', c.param('We', 'Emitter 厚度', 'nm', 10, 500, 1)), part('Content', c.param('Ne', 'Emitter doping', 'cm⁻³', 1e18, 2e20, 0))),
      boron: sec(part('Geometry', c.param('Wb', 'Base width', 'nm', 5, 300, 1)), part('Content', this.nbShape.el, this.nbKeep, this.nbLog, this.nbPeak, this.nbInfo, this.nbWarn)),
      ge: sec(part('Content', this.shape.el, c.slider('geE', 'Emitter 側 Ge', '%', 0, GE_MAX * 100, 0.5, (v) => on({ geE: v / 100, geShape: 'trapezoidal' }), 1), c.slider('geC', 'Collector 側 Ge', '%', 0, GE_MAX * 100, 0.5, (v) => on({ geC: v / 100, geShape: 'trapezoidal' }), 1)),
        part('Geometry', c.param('geOffE', 'Ge 起點，相對 E-B junction', 'nm', -20, 40, 1), c.param('geOffC', 'Ge 終點，相對 C-B junction', 'nm', -40, 80, 1), c.param('geRamp', 'Ge 邊緣 ramp 寬度', 'nm', 1, 30, 1)), this.extra, this.strain,
        h('div', { class: 'dsg-ge' }, h('h4', {}, '也可以拖動圓點：左右改位置，上下改濃度'), this.ge.el)),
      collector: sec(part('Geometry', c.param('Wc', 'Collector 厚度', 'nm', 10, 1000, 1)), part('Content', c.param('Nc', 'Collector doping', 'cm⁻³', 1e15, 5e18, 0))),
      sub: sec(part('Geometry', c.param('Wsub', 'Subcollector 厚度', 'nm', 10, 500, 1)), part('Content', c.param('Nsub', 'Subcollector doping', 'cm⁻³', 1e18, 5e19, 0))),
    };
    this.fig.append(this.plot.el); this.item.el.classList.add('dsg-i');
    this.pane.append(h('details', { class: 'dsg-pre' }, h('summary', {}, '選擇元件與我的設計'), this.pre, this.note, designs), this.item.el, ...ITEMS.map(([k]) => this.sec[k]));
    // 圖上標出正在調整的參數；Ge 編輯器的 4 個控制點依序為起點 ramp、E 側、C 側、終點 ramp
    const pick = (e: Event) => { const t = e.target as Element, k = t.closest<HTMLElement>('[data-key]')?.dataset.key ?? ['geRamp', 'geE', 'geC', 'geRamp'][+(t.closest('circle[data-k]')?.getAttribute('data-k') ?? -1)]; if (k && k !== this.key) { this.key = k; this.draw(); } };
    this.pane.addEventListener('pointerdown', pick); this.pane.addEventListener('focusin', pick); addEventListener('resize', () => this.draw());
    this.dlg.append(h('header', {}, h('h2', {}, 'Device body 設定'), h('button', { class: 'on', onclick: () => this.dlg.close() }, '完成')), h('div', { class: 'dsg-b dsg-w' }, this.fig, this.pane));
    this.dlg.addEventListener('click', (e) => { if (e.target === this.dlg) this.dlg.close(); });
  }
  /** 開啟設定畫面的按鈕；strain 可能鬆弛時加上警告 */
  button(label: string) { const now = h('span'), b = h('button', { class: 'set-b', 'aria-haspopup': 'dialog', onclick: () => this.open() }, h('b', {}, label), now); this.btns.push([b, now]); return b; }
  private btns: [HTMLButtonElement, HTMLElement][] = [];
  private open() { if (!this.dlg.isConnected) document.body.append(this.dlg); this.prev = this.cur; this.dlg.showModal(); this.show(this.sel); }
  private show(r: Item) { this.sel = r; this.key = null; this.item.set(r); for (const [k] of ITEMS) this.sec[k].hidden = k !== r; this.pane.scrollTop = 0; this.draw(); }
  /** 圖高：上下排列時留空間給滑桿，左右並排時填滿左欄 */
  private height() { return matchMedia(STACK).matches ? Math.round(Math.max(130, Math.min(280, innerHeight * 0.22))) : Math.max(150, Math.min(420, this.fig.clientHeight - 130)); }
  private draw() { const p = this.cur; if (p && this.dlg.open) this.plot.set(bodySpec(p, ITEMS.find((v) => v[0] === this.sel)![2], { prev: this.prev, key: this.key, height: this.height() })); }
  /** 求解結果：R_B,sheet 與 neutral base */
  result(r: { rbs: number; W: number; ok: boolean } | null) { this.res = r; this.drawNb(); }
  private drawNb() {
    const p = this.cur; if (!p) return; const k = boronKey(p), r = this.res, at = (v: number) => (v * p.Wb).toFixed(1); this.nbLog.hidden = p.nbShape !== 'log'; this.nbPeak.hidden = !this.nbLog.hidden;
    this.nbShape.set(k); this.nbKeep.replaceChildren(h('span', { class: 'hint' }, '換形狀時保持'), chips([['dose', '總劑量'], ['peak', 'Peak']] as const, this.keep, (q) => { this.keep = q; this.drawNb(); }, '換形狀時保持不變的量'));
    this.nbInfo.replaceChildren(rich(`Base 總劑量 ${baseDose(p).toExponential(2).replace('e+', 'e')} cm⁻²${r ? `、R_B,sheet ${eng(r.rbs, 'Ω')}/□、neutral base ${r.ok ? `${r.W.toFixed(1)} nm` : '無'}（目前 bias）` : ''}。${p.nbShape === 'log' ? (k === 'uniform' ? '' : '兩側之間為 log-linear。') : `Peak 距 E-B junction ${at(p.nbPos)} nm、FWHM ${at(p.nbW)} nm。`}`));
    const w = [...(r && !r.ok ? ['目前 bias 下找不到 neutral base：base 已 punch-through，β、τ_B 與 V_A 不適用。'] : []), ...boronNotes(p)]; this.nbWarn.hidden = !w.length; this.nbWarn.replaceChildren(...w.map((t) => h('div', {}, rich(`△ ${t}`))));
  }
  set(p: DeviceParams, preset: string, name: string) {
    if (!this.own || !this.prev) this.prev = p; this.cur = p; this.drawNb(); this.ctl.set(p); this.ge.set(p); const s = strainCheck(p), pc = (x: number) => `${(x * 100).toFixed(1)}%`;
    const warn = s.level === 'relax'; for (const [b, now] of this.btns) { now.textContent = `${name}${warn ? ' ⚠' : ''}`; b.title = warn ? '可能發生 strain relaxation，見 Base 設定' : '設定各區域的 geometry 與 content'; }
    const btns = (l: readonly (readonly [PresetKey, string])[]) => h('div', { class: 'preset' }, ...l.map(([k, n]) => h('button', { class: preset === k ? 'on' : '', 'aria-pressed': String(preset === k), onclick: () => this.onPreset(k) }, h('b', {}, k), n)));
    this.pre.replaceChildren(h('div', { class: 'pre-h' }, '業界（由公開文獻換算）'), btns(INDUSTRY.map((k) => [k, SOURCES[k].label] as const)), h('div', { class: 'pre-h' }, '教學'), btns([['A', '教學 SiGe HBT'], ['B', 'Si BJT 對照'], ['C', '傳統 Si BJT']]));
    this.note.hidden = !isIndustry(preset); if (isIndustry(preset)) this.note.textContent = `${SOURCES[preset].note}來源見頁尾。`;
    this.draw(); this.shape.set(p.geE === 0 && p.geC === 0 ? 'none' : p.geE === p.geC ? 'box' : p.geE === 0 ? 'triangular' : p.geE > p.geC ? 'retrograde' : 'trapezoidal');
    this.extra.hidden = Math.max(p.geE, p.geC) <= GE_TRUST; this.extra.textContent = `△ Extrapolation 範圍（Ge > ${GE_TRUST * 100}%）：bandgap 採線性式、mobility 未針對高 Ge 校正，結果只看趨勢。`;
    this.strain.className = `strain ${s.level}`;
    this.strain.replaceChildren(rich(s.level === 'none' ? '' : `${{ ok: '✓ Strain 穩定：', caution: '△ 需靠 Si cap 才穩定：', relax: '⚠ 可能發生 strain relaxation：', none: '' }[s.level]}平均 Ge ${pc(s.avg)}、厚 ${s.h.toFixed(0)} nm；equilibrium critical 平均 Ge ${pc(s.crit)}（無 cap 時 ${pc(s.critNoCap)}）。估算：Cressler & Niu 式 (2.13)，只適合判斷量級。`));
  }
}
