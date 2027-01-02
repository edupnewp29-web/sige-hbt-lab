import { checkParams, cleanName } from '../content/designs';
import { BORON, toBoron, type BoronKey } from '../physics/base';
import { noGe, type DeviceParams } from '../physics/params';
/** 比較頁的選項：body = 只換元件結構；model = 元件固定，每一欄只改一項 parameter 或 model */
export type CmpGroup = 'body' | 'model';
export const MAX_CMP = 6;
type Key = keyof DeviceParams;
export const BODY_KEYS = ['Ne', 'We', 'NbE', 'NbC', 'nbShape', 'nbPk', 'nbPos', 'nbW', 'Wb', 'Nc', 'Wc', 'Nsub', 'Wsub', 'geShape', 'geE', 'geC', 'geRamp', 'geOffE', 'geOffC'] as const satisfies readonly Key[];
export const FLAG_ITEMS = [['selfHeat', 'Self-heating'], ['vsat', 'Velocity saturation'], ['bgn', 'Bandgap narrowing'], ['geMob', 'Ge 修正 mobility'], ['geDos', 'Ge 修正 Nc、Nv'], ['geEps', 'Ge 修正 permittivity']] as const;
/** [參數, 名稱, 單位, 下限, 上限, 預設比較值]；範圍與左側滑桿相同 */
export const NUM_ITEMS = [['rth', 'R_th', 'K/W', 100, 20000, 6400], ['tau', 'SRH lifetime τ', 's', 1e-10, 1e-5, 1e-9], ['dEg', 'ΔEg 係數', 'eV', 0.5, 1, 0.6], ['evRatio', 'ΔEv／ΔEg', '', 0.5, 1, 0.5]] as const;
export type NumKey = (typeof NUM_ITEMS)[number][0]; export type FlagKey = (typeof FLAG_ITEMS)[number][0]; export type ModelKey = NumKey | FlagKey;
export const MODEL_KEYS: readonly ModelKey[] = [...FLAG_ITEMS.map((f) => f[0]), ...NUM_ITEMS.map((n) => n[0])];
/** 由目前元件換 Ge 形狀；最高 15% */
export const GE_ITEMS = [['ge:none', '無 Ge', 0, 0], ['ge:box7', 'Box 7.5%', 0.075, 0.075], ['ge:tri', 'Triangular 0→15%', 0, 0.15], ['ge:trap', 'Trapezoidal 5→15%', 0.05, 0.15], ['ge:box15', 'Box 15%', 0.15, 0.15], ['ge:retro', 'Retrograde 15→0%', 0.15, 0]] as const;

/** 由目前元件換 boron 形狀；總劑量相同 */
export const BORON_ITEMS = BORON.map(([k, n]) => [`nb:${k}`, `Boron ${n}`] as const);

export interface CmpState { group: CmpGroup; body: string[]; model: ModelKey[]; vals: Record<NumKey, number>; /** 倍率的基準；不在清單內時用第一項 */ base: string; /** 教學與提問帶入的元件 */ extra: { name: string; p: DeviceParams } | null }
export interface CmpItem { id: string; name: string; p: DeviceParams }
export const defaultCmp = (): CmpState => ({ group: 'body', body: ['cur', 'GF', 'IFX'], model: ['selfHeat'], vals: Object.fromEntries(NUM_ITEMS.map((n) => [n[0], n[5]])) as Record<NumKey, number>, base: '', extra: null });

