# SiGe HBT／Si BJT 立體互動實驗室

在瀏覽器裡即時求解的 1D NPN SiGe HBT／Si BJT 教學網頁。純靜態網站（TypeScript + Vite + Three.js），數值計算在 Web Worker 內進行，沒有後端，也不傳送任何資料。

> **限制聲明**　這是 1D 教學與概念驗證工具，不包含 2D current crowding、extrinsic base resistance、parasitic capacitance、avalanche breakdown、velocity overshoot 與 tunneling，不能取代商用 TCAD，也不能用來預測實際製程的 f_T。

## 最快的開法

直接雙擊 [`SiGe_HBT_Lab.html`](SiGe_HBT_Lab.html)。所有程式、字型與求解器都在這一個檔案裡，不需要安裝、不需要伺服器，也可以離線使用。修改原始碼後，用 `npm run build:single` 重新產生。

## 開發方式

需要 Node.js 22 以上（開發時使用 24.24.0）。

```powershell
npm ci
npm run dev
```

其他指令：`npm test`（自動化測試）、`npm run typecheck`、`npm run build`（輸出到 `dist/`）、`npm run preview`（預覽正式版）。

開發時這台電腦沒有安裝 Node，所以把官方免安裝版放在 `.tools/node/`（已列入 `.gitignore`）。要用它時，先在本資料夾的 PowerShell 執行：

```powershell
$env:PATH = "$PWD\.tools\node;$env:PATH"
```

`index.html` 與 `dist/` 需要透過 http 開啟；直接雙擊時瀏覽器會擋下 module，頁面會自動轉到 `SiGe_HBT_Lab.html`。

## 部署到 GitHub Pages

網址：<https://edupnewp29-web.github.io/sige-hbt-lab/>

- `main` 分支放原始碼，`gh-pages` 分支只放 `npm run build` 產生的 `dist/` 內容；Pages 由 `gh-pages` 分支發布。
- 發新版時，在 `src/content/version.ts` 最前面加一筆，並同步 `package.json` 與 `package-lock.json` 的版次（測試會檢查一致）。
- 更新網站：跑過 `npm test` 與 `npm run build` 後，把新的 `dist/` 內容推送到 `gh-pages`。`dist/version.json` 要一起上傳，開著的舊版靠它得知有新版。
- `base` 為相對路徑，因此放在任何子路徑都可以執行。

## 七個模式

| 模式 | 內容 |
|---|---|
| 探索 | 調整參數與偏壓，並列看 Doping profile、Band diagram、DC、AC 四張主圖；每張可切換同類的圖（位置圖共 7 種、電性圖共 9 種） |
| 比較 | 先選 Device body（只換元件結構）或 Parameter & model（同一元件，每欄只改一項），再勾選要比的項目，最多 6 項；結果分成 Doping profile、DC、AC、列表四類；列表含數值、倍率與「更多比較」 |
| 教學 | 9 步，從 NPN 符號到 Kirk effect |
| 電路 | 六個電路的電路圖、指標、最大限制排序；元件來源可切換 |
| 我的提問 | 讀教科書時問過的問題：教科書說法、推論（分開標示）、本 App 實算、一鍵重現 |
| 理論基礎 | 模擬使用的方程式、原理、假設、驗證方式與出處（含核對程度） |
| 驗證 | 在瀏覽器內執行與 Vitest 相同的驗證程式 |

## 物理模型

- 1D Poisson、electron continuity、hole continuity；300 K（可選 self-heating，見下）；Boltzmann statistics；完全游離。
- 通量為含 band edge 與 density of states 的 heterojunction Scharfetter–Gummel 形式。令

$$
\phi_n^{*} = \psi + V_n, \qquad \phi_p^{*} = \psi - V_p
$$

  其中 V_n、V_p 收納 band edge 位移、BGN 與 density of states。平衡時通量恆為零；若誤用 homojunction 公式，會出現約 3.5e7 A/cm² 的假電流（驗證頁有這個對照）。
