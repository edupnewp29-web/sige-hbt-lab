import { THEORY } from '../content/theory';
import { theoryView } from './theory';
import { EL_CHARTS, POS_CHARTS, elSpec, posSpec, toCsv, type ElCtx, type ElKey, type PosKey } from '../charts/defs';
import { Plot, resetShown } from '../charts/plot';
import { COEF } from '../physics/constants';
import { BASELINES, DEFAULT_BIAS, DEFAULT_PRESET, PRESETS, VSAT_WARN, noGe, type Bias, type DeviceParams, type PresetKey } from '../physics/params';
import type { OutCurve, PointResult, SweepRow } from '../solver/jobs';
import { IHP_NOTE, IHP_ROWS, IHP_SPEC } from '../content/ihp';
import { maxButton, pageButton, restore } from './fullscreen';
import { RELEASES, VERSION, VERSION_DATE } from '../content/version';
import type { Action } from '../content/types';
import { HEAT, HEAT_MAX, Scene3D, type Look } from '../three/scene';
import { advice, delayOf, fs, pct } from '../solver/delay';
import { SolverClient } from '../worker/client';
import { chips, eng, h, rich, store } from './dom';
import { CircuitView } from './circuit';
import { CompareView, QaView, TeachView, ValidateView } from './modes';
import { vsatRatio } from '../solver/extract';
import { Panel } from './panel';
import { ParamPanel } from './params';

type Mode = 'explore' | 'compare' | 'teach' | 'ckt' | 'qa' | 'theory' | 'validate';
const MODES: [Mode, string][] = [['explore', '探索'], ['compare', '比較'], ['teach', '教學'], ['ckt', '電路'], ['qa', '我的提問'], ['theory', '理論基礎'], ['validate', '驗證']];
const DISCLAIMER = '這是 1D 教學與概念驗證工具，不包含 2D current crowding、extrinsic base resistance、parasitic capacitance、avalanche breakdown、velocity overshoot 與 tunneling（f_max 與電路分頁另加寄生假設值），不能取代商用 TCAD，也不能用來預測實際製程的 f_T。';

/** 探索頁的四張主圖；每種圖只屬於一張卡片 */
type Group = 'dop' | 'band' | 'dc' | 'ac';
const POS_GROUPS: Record<'dop' | 'band', [string, PosKey[]]> = { dop: ['Doping profile', ['dop']], band: ['Band diagram', ['band', 'np', 'field', 'recomb', 'charge']] };
const EL_GROUPS: Record<'dc' | 'ac', [string, ElKey[]]> = { dc: ['DC', ['gummel', 'output', 'beta', 'ibp', 'tj']], ac: ['AC', ['ft', 'fmax', 'cap', 'tau']] };
/** 卡片標題已寫明類別，按鈕用短名 */
const SHORT: Record<string, string> = { band: 'Ec／Ev', charge: 'Δn／Δp' };
const DASH = { dop: 'dop' as PosKey, band: 'band' as PosKey, dc: 'gummel' as ElKey, ac: 'ft' as ElKey | 'd3' };
/** 對照元件：同一組參數、關閉自發熱（隨目前參數更新） */
const COLD = '自發熱關閉';
export class App {
  private p: DeviceParams = { ...PRESETS[DEFAULT_PRESET] }; private bias: Bias = { ...DEFAULT_BIAS }; private preset: string = DEFAULT_PRESET;
  private refP: DeviceParams | null = null; private refName = 'Si BJT';
  private mode: Mode = 'explore'; private pos: PosKey = 'band'; private el: ElKey = 'gummel'; private zoom: 'base' | 'all' = 'base'; private out: 'vbe' | 'ib' = 'vbe'; private norm = false; private overlay = true;
  private pt: { dev: PointResult; ref: PointResult } | null = null; private g: { dev: SweepRow[]; ref: SweepRow[] } | null = null; private o: { dev: OutCurve[]; ref: OutCurve[] } | null = null;
  private solver = new SolverClient((m) => this.setStatus('bad', `求解器錯誤：${m}`));
  private dash = { ...DASH }; private plots: Record<Group, Plot>; private bars: Record<Group, HTMLElement>; private strip = h('div', { class: 'strip' }); private dashOpts = h('div', { class: 'opts' }); private stagebox: HTMLElement; private acCard: HTMLElement; private center: HTMLElement; private scene: Scene3D; private params: ParamPanel; private posPlot: Plot; private elPlot: Plot;
  private status = h('div', { class: 'status', role: 'status', 'aria-live': 'polite' }); private metrics = h('div', { class: 'metrics' }); private posChips = h('div'); private elChips = h('div'); private cur3d = h('div', { class: 'cur3d' });
  private tabs = h('nav', { class: 'modes', 'aria-label': '模式' }); private panels: Panel[]; private mp: Panel; private cmp: CompareView; private teach: TeachView; private qa: QaView; private val: ValidateView; private ckt: CircuitView; private lazy = false; private root: HTMLElement; private lookBar = h('div', { class: 'look' }); private maxBtn = maxButton(() => this.lookBar.parentElement!, '立體圖');
  private csvBtn = h('button', { onclick: () => this.csv() }, '匯出 CSV'); private timer = 0; private t0 = 0;

