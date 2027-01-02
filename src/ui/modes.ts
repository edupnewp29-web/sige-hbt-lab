import type { SolverClient } from '../worker/client';
import type { Check } from '../solver/validation';
import { LESSONS } from '../content/lessons';
import { OUT_OF_SCOPE, QAS } from '../content/qa';
import type { Action } from '../content/types';
import { h, rich, store, tex } from './dom';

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
    const list = h('div'), inp = h('input', { type: 'search', placeholder: '搜尋提問，例如 V_A、Kirk、capacitance', 'aria-label': '搜尋提問' });
    const draw = () => {
      const k = inp.value.trim().toLowerCase(), hit = QAS.filter((q) => !k || [q.q, q.short, q.infer, q.topic].join(' ').toLowerCase().includes(k)), tp = [...new Set(hit.map((q) => q.topic))];
      list.replaceChildren(...tp.flatMap((t) => [h('h3', {}, rich(t)), ...hit.filter((q) => q.topic === t).map((q) => h('details', { id: `q-${q.id}` }, h('summary', {}, rich(q.q)), h('p', { class: 'core' }, rich(q.short)), ...(q.tex ?? []).map(tex),
        h('div', { class: 'src book' }, h('b', {}, '教科書　'), rich(q.book)), h('div', { class: 'src infer' }, h('b', {}, '推論　'), rich(q.infer)), q.proof && h('div', { class: 'src proof' }, h('b', {}, '本 App 實算　'), rich(q.proof)), acts(q.acts, run)))]), ...(hit.length ? [] : [h('p', {}, '找不到符合的提問。')]));
    };
    inp.addEventListener('input', draw); draw();
    this.el.append(h('p', { class: 'hint' }, `整理自你讀教科書時問過的 ${QAS.length} 題。每題先給教科書說法，再給推論（分開標示），最後是求解器實算。按按鈕可直接重現。`), inp, list, h('p', { class: 'hint' }, OUT_OF_SCOPE));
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
