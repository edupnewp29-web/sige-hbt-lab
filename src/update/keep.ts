/** 更新前後保留畫面狀態：還原時逐欄檢查，只採用型別相同的值 */
export function merge<T extends object>(base: T, v: unknown): T {
  const r = { ...base } as Record<string, unknown>; if (!v || typeof v !== 'object' || Array.isArray(v)) return r as T; const o = v as Record<string, unknown>;
  for (const k of Object.keys(r)) {
    const a = r[k], b = Object.hasOwn(o, k) ? o[k] : undefined;
    if (a && typeof a === 'object' && !Array.isArray(a)) r[k] = merge(a, b); else if (typeof a === typeof b && (typeof b !== 'number' || isFinite(b))) r[k] = b;
  }
  return r as T;
}
export const oneOf = <T>(v: unknown, l: readonly T[], d: T): T => (l.includes(v as T) ? (v as T) : d);
export const within = (v: unknown, a: number, b: number, d: number) => (typeof v === 'number' && v >= a && v <= b ? v : d);
export function parse(s: string | null): Record<string, unknown> | null { try { const o = JSON.parse(s ?? ''); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch { return null; } }
