import { VERSION, VERSION_DATE } from '../content/version';
import { GEO } from '../circuit/fromSolver';
import { basePeak, boronKey, boronName } from '../physics/base';
import { baseDoping, baseEdges, baseKnots, geKnots, junctions } from '../physics/material';
import type { DeviceParams } from '../physics/params';
import type { OutCurve, PointResult, SweepRow } from '../solver/jobs';
import { keyOf, refKey, type Series, type Spec } from './plot';

export const COL = { e: 'var(--s1)', h: 'var(--s2)', c: 'var(--s3)', d: 'var(--s4)', m: 'var(--s5)', z: 'var(--ink2)' };
export interface PosCtx { dev: PointResult; ref: PointResult | null; refName: string; zoom: 'base' | 'all'; /** 能帶圖疊上 0 V 熱平衡 */ zero?: boolean }
export interface ElCtx { g: { dev: SweepRow[]; ref: SweepRow[] }; o: { dev: OutCurve[]; ref: OutCurve[] } | null; p: DeviceParams; showRef: boolean; refName: string; vbe: number; vce: number; vcb: number; ic: number; outMode: 'vbe' | 'ib'; norm: boolean; /** 疊圖時指定橫軸 */ axis?: 'vbe' | 'ic' }
export const POS_CHARTS = [
  ['band', 'Band diagram'], ['np', 'n／p'], ['ge', 'Ge profile'], ['dop', 'Doping＋Ge'], ['field', 'E-field'], ['recomb', 'Recombination'], ['charge', 'Δn／Δp（capacitance）'],
] as const;
export const EL_CHARTS = [
  ['gummel', 'Gummel'], ['output', 'Output'], ['beta', 'β'], ['ft', 'f_T'], ['fmax', 'f_max'], ['cap', 'Capacitance'], ['tau', 'τ_EC 分解'], ['ibp', 'I_B 組成'], ['tj', 'T_j'],
] as const;
export type PosKey = (typeof POS_CHARTS)[number][0]; export type ElKey = (typeof EL_CHARTS)[number][0];

