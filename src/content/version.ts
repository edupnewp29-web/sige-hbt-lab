/** 版次的唯一來源；新版加在最前面，並同步 package.json 的 version（tests/version.test.ts 會檢查） */
export const RELEASES: { v: string; date: string; notes: string }[] = [
  { v: '1.19.0', date: '2027-01-02', notes: '比較頁重做：先選 Device body 或 Parameter & model，再到獨立畫面勾選要比的項目，最多 6 項並列，並可指定倍率的基準；原本的細項收在「更多比較」。左側改為 Device body、Bias、Parameter 三顆按鈕，各自開啟獨立視窗，手機上排在最上方。' },
  { v: '1.18.0', date: '2027-01-02', notes: '介面整理：元件結構集中到獨立的 Device body 設定畫面，由 Doping profile 圖的「設定」按鈕開啟，分 Subcollector、Collector、Base、Emitter，各有 Geometry 與 Content；新增 Emitter 與 Subcollector 厚度。選元件與「我的設計」也移到這裡。左側只留 Bias condition 與 Parameter 兩組。修正手機頁尾「係數與來源」被底部分頁列擋住。介面與內容的專有名詞一律改用英文。' },
  { v: '1.17.0', date: '2027-01-01', notes: '有新版時會跳出提示：開啟網頁、切回前景，以及開著時每 15 分鐘檢查一次。可選「立即更新」或「稍後」，不會自動重新整理；更新後保留目前的元件參數、bias、圖表與電路設定。離線時與單檔離線版不檢查。' },
  { v: '1.16.0', date: '2027-01-01', notes: '每張圖都可以單獨「重設」：只恢復該圖的分頁、圖例、疊圖、表格檢視與專屬選項，不影響元件、bias、對照元件與其他圖。頁首的「重設」改名為「全部重設」。觸控時放開手指後游標線會留著，點圖外或在原處再點一次即可收起；數值框改放在不擋住手指的位置。' },
  { v: '1.15.0', date: '2027-01-01', notes: '修正 Doping 圖在 junction 斷開或斜降：先前把求解器在 junction 格點的兩側平均值也畫出來，現在照設定的 profile 畫垂直陡變，對照元件也相同。只影響顯示，計算結果不變。圖下註明矩形等效與 Ge 延伸進 collector 的長度，CSV 註明 junction 格點為平均值。圖內標籤加底色，iPad 橫向的探索頁加高。' },
  { v: '1.14.0', date: '2027-01-01', notes: '比較對象可自由選擇：「比較」頁可分別選目前元件與對照元件（IHP、GlobalFoundries、Infineon、A、B、C、同結構 Si BJT、self-heating 關閉或你自己的設計），探索頁的虛線共用同一個選擇。新增「我的設計」：把參數命名儲存，可改名、更新、刪除，只存在這個瀏覽器。厚度不同的元件以 E-B junction 對齊。修正區域名稱被格線穿過，以及 Infineon 元件的 delay 分區：v1.13.0 把大部分 base delay 誤算到 emitter 與 collector（總 delay 與 f_T 不受影響）。' },
  { v: '1.13.0', date: '2027-01-01', notes: '「參數」新增兩個業界元件：GlobalFoundries 9HP 與 Infineon DOTFIVE，profile 由公開論文的圖換算，逐項標明來源與推估。頁尾列出 STMicroelectronics、Tower、NXP、TSMC 的公開規格，以及沒有做成預設元件的原因。' },
  { v: '1.12.0', date: '2027-01-01', notes: '每張主圖新增「選擇項目」：可把其他分頁的任意項目疊進同一張圖，例如 band diagram 加上 carrier 濃度、electric field 或 Ge。單位不同的畫在右軸，選擇會保留。' },
  { v: '1.11.0', date: '2027-01-01', notes: 'AC 新增 f_max 對 I_C：分「含 parasitic 假設」與「只含 intrinsic r_b 與 C_μ」兩條，parasitic 值列在圖下。Ge profile 疊進 Doping 圖，以右軸標示 %。Band diagram 疊上 0 V thermal equilibrium energy band。點圖例可選擇要顯示的項目，選擇會保留。立體圖改放在 AC 的「3D delay」分頁。' },
  { v: '1.10.0', date: '2027-01-01', notes: '探索頁主版面改為四張圖：Doping profile、Band diagram、DC、AC，並列顯示。立體圖移出主版面，只保留在教學與提問頁；比較頁改為整頁表格。「τ_EC 分解」圖下方會指出目前最慢的一段與改善方向。' },
  { v: '1.9.0', date: '2027-01-01', notes: '3D 圖改為顯示「electron 在哪裡花掉最多時間」：各區依 delay 著色，標出時間與占比，並指出最慢的一段與改善方向；粒子預設關閉。比較頁新增 delay 對照表。修正高電流時 C-B depletion region 畫得過窄。' },
  { v: '1.8.0', date: '2026-12-30', notes: '「理論基礎」新增詳細的數值方法：mesh、離散、求解、收斂條件、失敗處理與實測精度。' },
  { v: '1.7.0', date: '2026-12-30', notes: '新增「理論基礎」分頁：說明模擬使用的方程式、原理、假設、驗證方式，並逐項列出出處與核對程度。' },
  { v: '1.6.0', date: '2026-12-25', notes: '新增「電路」分頁：cascode LNA、differential pair、LC VCO、power amplifier，以及 CPO 用的 TIA 與 modulator driver。每個電路附電路圖、「目前最大的限制」排序與 base doping 取捨；元件可用本 App 的 1D solver 或 IHP SG13G2 官方 model。Velocity saturation 改為預設開啟，並新增 f_T 的三種比法。' },
  { v: '1.5.0', date: '2026-12-25', notes: '新增 self-heating：以單一 thermal resistance 把功率與 junction temperature 耦合求解，可看到 T_j、固定 V_BE 的 thermal runaway 與固定 I_B 的負斜率。固定 I_B 的 output curve 改用較可靠的求根法，達不到目標 I_B 時標為未收斂。' },
  { v: '1.4.0', date: '2026-12-25', notes: '新增全螢幕：上方按鈕切換整頁，立體圖、圖表與教學等面板可各自「放大」，按 Esc 還原。手機可按「全螢幕」或加入主畫面，隱藏網址列。' },
  { v: '1.3.0', date: '2026-12-25', notes: '預設元件改為 IHP 先進 SiGe HBT（由發表的 SIMS profile 換算，附來源與推估表）；新增 Collector 厚度、Subcollector doping 滑桿。修正 velocity saturation：不再把 abrupt junction 的 BGN 跳階當成 electric field。' },
  { v: '1.2.0', date: '2026-12-25', notes: '頁面與 CSV 顯示版次，頁尾新增版本紀錄。' },
  { v: '1.1.0', date: '2026-12-25', notes: 'Ge 上限由 25% 放寬到 40%，超過 25% 標示為 extrapolation 範圍；3D 的 Ge 色階改到 40% 才最深。' },
  { v: '1.0.0', date: '2026-12-25', notes: '首次發布：1D 求解器、3D、比較、教學、我的提問、驗證。' },
];
export const VERSION = RELEASES[0].v, VERSION_DATE = RELEASES[0].date;
