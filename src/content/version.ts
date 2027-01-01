/** 版次的唯一來源；新版加在最前面，並同步 package.json 的 version（tests/version.test.ts 會檢查） */
export const RELEASES: { v: string; date: string; notes: string }[] = [
  { v: '1.16.0', date: '2027-01-01', notes: '每張圖都可以單獨「重設」：只恢復該圖的分頁、圖例、疊圖、表格檢視與專屬選項，不影響元件、偏壓、對照元件與其他圖。頁首的「重設」改名為「全部重設」。觸控時放開手指後游標線會留著，點圖外或在原處再點一次即可收起；數值框改放在不擋住手指的位置。' },
  { v: '1.15.0', date: '2027-01-01', notes: '修正 Doping 圖在接面斷開或斜降：先前把求解器在接面格點的兩側平均值也畫出來，現在照設定的剖面畫垂直陡變，對照元件也相同。只影響顯示，計算結果不變。圖下註明矩形等效與 Ge 延伸進 collector 的長度，CSV 註明接面格點為平均值。圖內標籤加底色，iPad 橫向的探索頁加高。' },
  { v: '1.14.0', date: '2027-01-01', notes: '比較對象可自由選擇：「比較」頁可分別選目前元件與對照元件（IHP、GlobalFoundries、Infineon、A、B、C、同結構 Si BJT、自發熱關閉或你自己的設計），探索頁的虛線共用同一個選擇。新增「我的設計」：把參數命名儲存，可改名、更新、刪除，只存在這個瀏覽器。厚度不同的元件以 E-B junction 對齊。修正區域名稱被格線穿過，以及 Infineon 元件的延遲分區：v1.13.0 把大部分 base 延遲誤算到 emitter 與 collector（總延遲與 f_T 不受影響）。' },
  { v: '1.13.0', date: '2027-01-01', notes: '「參數」新增兩個業界元件：GlobalFoundries 9HP 與 Infineon DOTFIVE，剖面由公開論文的圖換算，逐項標明來源與推估。頁尾列出 STMicroelectronics、Tower、NXP、TSMC 的公開規格，以及沒有做成預設元件的原因。' },
  { v: '1.12.0', date: '2027-01-01', notes: '每張主圖新增「選擇項目」：可把其他分頁的任意項目疊進同一張圖，例如能帶圖加上載子濃度、電場或 Ge。單位不同的畫在右軸，選擇會保留。' },
  { v: '1.11.0', date: '2027-01-01', notes: 'AC 新增 f_max 對 I_C：分「含寄生假設」與「只含 intrinsic r_b 與 C_μ」兩條，寄生值列在圖下。Ge profile 疊進 Doping 圖，以右軸標示 %。能帶圖疊上 0 V 熱平衡能帶。點圖例可選擇要顯示的項目，選擇會保留。立體圖改放在 AC 的「3D 延遲」分頁。' },
  { v: '1.10.0', date: '2027-01-01', notes: '探索頁主版面改為四張圖：Doping profile、Band diagram、DC、AC，並列顯示。立體圖移出主版面，只保留在教學與提問頁；比較頁改為整頁表格。「τ_EC 分解」圖下方會指出目前最慢的一段與改善方向。' },
  { v: '1.9.0', date: '2027-01-01', notes: '3D 圖改為顯示「電子在哪裡花掉最多時間」：各區依延遲著色，標出時間與占比，並指出最慢的一段與改善方向；粒子預設關閉。比較頁新增延遲對照表。修正高電流時 C-B depletion region 畫得過窄。' },
  { v: '1.8.0', date: '2026-12-30', notes: '「理論基礎」新增詳細的數值方法：網格、離散、求解、收斂條件、失敗處理與實測精度。' },
  { v: '1.7.0', date: '2026-12-30', notes: '新增「理論基礎」分頁：說明模擬使用的方程式、原理、假設、驗證方式，並逐項列出出處與核對程度。' },
  { v: '1.6.0', date: '2026-12-25', notes: '新增「電路」分頁：cascode LNA、differential pair、LC VCO、power amplifier，以及 CPO 用的 TIA 與 modulator driver。每個電路附電路圖、「目前最大的限制」排序與 base doping 取捨；元件可用本 App 的 1D solver 或 IHP SG13G2 官方 model。Velocity saturation 改為預設開啟，並新增 f_T 的三種比法。' },
  { v: '1.5.0', date: '2026-12-25', notes: '新增自發熱：以單一熱阻把功率與接面溫度耦合求解，可看到 T_j、固定 V_BE 的熱失控與固定 I_B 的負斜率。固定 I_B 的 output curve 改用較可靠的求根法，達不到目標 I_B 時標為未收斂。' },
  { v: '1.4.0', date: '2026-12-25', notes: '新增全螢幕：上方按鈕切換整頁，立體圖、圖表與教學等面板可各自「放大」，按 Esc 還原。手機可按「全螢幕」或加入主畫面，隱藏網址列。' },
  { v: '1.3.0', date: '2026-12-25', notes: '預設元件改為 IHP 先進 SiGe HBT（由發表的 SIMS 剖面換算，附來源與推估表）；新增 Collector 厚度、Subcollector doping 滑桿。修正 velocity saturation：不再把 abrupt junction 的 BGN 跳階當成電場。' },
  { v: '1.2.0', date: '2026-12-25', notes: '頁面與 CSV 顯示版次，頁尾新增版本紀錄。' },
  { v: '1.1.0', date: '2026-12-25', notes: 'Ge 上限由 25% 放寬到 40%，超過 25% 標示為外插範圍；3D 的 Ge 色階改到 40% 才最深。' },
  { v: '1.0.0', date: '2026-12-25', notes: '首次發布：1D 求解器、3D、比較、教學、我的提問、驗證。' },
];
export const VERSION = RELEASES[0].v, VERSION_DATE = RELEASES[0].date;
