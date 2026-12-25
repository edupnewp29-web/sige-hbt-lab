import { AREA, COEF as C, niAt, q, vsatScale } from '../physics/constants';
import { bandShift, epsR, geFraction, junctions, mobility, netDoping } from '../physics/material';
import type { Bias, DeviceParams } from '../physics/params';
import { B, dB } from './bernoulli';
import { blockTri3, tridiag } from './linear';
import { buildMesh } from './mesh';

export interface State {
  /** electrostatic potential、quasi-Fermi potential（單位 Vt）；phin/phip 存「相對參考接點」的差值以保留精度 */
  psi: Float64Array; dn: Float64Array; dp: Float64Array;
  bias: Bias; altPath?: boolean; converged: boolean; iterations: number; method: string; residual: number;
}
export interface Currents { ic: number; ib: number; ie: number; kcl: number }

const CM = 1e-7; // nm → cm

/**
 * 1D steady-state Poisson + electron/hole continuity（heterostructure drift-diffusion）。
 *   n = exp(un − φn),  un = ψ + Vn,  Vn = ln ni0 + ΔEc↓/kT + ln(Nc/Nc0)
 *   p = exp(φp − up),  up = ψ − Vp,  Vp = ln ni0 + ΔEv↑/kT + ln(Nv/Nv0)
 * Scharfetter–Gummel 通量以 un、up（而非 ψ）為 effective potential，因此平衡態下必為零電流。
 */
export class Device {
  readonly N: number; readonly x: Float64Array; readonly iB: number; readonly iE: number; readonly iC: number;
  readonly h: Float64Array; readonly vol: Float64Array;
  readonly dop: Float64Array; readonly Vn: Float64Array; readonly Vp: Float64Array; readonly nie: Float64Array;
  readonly epsF: Float64Array; readonly mun: Float64Array; readonly mup: Float64Array;
  /** edge 兩端由「摻雜造成的 BGN」產生的位能差（Vt）。它在 abrupt junction 是跳階而非真實電場，故不納入速度飽和的驅動電場 */
  readonly bN: Float64Array; readonly bP: Float64Array;
  readonly ge: Float64Array; readonly dEg: Float64Array; readonly dEc: Float64Array; readonly dEv: Float64Array;
  /** 測試用：true 時以「只換 ni、仍用 homojunction 通量」的錯誤離散，用來證明平衡檢查抓得到錯 */
  naiveFlux = false;
  /** 元件溫度（K）下的 kT/q、Si 本徵濃度、飽和速度 */
  readonly Vt: number; readonly ni0: number; readonly vsN: number; readonly vsP: number;
  constructor(readonly p: DeviceParams, refine = 1, readonly T = 300) {
    this.Vt = C.kB.value * T; this.ni0 = niAt(T); this.vsN = C.vsatN.value * vsatScale(T); this.vsP = C.vsatP.value * vsatScale(T);
    const m = buildMesh(p, refine);
    const x = (this.x = m.x), N = (this.N = x.length);
    this.iB = m.iBase;
    const { je, jc } = junctions(p);
    const near = (v: number) => { let k = 0; for (let i = 1; i < N; i++) if (Math.abs(x[i] - v) < Math.abs(x[k] - v)) k = i; return k; };
    this.iE = near(je); this.iC = near(jc);
    const F = () => new Float64Array(N);
    this.h = F(); this.vol = F(); this.dop = F(); this.Vn = F(); this.Vp = F(); this.nie = F();
    this.bN = F(); this.bP = F(); this.epsF = F(); this.mun = F(); this.mup = F(); this.ge = F(); this.dEg = F(); this.dEc = F(); this.dEv = F();
    const lni = Math.log(this.ni0);
    for (let i = 0; i < N - 1; i++) {
      this.h[i] = (x[i + 1] - x[i]) * CM;
      const xm = 0.5 * (x[i] + x[i + 1]);
      const mob = mobility(p, netDoping(p, xm), xm, T);
      this.mun[i] = mob.mun; this.mup[i] = mob.mup;
      this.epsF[i] = (epsR(p, xm) * C.eps0.value * this.Vt) / q;
    }
    const bg = F();
    for (let i = 0; i < N; i++) {
      const hl = i > 0 ? this.h[i - 1] : 0, hr = i < N - 1 ? this.h[i] : 0;
      this.vol[i] = 0.5 * (hl + hr);
      // 控制體積內平均：junction 節點兩側摻雜與 BGN 各佔一半
      const xl = i > 0 ? x[i] - 0.25 * (x[i] - x[i - 1]) : x[i], xr = i < N - 1 ? x[i] + 0.25 * (x[i + 1] - x[i]) : x[i];
      const dl = netDoping(p, xl), dr = netDoping(p, xr);
      this.dop[i] = (dl * hl + dr * hr) / (hl + hr);
      const sl = bandShift(p, x[i], dl), sr = bandShift(p, x[i], dr), a = hl / (hl + hr);
      const ec = a * sl.dEc + (1 - a) * sr.dEc, ev = a * sl.dEv + (1 - a) * sr.dEv;
      this.dEc[i] = ec; this.dEv[i] = ev; this.dEg[i] = ec + ev; this.ge[i] = geFraction(p, x[i]);
      this.Vn[i] = lni + ec / this.Vt + Math.log(sl.fc);
      this.Vp[i] = lni + ev / this.Vt + Math.log(sl.fv);
      this.nie[i] = Math.exp(0.5 * (this.Vn[i] + this.Vp[i])); bg[i] = (a * sl.dEgBgn + (1 - a) * sr.dEgBgn) / this.Vt;
    }
    const cs = C.bgnSplit.value;
    for (let i = 0; i < N - 1; i++) { this.bN[i] = cs * (bg[i + 1] - bg[i]); this.bP[i] = -(1 - cs) * (bg[i + 1] - bg[i]); }
  }