  constructor(root: HTMLElement) {
    this.root = root;
    this.theme(store.get('theme') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')); this.font(+(store.get('font') ?? 1) || 1);
    const stage = h('div', { class: 'stage' });
    const top = h('header', { class: 'top' }, h('h1', {}, 'SiGe HBT／Si BJT 立體互動實驗室'), h('span', { class: 'ver', title: '版本紀錄在頁尾' }, `v${VERSION}（${VERSION_DATE}）`), this.status,
      h('div', { class: 'tools' }, h('button', { title: '縮小字體', 'aria-label': '縮小字體', onclick: () => this.font(this.fs - 0.1) }, 'A−'), h('button', { title: '放大字體', 'aria-label': '放大字體', onclick: () => this.font(this.fs + 0.1) }, 'A+'), h('button', { onclick: () => this.theme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark') }, '深／淺色'), h('button', { onclick: () => this.panels.forEach((x) => x.reset()) }, '重設版面'), pageButton(), this.csvBtn, h('button', { onclick: () => this.reset() }, '重設')));
    this.params = new ParamPanel((d) => this.set({ p: d }), (b) => this.set({ bias: b }), (k) => this.applyPreset(k));
    this.posPlot = new Plot((x) => this.cursor(x)); this.elPlot = new Plot();
    const sync = (me: 'dop' | 'band') => (x: number | null) => { this.plots[me === 'dop' ? 'band' : 'dop'].setCursor(x); if (this.in3d) this.cursor(x); };
    this.plots = { dop: new Plot(sync('dop'), true), band: new Plot(sync('band'), true), dc: new Plot(undefined, true), ac: new Plot(undefined, true) };
    this.bars = { dop: h('div'), band: h('div'), dc: h('div'), ac: h('div') };
    const card = (g: Group, name: string) => { const el: HTMLElement = h('section', { class: `panel dcard dcard-${g}`, 'aria-label': name }, h('header', { class: 'd-head' }, h('h2', {}, name), this.bars[g], maxButton(() => el, name)), this.plots[g].el); return el; };
    this.acCard = card('ac', EL_GROUPS.ac[0]); const dash = h('div', { class: 'dash' }, this.strip, card('dop', POS_GROUPS.dop[0]), card('band', POS_GROUPS.band[0]), card('dc', EL_GROUPS.dc[0]), this.acCard);
    const run = (a: Action) => this.action(a);
    this.cmp = new CompareView(this.solver, () => this.p, (k) => { if (k !== 'pin') { this.refP = null; this.refName = k === 'si' ? 'Si BJT' : COLD; } else { this.refP = { ...this.p }; this.refName = '釘選元件'; } this.solve(); });
    this.teach = new TeachView(run); this.qa = new QaView(run); this.val = new ValidateView(this.solver); this.ckt = new CircuitView(this.solver);
    const left = new Panel('left', '參數'), right = new Panel('right', '圖表'); this.mp = new Panel('mode', '比較');
    left.body.append(this.params.el);
    right.body.append(h('div', { class: 'slides' }, h('div', { class: 'card' }, h('h3', {}, '沿位置 x'), this.posChips, this.posPlot.el), h('div', { class: 'card' }, h('h3', {}, '電性'), this.elChips, this.elPlot.el)));
    this.panels = [left, right, this.mp];
    const foot = h('footer', { class: 'foot' }, h('p', {}, rich(DISCLAIMER)), h('details', {}, h('summary', {}, `版本紀錄（目前 v${VERSION}）`), h('ul', { class: 'rel' }, ...RELEASES.map((r) => h('li', {}, h('b', {}, `v${r.v}`), `　${r.date}　${r.notes}`)))), h('details', { id: 'ihp-src' }, h('summary', {}, 'IHP 預設元件：規格、來源與推估'), h('p', {}, IHP_NOTE), h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ...['參數', '採用值', '性質', '說明與來源'].map((t) => h('th', {}, t)))), h('tbody', {}, ...IHP_ROWS.map((r) => h('tr', {}, ...r.map((t) => h('td', {}, rich(t)))))))), h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ...['公開數據（實測或文獻模擬）', '數值', '來源'].map((t) => h('th', {}, t)))), h('tbody', {}, ...IHP_SPEC.map((r) => h('tr', {}, ...r.map((t) => h('td', {}, rich(t))))))))), h('details', {}, h('summary', {}, '係數與來源'), h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ...['說明', '數值', '單位', '來源'].map((t) => h('th', {}, t)))), h('tbody', {}, ...Object.values(COEF).map((c) => h('tr', {}, h('td', {}, c.desc), h('td', {}, String(c.value)), h('td', {}, c.unit), h('td', {}, c.src))))))));
    this.stagebox = h('div', { class: 'stagebox' }, stage, this.metrics, this.lookBar, this.cur3d);
    this.center = h('div', { class: 'center' }, this.stagebox, this.mp.el);
    root.append(top, h('main', { class: 'grid' }, left.el, dash, this.center, right.el), foot, this.tabs);
    this.scene = new Scene3D(stage, (x) => { this.cursor(x); for (const [q] of this.posViews()) q.setCursor(x); });
    const m0 = location.hash.slice(1) as Mode; this.setMode(MODES.some((v) => v[0] === m0) ? m0 : 'explore'); this.solve(true);
    addEventListener('hashchange', () => this.hash());
  }
  private hash() { const m = location.hash.slice(1) as Mode; if (MODES.some((v) => v[0] === m) && m !== this.mode) this.setMode(m); }
  private fs = 1;
  private font(v: number) { this.fs = Math.round(Math.max(0.8, Math.min(1.6, v)) * 10) / 10; document.documentElement.style.setProperty('--fs', String(this.fs)); store.set('font', String(this.fs)); }
  private theme(t: string) { document.documentElement.dataset.theme = t; store.set('theme', t); if (this.pt) { this.draw3d(); this.drawLook(); } }
  private setStatus(k: 'ok' | 'bad' | 'busy', t: string) { this.status.className = `status ${k}`; this.status.textContent = t; }
  private setMode(m: Mode) { restore();
    this.mode = m; if (m === 'explore') this.strip.replaceChildren(this.metrics, this.dashOpts); else this.stagebox.append(this.metrics); this.place3d(); history.replaceState(null, '', `#${m}`); this.root.dataset.mode = m;
    this.tabs.replaceChildren(...MODES.map(([k, n]) => h('button', { class: k === m ? 'on' : '', 'aria-current': k === m ? 'page' : undefined, onclick: () => this.setMode(k) }, n)));
    this.mp.el.hidden = m === 'explore'; this.mp.el.querySelector('h2')!.textContent = MODES.find((v) => v[0] === m)![1];
    const v = { explore: null, compare: this.cmp.el, teach: this.teach.el, qa: this.qa.el, theory: m === 'theory' ? theoryView(THEORY) : null, ckt: this.ckt.el, validate: this.val.el }[m]; this.mp.body.replaceChildren(...(v ? [v] : [])); if (m === 'validate') this.val.start(); if (m === 'ckt') this.ckt.solve(this.p, this.bias); else if (this.lazy) this.sweeps();
    if (this.needOut && !this.o && !this.lazy && m !== 'ckt') this.sendOutput();
    this.drawLook(); this.drawChips(); this.drawAll();
  }
  /** 探索頁的立體圖是 AC 卡片的一個分頁；教學與提問頁則在中央上方 */
  private get in3d() { return this.mode === 'explore' && this.dash.ac === 'd3'; }
  private place3d() { this.plots.ac.el.hidden = this.in3d; if (this.in3d) this.acCard.append(this.stagebox); else if (this.stagebox.parentElement !== this.center) this.center.prepend(this.stagebox); }
  private get showRef() { return this.mode === 'compare' || this.overlay; }
  private fresh = false;
  private reset() { this.fresh = true; this.p = { ...PRESETS[DEFAULT_PRESET] }; this.bias = { ...DEFAULT_BIAS }; this.preset = DEFAULT_PRESET; this.refP = null; this.refName = 'Si BJT'; this.pos = 'band'; this.el = 'gummel'; this.dash = { ...DASH }; this.zoom = 'base'; this.out = 'vbe'; this.norm = false; this.overlay = true; resetShown(true); this.scene.reset(); this.place3d(); this.drawLook(); this.drawChips(); this.solve(); }
  private applyPreset(k: PresetKey) { this.fresh = true; if (k === DEFAULT_PRESET) this.bias = { ...DEFAULT_BIAS }; this.p = { ...PRESETS[k] }; this.preset = k; this.solve(); }
  private set(d: { p?: Partial<DeviceParams>; bias?: Partial<Bias> }) { if (d.p) { this.p = { ...this.p, ...d.p }; this.preset = ''; } if (d.bias) this.bias = { ...this.bias, ...d.bias }; this.solve(); }
  private action(a: Action) { restore(); resetShown(false);
    // 教學與提問的數字以 BASELINES 為條件；重現時沿用，介面 preset 則預設開啟 velocity saturation
    if (a.preset) { this.p = { ...BASELINES[a.preset] }; this.preset = a.p || a.preset !== 'IHP' ? '' : a.preset; } if (a.p) this.p = { ...this.p, ...a.p }; if (a.bias) this.bias = { ...this.bias, ...a.bias };
    if (a.ref === 'cold') { this.refP = null; this.refName = COLD; } else if (a.ref === 'si' || !a.ref) { this.refP = null; this.refName = 'Si BJT'; } else { this.refP = { ...BASELINES[a.ref.preset ?? 'A'], ...a.ref.p }; this.refName = a.ref.name; }
    this.overlay = !!a.ref; if (a.pos) this.pos = a.pos; if (a.el) this.el = a.el; if (a.zoom) this.zoom = a.zoom; if (a.out) this.out = a.out; this.norm = !!a.norm;
    this.drawChips(); this.solve();
  }
  private refParams() { return this.refP ?? (this.refName === COLD ? { ...this.p, selfHeat: false } : noGe(this.p)); }

  /** 單點立即送出（worker 只保留最新）；sweep 延後 220 ms */
  private solve(first = false) {
    this.params.set(this.p, this.bias, this.preset); this.cmp.invalidate(); this.t0 = performance.now(); if (this.mode === 'ckt') this.ckt.solve(this.p, this.bias, this.fresh); this.fresh = false;
    this.csvBtn.disabled = true; this.setStatus('busy', '計算中…'); this.busyPos(true); this.busyEl(true);
    this.solver.send({ ch: 'point', p: this.p, ref: this.refParams(), bias: this.bias }, (r) => {
      if (r.error || !r.point) { this.pt = null; this.setStatus('bad', `未收斂：${r.error ?? '無結果'}`); this.drawAll(); return; }
      this.pt = r.point; const { dev, ref } = r.point, ms = (performance.now() - this.t0).toFixed(0);
      this.setStatus(dev.ok ? 'ok' : 'bad', !dev.ok ? `⚠ ${dev.status}` : !ref.ok && this.showRef ? `✓ ${dev.status}；⚠ 對照元件${ref.runaway ? '熱失控' : '未收斂'}` : `✓ ${dev.status}・${ms} ms`);
      this.busyPos(false); this.draw3d(); this.drawPos(); this.drawMetrics(); this.cmp.set(dev, ref, this.refName);
    });
    clearTimeout(this.timer); this.timer = window.setTimeout(() => this.sweeps(), first ? 0 : 220);
  }
  private vcb() { return Math.max(0, Math.round((this.bias.vce - this.bias.vbe) * 100) / 100); }
  private sweeps() {
    // 電路分頁不顯示 sweep 圖，離開時再補算
    if (this.mode === 'ckt') { this.lazy = true; this.g = null; this.o = null; return; } this.lazy = false;
    this.busyEl(true);
    this.solver.send({ ch: 'gummel', p: this.p, ref: this.refParams(), vcb: this.vcb() }, (r) => { this.g = r.gummel ?? null; if (r.done || r.error) this.csvBtn.disabled = false; this.cmp.setSweep(r.done ? this.g : null, this.vcb()); if (r.done) this.busyEl(false, 'sweep'); this.drawEl(); });
    if (this.needOut) this.sendOutput(); else this.o = null;
  }
  /** 目前畫面上的電性圖：探索頁兩張，其他頁一張 */
  private elViews(): [Plot, ElKey][] { return this.mode === 'explore' ? [[this.plots.dc, this.dash.dc], ...(this.dash.ac === 'd3' ? [] : [[this.plots.ac, this.dash.ac] as [Plot, ElKey]])] : [[this.elPlot, this.el]]; }
  private posViews(): [Plot, PosKey][] { return this.mode === 'explore' ? [[this.plots.dop, this.dash.dop], [this.plots.band, this.dash.band]] : [[this.posPlot, this.pos]]; }
  private get needOut() { return this.elViews().some((v) => v[1] === 'output'); }
  private busyPos(b: boolean) { for (const p of [this.posPlot, this.plots.dop, this.plots.band]) p.busy(b); }
  private busyEl(b: boolean, only?: 'sweep' | 'output') { if (b && !only) for (const p of [this.elPlot, this.plots.dc, this.plots.ac]) p.busy(true); else { const on = this.elViews(); for (const p of [this.elPlot, this.plots.dc, this.plots.ac]) { const v = on.find((q) => q[0] === p); if (!v || !only || (v[1] === 'output') === (only === 'output')) p.busy(b && !!v); } } }
  private sendOutput() { this.o = null; this.busyEl(true, 'output'); this.solver.send({ ch: 'output', p: this.p, ref: this.refParams(), bias: this.bias, mode: this.out }, (r) => { this.o = r.output ?? { dev: [], ref: [] }; if (this.needOut) { this.busyEl(false, 'output'); this.drawEl(); } }); }

  private drawAll() { if (this.pt) { this.draw3d(); this.cmp.set(this.pt.dev, this.pt.ref, this.refName); } this.drawPos(); this.drawEl(); this.drawMetrics(); }
  /** 探索頁看延遲；教學與提問頁的說明文字對應結構圖與粒子 */
  private looks: Record<'delay' | 'struct', Look> = { delay: { delay: true, cut: true, dep: false, particles: false, band: false }, struct: { delay: false, cut: true, dep: true, particles: true, band: true } };
  private draw3d() { if (!this.in3d && this.mode !== 'teach' && this.mode !== 'qa') return; this.scene.compact = true; if (this.pt) this.scene.set(this.pt.dev, null, ['目前元件', this.refName], document.documentElement.dataset.theme === 'dark'); }
  private seriesId(k: string) { return this.mode === 'explore' ? `x:${k}` : k; }
  private drawPos() { for (const [plot, k] of this.posViews()) this.drawPos1(plot, k); }
  private drawPos1(plot: Plot, key: PosKey) {
    const t = POS_CHARTS.find((c) => c[0] === key)![1]; if (!this.pt) return plot.message(t, '計算中…');
    const struct = key === 'ge' || key === 'dop';
    if (!this.pt.dev.ok && !struct) return plot.message(t, this.pt.dev.runaway ? '熱失控：沒有熱穩態解，不顯示曲線。請降低 V_BE、V_CE 或熱阻。' : '未收斂：不顯示曲線。請降低偏壓或把參數調離極端值。');
    plot.set(posSpec(key, { dev: this.pt.dev, ref: this.showRef && this.pt.ref.ok ? this.pt.ref : null, refName: this.refName, zoom: this.zoom, zero: this.mode === 'explore' }), this.seriesId(key));
  }
  private drawEl() { for (const [plot, k] of this.elViews()) this.drawEl1(plot, k); }
  private drawEl1(plot: Plot, key: ElKey) {
    const t = EL_CHARTS.find((c) => c[0] === key)![1]; if (!this.g || (key === 'output' && !this.o)) return plot.message(t, '計算中…');
    if (key === 'output' ? !this.o!.dev.length : !this.g.dev.some((r) => r.ok)) return plot.message(t, '未收斂：沒有可用的 sweep 結果。');
    const c: ElCtx = { g: this.g, o: this.o, p: this.p, showRef: this.showRef, refName: this.refName, vbe: this.bias.vbe, vce: this.bias.vce, vcb: this.vcb(), ic: this.pt?.dev.ok ? this.pt.dev.metrics.ic : NaN, outMode: this.out, norm: this.norm }, s = elSpec(key, c);
    if (key === 'tau') { const D = this.pt && delayOf(this.pt.dev); if (D) s.note = `目前偏壓最慢的是 ${D.top.name}：${fs(D.top.tau)}，占總延遲 ${fs(D.total)} 的 ${pct(D.top.share)}。${advice(D)} ${s.note ?? ''}`; }
    if (key === 'fmax') { const H = this.pt?.dev.hf; if (H && isFinite(H.fmax)) s.note = `目前偏壓 f_max ${eng(H.fmax, 'Hz')}，同寄生下 f_T ${eng(H.ft ?? NaN, 'Hz')}（「f_T」圖不含寄生與 C_μ，因此較高）。${s.note ?? ''}`; }
    const pts = key === 'output' ? this.o!.dev.flatMap((q) => q.pts) : this.g.dev, nr = pts.filter((q) => q.runaway).length, nc = pts.filter((q) => !q.ok && !q.runaway).length; if (nr) s.note = `⚠ 有 ${nr} 個偏壓點熱失控（沒有熱穩態解），不畫出。${s.note ?? ''}`;
    if (nc) s.note = `⚠ 有 ${nc} 個偏壓點未收斂，曲線在該處斷開。${s.note ?? ''}`;
    else if (key !== 'output' && [...this.g.dev, ...(this.showRef ? this.g.ref : [])].some((r) => r.alt)) s.note = `△ 曲線中的突跳是 S 形 I–V（base punch-through 後的雙穩態）：往上與往下掃描會得到不同解。${s.note ?? ''}`;
    plot.set(s, this.seriesId(key));
  }
  private drawMetrics() {
    const d = this.pt?.dev; if (!d) return; const m = d.metrics, it: [string, string][] = d.ok ? [['I_C', eng(m.ic, 'A')], ['I_B', eng(m.ib, 'A')], ['β', isFinite(m.beta) ? m.beta.toPrecision(3) : '—'], ['V_A', eng(m.va, 'V')], ['τ_B', eng(m.tauB, 's')], ['f_T', eng(m.fT, 'Hz')], ...(this.mode === 'explore' ? [['f_max', eng(d.hf?.fmax ?? NaN, 'Hz')] as [string, string]] : []), ['R_B,sheet', `${eng(m.rbs, 'Ω')}/□`]] : [['狀態', d.runaway ? '熱失控' : '未收斂']];
    if (d.ok && this.p.selfHeat) it.push(['T_j', `${m.tj.toFixed(1)} K`], ['P', eng(m.pow, 'W')]);
    const vr = vsatRatio(m.ic, this.p.Nc);
    this.params.vsatNote(this.p.vsat ? '' : d.ok && vr > VSAT_WARN ? `⚠ Velocity saturation 已關閉，但 I_C 已達 q·v_sat·N_C 的 ${(vr * 100).toFixed(0)}%。這個電流下 mobility 模型會高估速度，I_C、β 與 f_T 不可信，請開啟。` : '△ Velocity saturation 已關閉（教學與提問的範例沿用這個條件）。低電流時影響不大，高電流時請開啟。', !this.p.vsat && d.ok && vr > VSAT_WARN);
    this.metrics.replaceChildren(...[...it.map(([k, v]) => h('div', {}, h('span', {}, rich(k)), h('b', {}, v))), ...(!this.p.vsat && d.ok && vr > VSAT_WARN ? [h('div', { class: 'warnbox' }, '⚠ 電流過高，請開啟 velocity saturation')] : [])]); if (this.mode === 'explore' && (this.dash.ac === 'tau' || this.dash.ac === 'fmax')) this.drawEl1(this.plots.ac, this.dash.ac);
  }
  private drawLook() {
    const L = (this.scene.look = this.looks[this.mode === 'explore' ? 'delay' : 'struct']), t = (k: keyof typeof L, n: string) => h('button', { class: L[k] ? 'on' : '', 'aria-pressed': String(L[k]), onclick: () => { L[k] = !L[k]; this.scene.refresh(); this.drawLook(); } }, n);
    this.lookBar.replaceChildren(t('delay', '延遲著色'), t('cut', '剖開'), t('dep', 'Depletion region'), t('band', 'Ec 地形'), t('particles', '粒子'), h('button', { onclick: () => this.scene.reset() }, '重設視角'), this.maxBtn);
    if (L.delay) { const c = HEAT[document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light']; this.lookBar.append(h('p', { class: 'hint' }, '占總延遲　0% ', h('i', { class: 'ramp', style: `background:linear-gradient(90deg,${c.join(',')})` }), ` ${HEAT_MAX * 100}% 以上。`, rich('與「τ_EC 分解」同一組數字；base 為小訊號值，大於上方穩態的 τ_B。Base 區放大顯示。'))); return; }
    this.lookBar.append(h('p', { class: 'hint' }, h('i', { class: 'dot e' }), 'electron　', h('i', { class: 'dot hh' }), 'hole　', h('i', { class: 'dot ge' }), 'Ge 含量　', h('i', { class: 'dot dp' }), 'depletion。粒子為示意，數量與速度隨 log(I) 變化；base 區放大顯示。'));
  }
  private drawChips() {
    const range = () => h('button', { class: 'mini', onclick: () => { this.zoom = this.zoom === 'base' ? 'all' : 'base'; this.drawChips(); this.drawPos(); } }, this.zoom === 'base' ? '顯示全元件' : '放大 base'), over = () => this.mode !== 'compare' && h('button', { class: `mini ${this.overlay ? 'on' : ''}`, 'aria-pressed': String(this.overlay), onclick: () => { this.overlay = !this.overlay; this.drawChips(); this.drawPos(); this.drawEl(); } }, '疊上對照元件（虛線）');
    const out = (k: ElKey) => (k === 'output' ? [h('button', { class: 'mini', onclick: () => { this.out = this.out === 'vbe' ? 'ib' : 'vbe'; this.drawChips(); this.sendOutput(); this.drawEl(); } }, rich(this.out === 'vbe' ? '改為固定 I_B' : '改為固定 V_BE')), h('button', { class: `mini ${this.norm ? 'on' : ''}`, 'aria-pressed': String(this.norm), onclick: () => { this.norm = !this.norm; this.drawChips(); this.drawEl(); } }, rich('歸一化（比較 V_A）'))] : []);
    if (this.mode === 'explore') {
      const only = <K extends string>(l: readonly (readonly [K, string])[], ks: K[]) => ks.map((k) => [k, SHORT[k] ?? l.find((c) => c[0] === k)![1]] as const);
      for (const g of ['dop', 'band'] as const) this.bars[g].replaceChildren(POS_GROUPS[g][1].length < 2 ? '' : chips(only<PosKey>(POS_CHARTS, POS_GROUPS[g][1]), this.dash[g], (k) => { this.dash[g] = k; this.drawChips(); this.drawPos(); }, POS_GROUPS[g][0]));
      this.bars.dc.replaceChildren(chips(only<ElKey>(EL_CHARTS, EL_GROUPS.dc[1]), this.dash.dc, (k) => { this.dash.dc = k; this.drawChips(); if (k === 'output' && !this.o) this.sendOutput(); this.drawEl(); }, EL_GROUPS.dc[0]), ...out(this.dash.dc));
      this.bars.ac.replaceChildren(chips<ElKey | 'd3'>([...only<ElKey>(EL_CHARTS, EL_GROUPS.ac[1]), ['d3', '3D 延遲']], this.dash.ac, (k) => { this.dash.ac = k; this.place3d(); this.drawChips(); if (k === 'd3') { this.drawLook(); this.draw3d(); } else this.drawEl(); }, EL_GROUPS.ac[0]));
      this.dashOpts.replaceChildren(range(), over() || ''); return;
    }
    this.posChips.replaceChildren(chips(POS_CHARTS, this.pos, (k) => { this.pos = k; this.drawChips(); this.drawPos(); }, '位置圖'), h('div', { class: 'opts' }, range(), over()));
    this.elChips.replaceChildren(chips(EL_CHARTS, this.el, (k) => { this.el = k; this.drawChips(); if (k === 'output' && !this.o) this.sendOutput(); else this.elPlot.busy(false); this.drawEl(); }, '電性圖'), h('div', { class: 'opts' }, ...out(this.el)));
  }
  private cursor(x: number | null) {
    this.scene.cursor(x); const q = this.pt?.dev; if (x == null || !q?.ok) { this.cur3d.textContent = ''; return; }
    const a = q.profile.x; let i = 0; while (i < a.length - 2 && a[i + 1] < x) i++; const e = (v: number) => v.toExponential(2).replace('e+', 'e'), pr = q.profile;
    this.cur3d.textContent = `x ${x.toFixed(1)} nm・Ge ${(pr.ge[i] * 100).toFixed(1)}%・n ${e(pr.n[i])}・p ${e(pr.p[i])} cm⁻³・E ${pr.Ees[i].toFixed(1)} kV/cm`;
  }
  private csv() {
    const b = new Blob(['\ufeff', toCsv(this.pt?.dev ?? null, this.g, this.o, this.preset ? `preset ${this.preset}` : 'custom')], { type: 'text/csv;charset=utf-8' }), u = URL.createObjectURL(b), a = h('a', { href: u, download: `hbt-lab_VBE${this.bias.vbe.toFixed(3)}_VCE${this.bias.vce.toFixed(2)}.csv` }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  }
}
