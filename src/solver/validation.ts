import { Vt, ni0 } from '../physics/constants';
import { PRESET_A, PRESET_B, PRESET_C, PRESET_IHP, type DeviceParams } from '../physics/params';
import { Device, type State } from './device';
import { analyticRatios, baseSheet, baseTransit, earlyVoltage, interp, kroemerIc, neutralBase, smallSignal } from './extract';

export interface Check {
  id: string; group: '基本' | 'SiGe 對 Si' | '交叉檢查'; name: string;
  value: string; target: string; error?: string; pass: boolean;
  /** 只報告、不設門檻 */ info?: boolean;
  /** 未達原訂門檻，但有物理依據說明（不算通過） */ deviation?: boolean; note?: string;
}
const pct = (v: number, d = 2) => `${(v * 100).toFixed(d)}%`;
const e = (v: number, d = 3) => v.toExponential(d);
const rel = (a: number, b: number) => Math.abs(a / b - 1);
export const LOW: { vbe: number; vce: number } = { vbe: 0.65, vce: 1.65 };

/** 從刻意擾動的初始值重新求解，證明「平坦 Fermi level」是解出來的而非初值 */
export function perturbedEquilibrium(d: Device): State {
  const s = d.equilibrium(), t: State = { ...s, psi: s.psi.slice(), dn: s.dn.slice(), dp: s.dp.slice(), iterations: 0 };
  for (let i = 1; i < d.N - 1; i++) { const w = Math.sin((i * 7) / d.N); t.dn[i] += 0.6 * w; t.dp[i] -= 0.5 * w; t.psi[i] += 0.3 * w; }
  return d.newton(t, 60);
}
/** base contact 兩側 Jn+Jp 的最大相對變動 */
export function currentUniformity(d: Device, s: State) {
  const { jn, jp } = d.fluxes(s), v = (a: number, b: number) => {
    let lo = Infinity, hi = -Infinity, m = 0;
    for (let i = a; i < b; i++) { const t = jn[i] + jp[i]; lo = Math.min(lo, t); hi = Math.max(hi, t); m += t; }
    return (hi - lo) / Math.abs(m / (b - a));
  };
  return { left: v(0, d.iB), right: v(d.iB, d.N - 1) };
}

type Fn = () => Check[];
const each = (f: (n: string, p: DeviceParams) => Check): Check[] => [f('IHP', PRESET_IHP), f('A', PRESET_A), f('B', PRESET_B), f('C', PRESET_C)];