  private refn(i: number, b: Bias) { return i > this.iB ? b.vce / this.Vt : 0; }
  phin(s: State) { return s.dn.map((d, i) => d + this.refn(i, s.bias)); }
  phip(s: State) { const r = s.bias.vbe / this.Vt; return s.dp.map((d) => d + r); }
  /** φn[i] − φn[i+1]，同參考側直接相減以避免抵消誤差 */
  private dphn(s: State, i: number) {
    const d = s.dn[i] - s.dn[i + 1];
    return i === this.iB ? d - s.bias.vce / this.Vt : d;
  }
  carriers(s: State) {
    const n = new Float64Array(this.N), p = new Float64Array(this.N), fp = s.bias.vbe / this.Vt;
    for (let i = 0; i < this.N; i++) {
      n[i] = Math.exp(s.psi[i] + this.Vn[i] - s.dn[i] - this.refn(i, s.bias));
      p[i] = Math.exp(s.dp[i] + fp - s.psi[i] + this.Vp[i]);
    }
    return { n, p };
  }
  private contactPsi(i: number, V: number) {
    const N = this.dop[i], ni = this.nie[i];
    const maj = 0.5 * (Math.abs(N) + Math.sqrt(N * N + 4 * ni * ni));
    const ln = N > 0 ? Math.log(maj) : 2 * Math.log(ni) - Math.log(maj);
    return ln - this.Vn[i] + V / this.Vt;
  }
  /** 平衡態：只解 nonlinear Poisson 作為起點 */
  equilibrium(): State {
    const N = this.N, s: State = {
      psi: new Float64Array(N), dn: new Float64Array(N), dp: new Float64Array(N),
      bias: { vbe: 0, vce: 0 }, converged: false, iterations: 0, method: 'poisson', residual: Infinity,
    };
    for (let i = 0; i < N; i++) s.psi[i] = this.contactPsi(i, 0);
    this.poisson(s, 200, 1e-11);
    return this.newton(s, 30);
  }
  private wa = new Float64Array(0); private wb = this.wa; private wc = this.wa; private wr = this.wa; private ww = this.wa;
  private work() {
    if (this.wa.length !== this.N) { const f = () => new Float64Array(this.N); this.wa = f(); this.wb = f(); this.wc = f(); this.wr = f(); this.ww = f(); }
  }
  private poisson(s: State, max: number, tol: number): number {
    this.work();
    const { N, wa, wb, wc, wr, ww, epsF, h, vol } = this;
    let d = Infinity;
    for (let k = 0; k < max && d > tol; k++) {
      const { n, p } = this.carriers(s);
      wa[0] = wc[0] = 0; wb[0] = 1; wr[0] = this.contactPsi(0, 0) - s.psi[0];
      wa[N - 1] = wc[N - 1] = 0; wb[N - 1] = 1; wr[N - 1] = this.contactPsi(N - 1, s.bias.vce) - s.psi[N - 1];
      for (let i = 1; i < N - 1; i++) {
        const gl = epsF[i - 1] / h[i - 1], gr = epsF[i] / h[i];
        wa[i] = -gl; wc[i] = -gr; wb[i] = gl + gr + (n[i] + p[i]) * vol[i];
        wr[i] = gr * (s.psi[i + 1] - s.psi[i]) - gl * (s.psi[i] - s.psi[i - 1]) + (p[i] - n[i] + this.dop[i]) * vol[i];
      }
      tridiag(wa, wb, wc, wr, ww);
      d = 0;
      for (let i = 0; i < N; i++) { const v = wr[i]; d = Math.max(d, Math.abs(v)); s.psi[i] += Math.abs(v) > 1 ? Math.sign(v) * (1 + Math.log(Math.abs(v))) : v; }
      if (!isFinite(d)) return Infinity;
    }
    return d;
  }
  private rate(n: number, p: number, ni: number) {
    const t = this.p.tau;
    return 1 / (t * (n + p + 2 * ni)) + C.Cn.value * n + C.Cp.value * p;
  }
  recomb(s: State) {
    const { n, p } = this.carriers(s), fn = this.phin(s), fp = this.phip(s);
    const srh = new Float64Array(this.N), aug = new Float64Array(this.N);
    for (let i = 0; i < this.N; i++) {
      const ni = this.nie[i], ex = ni * ni * Math.expm1(fp[i] - fn[i]);
      srh[i] = ex / (this.p.tau * (n[i] + p[i] + 2 * ni));
      aug[i] = ex * (C.Cn.value * n[i] + C.Cp.value * p[i]);
    }
    return { srh, aug };
  }
  /**
   * edge 上的 diffusivity 與 dD/d(Δu)。velocity saturation（選項）以 band-edge effective field |Δu|/h 為驅動力；
   * 不用 quasi-Fermi 梯度，因為在 |Δφ| > 1 Vt 的網格上會使 SG 通量變成非單調而無法收斂。
   */
  private diff(mu: number, du: number, h: number, vs: number, be: number): [number, number] {
    if (!this.p.vsat) return [mu * this.Vt, 0];
    // r = μF/vsat；在 F → 0 附近平滑化，避免 β = 1 時 |F| 的折點讓 Newton 振盪
    const k = (mu * this.Vt) / (h * vs), r0 = k * du, sm = 0.02, t = Math.sqrt(r0 * r0 + sm * sm), r = t - sm;
    if (r < 1e-12) return [mu * this.Vt, 0];
    const rb = Math.pow(r, be), D = mu * this.Vt * Math.pow(1 + rb, -1 / be);
    return [D, ((-D * rb) / (1 + rb) / r) * (r0 / t) * k];
  }
  /** 每個 edge 的 Jn、Jp（單位 cm⁻²s⁻¹，乘 q 為 A/cm²，+x 方向的電流） */
  fluxes(s: State) {
    const { N, h, Vn, Vp } = this, { n, p } = this.carriers(s);
    const jn = new Float64Array(N - 1), jp = new Float64Array(N - 1);
    for (let i = 0; i < N - 1; i++) {
      const dps = s.psi[i + 1] - s.psi[i];
      const a = this.dphn(s, i), b = s.dp[i + 1] - s.dp[i];
      const [Dn] = this.diff(this.mun[i], dps + Vn[i + 1] - Vn[i] - this.bN[i], h[i], this.vsN, C.betaN.value), [Dp] = this.diff(this.mup[i], dps - Vp[i + 1] + Vp[i] - this.bP[i], h[i], this.vsP, C.betaP.value);
      if (this.naiveFlux) {
        jn[i] = (Dn / h[i]) * (n[i + 1] * B(dps) - n[i] * B(-dps));
        jp[i] = (-Dp / h[i]) * (p[i + 1] * B(-dps) - p[i] * B(dps));
      } else {
        jn[i] = (Dn / h[i]) * n[i] * B(-(dps + Vn[i + 1] - Vn[i])) * Math.expm1(a);
        jp[i] = (-Dp / h[i]) * p[i] * B(dps - Vp[i + 1] + Vp[i]) * Math.expm1(b);
      }
    }
    return { jn, jp };
  }

