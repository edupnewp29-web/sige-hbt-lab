import type { Bias, DeviceParams } from '../physics/params';
import type { SolverClient } from '../worker/client';
import { Plot, type Series, type Spec } from '../charts/plot';
import { COL } from '../charts/defs';
import { GEO, toHbt, type Geometry, type Intrinsic } from '../circuit/fromSolver';
import { at, cmuTot, cpiTot, fmax, fmaxApprox, fT, parallel, rb, type Hbt } from '../circuit/hbt';
import { evaluate, fmtD, fmtU, sensitivity, SET0, sized, targetIc, type Eval, type Kind, type Metric, type Ranking } from '../circuit/limits';
import { lna, lnaSweep, MILLER_RL, type Lna } from '../circuit/lna';
import { diffDC, diffGain } from '../circuit/diffpair';
import { pairY, vco } from '../circuit/vco';
import { pa } from '../circuit/pa';
import { BW_RATIO, driver, drvGain, drvTail, tia, tiaZ } from '../circuit/cpo';
import { diffSvg, drvSvg, lnaSvg, paSvg, tiaSvg, vcoSvg } from '../circuit/diagrams';
import { kirkFrom, SG, sgFt, sgHbt, sgKirk, sgNfmin, vbeMax, type Kirk } from '../circuit/sg13g2';
import { KB, QE } from '../circuit/net';
import { abs } from '../circuit/cplx';
import { CKT, DEV_GLOSS, NOISE_NOTE, SCOPE } from '../content/circuits';
import { SG_SPEC } from '../content/ihp';
import { chips, eng, h, rich } from './dom';
import { merge, oneOf } from '../update/keep';

type Src = 'A' | 'B' | 'C';
const KINDS: [Kind, string][] = [['lna', 'Cascode LNA'], ['diff', 'Differential pair'], ['vco', 'LC VCO'], ['pa', 'Power amplifier'], ['tia', 'TIA（CPO）'], ['drv', 'Modulator driver（CPO）']];
const dB = (v: number) => 10 * Math.log10(v), pc = (a: number, b: number) => { const r = (a / b - 1) * 100; return !isFinite(r) ? '—' : Math.abs(r) < 0.05 ? '不變' : `${r > 0 ? '+' : '−'}${Math.abs(r).toPrecision(3)}%`; };
const n3 = (v: number) => String(+v.toPrecision(3));
const card = (t: string, ...k: (Node | false)[]) => h('section', { class: 'ck' }, h('h3', {}, rich(t)), ...k);
const table = (head: string[], rows: (string | Node)[][], cls = '') => h('div', { class: 'scroll' }, h('table', { class: cls }, h('thead', {}, h('tr', {}, ...head.map((t) => h('th', {}, rich(t))))), h('tbody', {}, ...rows.map((r) => h('tr', {}, ...r.map((c, i) => h(i ? 'td' : 'th', {}, typeof c === 'string' ? rich(c) : c)))))));
interface Snap { i: Intrinsic; h: Hbt; p: DeviceParams }

