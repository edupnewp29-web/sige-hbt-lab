import { strainCheck } from '../physics/material';
import { GE_MAX, GE_TRUST, INDUSTRY, isIndustry, type Bias, type DeviceParams, type PresetKey } from '../physics/params';
import { SOURCES } from '../content/foundries';
import { chips, h, rich } from './dom';
import { GeEditor } from './geEditor';
interface Ctl { set(v: number): void }
export class ParamPanel {
  readonly el = h('div', { class: 'params' }); private ctl = new Map<string, Ctl>(); private chk = new Map<string, HTMLInputElement>(); private ge: GeEditor; private strain = h('div', { class: 'strain' }); private extra = h('div', { class: 'strain caution', role: 'note' }); private shape = h('div'); private pre = h('div'); private vs = h('div', { class: 'strain', role: 'note' }); private ihp = h('p', { class: 'hint' });
  constructor(private on: (p: Partial<DeviceParams>) => void, onBias: (b: Partial<Bias>) => void, private onPreset: (k: PresetKey) => void) {
    this.ge = new GeEditor(on);
    const P = (k: keyof DeviceParams) => (v: number) => on({ [k]: v });
    this.el.append(this.pre, this.ihp, this.vs,
      this.group('偏壓', true, this.slider('vbe', 'V_BE', 'V', 0, 1, 0.005, (v) => onBias({ vbe: v }), 3), this.slider('vce', 'V_CE', 'V', 0, 3, 0.05, (v) => onBias({ vce: v }), 2)),
      this.group('自發熱', true, this.check('selfHeat', '開啟自發熱（self-heating）'), this.slider('rth', '熱阻 R_th', 'K/W', 100, 20000, 0, P('rth')), h('p', { class: 'hint' }, rich('T_j = 300 K + R_th × 輸入功率，整個元件均溫。預設 3200 K/W 為文獻中 IHP SG13G2 的值；面積不同時熱阻也不同。'))),
      this.group('Ge profile', true, this.shape, this.ge.el, this.extra, this.strain, this.slider('geE', 'Emitter 側 Ge', '%', 0, GE_MAX * 100, 0.5, (v) => on({ geE: v / 100, geShape: 'trapezoidal' }), 1), this.slider('geC', 'Collector 側 Ge', '%', 0, GE_MAX * 100, 0.5, (v) => on({ geC: v / 100, geShape: 'trapezoidal' }), 1), this.slider('geRamp', '邊緣 ramp 寬度', 'nm', 1, 30, 1, P('geRamp')), this.slider('geOffE', '起點相對 E-B junction', 'nm', -20, 40, 1, P('geOffE')), this.slider('geOffC', '終點相對 C-B junction', 'nm', -40, 80, 1, P('geOffC'))),
      this.group('Doping 與尺寸', false, this.slider('Ne', 'Emitter doping', 'cm⁻³', 1e18, 2e20, 0, P('Ne')), this.slider('NbE', 'Base doping（E 側）', 'cm⁻³', 1e16, 1e20, 0, P('NbE')), this.slider('NbC', 'Base doping（C 側）', 'cm⁻³', 1e16, 1e20, 0, P('NbC')), h('button', { class: 'mini', onclick: () => on({ NbC: this.cur.NbE }) }, 'Base doping 設為均勻（C 側 = E 側）'), this.slider('Nc', 'Collector doping', 'cm⁻³', 1e15, 5e18, 0, P('Nc')), this.slider('Wb', 'Base width', 'nm', 5, 300, 1, P('Wb')), this.slider('Wc', 'Collector 厚度', 'nm', 10, 1000, 1, P('Wc')), this.slider('Nsub', 'Subcollector doping', 'cm⁻³', 1e18, 5e19, 0, P('Nsub')), this.slider('tau', 'SRH lifetime τ', 's', 1e-10, 1e-5, 0, P('tau'))),
      this.group('材料模型選項', false, this.slider('dEg', 'ΔEg 係數（×x）', 'eV', 0.5, 1, 0.01, P('dEg'), 2), this.slider('evRatio', 'ΔEv／ΔEg', '', 0.5, 1, 0.05, P('evRatio'), 2), this.check('bgn', 'Bandgap narrowing（Si 與 SiGe 同一模型）'), this.check('vsat', 'Velocity saturation（Caughey–Thomas）'), this.check('geMob', 'Ge 修正 mobility'), this.check('geDos', 'Ge 修正 Nc、Nv（教學假設）'), this.check('geEps', 'Ge 修正 permittivity'), h('p', { class: 'hint' }, '採 Boltzmann statistics；doping 高於約 1e19 cm⁻³ 的區域為近似。')));
  }
  private cur!: DeviceParams;
  private group(t: string, open: boolean, ...k: Node[]) { return h('details', { open }, h('summary', {}, t), ...k); }
  /** step = 0 代表對數滑桿 */
  private slider(key: string, name: string, unit: string, a: number, b: number, step: number, on: (v: number) => void, dig = 0): HTMLElement {
    const log = step === 0, r = h('input', { type: 'range', min: log ? Math.log10(a) : a, max: log ? Math.log10(b) : b, step: log ? 0.01 : step, 'aria-label': `${name}${unit ? `（${unit}）` : ''}` }), n = h('input', { type: 'text', inputmode: 'decimal', class: 'num', 'aria-label': `${name} 數值` });
    const f = (v: number) => (log ? (a >= 1 && b <= 1e5 ? String(+v.toPrecision(3)) : v.toExponential(1).replace('e+', 'e')) : v.toFixed(dig)); let last = NaN;
    r.addEventListener('input', () => { const v = log ? +(10 ** +r.value).toPrecision(2) : +r.value; last = v; n.value = f(v); on(v); });
    n.addEventListener('change', () => { const v = parseFloat(n.value); if (isFinite(v)) { last = Math.max(a, Math.min(b, v)); r.value = String(log ? Math.log10(last) : last); on(last); } n.value = f(last); });
    this.ctl.set(key, { set: (v) => { if (v !== last) { last = v; r.value = String(log ? Math.log10(v) : v); if (document.activeElement !== n) n.value = f(v); } r.style.setProperty('--f', `${((+r.value - +r.min) / (+r.max - +r.min)) * 100}%`); } });
    return h('label', { class: 'row' }, h('span', { class: 'nm' }, rich(name)), h('span', { class: 'val' }, n, h('em', {}, unit)), r);
  }
  private check(k: 'bgn' | 'vsat' | 'geMob' | 'geDos' | 'geEps' | 'selfHeat', name: string) { const c = h('input', { type: 'checkbox', onchange: () => this.on({ [k]: c.checked }) }); this.chk.set(k, c); return h('label', { class: 'chk' }, c, name); }
  vsatNote(t: string, bad: boolean) { this.vs.hidden = !t; this.vs.className = `strain ${bad ? 'relax' : 'caution'}`; this.vs.replaceChildren(rich(t)); }
  set(p: DeviceParams, b: Bias, preset: string) {
    this.cur = p; const v: Record<string, number> = { ...(p as unknown as Record<string, number>), vbe: b.vbe, vce: b.vce, geE: p.geE * 100, geC: p.geC * 100 };
    for (const [k, c] of this.ctl) c.set(v[k]); for (const [k, c] of this.chk) c.checked = !!(p as unknown as Record<string, boolean>)[k];
    const btns = (l: readonly (readonly [PresetKey, string])[]) => h('div', { class: 'preset' }, ...l.map(([k, n]) => h('button', { class: preset === k ? 'on' : '', 'aria-pressed': String(preset === k), onclick: () => this.onPreset(k) }, h('b', {}, k), n)));
    this.pre.replaceChildren(h('div', { class: 'pre-h' }, '業界（由公開文獻換算）'), btns(INDUSTRY.map((k) => [k, SOURCES[k].label] as const)), h('div', { class: 'pre-h' }, '教學'), btns([['A', '教學 SiGe HBT'], ['B', 'Si BJT 對照'], ['C', '傳統 Si BJT']]));
    this.ihp.hidden = !isIndustry(preset); if (isIndustry(preset)) this.ihp.textContent = `${SOURCES[preset].note}來源見頁尾。`;
    const sh = p.geE === 0 && p.geC === 0 ? 'none' : p.geE === p.geC ? 'box' : p.geE === 0 ? 'triangular' : p.geE > p.geC ? 'retrograde' : 'trapezoidal', mx = Math.max(p.geE, p.geC) || 0.15;
    this.shape.replaceChildren(chips([['box', 'Box'], ['triangular', 'Triangular'], ['trapezoidal', 'Trapezoidal'], ['retrograde', '倒三角'], ['none', '無 Ge']] as const, sh, (s) => this.on({ geShape: s, ...{ box: { geE: mx, geC: mx }, triangular: { geE: 0, geC: mx }, trapezoidal: { geE: +(mx / 3).toFixed(3), geC: mx }, retrograde: { geE: mx, geC: 0 }, none: { geE: 0, geC: 0 } }[s] }), 'Ge 形狀'));
    this.extra.hidden = Math.max(p.geE, p.geC) <= GE_TRUST; this.extra.textContent = `△ 外插範圍（Ge > ${GE_TRUST * 100}%）：能隙採線性式、mobility 未針對高 Ge 校正，結果只看趨勢。`;
    this.ge.set(p); const s = strainCheck(p);
    const pc = (x: number) => `${(x * 100).toFixed(1)}%`;
    this.strain.className = `strain ${s.level}`;
    this.strain.textContent = s.level === 'none' ? '' : `${{ ok: '✓ Strain 穩定：', caution: '△ 需靠 Si cap 才穩定：', relax: '⚠ 可能發生 strain relaxation：', none: '' }[s.level]}平均 Ge ${pc(s.avg)}、厚 ${s.h.toFixed(0)} nm；平衡臨界平均 Ge ${pc(s.crit)}（無 cap 時 ${pc(s.critNoCap)}）。估算：Cressler & Niu 式 (2.13)，只適合判斷量級。`;
  }
}
