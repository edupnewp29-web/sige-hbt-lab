import { COEF } from './constants';

/** Ge fraction 的介面上限；超過 GE_TRUST 屬外插範圍，介面會標示「只看趨勢」（兩者皆為本專案設定，非物理極限） */
export const GE_MAX = 0.4, GE_TRUST = 0.25;
export type GeShape = 'box' | 'triangular' | 'trapezoidal' | 'retrograde' | 'none';
/** base 的 boron 剖面：log = 由 NbE 到 NbC 的 log-linear（含 uniform）；其餘由 peak、位置、FWHM 決定 */
export type NbShape = 'log' | 'gauss' | 'tri' | 'trap';
/** nbShape 為 log 時，其餘三個欄位沒有作用，固定為這組值 */
export const NB0 = { nbShape: 'log' as NbShape, nbPk: 1e19, nbPos: 0.5, nbW: 0.5 };
/** 長度 nm、濃度 cm⁻³、Ge 為 fraction（0–GE_MAX） */
export interface DeviceParams {
  Ne: number; We: number;
  /** base doping：emitter 側與 collector 側；兩者相等即 uniform，否則 log-linear 漸變 */
  NbE: number; NbC: number; Wb: number;
  /** nbPk：peak 濃度；nbPos：peak 位置，nbW：FWHM，兩者都是占 Wb 的比例，位置由 E-B junction 起算 */
  nbShape: NbShape; nbPk: number; nbPos: number; nbW: number;
  Nc: number; Wc: number;
  Nsub: number; Wsub: number;
  geShape: GeShape;
  geE: number; geC: number;
  /** Ge 邊緣 ramp 寬度（在平台外側） */
  geRamp: number;
  /** Ge 平台起點相對 E-B junction；負值 = 伸入 emitter */
  geOffE: number;
  /** Ge 平台終點相對 C-B junction；正值 = 伸入 collector */
  geOffC: number;
  tau: number;
  bgn: boolean; vsat: boolean; geMob: boolean; geDos: boolean; geEps: boolean;
  dEg: number; evRatio: number;
  /** 自發熱：整個元件均溫，Tj = 300 K + rth·P；rth 單位 K/W */
  selfHeat: boolean; rth: number;
}
export interface Bias { vbe: number; vce: number }

/** 預設元件：IHP 先進 SiGe HBT 的實測剖面換算；逐項來源與推估見 src/content/ihp.ts */
export const PRESET_IHP: DeviceParams = {
  Ne: 2e19, We: 100, NbE: 6.4e19, NbC: 6.4e19, ...NB0, Wb: 9, Nc: 1e18, Wc: 16, Nsub: 1.3e19, Wsub: 80,
  geShape: 'trapezoidal', geE: 0.22, geC: 0.28, geRamp: 4, geOffE: 2, geOffC: 1,
  tau: COEF.tau.value, bgn: true, vsat: true, geMob: false, geDos: false, geEps: false,
  dEg: COEF.dEg.value, evRatio: COEF.evRatio.value, selfHeat: false, rth: COEF.rth.value,
};
/** GlobalFoundries 9HP：論文依量測校正的 TCAD 剖面換算；逐項來源見 src/content/foundries.ts */
export const PRESET_GF: DeviceParams = {
  ...PRESET_IHP, Ne: 3.9e19, NbE: 3.6e19, NbC: 3.6e19, Wb: 13, Nc: 1.9e18, Wc: 25, Nsub: 4e18, Wsub: 30,
  geE: 0.055, geC: 0.26, geRamp: 5, geOffE: 0, geOffC: -1,
};
/** Infineon DOTFIVE 開發階段元件：論文的 SIMS 剖面換算；逐項來源見 src/content/foundries.ts */
export const PRESET_IFX: DeviceParams = {
  ...PRESET_IHP, Ne: 1.3e19, NbE: 3e19, NbC: 3e19, Wb: 18, Nc: 2.3e18, Wc: 47, Nsub: 4.8e18, Wsub: 92,
  geE: 0.22, geC: 0.23, geRamp: 10, geOffE: 7, geOffC: 0,
};
export const PRESET_A: DeviceParams = {
  Ne: 5e19, We: 100, NbE: 5e18, NbC: 5e18, ...NB0, Wb: 40, Nc: 1e17, Wc: 300, Nsub: 1e19, Wsub: 100,
  geShape: 'trapezoidal', geE: 0.05, geC: 0.15, geRamp: 5, geOffE: 0, geOffC: 0,
  tau: COEF.tau.value, bgn: true, vsat: false, geMob: false, geDos: false, geEps: false,
  dEg: COEF.dEg.value, evRatio: COEF.evRatio.value, selfHeat: false, rth: COEF.rth.value,
};
export const PRESET_B: DeviceParams = { ...PRESET_A, geShape: 'none', geE: 0, geC: 0 };
export const PRESET_C: DeviceParams = {
  ...PRESET_B, Ne: 1e19, We: 300, NbE: 1e17, NbC: 1e17, Wb: 300, Nc: 1e16, Wc: 1000,
};
export type PresetKey = 'IHP' | 'GF' | 'IFX' | 'A' | 'B' | 'C';
/** 低電場基準：驗證、「我的提問」與教學文字中的數值都以此為條件（A、B、C 關閉 velocity saturation） */
export const BASELINES: Record<PresetKey, DeviceParams> = { IHP: PRESET_IHP, GF: PRESET_GF, IFX: PRESET_IFX, A: PRESET_A, B: PRESET_B, C: PRESET_C };
/** 介面上的 preset：velocity saturation 一律預設開啟 */
export const PRESETS: Record<PresetKey, DeviceParams> = { IHP: PRESET_IHP, GF: PRESET_GF, IFX: PRESET_IFX, A: { ...PRESET_A, vsat: true }, B: { ...PRESET_B, vsat: true }, C: { ...PRESET_C, vsat: true } };
/** velocity saturation 關閉時，電流密度達 q·v_sat·N_C 的多少比例開始警告（本專案設定） */
export const VSAT_WARN = 0.3;
export const noGe = (p: DeviceParams): DeviceParams => ({ ...p, geShape: 'none', geE: 0, geC: 0 });
/** 開啟頁面與按「重設」時的元件與偏壓 */
export const DEFAULT_PRESET: PresetKey = 'IHP';
/** 以業界文獻換算的 preset；選用時偏壓一併設為 DEFAULT_BIAS */
export const INDUSTRY = ['IHP', 'GF', 'IFX'] as const;
export const isIndustry = (k: string): k is (typeof INDUSTRY)[number] => (INDUSTRY as readonly string[]).includes(k);
export const DEFAULT_BIAS: Bias = { vbe: 0.85, vce: 1.25 };
