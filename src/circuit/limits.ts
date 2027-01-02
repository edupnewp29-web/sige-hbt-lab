/** 「目前最大的限制」：各元件參數改善 10%，重算電路指標並排序；句子由結果產生 */
import { driver, DRV0, drvTail, tia, TIA0, type DrvSet, type TiaSet } from './cpo';
import { diffpair, DIFF0, type DiffSet } from './diffpair';
import { parallel, type Hbt } from './hbt';
import { lna, LNA0, type LnaSet } from './lna';
import { pa, PA0, type PaSet } from './pa';
import { vco, VCO0, type VcoSet } from './vco';
export type Kind = 'lna' | 'diff' | 'vco' | 'pa' | 'tia' | 'drv';
export interface Settings { lna: LnaSet; diff: DiffSet; vco: VcoSet; pa: PaSet; tia: TiaSet; drv: DrvSet }
export const SET0 = (): Settings => ({ lna: { ...LNA0 }, diff: { ...DIFF0 }, vco: { ...VCO0 }, pa: { ...PA0 }, tia: { ...TIA0 }, drv: { ...DRV0 } });
export type Unit = 'dB' | 'dBm' | 'dBc/Hz' | 'Hz' | 'W' | 'V' | 'x' | '%' | 'Ω' | 'A/√Hz' | 'J/bit';
export interface Metric { key: string; label: string; v: number; unit: Unit; better: 1 | -1 }
export interface Eval { ok: boolean; status: string; metrics: Metric[]; fixed?: unknown }
const m = (key: string, label: string, v: number, unit: Unit, better: 1 | -1 = 1): Metric => ({ key, label, v, unit, better });
/** 電路指定的單顆 I_C；undefined 表示直接用幾何。尺寸依電流縮放、電流密度不變 */
export const targetIc = (k: Kind, S: Settings): number | undefined => (k === 'diff' ? S.diff.itail / 2 : k === 'tia' ? S.tia.ic : k === 'drv' ? drvTail(S.drv) / 2 : undefined);
export const sized = (k: Kind, h: Hbt, S: Settings): Hbt => { const i = targetIc(k, S); return i ? parallel(h, i / h.ic) : h; };
export function evaluate(k: Kind, h: Hbt, S: Settings, fixed?: unknown, icScale = 1): Eval {
  if (k === 'lna') { const r = lna(h, S.lna, fixed as { iIn: number; iOut: number }); return { ok: r.ok, status: r.status, fixed: r.d && { iIn: r.d.iIn, iOut: r.d.iOut }, metrics: [m('nf', 'NF', r.nf, 'dB', -1), m('gain', 'Gain', r.gain, 'dB'), m('nfmin', 'NF_min', r.nfminDev, 'dB', -1), m('bw', 'Bandwidth', r.bw, 'Hz'), m('power', 'Power consumption', r.power, 'W', -1)] }; }
  if (k === 'diff') { const r = diffpair(h, S.diff); return { ok: true, status: r.sat ? '⚠ Swing 超過約 0.4 V，B-C junction 會順偏進入 saturation' : '✓ 已計算', metrics: [m('bw', '−3 dB bandwidth', r.bw, 'Hz'), m('gain', 'Gain', 20 * Math.log10(r.gain), 'dB'), m('gbw', 'Gain × bandwidth', r.gbw, 'Hz'), m('swing', 'Swing（單端）', r.swing, 'V'), m('power', 'Power consumption', r.power, 'W', -1)] }; }
  if (k === 'vco') { const r = vco(h, S.vco, fixed as number | undefined); return { ok: r.ok, status: r.status, fixed: r.ok ? r.ctank : undefined, metrics: [m('margin', 'Start-up margin', r.margin, 'x'), m('fosc', 'Oscillation frequency', r.fosc, 'Hz'), m('pn', 'Phase noise（Leeson 估算）', r.pn, 'dBc/Hz', -1), m('power', 'Power consumption', r.power, 'W', -1)] }; }
  if (k === 'tia') { const r = tia(h, S.tia), en = r.rateMax >= S.tia.rate; return { ok: true, status: r.sat ? '⚠ R_L 壓降過大，V_CE 不足 0.5 V' : en ? '✓ bandwidth 足夠（以 0.7 × 資料率估算）' : '✗ bandwidth 不足以支援目標資料率（以 0.7 × 資料率估算）', metrics: [m('bw', 'Bandwidth', r.bw, 'Hz'), m('inoise', '輸入等效 noise 電流', r.inAvg, 'A/√Hz', -1), m('zt', 'Transimpedance', r.zt, 'Ω'), m('power', 'Power consumption', r.power, 'W', -1)] }; }
  if (k === 'drv') { const r = driver(h, S.drv), en = r.rateMax >= S.drv.rate; return { ok: true, status: r.bvm < 1 ? '⚠ 輸出電晶體的 V_CE 峰值超過輸入的 BV_CEO' : en ? '✓ bandwidth 足夠（以 0.7 × 資料率估算）' : '✗ bandwidth 不足以支援目標資料率（以 0.7 × 資料率估算）', metrics: [m('bw', 'Bandwidth', r.bw, 'Hz'), m('vpp', 'Differential 輸出 swing（V_pp）', r.vpp, 'V'), m('bvm', '耐壓餘裕（BV_CEO／V_CE 峰值）', r.bvm, 'x'), m('pj', '每 bit 能量', r.pjbit, 'J/bit', -1), m('power', 'Power consumption', r.power, 'W', -1)] }; }
  const r = pa(h, S.pa, icScale); return { ok: r.ok, status: r.status, metrics: [m('pout', '最大輸出功率', 10 * Math.log10(r.pout * 1e3), 'dBm'), m('gain', 'Power gain（MAG／MSG）', r.gain, 'dB'), m('pae', 'PAE（class A 估算）', r.pae * 100, '%')] };
}
export const KNOBS = [['rb', 'r_b', '降低'], ['cmu', 'C_μ', '降低'], ['cpi', 'C_π', '降低'], ['tauF', 'τ_F', '降低'], ['beta', 'β', '提高'], ['ic', 'I_C', '提高'], ['re', 'r_e', '降低']] as const;
export type Knob = (typeof KNOBS)[number][0];
/** 單一參數改善 10%，其餘不變。τ_F 只影響 C_π 的 diffusion 部分；I_C 為一階近似：g_m、I_B、diffusion capacitance 等比例，C_je 與電阻不變 */
export function improve(h: Hbt, k: Knob, d = 0.1): Hbt {
  const lo = 1 - d, hi = 1 + d;
  switch (k) {
    case 'rb': return { ...h, rbi: h.rbi * lo, rbx: h.rbx * lo };
    case 're': return { ...h, re: h.re * lo };
    case 'cmu': return { ...h, cmu: h.cmu * lo, ccbx: h.ccbx * lo };
    case 'cpi': return { ...h, cpi: h.cpi * lo, cje: h.cje * lo, cbex: h.cbex * lo };
    case 'tauF': return { ...h, tauF: h.tauF * lo, cpi: h.cpi - d * h.gm * h.tauF };
    case 'beta': return { ...h, gpi: h.gpi / hi, ib: h.ib / hi };
    case 'ic': return { ...h, ic: h.ic * hi, ib: h.ib * hi, gm: h.gm * hi, gpi: h.gpi * hi, go: h.go * hi, cpi: h.cpi + d * h.gm * h.tauF };
  }
}
export interface Effect { knob: Knob; name: string; verb: string; to: number; /** 正值 = 指標變好；dB 類為差值，其餘為相對變化 */ d: number }
export interface Ranking { metric: Metric; rows: Effect[]; text: string }
const isDb = (u: Unit) => u.startsWith('dB');
export function sensitivity(k: Kind, h: Hbt, S: Settings): { base: Eval; rank: Ranking[] } {
  const base = evaluate(k, h, S); if (!base.ok) return { base, rank: [] };
  const R = KNOBS.map(([q, n, v]) => ({ q, n, v, r: evaluate(k, improve(h, q), S, base.fixed, q === 'ic' ? 1.1 : 1) }));
  return { base, rank: base.metrics.map((b, i) => {
    const rows = R.map(({ q, n, v, r }): Effect => { const to = r.metrics[i].v, x = b.better * (to - b.v); return { knob: q, name: n, verb: v, to, d: isDb(b.unit) ? x : x / Math.abs(b.v) }; }).sort((a, c) => (isFinite(c.d) ? c.d : -1e9) - (isFinite(a.d) ? a.d : -1e9));
    return { metric: b, rows, text: sentence(b, rows) };
  }) };
}
export function fmtU(v: number, u: Unit): string {
  if (!isFinite(v)) return '—'; if (isDb(u)) return `${v.toFixed(2)} ${u}`; if (u === 'x') return `${v.toFixed(2)} 倍`; if (u === '%') return `${v.toFixed(1)}%`;
  for (const [k, n] of [[1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f']] as const) if (Math.abs(v) >= k * 0.9995) return `${+(v / k).toPrecision(4)} ${n}${u}`;
  return `${v.toExponential(2)} ${u}`;
}
export const fmtD = (d: number, u: Unit) => !isFinite(d) ? '—' : `${d >= 0 ? '+' : '−'}${isDb(u) ? `${Math.abs(d).toFixed(3)} dB` : `${(Math.abs(d) * 100).toFixed(2)}%`}`;
/** 由排序結果產生說明；門檻：影響不到第一名的 10% 視為幾乎不變 */
export function sentence(b: Metric, rows: Effect[]): string {
  return prose(b, rows).replace(/([\u4e00-\u9fff）]) (?=[\u4e00-\u9fff])/g, '$1');
}
function prose(b: Metric, rows: Effect[]): string {
  const ok = rows.filter((r) => isFinite(r.d)), top = ok[0], down = b.key === 'fosc' ? '變低' : '變差', up = b.key === 'fosc' ? '變高' : '變好', tiny = isDb(b.unit) ? 5e-4 : 5e-5; if (!top || !isFinite(b.v)) return `目前無法評估 ${b.label}。`;
  const neg = ok.filter((r) => r.d < -Math.max(tiny, 0.1 * Math.abs(top.d))).reverse(), worse = neg.length ? `${neg.map((r) => `${r.name} ${r.verb} 10%`).join('、')}則會讓它${down}。` : '';
  if (top.d <= tiny || top.d < -0.1 * ok[ok.length - 1].d) return `七個參數各改善 10%，都無法讓 ${b.label} 明顯${up}。${worse}`;
  const near = ok.slice(1).filter((r) => r.d > 0.5 * top.d), flat = ok.filter((r) => Math.abs(r.d) < 0.1 * top.d);
  return `目前 ${b.label} 主要受 ${top.name} 限制：${top.name} ${top.verb} 10%，${b.label} 由 ${fmtU(b.v, b.unit)} 變為 ${fmtU(top.to, b.unit)}。` + (near.length ? `其次是 ${near.map((r) => `${r.name}（影響為前者的 ${((r.d / top.d) * 100).toFixed(0)}%）`).join('、')}。` : '') + (flat.length ? `${flat.map((r) => `${r.name} 再${r.verb} 10%`).join('、')}，${b.label} 幾乎不變。` : '') + worse;
}
