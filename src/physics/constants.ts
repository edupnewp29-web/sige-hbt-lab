/**
 * 所有物理與材料係數集中於此。每一項附單位與來源；
 * 查不到可靠來源者一律標示「教學假設」。
 */
export const SRC = {
  codata: 'CODATA 2018 基本常數',
  sze: 'Sze & Ng, Physics of Semiconductor Devices, 3rd ed. (2007), 附錄 Si 性質表',
  taurMin: 'Taur & Ning, Fundamentals of Modern VLSI Devices, 2nd ed., 式 (2.140)–(2.141)；原始文獻 Swirhun et al. (1986)、del Alamo et al. (1985)',
  taurBgn: 'Taur & Ning 2nd ed., 式 (6.16)–(6.17)；原始文獻 del Alamo et al. (1985)、Slotboom & de Graaff (1976)、Swirhun et al. (1986)',
  arora: 'Arora, Hauser & Roulston, IEEE Trans. Electron Devices ED-29, 292 (1982)，300 K 值',
  auger: 'Dziewior & Schmid, Appl. Phys. Lett. 31, 346 (1977)',
  ct: 'Caughey & Thomas, Proc. IEEE 55, 2192 (1967)',
  cresslerEg: 'Cressler & Niu, Silicon-Germanium HBTs (2003), 式 (2.19)、p.60（74 meV / 10% Ge）',
  cresslerMob: 'Cressler & Niu (2003), 式 (2.17)–(2.18) 的示例係數 Kp = 5、Kn = −5',
  cresslerHc: 'Cressler & Niu (2003), 式 (2.13) 與 p.54 的參數；force-balance equilibrium critical 厚度',
  szeEg: 'Sze & Ng 3rd ed., p.15–16 與 Fig. 6：Eg(T) = Eg(0) − αT²/(T+β)；本專案只取相對 300 K 的變化量',
  szeVs: 'Sze & Ng 3rd ed., p.38 圖中的 v_s ∝ 1/[1 + 0.8·exp(T/600 K)]；本專案以 300 K 值縮放',
  aroraT: 'Arora, Hauser & Roulston (1982) 的溫度指數（轉引自 nextnano 與 COMSOL 文件）；minority carrier 沿用同一組指數屬教學假設',
  muller: 'Müller et al., IEEE Trans. Electron Devices 69, 4064 (2022), Table I：IHP SG13G2 的 Rth,0 = 3.2 K/mW（未列元件尺寸）',
  assume: '教學假設（無對應文獻值）',
} as const;

export interface Coef { value: number; unit: string; desc: string; src: string }
const c = (value: number, unit: string, desc: string, src: string): Coef => ({ value, unit, desc, src });

