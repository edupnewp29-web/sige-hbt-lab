/** B(x) = x/(e^x − 1)，x→0 用級數 */
export function B(x: number): number {
  if (Math.abs(x) < 1e-2) { const x2 = x * x; return 1 - x / 2 + x2 / 12 - (x2 * x2) / 720; }
  if (x > 700) return 0;
  if (x < -700) return -x;
  return x / Math.expm1(x);
}
export function dB(x: number): number {
  if (Math.abs(x) < 1e-2) return -0.5 + x / 6 - (x * x * x) / 180;
  if (x > 300) return 0;
  if (x < -300) return -1;
  const e = Math.expm1(x);
  return (e - x * (e + 1)) / (e * e);
}
