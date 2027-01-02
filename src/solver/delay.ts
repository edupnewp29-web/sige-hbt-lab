import { vsatRatio } from './extract';
import type { PointResult } from './jobs';
/** 五區延遲（與「τ_EC 分解」圖同一組數字）；a、b 為顯示用的區間（nm） */
/** 延遲文字：1 ps 以上用 ps */
export const fs = (t: number) => (t >= 1e-12 ? `${(t * 1e12).toPrecision(3)} ps` : `${(t * 1e15).toFixed(t < 1e-14 ? 1 : 0)} fs`);
export const pct = (v: number) => (v < 0.01 ? '<1%' : `${(v * 100).toFixed(0)}%`);
export interface Zone { key: 'E' | 'EB' | 'B' | 'BC' | 'C'; name: string; a: number; b: number; tau: number; share: number }
export interface Delay { zones: Zone[]; total: number; top: Zone; /** I_C 相對於 q·v_sat·N_C；超過 0.8 視為接近 Kirk effect（與各 preset 的 f_T 峰值位置相符） */ load: number }
const NAMES = { E: 'Emitter', EB: 'E-B 充電', B: 'Base', BC: 'C-B 區', C: 'Collector' } as const;
export function delayOf(r: PointResult): Delay | null {
  const g = r.metrics.regional; if (!r.ok || !g) return null;
  const x = r.profile.x, L = x[x.length - 1], e = [0, ...g.edge, L], t = [g.tauE, g.tauEB, g.tauB, g.tauBC, g.tauC], total = t.reduce((a, b) => a + b, 0); if (!(total > 0) || t.some((v) => !isFinite(v))) return null;
  const zones = (['E', 'EB', 'B', 'BC', 'C'] as const).map((key, i) => ({ key, name: NAMES[key], a: e[i], b: e[i + 1], tau: t[i], share: t[i] / total }));
  return { zones, total, top: zones.reduce((a, b) => (b.tau > a.tau ? b : a)), load: vsatRatio(r.metrics.ic, r.params.Nc) };
}
/** 最慢的一段該從哪裡著手；方向以 tests/delay.test.ts 實際求解確認 */
export function advice(d: Delay): string {
  if (d.load > 0.8) return `流過 collector 的 electron 濃度（I_C 換算）已達 N_C 的 ${(d.load * 100).toFixed(0)}%，接近或超過 Kirk effect。先降低 I_C 或提高 collector doping。`;
  switch (d.top.key) {
    case 'EB': return '這是 E-B capacitance 的充電時間，不是 electron 飛行的時間。提高 I_C 就會縮短。';
    case 'B': return '先改 base：縮短 base width，或加大 Ge 漸變。';
    case 'BC': return '先改 collector：縮薄 collector 或提高 collector doping；代價是 breakdown 較低。';
    case 'E': return 'Emitter 內儲存了 hole。提高 β 可以減少，例如增加 E 側的 Ge。';
    case 'C': return 'Collector 內堆積了 charge。先檢查是否進入 saturation。';
  }
}