export const COEF = {
  q: c(1.602176634e-19, 'C', 'elementary charge', SRC.codata),
  kB: c(8.617333262e-5, 'eV/K', 'Boltzmann 常數', SRC.codata),
  eps0: c(8.8541878128e-14, 'F/cm', '真空 permittivity', SRC.codata),
  T: c(300, 'K', '環境溫度；self-heating 關閉時即為元件溫度', '題目設定'),
  // 溫度相依（T = 300 K 時全部還原為原值）
  egA: c(4.9e-4, 'eV/K', 'Eg(T) 的 α', SRC.szeEg),
  egB: c(655, 'K', 'Eg(T) 的 β', SRC.szeEg),
  dosT: c(1.5, '–', 'Nc、Nv ∝ (T/300)^1.5（等效質量視為定值）', SRC.sze),
  muT0: c(-0.57, '–', 'Mobility 下限項的溫度指數', SRC.aroraT),
  muTn: c(-2.33, '–', 'Electron mobility 主項的溫度指數', SRC.aroraT),
  muTp: c(-2.23, '–', 'Hole mobility 主項的溫度指數', SRC.aroraT),
  muTN: c(2.4, '–', '參考 doping 的溫度指數', SRC.aroraT),
  muTa: c(-0.146, '–', 'Doping 指數的溫度指數', SRC.aroraT),
  vsA: c(0.8, '–', 'v_sat 溫度式的係數', SRC.szeVs),
  vsT: c(600, 'K', 'v_sat 溫度式的特徵溫度', SRC.szeVs),
  rth: c(3200, 'K/W', 'Thermal resistance 預設值（本專案當作 1 µm² 元件使用）', SRC.muller),
  epsSi: c(11.9, '–', 'Si relative permittivity', SRC.sze),
  epsGe: c(16.0, '–', 'Ge relative permittivity（選項：線性 interpolation）', SRC.sze),
  EgSi: c(1.12, 'eV', 'Si bandgap', SRC.sze),
  Nc: c(2.8e19, 'cm⁻³', 'Si conduction band effective density of states', SRC.sze),
  Nv: c(2.65e19, 'cm⁻³', 'Si valence band effective density of states', SRC.sze),
  dEg: c(0.74, 'eV', 'ΔEg = 係數 × x（strained SiGe on Si，x 為 Ge fraction）', SRC.cresslerEg),
  evRatio: c(1.0, '–', 'ΔEv／ΔEg（Cressler 建議模擬時全放在 valence band）', SRC.cresslerEg),
  // minority mobility
  munMin0: c(232, 'cm²/V·s', 'p 區少數 electron mobility：232 + 1180/[1+(Na/8e16)^0.9]', SRC.taurMin),
  munMin1: c(1180, 'cm²/V·s', '同上', SRC.taurMin),
  munMinN: c(8e16, 'cm⁻³', '同上', SRC.taurMin),
  munMinA: c(0.9, '–', '同上', SRC.taurMin),
  mupMin0: c(130, 'cm²/V·s', 'n 區少數 hole mobility：130 + 370/[1+(Nd/8e17)^1.25]', SRC.taurMin),
  mupMin1: c(370, 'cm²/V·s', '同上', SRC.taurMin),
  mupMinN: c(8e17, 'cm⁻³', '同上', SRC.taurMin),
  mupMinA: c(1.25, '–', '同上', SRC.taurMin),
  // majority mobility
  munMaj0: c(88, 'cm²/V·s', 'n 區多數 electron mobility：88 + 1252/[1+(N/1.26e17)^0.88]', SRC.arora),
  munMaj1: c(1252, 'cm²/V·s', '同上', SRC.arora),
  munMajN: c(1.26e17, 'cm⁻³', '同上', SRC.arora),
  mupMaj0: c(54.3, 'cm²/V·s', 'p 區多數 hole mobility：54.3 + 407/[1+(N/2.35e17)^0.88]', SRC.arora),
  mupMaj1: c(407, 'cm²/V·s', '同上', SRC.arora),
  mupMajN: c(2.35e17, 'cm⁻³', '同上', SRC.arora),
  majA: c(0.88, '–', '同上', SRC.arora),
  // BGN
  bgnN: c(18.7e-3, 'eV', 'n 型 BGN：18.7 meV × ln(Nd/7e17)，Nd > 7e17', SRC.taurBgn),
  bgnNref: c(7e17, 'cm⁻³', '同上', SRC.taurBgn),
  bgnP: c(9e-3, 'eV', 'p 型 BGN：9 meV × [F+√(F²+0.5)]，F = ln(Na/1e17)，Na > 1e17', SRC.taurBgn),
  bgnPref: c(1e17, 'cm⁻³', '同上', SRC.taurBgn),
  bgnSplit: c(0.5, '–', 'BGN 分配到 conduction band 的比例', SRC.assume),
  // recombination
  tau: c(1e-7, 's', 'SRH lifetime（τn = τp，trap 在 midgap）', SRC.assume),
  Cn: c(2.8e-31, 'cm⁶/s', 'Auger 係數（electron）', SRC.auger),
  Cp: c(0.99e-31, 'cm⁶/s', 'Auger 係數（hole）', SRC.auger),
  // high field
  vsatN: c(1.1e7, 'cm/s', 'Electron saturation velocity（選項）', SRC.ct),
  betaN: c(2, '–', 'Caughey–Thomas 指數（electron）', SRC.ct),
  vsatP: c(9.5e6, 'cm/s', 'Hole saturation velocity（選項）', SRC.ct),
  betaP: c(1, '–', 'Caughey–Thomas 指數（hole）', SRC.ct),
  // Ge options
  Kn: c(-5, '–', 'Ge 對 μn 的修正 1+Kn·x（選項）', SRC.cresslerMob),
  Kp: c(5, '–', 'Ge 對 μp 的修正 1+Kp·x（選項）', SRC.cresslerMob),
  dosC: c(2, '–', 'Ge 對 Nc 的修正 1/(1+a·x)（選項）', SRC.assume),
  dosV: c(8, '–', 'Ge 對 Nv 的修正 1/(1+a·x)（選項）', SRC.assume),
  // stability
  hcB: c(0.384, 'nm', 'Burgers vector', SRC.cresslerHc),
  hcCosL: c(0.5, '–', 'cos λ', SRC.cresslerHc),
  hcCosP: c(0.82, '–', 'cos φ', SRC.cresslerHc),
  hcNu: c(0.36, '–', 'Poisson ratio（書中 p.54 所列值）', SRC.cresslerHc),
  hcMis: c(0.042, '–', 'Ge 對 Si 的 lattice 失配', SRC.cresslerHc),
  area: c(1e-8, 'cm²', '元件面積（1 µm²）', '題目設定'),
};

export const q = COEF.q.value;
export const Vt = COEF.kB.value * COEF.T.value; // V
export const ni0 = Math.sqrt(COEF.Nc.value * COEF.Nv.value) * Math.exp(-COEF.EgSi.value / (2 * Vt));
export const AREA = COEF.area.value;
const egT = (T: number) => (COEF.egA.value * T * T) / (T + COEF.egB.value);
/** Si 本徵濃度（cm⁻³）；T = 300 K 時等於 ni0 */
export const niAt = (T: number) => {
  const r = T / 300, eg = COEF.EgSi.value - (egT(T) - egT(300));
  return Math.sqrt(COEF.Nc.value * COEF.Nv.value) * r ** COEF.dosT.value * Math.exp(-eg / (2 * COEF.kB.value * T));
};
/** v_sat(T)/v_sat(300 K) */
export const vsatScale = (T: number) => (1 + COEF.vsA.value * Math.exp(300 / COEF.vsT.value)) / (1 + COEF.vsA.value * Math.exp(T / COEF.vsT.value));