/** 取 body 的結構，其餘 parameter 與 model 沿用 p */
export function withBody(p: DeviceParams, body: DeviceParams): DeviceParams { return { ...p, ...Object.fromEntries(BODY_KEYS.map((k) => [k, body[k]])) }; }
export const sameBody = (a: DeviceParams, b: DeviceParams) => BODY_KEYS.every((k) => a[k] === b[k]);
export const numText = (k: NumKey, v: number) => `${k === 'tau' ? v.toExponential(1).replace('e+', 'e') : +v.toPrecision(3)}${{ rth: ' K/W', tau: ' s', dEg: ' eV', evRatio: '' }[k]}`;
/** R_th 只在 self-heating 開啟時影響結果 */
export const modelOff = (k: ModelKey, p: DeviceParams) => k === 'rth' && !p.selfHeat;
export function modelItem(k: ModelKey, p: DeviceParams, vals: Record<NumKey, number>): CmpItem {
  const n = NUM_ITEMS.find((v) => v[0] === k); if (n) { const v = vals[n[0]]; return { id: k, name: `${n[1]} ${numText(n[0], v)}`, p: { ...p, [k]: v } }; }
  const f = FLAG_ITEMS.find((v) => v[0] === k)!; return { id: k, name: `${f[1]} ${p[f[0]] ? '關' : '開'}`, p: { ...p, [k]: !p[f[0]] } };
}
/** 要比較的清單；找不到的元件（例如已刪除的設計）略過 */
export function cmpItems(s: CmpState, p: DeviceParams, curName: string, look: (k: string) => { name: string; p: DeviceParams } | null): CmpItem[] {
  if (s.group === 'model') return [{ id: 'cur', name: '目前設定', p }, ...s.model.filter((k) => !modelOff(k, p)).map((k) => modelItem(k, p, s.vals))].slice(0, MAX_CMP);
  return s.body.flatMap((k): CmpItem[] => {
    if (k === 'cur') return [{ id: k, name: curName, p }];
    if (k === 'extra') return s.extra ? [{ id: k, name: s.extra.name, p: withBody(p, s.extra.p) }] : [];
    const g = GE_ITEMS.find((v) => v[0] === k); if (g) return [{ id: k, name: g[1], p: k === 'ge:none' ? noGe(p) : { ...p, geShape: 'trapezoidal', geE: g[2], geC: g[3] } }];
    if (k.startsWith('nb:')) { const b = BORON.find((v) => v[0] === k.slice(3)); return b ? [{ id: k, name: `Boron ${b[1]}`, p: toBoron(p, b[0] as BoronKey, 'dose') }] : []; }
    const d = look(k); return d ? [{ id: k, name: d.name, p: withBody(p, d.p) }] : [];
  }).slice(0, MAX_CMP);
}
/** 指定 ref.；不在清單內的元件一併加入比較，已滿 6 項時不變 */
export function setRef(s: CmpState, k: string, ids: string[]): CmpState {
  if (ids.includes(k)) return { ...s, base: k }; return s.group === 'model' || ids.length >= MAX_CMP ? s : { ...s, body: [...s.body.filter((q) => ids.includes(q)), k], base: k };
}
/** 教學與提問的「目前元件對照元件」轉成選項；只差 parameter 或 model 時選 model */
export function fromRef(s: CmpState, p: DeviceParams, ref: { name: string; p: DeviceParams }): CmpState {
  if (!sameBody(p, ref.p)) { const si = sameBody(noGe(p), ref.p); return { ...s, group: 'body', body: ['cur', si ? 'ge:none' : 'extra'], base: si ? 'ge:none' : 'extra', extra: si ? s.extra : { name: ref.name, p: { ...ref.p } } }; }
  const model = MODEL_KEYS.filter((k) => p[k] !== ref.p[k]); if (!model.length) return s;
  const vals = { ...s.vals }; for (const n of NUM_ITEMS) if (model.includes(n[0])) vals[n[0]] = ref.p[n[0]];
  return { ...s, group: 'model', model, vals, base: model[0] };
}
/** 讀回儲存的選擇；不合格的欄位用預設值 */
export function parseCmp(raw: string | null): CmpState {
  const d = defaultCmp(); if (!raw) return d; let o: Record<string, unknown>; try { o = JSON.parse(raw); } catch { return d; } if (!o || typeof o !== 'object') return d;
  const x = (o.extra ?? {}) as Record<string, unknown>, xp = checkParams(x.p), xn = cleanName(x.name), v = (o.vals ?? {}) as Record<string, unknown>, uniq = (a: unknown) => (Array.isArray(a) ? [...new Set(a.filter((k): k is string => typeof k === 'string' && k.length < 40))] : null);
  const body = uniq(o.body), model = uniq(o.model);
  return { group: o.group === 'model' ? 'model' : 'body', body: body ? body.slice(0, MAX_CMP) : d.body, model: model ? MODEL_KEYS.filter((k) => model.includes(k)).slice(0, MAX_CMP - 1) : d.model, base: typeof o.base === 'string' ? o.base : '', extra: xp && xn ? { name: xn, p: xp } : null,
    vals: Object.fromEntries(NUM_ITEMS.map((n) => { const q = v[n[0]]; return [n[0], typeof q === 'number' && q >= n[3] && q <= n[4] ? q : n[5]]; })) as Record<NumKey, number> };
}
