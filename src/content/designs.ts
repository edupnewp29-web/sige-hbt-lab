import { NB_RANGE } from '../physics/base';
import { GE_MAX, NB0, type DeviceParams, type GeShape, type NbShape } from '../physics/params';
/** 使用者命名儲存的元件參數；只存在瀏覽器的 localStorage */
export interface Design { id: string; name: string; p: DeviceParams }
export const MAX_DESIGNS = 20, MAX_NAME = 24;
type NumKey = { [K in keyof DeviceParams]: DeviceParams[K] extends number ? K : never }[keyof DeviceParams];
type BoolKey = { [K in keyof DeviceParams]: DeviceParams[K] extends boolean ? K : never }[keyof DeviceParams];
/** 與介面滑桿相同的範圍 */
const RANGE: Record<NumKey, [number, number]> = {
  Ne: [1e18, 2e20], We: [10, 500], NbE: [...NB_RANGE.n], NbC: [...NB_RANGE.n], nbPk: [...NB_RANGE.n], nbPos: [...NB_RANGE.pos], nbW: [...NB_RANGE.w], Wb: [5, 300], Nc: [1e15, 5e18], Wc: [10, 1000], Nsub: [1e18, 5e19], Wsub: [10, 500],
  geE: [0, GE_MAX], geC: [0, GE_MAX], geRamp: [1, 30], geOffE: [-20, 40], geOffC: [-40, 80], tau: [1e-10, 1e-5], dEg: [0.5, 1], evRatio: [0.5, 1], rth: [100, 20000],
};
const FLAGS: BoolKey[] = ['bgn', 'vsat', 'geMob', 'geDos', 'geEps', 'selfHeat'];
const SHAPES: GeShape[] = ['box', 'triangular', 'trapezoidal', 'retrograde', 'none'], NB_SHAPES: NbShape[] = ['log', 'gauss', 'tri', 'trap'];
/** 逐欄檢查型別與範圍；任何一欄不合就整筆不採用，不猜測補值 */
export function checkParams(v: unknown): DeviceParams | null {
  if (!v || typeof v !== 'object') return null; const s = v as Record<string, unknown>, r: Record<string, unknown> = {};
  // v1.19.0 以前沒有 boron 形狀，一律是 log-linear；四個欄位都沒有才視為舊資料
  const o = Object.keys(NB0).some((k) => k in s) ? s : { ...s, ...NB0 };
  for (const [k, [a, b]] of Object.entries(RANGE)) { const x = o[k]; if (typeof x !== 'number' || !isFinite(x) || x < a - Math.abs(a) * 1e-9 || x > b + Math.abs(b) * 1e-9) return null; r[k] = x; }
  for (const k of FLAGS) { if (typeof o[k] !== 'boolean') return null; r[k] = o[k]; }
  if (!SHAPES.includes(o.geShape as GeShape)) return null; if (!NB_SHAPES.includes(o.nbShape as NbShape)) return null; r.geShape = o.geShape; r.nbShape = o.nbShape; return r as unknown as DeviceParams;
}
export const cleanName = (s: unknown) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim().slice(0, MAX_NAME).trim() : '');
/** 名稱檢查；回傳空字串代表可用 */
export function nameError(list: Design[], name: string, self?: string): string {
  if (!name) return '請先輸入名稱。'; return list.some((d) => d.name === name && d.id !== self) ? `已有名為「${name}」的設計，請換一個名稱。` : '';
}
/** 讀取儲存的資料；壞掉的項目略過並計數 */
export function parseDesigns(raw: string | null): { list: Design[]; bad: number } {
  if (!raw) return { list: [], bad: 0 }; let a: unknown; try { a = JSON.parse(raw); } catch { return { list: [], bad: 1 }; }
  if (!Array.isArray(a)) return { list: [], bad: 1 }; const list: Design[] = []; let bad = 0;
  for (const v of a) {
    const o = (v ?? {}) as Record<string, unknown>, p = checkParams(o.p), name = cleanName(o.name), id = o.id;
    if (!p || typeof id !== 'string' || !/^[a-z0-9]{1,24}$/.test(id) || list.some((d) => d.id === id) || nameError(list, name) || list.length >= MAX_DESIGNS) { bad++; continue; }
    list.push({ id, name, p });
  }
  return { list, bad };
}
