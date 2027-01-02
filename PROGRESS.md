# 「電路」分頁進度

全部完成（v1.6.0，尚未推送）。原始需求的順序：先修正 → 小訊號核心與驗證 → LNA → 限制排序 → Differential pair → SG13G2 資料 → VCO → PA → CPO（TIA、modulator driver）。不推送、不發布。

- [x] 先修正：velocity saturation 預設開啟與警告、f_T 三種比法、縮小 3D
- [x] 小訊號核心與驗證（`src/circuit/`：cplx、net、hbt、fromSolver、validation）
- [x] LNA 與電路分頁
- [x] 「目前最大的限制」排序、Base doping 取捨、元件 → 電路連動
- [x] Differential pair／CML
- [x] SG13G2 官方 model（ngspice 離線掃描 → JSON）
- [x] VCO
- [x] Power amplifier
- [x] CPO 用的 TIA 與 modulator driver（使用者追加；`src/circuit/cpo.ts`）
- [x] 全部測試、build、瀏覽器檢查、README

## 決定與理由

- A、B、C 的測試數值以 velocity saturation 關閉為條件，保留為 `BASELINES`；介面 preset 用 `PRESETS`（全部開啟）。沒有修改任何既有測試。
- C_π、C_μ 由 base 端 hole 電荷對 V_BE、V_CE 的小擾動取得。solver 頁的 f_T 固定 V_CB，不含 C_μ 項，因此比電路分頁略高（IHP 預設 420 對 383 GHz）。
- Extrinsic C_BE、C_BC 接在 r_bx 與 r_bi 之間。若直接跨在外部端點，Mason's U 對它不敏感，會高估 f_max。
- 電路分頁一律 300 K，不含自發熱。
- SG13G2：`tools/sg13g2/gen.py` 重現。先重跑 PDK 內附的 DC、AC 測試，與官方參考輸出最大差 0.08%。Model 為 VBIC（Rev. 1.15）。
- 計算核心 lna／diffpair／vco／pa／cpo／limits 與電路圖 diagrams 已寫好；介面是 `src/ui/circuit.ts`。

## v1.7.0（2026-12-30，已上線）
- 新增「理論基礎」分頁：說明模擬使用的方程式、原理、假設、驗證方式，並逐項列出出處與核對程度。
- 內容在 `src/content/theory.ts`，畫面在 `src/ui/theory.ts`（四個 Lab 共用同一份）。改 solver 時要同步更新內容。

## v1.8.0（2026-12-30，已上線）
- 「理論基礎」新增詳細的數值方法：網格、離散、求解、收斂條件、失敗處理與實測精度。
- 內容在 `src/content/numerics.ts`；改 solver 的網格、容差或演算法時要同步更新。

## v1.9.0（2027-01-01，已上線）
- 3D 圖預設改為延遲著色。數字來自 `smallSignal` 的 regional analysis（與「τ_EC 分解」圖相同），分區與說明句在 `src/solver/delay.ts`。教學與提問頁仍用結構圖與粒子。
- 接近 Kirk effect 的判斷用 I_C／(q·v_sat·N_C) > 0.8，與各 preset 的 f_T 峰值位置相符。
- C-B depletion region 邊界：高電流時 electron 濃度可超過 0.5·N_C，改以電場範圍補足（只影響 3D 顯示）。

## v1.10.0（2027-01-01，已上線）
- 探索頁改為四張主圖（`POS_GROUPS`、`EL_GROUPS` 定義每種圖屬於哪張卡片）。桌機時圖高填滿卡片（`Plot` 的 `fit`），手機為單欄。
- 立體圖只在教學與提問頁顯示；其他頁面仍用原本的「圖表」面板。

