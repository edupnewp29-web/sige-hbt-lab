import type { Bias, DeviceParams } from '../physics/params';
import { Controls } from './controls';
import { h, rich } from './dom';
/** Bias 與 Parameter：各有一顆按鈕，點開獨立視窗。視窗不遮住圖表，調整時可直接看結果 */
export class ParamPanel {
  readonly el = h('div', { class: 'params' }); private ctl: Controls; private vs = h('div', { class: 'strain', role: 'note' }); private now: Record<'bias' | 'param', HTMLElement> = { bias: h('span'), param: h('span') }; private wins: HTMLDialogElement[] = [];
  constructor(on: (p: Partial<DeviceParams>) => void, onBias: (b: Partial<Bias>) => void) {
    const c = (this.ctl = new Controls(on));
    this.el.append(
      this.win('bias', 'Bias', c.slider('vbe', 'V_BE', 'V', 0, 1, 0.005, (v) => onBias({ vbe: v }), 3), c.slider('vce', 'V_CE', 'V', 0, 3, 0.05, (v) => onBias({ vce: v }), 2)),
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
  set(p: DeviceParams, b: Bias) { this.ctl.set(p, b); this.now.bias.replaceChildren(rich(`V_BE ${b.vbe.toFixed(3)} V、V_CE ${b.vce.toFixed(2)} V`)); this.now.param.textContent = `Self-heating ${p.selfHeat ? '開' : '關'}、v-sat ${p.vsat ? '開' : '關'}`; }
}
