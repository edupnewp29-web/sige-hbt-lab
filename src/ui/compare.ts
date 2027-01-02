import { CATS, chartName, cmpItemsOf, cmpSpec, colors, hasChart, isPos, SLOTS, type Cat, type ChartK, type CmpCtx, type CmpRow, type CmpSel } from '../compare/charts';
import { baseDose, basePeak, boronKey, boronName } from '../physics/base';
import { BORON_ITEMS, cmpItems, defaultCmp, FLAG_ITEMS, fromRef, GE_ITEMS, MAX_CMP, modelOff, NUM_ITEMS, numText, parseCmp, sameBody, setRef, type CmpGroup, type CmpState, type ModelKey } from '../compare/items';
import { Plot } from '../charts/plot';
import { VERSION, VERSION_DATE } from '../content/version';
import { INDUSTRY, isIndustry, type Bias, type DeviceParams } from '../physics/params';
import { DEFAULT_SWEEP, sweepPlan, type SweepKind, type SweepSet } from '../physics/sweep';
import type { SweepRow } from '../solver/jobs';
import { analyticRatios } from '../solver/extract';
import { fTat, fTpeak, sameExceptGe } from '../solver/compare';
import { delayOf, fs, pct } from '../solver/delay';
import type { SolverClient } from '../worker/client';
import { lookup, presetName, type DesignStore } from './devices';
import { chips, eng, h, rich, store } from './dom';
import { drawItemMenu, menuBox, togglePick } from './itemMenu';

const GROUPS: [CmpGroup, string, string][] = [['body', 'Device body', '比不同的元件結構'], ['model', 'Parameter & model', '同一個元件，比不同設定']];
const E1 = (v: number) => v.toExponential(1).replace('e+', 'e');
const STRUCT: [string, (p: DeviceParams) => string][] = [
  ['Emitter 厚度', (p) => `${p.We} nm`], ['Emitter doping', (p) => E1(p.Ne)], ['Base width', (p) => `${p.Wb} nm`], ['Boron 形狀', boronName], ['Boron peak', (p) => E1(basePeak(p))], ['Base 總劑量', (p) => baseDose(p).toExponential(2).replace('e+', 'e')], ['Emitter 側 Ge', (p) => `${+(p.geE * 100).toFixed(1)}%`], ['Collector 側 Ge', (p) => `${+(p.geC * 100).toFixed(1)}%`],
  ['Collector 厚度', (p) => `${p.Wc} nm`], ['Collector doping', (p) => E1(p.Nc)], ['Subcollector 厚度', (p) => `${p.Wsub} nm`], ['Subcollector doping', (p) => E1(p.Nsub)]];
