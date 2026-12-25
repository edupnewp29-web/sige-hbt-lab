import { h } from './dom';
import { maxButton } from './fullscreen';
/** 可拖動、可收合的面板；桌機以標題列拖動，手機只保留收合 */
export class Panel {
  readonly el: HTMLElement; readonly body = h('div', { class: 'p-body' }); private x = 0; private y = 0; private static z = 5; private btn: HTMLButtonElement;
  constructor(readonly id: string, title: string, ...actions: HTMLElement[]) {
    this.btn = h('button', { class: 'mini', 'aria-expanded': 'true', onclick: () => this.collapse(!this.el.classList.contains('closed')) }, '收合');
    const head = h('header', { class: 'p-head' }, h('span', { class: 'grip', 'aria-hidden': 'true' }, '⠿'), h('h2', {}, title), ...actions, ...(id === 'left' ? [] : [maxButton(() => this.el, '這個面板', () => this.collapse(false))]), this.btn);
    this.el = h('section', { class: `panel panel-${id}`, 'aria-label': title }, head, this.body);
    head.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button') || this.el.classList.contains('max') || matchMedia('(max-width: 900px)').matches) return;
      const sx = e.clientX - this.x, sy = e.clientY - this.y; head.setPointerCapture(e.pointerId); this.el.style.zIndex = String(++Panel.z);
      const mv = (v: PointerEvent) => { const r = this.el.getBoundingClientRect(), nx = v.clientX - sx, ny = v.clientY - sy, L = r.left - this.x, T = r.top - this.y; this.x = Math.max(80 - r.width - L, Math.min(innerWidth - 80 - L, nx)); this.y = Math.max(-T, Math.min(innerHeight - 40 - T, ny)); this.apply(); };
      const up = () => { head.removeEventListener('pointermove', mv); head.removeEventListener('pointerup', up); head.removeEventListener('pointercancel', up); };
      head.addEventListener('pointermove', mv); head.addEventListener('pointerup', up); head.addEventListener('pointercancel', up);
    });
  }
  private apply() { this.el.style.transform = this.x || this.y ? `translate(${this.x}px,${this.y}px)` : ''; }
  collapse(c: boolean) { this.el.classList.toggle('closed', c); this.btn.textContent = c ? '展開' : '收合'; this.btn.setAttribute('aria-expanded', String(!c)); }
  reset() { this.x = this.y = 0; this.apply(); this.el.style.zIndex = ''; this.collapse(false); }
}