  private gummel(s: State, iters: number) {
    this.work();
    const { N, wa, wb, wc, wr, ww, h, vol, Vn, Vp, iB } = this;
    const fpB = s.bias.vbe / this.Vt;
    for (let k = 0; k < iters; k++) {
      this.poisson(s, 30, 1e-6);
      let { n, p } = this.carriers(s);
      const g = new Float64Array(N);
      for (let i = 0; i < N; i++) g[i] = this.rate(n[i], p[i], this.nie[i]) * vol[i];
      // electron continuity（線性、M-matrix、保證正值）
      for (let i = 1; i < N - 1; i++) {
        const ul = s.psi[i] - s.psi[i - 1] + Vn[i] - Vn[i - 1], ur = s.psi[i + 1] - s.psi[i] + Vn[i + 1] - Vn[i];
        const Dl = this.diff(this.mun[i - 1], ul - this.bN[i - 1], h[i - 1], this.vsN, C.betaN.value)[0] / h[i - 1];
        const Dr = this.diff(this.mun[i], ur - this.bN[i], h[i], this.vsN, C.betaN.value)[0] / h[i];
        wa[i] = -Dl * B(-ul); wc[i] = -Dr * B(ur); wb[i] = Dr * B(-ur) + Dl * B(ul) + g[i] * p[i]; wr[i] = g[i] * this.nie[i] ** 2;
      }
      wa[0] = wc[0] = wa[N - 1] = wc[N - 1] = 0; wb[0] = wb[N - 1] = 1;
      wr[0] = Math.exp(s.psi[0] + Vn[0]); wr[N - 1] = Math.exp(s.psi[N - 1] + Vn[N - 1] - s.bias.vce / this.Vt);
      tridiag(wa, wb, wc, wr, ww);
      for (let i = 1; i < N - 1; i++) s.dn[i] = s.psi[i] + Vn[i] - Math.log(wr[i]) - this.refn(i, s.bias);
      s.dn[0] = 0; s.dn[N - 1] = 0;
      n = Float64Array.from(wr);
      for (let i = 1; i < N - 1; i++) {
        const wl = s.psi[i] - s.psi[i - 1] - Vp[i] + Vp[i - 1], wr2 = s.psi[i + 1] - s.psi[i] - Vp[i + 1] + Vp[i];
        const Dl = this.diff(this.mup[i - 1], wl - this.bP[i - 1], h[i - 1], this.vsP, C.betaP.value)[0] / h[i - 1];
        const Dr = this.diff(this.mup[i], wr2 - this.bP[i], h[i], this.vsP, C.betaP.value)[0] / h[i];
        wa[i] = -Dl * B(wl); wc[i] = -Dr * B(-wr2); wb[i] = Dr * B(wr2) + Dl * B(-wl) + g[i] * n[i]; wr[i] = g[i] * this.nie[i] ** 2;
      }
      wa[iB] = wc[iB] = 0; wb[iB] = 1; wr[iB] = Math.exp(fpB - s.psi[iB] + Vp[iB]);
      wa[0] = wc[0] = wa[N - 1] = wc[N - 1] = 0; wb[0] = wb[N - 1] = 1;
      wr[0] = Math.exp(-s.psi[0] + Vp[0]); wr[N - 1] = Math.exp(s.bias.vce / this.Vt - s.psi[N - 1] + Vp[N - 1]);
      tridiag(wa, wb, wc, wr, ww);
      for (let i = 0; i < N; i++) s.dp[i] = Math.log(wr[i]) + s.psi[i] - Vp[i] - fpB;
      s.dp[iB] = 0; s.dp[0] = -fpB; s.dp[N - 1] = s.bias.vce / this.Vt - fpB;
      for (let i = 0; i < N; i++) if (!isFinite(s.dn[i]) || !isFinite(s.dp[i]) || !isFinite(s.psi[i])) return false;
    }
    return true;
  }

