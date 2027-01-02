import type { Bias, DeviceParams } from '../physics/params';
import { h, rich } from './dom';
type Flag = 'bgn' | 'vsat' | 'geMob' | 'geDos' | 'geEps' | 'selfHeat';
/** 一組滑桿與開關；set() 依目前參數更新畫面，不會回頭觸發 on */
export class Controls {
  private ctl = new Map<string, (v: number) => void>(); private chk = new Map<Flag, HTMLInputElement>();
  constructor(private on: (p: Partial<DeviceParams>) => void) {}
  /** 直接對應一個元件參數的滑桿；step = 0 代表對數 */
  param(k: keyof DeviceParams, name: string, unit: string, a: number, b: number, step: number, dig = 0) { return this.slider(k, name, unit, a, b, step, (v) => this.on({ [k]: v }), dig); }
  slider(key: string, name: string, unit: string, a: number, b: number, step: number, on: (v: number) => void, dig = 0): HTMLElement {
    const log = step === 0, r = h('input', { type: 'range', min: log ? Math.log10(a) : a, max: log ? Math.log10(b) : b, step: log ? 0.01 : step, 'aria-label': `${name}${unit ? `（${unit}）` : ''}` }), n = h('input', { type: 'text', inputmode: 'decimal', class: 'num', 'aria-label': `${name} 數值` });
    const f = (v: number) => (log ? (a >= 1 && b <= 1e5 ? String(+v.toPrecision(3)) : v.toExponential(1).replace('e+', 'e')) : v.toFixed(dig)); let last = NaN;
    r.addEventListener('input', () => { const v = log ? +(10 ** +r.value).toPrecision(2) : +r.value; last = v; n.value = f(v); on(v); });
    n.addEventListener('change', () => { const v = parseFloat(n.value); if (isFinite(v)) { last = Math.max(a, Math.min(b, v)); r.value = String(log ? Math.log10(last) : last); on(last); } n.value = f(last); });
    this.ctl.set(key, (v) => { if (v !== last) { last = v; r.value = String(log ? Math.log10(v) : v); if (document.activeElement !== n) n.value = f(v); } r.style.setProperty('--f', `${((+r.value - +r.min) / (+r.max - +r.min)) * 100}%`); });
    return h('label', { class: 'row', 'data-key': key }, h('span', { class: 'nm' }, rich(name)), h('span', { class: 'val' }, n, h('em', {}, unit)), r);
  }
  check(k: Flag, name: string) { const c = h('input', { type: 'checkbox', onchange: () => this.on({ [k]: c.checked }) }); this.chk.set(k, c); return h('label', { class: 'chk' }, c, name); }
  set(p: DeviceParams, b?: Bias, more?: Record<string, number>) {
    const v: Record<string, number> = { ...(p as unknown as Record<string, number>), ...b, ...more, geE: p.geE * 100, geC: p.geC * 100, nbPos: p.nbPos * 100, nbW: p.nbW * 100 };
    for (const [k, c] of this.ctl) c(v[k]); for (const [k, c] of this.chk) c.checked = p[k];
  }
}
