import type { SolverClient } from '../worker/client';
import type { PointResult, SweepRow, VariantRow } from '../solver/jobs';
import { delayOf, fs, pct } from '../solver/delay';
import { fTat, fTpeak } from '../solver/compare';
import type { Check } from '../solver/validation';
import type { DeviceParams } from '../physics/params';
import { LESSONS } from '../content/lessons';
import { OUT_OF_SCOPE, QAS } from '../content/qa';
import type { Action } from '../content/types';
import { analyticRatios } from '../solver/extract';
import { eng, h, rich, store, tex } from './dom';

const acts = (l: Action[], run: (a: Action) => void) => h('div', { class: 'acts' }, ...l.map((a) => h('button', { class: 'act', onclick: () => run(a) }, rich(a.label))));
export class TeachView {
  readonly el = h('div', { class: 'teach' }); private i = Math.min(LESSONS.length - 1, Math.max(0, +(store.get('step') ?? 0) || 0));
  constructor(private run: (a: Action) => void) { this.draw(); }
  private go(i: number) { this.i = i; store.set('step', String(i)); this.draw(); this.el.closest('.p-body')?.scrollTo(0, 0); }
  private draw() {
    const L = LESSONS[this.i];
    this.el.replaceChildren(
      h('nav', { class: 'steps', 'aria-label': '教學步驟' }, ...LESSONS.map((l, k) => h('button', { class: k === this.i ? 'on' : '', 'aria-current': k === this.i ? 'step' : undefined, title: l.title, onclick: () => this.go(k) }, String(k + 1)))),
      h('h3', {}, rich(`${this.i + 1}. ${L.title}`)), ...(L.fig ? [h('div', { class: 'fig', html: L.fig })] : []), h('p', { class: 'core' }, rich(L.core)), ...L.tex.map(tex), h('p', {}, rich(L.plain)),
      h('div', { class: 'ana' }, h('p', {}, h('b', {}, '類比　'), rich(L.analogy)), h('p', { class: 'lim' }, rich(L.limit))),
      h('div', { class: 'task' }, h('b', {}, '動手做　'), rich(L.task), acts(L.acts, this.run)),
      h('div', { class: 'pn' }, h('button', { disabled: this.i === 0, onclick: () => this.go(this.i - 1) }, '← 上一步'), h('button', { disabled: this.i === LESSONS.length - 1, onclick: () => this.go(this.i + 1) }, '下一步 →')));
  }
}
export class QaView {
  readonly el = h('div', { class: 'qa' });
  constructor(run: (a: Action) => void) {
    const list = h('div'), inp = h('input', { type: 'search', placeholder: '搜尋提問，例如 V_A、Kirk、電容', 'aria-label': '搜尋提問' });
    const draw = () => {
      const k = inp.value.trim().toLowerCase(), hit = QAS.filter((q) => !k || [q.q, q.short, q.infer, q.topic].join(' ').toLowerCase().includes(k)), tp = [...new Set(hit.map((q) => q.topic))];
      list.replaceChildren(...tp.flatMap((t) => [h('h3', {}, rich(t)), ...hit.filter((q) => q.topic === t).map((q) => h('details', { id: `q-${q.id}` }, h('summary', {}, rich(q.q)), h('p', { class: 'core' }, rich(q.short)), ...(q.tex ?? []).map(tex),
        h('div', { class: 'src book' }, h('b', {}, '教科書　'), rich(q.book)), h('div', { class: 'src infer' }, h('b', {}, '推論　'), rich(q.infer)), q.proof && h('div', { class: 'src proof' }, h('b', {}, '本 App 實算　'), rich(q.proof)), acts(q.acts, run)))]), ...(hit.length ? [] : [h('p', {}, '找不到符合的提問。')]));
    };
    inp.addEventListener('input', draw); draw();
    this.el.append(h('p', { class: 'hint' }, `整理自你讀教科書時問過的 ${QAS.length} 題。每題先給教科書說法，再給推論（分開標示），最後是求解器實算。按按鈕可直接重現。`), inp, list, h('p', { class: 'hint' }, OUT_OF_SCOPE));
  }
}
export class CompareView {
  readonly el = h('div', { class: 'cmp' }); private tbl = h('div'); private vt = h('div'); private stamp = ''; private ft = h('div'); private last: { d: PointResult; r: PointResult; name: string } | null = null; private sw: { dev: SweepRow[]; ref: SweepRow[] } | null = null; private vcb = 0;
  constructor(private c: SolverClient, private get: () => DeviceParams, onRef: (k: 'si' | 'cold' | 'pin') => void) {
    this.el.append(h('div', { class: 'acts' }, h('button', { class: 'act', onclick: () => onRef('si') }, '對照：同摻雜、無 Ge'), h('button', { class: 'act', onclick: () => onRef('cold') }, '對照：同元件、關閉自發熱'), h('button', { class: 'act', onclick: () => onRef('pin') }, '把目前元件釘選為對照')), this.tbl, this.ft, h('h3', {}, 'Ge 形狀總表'), h('p', { class: 'hint' }, rich('沿用目前 doping，V_BE 0.65 V、V_CB 1 V；f_T peak 取 V_CB = 1 V 的 sweep。')), h('button', { class: 'act', onclick: () => this.variants() }, '計算 Ge 形狀總表'), this.vt);
  }
  private variants() {
    const p = this.get(), key = (this.stamp = JSON.stringify(p)), x = 0.15; this.vt.textContent = '計算中…';
    this.c.send({ ch: 'variants', p, list: [{ name: '無 Ge', geE: 0, geC: 0 }, { name: 'Box 7.5%', geE: x / 2, geC: x / 2 }, { name: '三角形 0→15%', geE: 0, geC: x }, { name: '梯形 5→15%', geE: 0.05, geC: x }, { name: 'Box 15%', geE: x, geC: x }, { name: '倒三角 15→0%', geE: x, geC: 0 }] }, (r) => {
      if (this.stamp !== key) return; if (r.error) { this.vt.textContent = `計算失敗：${r.error}`; return; }
      const R = r.variants!, best = (f: (v: VariantRow) => number, lo = false) => { const o = R.filter((v) => v.ok).map(f).filter(isFinite); return lo ? Math.min(...o) : Math.max(...o); };
      const cols: [string, (v: VariantRow) => number, (n: number) => string, boolean][] = [['β', (v) => v.beta, (n) => n.toFixed(0), false], ['V_A（V）', (v) => v.va, (n) => n.toFixed(0), false], ['β·V_A（V）', (v) => v.bva, (n) => n.toPrecision(3), false], ['τ_B（ps）', (v) => v.tauB * 1e12, (n) => n.toFixed(2), true], ['f_T peak（GHz）', (v) => v.fTpk / 1e9, (n) => n.toFixed(0), false]];
      this.vt.replaceChildren(h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Ge 形狀'), ...cols.map((c) => h('th', {}, rich(c[0]))))), h('tbody', {}, ...R.map((v) => h('tr', {}, h('th', {}, v.name), ...cols.map(([, f, s, lo]) => h('td', { class: v.ok && f(v) === best(f, lo) ? 'best' : '' }, v.ok ? s(f(v)) : '未收斂'))))))), h('p', { class: 'hint' }, r.done ? '粗體為該欄最佳。Box 7.5% 與三角形的總 Ge 量相同。' : `計算中 ${R.length}/6…`));
    });
  }
  invalidate() { if (this.stamp && this.stamp !== JSON.stringify(this.get())) { this.stamp = ''; this.vt.textContent = 'Doping 或模型已變更，請重新計算。'; } }
  setSweep(s: { dev: SweepRow[]; ref: SweepRow[] } | null, vcb: number) { this.sw = s; this.vcb = vcb; this.drawFt(); }
  /** f_T 三種比法：相同 V_BE 時電流可差數百倍，因此另列相同 I_C 與各自 peak */
  private drawFt() {
    const l = this.last; if (!l || !l.d.ok || !l.r.ok) { this.ft.replaceChildren(); return; }
    this.drawFtTable(l); this.ft.append(...this.delay(l));
  }
  /** 兩個元件各把時間花在哪裡（與 3D 圖著色同一組數字） */
  private delay(l: { d: PointResult; r: PointResult; name: string }): Node[] {
    const a = delayOf(l.d), b = delayOf(l.r); if (!a || !b) return []; const c = (z: { tau: number; share: number }, top: boolean) => h('td', { class: top ? 'k' : '' }, `${fs(z.tau)}（${pct(z.share)}）`);
    return [h('h3', {}, '延遲花在哪裡'), h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ...['區域', '目前元件', l.name, '倍率'].map((t) => h('th', {}, t)))), h('tbody', {}, ...a.zones.map((z, i) => h('tr', {}, h('th', {}, z.name), c(z, z === a.top), c(b.zones[i], b.zones[i] === b.top), h('td', {}, `×${(z.tau / b.zones[i].tau).toPrecision(3)}`))), h('tr', {}, h('th', {}, '合計'), h('td', {}, fs(a.total)), h('td', {}, fs(b.total)), h('td', {}, `×${(a.total / b.total).toPrecision(3)}`))))),
      h('p', { class: 'hint' }, rich('兩者在相同 V_BE 下比較，電流不同；E-B 充電時間約與 I_C 成反比，因此電流小的元件這一項會很大。藍字為各自最慢的一段。'))];
  }
  private drawFtTable(l: { d: PointResult; r: PointResult; name: string }) {
    if (!this.sw) { this.ft.replaceChildren(h('h3', {}, rich('f_T 的三種比法')), h('p', { class: 'hint' }, '計算 sweep 中…')); return; }
    const ic = l.d.metrics.ic, a = fTat(this.sw.dev, ic), b = fTat(this.sw.ref, ic), pa = fTpeak(this.sw.dev), pb = fTpeak(this.sw.ref), G = (v: number) => (isFinite(v) ? eng(v, 'Hz') : '—'), A = (v: number) => eng(v, 'A');
    const row = (n: string, x: number, y: number, c1: string, c2: string) => h('tr', {}, h('th', {}, rich(n)), h('td', {}, G(x)), h('td', {}, G(y)), h('td', { class: 'k' }, isFinite(x / y) ? `×${(x / y).toPrecision(3)}` : '—'), h('td', {}, rich(c1)), h('td', {}, rich(c2)));
    const no = !isFinite(b) ? `${l.name} 在 sweep 範圍內達不到這個 I_C` : '';
    this.ft.replaceChildren(h('h3', {}, rich('f_T 的三種比法')), h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ...['比較條件', '目前元件', l.name, '倍率', '目前元件的 I_C', '對照元件的 I_C'].map((t) => h('th', {}, rich(t))))), h('tbody', {},
      row('相同 V_BE', l.d.metrics.fT, l.r.metrics.fT, A(l.d.metrics.ic), A(l.r.metrics.ic)), row('相同 I_C', a, b, A(ic), no || A(ic)), row('Peak f_T', pa.fT, pb.fT, `${A(pa.ic)}${pa.edge ? '（掃描邊界）' : ''}`, `${A(pb.ic)}${pb.edge ? '（掃描邊界）' : ''}`)))),
      h('p', { class: 'hint' }, rich(`相同 V_BE 時兩者電流不同，f_T 差異多半只是電流差。電路以電流偏壓，請看「相同 I_C」與「Peak f_T」。後兩列取自 V_CB ${this.vcb.toFixed(2)} V 的 sweep。`)));
  }
  set(d: PointResult, r: PointResult, name: string) { this.last = { d, r, name }; this.drawFt();
    if (!d.ok || !r.ok) { this.tbl.replaceChildren(h('p', { class: 'bad' }, `⚠ ${!d.ok ? '目前元件' : name}${(!d.ok ? d : r).runaway ? '熱失控' : '未收斂'}，無法比較倍率。`)); return; }
    const a = d.metrics, b = r.metrics, an = a.tj === 300 && b.tj === 300 && r.params.geE === 0 && r.params.geC === 0 && d.params.NbE === r.params.NbE && d.params.NbC === r.params.NbC && d.params.Wb === r.params.Wb && d.params.Nc === r.params.Nc ? analyticRatios(a.dE0, a.dEw) : null;
    const row = (n: string, x: number, y: number, f: (v: number) => string, t?: number) => h('tr', {}, h('th', {}, rich(n)), h('td', {}, f(x)), h('td', {}, f(y)), h('td', { class: 'k' }, isFinite(x / y) ? `×${(x / y).toPrecision(3)}` : '—'), h('td', {}, t ? `×${t.toPrecision(3)}` : '—'));
    const A = (v: number) => eng(v, 'A'), num = (v: number) => (isFinite(v) ? v.toPrecision(3) : '—');
    this.tbl.replaceChildren(h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ...['', '目前元件', name, '倍率', '低注入解析式'].map((t) => h('th', {}, t)))), h('tbody', {}, row('I_C', a.ic, b.ic, A, an?.ic), row('I_B', a.ib, b.ib, A, an ? 1 : undefined), row('β', a.beta, b.beta, num, an?.ic), row('V_A', a.va, b.va, (v) => eng(v, 'V'), an?.va), row('τ_B', a.tauB, b.tauB, (v) => eng(v, 's'), an?.tauB), row('f_T（相同 V_BE）', a.fT, b.fT, (v) => eng(v, 'Hz')), row('f_max（寄生假設值）', d.hf?.fmax ?? NaN, r.hf?.fmax ?? NaN, (v) => eng(v, 'Hz')), ...(a.tj !== 300 || b.tj !== 300 ? [row('T_j', a.tj, b.tj, (v) => `${v.toFixed(1)} K`)] : []), row('R_B,sheet', a.rbs, b.rbs, (v) => `${eng(v, 'Ω')}/□`)))),
      h('p', { class: 'hint' }, rich(an ? `解析式取 neutral base 邊界：ΔE0 ${(a.dE0 * 1e3).toFixed(1)} meV、ΔEgr ${((a.dEw - a.dE0) * 1e3).toFixed(1)} meV、u = ${an.u.toFixed(2)}。只在低注入、均勻 base doping 下成立。${a.pmaxInj > 0.05 ? ' 目前 base 內 n/N_B 已超過 5%，兩者會開始偏離。' : ''}` : '解析式只在「同 doping、對照元件無 Ge、兩者皆為 300 K」時列出。')));
  }
}
export class ValidateView {
  readonly el = h('div', { class: 'val-v' }); private out = h('div'); private ran = false; private btn: HTMLButtonElement;
  constructor(private c: SolverClient) { this.btn = h('button', { class: 'act', onclick: () => this.run() }, '重新執行'); this.el.append(h('p', { class: 'hint' }, '以下在你的瀏覽器內即時執行，與 Vitest 自動化測試使用同一份程式碼。'), this.btn, this.out); }
  start() { if (!this.ran) this.run(); }
  private run() {
    this.ran = true; this.btn.disabled = true; this.out.textContent = '執行中…';
    this.c.send({ ch: 'validate' }, (r) => {
      if (r.done) this.btn.disabled = false; if (r.error) { this.out.textContent = `執行失敗：${r.error}`; return; }
      const all = r.validate!.flatMap((v) => v.checks), dv = all.filter((c) => c.deviation && !c.pass), bad = all.filter((c) => !c.pass && !c.deviation), inf = all.filter((c) => c.info), ok = all.filter((c) => c.pass && !c.info);
      const st = (c: Check) => (c.info ? ['i', '報告'] : c.pass ? ['g', '✓ 通過'] : c.deviation ? ['w', '△ 偏離'] : ['b', '✗ 未通過']);
      this.out.replaceChildren(h('p', { class: 'sum' }, `${r.done ? '' : `執行中 ${Math.round(r.progress! * 100)}%　`}通過 ${ok.length}、未通過 ${bad.length}、偏離原門檻但有物理依據 ${dv.length}、只報告 ${inf.length}`),
        ...(['基本', 'SiGe 對 Si', '交叉檢查', '電路'] as const).flatMap((g) => { const l = all.filter((c) => c.group === g); return l.length ? [h('h3', {}, g), h('div', { class: 'scroll' }, h('table', { class: 'vt' }, h('thead', {}, h('tr', {}, ...['結果', '項目', '數值', '目標', '誤差'].map((t) => h('th', {}, t)))), h('tbody', {}, ...l.flatMap((c) => { const [k, t] = st(c); return [h('tr', {}, h('td', { class: `st ${k}` }, t), h('td', {}, rich(c.name)), h('td', {}, c.value), h('td', {}, c.target), h('td', {}, c.error ?? '')), c.note ? h('tr', { class: 'nt' }, h('td'), h('td', { colspan: 4 }, rich(c.note))) : null].filter((x): x is HTMLTableRowElement => !!x); }))))] : []; }));
    });
  }
}