- 復合：SRH（trap 在 midgap）與 Auger。
- 求解：coupled Newton（3×3 block tridiagonal）加 bias continuation；失敗時先用 Gummel iteration 拉近再回到 Newton。
- **Base contact 只固定 hole quasi-Fermi potential**，electron continuity 照常求解。
- f_T 為 quasi-static：對 V_BE 做小擾動，由電荷變化除以電流變化取得，再依 Cressler & Niu 12.3.3 的 regional analysis 拆成 emitter、E-B、base、B-C、collector 五項。
- τ_B 由 base 內多餘 electron 電荷計算；V_A 由 I_C 對 V_CB 的斜率計算；另以 Moll–Ross／Kroemer 積分交叉檢查。

### 未收斂與多重解

- 沒有收斂就顯示「未收斂」，不顯示曲線、不沿用舊結果；sweep 中未收斂的點以斷線表示。
- 部分 base 很輕或很薄的元件在高 V_CB 下會 punch-through，I–V 變成 S 形，同一偏壓有兩個都滿足守恆的穩態解。一般 continuation 會停在折返點，此時改由 V_CE = 0 的飽和態往上求解；收斂條件不變，狀態列會註明「由飽和側求得，此偏壓可能有多重穩態解」。`tests/bistable.test.ts` 是對應的測試。

## 全螢幕

- 四張主圖的「＋ 選擇項目」可把其他分頁的項目疊進同一張圖；最多兩種單位（左右軸）、5 個疊加項目。
- 每張圖的圖例可以點選，用來隱藏或顯示該項目；探索頁會記住選擇，按該圖的「重設」只恢復那張圖，頁首的「全部重設」恢復元件、偏壓與所有圖。
- 電腦：上方「全螢幕」切換整頁；四張主圖、圖表與教學等面板可各自「放大」，按 Esc 還原。
- Android：按「全螢幕」。也可由瀏覽器選單加入主畫面。
- iPhone：瀏覽器不開放網頁全螢幕，請用 Safari「分享 → 加入主畫面」，再從圖示開啟。

## 預設元件：IHP 先進 SiGe HBT

開啟頁面時的預設元件（preset IHP，V_BE 0.85 V、V_CE 1.25 V）以 IHP 公開資料建立。

