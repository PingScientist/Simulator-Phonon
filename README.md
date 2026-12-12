# 聲子散射實驗室｜Phonon Scattering Lab

**重、輕雜質為什麼能反射同樣多的能量，卻讓波包的相位和到達時間不同？**

這是熱統計物理一 Bonus 5 §2.1 的一維晶格模擬。跟著導覽發射波包，把**位移圖上的格點與實際計算的原子、彈簧運動**對起來。在無雜質、重雜質與輕雜質三條原子鏈上完成取樣後，再以能量流向、探針波形和群延遲對照圖閱讀散射結果。

**[線上操作](https://pingscientist.github.io/Simulator-Phonon/)** · **[下載單檔 HTML](https://github.com/PingScientist/Simulator-Phonon/raw/refs/heads/main/index.html)** · **[助教題目 §2.1](Week%2013%20Phonon-20261210/ThermoPhysics_TA_Bonus5.pdf)**

**[專題報告 PDF](https://pingscientist.github.io/Simulator-Phonon/reports/%E8%81%B2%E5%AD%90%E6%95%A3%E5%B0%84-%E5%B0%88%E9%A1%8C%E5%A0%B1%E5%91%8A.pdf)** · [LaTeX 原稿](reports/latex/main.tex) · [圖表數據](reports/latex/data)

下載後用瀏覽器開啟 `index.html`，首次開檔即可離線操作。若瀏覽器顯示 HTML 原始文字，請將檔案另存為 `index.html`。模擬、圖表與公式皆內嵌在同一個檔案。

![波包抵達中央雜質時的三組位移圖。下方近景把重雜質附近的同一批格點畫成原子和彈簧。](docs/preview.webp)

*導覽依群速度定位波包抵達中央的時刻。上方括線框選近景範圍，下方用相同格點呈現位移折線與原子鏈。*

## 三分鐘重現

先到 **[從原子振動到聲子](https://pingscientist.github.io/Simulator-Phonon/#foundation)**，依序選「單一模態」、「兩波干涉」、「疊成波包」。上圖每根線代表一個右行模態的相對振幅，下圖把它們加在一起。從兩個波數增加到一群波數時，留意一連串的拍如何變成局部的振動。點「用此中心波數做實驗」只帶入中心波數，三組實驗都用下方設定的頻寬合成右行聲波包。

在 **[三原子示例](https://pingscientist.github.io/Simulator-Phonon/#defect-modes)** 切換低頻、中央波節和高頻。試著解釋第二個模態為何不受質量差影響。這個短鏈例子用來看懂新基底，接下來的散射實驗則直接積分長鏈上每顆原子的運動。

1. **看入射波包。** 保留中心波數 `k₀a = 1.80`、質量差幅度 `δ = 0.60`。按「播放」看原子在原位附近振動，以及振動區域如何向右移動。
2. **看波包撞上雜質。** 導覽會停在 `n = 0` 的近景。按「慢放」或「細步」追蹤原子和彈簧，再選「在色散圖找左右行波」，比較 $+k_0$ 和 $-k_0$ 的同頻成分。
3. **量測並讀結果。** 在「把出射波拆回左右行波」切換無雜質與重雜質，找出新出現的左行譜峰。「對照反射波峰」會標記波峰並畫出複數反射振幅。「對照透射能流」可分開比較群延遲及能量的平均通過時間。

## 預設條件的實測結果

| 中央質量 | 反射率 $R$ | 透射率 $T$ | 反射相位 (rad) | 透射相位 (rad) | 透射群延遲 ($t_0$) | 能流平均時間差 ($t_0$) |
|---|---:|---:|---:|---:|---:|---:|
| 無雜質 $1.00M$ | 0.00% | 100.00% | — | 0.000 | 0.000 | 0.000 |
| 重雜質 $1.60M$ | 36.43% | 63.57% | +2.218 | +0.647 | +0.795 | +0.579 |
| 輕雜質 $0.40M$ | 36.43% | 63.57% | −2.218 | −0.647 | −0.795 | −1.011 |

透射群延遲由中心頻率附近的相位斜率求得。能流平均時間差則由穿過右探針的整段能流加權求得，也以無雜質組為基準。反射相位已校正探針和雜質之間的往返傳播相位。

![左探針的反射波峰對照與中心頻率的複數反射振幅。重、輕雜質的箭頭等長，角度不同。](docs/reflected-phase.webp)

若將波數設為 `2.45`、質量差幅度設為 `0.90`、頻寬設為 `0.085`，重雜質的透射群延遲約為 **+1.596 $t_0$**，整段能流的平均通過時間差卻為 **−5.242 $t_0$**。此條件下，高頻且傳播較慢的分量被反射得較多，改變了透射頻譜的權重。 [兩種時間量的定義](docs/physics-model.md#數值量測與比較基準)

## 換條件再驗證

| 操作 | 固定條件與量測問題 |
|---|---|
| **掃描質量差** | 固定目前的波包，從 $\delta=0$ 掃到 $0.90$，共七點。比較同一張圖上重、輕雜質的反射率，檢查 $R(\eta)=R(-\eta)$，其中 $\eta=\Delta M/M$。 |
| **檢查長波極限 → 依頻率** | 固定 $\delta=0.60$，掃四個低頻條件。實測 $\log R$ 對 $\log\omega_0$ 的斜率為 **2.001**。 |
| **檢查長波極限 → 依質量差** | 固定 $k_0a=0.24$，掃五個質量差條件。實測 $\log R$ 對 $\log\delta$ 的斜率為 **1.994**。 |

每次掃描結束後按 **匯出 CSV**，可取得三組數值、解析基準、相位、群延遲與能量檢查。切換至另一次掃描前，先匯出要保留的那一組結果。 [欄位說明與重現步驟](docs/verification.md#csv-內容)

## 物理模型與解析基準

聲子是量子化的晶格簡正模態的一個激發。互動圖以古典原子位移呈現集體振動，並使用與量子模態相同的諧振色散。能階圖和位移動畫各自呈現同一模態的能量量子與空間運動。 [從簡正模態到聲子的推導](docs/physics-model.md#從簡正模態到聲子)

數值部分用 **velocity Verlet** 積分最近鄰耦合的單原子諧振鏈。有限鏈的兩端固定，波包分離後、端點回波到達前，分別加總兩側的動能與彈簧位能求 $R,T$。位移以晶格間距 $a$ 為單位，時間以 $t_0=\sqrt{M/K}$ 為單位。

對同一個波數 $k$，單一質量雜質的解析反射率為

```math
\alpha=\frac{\Delta M}{M}\tan\frac{ka}{2},
\qquad R=\frac{\alpha^2}{1+\alpha^2},
\qquad T=\frac{1}{1+\alpha^2}.
```

能量比例由 $\alpha^2$ 決定，所以重、輕雜質的反射率重疊。透射相位 $\arg(t)=\arctan\alpha$ 會隨質量差變號，因而可從探針看見同能量的波包發生不同的相移。實際入射波包含有一段波數分布，頁面的解析能量以整個入射能量頻譜加權。 [完整推導與量測定義](docs/physics-model.md)

預設試驗的總能量最大漂移為 **0.02894%**。將時間步長減半並加長晶格後，反射率改變 **約 0.000012 個百分點**。 [誤差與收斂紀錄](docs/verification.md#數值測試)

## 開發與發布

`index.html` 同時是完整的可執行檔與原始碼，包含 HTML、CSS、JavaScript、Canvas 圖表及 MathML 公式。數值測試直接載入頁面內的物理核心。瀏覽器測試以封鎖網路的 Chromium 驗證本機開檔、桌面與手機操作、掃描和 CSV 下載。

```sh
node --test tests/physics.test.cjs
node --test tests/browser.test.cjs
```

第二行需要 Playwright 與 Chromium。套件安裝在其他位置時，可用 `PLAYWRIGHT_MODULE` 指定目錄。 [測試環境與發版步驟](docs/verification.md)

從儲存庫根目錄執行以下指令，可用 `index.html` 裡的物理核心重跑報告的量測，再用 XeLaTeX 編譯報告。也可以用 `tectonic -X compile main.tex` 取代最後兩行。中文優先使用標楷體，找不到時會改用 Noto Serif CJK TC。

```sh
node reports/collect.cjs
cd reports/latex
xelatex main.tex
xelatex main.tex
```

GitHub Pages 從 `main` 根目錄發布，首頁為 `index.html`，空白 `.nojekyll` 提供靜態發布。更新推送後可在 Actions 查看部署結果。 [線上模擬器](https://pingscientist.github.io/Simulator-Phonon/) · [Pages 設定](https://github.com/PingScientist/Simulator-Phonon/settings/pages)
