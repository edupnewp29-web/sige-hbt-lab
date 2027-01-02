/** IHP 預設元件：公開規格、剖面換算與推估值（頁尾表格與 README 的依據） */
export const IHP_REF = {
  mpw: 'IHP, MPW Schedule and Price List（ihp-microelectronics.com，2026-12-25 讀取）',
  fsic: 'IHP, FSiC 2024 簡報「Update on IHP open PDK initiative」製程表',
  book: 'H. Rücker & B. Heinemann (IHP), “SiGe HBT Technology”, River Publishers 專書第 1 章，Fig. 1.17–1.19',
  sst: 'H. Rücker & B. Heinemann (IHP), Semicond. Sci. Technol. 33, 114003 (2018), Table 1',
} as const;
export const IHP_NOTE = '△ 最新製程 SG13G3Cu 的垂直 profile 沒有公開。這裡用 IHP 發表的先進 HBT 實測 SIMS profile 換算成矩形等效，不是 SG13G3Cu 的實際 profile。';
/** [項目, 本 App 採用值, 性質, 說明與來源] */
export const IHP_ROWS: [string, string, '文獻' | '讀圖換算' | '推估', string][] = [
  ['Base width', '9 nm', '讀圖換算', `B 與 As 的交界間距約 10.5 nm，乘上文中「小窗口薄 14%」。${IHP_REF.book}`],
  ['Base doping', '6.4e19 cm⁻³', '讀圖換算', `B 峰值約 1.5e20、近似 Gaussian，劑量約 6.8e13 cm⁻²；薄 14% 後攤平在 9 nm。${IHP_REF.book}`],
  ['Ge profile', '22% → 28%，邊緣 4 nm', '讀圖換算', `峰值 28% 為文中明列；其餘由 SIMS 圖讀取。${IHP_REF.book}`],
  ['Collector（低 doping 段）', '1e18 cm⁻³、16 nm', '讀圖換算', `As 在深度約 25–41 nm 低於約 1e18（接近 SIMS 圖下限，實際可能更低）。${IHP_REF.book}`],
  ['Subcollector', '1.3e19 cm⁻³、80 nm', '讀圖換算', `As 在約 45–95 nm 的平台值；更深處升到 1e20 未納入。${IHP_REF.book}`],
  ['Emitter doping', '2e19 cm⁻³', '推估', 'As 由表面 2.5e20 快速降到 junction 附近約 6e18；取單一等效值，會影響 β 與 E-B capacitance。'],
  ['Emitter 厚度', '100 nm', '推估', '含 poly-Si emitter 的等效厚度，文獻未給；直接影響 I_B 與 β。'],
  ['thermal resistance R_th', '3200 K/W（self-heating 預設關閉）', '文獻', 'IHP SG13G2 的 R_th,0；該表未列元件尺寸，本 App 直接用於 1 µm²，屬近似。M. Müller et al., IEEE Trans. Electron Devices 69, 4064 (2022), Table I'],
  ['Velocity saturation', '開啟', '推估', '高電流密度元件必須考慮；模型不含 velocity overshoot。'],
];
/** 電路分頁：SG13G2 與 SG13G3Cu 的公開規格。SG13G2 有兩種寫法，兩者並列 */
export const SG_SPEC: [string, string, string][] = [
  ['SG13G2 f_T／f_max', '350／450 GHz', 'IHP, MPW Schedule and Price List（2026-12-25 讀取）；K. Herman, IEEE CASS 簡報「Integrated circuits design using open source EDA tools and open source PDK’s」第 4 頁'],
  ['SG13G2 f_T／f_max', '300／500 GHz', 'IHP, SG13G2 open source Process Specification Rev. 1.2，PDF 第 4 頁內文'],
  ['npn13G2 f_T／f_max（規格表）', '典型 350／450、最低 300／400 GHz', '同一份規格書，PDF 第 20 頁'],
  ['npn13G2 BV_CEO', '典型 1.6、最低 1.4 V', '同一份規格書，PDF 第 20 頁'],
  ['SG13G3Cu f_T／f_max', '470／650 GHz', IHP_REF.mpw],
  ['SG13G3Cu BV_CEO', '1.5 V', IHP_REF.fsic],
  ['SG13G3Cu emitter width', '110 nm', IHP_REF.fsic],
];
/** 公開規格對照；null 表示本 App 無法計算 */
export const IHP_SPEC: [string, string, string][] = [
  ['SG13G3Cu f_T／f_max', '470／650 GHz', IHP_REF.mpw],
  ['SG13G3Cu BV_CEO', '1.5 V', IHP_REF.fsic],
  ['SG13G3Cu emitter 寬度', '110 nm', IHP_REF.fsic],
  ['先進 HBT 的 1D BTE 模擬 peak f_T', '約 650 GHz（約 20 mA/µm²，讀圖）', IHP_REF.book],
  ['先進 HBT 的 intrinsic R_B,sheet', '2.5–2.9 kΩ/□', IHP_REF.sst],
];