/** 元件的四個區域，由左到右 */
export const REGIONS = [{ key: 'emitter', name: 'Emitter', label: 'Emitter', tint: 'r-e' }, { key: 'base', name: 'Base', label: 'Base', tint: 'r-b' }, { key: 'collector', name: 'Collector', label: 'Collector', tint: 'r-c' }, { key: 'sub', name: 'Subcollector', label: 'Sub', tint: 'r-s' }] as const;
export type Region = (typeof REGIONS)[number]['key'];
/** sel：正在設定的區域，畫外框 */
export function regions(p: DeviceParams, sel?: Region | null) { const j = junctions(p), x = [0, j.je, j.jc, j.sub, j.L]; return REGIONS.map((r, i) => ({ x0: x[i], x1: x[i + 1], label: r.label, tint: r.tint, sel: r.key === sel })); }
/** 有對照元件時向右延伸到對照元件的 C-B junction，但最多 3 倍，避免目前元件被壓得太小；對照元件已平移到 E-B junction 對齊 */
export function xRange(p: DeviceParams, zoom: 'base' | 'all', r?: DeviceParams): [number, number] {
  const j = junctions(p), d = r ? p.We - r.We : 0, q = junctions(r ?? p), L = Math.max(j.L, q.L + d); if (zoom === 'all') return [Math.min(0, d), L];
  const m = Math.max(25, p.Wb * 0.7), own = Math.min(j.L, j.jc + m * 1.6); return [Math.max(0, j.je - m), Math.min(L, Math.max(own, Math.min(q.jc + d + 25, j.je + 3 * (own - j.je))))];
}
/** 繪圖用的 doping：直接取設定的剖面，junction 兩側各取該側的值。solver 的 junction 節點是兩側的控制體積平均，不能拿來畫 */
export interface DopLine { x: number[]; y: number[]; /** 在 junction 由該值垂直畫到軸底（淨摻雜在此變號），不是資料點 */ drops: { x: number; y: number }[] }
export function dopingLines(p: DeviceParams, mesh: ArrayLike<number>): { nd: DopLine; na: DopLine } {
  const { je, jc, sub, L } = junctions(p), xb = [je, ...[...new Set([...Array.from(mesh), ...baseKnots(p)])].filter((x) => x > je && x < jc).sort((a, b) => a - b), jc], [ne, nc] = baseEdges(p);
  return { nd: { x: [0, je, je, jc, jc, sub, sub, L], y: [p.Ne, p.Ne, NaN, NaN, p.Nc, p.Nc, p.Nsub, p.Nsub], drops: [{ x: je, y: p.Ne }, { x: jc, y: p.Nc }] },
    na: { x: xb, y: xb.map((x) => baseDoping(p, x)), drops: [{ x: je, y: ne }, { x: jc, y: nc }] } };
}
/** 正在調整的參數對應到 profile 圖上的點 */
export function paramPts(p: DeviceParams, key: string | null): { x: number; y: number; right?: boolean }[] {
  const { je, jc, sub, L } = junctions(p), k = geKnots(p), [ne, nc] = baseEdges(p), ge = (...i: number[]) => i.map((q) => ({ x: k[q][0], y: k[q][1] * 100, right: true })), ends = (a: number, b: number, n: number) => [{ x: a, y: n }, { x: b, y: n }], na = (...x: number[]) => x.filter((v) => v > je && v < jc).map((x) => ({ x, y: baseDoping(p, x) })), c = je + p.nbPos * p.Wb, w = (p.nbW * p.Wb) / 2;
  switch (key) {
    case 'We': return ends(0, je, p.Ne); case 'Ne': return [{ x: je / 2, y: p.Ne }]; case 'Wc': return ends(jc, sub, p.Nc); case 'Nc': return [{ x: (jc + sub) / 2, y: p.Nc }]; case 'Wsub': return ends(sub, L, p.Nsub); case 'Nsub': return [{ x: (sub + L) / 2, y: p.Nsub }];
    case 'Wb': return [{ x: je, y: ne }, { x: jc, y: nc }]; case 'NbE': return [{ x: je, y: ne }]; case 'NbC': return [{ x: jc, y: nc }]; case 'nbPk': case 'nbPos': return na(c); case 'nbW': { const q = na(c - w, c + w); return q.length ? q : na(c); }
    case 'geE': case 'geOffE': return ge(1); case 'geC': case 'geOffC': return ge(2); case 'geRamp': return ge(0, 3); default: return [];
  }
}
/** 放大範圍一定包含正在調整的點（例如 Ge 終點延伸到 subcollector） */
const withPts = (r: [number, number], pts: { x: number }[], L: number): [number, number] => [Math.min(r[0], ...pts.map((q) => Math.max(0, q.x - 5))), Math.max(r[1], ...pts.map((q) => Math.min(L, q.x + 5)))];
/** Device body 設定畫面的剖面圖：只用參數畫，不需要求解結果。prev：調整前的元件，畫成淡色虛線，以 E-B junction 對齊；key：正在調整的參數 */
export function bodySpec(p: DeviceParams, sel: Region, o: { prev?: DeviceParams | null; key?: string | null; height?: number } = {}): Spec {
  const b = o.prev ?? undefined, lines = (q: DeviceParams) => { const { je, jc } = junctions(q); return dopingLines(q, Array.from({ length: 119 }, (_, i) => je + ((jc - je) * (i + 1)) / 120)); };
  const d = lines(p), k = geKnots(p), v = [p, ...(b ? [b] : [])].flatMap((q) => [q.Ne, ...baseEdges(q), basePeak(q), q.Nc, q.Nsub]), dx = b ? p.We - b.We : 0, r = b && lines(b), old = (color: string, l: DopLine) => ({ name: '', color, x: l.x.map((x) => x + dx), y: l.y, drops: l.drops.map((q) => ({ x: q.x + dx, y: q.y })), ref: true, dim: true, width: 1.5 });
  return { title: '目前的 profile', xLabel: '位置 x（nm）', yLabel: '|Nd − Na|（cm⁻³）', ylog: true, positional: true, fx: (q) => `${q.toFixed(1)} nm`, x: withPts(xRange(p, sel === 'base' ? 'base' : 'all', b), paramPts(p, o.key ?? null), junctions(p).L), y: [10 ** Math.floor(Math.log10(Math.min(...v)) - 0.15), 10 ** Math.ceil(Math.log10(Math.max(...v)) + 0.05)], y2: { label: 'Ge（%）', range: [0, 40], color: COL.m }, regions: regions(p, sel), pts: paramPts(p, o.key ?? null), height: o.height ?? 200,
    series: [{ name: 'Ge（%，右軸）', color: COL.m, x: k.map((q) => q[0]), y: k.map((q) => q[1] * 100), right: true, fill: true }, { name: 'n-type（Nd）', color: COL.e, ...d.nd }, { name: 'p-type（Na）', color: COL.h, ...d.na },
      ...(b && r ? [{ ...old(COL.e, r.nd), name: '調整前' }, old(COL.h, r.na), { name: '', color: COL.m, x: geKnots(b).map((q) => q[0] + dx), y: geKnots(b).map((q) => q[1] * 100), right: true, ref: true, dim: true, width: 1.5 }] : [])] };
}
export function posSpec(k: PosKey, c: PosCtx): Spec {
  const a = c.dev.profile, r = c.ref?.profile, p = c.dev.params, rp = c.ref?.params, dx = rp ? p.We - rp.We : 0, al = (x: ArrayLike<number>) => (dx ? Float64Array.from(x, (v) => v + dx) : x);
  const geo = !!rp && (['We', 'Wb', 'Wc', 'Wsub'] as const).some((k) => rp[k] !== p[k]), cap = (...t: (string | undefined)[]) => [...t, geo ? `虛線為「${c.refName}」，以 E-B junction 對齊；底色分區為目前元件。${c.zoom === 'base' && xRange(p, 'base', rp)[1] < p.We + rp!.Wb ? '對照元件較厚，超出範圍；按「顯示全元件」可看全部。' : ''}` : ''].filter(Boolean).join('') || undefined;
  const mk = (name: string, color: string, f: (q: typeof a) => ArrayLike<number>, X: (q: typeof a) => ArrayLike<number> = (q) => q.x, dash?: string): Series[] => [
    { name, color, x: X(a), y: f(a), dash }, ...(r ? [{ name: `${name}（${c.refName}）`, key: refKey(name), color, x: al(X(r)), y: f(r), ref: true, width: 1.5, dash: dash ? '2 5' : undefined }] : [])];
  const base = { xLabel: '位置 x（nm）', x: xRange(p, c.zoom, rp), regions: regions(p), note: cap(), marks: rp && rp.Wb !== p.Wb ? [{ x: p.We + rp.Wb, label: '對照 C-B' }] : undefined, positional: true, fx: (v: number) => `${v.toFixed(1)} nm` };
  const scale = (f: (q: typeof a) => Float64Array, s: number) => (q: typeof a) => f(q).map((v) => v * s);
  switch (k) {
    case 'band': { const e = c.zero ? c.dev.eq : undefined, z = e && { color: COL.z, x: e.x, width: 1.3 };
      // 疊 0 V 時線較多，對照元件的 quasi-Fermi level 預設隱藏（圖例可打開）
      const own = (s: Series[]) => (z ? s.map((v) => ({ ...v, off: v.ref })) : s);
      return { ...base, title: 'Band diagram', yLabel: '能量（eV）', note: cap(z ? '灰線為目前元件在 0 V（V_BE = V_CE = 0、300 K）的 thermal equilibrium energy band，E_F 為 0 eV。' : undefined), series: [...(z && e ? [{ ...z, name: 'Ec（0 V）', y: e.Ec }, { ...z, name: 'Ev（0 V）', y: e.Ev }, { ...z, name: 'E_F（0 V）', y: e.x.map(() => 0), dash: '7 3 1.5 3' }] : []), ...mk('Ec', COL.e, (q) => q.Ec), ...mk('Ev', COL.h, (q) => q.Ev), ...own(mk('Efn', COL.c, (q) => q.Efn, undefined, '2 3')), ...own(mk('Efp', COL.m, (q) => q.Efp, undefined, '2 3'))], height: 270 }; }
    case 'np': return { ...base, title: 'Electron／hole 濃度', yLabel: '濃度（cm⁻³）', ylog: true, minDecades: 14, series: [...mk('n', COL.e, (q) => q.n), ...mk('p', COL.h, (q) => q.p)], height: 250 };
    case 'ge': return { ...base, title: 'Ge profile', yLabel: 'Ge（%）', series: mk('Ge', COL.m, scale((q) => q.ge, 100)), height: 200 };
    case 'dop': { const A = dopingLines(p, a.x), R = rp && r ? dopingLines(rp, r.x) : null, v = [p, ...(rp ? [rp] : [])].flatMap((q) => [q.Ne, ...baseEdges(q), basePeak(q), q.Nc, q.Nsub]), lo = Math.min(...v), hi = Math.max(...v), pc = (q: typeof a) => q.ge.map((u) => u * 100);
      const struct = (q: DeviceParams) => JSON.stringify(Object.entries(q).filter(([k]) => !/^(ge|selfHeat|rth|vsat)/.test(k)).sort()), same = !!c.ref && struct(c.ref.params) === struct(p), rd = same ? null : R, hasGe = (q: typeof a) => q.ge.some((u) => u > 0), out = geKnots(p)[3][0] - junctions(p).jc;
      const ln = (d: DopLine, name: string, color: string) => ({ name, color, x: d.x, y: d.y, drops: d.drops }), rl = (d: DopLine, n: string, color: string) => ({ ...ln(d, `${n}（${c.refName}）`, color), key: refKey(n), x: al(d.x), drops: d.drops.map((q) => ({ x: q.x + dx, y: q.y })), ref: true, width: 1.5 });
      return { ...base, y: [10 ** Math.floor(Math.log10(lo) - 0.15), 10 ** Math.ceil(Math.log10(hi) + 0.05)], y2: { label: 'Ge（%）', range: [0, 40], color: COL.m }, title: 'Doping 與 Ge profile', yLabel: '|Nd − Na|（cm⁻³）', ylog: true, series: [
      { name: 'Ge（%，右軸）', color: COL.m, x: a.x, y: pc(a), right: true, fill: true },
      ...(r && hasGe(r) ? [{ name: `Ge（${c.refName}）`, key: refKey('Ge'), color: COL.m, x: al(r.x), y: pc(r), right: true, ref: true, width: 1.5 }] : []),
      ln(A.nd, 'n-type（Nd）', COL.e), ln(A.na, 'p-type（Na）', COL.h), ...(rd ? [rl(rd.nd, 'Nd', COL.e), rl(rd.na, 'Na', COL.h)] : [])], height: 220,
      note: cap(boronKey(p) === 'uniform' ? 'Doping 為 abrupt junction 的矩形等效 profile，實際製程是漸變的。' : `Boron 為 ${boronName(p)}；junction 為 abrupt，位置由厚度設定固定，不隨 boron 形狀移動。`, hasGe(a) && out > 0 ? `Ge 依設定延伸進 collector ${+out.toFixed(1)} nm，可延後 C-B 處的 band barrier。` : '', r && same ? `「${c.refName}」的 doping 與目前元件相同，不重複畫。` : '', r && !hasGe(r) ? `「${c.refName}」沒有 Ge。` : '') }; }
    case 'field': return { ...base, title: 'Electric field 與 quasi-electric field', yLabel: 'Electric field（kV/cm）', series: [...mk('electrostatic field −dψ/dx', COL.e, (q) => q.Ees, (q) => q.xm), ...mk('band grading 造成（只作用於 electron）', COL.m, (q) => q.Eqn, (q) => q.xm)], height: 250,
      note: cap('負值代表把 electron 推向 +x（collector）。Band edge 含 BGN，junction 處的尖峰來自 BGN 突變。') };
    case 'recomb': return { ...base, title: 'Recombination rate', yLabel: 'R（cm⁻³s⁻¹）', ylog: true, minDecades: 12, series: [...mk('SRH', COL.c, (q) => q.srh), ...mk('Auger', COL.d, (q) => q.aug)], height: 230, note: cap('只畫正值；reverse-biased 區為淨 generation（負值）不顯示。') };
    case 'charge': return { ...base, title: 'ΔV_BE = 1 mV 引起的 carrier 變化', yLabel: '濃度變化（cm⁻³）', series: [...mk('Δn', COL.e, (q) => q.dn), ...mk('Δp', COL.h, (q) => q.dp)], height: 240, note: cap('Δn ≈ Δp 重疊處是 diffusion（儲存）charge；只有單一種 carrier 的峰是 depletion region 邊界移動，也就是 depletion charge。') };
  }
}
export function elSpec(k: ElKey, c: ElCtx): Spec {
  const D = c.g.dev, R = c.showRef ? c.g.ref : [];
  const vb = (r: SweepRow[]) => r.map((v) => v.vbe), ic = (r: SweepRow[]) => r.map((v) => v.ic * 1e3);
  const mk = (name: string, color: string, f: (r: SweepRow) => number, X0 = vb): Series[] => { const X = c.axis ? (c.axis === 'vbe' ? vb : ic) : X0; return [{ name, color, x: X(D), y: D.map(f) }, ...(R.length ? [{ name: `${name}（${c.refName}）`, key: refKey(name), color, x: X(R), y: R.map(f), ref: true, width: 1.5 }] : [])]; };
  const tx = c.axis === 'vbe' ? vb : ic;
  const cb = `V_CB 固定 ${c.vcb.toFixed(2)} V`, icx = { xLabel: 'I_C（mA，1 µm²）', xlog: true, x: [1e-5, 20] as [number, number], marks: [{ x: c.ic * 1e3, label: '目前 bias' }] };
  switch (k) {
    case 'gummel': return { title: `Gummel plot（${cb}）`, xLabel: 'V_BE（V）', yLabel: '電流（A，1 µm²）', ylog: true, series: [...mk('I_C', COL.e, (r) => r.ic), ...mk('I_B', COL.h, (r) => r.ib)], marks: [{ x: c.vbe, label: '目前 bias' }], height: 260 };
    case 'beta': return { ...icx, title: `β 對 I_C（${cb}）`, yLabel: 'β = I_C/I_B', ylog: true, series: mk('β', COL.e, (r) => r.beta, ic), height: 240 };
    case 'ft': return { ...icx, x: [1e-3, 20], title: `1D intrinsic f_T 對 I_C（${cb}）`, yLabel: 'f_T（GHz）', series: mk('f_T', COL.e, (r) => r.fT / 1e9, ic), height: 240, note: 'Quasi-static，不含 parasitic RC、base resistance 與 2D 效應，不能預測實際製程。' };
    case 'fmax': return { ...icx, x: [1e-3, 20], title: `f_max 對 I_C（${cb}）`, yLabel: 'f_max（GHz）', series: [...mk('含 parasitic 假設', COL.e, (r) => (r.hf?.fmax ?? NaN) / 1e9, ic), ...mk('只含 intrinsic r_b 與 C_μ（上限）', COL.c, (r) => (r.hf?.fmaxI ?? NaN) / 1e9, ic)], height: 240,
      note: `Parasitic 為教學假設，非量測值：W_E ${GEO.we} µm、L_E ${GEO.le} µm × ${GEO.n}、外部 r_b ${GEO.rbx} Ω·µm、r_e ${GEO.re}、r_c ${GEO.rc} Ω·µm²、外部 C_BE 與 C_BC 各 ${GEO.cbex} fF/µm。` };
    case 'cap': return { ...icx, x: [1e-3, 20], title: `輸入 capacitance ΔQ/ΔV_BE（${cb}）`, yLabel: 'Capacitance（fF，1 µm²）', ylog: true, series: [...mk('Diffusion', COL.e, (r) => r.cdiff * 1e15, ic), ...mk('Depletion', COL.h, (r) => r.cdep * 1e15, ic)], height: 240, note: '依 Cressler 12.3.3 的 regional analysis，用 Δn 與 Δp 是否重疊來分開。' };
    case 'tau': { const n = ['τ_E', 'τ_EB', 'τ_B', 'τ_BC', 'τ_C'], cs = [COL.c, COL.h, COL.e, COL.m, COL.d];
      return { ...icx, x: [1e-2, 20], title: 'τ_EC 各區貢獻', yLabel: '時間（ps）', ylog: true, minDecades: 5, series: n.flatMap((s, i) => [{ name: s, color: cs[i], x: tx(D), y: D.map((r) => (r.tau[i] ?? NaN) * 1e12) }, ...(R.length ? [{ name: '', color: cs[i], x: tx(R), y: R.map((r) => (r.tau[i] ?? NaN) * 1e12), ref: true, width: 1.2 }] : [])]), height: 260, note: `τ_EB、τ_BC 是 depletion region 充電時間。${R.length ? `虛線為${c.refName}。` : ''}` }; }
    case 'ibp': return { title: `I_B 去了哪裡（${cb}）`, xLabel: 'V_BE（V）', yLabel: '電流（A，1 µm²）', ylog: true, minDecades: 9, series: [...mk('injection emitter', COL.h, (r) => r.ibp[0]), ...mk('Base 內 recombination', COL.e, (r) => r.ibp[1]), ...mk('Collector 內 recombination', COL.c, (r) => r.ibp[2])], marks: [{ x: c.vbe, label: '目前 bias' }], height: 250 };
    case 'tj': return { title: `Junction temperature T_j（${cb}）`, xLabel: 'V_BE（V）', yLabel: 'T_j（K）', series: mk('T_j', COL.h, (r) => r.tj), marks: [{ x: c.vbe, label: '目前 bias' }], height: 250, y: [...D, ...R].every((r) => !(r.tj > 301)) ? [295, 310] : undefined, note: c.p.selfHeat ? `T_j = 300 K + R_th·P，R_th = ${c.p.rth.toPrecision(3)} K/W，整個元件溫度均勻。曲線中斷處為 thermal runaway。` : 'Self-heating 目前關閉，元件固定 300 K。請在「Model & Parameter」開啟。' };
    case 'output': {
      const nf = (o: OutCurve) => (c.norm ? 1 / (o.pts.find((q) => Math.abs(q.vce - 1) < 0.01)?.ic || NaN) : 1e3);
      const conv = (l: OutCurve[], ref: boolean): Series[] => l.map((o, i) => ({ name: i === 0 ? (ref ? c.refName : '目前元件') : '', key: i === 0 && ref ? refKey('') : undefined, color: ref ? COL.h : COL.e, x: o.pts.map((q) => q.vce), y: o.pts.map((q) => q.ic * nf(o)), ref, width: i === 2 ? 2.4 : 1.4, label: ref || c.norm ? undefined : o.label.replace('I_B ', '') }));
      return { title: c.outMode === 'vbe' ? 'Output curve（固定 V_BE）' : 'Output curve（固定 I_B）', xLabel: 'V_CE（V）', yLabel: c.norm ? 'I_C／I_C(V_CE = 1 V)' : 'I_C（mA，1 µm²）', series: [...conv(c.o?.dev ?? [], false), ...conv(c.showRef ? c.o?.ref ?? [] : [], true)], marks: [{ x: c.vce, label: '目前 V_CE' }], height: 260, y: c.norm && !c.p.selfHeat ? [0, 1.4] : undefined, note: c.p.selfHeat ? (c.outMode === 'vbe' ? '含 self-heating：V_CE 越大功率越高，溫度上升使 I_C 繼續增加；曲線中斷處為 thermal runaway。' : '含 self-heating：I_B 目標取 300 K 的解，因此開與關的 I_B 相同。β 隨溫度下降時，I_C 會隨 V_CE 下降。') : undefined };
    }
  }
}
/** 可疊加的項目：沒有名稱的系列（例如 τ 的對照虛線）跟著前一個有名稱的系列 */
export interface Item { id: string; chart: string; group: string; name: string; unit: string; log: boolean; label: string; minDecades?: number; list: Series[] }
export interface Pick { id: string; slot: number }
export const MAX_PICK = 5;
const unitOf = (s: Spec) => `${s.yLabel.match(/（([^（）]+)）/)?.[1] ?? s.yLabel}|${s.ylog ? 'log' : 'lin'}`;
const PREFIX: Record<string, string> = { fmax: 'f_max ', cap: 'capacitance ', ibp: 'I_B ' };
export function catalog(charts: { key: string; title: string; spec: Spec }[]): Item[] {
  return charts.flatMap(({ key, title, spec }) => { const out: Item[] = [];
    for (const q of spec.series) { if (q.right) continue; if (q.name) out.push({ id: `${key}|${keyOf(q)}`, chart: key, group: title, name: `${PREFIX[key] ?? ''}${q.name}`, unit: unitOf(spec), log: !!spec.ylog, label: spec.yLabel, minDecades: spec.minDecades, list: [q] }); else out.at(-1)?.list.push(q); }
    return out; });
}
/** 右軸目前的單位：圖本身已有右軸時固定，否則取第一個單位與左軸不同的疊加項目 */
export function rightUnit(base: Spec, picks: Pick[], items: Item[]): string | null {
  if (base.y2) return '%|lin'; const L = unitOf(base);
  for (const p of picks) { const it = items.find((q) => q.id === p.id); if (it && it.unit !== L) return it.unit; } return null;
}
/** 可否加入：單位同左軸、同右軸，或右軸仍空著 */
export const canPick = (base: Spec, picks: Pick[], items: Item[], it: Item) => { const r = rightUnit(base, picks, items); return it.unit === unitOf(base) || r === null || it.unit === r; };
/** 把選取的項目疊進 base；單位相同用左軸，不同用右軸（最多兩種單位） */
export function compose(base: Spec, picks: Pick[], items: Item[], remove: (id: string) => void): Spec {
  const L = unitOf(base), R = rightUnit(base, picks, items), add: Series[] = []; let y2 = base.y2, y = base.y, dec = base.minDecades;
  for (const p of picks) {
    const it = items.find((q) => q.id === p.id); if (!it || (it.unit !== L && it.unit !== R)) continue; const right = it.unit !== L;
    if (right && !y2) y2 = { label: it.label, color: 'var(--ink2)', log: it.log, minDecades: it.minDecades };
    if (!right) { y = undefined; if (it.minDecades) dec = Math.max(dec ?? 0, it.minDecades); }
    add.push(...it.list.map((q, i) => ({ ...q, name: q.name ? `${it.name}${right ? '（右軸）' : ''}` : '', color: `var(--x${p.slot + 1})`, width: q.ref ? 1.8 : 2.6, label: undefined, off: false, fill: false, right, remove: i === 0 ? () => remove(it.id) : undefined })));
  }
  return add.length ? { ...base, y, y2, minDecades: dec, series: [...base.series, ...add] } : base;
}
export function toCsv(point: PointResult | null, g: (ElCtx['g'] & { name: string; vcb: number })[] | null, o: ElCtx['o'], tag: string, ref?: { name: string; p: DeviceParams }): string {
  const L: string[] = [`# SiGe HBT & BJT Interactive Lab v${VERSION} (${VERSION_DATE}), 1D teaching model`, `# device: ${tag}`, ...(ref ? [`# reference: ${ref.name}`, `# reference params: ${JSON.stringify(ref.p)}`] : [])];
  if (point) {
    if (!point.ok) L.push('# WARNING: operating point NOT converged; profile omitted');
    else {
      const q = point.profile, e = point.params, j = junctions(e); L.push(`# params: ${JSON.stringify(point.params)}`, `# bias: VBE=${point.metrics.bias.vbe} V, VCE=${point.metrics.bias.vce} V`, `# IC=${point.metrics.ic} A, IB=${point.metrics.ib} A, beta=${point.metrics.beta}, VA=${point.metrics.va} V, tauB=${point.metrics.tauB} s, fT=${point.metrics.fT} Hz, Tj=${point.metrics.tj} K, P=${point.metrics.pow} W`, `# Nd-Na at the junction nodes (x = ${[j.je, j.jc, j.sub].join(', ')} nm) is the control-volume average of both sides used by the solver; the configured profile is abrupt: ${e.Ne} | ${e.nbShape === 'log' ? `${-e.NbE} to ${-e.NbC}` : `${boronName(e)}, peak ${-e.nbPk} at ${e.nbPos * 100}% of WB, FWHM ${e.nbW * 100}% of WB, edges ${baseEdges(e).map((v) => -v).join(' / ')}`} | ${e.Nc} | ${e.Nsub}`, '[profile]', 'x_nm,Ge,Nd-Na_cm-3,Ec_eV,Ev_eV,Efn_eV,Efp_eV,n_cm-3,p_cm-3,SRH_cm-3s-1,Auger_cm-3s-1');
      for (let i = 0; i < q.x.length; i++) L.push([q.x[i], q.ge[i], q.dop[i], q.Ec[i], q.Ev[i], q.Efn[i], q.Efp[i], q.n[i], q.p[i], q.srh[i], q.aug[i]].map((v) => +v.toPrecision(8)).join(','));
    }
  }
  for (const s of g ?? []) for (const [n, r] of [['device', s.dev], ['reference', s.ref]] as const) { L.push(`[${s.name} ${n}] VCB=${s.vcb} V`, 'VBE_V,converged,IC_A,IB_A,beta,fT_Hz,gm_S,Cin_F,Cdiff_F,Cdep_F,Tj_K,fmax_assumed_parasitics_Hz,fmax_intrinsic_Hz'); for (const v of r) L.push([v.vbe.toFixed(3), v.ok ? 1 : 0, v.ic, v.ib, v.beta, v.fT, v.gm, v.cin, v.cdiff, v.cdep, v.tj, v.hf?.fmax ?? '', v.hf?.fmaxI ?? ''].join(',')); }
  if (o) for (const [n, r] of [['device', o.dev], ['reference', o.ref]] as const) { L.push(`[output ${n}]`, 'curve,VCE_V,converged,IC_A,Tj_K'); for (const c of r) for (const v of c.pts) L.push([c.label, v.vce.toFixed(3), v.ok ? 1 : 0, v.ic, v.tj].join(',')); }
  return L.join('\n');
}
