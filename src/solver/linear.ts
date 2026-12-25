/** tridiagonal（Thomas）；a 下、b 主、c 上、r 右側；結果寫回 r */
export function tridiag(a: Float64Array, b: Float64Array, c: Float64Array, r: Float64Array, w: Float64Array) {
  const n = b.length;
  let d = b[0]; r[0] /= d; w[0] = c[0] / d;
  for (let i = 1; i < n; i++) { d = b[i] - a[i] * w[i - 1]; w[i] = c[i] / d; r[i] = (r[i] - a[i] * r[i - 1]) / d; }
  for (let i = n - 2; i >= 0; i--) r[i] -= w[i] * r[i + 1];
}

/** 3×3 block tridiagonal，block 內做 row scaling + partial pivoting。A,B,C: n*9（row major），R: n*3，解寫回 R */
export function blockTri3(n: number, A: Float64Array, B: Float64Array, C: Float64Array, R: Float64Array): boolean {
  const M = new Float64Array(21); // 3×7：[B | C | R]
  for (let i = 0; i < n; i++) {
    const o = i * 9, ro = i * 3;
    if (i > 0) {
      const po = o - 9, pr = ro - 3;
      for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) {
        const a = A[o + r * 3 + k];
        if (a === 0) continue;
        for (let c = 0; c < 3; c++) B[o + r * 3 + c] -= a * C[po + k * 3 + c];
        R[ro + r] -= a * R[pr + k];
      }
    }
    for (let r = 0; r < 3; r++) {
      let s = 0;
      for (let c = 0; c < 3; c++) s = Math.max(s, Math.abs(B[o + r * 3 + c]));
      if (!(s > 0) || !isFinite(s)) return false;
      s = 1 / s;
      for (let c = 0; c < 3; c++) { M[r * 7 + c] = B[o + r * 3 + c] * s; M[r * 7 + 3 + c] = C[o + r * 3 + c] * s; }
      M[r * 7 + 6] = R[ro + r] * s;
    }
    for (let c = 0; c < 3; c++) {
      let pv = c;
      for (let r = c + 1; r < 3; r++) if (Math.abs(M[r * 7 + c]) > Math.abs(M[pv * 7 + c])) pv = r;
      if (M[pv * 7 + c] === 0) return false;
      if (pv !== c) for (let k = 0; k < 7; k++) { const t = M[c * 7 + k]; M[c * 7 + k] = M[pv * 7 + k]; M[pv * 7 + k] = t; }
      const inv = 1 / M[c * 7 + c];
      for (let k = c; k < 7; k++) M[c * 7 + k] *= inv;
      for (let r = 0; r < 3; r++) if (r !== c) {
        const f = M[r * 7 + c];
        if (f !== 0) for (let k = c; k < 7; k++) M[r * 7 + k] -= f * M[c * 7 + k];
      }
    }
    for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) C[o + r * 3 + c] = M[r * 7 + 3 + c]; R[ro + r] = M[r * 7 + 6]; }
  }
  for (let i = n - 2; i >= 0; i--) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++)
    R[i * 3 + r] -= C[i * 9 + r * 3 + c] * R[(i + 1) * 3 + c];
  return true;
}
