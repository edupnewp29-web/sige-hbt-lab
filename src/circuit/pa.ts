/** 單級 power amplifier：class A load line 估算；沒有 breakdown 模型，BV_CEO 為輸入值 */
import { at, type Hbt } from './hbt';
export interface PaSet { f0: number; bv: number; vknee: number; /** Kirk effect 起始電流（A），由 sweep 或 model 資料取得 */ ikirk: number }
export const PA0: PaSet = { f0: 60e9, bv: 1.5, vknee: 0.3, ikirk: NaN };
export interface Pa { ok: boolean; status: string; imax: number; vk: number; vmax: number; ropt: number; vcc: number; pout: number; gain: number; stable: boolean; de: number; pae: number }
export function pa(h: Hbt, S: PaSet, icScale = 1): Pa {
  const imax = S.ikirk * icScale, vk = S.vknee + imax * (h.re + h.rc), dv = S.bv - vk, a = at(h, S.f0), g = a.K >= 1 ? a.mag : a.msg, ok = isFinite(imax) && dv > 0;
  const pout = (dv * imax) / 8, vcc = (S.bv + vk) / 2, de = pout / ((vcc * imax) / 2);
  return { ok, status: !isFinite(imax) ? 'Kirk effect 起始電流計算中或無法取得' : dv <= 0 ? 'Knee voltage 加上 r_e、r_c 壓降已超過 BV_CEO，沒有可用 swing' : g <= 1 ? '⚠ 這個頻率的 power gain 低於 0 dB，無法當放大器' : '✓ 已計算', imax, vk, vmax: S.bv, ropt: dv / imax, vcc, pout, gain: 10 * Math.log10(g), stable: a.K >= 1, de, pae: de * (1 - 1 / g) };
}
