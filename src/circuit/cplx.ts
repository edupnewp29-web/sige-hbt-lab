/** 複數與小型複數矩陣（列優先） */
export interface C { re: number; im: number }
export const c = (re: number, im = 0): C => ({ re, im });
export const add = (a: C, b: C): C => ({ re: a.re + b.re, im: a.im + b.im });
export const sub = (a: C, b: C): C => ({ re: a.re - b.re, im: a.im - b.im });
export const mul = (a: C, b: C): C => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
export const scale = (a: C, k: number): C => ({ re: a.re * k, im: a.im * k });
export const conj = (a: C): C => ({ re: a.re, im: -a.im });
export const abs2 = (a: C) => a.re * a.re + a.im * a.im;
export const abs = (a: C) => Math.hypot(a.re, a.im);
export const div = (a: C, b: C): C => { const d = abs2(b); return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d }; };
export const inv = (a: C) => div(c(1), a);
export type M = C[][];
/** 反矩陣：partial pivoting Gauss–Jordan */
export function minv(A: M): M {
  const n = A.length, a = A.map((r, i) => [...r.map((v) => ({ ...v })), ...r.map((_, j) => c(i === j ? 1 : 0))]);
  for (let k = 0; k < n; k++) {
    let p = k; for (let i = k + 1; i < n; i++) if (abs2(a[i][k]) > abs2(a[p][k])) p = i;
    if (abs2(a[p][k]) === 0) throw new Error('矩陣奇異：電路有浮接 node');
    [a[k], a[p]] = [a[p], a[k]]; const d = inv(a[k][k]); for (let j = k; j < 2 * n; j++) a[k][j] = mul(a[k][j], d);
    for (let i = 0; i < n; i++) { if (i === k) continue; const f = a[i][k]; if (!f.re && !f.im) continue; for (let j = k; j < 2 * n; j++) a[i][j] = sub(a[i][j], mul(f, a[k][j])); }
  }
  return a.map((r) => r.slice(n));
}
