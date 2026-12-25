"""以 ngspice 掃描 IHP Open PDK 的 npn13G2，輸出 src/data/sg13g2.json 供網頁使用。

用法：python -I tools/sg13g2/gen.py <ngspice_con 執行檔> <PDK 檔案夾> <暫存夾> <輸出 JSON>
PDK 檔案夾需含 cornerHBT.lib、sg13g2_hbt_mod.lib、sg13g2_hbt_stat.lib 與 ref/（官方 gnucap 測試的 tb 與參考輸出）。
只需要 numpy。原始 model 檔不收錄在本專案。
"""
import concurrent.futures as cf, hashlib, json, math, os, re, shutil, subprocess, sys
import numpy as np

NG, PDK, TMP, OUT = sys.argv[1:5]
COMMIT = "e73adb4045731ddec21634146d536380057f6a26"
NX = 4
VBE = [round(0.70 + 0.01 * i, 3) for i in range(27)]
VCE = [0.8, 1.0, 1.2, 1.4, 1.6]
FREQ = [1e9, 2e9, 5e9, 1e10, 2e10, 4e10, 6e10, 1e11, 1.4e11, 2e11, 3e11, 4e11, 5e11]
# 不在格點上，只用來檢查網頁插值
CHECK = [(0.845, 1.1, 2.8e10), (0.845, 1.1, 1.2e11), (0.875, 1.3, 2.8e10), (0.875, 1.3, 7.7e10), (0.905, 1.1, 1.4e11), (0.785, 0.9, 7.7e10)]
IC_MAX = 0.003 * NX  # model 檔註明的有效範圍
DEV = "q.xq1.qnpn13g2"

def run(net, tag):
    d = os.path.join(TMP, tag); shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
    for f in ("cornerHBT.lib", "sg13g2_hbt_mod.lib", "sg13g2_hbt_stat.lib"): shutil.copy(os.path.join(PDK, f), d)
    open(os.path.join(d, "a.sp"), "w").write(net)
    r = subprocess.run([NG, "-b", "a.sp"], cwd=d, capture_output=True, text=True, errors="replace", timeout=300)
    return d, r.stdout + r.stderr

def sweep(tag, pts):
    """pts: [(vbe, vce, [freq])]；偏壓經大電感、訊號經大電容，因此端點電壓就是指定值"""
    L = ["* npn13G2 bias sweep", "Vb bb 0 0.8", "Lb bb b 1", "Vc cc 0 1.2", "Lc cc c 1", "Cb b p1 1", "Cc c p2 1",
         "Vp1 p1 0 dc 0 ac 1 portnum 1 z0 50", "Vp2 p2 0 dc 0 ac 0 portnum 2 z0 50", f"XQ1 c b 0 0 npn13G2 Nx={NX}",
         ".lib cornerHBT.lib hbt_typ", ".options reltol=1e-6 abstol=1e-15 vntol=1e-9", ".control", "set wr_singlescale", "set wr_vecnames", "set numdgt=10"]
    k = 0; idx = []
    for vb, vc, fs in pts:
        L += [f"alter Vb dc = {vb}", f"alter Vc dc = {vc}"]
        L += ["op", f"echo OPBEGIN {k}"] + [f"print @{DEV}[{q}]" for q in ("ic", "ib", "gm", "gpi", "go", "cbe", "cbc", "cbep")] + ["print xq1.t", "echo OPEND"]
        for f in fs:
            L += [f"sp lin 1 {f} {f} 1", f"wrdata s{len(idx)}.txt s_1_1 s_1_2 s_2_1 s_2_2 nfmin rn sopt"]; idx.append((k, f))
        k += 1
    L += [".endc", ".end"]
    d, log = run("\n".join(L) + "\n", tag)
    ops = []
    for b in re.findall(r"OPBEGIN \d+(.*?)OPEND", log, re.S):
        v = [float(x) for x in re.findall(r"= *([-+0-9.eE]+)", b)]; ops.append(dict(zip(("ic", "ib", "gm", "gpi", "go", "cbe", "cbc", "cbep", "dT"), v)))
    if len(ops) != len(pts): raise SystemExit(f"{tag}: op 數量不符 {len(ops)}/{len(pts)}\n" + log[-3000:])
    res = [dict(vbe=p[0], vce=p[1], op=o, rows=[]) for p, o in zip(pts, ops)]
    for i, (k, f) in enumerate(idx):
        v = [float(x) for x in open(os.path.join(d, f"s{i}.txt")).read().split("\n")[1].split()]
        assert abs(v[0] / f - 1) < 1e-6, (v[0], f)
        res[k]["rows"].append(v[1:])  # 7 個複數：S11 S12 S21 S22 nfmin rn sopt
    return res