- IHP 目前對外提供的最高性能製程是 **SG13G3Cu**：f_T／f_max 470／650 GHz（[IHP MPW 價目頁](https://www.ihp-microelectronics.com/services/research-and-prototyping-service/mpw-prototyping-service/schedule-price-list)）、BV_CEO 1.5 V、emitter 寬 110 nm（IHP FSiC 2024 簡報）。
- **SG13G3Cu 的垂直剖面沒有公開。** 預設值改用 IHP 發表的先進 HBT 實測 SIMS 剖面（[Rücker & Heinemann, “SiGe HBT Technology”](https://www.riverpublishers.com/pdf/ebook/chapter/RP_9788793519602C1.pdf)，Fig. 1.17–1.18）讀圖後換算成矩形等效，因此**不是 SG13G3Cu 的實際剖面**。
- 逐項數值、性質（讀圖換算或推估）與來源在 [`src/content/ihp.ts`](src/content/ihp.ts)，網頁頁尾也有同一張表。Emitter 濃度與厚度為推估，會直接影響 β。

| 對照（只報告、不設門檻） | 本 App | 文獻 |
|---|---|---|
| 1D peak f_T（V_CE 1.25 V） | 432 GHz（15 mA/µm²） | 1D BTE 約 650 GHz（約 20 mA/µm²，讀圖） |
| 零偏壓 intrinsic R_B,sheet | 2.69 kΩ/□ | 2.5–2.9 kΩ/□（[Rücker & Heinemann 2018](https://doi.org/10.1088/1361-6641/aade64)，Table 1） |

f_T 偏低是因為 drift-diffusion 不含 velocity overshoot，剖面也經過簡化。它與 SG13G3Cu 的 470 GHz 相近只是巧合，因為實測值含本模型沒有的寄生與 self-heating。

## 其他業界元件（v1.13.0）

「Device body」另有兩個由公開論文的圖換算的元件，選用時偏壓同樣設為 V_BE 0.85 V、V_CE 1.25 V。逐項數值、性質與來源在 [`src/content/foundries.ts`](src/content/foundries.ts)，網頁頁尾也有同樣的表。

| preset | 剖面來源 | 1D peak f_T（V_CE 1.25 V） | 文獻實測 f_T／f_max、BV_CEO |
|---|---|---|---|
| GF：GlobalFoundries 9HP | [Davidović et al.](https://www.osti.gov/servlets/purl/1535766) Fig. 4(c)，依 9HP 量測校正的 TCAD 結構 | 363 GHz（13 mA/µm²） | 300／360 GHz、1.7 V |
| IFX：Infineon DOTFIVE | [Kamrani 博士論文](https://publications.rwth-aachen.de/record/699408) Fig. 2.5，SIMS | 283 GHz（9 mA/µm²） | 240／380 GHz、1.5 V（10 mA/µm²） |

- 兩者都不是公司公布的製程剖面；IFX 是開發階段元件，不是量產的 B11HFC。Emitter 濃度與厚度、thermal resistance 為推估或沿用 IHP 的值。
- 1D 計算不含寄生，所以比實測高屬預期。沒有為了接近文獻而調整參數。本 App 不計算 BV_CEO。
- STMicroelectronics、Tower、NXP、TSMC 找不到可用的公開垂直剖面，因此只在頁尾列規格與原因，沒有做成 preset。

## Boron 形狀與 sweep 條件（v1.20.0）

- Base 的 boron 可選 Uniform、Graded、Retrograde（兩側濃度之間為 log-linear）、Gaussian、Triangular、Trapezoidal（由 peak、位置、FWHM 決定）。換形狀、位置或寬度時可保持總劑量或 peak 相同。
- 求解器的 doping、mobility、bandgap narrowing 與 electric field 都使用所選剖面。Junction 為 abrupt，位置由厚度固定，不隨 boron 形狀移動；三種 peak 形狀的邊緣最低取 1e16 cm⁻³（本專案設定）。
- Peak 超過 1e20 cm⁻³、C 側 boron 低於 collector doping 或 punch-through 時會提示。業界元件仍是等劑量的矩形剖面，沒有改成文獻的實際形狀。

## 設定與比較的架構（v1.21.0）

- **Device body**：用下拉選單選調整項目（Emitter、Base 的 width 與 boron、Base 的 Ge profile、Collector、Subcollector）。Profile 圖固定在畫面上，拖動時直接由參數重畫，不等求解；圓圈標出正在調整的位置，淡色虛線是開啟畫面或換元件時的 profile。
- **Bias**：Operating point 之外分成 DC（Gummel、Output）與 AC（f_T／f_max、Capacitance）。AC 預設沿用 Gummel 的 sweep，也可自訂 V_BE 範圍與 V_CB；條件相同時只計算一次。AC 為 quasi-static，沒有 frequency sweep。
- **Model & Parameter**：Model 是物理模型的開關，Parameter 是數值。
- **比較頁**：可直接選 Ref. device，清單外的元件選了會一併加入。每張圖都可「選擇項目」。比較 2 項時與「探索」相同，顏色代表物理量，虛線為 ref.；3 項以上時顏色代表元件，虛線仍為 ref.。

## 選擇比較對象與我的設計（v1.14.0）

- 探索頁的「對照元件」選單在「疊上對照元件（虛線）」旁；「比較」頁另外勾選項目（v1.19.0）。所有項目用相同偏壓。比 Device body 時，parameter 與 model 一律沿用目前設定。
- 「我的設計」把目前參數命名儲存（最多 20 組，不含偏壓），可改名、更新、刪除。資料存在瀏覽器的 localStorage，不會上傳，換裝置看不到。讀取時逐欄檢查型別與範圍，不合的整筆略過。
- 兩個元件厚度不同時，位置圖把對照元件平移到 E-B junction 對齊，底色分區為目前元件，並標出對照元件的 C-B junction。

## Self-heating（v1.5.0）

「Model & Parameter」視窗的 self-heating 開關，預設關閉。開啟後求 T_j = 300 K + R_th·P 的穩態解，P = I_C·V_CE + I_B·V_BE。

- **假設**：整個元件均溫、單一固定 thermal resistance、環境 300 K。沒有 avalanche，高 V_CE 的結果不代表實際可操作。
- **thermal resistance**：預設 3200 K/W，取自 Müller et al., IEEE Trans. Electron Devices 69, 4064 (2022) Table I 的 IHP SG13G2。該表未列元件尺寸，本 App 直接用於 1 µm²，屬近似；SG13G3Cu 的 thermal resistance 沒有找到公開值。
- **溫度模型**：Eg(T)、v_sat(T) 依 Sze & Ng 3rd ed.；多數載子 mobility 用 Arora 溫度指數；少數載子沿用同一組指數（教學假設）；SRH lifetime、Auger、BGN 與 ΔEg 視為不隨溫度變化。
- **求解**：由 300 K 往上找溫度最低的穩態解。到 500 K 仍無解時標為 thermal runaway，不當成收斂。
- **f_T 與 V_A 指標**在固定 T_j 下計算；output curve 才包含熱回饋。

IHP 預設、V_BE 0.85 V、V_CE 1.25 V：

| | 關閉 | 開啟 |
|---|---|---|
| T_j | 300 K | 376.6 K |
| I_C | 9.75 mA | 19.1 mA |
| β | 2436 | 431 |

抽樣檢查：1,725 組隨機元件與偏壓（thermal resistance 100–20,000 K/W）0 組未收斂，168 組判為 thermal runaway；其中 286 組另以逐溫度掃描比對，全部吻合。

## 電路分頁（v1.6.0）

這是概念與趨勢工具，不含 layout、transmission line、EM coupling、self-heating、大訊號與製程變異，不能用於 tape-out，也不能預測實際 IHP 電路表現。

| 元件來源 | 內容 |
|---|---|
| A 我的 1D solver | g_m、β、V_A、C_π、C_μ、τ_F 由 solver 計算；extrinsic r_b、r_e、r_c 與寄生電容為輸入值（預設是教學假設） |
| B IHP SG13G2 model | 官方 Open PDK 的 npn13G2（VBIC Rev. 1.15），以 ngspice-47 離線掃描 |
| C SG13G3Cu | 只列公開規格，不計算電路 |

- 電路：cascode LNA、differential pair／CML、cross-coupled LC VCO、單級 PA，以及 CPO 用的 shunt-feedback TIA 與差動 cascode modulator driver。
- 小訊號：hybrid-π 加複數 nodal analysis。Noise 只含 r_b、r_e thermal 與 I_B、I_C shot，未考慮 base 與 collector noise 的高頻相關性，因此高頻 NF_min 偏高。
- 沒有 breakdown 模型，BV_CEO 是輸入值。Leeson 的 noise factor 也是輸入值。TIA 與 driver 的頻寬需求以 0.7 × 資料率估算，沒有 eye diagram。
- Photodetector、modulator、matching Q 等預設值沒有對應的實際產品，全部標為教學假設。

SG13G2 資料來自 <https://github.com/IHP-GmbH/IHP-Open-PDK> commit `e73adb4045731ddec21634146d536380057f6a26` 的 `ihp-sg13g2/libs.tech/ngspice/models/sg13g2_hbt_mod.lib` 與 `cornerHBT.lib`，Apache License 2.0（副本在 `third_party/ihp-open-pdk/LICENSE`）。重現方式見 `tools/sg13g2/gen.py` 檔頭。

- 重跑 PDK 內附的 DC、AC 測試，與官方參考輸出最大差 0.08%。
- S-parameter、I_C、NF_min 插值對 ngspice 原始值（非格點）：最大差 0.87%，門檻 2%。
- 電路計算使用等效 hybrid-π，與 ngspice Y-parameter（1–200 GHz）的 rms 差在 V_BE 0.84 V 約 2%，最高電流處 7.5%。原因是七個元件無法完全表示 VBIC 的分散 base 與 excess phase。
- Peak f_T／f_max（V_CE 1.2 V）為 353／456 GHz；規格書典型值為 350／450 GHz。

IHP 對 SG13G2 的 f_T／f_max 有兩種公開寫法，頁面兩者並列：350／450 GHz（MPW 價目頁、IEEE CASS 簡報第 4 頁）與 300／500 GHz（Process Specification Rev. 1.2 第 4 頁）。

## 係數與來源

全部集中在 [`src/physics/constants.ts`](src/physics/constants.ts)，每項附單位與來源，網頁底部「係數與來源」也會列出。

| 項目 | 來源 |
|---|---|
| Si 的 E_g、N_c、N_v、介電常數；Ge 介電常數 | Sze & Ng 3rd ed. 附錄 |
| ΔE_g（74 meV／10% Ge）、ΔE_v／ΔE_g = 1 | Cressler & Niu (2003) 式 (2.19)、p.60 |
| Minority mobility | Taur & Ning 2nd ed. 式 (2.140)–(2.141) |
| Majority mobility | Arora, Hauser & Roulston, IEEE TED ED-29, 292 (1982) |
| Bandgap narrowing | Taur & Ning 2nd ed. 式 (6.16)–(6.17) |
| Auger | Dziewior & Schmid, APL 31, 346 (1977) |
| Velocity saturation | Caughey & Thomas, Proc. IEEE 55, 2192 (1967) |
| Ge 對 mobility 的修正（選項） | Cressler & Niu 式 (2.17)–(2.18) 的示例係數 |
| Strain 臨界厚度 | Cressler & Niu 式 (2.13)、p.54 |
| **教學假設**（沒有文獻值） | SRH lifetime 1e-7 s、BGN 在兩個 band 各分一半、Ge 對 N_c、N_v 的修正 |

Arora、Dziewior、Caughey 的數值依常用文獻值填入，**這次沒有逐一對照期刊原文**。

## 其他假設

- Preset C 也加上與 A、B 相同的 100 nm n⁺ subcollector。
- 由上述 E_g、N_c、N_v 算得 n_i 約 1.07e10 cm⁻³；Sze 列的實驗值為 9.65e9 cm⁻³。為了自洽，採計算值。
- Velocity saturation 在所有介面 preset 中預設開啟（v1.6.0 起）；關閉且 I_C 超過 q·v_sat·N_C 的 30% 時顯示警告。測試、驗證與「我的提問」的 A、B、C 數值以關閉為條件（`BASELINES`），按範例按鈕時會沿用並提示。驅動電場取靜電場加 Ge 漸變電場，不含 abrupt junction 的 BGN 跳階（v1.3.0 修正；先前會產生非物理阻力，使 IHP 預設的網格誤差達 11.5%）。
- f_max 由 solver 的 g_m、C_π、C_μ、R_B,sheet 組成 hybrid-π，再以 Mason's U 外插。幾何與寄生取 `src/circuit/fromSolver.ts` 的 `GEO`（教學假設，非量測值）。
- 除 f_max 與電路分頁外，面積固定 1 µm²，沒有任何 extrinsic 電阻與電容，因此 f_T 會高於實際元件。
- Doping 高於約 1e19 cm⁻³ 時，Boltzmann statistics 只是近似。
- Strain 警告只適合判斷量級。
- Ge 可調到 40%；超過 25% 時介面標示「外插範圍」：ΔE_g 仍用同一條線性式，mobility 也未針對高 Ge 校正，只適合看趨勢。25% 與 40% 都是本專案設定，不是物理極限。

## 驗證結果

2027-01-02 於 Windows 11、Node 24.24.0 執行。`npm test`：23 個檔案、234 項測試全數通過。

| 檢查 | Preset A | Preset B | Preset C | 門檻 |
|---|---|---|---|---|
| 平衡 Fermi level 偏差（meV） | 1.5e-18 | 9.5e-19 | 4.4e-20 | < 1e-3 |
| 平衡 np 相對偏差 | 7.2e-15 | 4.0e-15 | 3.9e-15 | < 1e-6 |
| 平衡電流（A） | 4.1e-31 | 2.1e-30 | 5.4e-34 | < 1e-18 |
| E-B built-in potential 誤差 | 0.158% | 0.158% | 0.070% | < 1% |
| KCL 殘差／I_B | 2.0e-12 | 1.1e-13 | 5.3e-13 | < 1e-6 |
| I_C 斜率（mV/dec，理論 59.53） | **61.19（2.80%）** | 60.22（1.17%） | 60.40（1.47%） | < 2% |
| 網格加倍後 I_C 變化 | 0.062% | 0.025% | 0.028% | < 1% |
| 網格加倍後 I_B 變化 | 0.001% | 0.002% | 0.001% | < 1% |
| Gummel 對 Newton 最大差 | 1.4e-13 | 2.0e-13 | 3.3e-13 | < 1e-4 |
| I_C 對 Kroemer 積分 | 0.09% | 0.06% | 0.04% | < 15% |
| τ_B 對 W²／(2D_n) | – | 9.8% | 9.2% | < 30%（自訂） |

IHP 預設：網格加倍後 I_C 變化 0.337%、I_B 0.109%；E-B built-in potential 誤差 0.023%；Gummel 對 Newton 7.8e-15；I_C 對 Kroemer 積分 0.05%（該式假設低電場 mobility，比對時關閉 velocity saturation）。

GF／IFX：網格加倍後 I_C 變化 0.086%／0.058%；Gummel 對 Newton 8.4e-15／3.8e-14；I_C 對 Kroemer 積分 0.38%／0.21%（同樣關閉 velocity saturation 比對）。

SiGe 對 Si（Preset A 對 B，V_BE 0.65 V、V_CE 1.65 V）：

| 倍率 | 數值解 | 解析式 | 差 |
|---|---|---|---|
| I_C | 17.08 | 17.76 | 3.8% |
| β | 16.50 | 17.76 | 7.1% |
| V_A | 3.18 | 3.49 | 9.0% |
| τ_B | 0.570 | 0.550 | 3.6% |
| I_B | 1.035 | 1 | 3.5% |

### 未達原始門檻的一項

**Preset A 的 I_C 斜率為 61.19 mV/dec，超出原訂的 2%。** 門檻沒有放寬，驗證頁標示為「△ 偏離」，自動化測試則改以下列方式確認原因：

- V_BE 上升時 E-B depletion region 縮小，neutral base 的 emitter 側邊界由 109.83 nm 移到 108.56 nm；該處 Ge 較少，bandgap 較大，I_C 因此增加得比理想值慢。這就是 Cressler & Niu 6.1 節的 Ge grading effect。
- 扣除這個可獨立算出的因子後，斜率為 59.529 mV/dec，目標 59.526，誤差 0.004%。
- 平坦的 box Ge 為 60.27 mV/dec（1.25%），在門檻內。

### 極端參數

- 介面上 15 個滑桿逐一推到最小與最大：30 種狀態全部收斂。
- 隨機極端參數：1,200 組（含介面未開放的尺寸參數）與 4,405 組（介面範圍，偏重最高偏壓），共 0 組未收斂（當時 Ge 上限為 25%）。
- 放寬到 40% 後另跑 3,029 組（2,306 組 Ge 超過 25%，含各模型選項與三種偏壓），0 組未收斂。v1.3.0 擴大滑桿範圍後再跑 2,687 組，0 組未收斂。這是抽樣結果，不保證所有組合都收斂。
- 單一偏壓點通常幾毫秒，最慢約 0.7 秒（同時執行 8 個程序時量得）。

### 瀏覽器檢查

以 Chromium 核心的內建瀏覽器檢查桌機 1440×900 與模擬手機 414×896。**沒有在 iPhone／iOS Safari 實機測試過。**

## 專案結構

```
src/physics/   係數、參數、材料模型
src/solver/    網格、線性求解、drift-diffusion、參數萃取、驗證
src/circuit/   小訊號、六個電路、限制排序、SG13G2 插值
src/data/      SG13G2 掃描結果（JSON）
tools/sg13g2/  重現 SG13G2 資料的腳本
src/worker/    Web Worker 與通訊（過期計算會取消）
src/charts/    SVG 圖表與 CSV
src/three/     3D 場景
src/content/   教學步驟與「我的提問」
src/ui/        介面
tests/         Vitest
```