  private nb: Float64Array[] = [];
  newton(s0: State, max = 40): State {
    const { N, h, vol, Vn, Vp, epsF, iB, nie } = this;
    const s: State = { ...s0, psi: s0.psi.slice(), dn: s0.dn.slice(), dp: s0.dp.slice(), bias: { ...s0.bias }, converged: false, method: 'newton' };
    if (!this.nb.length) this.nb = [new Float64Array(N * 9), new Float64Array(N * 9), new Float64Array(N * 9), new Float64Array(N * 3)];
    const [A, D, U, R] = this.nb;
    const vb = s.bias.vbe / this.Vt, vc = s.bias.vce / this.Vt;
    s.dn[0] = 0; s.dn[N - 1] = 0; s.dp[0] = -vb; s.dp[N - 1] = vc - vb; s.dp[iB] = 0;
    const tau = this.p.tau, Cn = C.Cn.value, Cp = C.Cp.value;
    let prev = Infinity, small = 0;
    for (let it = 1; it <= max; it++) {
      A.fill(0); D.fill(0); U.fill(0); R.fill(0);
      const { n, p } = this.carriers(s);
      for (let i = 0; i < N - 1; i++) {
        const L = i * 9, Rr = (i + 1) * 9;
        // Poisson
        const g = epsF[i] / h[i], dps = s.psi[i + 1] - s.psi[i], fl = g * dps;
        R[i * 3] -= fl; D[L] -= g; U[L] += g;
        R[(i + 1) * 3] += fl; D[Rr] -= g; A[Rr] += g;
        // electron
        const u = dps + Vn[i + 1] - Vn[i], a = this.dphn(s, i);
        const [Dn, dDn] = this.diff(this.mun[i], u - this.bN[i], h[i], this.vsN, C.betaN.value);
        const kn = Dn / h[i], nl = n[i], nr = n[i + 1], Bm = B(-u), Bp = B(u), gg = nr * dB(u) + nl * dB(-u);
        const base = nl * Bm * Math.expm1(a), jn = kn * base, ex = (dDn / h[i]) * base;
        const jr = kn * (nr * Bp + gg) + ex, jl = -kn * (nl * Bm + gg) - ex, fr = -kn * nr * Bp, flL = kn * nl * Bm;
        R[i * 3 + 1] -= jn; U[L + 3] += jr; D[L + 3] += jl; U[L + 4] += fr; D[L + 4] += flL;
        R[(i + 1) * 3 + 1] += jn; D[Rr + 3] -= jr; A[Rr + 3] -= jl; D[Rr + 4] -= fr; A[Rr + 4] -= flL;
        // hole
        const w = dps - Vp[i + 1] + Vp[i], b = s.dp[i + 1] - s.dp[i];
        const [Dh, dDh] = this.diff(this.mup[i], w - this.bP[i], h[i], this.vsP, C.betaP.value);
        const kp = Dh / h[i], pl = p[i], pr = p[i + 1], Wm = B(-w), Wp = B(w), hh = pr * dB(-w) + pl * dB(w);
        const bs = -pl * Wp * Math.expm1(b), jp = kp * bs, eh = (dDh / h[i]) * bs;
        const qr = kp * (pr * Wm + hh) + eh, ql = -kp * (pl * Wp + hh) - eh, hr = -kp * pr * Wm, hl = kp * pl * Wp;
        R[i * 3 + 2] -= jp; U[L + 6] += qr; D[L + 6] += ql; U[L + 8] += hr; D[L + 8] += hl;
        R[(i + 1) * 3 + 2] += jp; D[Rr + 6] -= qr; A[Rr + 6] -= ql; D[Rr + 8] -= hr; A[Rr + 8] -= hl;
      }
      const refC = vc - vb;
      for (let i = 1; i < N - 1; i++) {
        const o = i * 9, v = vol[i], ni2 = nie[i] * nie[i];
        R[i * 3] -= (p[i] - n[i] + this.dop[i]) * v;
        D[o] -= (n[i] + p[i]) * v; D[o + 1] += n[i] * v; D[o + 2] += p[i] * v;
        const dphi = s.dp[i] - s.dn[i] - (i > iB ? refC : -vb);
        const e = ni2 * Math.expm1(dphi), den = n[i] + p[i] + 2 * nie[i];
        const g = 1 / (tau * den) + Cn * n[i] + Cp * p[i], r = e * g;
        const rn = p[i] * g + e * (-1 / (tau * den * den) + Cn), rp = n[i] * g + e * (-1 / (tau * den * den) + Cp);
        const rpsi = (rn * n[i] - rp * p[i]) * v, rfn = -rn * n[i] * v, rfp = rp * p[i] * v;
        R[i * 3 + 1] += r * v; D[o + 3] -= rpsi; D[o + 4] -= rfn; D[o + 5] -= rfp;
        R[i * 3 + 2] -= r * v; D[o + 6] += rpsi; D[o + 7] += rfn; D[o + 8] += rfp;
      }
      const dir = (i: number, row: number, rhs: number) => {
        for (let c = 0; c < 3; c++) { A[i * 9 + row * 3 + c] = 0; U[i * 9 + row * 3 + c] = 0; D[i * 9 + row * 3 + c] = c === row ? 1 : 0; }
        R[i * 3 + row] = rhs;
      };
      dir(0, 0, this.contactPsi(0, 0) - s.psi[0]); dir(N - 1, 0, this.contactPsi(N - 1, s.bias.vce) - s.psi[N - 1]);
      for (const i of [0, N - 1]) { dir(i, 1, 0); dir(i, 2, 0); }
      dir(iB, 2, 0); // base contact：只固定 hole quasi-Fermi potential；electron continuity 照常
      if (!blockTri3(N, A, D, U, R)) { s.residual = Infinity; return s; }
      let m = 0;
      for (let i = 0; i < N; i++) {
        const dps = R[i * 3], dfn = R[i * 3 + 1], dfp = R[i * 3 + 2];
        m = Math.max(m, Math.abs(dps), Math.min(Math.abs(dfn), 1e3), Math.min(Math.abs(dfp), 1e3));
        const psn = Math.abs(dps) > 1 ? Math.sign(dps) * (1 + Math.log(Math.abs(dps))) : dps;
        s.psi[i] += psn;
        const upd = (dL: number, lin: number, sg: number) => { // dL = δln(density)
          if (Math.abs(dL) < 0.1 && psn === dps) return lin;
          const l = dL > -0.95 ? Math.log1p(dL) : -3; return sg * (psn - l);
        };
        // n = exp(ψ−φn) → φn += δψ − δln n；p = exp(φp−ψ) → φp += δψ + δln p
        const ln = dps - dfn, lp = dfp - dps;
        s.dn[i] += upd(ln, dfn, 1);
        s.dp[i] += Math.abs(lp) < 0.1 && psn === dps ? dfp : psn + (lp > -0.95 ? Math.log1p(lp) : -3);
      }
      s.dn[0] = 0; s.dn[N - 1] = 0; s.dp[0] = -vb; s.dp[N - 1] = refC; s.dp[iB] = 0;
      s.iterations = s0.iterations + it; s.residual = m;
      if (!isFinite(m)) return s;
      if (m < 1e-9) { s.converged = true; return s; }
      // 已達捨入誤差平台（二次收斂後不再下降）
      if (m < 1e-6 && m > 0.2 * prev) { if (++small >= 2) { s.converged = true; return s; } }
      prev = m;
    }
    return s;
  }

