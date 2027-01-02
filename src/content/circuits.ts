/** 電路分頁的白話說明；數字一律由計算產生，不寫在這裡 */
import type { Kind } from '../circuit/limits';
/** [這是什麼, 由哪個元件參數決定, TCAD 能調什麼] */
export type Gloss = [string, string, string];
export interface CktText { name: string; use: string; how: string; analogy: string; limit: string; gloss: Record<string, Gloss> }
const PW: Gloss = ['從電源吸收的直流功率。', 'I_C 與電源電壓', '提高同一 I_C 下的 g_m 與 f_T，就能用較小電流達到相同性能'];
export const CKT: Record<Kind, CktText> = {
  lna: { name: 'Cascode LNA', use: '接收機第一級：把天線收到的微弱訊號放大，同時盡量不加入 noise。',
    how: 'Q1（CE）把電壓變成電流，Q2（CB）把電流送到輸出。Q2 的 emitter 看起來是很小的 resistance（約 1/g_m），所以 Q1 的 collector 幾乎不擺動，C_μ 不會被放大，也不易把輸出 feedback 到輸入。',
    analogy: '流體：r_b 與 capacitance 像細水管填水槽。水管越細（r_b 大）、水槽越大（C_π、C_μ 大），水位越跟不上訊號變化。', limit: '類比不成立處：水管不會產生 noise，但 r_b 的 thermal noise 會直接加在輸入端，這正是 NF 變差的原因之一。',
    gloss: { nf: ['整級讓 SNR 變差的程度，0 dB 為完全不加 noise。', 'r_b、r_e、I_C 與 f_T，以及 matching 的 Q', '提高 base doping 或縮窄 emitter 以降低 r_b；縮短 base 與減少 capacitance 以提高 f_T'], gain: ['輸出功率與輸入功率之比（|S21|）。', 'f_max，也就是 f_T、r_b 與 C_μ', '降低 C_μ（collector doping、parasitic 面積）與 r_b'], nfmin: ['Cascode 在最佳 source impedance 下能達到的最低 NF，不含 matching 損耗。', 'r_b、r_e、C_π + C_μ、g_m', '與 NF 相同；這是元件給電路的下限'], bw: ['Gain 下降 3 dB 內的頻率寬度。', '輸入與輸出 impedance 離 50 Ω 有多遠', '元件 impedance 越接近 50 Ω，bandwidth 越寬；gain 提高時 bandwidth 常會變窄'], power: PW } },
  diff: { name: 'Differential pair／CML', use: '高速數位與類比的基本單元：比較兩個輸入，把 tail current 導向其中一側。',
    how: '兩個 HBT 分享固定的 tail current。輸入差只要約 4 V_T，電流就幾乎全部切到一側，所以 swing 很小也能工作。',
    analogy: '流體：總流量固定的水管接到蹺蹺板，哪一側低就流向哪一側。', limit: '類比不成立處：蹺蹺板是線性的，電流切換卻是 tanh 曲線；r_e 會把曲線拉緩。',
    gloss: { bw: ['Gain 下降 3 dB 的頻率。', 'r_b·(C_π + Miller 後的 C_μ) 與 R_L·C_L', '降低 C_μ、C_π、r_b'], gain: ['Small-signal differential voltage gain，約 g_m·R_L。', 'g_m（I_C）與 r_e', '降低 emitter contact resistance；避免進入 high injection 使 g_m 下降'], gbw: ['Gain 與 bandwidth 的乘積，代表整體速度。', 'f_T 與 C_μ', '提高 f_T、降低 C_μ'], swing: ['單端輸出 swing，等於 I_tail·R_L。', 'Bias 電流', '提高 Kirk effect 起始電流密度，讓同面積能承受更大電流'], power: PW } },
  vco: { name: 'Cross-coupled LC VCO', use: '產生載波。Cross-coupled pair 提供 negative resistance，抵銷 LC tank 的損耗。',
    how: '兩個 HBT 互相驅動，differential 端看進去是 negative conductance。Negative conductance 大於 tank 損耗時，noise 會被放大成穩定 oscillation；頻率由 L 與總 capacitance 決定。',
    analogy: '盪鞦韆：tank 是鞦韆，損耗是摩擦，cross-coupled pair 是每次在正確時機推一把的人。', limit: '類比不成立處：振幅增大後電晶體會進入非線性而自動限幅。這裡只做線性起振分析，沒有算 steady state 波形。',
    gloss: { margin: ['Negative conductance 是 tank 損耗的幾倍；大於 1 才會起振，常取 2 以上。', 'g_m、r_b、C_π 與 tank 的 Q', '降低 r_b 與 C_π，讓高頻仍有足夠 negative resistance'], fosc: ['固定 tank L、C 時的 oscillation frequency；元件 capacitance 越小，頻率越高，可調範圍也越大。', 'C_π 與 C_μ', '降低 parasitic capacitance，讓 tank 有更多 capacitance 留給 varactor'], pn: ['載波旁 1 Hz 內的 noise 相對於載波的大小，越負越好。', '振幅、tank Q 與 noise factor（輸入值）', 'Leeson 式不含元件 1/f noise；TCAD 可評估的是 r_b 與可承受的振幅'], power: PW } },
  pa: { name: 'Power amplifier', use: '發射機最後一級：把足夠的功率送到天線。',
    how: '輸出功率受限於電壓 swing 乘以電流 swing。電壓上限是 breakdown，電流上限是 Kirk effect，兩者的矩形就是 load line 能用的範圍。',
    analogy: '水力：功率 = 水壓 × 流量。管壁強度限制水壓（breakdown），管徑限制流量（Kirk effect）。', limit: '類比不成立處：電晶體的「管壁強度」會隨 base 端 impedance 改變，BV_CEO 只是 base 開路時的最壞情況。',
    gloss: { pout: ['Class A load line 的最大不失真輸出功率。', 'BV_CEO、Kirk effect 起始電流、r_e 與 r_c', '提高 collector doping 可延後 Kirk effect，但會降低 breakdown；這是最主要的取捨'], gain: ['Small-signal 可得的 power gain：K ≥ 1 時為 MAG，否則為 MSG。', 'f_max', '降低 r_b 與 C_μ'], pae: ['扣掉輸入功率後的效率。', 'Knee voltage 相對於 BV_CEO 的比例，以及 gain', '降低 r_c 與 r_e，減少 knee voltage'] } },
  tia: { name: 'Transimpedance amplifier（CPO 接收端）', use: '光接收端第一級：把 photodetector 的微弱電流變成電壓。',
    how: 'R_F 從輸出接回輸入，讓輸入看起來像低 impedance，因此 photodetector capacitance 不會拖慢太多。R_F 大則 noise 低但 bandwidth 窄。這裡是單級簡化電路；實際高速 TIA 會用多級並加 emitter follower。',
    analogy: '水槽：photodetector capacitance 是水槽，R_F 是排水管。放大器像幫忙抽水的泵浦，讓水位幾乎不變、反應更快。', limit: '類比不成立處：泵浦本身有 delay（f_T 有限），抽得太急會 oscillate，對應到頻率響應的 peaking。',
    gloss: { bw: ['Transimpedance 下降 3 dB 的頻率。', 'R_F、C_PD、C_π、C_μ 與 g_m·R_L', '降低 C_π 與 C_μ，提高 g_m'], inoise: ['把輸出 noise 換算回輸入的平均電流密度（積分到 3 倍 bandwidth 再除以 √BW），決定能偵測多弱的光。', 'R_F、I_B 的 shot noise、r_b 與 C_PD + C_π', '提高 β（降低 I_B）、降低 r_b 與 capacitance'], zt: ['每單位輸入電流產生的輸出電壓。', 'R_F 與放大器 gain', '提高 g_m 與降低 r_e，讓它更接近 R_F'], power: PW } },
  drv: { name: 'Modulator driver（CPO 發送端）', use: '光發送端：把資料放大成足以驅動光 modulator 的電壓。',
    how: 'Q1、Q2 切換電流，Q3、Q4 以 cascode 承受大部分電壓。Swing 需求決定 tail current，因此也決定元件大小與 power consumption。',
    analogy: '水力：要在固定時間內把 modulator 這個水槽灌到指定水位，水位越高、水槽越大，需要的流量越大。', limit: '類比不成立處：水槽可以慢慢加壓，但電晶體的 V_CE 峰值一旦超過 breakdown 就會出問題。',
    gloss: { bw: ['Driver 含 modulator capacitance 的 −3 dB bandwidth。', '輸入端 r_b·C_π，以及輸出端 R·(C_M + C_μ)', '降低 r_b、C_π 與 C_μ'], vpp: ['Differential 輸出 peak-to-peak 電壓。', 'Tail current 與 load resistance', '提高可用電流密度，讓元件小一點就能給足電流'], bvm: ['輸入的 BV_CEO 除以輸出電晶體的 V_CE 峰值；小於 1 表示超過。', 'BV_CEO 與 swing', '降低 collector doping 可提高 breakdown，但 Kirk effect 會提早'], pj: ['每傳一個 bit 消耗的能量；CPO 最在意的指標之一。', 'Tail current、電源電壓與資料率', '讓元件在較低電流密度就有足夠 f_T'], power: PW } },
};
export const DEV_GLOSS: [string, string, string, string][] = [
  ['r_b', '訊號進入 base 必須先通過的 resistance。', '越小越好', 'Base doping、emitter 寬度（intrinsic）；link 與 contact（extrinsic）'],
  ['C_π', 'Base–emitter capacitance：depletion 部分加上 base 內 stored charge。', '越小越好', 'E-B doping 決定 depletion 部分；base width 與 Ge 漸變決定 stored charge'],
  ['C_μ', 'Base–collector capacitance，會把輸出 feedback 到輸入。', '越小越好', 'Collector doping 與厚度；extrinsic base 面積'],
  ['τ_F', 'Carrier 穿過元件的總時間。', '越小越好', 'Base width、Ge 漸變、collector 厚度'],
  ['f_T', 'Current gain 降到 1 的頻率。', '越大越好', 'g_m/(C_π + C_μ) 與 r_e、r_c'],
  ['f_max', 'Power gain 降到 1 的頻率；高頻放大器看這個比 f_T 更準。', '越大越好', 'f_T、r_b 與 C_μ'],
  ['β', 'Collector 電流與 base 電流之比。', '通常越大越好，但夠用之後幫助有限', 'Ge 含量、base doping、emitter'],
];
export const SCOPE = '這是概念與趨勢工具，不含 layout、transmission line、EM coupling、self-heating、large-signal 與製程變異，不能用於 tape-out，也不能預測實際 IHP 電路表現。';
export const NOISE_NOTE = 'Noise 只含 r_b、r_e 的 thermal noise 與 I_B、I_C 的 shot noise，未考慮 base 與 collector noise 的高頻相關性（noise delay time），因此高頻 NF_min 會偏高。';