export const VALIDATIONS: { id: string; title: string; run: Fn }[] = [
  { id: 'eq', title: '平衡態', run: () => each((n, p) => {
    const d = new Device(p), s = perturbedEquilibrium(d), fn = d.phin(s), fp = d.phip(s), c = d.carriers(s);
    let f = 0, m = 0;
    for (let i = 0; i < d.N; i++) { f = Math.max(f, Math.abs(fn[i]), Math.abs(fp[i])); m = Math.max(m, rel(c.n[i] * c.p[i], d.nie[i] ** 2)); }
    const cur = d.currents(s), im = Math.max(Math.abs(cur.ic), Math.abs(cur.ib), Math.abs(cur.ie));
    return { id: `eq-${n}`, group: '基本' as const, name: `平衡態（preset ${n}）：從擾動初值解回 Efn = Efp 平坦、np = nie²、電流 ≈ 0`,
      value: `|Ef|max ${e(f * Vt * 1e3, 1)} meV；np 偏差 ${e(m, 1)}；|I|max ${e(im, 1)} A`, target: '< 1e-3 meV；< 1e-6；< 1e-18 A',
      pass: s.converged && f * Vt < 1e-6 && m < 1e-6 && im < 1e-18 };
  }) },
  { id: 'naive', title: '錯誤通量偵測', run: () => {
    const d = new Device(PRESET_A), s = d.equilibrium(), good = d.fluxes(s);
    d.naiveFlux = true; const bad = d.fluxes(s); d.naiveFlux = false;
    const mx = (a: Float64Array) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0) * 1.6e-19;
    const g = Math.max(mx(good.jn), mx(good.jp)), b = Math.max(mx(bad.jn), mx(bad.jp));
    return [{ id: 'naive', group: '基本', name: '平衡檢查的鑑別力：若只替換 ni 而沿用 homojunction 通量，平衡態會出現假電流',
      value: `正確通量 ${e(g, 1)} A/cm²；錯誤通量 ${e(b, 1)} A/cm²`, target: '正確 < 1e-6；錯誤 > 1', pass: g < 1e-6 && b > 1 }];
  } },
  { id: 'vbi', title: 'Built-in potential', run: () => each((n, p) => {
    const pp = { ...p, geE: 0, geC: 0, bgn: false }, d = new Device(pp), s = d.equilibrium();
    const v = (s.psi[0] - s.psi[d.iB]) * Vt, a = Vt * Math.log((p.Ne * p.NbE) / ni0 ** 2);
    return { id: `vbi-${n}`, group: '基本' as const, name: `Homojunction built-in potential（${n} 的摻雜，Ge = 0、BGN 關）`, value: `${v.toFixed(5)} V`, target: `${a.toFixed(5)} V ± 1%`, error: pct(rel(v, a), 3), pass: rel(v, a) < 0.01 };
  }) },
  { id: 'cont', title: '電流連續與 KCL', run: () => each((n, p) => {
    const d = new Device(p), s = d.solve({ vbe: 0.7, vce: 1.5 }), u = currentUniformity(d, s), c = d.currents(s);
    const k = Math.abs(c.kcl / c.ib);
    return { id: `cont-${n}`, group: '基本' as const, name: `Base contact 兩側 Jn+Jp 為常數；KCL（${n}，V_BE 0.7 V）`, value: `左 ${pct(u.left, 6)}、右 ${pct(u.right, 6)}；KCL/I_B ${e(k, 1)}`, target: '變動 < 0.1%；KCL/I_B < 1e-6', pass: s.converged && u.left < 1e-3 && u.right < 1e-3 && k < 1e-6 };
  }) },
  { id: 'slope', title: 'I_C 斜率', run: () => {
    const t = Vt * Math.LN10 * 1e3;
    const f = (p: DeviceParams) => {
      const d = new Device(p), a = d.solve({ vbe: 0.5, vce: 1.5 }), b = d.solve({ vbe: 0.6, vce: 1.6 }, a);
      const r = d.currents(b).ic / d.currents(a).ic;
      // F = ∫p/(Dn·nie²)dx（base Gummel number）隨 V_BE 的變化
      const F = kroemerIc(d, b) / kroemerIc(d, a) / Math.exp(0.1 / Vt);
      return { sl: 100 / Math.log10(r), fix: 100 / Math.log10(r / F), F, x1: neutralBase(d, a).xE, x2: neutralBase(d, b).xE };
    };
    const A = f(PRESET_A), box = f({ ...PRESET_A, geE: 0.1, geC: 0.1 });
    const std = (id: string, n: string, r: ReturnType<typeof f>): Check => ({ id, group: '基本', name: `低注入 I_C 斜率（${n}，V_BE 0.5–0.6 V、V_CB 固定）`, value: `${r.sl.toFixed(2)} mV/dec`, target: `${t.toFixed(2)} mV/dec ± 2%`, error: pct(rel(r.sl, t)), pass: rel(r.sl, t) < 0.02 });
    return [
      std('slope-B', 'B', f(PRESET_B)), std('slope-C', 'C', f(PRESET_C)), std('slope-box', 'A 改為 box Ge 10%', box),
      { ...std('slope-A', 'A，graded Ge', A), deviation: true,
        note: `超出原門檻，但這是物理而非數值誤差：V_BE 上升時 E-B depletion region 縮小，neutral base 邊界由 ${A.x1.toFixed(2)} 移到 ${A.x2.toFixed(2)} nm，該處 Ge 較低、ΔE0 變小（Cressler & Niu 第 6.1 節 Ge grading effect）。原門檻只在 neutral base 邊界不動時成立；下一列把此項扣除後即回到理想值。` },
      { id: 'slope-A2', group: '基本', name: 'A 的斜率：扣除 base Gummel number F(V_BE) 的變化後', value: `${A.fix.toFixed(3)} mV/dec（F 變為 ${(1 / A.F).toFixed(3)} 倍）`, target: `${t.toFixed(3)} mV/dec ± 0.2%`, error: pct(rel(A.fix, t), 3), pass: rel(A.fix, t) < 0.002 },
    ];
  } },
  { id: 'mesh', title: '網格加倍', run: () => each((n, p) => {
    const r = [1, 2].map((k) => { const d = new Device(p, k), s = d.solve({ vbe: 0.7, vce: 1.5 }); return { ...d.currents(s), N: d.N, ok: s.converged }; });
    const a = rel(r[0].ic, r[1].ic), b = rel(r[0].ib, r[1].ib);
    return { id: `mesh-${n}`, group: '基本' as const, name: `網格加倍（${n}，${r[0].N} → ${r[1].N} 節點）`, value: `ΔI_C ${pct(a, 3)}、ΔI_B ${pct(b, 3)}`, target: '< 1%', pass: r[0].ok && r[1].ok && a < 0.01 && b < 0.01 };
  }) },
  { id: 'ge0', title: 'Ge = 0 路徑一致', run: () => {
    const f = (p: DeviceParams) => { const d = new Device(p); return d.currents(d.solve(LOW)); };
    const si = f(PRESET_B), z = f({ ...PRESET_A, geE: 0, geC: 0 }), t = f({ ...PRESET_A, geE: 1e-9, geC: 1e-9 });
    const a = Math.max(rel(z.ic, si.ic), rel(z.ib, si.ib)), b = Math.max(rel(t.ic, si.ic), rel(t.ib, si.ib));
    return [{ id: 'ge0', group: '基本', name: 'Ge = 0 時 SiGe 路徑與 Si 路徑一致（含 SiGe 專用網格、Ge = 1e-9 的情形）', value: `相同網格 ${e(a, 1)}；SiGe 網格 ${pct(b, 3)}`, target: '< 1e-9；< 1%', pass: a < 1e-9 && b < 0.01 }];
  } },
  { id: 'gummel', title: 'Gummel 對 Newton', run: () => each((n, p) => {
    const d = new Device(p), s0 = d.solve({ vbe: 0.5, vce: 1.5 }), s = d.solve({ vbe: 0.55, vce: 1.5 }, s0), g = d.solveGummel({ vbe: 0.55, vce: 1.5 }, s0, 40);
    const a = d.currents(s), b = d.currents(g), r = Math.max(rel(b.ic, a.ic), rel(b.ib, a.ib));
    return { id: `gummel-${n}`, group: '交叉檢查' as const, name: `Gummel iteration 與 coupled Newton 得到同一解（${n}，V_BE 0.55 V）`, value: `最大差 ${e(r, 1)}`, target: '< 1e-4', pass: g.converged && r < 1e-4 };
  }) },
  { id: 'ratio', title: 'SiGe 對 Si 倍率', run: () => {
    const da = new Device(PRESET_A), db = new Device(PRESET_B), a = da.solve(LOW), b = db.solve(LOW);
    const ca = da.currents(a), cb = db.currents(b), nb = neutralBase(da, a), ge = da.ge.map((v) => v * PRESET_A.dEg);
    const dE0 = interp(da.x, ge, nb.xE), dEw = interp(da.x, ge, nb.xC), an = analyticRatios(dE0, dEw);
    const ic = ca.ic / cb.ic, ib = ca.ib / cb.ib, bt = ca.ic / ca.ib / (cb.ic / cb.ib);
    const va = earlyVoltage(da, a).va / earlyVoltage(db, b).va, tb = baseTransit(da, a) / baseTransit(db, b);
    const ctx = `ΔE0 = ${(dE0 * 1e3).toFixed(1)} meV、ΔEgr = ${((dEw - dE0) * 1e3).toFixed(1)} meV、u = ${an.u.toFixed(2)}（neutral base ${nb.xE.toFixed(1)}–${nb.xC.toFixed(1)} nm）`;
    const mk = (id: string, name: string, v: number, t: number, lim: number | null, note = ctx): Check => ({ id, group: 'SiGe 對 Si', name, value: `×${v.toFixed(3)}`, target: `×${t.toFixed(3)}${lim ? `（誤差 < ${lim * 100}%）` : '（趨勢同向）'}`, error: pct(rel(v, t), 1), pass: lim ? rel(v, t) < lim : (v - 1) * (t - 1) > 0, note });
    return [
      mk('r-ic', 'I_C 倍率 對 解析式', ic, an.ic, 0.15), mk('r-beta', 'β 倍率 對 解析式', bt, an.ic, null, 'I_B 若有差異會直接反映在此'),
      mk('r-va', 'V_A 倍率 對 解析式', va, an.va, null), mk('r-tb', 'τ_B 倍率 對 解析式', tb, an.tauB, null),
      { id: 'r-ib', group: 'SiGe 對 Si', name: 'I_B 倍率（應大致相同）', value: `×${ib.toFixed(3)}`, target: '×1 ± 10%', error: pct(rel(ib, 1), 1), pass: rel(ib, 1) < 0.1,
        note: '差異來源：E-B depletion region 與 emitter 側 ramp 內的 Ge 使局部 nie 上升，增加該處 recombination 與 hole 注入。' },
    ];
  } },
  { id: 'ibsrc', title: 'I_B 差異來源', run: () => {
    const f = (p: DeviceParams) => { const d = new Device(p), s = d.solve(LOW), { srh, aug } = d.recomb(s), { jp } = d.fluxes(s); let sc = 0, em = 0;
      const nb = neutralBase(d, s);
      for (let i = 1; i < d.N - 1; i++) { const r = (srh[i] + aug[i]) * d.vol[i]; if (d.x[i] > d.p.We - 8 && d.x[i] < nb.xE) sc += r; else if (d.x[i] >= nb.xE) em += r; }
      const tot = d.currents(s).ib / (1.602176634e-19 * 1e-8); return { sc: sc / tot, base: em / tot, inj: (tot - sc - em) / tot, tot, jp: -jp[0] / tot }; };
    const a = f(PRESET_A), b = f(PRESET_B);
    return [{ id: 'ibsrc', group: 'SiGe 對 Si', info: true, pass: true, name: 'I_B 組成（emitter hole 注入／E-B 區 recombination／base 與 collector recombination）',
      value: `A：${pct(a.inj, 1)}／${pct(a.sc, 1)}／${pct(a.base, 1)}；B：${pct(b.inj, 1)}／${pct(b.sc, 1)}／${pct(b.base, 1)}`, target: '只報告' }];
  } },
  { id: 'kroemer', title: 'Moll–Ross／Kroemer 積分', run: () => each((n, p0) => {
    // 解析積分假設低電場 mobility，因此比對時關閉 velocity saturation（只有 IHP 預設原本開啟）
    const p = { ...p0, vsat: false }, d = new Device(p), s = d.solve({ vbe: 0.6, vce: 1.6 }), ic = d.currents(s).ic, k = kroemerIc(d, s);
    return { id: `kro-${n}`, group: (n === 'C' ? '交叉檢查' : 'SiGe 對 Si') as Check['group'], name: `I_C 對 Moll–Ross／Kroemer 積分（${n}，V_BE 0.6 V${p0.vsat ? '，比對時關閉 vsat' : ''}）`, value: `${e(ic)} A`, target: `${e(k)} A（誤差 < 15%）`, error: pct(rel(ic, k)), pass: rel(ic, k) < 0.15 };
  }) },
  { id: 'taub', title: 'τ_B 絕對值', run: () => [['B', PRESET_B], ['C', PRESET_C]].map(([n, p]) => {
    const d = new Device(p as DeviceParams), s = d.solve({ vbe: 0.6, vce: 1.6 }), nb = neutralBase(d, s), t = baseTransit(d, s, nb), a = (nb.W * 1e-7) ** 2 / (2 * d.mun[d.iB] * Vt);
    return { id: `taub-${n}`, group: '交叉檢查' as const, name: `Si τ_B 對 W²/2Dn（${n}，W 取 neutral base）`, value: `${(t * 1e12).toFixed(3)} ps`, target: `${(a * 1e12).toFixed(3)} ps`, error: pct(rel(t, a), 1), pass: rel(t, a) < 0.3, note: 'W 的定義（p = Na/2）使薄 base 的相對誤差較大；門檻 30% 為本專案自訂。' };
  }) },
  { id: 'kirk', title: 'Kirk effect 起始電流', run: () => {
    const p = { ...PRESET_B, vsat: true }, d = new Device(p); let st = d.equilibrium(), peak = 0, on = NaN;
    for (let v = 0.7; v <= 1.0001; v += 0.01) { st = d.solve({ vbe: v, vce: v + 1 }, st); const c = d.currents(st), b = c.ic / c.ib; peak = Math.max(peak, b); if (!(b > 0.5 * peak)) { on = c.ic; break; } }
    const eps = 11.9 * 8.854e-14, W = p.Wc * 1e-7, Q = 1.602e-19 * p.Nc, th = 1.1e7 * Q * (1 + (2 * eps * (1 + 0.85)) / (Q * W * W)) * 1e-8;
    return [{ id: 'kirk', group: '交叉檢查', info: true, pass: true, name: 'Si BJT（vsat 開）β 降到峰值一半時的 I_C，對 Cressler 式 (6.53) 的 Kirk 起始電流', value: `${(on * 1e3).toFixed(2)} mA/µm²`, target: `${(th * 1e3).toFixed(2)} mA/µm²（只比數量級）`, error: `×${(on / th).toFixed(2)}`, note: 'β 減半與「電場歸零」是不同判準，因此只報告、不設門檻。' }];
  } },
  { id: 'ihp', title: 'IHP 預設對文獻', run: () => {
    const d = new Device(PRESET_IHP); let s = d.equilibrium(), f = 0, ic = NaN, ok = true;
    const s0 = d.solve({ vbe: 0, vce: 0 }), rb = baseSheet(d, s0);
    for (let v = 0.7; v <= 1.0001; v += 0.01) { s = d.solve({ vbe: v, vce: 1.25 }, s); ok &&= s.converged; const q = smallSignal(d, s); if (q.ok && q.fT > f) { f = q.fT; ic = d.currents(s).ic; } }
    return [
      { id: 'ihp-ft', group: '交叉檢查', info: true, pass: ok, name: 'IHP 預設（V_CE 1.25 V）的 peak f_T，對 IHP 發表的 1D BTE 模擬', value: `${(f / 1e9).toFixed(0)} GHz（${(ic * 1e3).toFixed(0)} mA/µm²）`, target: '約 650 GHz（約 20 mA/µm²，讀圖）', error: pct(f / 650e9 - 1, 0), note: 'Drift-diffusion 不含 velocity overshoot，且剖面簡化為矩形，所以偏低屬預期。與 SG13G3Cu 的 470 GHz 相近只是巧合：實測值含本模型沒有的寄生與自發熱。' },
      { id: 'ihp-rb', group: '交叉檢查', info: true, pass: true, name: 'IHP 預設零偏壓 R_B,sheet，對 IHP 實測 intrinsic base', value: `${(rb / 1e3).toFixed(2)} kΩ/□`, target: '2.5–2.9 kΩ/□', note: 'mobility 模型沒有合金散射與碳的影響，因此只比量級。' },
    ];
  } },
];
export function runAllValidations(): Check[] { return VALIDATIONS.flatMap((v) => v.run()); }