const PICKD = (): Record<Exclude<Cat, 'list'>, ChartK[]> => ({ dop: ['dop', 'band'], dc: ['gummel', 'beta'], ac: ['ft', 'cap'] });
type Metric = [string, (r: CmpRow) => number, (v: number) => string];
/** 讀回各圖選的項目；格式不合的略過 */
function loadSel(): Record<string, CmpSel> {
  try {
    const o = JSON.parse(store.get('cmpSel') ?? '{}') as Record<string, CmpSel | null>, str = (v: unknown): v is string => typeof v === 'string';
    return Object.fromEntries(Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? [[k, { ...(Array.isArray(v.own) ? { own: v.own.filter(str) } : {}), ...(Array.isArray(v.add) ? { add: v.add.filter((p) => p && str(p.id) && Number.isInteger(p.slot) && p.slot >= 0 && p.slot < 5).slice(0, 5) } : {}) }]] : [])));
  } catch { return {}; }
}
/** 比較頁：選 Device body 或 Parameter & model，再到獨立畫面勾選要比的項目 */
export class CompareView {
  readonly el = h('div', { class: 'cmp' }); private s: CmpState = parseCmp(store.get('cmp')); private rows: CmpRow[] = []; private bias: Bias = { vbe: 0, vce: 0 }; private plan = sweepPlan(DEFAULT_SWEEP, { vbe: 0, vce: 0 }); private p!: DeviceParams; private curName = ''; private seq = 0;
  private seg = h('div', { class: 'cmp-seg', role: 'tablist', 'aria-label': '比較方式' }); private tags = h('div', { class: 'cmp-tags' }); private hint = h('p', { class: 'hint' }); private table = h('div'); private more = h('div'); private cats = h('div', { class: 'chips cmp-cat', role: 'tablist', 'aria-label': '比較類別' }); private cat: Cat = 'dop'; private done = false; private vceMax = 3; private job(k: SweepKind) { return this.plan.jobs[this.plan.at[k]]; }
  private pickd = PICKD(); private slots = [0, 1].map(() => { const bar = h('div'), plot = new Plot(), box = h('section', {}, bar, plot.el), slot = { bar, plot, box, k: 'dop' as ChartK }; plot.tool = h('button', { class: 'mini pick-b', 'aria-haspopup': 'dialog', onclick: () => this.openMenu(this.menuAt === slot ? null : slot) }, '＋ 選擇項目'); return slot; }); private figs = h('div', { class: 'cmp-g' }, ...this.slots.map((q) => q.box)); private listBox: HTMLElement;
  private menu = menuBox(); private menuAt: { box: HTMLElement; k: ChartK } | null = null; /** 每張圖選的項目；鍵前綴 p 為 2 項比較、m 為 3 項以上，兩者的預設不同 */ private sel: Record<string, CmpSel> = loadSel();
  private all = false; private refs = [0, 1].map((i) => { const sel = h('select', { 'aria-label': 'Ref. device', 'data-cmp': `ref${i}`, onchange: () => this.pickRef(sel.value) }); return { sel, el: h('label', { class: 'sel-l ref' }, h('span', {}, 'Ref. device'), sel) }; });
  private dlg = h('dialog', { class: 'dsg pk', 'aria-label': '選擇比較項目' }); private title = h('h2'); private count = h('span', { class: 'hint', role: 'status' }); private list = h('div', { class: 'dsg-b' });
  constructor(private c: SolverClient, private designs: DesignStore, private ready: (ok: boolean) => void) {
    this.listBox = h('div', {}, this.table, h('details', { class: 'cmp-more', open: true }, h('summary', {}, '更多比較'), this.more));
    this.el.append(this.seg, h('div', { class: 'cmp-pick' }, this.tags, h('button', { class: 'act', 'aria-haspopup': 'dialog', onclick: () => this.open() }, '選擇比較項目'), this.refs[0].el), this.hint, this.cats, this.figs, this.listBox);
    this.dlg.append(h('header', {}, this.title, this.count, h('button', { class: 'on', onclick: () => this.dlg.close() }, '完成')), this.list);
    this.dlg.addEventListener('click', (e) => { if (e.target === this.dlg) this.dlg.close(); });
    designs.onChange(() => { if (this.el.isConnected) this.run(); });
  }
  private items() { return cmpItems(this.s, this.p, this.curName, (k) => lookup(k, this.designs)); }
  private change(d: Partial<CmpState>) { this.s = { ...this.s, ...d }; store.set('cmp', JSON.stringify(this.s)); this.run(); }
  reset() { this.openMenu(null); this.sel = {}; store.set('cmpSel', '{}'); this.s = defaultCmp(); this.cat = 'dop'; this.pickd = PICKD(); this.all = false; store.set('cmp', JSON.stringify(this.s)); }
  /** 教學與提問按鈕設定的對照，帶到比較頁 */
  fromAction(p: DeviceParams, ref: { name: string; p: DeviceParams }) { this.cat = 'list'; this.s = fromRef(this.s, p, ref); store.set('cmp', JSON.stringify(this.s)); }
  show(body: string[]) { this.s = { ...this.s, group: 'body', body, base: body[0] }; store.set('cmp', JSON.stringify(this.s)); }
  /** 目前元件、parameter 或 bias 改變後重算 */
  solve(p: DeviceParams, bias: Bias, sw: SweepSet, curName: string) { this.plan = sweepPlan(sw, bias); this.vceMax = sw.vceMax; this.p = p; this.bias = bias; this.curName = curName; this.run(); }
  private run() {
    const it = this.items(), id = ++this.seq, old = new Map(this.rows.map((r) => [r.id, r])); this.done = false; this.ready(false);
    // 新結果出來前保留舊曲線並淡化，避免畫面跳動
    const col = colors(it.map((v) => v.id), new Map(this.rows.map((r) => [r.id, r.color]))); this.rows = it.map((v, i) => ({ ...v, color: col[i], pt: null, g: null })); this.drawHead(); this.drawPicker();
    if (!it.length) { this.c.send({ ch: 'cmp', ps: [], bias: this.bias, sweeps: this.plan.jobs, vceMax: this.vceMax }, () => {}); return this.draw(); }
    const keep = it.every((v) => old.get(v.id)?.pt); if (keep) this.busy(true); else this.draw();
    this.c.send({ ch: 'cmp', ps: it.map((v) => v.p), bias: this.bias, sweeps: this.plan.jobs, vceMax: this.vceMax }, (r) => {
      if (id !== this.seq) return; if (r.error || !r.cmp) { this.busy(false); this.table.replaceChildren(h('p', { class: 'bad' }, `計算失敗：${r.error ?? '無結果'}`)); return; }
      const at = this.plan.at; this.rows = this.rows.map((v, i) => ({ ...v, pt: r.cmp!.pt[i] ?? null, g: r.cmp!.g[i]?.[at.dc] ?? null, gf: r.cmp!.g[i]?.[at.ft] ?? null, gc: r.cmp!.g[i]?.[at.cap] ?? null, o: r.cmp!.o[i] ?? null })); this.done = r.done; this.busy(false); this.draw(); if (r.done) this.ready(true);
    });
  }
  private busy(b: boolean) { for (const q of this.slots) q.plot.busy(b); this.table.classList.toggle('stale', b); }
  private get base() { return this.rows.find((r) => r.id === this.s.base) ?? this.rows[0]; }
  private pickRef(k: string) { const ids = this.rows.map((r) => r.id), had = ids.includes(k); this.s = setRef(this.s, k, ids); store.set('cmp', JSON.stringify(this.s)); if (had) { this.drawHead(); this.drawPicker(); this.draw(); } else this.run(); }
  /** Ref. 下拉選單：已選的項目在前；其他元件選了會一併加入比較 */
  private drawRefs() {
    const ids = this.rows.map((r) => r.id), body = this.s.group === 'body', full = ids.length >= MAX_CMP, o = (k: string, n: string) => h('option', { value: k }, n), rest: [string, string][] = !body ? [] : ([['cur', `目前元件：${this.curName}`], ...INDUSTRY.map((k) => [k, presetName(k)]), ...(['A', 'B', 'C'] as const).map((k) => [k, presetName(k)]), ...this.designs.list.map((d) => [`d:${d.id}`, d.name]), ...GE_ITEMS.map((g) => [g[0], g[1]]), ...BORON_ITEMS.map((g) => [g[0], g[1]])] as [string, string][]).filter(([k]) => !ids.includes(k));
    for (const { sel, el } of this.refs) {
      el.firstElementChild!.textContent = body ? 'Ref. device' : 'Ref.'; sel.setAttribute('aria-label', body ? 'Ref. device' : 'Ref.'); const more = h('optgroup', { label: full ? `其他（已選滿 ${MAX_CMP} 項）` : '其他（選了會加入比較）' }, ...rest.map(([k, n]) => o(k, n))); more.disabled = full;
      sel.replaceChildren(...(ids.length ? [h('optgroup', { label: '已選的比較項目' }, ...this.rows.map((r) => o(r.id, r.name)))] : [o('', '未選擇')]), ...(rest.length ? [more] : [])); sel.value = this.base?.id ?? '';
    }
  }
  private get cctx(): CmpCtx { return { bias: this.bias, vcb: { dc: this.job('dc').vcb, ft: this.job('ft').vcb, cap: this.job('cap').vcb }, all: this.all }; }
  private selKey(k: ChartK) { return `${this.rows.length === 2 ? 'p' : 'm'}:${k}`; }
  private setSel(k: ChartK, d: CmpSel | null) { const id = this.selKey(k); if (d) this.sel[id] = { ...this.sel[id], ...d }; else delete this.sel[id]; store.set('cmpSel', JSON.stringify(this.sel)); this.draw(); }
  private openMenu(s: { box: HTMLElement; k: ChartK } | null) { this.menuAt = s; if (!s) return this.menu.remove(); s.box.append(this.menu); this.drawMenu(); this.menu.scrollTop = 0; }
  private drawMenu() {
    const at = this.menuAt; if (!at) return; const k = at.k, sel = this.sel[this.selKey(k)] ?? {}; if (!cmpSpec(k, this.rows, this.base, this.cctx)) return this.openMenu(null);
    const c = cmpItemsOf(k, this.rows, this.base, this.cctx, sel), add = sel.add ?? [];
    drawItemMenu(this.menu, { base: c.base, items: c.items, picks: add, own: c.own, pick: (id, on) => { const l = togglePick(add, c.items, id, on); if (l) this.setSel(k, { add: l }); }, setOwn: (key, on) => this.setSel(k, { own: c.own.filter((q) => (q.key === key ? on : q.on)).map((q) => q.key) }), clear: this.sel[this.selKey(k)] ? ['恢復預設', () => this.setSel(k, null)] : null, close: () => this.openMenu(null) });
  }
  /** 代表一項的線條樣本：2 項時顏色代表物理量，只用線型區分；虛線為 ref. */
  private swatch(r: CmpRow) { return h('span', { class: 'sw', html: `<svg width="22" height="8" aria-hidden="true"><line x1="1" x2="21" y1="4" y2="4" stroke="${this.rows.length === 2 ? 'var(--ink)' : r.color}" stroke-width="2.5"${r === this.base ? ' stroke-dasharray="5 3"' : ''}/></svg>` }); }
  private remove(id: string) { this.change(this.s.group === 'body' ? { body: this.s.body.filter((k) => k !== id) } : { model: this.s.model.filter((k) => k !== id) }); }
  private drawHead() {
    this.drawRefs(); const g = this.s.group; this.seg.replaceChildren(...GROUPS.map(([k, n, t]) => h('button', { role: 'tab', class: k === g ? 'on' : '', 'aria-selected': String(k === g), onclick: () => this.change({ group: k }) }, h('b', {}, n), h('span', {}, t))));
    this.tags.replaceChildren(...this.rows.map((r) => h('span', { class: 'cmp-tag' }, this.swatch(r), r.name, r === this.base ? h('em', {}, 'Ref.') : '', g === 'model' && r.id === 'cur' ? '' : h('button', { 'aria-label': `移除 ${r.name}`, onclick: () => this.remove(r.id) }, '×'))));
    const src = g === 'body' && this.rows.some((r) => isIndustry(r.id)) ? '業界元件由公開文獻換算，來源見頁尾。' : '';
    this.hint.textContent = g === 'body' ? `只有 device body 不同；bias 與 parameter 全部使用目前的設定。${src}` : `元件固定為「${this.curName}」；每一欄只改一項，其餘與目前的設定相同。`;
  }
  private setCat(c: Cat) { this.cat = c; this.draw(); }
  private draw() {
    const R = this.rows, g = this.s.group, cat = this.cat, list = cat === 'list', few = R.length < 2, wait = !few && !R.every((r) => r.pt), msg = few ? '請按「選擇比較項目」，至少選 2 項。' : wait ? '計算中…' : '';
    this.cats.replaceChildren(...CATS.map(([k, n]) => h('button', { role: 'tab', class: k === cat ? 'on' : '', 'aria-selected': String(k === cat), onclick: () => this.setCat(k) }, n))); this.listBox.hidden = !list; this.figs.hidden = list;
    if (list && this.menuAt) this.openMenu(null);
    if (list) { if (msg) { this.table.replaceChildren(h('p', { class: 'cmp-empty' }, msg)); this.more.replaceChildren(); } else { this.drawTable(); this.drawMore(); } return; }
    const fail = '沒有收斂的結果。請降低 bias 或調整選項。';
    SLOTS[cat].forEach((all, i) => {
      const keys = all.filter((k) => hasChart(g, k)), q = this.slots[i]; q.box.hidden = !keys.length; if (!keys.length) { if (this.menuAt === q) this.openMenu(null); return; }
      const k = keys.includes(this.pickd[cat][i]) ? this.pickd[cat][i] : keys[0], name = chartName(k); q.k = k;
      q.bar.replaceChildren(chips(keys.map((v) => [v, chartName(v)] as const), k, (v) => { this.pickd[cat][i] = v; this.draw(); }, '圖'), h('div', { class: 'opts' }, ...(isPos(k) ? [h('button', { class: 'mini', onclick: () => { this.all = !this.all; this.draw(); } }, this.all ? '放大 base' : '顯示全元件')] : [])));
      if (msg) return q.plot.message(name, msg);
      const end = isPos(k) || (k === 'output' ? this.done : R.every((r) => r.g)), s = end || R.length > 2 ? cmpSpec(k, R, this.base, this.cctx, this.sel[this.selKey(k)], (id) => this.setSel(k, { add: (this.sel[this.selKey(k)]?.add ?? []).filter((p) => p.id !== id) })) : null;
      if (s) q.plot.set(s, `${R.length === 2 ? 'cp' : 'c'}:${k}`); else q.plot.message(name, end ? fail : '計算中…');
    });
    if (this.menuAt) { if (list || msg) this.openMenu(null); else this.drawMenu(); }
  }
  /** 每格列出數值與相對於基準的倍率 */
  private grid(ms: Metric[], head: boolean) {
    const B = this.base, cell = (m: Metric, r: CmpRow) => { const v = m[1](r), b = m[1](B), q = v / b; return h('td', {}, isFinite(v) ? m[2](v) : '—', r !== B && isFinite(q) && m[0] !== 'T_j' ? h('small', {}, `×${q >= 1000 || q < 0.01 ? q.toExponential(1).replace('e+', 'e') : q.toPrecision(3)}`) : ''); };
    const th = (r: CmpRow) => h('th', { class: r === B ? 'base' : '' }, h('button', { title: '設為 ref.', 'aria-pressed': String(r === B), onclick: () => this.pickRef(r.id) }, this.swatch(r), r.name), head ? h('small', { class: r.pt!.ok ? '' : 'bad' }, !r.pt!.ok ? (r.pt!.runaway ? 'thermal runaway' : '未收斂') : r === B ? 'Ref.' : '') : '');
    return h('div', { class: 'scroll' }, h('table', { class: 'cmp-t' }, h('thead', {}, h('tr', {}, h('th'), ...this.rows.map(th))), h('tbody', {}, ...ms.map((m) => h('tr', {}, h('th', {}, rich(m[0])), ...this.rows.map((r) => cell(m, r)))))));
  }
  private metrics(): Metric[] {
    const M = (f: (m: NonNullable<CmpRow['pt']>['metrics']) => number) => (r: CmpRow) => (r.pt?.ok ? f(r.pt.metrics) : NaN), A = (v: number) => eng(v, 'A'), G = (v: number) => eng(v, 'Hz');
    return [['I_C', M((m) => m.ic), A], ['I_B', M((m) => m.ib), A], ['β', M((m) => m.beta), (v) => (v >= 100 ? v.toFixed(0) : v.toPrecision(3))], ['V_A', M((m) => m.va), (v) => eng(v, 'V')], ['τ_B', M((m) => m.tauB), (v) => eng(v, 's')], ['f_T', M((m) => m.fT), G], ['Peak f_T', (r) => (r.gf ? fTpeak(r.gf).fT : NaN), G], ['f_max（parasitic 假設值）', (r) => (r.pt?.ok ? r.pt.hf?.fmax ?? NaN : NaN), G], ['R_B,sheet', M((m) => m.rbs), (v) => `${eng(v, 'Ω')}/□`], ...(this.rows.some((r) => r.p.selfHeat) ? [['T_j', M((m) => m.tj), (v: number) => `${v.toFixed(1)} K`] as Metric] : [])];
  }
  private drawTable() { this.table.replaceChildren(this.grid(this.metrics(), true), h('p', { class: 'hint' }, rich(`V_BE ${this.bias.vbe.toFixed(3)} V、V_CE ${this.bias.vce.toFixed(2)} V；Peak f_T 取自 V_BE ${this.job('ft').range.map((v) => v.toFixed(2)).join('–')} V、V_CB ${this.job('ft').vcb.toFixed(2)} V 的 sweep。×為相對於 ref.「${this.base.name}」的倍率，可在上方改選 ref.。`))); }
  private drawMore() {
    const R = this.rows, B = this.base, out: Node[] = [], ic = B.pt!.ok ? B.pt!.metrics.ic : NaN, G = (v: number) => eng(v, 'Hz'), plain = (head: string, rows: [string, string[]][]) => h('div', { class: 'scroll' }, h('table', { class: 'cmp-t' }, h('thead', {}, h('tr', {}, h('th', {}, head), ...R.map((r) => h('th', {}, r.name)))), h('tbody', {}, ...rows.map(([n, c]) => h('tr', {}, h('th', {}, rich(n)), ...c.map((t) => h('td', {}, t)))))));
    if (this.s.group === 'body') { const d = STRUCT.filter(([, f]) => R.some((r) => f(r.p) !== f(B.p))); out.push(h('h3', {}, '結構差在哪裡'), d.length ? plain('', d.map(([n, f]) => [n, R.map((r) => f(r.p))])) : h('p', { class: 'hint' }, '選取的元件結構相同。'), h('p', { class: 'hint' }, 'Doping 單位為 cm⁻³，base 總劑量為 cm⁻²；只列出有差異的項目。')); }
    if (R.every((r) => r.g)) out.push(h('h3', {}, rich('相同 I_C 時的 f_T')), this.grid([['f_T（相同 I_C）', (r) => fTat(r.gf!, ic), G], ['Peak f_T 的 I_C', (r) => fTpeak(r.gf!).ic, (v) => eng(v, 'A')]], false), h('p', { class: 'hint' }, rich(`I_C 取 ref.「${B.name}」的 ${eng(ic, 'A')}。相同 V_BE 時各項電流不同，f_T 差異多半只是電流差。達不到這個電流的顯示「—」。${R.some((r) => fTpeak(r.gf!).edge) ? '有項目的 peak 落在 sweep 邊界，真正的 peak 可能更高。' : ''}`)));
    const D = R.map((r) => (r.pt?.ok ? delayOf(r.pt) : null)), z = D.find(Boolean); if (z) out.push(h('h3', {}, 'Delay 花在哪裡'), plain('', [...z.zones.map((q, i): [string, string[]] => [q.name, D.map((d) => (d ? `${fs(d.zones[i].tau)}（${pct(d.zones[i].share)}）` : '—'))]), ['合計', D.map((d) => (d ? fs(d.total) : '—'))]]), h('p', { class: 'hint' }, rich('相同 V_BE 下比較；E-B 充電時間約與 I_C 成反比，電流小的項目這一段會較大。')));
    const uni = boronKey(B.p) === 'uniform'; if (!uni && R.some((r) => r !== B && sameExceptGe(r.p, B.p))) out.push(h('h3', {}, 'Low injection 解析式倍率'), h('p', { class: 'hint' }, `不適用：解析式假設 base doping 均勻，目前的 boron 為 ${boronName(B.p)}。請看上面的數值解。`));
    const an = R.filter((r) => r !== B && r.pt?.ok && B.pt!.ok && r.pt.metrics.tj === 300 && B.pt!.metrics.tj === 300 && B.p.geE === 0 && B.p.geC === 0 && uni && sameExceptGe(r.p, B.p)).map((r) => ({ r, a: analyticRatios(r.pt!.metrics.dE0, r.pt!.metrics.dEw) })), x = (v: number) => `×${v.toPrecision(3)}`;
    if (an.length) out.push(h('h3', {}, 'Low injection 解析式倍率'), h('div', { class: 'scroll' }, h('table', { class: 'cmp-t' }, h('thead', {}, h('tr', {}, h('th'), ...an.map((v) => h('th', {}, v.r.name)))), h('tbody', {}, ...([['I_C、β', (v) => x(v.a.ic)], ['V_A', (v) => x(v.a.va)], ['τ_B', (v) => x(v.a.tauB)]] as [string, (v: (typeof an)[number]) => string][]).map(([n, f]) => h('tr', {}, h('th', {}, rich(n)), ...an.map((v) => h('td', {}, f(v)))))))), h('p', { class: 'hint' }, '只在 ref. 無 Ge、其餘結構相同、300 K、low injection 且 base doping 均勻時成立。'));
    this.more.replaceChildren(...out);
  }
  private open() { if (!this.dlg.isConnected) document.body.append(this.dlg); this.dlg.showModal(); this.drawPicker(); this.list.scrollTop = 0; }
  private drawPicker() {
    if (!this.dlg.open) return; const s = this.s, body = s.group === 'body', n = this.rows.length, full = n >= MAX_CMP, top = this.list.scrollTop, foc = (document.activeElement as HTMLElement | null)?.dataset?.cmp;
    this.title.textContent = body ? '選擇要比較的 Device body' : '選擇要比較的 Parameter & model'; this.count.textContent = `已選 ${n}／${MAX_CMP}`;
    const row = (key: string, name: string, on: boolean, dis: boolean, set: (v: boolean) => void, ...tail: (Node | string)[]) => { const i = h('input', { type: 'checkbox', 'data-cmp': key, onchange: () => set(i.checked) }); i.checked = on; i.disabled = dis; return h('div', { class: `pk-r${dis ? ' dis' : ''}` }, h('label', {}, i, h('span', {}, rich(name))), ...tail); };
    const set = (t: string, ...k: Node[]) => h('fieldset', {}, h('legend', {}, t), ...k);
    if (body) { const same = (k: string, t: string) => (sameBody(lookup(k, this.designs)!.p, this.p) ? `${t}（同目前元件）` : t);
      const r = (k: string, name: string) => { const on = s.body.includes(k); return row(k, name, on, !on && full, (v) => this.change({ body: v ? [...s.body.filter((q) => this.rows.some((w) => w.id === q)), k] : s.body.filter((q) => q !== k) })); };
      this.list.replaceChildren(this.refs[1].el, set('目前', r('cur', `目前元件：${this.curName}`), ...(s.extra ? [r('extra', `教學或提問帶入：${s.extra.name}`)] : [])), set('業界（由公開文獻換算）', ...INDUSTRY.map((k) => r(k, same(k, presetName(k))))), set('教學', r('A', same('A', 'A：教學 SiGe HBT')), r('B', same('B', 'B：Si BJT')), r('C', same('C', 'C：傳統 Si BJT'))),
        set('我的設計', ...(this.designs.list.length ? this.designs.list.map((d) => r(`d:${d.id}`, d.name)) : [h('p', { class: 'hint' }, '還沒有儲存的設計。在「Device body」設定畫面可以命名儲存。')])), set('目前元件換 Ge profile', ...GE_ITEMS.map((g) => r(g[0], g[1]))), set('目前元件換 boron profile（總劑量相同）', ...BORON_ITEMS.map((g) => r(g[0], g[1]))));
    } else {
      const r = (k: ModelKey, name: string, ...tail: (Node | string)[]) => { const on = s.model.includes(k), off = modelOff(k, this.p); return row(k, name, on && !off, off || (!on && full), (v) => this.change({ model: v ? [...s.model, k] : s.model.filter((q) => q !== k) }), ...tail); };
      this.list.replaceChildren(this.refs[1].el, h('p', { class: 'hint' }, `「目前設定」固定在第一欄。勾選的每一項各成一欄，只改那一項。`),
        set('Model 開關', ...FLAG_ITEMS.map(([k, name]) => r(k, name, h('span', { class: 'pk-v' }, `目前 ${this.p[k] ? '開' : '關'} → 比較 ${this.p[k] ? '關' : '開'}`)))),
        set('Parameter', ...NUM_ITEMS.map(([k, name, unit, lo, hi]) => { const i = h('input', { type: 'text', inputmode: 'decimal', class: 'num', 'data-cmp': `n:${k}`, value: numText(k, s.vals[k]).split(' ')[0], 'aria-label': `${name} 比較值`, onchange: () => { const v = parseFloat(i.value), q = isFinite(v) ? Math.max(lo, Math.min(hi, v)) : s.vals[k]; i.value = numText(k, q).split(' ')[0]; this.change({ vals: { ...this.s.vals, [k]: q } }); } }); return r(k, name, h('span', { class: 'pk-v' }, modelOff(k, this.p) ? '需先在「Model & Parameter」開啟 self-heating' : `目前 ${numText(k, this.p[k])} → 比較 `, i, ` ${unit}`)); })));
    }
    this.list.scrollTop = top; if (foc) this.list.querySelector<HTMLElement>(`[data-cmp="${foc}"]`)?.focus({ preventScroll: true });
  }
  csv(): string {
    const L = [`# SiGe HBT & BJT Interactive Lab v${VERSION} (${VERSION_DATE}), 1D teaching model`, `# comparison: ${this.s.group === 'body' ? 'device body' : 'parameter & model'}`, `# ref: ${this.base?.name ?? ''}`, `# bias: VBE=${this.bias.vbe} V, VCE=${this.bias.vce} V`, ...this.rows.map((r, i) => `# ${i + 1}: ${r.name} ${JSON.stringify(r.p)}`), '[metrics]', 'item,converged,IC_A,IB_A,beta,VA_V,tauB_s,fT_Hz,peak_fT_Hz,fmax_assumed_parasitics_Hz,RB_sheet_ohm,Tj_K'];
    this.rows.forEach((r, i) => { const m = r.pt!.metrics; L.push([i + 1, r.pt!.ok ? 1 : 0, ...(r.pt!.ok ? [m.ic, m.ib, m.beta, m.va, m.tauB, m.fT, fTpeak(r.gf!).fT, r.pt!.hf?.fmax ?? '', m.rbs, m.tj] : Array(10).fill(''))].join(',')); });
    const AT: [string, SweepKind, (r: CmpRow) => SweepRow[]][] = [['gummel', 'dc', (r) => r.g!], ...(this.plan.at.ft !== this.plan.at.dc ? [['fT/fmax sweep', 'ft', (r: CmpRow) => r.gf!] as [string, SweepKind, (r: CmpRow) => SweepRow[]]] : []), ...(this.plan.at.cap !== this.plan.at.dc ? [['capacitance sweep', 'cap', (r: CmpRow) => r.gc!] as [string, SweepKind, (r: CmpRow) => SweepRow[]]] : [])];
    for (const [n, k, f] of AT) { L.push(`[${n} VCB=${this.job(k).vcb} V]`, 'item,VBE_V,converged,IC_A,IB_A,beta,fT_Hz,Tj_K,fmax_assumed_parasitics_Hz,Cin_F'); this.rows.forEach((r, i) => { for (const q of f(r)) L.push([i + 1, q.vbe.toFixed(3), q.ok ? 1 : 0, q.ic, q.ib, q.beta, q.fT, q.tj, q.hf?.fmax ?? '', q.cin].join(',')); }); }
    L.push(`[output VBE=${this.bias.vbe} V]`, 'item,VCE_V,converged,IC_A,Tj_K'); this.rows.forEach((r, i) => { for (const q of r.o?.pts ?? []) L.push([i + 1, q.vce.toFixed(3), q.ok ? 1 : 0, q.ic, q.tj].join(',')); });
    return L.join('\n');
  }
}
