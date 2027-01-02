import { IHP_NOTE, IHP_ROWS, IHP_SPEC } from './ihp';

export type Row = [string, string, '文獻' | '讀圖換算' | '推估', string];
/** 業界參考 preset 的出處：note 顯示在參數面板，rows 與 spec 顯示在頁尾 */
export interface FoundrySource { title: string; label: string; note: string; rows: Row[]; spec: [string, string, string][] }
const GF9 = 'D. Davidović et al., “Tunneling, Current Gain, and Transconductance in Silicon-Germanium Heterojunction Bipolar Transistors Operating at Millikelvin Temperatures”（osti.gov/servlets/purl/1535766）';
const KAM = 'M. H. Kamrani, “Semi-classical simulation of state-of-the-art toward-terahertz silicon-germanium heterojunction bipolar transistors”, RWTH Aachen 博士論文（2017）';
const RIV1 = 'H. Rücker & B. Heinemann, “SiGe HBT Technology”, River Publishers 專書第 1 章';
const common: Row[] = [
  ['Emitter 厚度', '100 nm', '推估', '沿用 IHP 預設的等效厚度，文獻未給；直接影響 I_B 與 β。'],
  ['thermal resistance R_th', '3200 K/W（self-heating 預設關閉）', '推估', '沿用 IHP SG13G2 的文獻值，不是這個元件的 thermal resistance。'],
  ['Velocity saturation', '開啟', '推估', '高電流密度元件必須考慮；模型不含 velocity overshoot。'],
];
export const SOURCES: Record<'IHP' | 'GF' | 'IFX', FoundrySource> = {
  IHP: { title: 'IHP 預設元件', label: '先進 SiGe HBT', note: IHP_NOTE, rows: IHP_ROWS, spec: IHP_SPEC },
  GF: {
    title: 'GlobalFoundries 9HP', label: 'GlobalFoundries 9HP',
    note: '△ Profile 取自論文中依 9HP 量測校正的 TCAD 結構圖，再換算成矩形等效。這不是 GlobalFoundries 公布的製程 profile。',
    rows: [
      ['Base width', '13 nm', '讀圖換算', `As 與 B 曲線的兩個交點相距約 13.2 nm。${GF9}, Fig. 4(c)`],
      ['Base doping', '3.6e19 cm⁻³', '讀圖換算', `圖中 B 峰值約 8e19（內文寫 1e20），扣除 As 後的淨劑量約 4.7e13 cm⁻²，攤平在 13 nm。${GF9}, Fig. 4(c)`],
      ['Ge profile', '5.5% → 26%，邊緣 5 nm', '讀圖換算', `圖中為三角形：E-B 交界約 5%，C-B 交界前約 1 nm 達峰值 26%（內文寫 27%）。兩側邊緣原為約 3 與 7 nm，本 App 只能用同一寬度。${GF9}, Fig. 4(c)`],
      ['Collector（低 doping 段）', '1.9e18 cm⁻³、25 nm', '讀圖換算', `圖中由約 1.3e18 緩升到 2.7e18，取這 25 nm 的平均。${GF9}, Fig. 4(c)`],
      ['Subcollector', '4e18 cm⁻³、30 nm', '讀圖換算', `圖只畫到交界後約 57 nm（約 5.5e18），取後段平均；更深處的 heavy doping 未納入。${GF9}, Fig. 4(c)`],
      ['Emitter doping', '3.9e19 cm⁻³', '推估', 'As 由 1e21 降到交界的 1.2e19；取交界往內 5 nm 的讀值當單一等效值，會影響 β 與 E-B capacitance。'],
      ...common,
    ],
    spec: [
      ['9HP f_T／f_max', '300／360 GHz', `${GF9}, 第 3 頁`],
      ['9HP f_T／f_max（另一寫法）', '310／370 GHz', 'CMC Microsystems, GlobalFoundries 90 nm BiCMOS SiGe 9HP 頁面（2027-01-01 讀取）'],
      ['9HP BV_CEO', '1.7 V', `${GF9}, 第 3 頁`],
      ['量測元件 emitter 寬度', '100 nm', `${GF9}, 第 3 頁`],
    ],
  },
  IFX: {
    title: 'Infineon DOTFIVE 元件', label: 'Infineon DOTFIVE',
    note: '△ Profile 取自博士論文中 Infineon 開發階段元件的 SIMS 圖，再換算成矩形等效。這不是量產製程 B11HFC 的 profile，B11HFC 的 profile 沒有公開。',
    rows: [
      ['Base width', '18 nm', '讀圖換算', `圖中標示的兩個交界相距約 18 nm（橫軸原標 um，依尺度判斷應為 nm）。${KAM}, Fig. 2.5`],
      ['Base doping', '3e19 cm⁻³', '讀圖換算', `B 峰值約 6.6e19，劑量約 5.5e13 cm⁻²，攤平在 18 nm。${KAM}, Fig. 2.5`],
      ['Ge profile', '22% → 23%，邊緣 10 nm，起點在 E-B 交界後 7 nm', '讀圖換算', `圖中為鐘形：峰值約 24.5%，E-B 交界約 7%、C-B 交界約 22%。作者另說明 Ge 曾微調數個百分點以符合量測 I_C。${KAM}, Fig. 2.5`],
      ['Collector（低 doping 段）', '2.3e18 cm⁻³、47 nm', '讀圖換算', `圖中的平台值與長度。${KAM}, Fig. 2.5`],
      ['Subcollector', '4.8e18 cm⁻³、92 nm', '讀圖換算', `平台後緩升到圖邊界的約 8.6e18，取平均。${KAM}, Fig. 2.5`],
      ['Emitter doping', '1.3e19 cm⁻³', '推估', 'As 由 2e20 降到交界的約 1.3e18；取交界往內 5 nm 的讀值當單一等效值，會影響 β 與 E-B capacitance。'],
      ...common,
    ],
    spec: [
      ['DOTFIVE 元件 f_T／f_max', '240／380 GHz', `${RIV1}, Table 1.2（Infineon 欄，引自 Chevalier et al. 2011）。尺寸與論文元件相近（0.13 × 2.7 µm²），但未能確認是同一批`],
      ['DOTFIVE 元件 BV_CEO', '1.5 V', `${RIV1}, Table 1.2（同上）`],
      ['DOTFIVE 元件 peak f_T 的 I_C', '10 mA/µm²', `${RIV1}, Table 1.2（同上）`],
      ['量產 B11HFC f_T／f_max', '250／400 GHz', 'Infineon, SERENA Winter School 簡報「Silicon technology trends」（2020-01）第 25 頁'],
      ['量產 B11HFC f_T／f_max（另一寫法）', '250／435 GHz', '“A 110-170 GHz transceiver in 130 nm SiGe BiCMOS technology for FMCW applications”（Chalmers 506914）第 3 頁'],
    ],
  },
};
/** 沒有加入 preset 的公司：[公司與製程, f_T／f_max, BV_CEO, 沒加入的原因, 來源] */
export const NOT_ADDED: [string, string, string, string, string][] = [
  ['STMicroelectronics BiCMOS055', '326／376 GHz', '1.5 V', '有 SIMS 與 TCAD 校正研究，但可讀到的公開文件沒有 profile 數值；相關論文全文未能取得。', 'P. Chevalier, EuMIC 2015 workshop 簡報第 25 頁；T. Rosenbaum, AK Bipolar 2016 簡報第 5–10 頁'],
  ['Tower SBC18H3', '240／270 GHz', '1.6 V', '找不到公開的垂直 profile。', 'TowerJazz, CERN 簡報（2013-03）第 8 頁'],
  ['Tower SBC18H5', '325／450 GHz', '未找到', '論文只給模擬的 f_T 曲線，沒有 profile 圖。', 'Tower 官網 Terabit Platform 頁（2027-01-01 讀取）；M. Schröter et al., BCICTS 2022, Fig. 7'],
  ['NXP QUBiC4Xi', '180／200 GHz', '典型 1.5 V', '找不到公開的垂直 profile。', 'Chalmers 碩士論文 203236, Table 3（引自 NXP QUBiC4 Design Platform Manual）'],
  ['TSMC 0.18 µm SiGe BiCMOS', '120／130 GHz', '未找到', '只找到電路論文附帶的規格，沒有 profile，也沒有較新的 SiGe HBT 製程資料。', 'P.-C. Huang et al., “A Compact 35-65 GHz Up-Conversion Mixer…”（臺大與 TSMC）製程段落'],
];
