import type { Bias, DeviceParams } from '../physics/params';
import { Controls } from './controls';
import { h, rich } from './dom';
/** 左側面板：只有 Bias condition 與 Parameter 兩組；元件結構在 DesignPanel */
export class ParamPanel {
  readonly el = h('div', { class: 'params' }); private ctl: Controls; private vs = h('div', { class: 'strain', role: 'note' });
  constructor(on: (p: Partial<DeviceParams>) => void, onBias: (b: Partial<Bias>) => void) {
    const c = (this.ctl = new Controls(on)), group = (t: string, ...k: Node[]) => h('details', { open: true }, h('summary', {}, t), ...k);
    this.el.append(this.vs,
      group('Bias condition', c.slider('vbe', 'V_BE', 'V', 0, 1, 0.005, (v) => onBias({ vbe: v }), 3), c.slider('vce', 'V_CE', 'V', 0, 3, 0.05, (v) => onBias({ vce: v }), 2)),
      group('Parameter', h('h4', {}, 'Self-heating'), c.check('selfHeat', '開啟 self-heating'), c.param('rth', 'Thermal resistance R_th', 'K/W', 100, 20000, 0), h('p', { class: 'hint' }, rich('T_j = 300 K + R_th × 輸入功率，整個元件溫度均勻。預設 3200 K/W 為文獻中 IHP SG13G2 的值；面積不同時 thermal resistance 也不同。')),
        h('h4', {}, '材料與模型'), c.param('tau', 'SRH lifetime τ', 's', 1e-10, 1e-5, 0), c.param('dEg', 'ΔEg 係數（×x）', 'eV', 0.5, 1, 0.01, 2), c.param('evRatio', 'ΔEv／ΔEg', '', 0.5, 1, 0.05, 2), c.check('bgn', 'Bandgap narrowing（Si 與 SiGe 同一模型）'), c.check('vsat', 'Velocity saturation（Caughey–Thomas）'), c.check('geMob', 'Ge 修正 mobility'), c.check('geDos', 'Ge 修正 Nc、Nv（教學假設）'), c.check('geEps', 'Ge 修正 permittivity'), h('p', { class: 'hint' }, '採 Boltzmann statistics；doping 高於約 1e19 cm⁻³ 的區域為近似。')));
  }
  vsatNote(t: string, bad: boolean) { this.vs.hidden = !t; this.vs.className = `strain ${bad ? 'relax' : 'caution'}`; this.vs.replaceChildren(rich(t)); }
  set(p: DeviceParams, b: Bias) { this.ctl.set(p, b); }
}