  /**
   * 解目標 bias。先走一般 continuation；若卡住（常見於 base punch-through 造成的 S 形 I–V 折返點，
   * 該處沿原路徑沒有相鄰解），改由 V_CE = 0 的飽和態往上走，並把 altPath 設為 true。
   * 收斂條件兩條路徑完全相同。
   */
  solve(target: Bias, from?: State, maxStep = 0.1): State {
    const r = this.path(target, from, maxStep);
    if (r.converged || target.vce <= 0) return r;
    const sat = this.path({ vbe: target.vbe, vce: 0 }, undefined, maxStep);
    if (!sat.converged) return r;
    const a = this.path(target, sat, maxStep);
    return a.converged ? { ...a, altPath: true } : r;
  }
  /** 由已收斂解以 continuation 走到目標 bias */
  private path(target: Bias, from?: State, maxStep = 0.1): State {
    let cur: State = from && from.converged ? { ...from, altPath: false } : this.equilibrium();
    if (!cur.converged) return cur;
    let step = maxStep, guard = 0;
    while (guard++ < 200) {
      const dvb = target.vbe - cur.bias.vbe, dvc = target.vce - cur.bias.vce, d = Math.max(Math.abs(dvb), Math.abs(dvc));
      if (d < 1e-12) return cur;
      const f = Math.min(1, step / d);
      const nb = f === 1 ? { ...target } : { vbe: cur.bias.vbe + f * dvb, vce: cur.bias.vce + f * dvc };
      const g = this.predict(cur, nb);
      let nx = this.newton(g, 25);
      if (!nx.converged) { // 切換：Gummel 先拉近，再 coupled Newton
        const g2 = this.predict(cur, nb);
        if (this.gummel(g2, step < 0.02 ? 60 : 15)) { nx = this.newton(g2, 40); nx.method = 'gummel+newton'; }
      }
      if (nx.converged) { cur = nx; step = Math.min(maxStep, step * 2); }
      else { step = Math.min(step, d) / 2; if (step < 1e-3) return { ...nx, bias: { ...target }, converged: false }; }
    }
    return { ...cur, bias: { ...target }, converged: false };
  }
  /** 只用 Gummel iteration 求解（供驗證頁與 Newton 交叉比對） */
  solveGummel(target: Bias, from: State, iters: number): State {
    const s: State = { ...this.predict(from, target), method: 'gummel' };
    s.converged = this.gummel(s, iters);
    return s;
  }
  private predict(s: State, b: Bias): State {
    const N = this.N, dvb = (b.vbe - s.bias.vbe) / this.Vt, dvc = (b.vce - s.bias.vce) / this.Vt;
    const { n, p } = this.carriers(s);
    let e0 = this.iE, e1 = this.iE, c0 = this.iC, c1 = this.iC;
    while (e0 > 0 && n[e0] < 0.5 * this.dop[0]) e0--;
    while (e1 < this.iB && p[e1] < -0.5 * this.dop[this.iB]) e1++;
    while (c0 > this.iB && p[c0] < -0.5 * this.dop[this.iB]) c0--;
    while (c1 < N - 1 && n[c1] < 0.5 * this.dop[c1]) c1++;
    const x = this.x, r = { ...s, psi: s.psi.slice(), dn: s.dn.slice(), dp: s.dp.slice(), bias: { ...b }, converged: false, iterations: 0 };
    for (let i = 0; i < N; i++) {
      let d: number;
      if (i <= e0) d = 0; else if (i < e1) d = (dvb * (x[i] - x[e0])) / (x[e1] - x[e0]);
      else if (i <= c0) d = dvb; else if (i < c1) d = dvb + ((dvc - dvb) * (x[i] - x[c0])) / (x[c1] - x[c0]); else d = dvc;
      r.psi[i] += d;
    }
    return r;
  }

