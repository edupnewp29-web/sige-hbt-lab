import type { Bias, DeviceParams } from '../physics/params';
import { DEFAULT_SWEEP, followVcb, SWEEP_RANGE, vbeGrid, vceGrid, type SweepSet } from '../physics/sweep';
import { Controls } from './controls';
import { chips, h, rich } from './dom';
/** Bias 與 Parameter：各有一顆按鈕，點開獨立視窗。視窗不遮住圖表，調整時可直接看結果 */
export class ParamPanel {
  readonly el = h('div', { class: 'params' }); private ctl: Controls; private vs = h('div', { class: 'strain', role: 'note' }); private now: Record<'bias' | 'param', HTMLElement> = { bias: h('span'), param: h('span') }; private wins: HTMLDialogElement[] = [];
  private vcbBar = h('div'); private outBar = h('div'); private opNote = h('p', { class: 'hint' }); private dcNote = h('p', { class: 'hint' }); private outNote = h('p', { class: 'hint' }); private acNote = h('p', { class: 'hint' }); private vcbRow: HTMLElement; private stepRow: HTMLElement; private back: HTMLButtonElement;
  constructor(on: (p: Partial<DeviceParams>) => void, onBias: (b: Partial<Bias>) => void, private onSweep: (s: Partial<SweepSet>) => void, private onOut: (m: 'vbe' | 'ib') => void) {
    const c = (this.ctl = new Controls(on)), R = SWEEP_RANGE; this.vcbRow = c.slider('vcb', 'V_CB', 'V', ...R.vcb, 0.05, (v) => onSweep({ vcb: v }), 2); this.stepRow = c.slider('dvbe', '相鄰曲線的 V_BE 間距', 'mV', R.dvbe[0] * 1e3, R.dvbe[1] * 1e3, 1, (v) => onSweep({ dvbe: v / 1e3 }));
    this.back = h('button', { class: 'mini', onclick: () => onSweep({ ...DEFAULT_SWEEP }) }, 'DC、AC sweep 回到預設');
    this.el.append(
      this.win('bias', 'Bias', h('h4', {}, 'Operating point（單一 bias 點）'), c.slider('vbe', 'V_BE', 'V', 0, 1, 0.005, (v) => onBias({ vbe: v }), 3), c.slider('vce', 'V_CE', 'V', 0, 3, 0.05, (v) => onBias({ vce: v }), 2), this.opNote,
        h('h4', {}, 'DC sweep：Gummel、β'), c.slider('v0', 'V_BE 起點', 'V', ...R.v0, 0.01, (v) => onSweep({ v0: v }), 2), c.slider('v1', 'V_BE 終點', 'V', ...R.v1, 0.01, (v) => onSweep({ v1: v }), 2), this.vcbBar, this.vcbRow, this.dcNote,
        h('h4', {}, 'DC sweep：Output curve'), c.slider('vceMax', 'V_CE 終點（起點 0 V）', 'V', ...R.vceMax, 0.2, (v) => onSweep({ vceMax: v }), 1), this.outBar, this.stepRow, this.outNote,
        h('h4', {}, rich('AC：f_T、f_max、Capacitance、delay')), this.acNote, this.back),
      this.win('param', 'Parameter', h('h4', {}, 'Self-heating'), c.check('selfHeat', '開啟 self-heating'), c.param('rth', 'Thermal resistance R_th', 'K/W', 100, 20000, 0), h('p', { class: 'hint' }, rich('T_j = 300 K + R_th × 輸入功率，整個元件溫度均勻。預設 3200 K/W 為文獻中 IHP SG13G2 的值；面積不同時 thermal resistance 也不同。')),
        h('h4', {}, '材料與 model'), c.param('tau', 'SRH lifetime τ', 's', 1e-10, 1e-5, 0), c.param('dEg', 'ΔEg 係數（×x）', 'eV', 0.5, 1, 0.01, 2), c.param('evRatio', 'ΔEv／ΔEg', '', 0.5, 1, 0.05, 2), c.check('bgn', 'Bandgap narrowing（Si 與 SiGe 同一模型）'), c.check('vsat', 'Velocity saturation（Caughey–Thomas）'), c.check('geMob', 'Ge 修正 mobility'), c.check('geDos', 'Ge 修正 Nc、Nv（教學假設）'), c.check('geEps', 'Ge 修正 permittivity'), h('p', { class: 'hint' }, '採 Boltzmann statistics；doping 高於約 1e19 cm⁻³ 的區域為近似。')),
      this.vs);
  }
  private win(k: 'bias' | 'param', name: string, ...body: Node[]) {
    const d = h('dialog', { class: 'dsg win', 'aria-label': `${name} 設定` }, h('header', {}, h('h2', {}, `${name} 設定`), h('button', { class: 'on', onclick: () => d.close() }, '完成')), h('div', { class: 'dsg-b' }, ...body)), b = h('button', { class: 'set-b', 'aria-haspopup': 'dialog', onclick: () => {
      if (d.open) return d.close(); for (const w of this.wins) w.close(); if (!d.isConnected) document.body.append(d); const r = this.el.getBoundingClientRect(); d.style.setProperty('--wx', `${Math.round(r.right + 16)}px`); d.style.setProperty('--wy', `${Math.round(Math.max(8, b.getBoundingClientRect().top))}px`); d.show();
    } }, h('b', {}, name), this.now[k]);
    // 桌機可拖動標題列，避免蓋住要看的圖
    const head = d.firstElementChild as HTMLElement; head.addEventListener('pointerdown', (e) => {
      if ((e.target as Element).closest('button') || matchMedia('(max-width: 900px)').matches) return; const r = d.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; head.setPointerCapture(e.pointerId);
      const mv = (v: PointerEvent) => { d.style.setProperty('--wx', `${Math.max(0, Math.min(innerWidth - r.width, v.clientX - x))}px`); d.style.setProperty('--wy', `${Math.max(0, Math.min(innerHeight - 160, v.clientY - y))}px`); }, up = () => { for (const t of ['pointerup', 'pointercancel']) head.removeEventListener(t, up); head.removeEventListener('pointermove', mv); };
      head.addEventListener('pointermove', mv); for (const t of ['pointerup', 'pointercancel']) head.addEventListener(t, up);
    });
    d.addEventListener('keydown', (e) => { if (e.key === 'Escape') { d.close(); b.focus(); } }); this.wins.push(d); return b;
  }
  vsatNote(t: string, bad: boolean) { this.vs.hidden = !t; this.vs.className = `strain ${bad ? 'relax' : 'caution'}`; this.vs.replaceChildren(rich(t)); }
  set(p: DeviceParams, b: Bias, s: SweepSet, out: 'vbe' | 'ib') {
    const cb = s.vcb ?? followVcb(b), V = (v: number, d = 2) => `${v.toFixed(d)} V`, g = vbeGrid(s.v0, s.v1); this.ctl.set(p, b, { v0: s.v0, v1: s.v1, vcb: cb, vceMax: s.vceMax, dvbe: s.dvbe * 1e3 });
    this.vcbBar.replaceChildren(chips([['follow', '跟隨 operating point'], ['own', '自訂']] as const, s.vcb === null ? 'follow' : 'own', (k) => this.onSweep({ vcb: k === 'own' ? Math.min(SWEEP_RANGE.vcb[1], cb) : null }), 'Sweep 固定的 V_CB')); this.vcbBar.prepend(h('span', { class: 'hint' }, rich('Sweep 固定的 V_CB')));
    this.outBar.replaceChildren(chips([['vbe', '固定 V_BE'], ['ib', '固定 I_B']] as const, out, (k) => this.onOut(k), 'Output curve 的固定量'));
    this.vcbRow.hidden = s.vcb === null; this.stepRow.hidden = out === 'ib'; this.back.hidden = JSON.stringify(s) === JSON.stringify(DEFAULT_SWEEP);
    this.opNote.replaceChildren(rich(`V_CB = V_CE − V_BE = ${V(b.vce - b.vbe)}。用於 Doping 以外的位置圖、上方的數值，以及圖中「目前 bias」虛線。V_A 另將 V_CE 加 50 mV、固定 V_BE 求得。`));
    this.dcNote.replaceChildren(rich(`V_BE 由 ${V(s.v0)} 到 ${V(s.v1)}，共 ${g.length} 點；V_CB 固定 ${V(cb)}，V_CE 隨 V_BE 一起增加。`));
    const k = s.dvbe; this.outNote.replaceChildren(rich(out === 'vbe' ? `V_CE 由 0 到 ${s.vceMax.toFixed(1)} V，每條 ${vceGrid(s.vceMax).length} 點；共 5 條，V_BE 為 ${[-2, -1, 0, 1, 2].map((q) => Math.max(0, b.vbe + q * k).toFixed(3)).join('、')} V。` : `V_CE 由 0 到 ${s.vceMax.toFixed(1)} V，每條 ${vceGrid(s.vceMax).length} 點；共 5 條，I_B 為 operating point 的 V_BE 在 V_CE = 1 V、300 K 時之值的 0.25、0.5、1、1.5、2 倍。`));
    this.acNote.replaceChildren(rich(`沿用上面 Gummel 的 V_BE sweep 與 V_CB。每個 DC 點再把 V_BE 加 1 mV、V_CB 不變，由 ΔQ／ΔI_C 求 f_T，由 ΔQ／ΔV_BE 求 capacitance。這是 quasi-static 計算，沒有 frequency sweep；f_max 由 f_T、base resistance 與 C_μ 換算，含 parasitic 假設值。`));
    this.now.bias.replaceChildren(rich(`V_BE ${b.vbe.toFixed(3)} V、V_CE ${b.vce.toFixed(2)} V`)); this.now.param.textContent = `Self-heating ${p.selfHeat ? '開' : '關'}、v-sat ${p.vsat ? '開' : '關'}`; }
}
