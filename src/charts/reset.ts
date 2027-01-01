import { EL_CHARTS, POS_CHARTS, type Pick } from './defs';
import { clearShown } from './plot';
/** 各張圖包含的圖種；dop、band、dc、ac 為探索頁的卡片，pos、el 為其他頁的兩張圖 */
export const CARD_CHARTS = {
  dop: ['dop'], band: ['band', 'np', 'field', 'recomb', 'charge'], dc: ['gummel', 'output', 'beta', 'ibp', 'tj'], ac: ['ft', 'fmax', 'cap', 'tau'],
  pos: POS_CHARTS.map((c) => c[0]), el: EL_CHARTS.map((c) => c[0]),
} as const;
export type Card = keyof typeof CARD_CHARTS;
/** 只清掉一張圖的圖例開關與疊圖選擇；回傳新的疊圖選擇，其他圖原樣保留 */
export function resetCharts(card: Card, picks: Record<string, Pick[]>): Record<string, Pick[]> {
  const ks: readonly string[] = CARD_CHARTS[card], own = card !== 'pos' && card !== 'el';
  clearShown(ks.map((k) => (own ? `x:${k}` : k))); return own ? Object.fromEntries(Object.entries(picks).filter(([k]) => !ks.includes(k))) : picks;
}
