import { bodySpec, REGIONS, type Region } from '../charts/defs';
import { Plot } from '../charts/plot';
import { SOURCES } from '../content/foundries';
import { strainCheck } from '../physics/material';
import { GE_MAX, GE_TRUST, INDUSTRY, isIndustry, type DeviceParams, type PresetKey } from '../physics/params';
import { Controls } from './controls';
import { chips, h, rich } from './dom';
import { GeEditor } from './geEditor';
/** 由下往上：subcollector 到 emitter */
const ORDER: Region[] = ['sub', 'collector', 'base', 'emitter'];
/** Device body 設定畫面：選元件，再依區域設定 Geometry 與 Content。改動立即反映到主畫面 */
export class DesignPanel {
  private dlg = h('dialog', { class: 'dsg', 'aria-label': 'Device body 設定' }); private bar = h('div', { class: 'chips dsg-bar', role: 'tablist', 'aria-label': '區域' }); private plot = new Plot(); private pre = h('div'); private note = h('p', { class: 'hint' });
  private ctl: Controls; private ge: GeEditor; private sel: Region = 'base'; private cur: DeviceParams | null = null; private sec: Record<Region, HTMLElement>; private btn: Record<Region, HTMLButtonElement>;
  private shape = h('div'); private strain = h('div', { class: 'strain' }); private extra = h('div', { class: 'strain caution', role: 'note' });
  constructor(private on: (p: Partial<DeviceParams>) => void, private onPreset: (k: PresetKey) => void, designs: HTMLElement) {
    const c = (this.ctl = new Controls(on)); this.ge = new GeEditor(on);
    const part = (t: string, ...k: (Node | string)[]) => h('div', { class: 'dsg-p' }, h('h4', {}, t), ...k), sec = (geo: HTMLElement, con: HTMLElement, ...top: Node[]) => h('div', { class: 'dsg-s' }, ...top, geo, con);
    this.sec = {
      emitter: sec(part('Geometry', c.param('We', 'Emitter 厚度', 'nm', 10, 500, 1)), part('Content', c.param('Ne', 'Emitter doping', 'cm⁻³', 1e18, 2e20, 0))),
      base: sec(
        part('Geometry', c.param('Wb', 'Base width', 'nm', 5, 300, 1), c.param('geOffE', 'Ge 起點，相對 E-B junction', 'nm', -20, 40, 1), c.param('geOffC', 'Ge 終點，相對 C-B junction', 'nm', -40, 80, 1), c.param('geRamp', 'Ge 邊緣 ramp 寬度', 'nm', 1, 30, 1)),
        part('Content', c.param('NbE', 'Base doping（E 側）', 'cm⁻³', 1e16, 1e20, 0), c.param('NbC', 'Base doping（C 側）', 'cm⁻³', 1e16, 1e20, 0), h('button', { class: 'mini', onclick: () => this.cur && on({ NbC: this.cur.NbE }) }, '設為均勻（C 側 = E 側）'),
          c.slider('geE', 'Emitter 側 Ge', '%', 0, GE_MAX * 100, 0.5, (v) => on({ geE: v / 100, geShape: 'trapezoidal' }), 1), c.slider('geC', 'Collector 側 Ge', '%', 0, GE_MAX * 100, 0.5, (v) => on({ geC: v / 100, geShape: 'trapezoidal' }), 1)),
        h('div', { class: 'dsg-ge' }, h('h4', {}, 'Ge profile（拖動圓點：左右改位置，上下改濃度）'), this.shape, this.ge.el, this.extra, this.strain)),
      collector: sec(part('Geometry', c.param('Wc', 'Collector 厚度', 'nm', 10, 1000, 1)), part('Content', c.param('Nc', 'Collector doping', 'cm⁻³', 1e15, 5e18, 0))),
      sub: sec(part('Geometry', c.param('Wsub', 'Subcollector 厚度', 'nm', 10, 500, 1)), part('Content', c.param('Nsub', 'Subcollector doping', 'cm⁻³', 1e18, 5e19, 0))),
    };
    const b = (r: Region) => h('button', { role: 'tab', onclick: () => this.show(r) }, REGIONS.find((v) => v.key === r)!.name); this.btn = { emitter: b('emitter'), base: b('base'), collector: b('collector'), sub: b('sub') };
    this.bar.append(...ORDER.map((r) => this.btn[r]));
    this.dlg.append(h('header', {}, h('h2', {}, 'Device body 設定'), h('button', { class: 'on', onclick: () => this.dlg.close() }, '完成')),
      h('div', { class: 'dsg-b' }, h('details', { class: 'dsg-pre' }, h('summary', {}, '選擇元件與我的設計'), this.pre, this.note, designs), this.bar, h('div', { class: 'dsg-g' }, this.plot.el, h('div', {}, ...ORDER.map((r) => this.sec[r])))));
    this.dlg.addEventListener('click', (e) => { if (e.target === this.dlg) this.dlg.close(); });
  }
  /** 開啟設定畫面的按鈕；strain 可能鬆弛時加上警告 */
  button(label: string) { const now = h('span'), b = h('button', { class: 'set-b', 'aria-haspopup': 'dialog', onclick: () => this.open() }, h('b', {}, label), now); this.btns.push([b, now]); return b; }
  private btns: [HTMLButtonElement, HTMLElement][] = [];
  private open() { if (!this.dlg.isConnected) document.body.append(this.dlg); this.dlg.showModal(); this.show(this.sel); this.dlg.querySelector('.dsg-b')!.scrollTop = 0; }
  private show(r: Region) { this.sel = r; for (const k of ORDER) { this.sec[k].hidden = k !== r; this.btn[k].className = k === r ? 'on' : ''; this.btn[k].setAttribute('aria-selected', String(k === r)); } this.draw(); }
  private draw() { if (this.cur && this.dlg.open) this.plot.set(bodySpec(this.cur, this.sel)); }
  set(p: DeviceParams, preset: string, name: string) {
    this.cur = p; this.ctl.set(p); this.ge.set(p); const s = strainCheck(p), pc = (x: number) => `${(x * 100).toFixed(1)}%`;
    const warn = s.level === 'relax'; for (const [b, now] of this.btns) { now.textContent = `${name}${warn ? ' ⚠' : ''}`; b.title = warn ? '可能發生 strain relaxation，見 Base 設定' : '設定各區域的 geometry 與 content'; }
    const btns = (l: readonly (readonly [PresetKey, string])[]) => h('div', { class: 'preset' }, ...l.map(([k, n]) => h('button', { class: preset === k ? 'on' : '', 'aria-pressed': String(preset === k), onclick: () => this.onPreset(k) }, h('b', {}, k), n)));
    this.pre.replaceChildren(h('div', { class: 'pre-h' }, '業界（由公開文獻換算）'), btns(INDUSTRY.map((k) => [k, SOURCES[k].label] as const)), h('div', { class: 'pre-h' }, '教學'), btns([['A', '教學 SiGe HBT'], ['B', 'Si BJT 對照'], ['C', '傳統 Si BJT']]));
    this.note.hidden = !isIndustry(preset); if (isIndustry(preset)) this.note.textContent = `${SOURCES[preset].note}來源見頁尾。`;
    this.draw();
    const sh = p.geE === 0 && p.geC === 0 ? 'none' : p.geE === p.geC ? 'box' : p.geE === 0 ? 'triangular' : p.geE > p.geC ? 'retrograde' : 'trapezoidal', mx = Math.max(p.geE, p.geC) || 0.15;
    this.shape.replaceChildren(chips([['box', 'Box'], ['triangular', 'Triangular'], ['trapezoidal', 'Trapezoidal'], ['retrograde', 'Retrograde'], ['none', '無 Ge']] as const, sh, (q) => this.on({ geShape: q, ...{ box: { geE: mx, geC: mx }, triangular: { geE: 0, geC: mx }, trapezoidal: { geE: +(mx / 3).toFixed(3), geC: mx }, retrograde: { geE: mx, geC: 0 }, none: { geE: 0, geC: 0 } }[q] }), 'Ge 形狀'));
    this.extra.hidden = Math.max(p.geE, p.geC) <= GE_TRUST; this.extra.textContent = `△ Extrapolation 範圍（Ge > ${GE_TRUST * 100}%）：bandgap 採線性式、mobility 未針對高 Ge 校正，結果只看趨勢。`;
    this.strain.className = `strain ${s.level}`;
    this.strain.replaceChildren(rich(s.level === 'none' ? '' : `${{ ok: '✓ Strain 穩定：', caution: '△ 需靠 Si cap 才穩定：', relax: '⚠ 可能發生 strain relaxation：', none: '' }[s.level]}平均 Ge ${pc(s.avg)}、厚 ${s.h.toFixed(0)} nm；equilibrium critical 平均 Ge ${pc(s.crit)}（無 cap 時 ${pc(s.critNoCap)}）。估算：Cressler & Niu 式 (2.13)，只適合判斷量級。`));
  }
}