## v1.11.0（2027-01-01，已上線）
- f_max：`highFreq`（`src/circuit/fromSolver.ts`），與電路分頁同一套 hybrid-π 與 Mason's U 外插；固定用 `GEO`，不跟電路分頁的輸入連動。只有 worker 以 `ac = true` 計算，驗證與測試的 sweep 不受影響。
- `Plot` 支援右軸（`Spec.y2`、`Series.right`），目前只有 Doping 圖使用。
- 立體圖在探索頁是 AC 卡片的「3D 延遲」分頁（`place3d` 搬動同一個 stagebox），與教學、提問頁共用一個 scene。
- 能帶圖的 0 V 曲線取自 `Device.equilibrium()`（300 K），放在 `PointResult.eq`。
- 點圖例可隱藏或顯示項目。探索頁的選擇存在 localStorage（`hbtlab.series`）；教學與提問按下一鍵設定時會恢復全部顯示，「重設」清除全部選擇。

## v1.12.0（2027-01-01，已上線）
- 疊圖：`catalog`／`compose`（`src/charts/defs.ts`）把其他圖的系列併入目前的 `Spec`；單位由 `yLabel` 括號內文字與 log/linear 判斷。位置圖彼此可疊，電性圖除 output 外彼此可疊（`ElCtx.axis` 換成目前圖的橫軸）。
- 選擇存在 localStorage（`hbtlab.picks`），「重設」清除。疊加項目用獨立的五色（`--x1`～`--x5`）。

## v1.21.0（2027-01-02，只在本機，未推送）
- 比較圖改由 `posSpec`、`elSpec` 產生（`src/compare/charts.ts` 的 `cmpSpec`），與探索頁共用曲線定義、疊加項目與選單（`src/ui/itemMenu.ts`）。另加 τ_EC 合計與 C_in 合計。
- Sweep 分三類（`sweepKind`：dc、ft、cap），`sweepPlan` 合併條件相同的 sweep。Worker 的 gummel 與 cmp 改為回傳多組結果；CSV 在 AC 條件不同時另列區段。
- Device body 設定的圖由 `bodySpec` 與 `paramPts` 產生，只用參數，不需要求解結果。
- 求解器與 preset 沒有改動。

## v1.20.0（2027-01-02，只在本機，未推送）
- Boron 形狀：`nbShape`、`nbPk`、`nbPos`、`nbW` 四個欄位；定義在 `src/physics/material.ts` 的 `baseDoping`，換算與提示在 `src/physics/base.ts`。v1.19.0 以前的設計沒有這四個欄位，讀取時視為 log-linear，結果不變。
- Mesh 在 boron 的 peak 與轉折處加密，base contact 放在 peak；neutral base 另要求淨電荷小於 Na/2（只用於 peak 形狀）。六個 preset 與 log-linear 漸變 base 的結果在改動前後逐位元相同。
- Sweep 條件在 `src/physics/sweep.ts`；預設值與 v1.19.0 相同。教學與提問按鈕會把 sweep 還原為預設，因為文中數字以此為條件。
- 比較頁分四類（`CATS`、`SLOTS`），新增 Output（V_BE 固定為 operating point）、capacitance、τ_EC 與六種 boron 形狀；非均勻 base 時低注入解析式標示不適用。
- 頁尾順序：係數與來源、業界元件、沒有加入的公司、版本紀錄。

## v1.19.0（2027-01-02，只在本機，未推送）
- 比較頁重做：`src/compare/items.ts`（選項、只換 device body 或只改一項 parameter／model、儲存與檢查）、`src/compare/charts.ts`（以 E-B junction 對齊的多項比較圖）、`src/ui/compare.ts`（畫面）。worker 的 `variants` 改為 `cmp`，一次算最多 6 項；進入比較頁才計算。
- 選擇存在 localStorage（`hbtlab.cmp`）。教學與提問的對照由 `fromRef` 轉成比較頁的選項，測試逐一確認兩邊參數不變。
- f_T 相同 I_C、delay、低注入解析式與結構差異收在「更多比較」；移除「釘選目前元件」，改用「我的設計」。
- 左側改為 Device body、Bias、Parameter 三顆按鈕；Bias 與 Parameter 為不遮住畫面的視窗，桌機可拖動。Doping 卡片的「設定」按鈕移除。

