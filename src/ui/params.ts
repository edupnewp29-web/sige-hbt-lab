import type { Bias, DeviceParams } from '../physics/params';
import { DEFAULT_SWEEP, SWEEP_RANGE, sweepPlan, vbeGrid, vceGrid, type SweepKind, type SweepSet, type VbeSweep } from '../physics/sweep';
import { Controls } from './controls';
import { chips, h, rich } from './dom';
/** Bias 視窗的分頁：先分 DC、AC，再分圖種 */
const PAGES = { dc: [['gummel', 'Gummel'], ['output', 'Output']], ac: [['ft', 'f_T／f_max'], ['cap', 'Capacitance']] } as const;
type Main = keyof typeof PAGES; type Page = (typeof PAGES)[Main][number][0];
const SWEEPS = [['gummel', 'dc'], ['ft', 'ft'], ['cap', 'cap']] as const satisfies readonly (readonly [Page, SweepKind])[];
/** Bias 與 Model & Parameter：各有一顆按鈕，點開獨立視窗。視窗不遮住圖表，調整時可直接看結果 */
export class ParamPanel {
  readonly el = h('div', { class: 'params' }); private ctl: Controls; private vs = h('div', { class: 'strain', role: 'note' }); private now: Record<'bias' | 'param', HTMLElement> = { bias: h('span'), param: h('span') }; private wins: HTMLDialogElement[] = [];
  private main: Main = 'dc'; private sub: { dc: 'gummel' | 'output'; ac: 'ft' | 'cap' } = { dc: 'gummel', ac: 'ft' }; private tabs = h('div'); private kind: 'model' | 'param' = 'model'; private kindBar = h('div'); private kinds: Record<'model' | 'param', HTMLElement>; private rthNote = h('p', { class: 'hint' }); private pages: Record<Page, HTMLElement>; private box = {} as Record<SweepKind, { mode: HTMLElement; rows: HTMLElement; bar: HTMLElement; vcb: HTMLElement; note: HTMLElement }>; private sw: SweepSet = DEFAULT_SWEEP;
  private outBar = h('div'); private opNote = h('p', { class: 'hint' }); private outNote = h('p', { class: 'hint' }); private stepRow: HTMLElement; private back: HTMLButtonElement;
  constructor(on: (p: Partial<DeviceParams>) => void, onBias: (b: Partial<Bias>) => void, private onSweep: (s: Partial<SweepSet>) => void, private onOut: (m: 'vbe' | 'ib') => void) {
    const c = (this.ctl = new Controls(on)), R = SWEEP_RANGE; this.stepRow = c.slider('dvbe', '相鄰曲線的 V_BE 間距', 'mV', R.dvbe[0] * 1e3, R.dvbe[1] * 1e3, 1, (v) => onSweep({ dvbe: v / 1e3 }));
    this.back = h('button', { class: 'mini', onclick: () => onSweep({ ...DEFAULT_SWEEP }) }, '所有 sweep 回到預設');
    const page = (k: SweepKind) => { const b = (this.box[k] = { mode: h('div'), bar: h('div'), vcb: c.slider(`${k}.vcb`, 'V_CB', 'V', ...R.vcb, 0.05, (v) => this.edit(k, { vcb: v }), 2), rows: h('div'), note: h('p', { class: 'hint' }) });
      b.rows.append(c.slider(`${k}.v0`, 'V_BE 起點', 'V', ...R.v0, 0.01, (v) => this.edit(k, { v0: v }), 2), c.slider(`${k}.v1`, 'V_BE 終點', 'V', ...R.v1, 0.01, (v) => this.edit(k, { v1: v }), 2), b.bar, b.vcb); return h('div', {}, b.mode, b.rows, b.note); };
    this.pages = { gummel: page('dc'), output: h('div', {}, c.slider('vceMax', 'V_CE 終點（起點 0 V）', 'V', ...R.vceMax, 0.2, (v) => onSweep({ vceMax: v }), 1), this.outBar, this.stepRow, this.outNote), ft: page('ft'), cap: page('cap') };
    this.kinds = {
      model: h('div', {}, h('h4', {}, 'Thermal'), c.check('selfHeat', 'Self-heating'), h('p', { class: 'hint' }, rich('T_j = 300 K + R_th × 輸入功率，整個元件溫度均勻。R_th 在「Parameter」設定。')),
        h('h4', {}, 'Transport'), c.check('vsat', 'Velocity saturation（Caughey–Thomas）'), c.check('geMob', 'Ge 修正 mobility'),
        h('h4', {}, 'Band structure 與材料'), c.check('bgn', 'Bandgap narrowing（Si 與 SiGe 同一模型）'), c.check('geDos', 'Ge 修正 Nc、Nv（教學假設）'), c.check('geEps', 'Ge 修正 permittivity'), h('p', { class: 'hint' }, '採 Boltzmann statistics；doping 高於約 1e19 cm⁻³ 的區域為近似。')),
      param: h('div', {}, h('h4', {}, 'Thermal'), c.param('rth', 'Thermal resistance R_th', 'K/W', 100, 20000, 0), this.rthNote,
        h('h4', {}, 'Recombination'), c.param('tau', 'SRH lifetime τ', 's', 1e-10, 1e-5, 0), h('h4', {}, 'Bandgap'), c.param('dEg', 'ΔEg 係數（×x）', 'eV', 0.5, 1, 0.01, 2), c.param('evRatio', 'ΔEv／ΔEg', '', 0.5, 1, 0.05, 2)),
    };
    this.el.append(
      this.win('bias', 'Bias', h('h4', {}, 'Operating point（單一 bias 點，DC 與 AC 共用）'), c.slider('vbe', 'V_BE', 'V', 0, 1, 0.005, (v) => onBias({ vbe: v }), 3), c.slider('vce', 'V_CE', 'V', 0, 3, 0.05, (v) => onBias({ vce: v }), 2), this.opNote,
        this.tabs, ...Object.values(this.pages), this.back),
      this.win('param', 'Model & Parameter', this.kindBar, ...Object.values(this.kinds)),
      this.vs); this.drawTabs();
  }
  /** 修改一組 sweep；AC 的兩組沒有自訂時為 null */
  private edit(k: SweepKind, d: Partial<VbeSweep>) { const s = this.sw; this.onSweep(k === 'dc' ? d : { [k]: { ...(s[k] ?? { v0: s.v0, v1: s.v1, vcb: s.vcb }), ...d } }); }
  private drawTabs() {
    const m = this.main, cur: Page = this.sub[m];
    const seg = <T extends string>(l: readonly (readonly [T, string])[], on: T, label: string, set: (k: T) => void) => h('div', { class: 'cmp-seg bias-seg', role: 'tablist', 'aria-label': label }, ...l.map(([k, n]) => h('button', { role: 'tab', class: k === on ? 'on' : '', 'aria-selected': String(k === on), onclick: () => { set(k); this.drawTabs(); } }, h('b', {}, n))));
    this.kindBar.replaceChildren(seg([['model', 'Model'], ['param', 'Parameter']] as const, this.kind, '設定類別', (k) => { this.kind = k; })); for (const k of ['model', 'param'] as const) this.kinds[k].hidden = k !== this.kind;
    this.tabs.replaceChildren(seg([['dc', 'DC'], ['ac', 'AC']] as const, m, 'Sweep 類別', (k) => { this.main = k; }),
      chips(PAGES[m] as readonly (readonly [Page, string])[], cur, (k) => { if (k === 'gummel' || k === 'output') this.sub.dc = k; else this.sub.ac = k; this.drawTabs(); }, `${m.toUpperCase()} 的圖`));
    for (const k of Object.keys(this.pages) as Page[]) this.pages[k].hidden = k !== cur;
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
    this.sw = s; const V = (v: number, d = 2) => `${v.toFixed(d)} V`, { jobs, at } = sweepPlan(s, b), val: Record<string, number> = { vceMax: s.vceMax, dvbe: s.dvbe * 1e3 };
    for (const [, k] of SWEEPS) { const q = jobs[at[k]]; val[`${k}.v0`] = q.range[0]; val[`${k}.v1`] = q.range[1]; val[`${k}.vcb`] = q.vcb; } this.ctl.set(p, b, val);
    const how: Record<SweepKind, string> = { dc: '用於 Gummel、β、I_B 組成與 T_j 圖。', ft: '用於 f_T、f_max 與 τ_EC 圖。每個點再把 V_BE 加 1 mV、V_CB 不變，由 ΔQ／ΔI_C 求 f_T；f_max 由 f_T、base resistance 與 C_μ 換算，含 parasitic 假設值。Quasi-static 計算，沒有 frequency sweep。', cap: '每個點再把 V_BE 加 1 mV、V_CB 不變，由 ΔQ／ΔV_BE 求輸入 capacitance（diffusion 與 depletion）。Quasi-static 計算，沒有 frequency sweep。' };
    for (const [, k] of SWEEPS) {
      const x = this.box[k], own: VbeSweep | null = k === 'dc' ? s : s[k], q = jobs[at[k]]; x.rows.hidden = !own; x.vcb.hidden = (own ?? s).vcb === null;
      x.mode.replaceChildren(...(k === 'dc' ? [] : [chips([['same', '同 Gummel'], ['own', '自訂']] as const, own ? 'own' : 'same', (v) => this.onSweep({ [k]: v === 'own' ? { v0: s.v0, v1: s.v1, vcb: s.vcb } : null }), 'Sweep 條件')]));
      x.bar.replaceChildren(h('span', { class: 'hint' }, rich('Sweep 固定的 V_CB')), chips([['follow', '跟隨 operating point'], ['own', '自訂']] as const, (own ?? s).vcb === null ? 'follow' : 'own', (v) => this.edit(k, { vcb: v === 'own' ? Math.min(SWEEP_RANGE.vcb[1], q.vcb) : null }), 'Sweep 固定的 V_CB'));
      x.note.replaceChildren(rich(`V_BE 由 ${V(q.range[0])} 到 ${V(q.range[1])}，共 ${vbeGrid(...q.range).length} 點；V_CB 固定 ${V(q.vcb)}，V_CE 隨 V_BE 一起增加。${how[k]}`));
    }
    this.outBar.replaceChildren(chips([['vbe', '固定 V_BE'], ['ib', '固定 I_B']] as const, out, (k) => this.onOut(k), 'Output curve 的固定量'));
    this.stepRow.hidden = out === 'ib'; this.back.hidden = JSON.stringify(s) === JSON.stringify(DEFAULT_SWEEP);
    this.opNote.replaceChildren(rich(`V_CB = V_CE − V_BE = ${V(b.vce - b.vbe)}。用於 Doping 以外的位置圖、上方的數值，以及圖中「目前 bias」虛線。V_A 另將 V_CE 加 50 mV、固定 V_BE 求得。`));
    const k = s.dvbe; this.outNote.replaceChildren(rich(out === 'vbe' ? `V_CE 由 0 到 ${s.vceMax.toFixed(1)} V，每條 ${vceGrid(s.vceMax).length} 點；共 5 條，V_BE 為 ${[-2, -1, 0, 1, 2].map((q) => Math.max(0, b.vbe + q * k).toFixed(3)).join('、')} V。` : `V_CE 由 0 到 ${s.vceMax.toFixed(1)} V，每條 ${vceGrid(s.vceMax).length} 點；共 5 條，I_B 為 operating point 的 V_BE 在 V_CE = 1 V、300 K 時之值的 0.25、0.5、1、1.5、2 倍。`));
    this.rthNote.replaceChildren(rich(`${p.selfHeat ? '' : 'Self-heating 目前關閉，R_th 不影響結果；請在「Model」開啟。'}預設 3200 K/W 為文獻中 IHP SG13G2 的值；面積不同時 thermal resistance 也不同。`));
    this.now.bias.replaceChildren(rich(`V_BE ${b.vbe.toFixed(3)} V、V_CE ${b.vce.toFixed(2)} V`)); this.now.param.textContent = `Self-heating ${p.selfHeat ? '開' : '關'}、v-sat ${p.vsat ? '開' : '關'}`; }
}