export class CircuitView {
  readonly el = h('div', { class: 'ckt-v' });
  private kind: Kind = 'lna'; private src: Src = 'A'; private S = SET0(); private g: Geometry = { ...GEO }; private lock = true; private sg = { vbe: 0.9, vce: 1.2, m: 1 };
  private p: DeviceParams | null = null; private bias: Bias | null = null; private target: number | null = null; private i: Intrinsic | null = null; private base: Snap | null = null; private kirk: Kirk | null = null; private kKey = ''; private metric = 0;
  private srcBox = h('div'); private kindBox = h('div'); private dia = h('div', { class: 'fig dia' }); private use = h('p', { class: 'core' }); private stat = h('p', { class: 'cstat', role: 'status' }); private cards = h('div', { class: 'cards' }); private lim = h('div', { class: 'limbox' }); private charts = h('div', { class: 'cplots' }); private set = h('div'); private devBox = h('div'); private diff = h('div'); private nb = h('div'); private extra = h('div'); private gloss = h('div'); private spec = h('div');
  private plots = [new Plot(), new Plot(), new Plot()]; private nbKey = ''; private raf = 0; private left: HTMLElement; private right: HTMLElement;
  constructor(private c: SolverClient) {
    this.left = h('div', { class: 'cl' }, h('section', { class: 'ck' }, this.dia, this.use, this.stat, this.cards), this.lim, this.charts, this.extra, this.gloss);
    this.right = h('div', { class: 'cr' }, this.set, this.devBox, this.diff, this.nb, this.spec);
    this.el.append(h('p', { class: 'scope' }, rich(`△ ${SCOPE}`)), h('div', { class: 'lab' }, '元件來源'), this.srcBox, h('div', { class: 'lab' }, '電路'), this.kindBox, h('div', { class: 'cgrid' }, this.left, this.right));
    for (const p of this.plots) p.tool = h('button', { class: 'mini', title: '只重設這張圖', onclick: () => p.resetSelf() }, '重設');
    this.charts.append(...this.plots.map((p) => h('section', { class: 'ck' }, p.el))); this.plots[2].el.parentElement!.hidden = false;
  }
  /** 更新版本前暫存、更新後還原的設定 */
  dump() { return { kind: this.kind, src: this.src, S: this.S, g: this.g, sg: this.sg, lock: this.lock, target: this.target, bias: this.bias }; }
  load(v: unknown, bias: Bias) {
    const o = (v ?? {}) as Record<string, unknown>; this.kind = oneOf(o.kind, KINDS.map((k) => k[0]), this.kind); this.src = oneOf(o.src, ['A', 'B', 'C'] as const, this.src); this.S = merge(this.S, o.S); this.g = merge(this.g, o.g); this.sg = merge(this.sg, o.sg); this.lock = oneOf(o.lock, [true, false], true);
    const b = o.bias as Bias | null; if (b && b.vbe === bias.vbe && b.vce === bias.vce && typeof o.target === 'number' && o.target > 0) { this.bias = { ...bias }; this.target = o.target; }
  }
  /** 元件或偏壓改變時呼叫。偏壓改變會更新目標 I_C；只改元件時沿用原目標（電路以電流偏壓） */
  solve(p: DeviceParams, bias: Bias, retarget = false) {
    const nb = !this.bias || bias.vbe !== this.bias.vbe || bias.vce !== this.bias.vce || retarget; this.p = p; this.bias = { ...bias }; if (nb) this.target = null;
    this.c.send({ ch: 'ckt', p, bias, ic: this.lock && this.target ? this.target : undefined }, (r) => {
      this.i = r.ckt ?? null; if (this.i?.ok && !this.target) this.target = this.i.ic;
      if (this.i?.ok && !this.base) this.rebase(); this.draw();
    });
    const vcb = Math.max(0, +(bias.vce - bias.vbe).toFixed(2)), k = JSON.stringify([p, vcb]); if (k !== this.kKey) { this.kKey = k; this.kirk = null; this.c.send({ ch: 'kirk', p, vcb }, (r) => { this.kirk = r.kirk ? kirkFrom(r.kirk) : null; if (this.kind === 'pa' && this.src === 'A') this.draw(); }); }
    this.draw();
  }
  private rebase() { if (this.i?.ok && this.p) { const hb = toHbt(this.i, this.g); this.base = { i: this.i, h: hb, p: { ...this.p } }; } }
  private hbt(): Hbt | null { if (this.src === 'A') return this.i?.ok ? toHbt(this.i, this.g) : null; if (this.src === 'B') { const q = sgHbt(this.sg.vbe, this.sg.vce); return q && parallel(q, this.sg.m); } return null; }
  private redraw() { cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(() => this.draw()); }
  private slider(name: string, unit: string, a: number, b: number, step: number, get: () => number, set: (v: number) => void, k = 1, dig = 0, note = '') {
    const log = step === 0, f = (v: number) => (log ? String(+v.toPrecision(3)) : v.toFixed(dig)), v0 = get() / k, n = h('input', { type: 'text', inputmode: 'decimal', class: 'num', value: f(v0), 'aria-label': `${name} 數值` }), r = h('input', { type: 'range', min: log ? Math.log10(a) : a, max: log ? Math.log10(b) : b, step: log ? 0.005 : step, 'aria-label': `${name}（${unit}）` });
    const fill = () => r.style.setProperty('--f', `${((+r.value - +r.min) / (+r.max - +r.min)) * 100}%`); r.value = String(log ? Math.log10(v0) : v0); fill();
    r.addEventListener('input', () => { const v = log ? +(10 ** +r.value).toPrecision(3) : +r.value; n.value = f(v); set(v * k); fill(); this.redraw(); });
    n.addEventListener('change', () => { const v = parseFloat(n.value); if (isFinite(v)) { const w = Math.max(a, Math.min(b, v)); r.value = String(log ? Math.log10(w) : w); n.value = f(w); set(w * k); fill(); this.redraw(); } });
    return h('label', { class: 'row' }, h('span', { class: 'nm' }, rich(name), note && h('small', {}, note)), h('span', { class: 'val' }, n, h('em', {}, unit)), r);
  }
  private built = '';
  private settings() {
    const k = `${this.kind}${this.src}`; if (k === this.built) return; this.built = k; const S = this.S, T = '教學假設', L: Node[] = [];
    const s = this.slider.bind(this);
    if (this.kind === 'lna') L.push(s('中心頻率', 'GHz', 10, 300, 1, () => S.lna.f0, (v) => (S.lna.f0 = v), 1e9), s('Matching 的 Q', '', 5, 100, 1, () => S.lna.Q, (v) => (S.lna.Q = v), 1, 0, T), s('Emitter inductance L_E', 'pH', 0, 20, 0.5, () => S.lna.le, (v) => (S.lna.le = v), 1e-12, 1), s('電源電壓', 'V', 1, 5, 0.1, () => S.lna.vcc, (v) => (S.lna.vcc = v), 1, 1), h('div', {}, chips([['noise', 'Noise match'], ['gain', 'Gain match']] as const, S.lna.goal, (v) => { S.lna.goal = v; this.built = ''; this.draw(); }, 'matching 目標')));
    if (this.kind === 'diff') L.push(s('Tail current', 'mA', 0.2, 40, 0, () => S.diff.itail, (v) => (S.diff.itail = v), 1e-3), s('Load resistance R_L', 'Ω', 10, 500, 0, () => S.diff.rl, (v) => (S.diff.rl = v)), s('Load capacitance C_L', 'fF', 1, 200, 0, () => S.diff.cl, (v) => (S.diff.cl = v), 1e-15), s('前級輸出 resistance R_S', 'Ω', 5, 500, 0, () => S.diff.rs, (v) => (S.diff.rs = v)), s('電源電壓', 'V', 1, 5, 0.1, () => S.diff.vcc, (v) => (S.diff.vcc = v), 1, 1));
    if (this.kind === 'vco') L.push(s('Oscillation frequency', 'GHz', 10, 300, 1, () => S.vco.f0, (v) => (S.vco.f0 = v), 1e9), s('Differential inductance L', 'pH', 3, 300, 0, () => S.vco.l, (v) => (S.vco.l = v), 1e-12, 0, T), s('Tank 的 Q', '', 3, 50, 1, () => S.vco.Q, (v) => (S.vco.Q = v), 1, 0, T), s('Buffer capacitance（每側）', 'fF', 0.5, 50, 0, () => S.vco.cbuf, (v) => (S.vco.cbuf = v), 1e-15, 0, T), s('振幅上限', 'V', 0.1, 2, 0.05, () => S.vco.vmax, (v) => (S.vco.vmax = v), 1, 2, T), s('Leeson noise factor F', '', 1, 30, 0, () => S.vco.F, (v) => (S.vco.F = v), 1, 0, '使用者輸入'), s('Offset 頻率', 'MHz', 0.1, 100, 0, () => S.vco.df, (v) => (S.vco.df = v), 1e6), s('電源電壓', 'V', 1, 5, 0.1, () => S.vco.vcc, (v) => (S.vco.vcc = v), 1, 1));
    if (this.kind === 'pa') L.push(s('工作頻率', 'GHz', 1, 300, 1, () => S.pa.f0, (v) => (S.pa.f0 = v), 1e9), s('BV_CEO', 'V', 1, 10, 0.05, () => S.pa.bv, (v) => (S.pa.bv = v), 1, 2, '輸入值'), s('Knee voltage（不含 r_e、r_c）', 'V', 0.1, 1, 0.05, () => S.pa.vknee, (v) => (S.pa.vknee = v), 1, 2, T));
    if (this.kind === 'tia') L.push(s('每顆 I_C', 'mA', 0.2, 20, 0, () => S.tia.ic, (v) => (S.tia.ic = v), 1e-3), s('Feedback resistance R_F', 'Ω', 50, 5000, 0, () => S.tia.rf, (v) => (S.tia.rf = v), 1, 0, T), s('Load resistance R_L', 'Ω', 20, 1000, 0, () => S.tia.rl, (v) => (S.tia.rl = v), 1, 0, T), s('Photodetector capacitance C_PD', 'fF', 5, 300, 0, () => S.tia.cpd, (v) => (S.tia.cpd = v), 1e-15, 0, T), s('Load capacitance C_L', 'fF', 1, 100, 0, () => S.tia.cl, (v) => (S.tia.cl = v), 1e-15, 0, T), s('資料率（NRZ）', 'Gb/s', 1, 200, 1, () => S.tia.rate, (v) => (S.tia.rate = v), 1e9, 0, T), s('電源電壓', 'V', 1, 5, 0.1, () => S.tia.vcc, (v) => (S.tia.vcc = v), 1, 1));
    if (this.kind === 'drv') L.push(s('Differential swing 目標 V_pp', 'V', 0.2, 6, 0.1, () => S.drv.vpp, (v) => (S.drv.vpp = v), 1, 1, T), s('Driver load R_L', 'Ω', 20, 200, 0, () => S.drv.rl, (v) => (S.drv.rl = v)), s('Modulator termination resistance（單端）', 'Ω', 20, 1000, 0, () => S.drv.rm, (v) => (S.drv.rm = v), 1, 0, T), s('Modulator capacitance（單端）', 'fF', 1, 300, 0, () => S.drv.cm, (v) => (S.drv.cm = v), 1e-15, 0, T), s('前級輸出 resistance R_S', 'Ω', 5, 200, 0, () => S.drv.rs, (v) => (S.drv.rs = v), 1, 0, T), s('資料率（NRZ）', 'Gb/s', 1, 400, 1, () => S.drv.rate, (v) => (S.drv.rate = v), 1e9, 0, T), s('BV_CEO', 'V', 1, 10, 0.05, () => S.drv.bv, (v) => (S.drv.bv = v), 1, 2, '輸入值'), s('Knee voltage', 'V', 0.1, 1, 0.05, () => S.drv.vknee, (v) => (S.drv.vknee = v), 1, 2, T), s('電源電壓', 'V', 1, 8, 0.1, () => S.drv.vcc, (v) => (S.drv.vcc = v), 1, 1, T));
    const G = this.g, geo = () => { this.nbKey = ''; if (this.base) this.base.h = toHbt(this.base.i, G); };
    const D: Node[] = this.src === 'B' ? [s('V_BE（外部端點）', 'V', 0.7, 0.96, 0.005, () => this.sg.vbe, (v) => (this.sg.vbe = v), 1, 3), s('V_CE', 'V', 0.8, 1.6, 0.05, () => this.sg.vce, (v) => (this.sg.vce = v), 1, 2), s('並聯數 m（每個 Nx = 4）', '', 1, 16, 1, () => this.sg.m, (v) => (this.sg.m = v))]
      : [h('label', { class: 'chk' }, (() => { const c = h('input', { type: 'checkbox', onchange: () => { this.lock = c.checked; this.target = null; if (this.p && this.bias) this.solve(this.p, this.bias, true); } }); c.checked = this.lock; return c; })(), h('span', {}, rich('改變元件時維持相同 I_C（自動調整 V_BE）'))), s('Emitter 寬度', 'µm', 0.05, 1, 0.01, () => G.we, (v) => { G.we = v; geo(); }, 1, 2), s('Emitter 長度', 'µm', 0.5, 20, 0.5, () => G.le, (v) => { G.le = v; geo(); }, 1, 1), s('Emitter 數量', '', 1, 32, 1, () => G.n, (v) => { G.n = v; geo(); }), s('Extrinsic r_b × 長度', 'Ω·µm', 1, 500, 0, () => G.rbx, (v) => { G.rbx = v; geo(); }, 1, 0, T), s('r_e × 面積', 'Ω·µm²', 0.2, 50, 0, () => G.re, (v) => { G.re = v; geo(); }, 1, 0, T), s('r_c × 面積', 'Ω·µm²', 0.5, 200, 0, () => G.rc, (v) => { G.rc = v; geo(); }, 1, 0, T), s('Extrinsic C_BE', 'fF/µm', 0.01, 5, 0, () => G.cbex, (v) => { G.cbex = v; geo(); }, 1, 0, T), s('Extrinsic C_BC', 'fF/µm', 0.01, 5, 0, () => G.ccbx, (v) => { G.ccbx = v; geo(); }, 1, 0, T)];
    const auto = targetIc(this.kind, S);
    this.set.replaceChildren(card('電路設定', ...L), card(this.src === 'B' ? 'SG13G2 bias 與尺寸' : '元件尺寸與 parasitic（使用者輸入）', ...(auto ? [h('p', { class: 'hint' }, rich('這個電路的電流已在上方指定，因此元件會等比例縮放到該電流，電流密度維持不變。'))] : []), ...D));
  }
  private info(): Node[] {
    if (this.src === 'A') return [h('p', { class: 'hint' }, rich('g_m、β、V_A、C_π、C_μ、τ_F 由目前元件即時求解（300 K，不含 self-heating）。r_b 的 extrinsic 部分、r_e、r_c 與 parasitic capacitance 為使用者輸入。'))];
    if (this.src === 'B') return SG ? [h('p', { class: 'hint' }, rich(`${SG.meta.device}：官方 ${SG.meta.model}，corner ${SG.meta.corner}，Nx = ${SG.meta.nx}，${SG.meta.temp}。以 ${SG.meta.ngspice} 離線 sweep；來源 ${SG.meta.repo.replace('https://', '')}，commit ${SG.meta.commit.slice(0, 10)}，檔案 ${SG.meta.files.join('、')}，${SG.meta.license}。Device body 與 Parameter 的設定不影響這個來源。電路計算使用等效 hybrid-π，與 ngspice Y-parameter 的 rms 差最大 ${(SG.meta.fitErr * 100).toFixed(1)}%（1–200 GHz）。`))] : [h('p', { class: 'bad' }, '資料未取得')];
    return [h('p', { class: 'hint' }, 'SG13G3Cu 沒有公開 model，只列公開規格作為目標對照，不用來計算電路。')];
  }
  private draw() {
    if (!this.el.isConnected) return;
    this.srcBox.replaceChildren(chips([['A', 'A 我的 1D solver'], ['B', 'B IHP SG13G2 model'], ['C', 'C SG13G3Cu 公開規格']] as const, this.src, (v) => { this.src = v; this.draw(); }, '元件來源'), ...this.info());
    this.kindBox.replaceChildren(chips(KINDS, this.kind, (v) => { this.kind = v; this.metric = 0; this.draw(); }, '電路')); this.settings();
    const T = CKT[this.kind]; this.use.replaceChildren(rich(T.use)); this.drawGloss(); this.drawSpec();
    const on = this.src !== 'C'; this.set.hidden = !on;
    const h0 = this.hbt(), clear = (msg: string, bad = true) => { this.dia.innerHTML = this.svg(null); this.stat.className = `cstat ${bad ? 'bad' : ''}`; this.stat.replaceChildren(rich(msg)); this.cards.replaceChildren(); this.lim.replaceChildren(); this.charts.hidden = true; this.devBox.replaceChildren(); this.diff.replaceChildren(); this.extra.replaceChildren(); this.nb.replaceChildren(); };
    if (!on) return clear('SG13G3Cu 只有公開規格，沒有 model，因此不計算電路。請見規格表。', false);
    if (!h0) return clear(this.src === 'B' ? (SG ? `超出 model 註明的有效電流範圍：V_CE ${this.sg.vce.toFixed(2)} V 時，V_BE 上限約 ${vbeMax(this.sg.vce).toFixed(2)} V。` : '資料未取得') : !this.i ? '計算中…' : `⚠ ${this.i.status}：不計算電路。`, !!this.i || this.src === 'B');
    this.charts.hidden = false; const k = this.kind; this.S.pa.ikirk = this.kirkI(h0) ?? NaN; const hh = sized(k, h0, this.S), { base, rank } = sensitivity(k, hh, this.S);
    this.dia.innerHTML = this.svg(hh);
    this.stat.className = `cstat ${/^[⚠✗]/.test(base.status) || !base.ok ? 'bad' : ''}`; this.stat.replaceChildren(rich(`${base.status}　元件：I_C ${eng(hh.ic, 'A')}${this.src === 'A' && this.i ? `（${(this.i.ic * 1e3).toPrecision(3)} mA/µm²，V_BE ${this.i.bias.vbe.toFixed(3)} V）` : ''}${targetIc(k, this.S) ? `，等效為設定尺寸的 ${(hh.ic / h0.ic).toPrecision(3)} 倍` : ''}`));
    this.cards.replaceChildren(...(base.ok ? base.metrics : []).map((q) => h('div', {}, h('span', {}, rich(q.label)), h('b', {}, fmtU(q.v, q.unit)), h('small', {}, q.better > 0 ? (q.key === 'fosc' ? '越高代表 parasitic 越小' : '越大越好') : '越小越好'))));
    this.drawLimits(rank); this.drawCharts(hh, base); this.drawDevice(h0, hh); this.drawChange(base); this.drawNb(); this.drawExtra(hh, base);
  }
  private kirkI(h0: Hbt) { if (this.src === 'B') return sgKirk(this.sg.vce).i90 * this.sg.m; return this.kirk && this.i ? (this.kirk.i90 * h0.ic) / this.i.ic : undefined; }
  private lna(hh: Hbt): Lna { return lna(hh, this.S.lna); }
  private svg(hh: Hbt | null): string {
    const S = this.S; switch (this.kind) { case 'lna': return lnaSvg(hh ? this.lna(hh) : ({} as Lna), S.lna.le); case 'diff': return diffSvg(); case 'vco': return vcoSvg(S.vco.l, hh ? vco(hh, S.vco).ctank : NaN); case 'pa': return paSvg(hh ? pa(hh, S.pa).ropt : NaN); case 'tia': return tiaSvg(); case 'drv': return drvSvg(); }
  }
  private drawLimits(rank: Ranking[]) {
    if (!rank.length) { this.lim.replaceChildren(); return; } const i = Math.min(this.metric, rank.length - 1), r = rank[i], mx = Math.max(...r.rows.map((e) => (isFinite(e.d) ? Math.abs(e.d) : 0)), 1e-12);
    this.lim.replaceChildren(h('h3', {}, '目前最大的限制'), chips(rank.map((q, j) => [String(j), q.metric.label] as const), String(i), (v) => { this.metric = +v; this.drawLimits(rank); }, '電路指標'), h('p', { class: 'core' }, rich(r.text)),
      h('div', { class: 'bars', role: 'list' }, ...r.rows.map((e) => { const w = isFinite(e.d) ? (Math.abs(e.d) / mx) * 50 : 0; return h('div', { role: 'listitem' }, h('span', {}, rich(`${e.name} ${e.verb} 10%`)), h('span', { class: 'bar' }, h('i', { class: e.d < 0 ? 'neg' : 'pos', style: `width:${w}%;${e.d < 0 ? 'right' : 'left'}:50%` })), h('b', {}, fmtD(e.d, r.metric.unit))); })),
      h('p', { class: 'hint' }, rich('正值（右）代表指標變好。每次只改一個參數、其餘不變，並重新計算電路（LNA 會重做 matching，VCO 的 tank capacitance 固定）。τ_F 只影響 C_π 的 diffusion 部分，因此與 C_π 有重疊。I_C 為一階近似：g_m、I_B、diffusion capacitance 等比例增加，未計入 Kirk effect；PA 的 I_C 指 Kirk effect 起始電流。')));
  }
  private drawCharts(hh: Hbt, base: Eval) {
    const S = this.S, [a, b, d] = this.plots, G = (v: number) => v / 1e9, F = (lo: number, hi: number, n = 60) => Array.from({ length: n }, (_, i) => lo * (hi / lo) ** (i / (n - 1))), show = (p: Plot, s: Spec | null) => { p.el.parentElement!.hidden = !s; if (s) p.set(s); };
    const line = (name: string, color: string, x: number[], y: number[], o: Partial<Series> = {}): Series => ({ name, color, x, y, ...o });
    if (!base.ok) { a.message('電路響應', base.status); show(b, null); } else if (this.kind === 'lna') {
      const r = this.lna(hh), s = lnaSweep(hh, S.lna, r.d!), x = s.map((q) => G(q.f)); show(a, { title: 'Gain 與 noise figure', xLabel: '頻率（GHz）', yLabel: 'dB', height: 270, y: [0, Math.max(10, Math.ceil(r.gain / 5) * 5 + 5)], series: [line('Gain', COL.e, x, s.map((q) => q.s21)), line('NF', COL.h, x, s.map((q) => q.nf)), line('NF_min（含 matching 損耗）', COL.h, x, s.map((q) => q.nfmin), { dash: '3 3', width: 1.5 })], marks: [{ x: G(S.lna.f0), label: '中心頻率' }], note: `S11 ${r.s11.toFixed(1)} dB、S22 ${r.s22.toFixed(1)} dB、K ${r.K.toFixed(2)}。NF 與 S11 的最佳 source impedance 不同，選 noise match 時 S11 通常較差。` }); show(b, null);
    } else if (this.kind === 'diff') {
      const v = Array.from({ length: 81 }, (_, i) => -200 + i * 5), q = v.map((x) => diffDC(hh, x / 1e3)), vt = (KB * hh.T) / QE, t = 2 * hh.ic * 1e3; show(a, { title: 'I_C 對 differential 輸入電壓', xLabel: 'Differential 輸入（mV）', yLabel: 'I_C（mA）', height: 260, series: [line('I_C1', COL.e, v, q.map((r) => r.i1 * 1e3)), line('I_C2', COL.h, v, q.map((r) => r.i2 * 1e3)), line('理想 tanh', COL.d, v, v.map((x) => (t / 2) * (1 + Math.tanh(x / 2e3 / vt))), { dash: '2 4', width: 1.5 })], note: '理想 tanh 不含 resistance，且 ideality factor 為 1。實線含 r_e、r_b 壓降，並由 operating point g_m 反推 ideality factor。' });
      const f = F(1e9, 1e12); show(b, { title: 'Differential gain 對頻率', xLabel: '頻率（GHz）', yLabel: 'Gain（dB）', xlog: true, series: [line('Gain', COL.e, f.map(G), f.map((x) => 20 * Math.log10(diffGain(hh, S.diff, x))))], marks: [{ x: G(base.metrics[0].v), label: '−3 dB' }] });
    } else if (this.kind === 'vco') {
      const f = F(S.vco.f0 / 4, S.vco.f0 * 2.5), r = vco(hh, S.vco); show(a, { title: 'Negative conductance 與 tank 損耗', xLabel: '頻率（GHz）', yLabel: 'Conductance（mS）', height: 260, series: [line('Pair 提供的 negative conductance', COL.e, f.map(G), f.map((x) => -pairY(hh, S.vco, x).g * 1e3)), line('Tank 損耗', COL.h, [G(f[0]), G(f[f.length - 1])], [r.gtank * 1e3, r.gtank * 1e3])], marks: [{ x: G(r.fosc), label: 'Oscillation frequency' }], note: '藍線高於橘線才會起振。Negative conductance 隨頻率下降，是 r_b 與 C_π 造成的。' }); const o = F(1e4, 1e9), pn = (x: number) => vco(hh, { ...S.vco, df: x }).pn; show(b, r.margin > 1 ? { title: 'Phase noise（Leeson 估算）', xLabel: 'Offset（MHz）', yLabel: 'dBc/Hz', xlog: true, series: [line('Phase noise', COL.e, o.map((x) => x / 1e6), o.map(pn))], marks: [{ x: S.vco.df / 1e6, label: '目前 offset' }], note: `Noise factor F = ${S.vco.F} 為輸入值，不是由元件算出；未含 1/f noise upconversion。` } : null);
    } else if (this.kind === 'pa') {
      const r = pa(hh, S.pa), I = r.imax * 1e3, v = Array.from({ length: 60 }, (_, i) => (i * 1.15 * r.vmax) / 59); show(a, r.ok ? { title: 'Load line', xLabel: 'V_CE（V）', yLabel: 'I_C（mA）', height: 280, y: [0, I * 1.2], x: [0, r.vmax * 1.15], series: [line('最大電流的 output curve（示意）', COL.e, v, v.map((x) => I * Math.tanh((2 * x) / r.vk))), line('Load line', COL.h, [r.vk, r.vmax], [I, 0], { width: 2.5 }), line('Kirk effect 起始電流', COL.d, [0, r.vmax * 1.15], [I, I], { dash: '5 4' })], marks: [{ x: r.vmax, label: 'BV_CEO' }, { x: r.vk, label: 'Knee' }], note: `R_opt ${fmtU(r.ropt, 'Ω')}、bias V_CE ${r.vcc.toFixed(2)} V、I_C ${(I / 2).toFixed(1)} mA。Output curve 只是示意，knee 為輸入值加上 r_e、r_c 壓降。` } : null); if (!r.ok) { a.el.parentElement!.hidden = false; a.message('Load line', r.status); } show(b, null);
    } else if (this.kind === 'tia') {
      const f = F(1e8, 5e11), r = tia(hh, S.tia); show(a, { title: 'Transimpedance 對頻率', xLabel: '頻率（GHz）', yLabel: 'dBΩ', xlog: true, height: 260, series: [line('Transimpedance', COL.e, f.map(G), f.map((x) => 20 * Math.log10(abs(tiaZ(hh, S.tia, x)))))], marks: [{ x: G(r.bw), label: '−3 dB' }], note: `Peaking ${r.peak.toFixed(2)} dB；輸入等效 noise（積分）${eng(r.inRms, 'A')} rms；以 ${BW_RATIO} × 資料率估算，最高約 ${G(r.rateMax).toFixed(0)} Gb/s NRZ。` }); show(b, null);
    } else { const f = F(1e9, 1e12), r = driver(hh, S.drv), g0 = r.gain; show(a, { title: 'Driver gain 對頻率', xLabel: '頻率（GHz）', yLabel: 'dB', xlog: true, height: 260, series: [line('Cascode', COL.e, f.map(G), f.map((x) => 20 * Math.log10(drvGain(hh, S.drv, x)))), line('無 cascode', COL.h, f.map(G), f.map((x) => 20 * Math.log10(drvGain(hh, S.drv, x, false))), { dash: '5 3' })], marks: [{ x: G(r.bw), label: '−3 dB' }], note: `低頻 gain ${g0.toFixed(2)} 倍；small-signal 上升時間約 ${eng(r.tr, 's')}；完全切換約需 differential 輸入 ${(r.vin * 1e3).toFixed(0)} mV；以 ${BW_RATIO} × 資料率估算，最高約 ${G(r.rateMax).toFixed(0)} Gb/s NRZ。` }); show(b, null); }
    const f = F(1e9, 1e12, 50), q = f.map((x) => at(hh, x)); show(d, { title: '電晶體本身的 gain', xLabel: '頻率（GHz）', yLabel: 'dB', xlog: true, y: [0, 60], series: [line('|h21|', COL.e, f.map(G), q.map((x) => 20 * Math.log10(x.h21))), line("Mason's U", COL.h, f.map(G), q.map((x) => (x.U > 0 ? dB(x.U) : NaN))), line('MSG（K < 1）', COL.c, f.map(G), q.map((x) => (x.K < 1 ? dB(x.msg) : NaN)), { dash: '3 3' }), line('MAG（K ≥ 1）', COL.c, f.map(G), q.map((x) => (x.K >= 1 ? dB(x.mag) : NaN)))], note: '|h21| 與 U 以 −20 dB/decade extrapolation 到 0 dB，分別得到 f_T 與 f_max。' });
  }
  private freq() { const S = this.S; return { lna: S.lna.f0, diff: 28e9, vco: S.vco.f0, pa: S.pa.f0, tia: BW_RATIO * S.tia.rate, drv: BW_RATIO * S.drv.rate }[this.kind]; }
  private drawDevice(h0: Hbt, x: Hbt) {
    const f = this.freq(), a = at(x, f), t = fT(x), u = fmax(x), G = (v: number) => eng(v, 'Hz'), R = (v: number) => eng(v, 'Ω'), n = a.noise, go = n.Gopt, i = this.i, A = this.src === 'A';
    const rows: string[][] = [['g_m', eng(x.gm, 'S'), `${((x.gm / (x.ic / ((KB * x.T) / QE))) * 100).toFixed(0)}% 的 I_C/V_T；取自 I_C 對 V_BE 的導數`], ['β', n3(x.ic / x.ib), `small-signal g_m/g_π = ${n3(x.gm / x.gpi)}`], ['V_A', eng(x.ic / x.go, 'V'), 'I_C/g_o'], ['C_π', eng(cpiTot(x), 'F'), `depletion ${eng(x.cje, 'F')}、diffusion ${eng(x.cpi - x.cje, 'F')}、extrinsic ${eng(x.cbex, 'F')}`], ['C_μ', eng(cmuTot(x), 'F'), `intrinsic ${eng(x.cmu, 'F')}、extrinsic ${eng(x.ccbx, 'F')}`], ['τ_F', eng(x.tauF, 's'), A ? '不含 E-B depletion' : 'model card 的 TF（含溫度）'],
      ['r_b', R(rb(x)), `intrinsic ${R(x.rbi)}（${A ? 'R_B,sheet·W_E/12L' : '擬合'}）＋ extrinsic ${R(x.rbx)}（${A ? '輸入值' : 'model card RBX'}）`], ['r_e／r_c', `${R(x.re)}／${R(x.rc)}`, A ? '輸入值（教學假設）' : 'model card'],
      ['f_T', G(t.f), t.ok ? '|h21| extrapolation' : '△ 斜率偏離 −20 dB/dec，extrapolation 不可靠'], ['f_max', G(u.f), `Mason's U extrapolation；近似式 ${G(fmaxApprox(x, t.f))}${u.ok ? '' : '；△ 斜率偏離'}`], [`K（${(f / 1e9).toFixed(0)} GHz）`, a.K.toFixed(2), a.K >= 1 ? `MAG ${dB(a.mag).toFixed(1)} dB` : `MSG ${dB(a.msg).toFixed(1)} dB（K < 1，某些 impedance 下可能自激）`], ['NF_min', `${dB(n.Fmin).toFixed(2)} dB`, this.src === 'B' ? `ngspice 原始值 ${sgNfmin(this.sg.vbe, this.sg.vce, Math.min(5e11, Math.max(1e9, f))).toFixed(2)} dB` : `${(f / 1e9).toFixed(0)} GHz，單顆電晶體`], ['R_n', R(n.Rn), '離開最佳 source impedance 時，NF 惡化的速度'], ['Γ_opt', `${Math.hypot(go.re, go.im).toFixed(2)}∠${((Math.atan2(go.im, go.re) * 180) / Math.PI).toFixed(0)}°`, 'NF 最低的 source reflection coefficient（50 Ω）']];
    const s = this.src === 'B' ? sgFt(this.sg.vbe, this.sg.vce) : null;
    this.devBox.replaceChildren(card('元件 small-signal 參數', table(['參數', '數值', '說明'], rows, 'left'), h('p', { class: 'hint' }, rich(`${s ? `ngspice S-parameter 直接 extrapolation：f_T ${G(s.fT)}、f_max ${G(s.fmax)}。` : i ? `探索頁的 f_T 是在固定 V_CB 下取得（${G(i.fTvcb)}），不含 C_μ 與 parasitic，因此比這裡高。` : ''}${NOISE_NOTE}`)))); void h0;
  }
  /** VCO 以固定 tank 比較（否則每次重設 C_tank，頻率必然相同） */
  private fixedFor(ref: Hbt) { return this.kind === 'vco' ? evaluate('vco', sized('vco', ref, this.S), this.S).fixed : undefined; }
  private drawChange(base: Eval) {
    if (this.src !== 'A' || !this.base || !this.i?.ok || !this.p) { this.diff.replaceChildren(); return; }
    const b = this.base, now = toHbt(this.i, this.g), F = (x: Hbt) => { const t = fT(x).f; return [t, fmax(x).f]; }, [t0, u0] = F(b.h), [t1, u1] = F(now), E = eng, S = this.S;
    const dev: [string, number, number, (v: number) => string, 1 | -1][] = [['β', b.i.beta, this.i.beta, n3, 1], ['g_m', b.h.gm, now.gm, (v) => E(v, 'S'), 1], ['V_A', b.i.va, this.i.va, (v) => E(v, 'V'), 1], ['R_B,sheet', b.i.rbs, this.i.rbs, (v) => `${E(v, 'Ω')}/□`, -1], ['r_b（intrinsic）', b.h.rbi, now.rbi, (v) => E(v, 'Ω'), -1], ['r_b（合計）', rb(b.h), rb(now), (v) => E(v, 'Ω'), -1], ['C_π', cpiTot(b.h), cpiTot(now), (v) => E(v, 'F'), -1], ['C_μ', cmuTot(b.h), cmuTot(now), (v) => E(v, 'F'), -1], ['τ_F', b.h.tauF, now.tauF, (v) => E(v, 's'), -1], ['f_T', t0, t1, (v) => E(v, 'Hz'), 1], ['f_max', u0, u1, (v) => E(v, 'Hz'), 1]];
    const cell = (x: number, y: number, bt: number, db = false, hz = false) => { const d = db ? y - x : y / x - 1, z = Math.abs(d) < (db ? 0.005 : 5e-4), good = d * bt > 0; return h('span', { class: z || !isFinite(d) ? '' : good ? 'up' : 'dn' }, z ? '不變' : !isFinite(d) ? '—' : `${hz ? (d > 0 ? '▲' : '▼') : good ? '▲ 變好' : '▼ 變差'} ${db ? `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(2)} dB` : pc(y, x)}`); };
    const fx = this.fixedFor(b.h), ev = (x: Hbt) => evaluate(this.kind, sized(this.kind, x, S), S, fx), o = this.kind === 'pa' ? [] : ev(b.h).metrics, cur = fx ? ev(now).metrics : base.metrics, names: [keyof DeviceParams, string][] = [['geE', 'Ge（E 側）'], ['geC', 'Ge（C 側）'], ['nbShape', 'Boron 形狀'], ...(this.p.nbShape === 'log' && b.p.nbShape === 'log' ? [['NbE', 'Base doping（E 側）'], ['NbC', 'Base doping（C 側）']] : [['nbPk', 'Boron peak'], ['nbPos', 'Peak 位置'], ['nbW', 'FWHM']]) as [keyof DeviceParams, string][], ['Wb', 'Base width'], ['Nc', 'Collector doping'], ['Wc', 'Collector 厚度'], ['Ne', 'Emitter doping'], ['vsat', 'Velocity saturation']], ch = names.filter(([k]) => b.p[k] !== this.p![k]).map(([k, n]) => { const f = (v: unknown) => (typeof v === 'boolean' ? (v ? '開' : '關') : k === 'nbShape' ? { log: 'Log-linear', gauss: 'Gaussian', tri: 'Triangular', trap: 'Trapezoidal' }[v as DeviceParams['nbShape']] : k.startsWith('ge') || k === 'nbPos' || k === 'nbW' ? `${(+(v as number) * 100).toFixed(1)}%` : k[0] === 'W' ? `${v} nm` : (v as number).toExponential(1).replace('e+', 'e')); return `${n} ${f(b.p[k])} → ${f(this.p![k])}`; });
    const main = o.map((q, i) => ({ q, w: cur[i] })).filter((v) => v.w && isFinite(v.q.v) && isFinite(v.w.v));
    this.diff.replaceChildren(card('元件改變 → 電路改變', h('p', {}, rich(ch.length ? `相對於基準：${ch.join('、')}。` : '按「Device body」改變 Ge profile、base doping 或 base width，這裡會同步顯示元件與電路的變化。')), h('div', { class: 'acts' }, h('button', { class: 'act', onclick: () => { this.rebase(); this.draw(); } }, '以目前元件為新基準')),
      table(['元件指標', '基準', '目前', '變化'], dev.map(([n, x, y, f, bt]) => [n, f(x), f(y), cell(x, y, bt)])), ...(main.length ? [table(['電路指標', '基準', '目前', '變化'], main.map(({ q, w }) => [q.label, fmtU(q.v, q.unit), fmtU(w.v, w.unit), cell(q.v, w.v, q.better, q.unit.startsWith('dB'), q.key === 'fosc')]))] : [h('p', { class: 'hint' }, 'PA 的電流上限需要另外 sweep，這裡不列基準比較。')]),
      h('p', { class: 'hint' }, rich(`基準 I_C ${(b.i.ic * 1e3).toPrecision(3)}、目前 ${(this.i.ic * 1e3).toPrecision(3)} mA/µm²。${this.lock ? '元件改變時維持相同 I_C。' : '目前固定 V_BE，因此電流也會一起變。'}`))));
  }
  private nbData: { NbE: number; NbC: number; r: Intrinsic }[] | null = null;
  private drawNb() {
    if (this.src !== 'A' || !this.i?.ok) { this.nb.replaceChildren(); return; } const k = JSON.stringify([this.p, this.bias, this.i.ic]); if (k !== this.nbKey) { this.nbKey = k; this.nbData = null; }
    const go = h('button', { class: 'act', onclick: () => { go.disabled = true; go.textContent = '計算中…'; this.c.send({ ch: 'nb', p: this.p!, bias: this.bias!, ic: this.i!.ic, factors: [0.25, 0.5, 1, 1.5] }, (r) => { if (this.nbKey !== k) return; this.nbData = r.nb ?? null; this.draw(); }); } }, '計算 base doping 取捨');
    const body: Node[] = [h('p', {}, rich('Base doping 低：β 高，但 r_b 大。Base doping 高：β 低，但 r_b 小。哪個對目前的電路較好，由計算決定；每個元件都在相同 I_C 下比較。'))];
    if (!this.nbData) body.push(go); else {
      const ref = this.nbData[2].r, fx = ref.ok ? this.fixedFor(toHbt(ref, this.g)) : undefined, E = this.nbData.map((d) => { if (!d.r.ok) return { d, ok: false as const }; const x = toHbt(d.r, this.g), z = sized(this.kind, x, this.S), e = evaluate(this.kind, z, this.S, fx); return { d, ok: e.ok, x, m: e.metrics }; }), good = E.filter((e) => e.ok && 'm' in e && e.m) as { d: { NbE: number; r: Intrinsic }; x: Hbt; m: Metric[] }[], ms = good[0]?.m.filter((q) => q.key !== 'power' && q.key !== 'swing' && q.key !== 'vpp' && q.key !== 'bvm' && q.key !== 'pj' && q.key !== 'pout' && q.key !== 'pae').slice(0, 3) ?? [], N = (v: number) => v.toExponential(1).replace('e+', 'e');
      const best = ms.map((q) => { const j = good[0].m.findIndex((w) => w.key === q.key), s = [...good].filter((g) => isFinite(g.m[j].v)).sort((a, b) => q.better * (b.m[j].v - a.m[j].v)); return { q, j, s }; });
      body.push(table([this.p!.nbShape === 'log' ? 'Base doping（E 側，cm⁻³）' : 'Boron peak（cm⁻³）', 'β', 'r_b', 'f_T', 'f_max', ...ms.map((q) => q.label)], E.map((e) => 'x' in e && e.x && e.m ? [N(e.d.NbE), n3(e.d.r.beta), eng(rb(e.x), 'Ω'), eng(fT(e.x).f, 'Hz'), eng(fmax(e.x).f, 'Hz'), ...best.map(({ j, s }) => h('span', { class: s[0]?.d === e.d ? 'best' : '' }, fmtU(e.m![j].v, e.m![j].unit)))] : [N(e.d.NbE), h('span', { class: 'bad' }, e.d.r.status)])));
      const word = (nb: number) => { const all = good.map((g) => g.d.NbE), i = all.indexOf(nb); return i === 0 ? '最低' : i === all.length - 1 ? '最高' : '中間'; };
      body.push(h('p', { class: 'core' }, rich(best.filter((b) => b.s.length > 1).map(({ q, j, s }) => { const a = s[0].m[j], z = s[s.length - 1].m[j], tiny = q.unit.startsWith('dB') ? Math.abs(a.v - z.v) < 0.02 : Math.abs(a.v / z.v - 1) < 0.005; return tiny ? `${q.label}：四種 doping 幾乎沒有差別。` : `${q.label}：${N(s[0].d.NbE)} cm⁻³（${word(s[0].d.NbE)}的 doping，β ${n3(s[0].d.r.beta)}、r_b ${rb(s[0].x).toPrecision(3)} Ω）最好，為 ${fmtU(a.v, a.unit)}；最差的是 ${N(s[s.length - 1].d.NbE)}，為 ${fmtU(z.v, z.unit)}。`; }).join(' '))), h('p', { class: 'hint' }, rich('Base doping 改變也會影響 C_π、mobility 與 base 內 electric field，因此結果不只反映 β 與 r_b。只比較這四個點，不是最佳化。' + (this.kind === 'pa' ? 'PA 的最大輸出功率取決於 Kirk effect，這裡沒有逐一重算，因此只列 power gain。' : this.kind === 'vco' ? 'VCO 以固定的 tank 比較。' : ''))));
    }
    this.nb.replaceChildren(card('Base doping 取捨', ...body));
  }
  private drawExtra(hh: Hbt, base: Eval) {
    const share = (P: Record<string, number>, t: string, n: string) => { const e = Object.entries(P).sort((a, b) => b[1] - a[1]), s = e.reduce((a, b) => a + b[1], 0); return card(t, h('div', { class: 'bars one' }, ...e.map(([k, v]) => h('div', {}, h('span', {}, rich(k)), h('span', { class: 'bar' }, h('i', { class: 'pos', style: `width:${(v / s) * 100}%;left:0` })), h('b', {}, `${((v / s) * 100).toFixed(1)}%`)))), h('p', { class: 'hint' }, rich(n))); };
    const out: Node[] = [];
    if (this.kind === 'lna' && base.ok) { const r = this.lna(hh), q = r.miller; out.push(card('Cascode 如何降低 Miller effect', h('p', {}, rich(`C_μ 跨在 Q1 的輸入與輸出之間，輸入看到的 capacitance 約為 C_μ·(1 + |A_V|)。Common-emitter 的 collector swing 大，|A_V| = ${q.avCe.toFixed(1)}；加上 Q2 後，Q1 的 collector 只看到約 1/g_m 的 resistance，|A_V| 降到 ${q.avCas.toFixed(2)}。`)), table(['', 'Common-emitter', 'Cascode'], [['Q1 voltage gain |A_V|', q.avCe.toFixed(2), q.avCas.toFixed(2)], ['等效輸入 capacitance', eng(q.cinCe, 'F'), eng(q.cinCas, 'F')], [`反向隔離 |S12|（${(this.S.lna.f0 / 1e9).toFixed(0)} GHz）`, `${q.s12Ce.toFixed(1)} dB`, `${q.s12Cas.toFixed(1)} dB`]]), h('p', { class: 'hint' }, `前兩列在 1 GHz、相同的 ${MILLER_RL} Ω load 下比較，避免 resonance load 的相位干擾。`)), share(r.parts, 'NF 由誰貢獻', 'Matching 指有限 Q 的 inductance 與 capacitance 損耗。')); }
    if (this.kind === 'tia') out.push(share(tia(hh, this.S.tia).parts, '輸入 noise 由誰貢獻', '在 3 倍 bandwidth 內積分。R_F 占比高時，改善元件的幫助有限，應先加大 R_F。'));
    if (this.kind === 'vco' && base.ok) { const r = vco(hh, this.S.vco); out.push(card('Tank capacitance 分配', table(['項目', '數值', '說明'], [['元件與 buffer capacitance', eng(r.cdev, 'F'), 'Differential 等效；越大，留給 varactor 的越少'], ['Tank capacitance C_tank', eng(r.ctank, 'F'), '由目標頻率反推'], ['Differential 振幅', `${r.amp.toFixed(2)} V`, r.limited ? '受輸入的振幅上限限制' : '受 tail current 限制']], 'left'))); }
    if (this.kind === 'pa') { const K = this.src === 'B' ? sgKirk(this.sg.vce) : this.kirk; out.push(card('BV_CEO 不是唯一的電壓上限', h('p', {}, rich('BV_CEO 是 base 開路時量到的：collector 產生的 hole 無處可去，只能留在 base 再被放大 β 倍，所以最低。實際電路的 base 接到有限 impedance，部分 hole 可以流走，可用電壓介於 BV_CEO 與 BV_CBO 之間，base 端 impedance 越低越高。這裡保守採用 BV_CEO。')), h('p', {}, rich('Solver 沒有 breakdown 模型，因此 BV_CEO 是輸入值，不會隨 collector doping 自動改變。調整 collector doping 時請自行修改。')), h('p', { class: 'hint' }, rich(`Kirk effect 起始電流定義為 f_T 由 peak 下降 10% 時的 I_C。${K?.edge ? (this.src === 'B' ? '這個 V_CE 下，到 model 有效電流上限時 f_T 仍未下降 10%，因此直接採用該上限。' : 'Sweep 範圍內 f_T 未下降 10%，因此採用 sweep 的最大電流。') : ''}`)))); }
    if (this.kind === 'drv') out.push(card('Driver 的取捨', h('p', {}, rich(`要在每側約 ${(1 / (1 / this.S.drv.rl + 1 / this.S.drv.rm)).toFixed(1)} Ω 的 load 上產生 differential ${this.S.drv.vpp.toFixed(1)} V 的 swing，需要 tail current ${eng(drvTail(this.S.drv), 'A')}。Swing 越大，元件越大、capacitance 越多，bandwidth 就越窄；V_CE 峰值也越接近 breakdown。`)), h('p', { class: 'hint' }, '這是線性與直流估算，沒有 large-signal eye diagram。')));
    this.extra.replaceChildren(...out);
  }
  private gk = '';
  private drawGloss() {
    if (this.gk === this.kind) return; this.gk = this.kind; const T = CKT[this.kind], B: Record<string, string> = { nf: '越小越好', nfmin: '越小越好', power: '越小越好', pn: '越小（越負）越好', inoise: '越小越好', pj: '越小越好', fosc: '越高代表 parasitic 越小' }, L = evaluateLabels[this.kind];
    this.gloss.replaceChildren(card('白話說明', h('p', {}, rich(T.how)), h('div', { class: 'ana' }, h('p', {}, h('b', {}, '類比　'), rich(T.analogy)), h('p', { class: 'lim' }, rich(T.limit))), table(['電路指標', '這是什麼', '方向', '由什麼決定', 'TCAD 能調什麼'], Object.entries(T.gloss).map(([k, g]) => [L[k] ?? k, g[0], B[k] ?? '越大越好', g[1], g[2]]), 'left'), h('h3', {}, '元件參數'), table(['參數', '這是什麼', '方向', 'TCAD 能調什麼'], DEV_GLOSS, 'left')));
  }
  private drawSpec() {
    const x = this.src === 'A' && this.i?.ok ? toHbt(this.i, this.g) : null, q = SG ? sgKirk(1.2) : null;
    this.spec.replaceChildren(card('公開規格與差距', table(['項目', '數值', '來源'], SG_SPEC, 'left'), table(['比較', 'f_T', 'f_max'], [...(x ? [['A 目前 bias（含 parasitic 輸入）', eng(fT(x).f, 'Hz'), eng(fmax(x).f, 'Hz')]] : []), ...(q ? [['B ngspice peak（V_CE 1.2 V）', eng(q.fTpeak, 'Hz'), eng(q.fmaxPeak, 'Hz')]] : []), ['C SG13G3Cu 公開規格', '470 GHz', '650 GHz']]),
      h('p', { class: 'hint' }, rich('A 與 IHP 數字不同是預期結果，沒有為了接近而調整 solver。差距來自：r_b 與 extrinsic capacitance 是教學假設、emitter 尺寸不同、1D drift-diffusion 不含 velocity overshoot、profile 簡化為矩形，以及 A 不含 self-heating。'))));
  }
}
const evaluateLabels: Record<Kind, Record<string, string>> = { lna: { nf: 'NF', gain: 'Gain', nfmin: 'NF_min', bw: 'Bandwidth', power: 'Power consumption' }, diff: { bw: '−3 dB bandwidth', gain: 'Gain', gbw: 'Gain × bandwidth', swing: 'Swing', power: 'Power consumption' }, vco: { margin: 'Start-up margin', fosc: 'oscillation frequency', pn: 'Phase noise', power: 'Power consumption' }, pa: { pout: '最大輸出功率', gain: 'Power gain', pae: 'PAE' }, tia: { bw: 'Bandwidth', inoise: '輸入等效 noise 電流', zt: 'Transimpedance', power: 'Power consumption' }, drv: { bw: 'Bandwidth', vpp: 'Differential 輸出 swing', bvm: '耐壓餘裕', pj: '每 bit 能量', power: 'Power consumption' } };