## v1.18.0（2027-01-02，只在本機，未推送）
- 元件結構移到獨立畫面 `src/ui/design.ts`（四個區域，各分 Geometry 與 Content），由 Doping 卡片的「設定」開啟；共用滑桿在 `src/ui/controls.ts`，剖面圖為 `bodySpec`。
- 新增 We、Wsub 滑桿（10–500 nm）；六個 preset 在上下限的 Gummel 掃描全部收斂。
- 左側面板只留 Bias condition 與 Parameter；探索頁以外的頁面另有「Device body 設定」按鈕，開啟同一個畫面。
- 頁尾留白改為底部分頁列高度加 safe area。
- 介面與內容的專有名詞一律用英文（self-heating、thermal resistance、bandgap 等），測試只同步更新比對的文字。

## v1.17.0（2027-01-01，已上線）
- 新版提示：`src/update/check.ts`（版本比較、檢查、更新流程）、`src/update/keep.ts`（還原時的欄位檢查）、`src/ui/update.ts`（提示畫面）。
- `npm run build` 由 `version.ts` 產生 `dist/version.json`，並在 `index.html` 標上 `app-version`；發布時兩者都要上傳。
- 按「立即更新」時先確認線上頁面已是新版、資源也取得到，才換網址載入；每次按下最多載入一次。
- v1.16.0 以前沒有檢查程式，要先自行重新開啟一次，之後才會提示。

## v1.16.0（2027-01-01，已推送 main）
- 每張圖獨立重設：`src/charts/reset.ts` 定義每張卡片包含的圖種並清除圖例與疊圖；分頁、專屬選項與 3D 由 `App.resetCard` 處理；電路頁的圖用 `Plot.resetSelf`。
- Output 的「固定 V_BE／I_B」與「歸一化」由探索頁 DC 與其他頁的電性圖共用，重設任一張都會還原。
- 觸控游標線由 `Plot.pin` 留住；數值框位置由 `tipPos` 計算，並移到 figure 下，不再被圖框裁掉。

## v1.15.0（2027-01-01，只在本機，未推送）
- Doping 圖原本畫 `Device.dop`。junction 節點的值是兩側控制體積平均（對 Poisson 正確，總電荷守恆），拿來畫就出現斷口與半截斜線。改由 `dopingLines` 取設定的剖面，接面以 `drops` 垂直畫到軸底（不是資料點）；CSV 加註說明。求解器未改：六個 preset × 六個偏壓與 v1.13.0 逐位元相同（只有 IFX 與 C 0.9 V 的延遲／電容分區因上一項而變）。

## v1.14.0（2027-01-01，已上線）
- 目前元件與對照元件可自由選擇；選單與「我的設計」在 `src/ui/devices.ts`，資料檢查在 `src/content/designs.ts`（任何一欄型別或範圍不合就整筆略過，不補值）。
- 對照系列在圖例與疊圖中用固定代號「（對照）」（`refKey`），換對照時使用者的顯示選擇不會失效；舊的「（Si BJT）」儲存值讀取時轉換。
- 修正 `smallSignal` 的 base 邊界：Ge 在 base 內的轉折使 Δn 比 Δp 多約 4%，原本 2% 的容許值會在該處停下。IFX 0.85 V 的 base 延遲由 6.6 改為 245 fs；IHP、GF、A、B 在 0.7–0.9 V 完全不變，C 只有 0.9 V（嚴重 base push-out）改變。
- 低注入解析式改為只在「除了 Ge 與自發熱之外完全相同」時列出，避免不同元件誤用。

## v1.13.0（2027-01-01，已上線）
- 新增 preset GF（GlobalFoundries 9HP）與 IFX（Infineon DOTFIVE）。數值在 `src/physics/params.ts`，出處在 `src/content/foundries.ts`；`tests/foundries.test.ts` 檢查兩者一致，並鎖定原有四個 preset 的數值。
- 換算規則：base width 取 As 與 B 曲線交點；base doping 為淨劑量除以寬度；collector 取分段平均；emitter 取交界往內 5 nm 的讀值（推估）。沒有為了接近文獻的 f_T 調整參數。
- 沒加入：STMicroelectronics、Tower、NXP、TSMC，原因列在 `NOT_ADDED`。HAL 的 ST 相關論文擋自動讀取，沒有繞過；日後取得全文可再評估。
