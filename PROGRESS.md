# 「電路」分頁進度

中斷後從第一個未勾選的項目接續。原始需求的順序：先修正 → 小訊號核心與驗證 → LNA → 限制排序 → Differential pair → SG13G2 資料 → VCO → PA。

- [x] 先修正：velocity saturation 預設開啟與警告、f_T 三種比法、縮小 3D
- [x] 小訊號核心與驗證（`src/circuit/`：cplx、net、hbt、fromSolver、validation）
- [ ] LNA 與電路分頁
- [ ] 「目前最大的限制」排序、Base doping 取捨、元件 → 電路連動
- [ ] Differential pair／CML
- [ ] SG13G2 官方 model（ngspice 離線掃描 → JSON）
- [ ] VCO
- [ ] Power amplifier
- [ ] 全部測試、build、瀏覽器檢查、README

## 決定與理由

- A、B、C 的測試數值以 velocity saturation 關閉為條件，保留為 `BASELINES`；介面 preset 用 `PRESETS`（全部開啟）。沒有修改任何既有測試。
- C_π、C_μ 由 base 端 hole 電荷對 V_BE、V_CE 的小擾動取得。solver 頁的 f_T 固定 V_CB，不含 C_μ 項，因此比電路分頁略高（IHP 預設 420 對 383 GHz）。
- Extrinsic C_BE、C_BC 接在 r_bx 與 r_bi 之間。若直接跨在外部端點，Mason's U 對它不敏感，會高估 f_max。
- 電路分頁一律 300 K，不含自發熱。