def s2y(r, z0=50.0):
    S = np.array([[r[0] + 1j * r[1], r[2] + 1j * r[3]], [r[4] + 1j * r[5], r[6] + 1j * r[7]]]); I = np.eye(2)
    return np.linalg.inv(I + S) @ (I - S) / z0

FREE = ("gm", "gpi", "go", "cpi", "cmu", "rbi", "ccbx", "ccs", "rsub")
def model_y(p, fx, f):
    """與 src/circuit/hbt.ts 相同的拓撲；節點 0 B、1 C、2 bx、3 b、4 c、5 e"""
    w = 2j * math.pi * f; Y = np.zeros((6, 6), complex)
    def y(a, b, v):
        Y[a, a] += v
        if b is not None: Y[b, b] += v; Y[a, b] -= v; Y[b, a] -= v
    y(0, 2, 1 / fx["rbx"]); y(2, 3, 1 / p["rbi"]); y(1, 4, 1 / fx["rc"]); y(5, None, 1 / fx["re"])
    y(3, 5, p["gpi"] + w * p["cpi"]); y(3, 4, w * p["cmu"]); y(4, 5, p["go"]); y(2, None, w * fx["cbex"]); y(2, 1, w * p["ccbx"]); y(1, None, 1 / (p["rsub"] + 1 / (w * p["ccs"])))
    Y[4, 3] += p["gm"]; Y[4, 5] -= p["gm"]; Y[5, 3] -= p["gm"]; Y[5, 5] += p["gm"]
    A, B, C, D = Y[:2, :2], Y[:2, 2:], Y[2:, :2], Y[2:, 2:]
    return A - B @ np.linalg.solve(D, C)

def fit(pt, start):
    """Levenberg–Marquardt，對數參數；r_bx、r_e、r_c（r_cx + r_ci）、C_BEO 固定為 model card 值。只用 ≤ 200 GHz"""
    fx = dict(rbx=6.93 * (4 / NX) ** 0.95, re=7.13 * 4 / NX, rc=(13.0 + 12.9) * 4 / NX, cbex=8.0e-16 * (NX / 4) ** 0.975)
    F = [f for f in FREQ if f <= 2.01e11]; Ys = [s2y(r) for r, f in zip(pt["rows"], FREQ) if f <= 2.01e11]
    def res(x):
        p = dict(zip(FREE, np.exp(x))); v = []
        for f, Y in zip(F, Ys): v.append(((model_y(p, fx, f) - Y) / np.abs(Y)).ravel())
        v = np.concatenate(v); return np.concatenate([v.real, v.imag])
    x = np.log([start[k] for k in FREE]); r = res(x); c = r @ r; lam = 1e-2
    for _ in range(200):
        J = np.array([(res(x + 1e-5 * e) - r) / 1e-5 for e in np.eye(len(x))]).T; A = J.T @ J; g = J.T @ r; done = False
        for _ in range(12):
            dx = -np.linalg.solve(A + lam * np.diag(np.diag(A) + 1e-12), g); n = x + np.clip(dx, -0.7, 0.7); rn = res(n); cn = rn @ rn
            if cn < c: done = (c - cn) < 1e-10 * c; x, r, c = n, rn, cn; lam = max(lam / 5, 1e-9); break
            lam *= 5
        else: break
        if done: break
    p = dict(zip(FREE, np.exp(x))); p.update(fx); p["err"] = float(math.sqrt(c / len(r) * 2)); return p