  /**
   * 端電流（A，1 µm²）。用「電子連續方程的齊次解」作權重函數抽取 I_C，
   * 使積分集中在 base，避免高摻雜區 drift/diffusion 相消的捨入誤差。
   */
  currents(s: State): Currents {
    const { N, h, vol, iB } = this, { jn, jp } = this.fluxes(s), { n } = this.carriers(s), { srh, aug } = this.recomb(s);
    const r = new Float64Array(N - 1); let tot = 0;
    const fn = this.phin(s);
    for (let i = 0; i < N - 1; i++) {
      const u = s.psi[i + 1] - s.psi[i] + this.Vn[i + 1] - this.Vn[i];
      const D = this.diff(this.mun[i], u - this.bN[i], h[i], this.vsN, C.betaN.value)[0];
      r[i] = (h[i] / (D * B(-u) * n[i])) * Math.exp(-fn[i]); tot += r[i];
    }
    // w: emitter 0 → collector 1
    let wc = 0, inC = 0, Rp = 0;
    for (let i = 0; i < N - 1; i++) {
      const dw = r[i] / tot;
      inC += dw * jn[i];
      wc += dw;
      if (i + 1 < N - 1) { const R = (srh[i + 1] + aug[i + 1]) * vol[i + 1]; inC += wc * R; if (i + 1 !== iB) Rp += R; }
    }
    // 電流定義：流入端點為正。+x 電流在 collector 端為負（電子往 +x 流）
    const RB = (srh[iB] + aug[iB]) * vol[iB];
    const jpE = jp[0], jpC = jp[N - 2];
    const scale = q * AREA;
    const ic = -(inC + jpC) * scale;
    const ib = (Rp + RB + jpC - jpE) * scale;
    // I_E 獨立取自 base contact 左側 edge 的原始 Jn+Jp（此處 φp 參考值為 0，捨入誤差小），使 KCL 成為真正的檢查
    const ie = (jn[iB - 1] + jp[iB - 1]) * scale;
    const kcl = ic + ib + ie;
    return { ic, ib, ie, kcl };
  }

  /** 能帶（eV，以 emitter Fermi level = 0） */
  bands(s: State) {
    const N = this.N, Ec = new Float64Array(N), Ev = new Float64Array(N), dos = (this.T / 300) ** C.dosT.value, a = this.Vt * Math.log((C.Nc.value * dos) / this.ni0), b = this.Vt * Math.log((C.Nv.value * dos) / this.ni0);
    for (let i = 0; i < N; i++) { Ec[i] = -s.psi[i] * this.Vt + a - this.dEc[i]; Ev[i] = -s.psi[i] * this.Vt - b + this.dEv[i]; }
    return { Ec, Ev, Efn: this.phin(s).map((v) => -v * this.Vt), Efp: this.phip(s).map((v) => -v * this.Vt) };
  }
}
