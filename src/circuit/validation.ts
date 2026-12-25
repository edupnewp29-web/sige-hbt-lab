import { PRESETS, type Bias, type DeviceParams } from '../physics/params';
import type { Check } from '../solver/validation';
import { abs, add, c, conj, mul, scale, sub } from './cplx';
import { GEO, solveFor, toHbt } from './fromSolver';
import { fmax, fmaxApprox, fT, rb, stamp, type Hbt } from './hbt';
import { KB, Net, nfAt, noiseParams, QE, T0 } from './net';
const pct = (v: number, d = 2) => `${(v * 100).toFixed(d)}%`, ex = (v: number, d = 1) => v.toExponential(d), rel = (a: number, b: number) => Math.abs(a / b - 1), g = '電路' as const;
/** 固定種子的亂數，讓每次驗證都相同 */
export const rng = (s: number) => () => ((s = (s * 48271) % 2147483647) / 2147483647);
const CASES: [string, DeviceParams, Bias][] = [['IHP', PRESETS.IHP, { vbe: 0.85, vce: 1.25 }], ['A', PRESETS.A, { vbe: 0.8, vce: 1.5 }], ['B', PRESETS.B, { vbe: 0.85, vce: 1.5 }], ['C', PRESETS.C, { vbe: 0.75, vce: 2 }]];
let memo: [string, Hbt][] | null = null;
/** 四個 preset 的 hybrid-π（含預設寄生） */
export const models = () => (memo ??= CASES.map(([n, p, b]) => { const i = solveFor(p, b); if (!i.ok) throw new Error(`${n} ${i.status}`); return [n, toHbt(i, GEO)] as [string, Hbt]; }));
export const bare = (h: Hbt): Hbt => ({ ...h, rbi: 0, rbx: 0, re: 0, rc: 0, cbex: 0, ccbx: 0, ccs: 0 });
export const CIRCUIT_VALIDATIONS: { id: string; title: string; run: () => Check[] }[] = [
  { id: 'c-ft', title: '電路：f_T', run: () => models().map(([n, h0]) => { const h = bare(h0), a = fT(h), t = h.gm / (2 * Math.PI * (h.cpi + h.cmu)); return { id: `c-ft-${n}`, group: g, name: `r_b = r_e = r_c = 0：|h21| 外插的 f_T 對 g_m/[2π(C_π + C_μ)]（${n}）`, value: `${(a.f / 1e9).toFixed(2)} GHz（斜率 ${a.slope.toFixed(2)} dB/dec）`, target: `${(t / 1e9).toFixed(2)} GHz ± 1%`, error: pct(rel(a.f, t), 3), pass: a.ok && rel(a.f, t) < 0.01 }; }) },
  { id: 'c-fmax', title: '電路：f_max', run: () => models().map(([n, h0]) => { const h = { ...bare(h0), rbi: h0.rbi, rbx: h0.rbx }, a = fmax(h), t = fmaxApprox(h); return { id: `c-fmax-${n}`, group: g, name: `簡化 model（只含 r_b）：Mason's U 外插的 f_max 對近似式（${n}）`, value: `${(a.f / 1e9).toFixed(1)} GHz`, target: `${(t / 1e9).toFixed(1)} GHz ± 10%`, error: pct(rel(a.f, t)), pass: a.ok && rel(a.f, t) < 0.1 }; }) },
  { id: 'c-passive', title: '電路：被動網路', run: () => {
    const R = rng(7); let rec = 0, en = 0;
    for (let k = 0; k < 60; k++) {
      const n = new Net(10 ** (9 + 2.5 * R())), N = [n.node(), n.node(), n.node(), n.node()], lossy = k % 2 === 0;
      for (let i = 0; i < 4; i++) for (let j = i + 1; j <= 4; j++) { const a = N[i], b = j === 4 ? 0 : N[j], u = R(); if (lossy && u < 0.33) n.r(a, b, 10 + 500 * R()); else if (u < 0.66) n.c(a, b, 1e-15 + 5e-14 * R()); else n.lq(a, b, 1e-12 + 2e-10 * R(), Infinity, 1e9); }
      const { S } = n.twoPort(1, 2); rec = Math.max(rec, abs(sub(S[0][1], S[1][0])));
      if (!lossy) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const v = add(mul(conj(S[0][a]), S[0][b]), mul(conj(S[1][a]), S[1][b])); en = Math.max(en, abs(sub(v, c(a === b ? 1 : 0)))); }
    }
    return [{ id: 'c-rec', group: g, name: 'Reciprocity：60 組隨機 RLC 網路的 |S12 − S21| 最大值', value: ex(rec), target: '< 1e-9', pass: rec < 1e-9 }, { id: 'c-lossless', group: g, name: '能量守恆：30 組理想 L、C 網路的 |S†S − I| 最大值', value: ex(en), target: '< 1e-9', pass: en < 1e-9 }];
  } },
  { id: 'c-ce', title: '電路：CE 低頻 gain', run: () => models().map(([n, h0]) => {
    const h = { ...h0, re: 0, rc: 0 }, RL = 200, RS = 50, q = new Net(1), B = q.node(), C = q.node(); stamp(q, h, B, C, 0); q.r(B, 0, RS); q.r(C, 0, RL);
    const v = scale(q.trans(C, B), 1 / RS).re, ro = 1 / h.go, rp = 1 / h.gpi, t = -h.gm * ((RL * ro) / (RL + ro)) * (rp / (RS + rb(h) + rp));
    return { id: `c-ce-${n}`, group: g, name: `Common-emitter 低頻 gain 對 −g_m(R_L‖r_o)·r_π/(R_S + r_b + r_π)（${n}，r_e = 0）`, value: v.toPrecision(7), target: `${t.toPrecision(7)} ± 0.01%`, error: ex(rel(v, t)), pass: rel(v, t) < 1e-4 };
  }) },
  { id: 'c-noise', title: '電路：noise', run: () => {
    const R = rng(11); let mn = Infinity, df = 0, k = 0;
    for (const [, h] of models()) for (const f of [1e9, 28e9, 140e9]) {
      const n = new Net(f), B = n.node(), C = n.node(); stamp(n, h, B, C, 0); const p = noiseParams(n.twoPort(B, C));
      for (let i = 0; i < 40; i++) { const Ys = c(10 ** (-3.5 + 3 * R()), (R() - 0.5) * 0.1), F = n.nf(B, C, Ys).F; mn = Math.min(mn, F - p.Fmin); df = Math.max(df, rel(F, nfAt(p, Ys))); k++; }
      df = Math.max(df, rel(n.nf(B, C, p.Yopt).F, p.Fmin));
    }
    // 低頻解析式：r_e = 0、忽略電容與 r_o
    const h = { ...models()[1][1], re: 0, rc: 0, go: 1e-12, cbex: 0, ccbx: 0 }, n = new Net(1e3), B = n.node(), C = n.node(); stamp(n, h, B, C, 0);
    const Rs = 500, r = rb(h), F = n.nf(B, C, c(1 / Rs)).F, kT = 4 * KB * T0 * Rs, t = 1 + (4 * KB * h.T * r) / kT + (2 * QE * h.ib * (Rs + r) ** 2) / kT + (2 * QE * h.ic * ((Rs + r + 1 / h.gpi) / (h.gm / h.gpi)) ** 2) / kT;
    // 量測用的 50 Ω 負載在 Net.nf 中不計 noise
    return [
      { id: 'c-nfmin', group: g, name: `任何 source impedance 下 NF ≥ NF_min（${k} 組隨機 Y_S，1／28／140 GHz）`, value: `F − F_min 最小 ${ex(mn)}`, target: '≥ −1e-9', pass: mn >= -1e-9 },
      { id: 'c-nfeq', group: g, name: 'Noise correlation matrix 的 F(Y_S) 對逐一來源直接計算', value: `最大差 ${ex(df)}`, target: '< 1e-6', pass: df < 1e-6 },
      { id: 'c-nflf', group: g, name: '低頻 noise factor 對手推式（r_b thermal、I_B 與 I_C shot）', value: F.toFixed(5), target: `${t.toFixed(5)} ± 0.1%`, error: pct(rel(F, t), 4), pass: rel(F, t) < 1e-3 },
    ];
  } },
];