def official():
    """重跑 PDK 內附的 DC 與 AC 測試，與官方參考輸出比較"""
    out = {}
    for n in ("tb_dc_hbt_13g2_typ", "tb_ac_hbt_13g2_typ"):
        net = open(os.path.join(PDK, "ref", n + ".sp")).read().replace("check/", ""); d, log = run(net, "ref_" + n)
        g = lambda p: np.array([[float(x) for x in l.split()] for l in open(p).read().splitlines()[1:] if re.match(r"\s*[-+0-9.]", l)])
        a, b = g(os.path.join(d, n + ".sp.out")), g(os.path.join(PDK, "ref", n + ".sp.out"))
        assert a.shape == b.shape, (n, a.shape, b.shape, log[-500:])
        c = a.shape[1] - 1; m = np.abs(b[:, c]) > 1e-3 * np.abs(b[:, c]).max(); out[n] = float(np.max(np.abs(a[m, c] / b[m, c] - 1)))
    return out

def main():
    os.makedirs(TMP, exist_ok=True); ref = official(); print("官方參考輸出最大相對差", ref)
    ver = re.search(r"ngspice-\S+", subprocess.run([NG, "-v"], capture_output=True, text=True).stdout).group(0)
    jobs = [(f"v{i}_{j}", [(b, v, FREQ) for b in VBE[j::3]]) for i, v in enumerate(VCE) for j in range(3)]
    with cf.ThreadPoolExecutor(6) as ex: parts = list(ex.map(lambda a: sweep(*a), jobs))
    grid = {(p["vbe"], p["vce"]): p for ps in parts for p in ps}
    chk = sweep("check", [(b, v, [f]) for b, v, f in CHECK])
    pts = []; worst = 0
    for v in VCE:
        st = None
        for b in VBE:
            p = grid[(b, v)]; o = p["op"]; lf = s2y(p["rows"][0])
            if o["ic"] > IC_MAX: continue
            st = st or dict(gm=o["gm"], gpi=o["gpi"], go=1e-5, cpi=o["cbe"], cmu=o["cbc"], rbi=20.0, ccbx=5e-15, ccs=6e-15, rsub=300.0)
            h = fit(p, st); st = {k: h[k] for k in FREE}; worst = max(worst, h["err"]); T = 300.15 + o["dT"]
            tf = 2.08e-13 * (T / 300.15) ** 0.7
            sg = lambda x: float(f"{x:.5g}")
            pts.append(dict(vbe=b, vce=v, ic=sg(o["ic"]), ib=sg(o["ib"]), T=round(T, 2), h={k: sg(h[k]) for k in (*FREE, "rbx", "re", "rc", "cbex")}, tf=sg(tf), err=sg(h["err"]),
                            s=[[sg(x) for x in r[:8]] for r in p["rows"]], n=[[sg(r[8]), sg(r[10]), sg(r[12]), sg(r[13])] for r in p["rows"]]))
    print("擬合點", len(pts), "最大 rms 相對誤差", worst)
    data = dict(meta=dict(device="npn13G2", nx=NX, model="VBIC（Rev. 1.15，ngspice level = 9）", corner="hbt_typ", repo="https://github.com/IHP-GmbH/IHP-Open-PDK", commit=COMMIT,
        files=["ihp-sg13g2/libs.tech/ngspice/models/sg13g2_hbt_mod.lib", "ihp-sg13g2/libs.tech/ngspice/models/cornerHBT.lib"], sha256={f: hashlib.sha256(open(os.path.join(PDK, f), "rb").read()).hexdigest() for f in ("sg13g2_hbt_mod.lib", "cornerHBT.lib")},
        license="Apache License 2.0", ngspice=ver, temp="27 °C，自發熱為 model 預設（開啟）", official={k: float(f"{x:.2g}") for k, x in ref.items()}, icMax=IC_MAX, fitErr=float(f"{worst:.3g}")),
        vbe=VBE, vce=VCE, f=FREQ, pts=pts, check=[dict(vbe=c["vbe"], vce=c["vce"], f=f[2], ic=c["op"]["ic"], s=c["rows"][0][:8], nfmin=c["rows"][0][8]) for c, f in zip(chk, CHECK)])
    json.dump(data, open(OUT, "w", encoding="utf-8", newline="\n"), ensure_ascii=False, separators=(",", ":")); print(OUT, os.path.getsize(OUT) // 1024, "kB")
main()
