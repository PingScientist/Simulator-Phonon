# 聲子散射實驗室｜一維晶格的雜質散射

熱統計物理一 Bonus 5 §2.1。讓同一個高斯波包通過無雜質、重雜質與輕雜質的晶格，量測反射、透射、散射相位與群延遲，再與解析解比較。

**[瀏覽模擬器原始檔](index.html)** · **[下載單檔 HTML](https://raw.githubusercontent.com/PingScientist/Simulator-Phonon/main/index.html)**

將 `index.html` 存到電腦後直接用瀏覽器開啟。介面、數值核心、圖表與 MathML 公式都在同一個檔案內，可首次離線使用。

## 快速開始

1. 保留中心波數 `k₀a = 1.80` 和質量差幅度 `δ = 0.60`。三組在中央的質量分別為 `1.00M`、`1.60M`、`0.40M`。
2. 按「播放」或「單步」觀察波包接近雜質，再按「跑到波包分離」完成探針取樣。
3. 在「量測與解析對照」讀取反射率、透射率、相位與群延遲。表格上列為實測，下列為解析預測。
4. 在探針圖切換「反射」與「透射」，再用「放大」比較載波相位。切換「包絡」可觀察波包的抵達時間。
5. 執行「掃描質量差」比較重、輕雜質的反射率。執行「檢查長波極限」可切換頻率圖與質量差圖。掃描完成後按「匯出 CSV」保存數值、解析值和誤差。

| 預設組別 | 反射率 | 透射率 | 反射相位 | 透射相位 |
|---|---:|---:|---:|---:|
| 無雜質 | 0.00% | 100.00% | — | 0.000 rad |
| 重雜質 | 36.43% | 63.57% | +2.218 rad | +0.647 rad |
| 輕雜質 | 36.43% | 63.57% | −2.218 rad | −0.647 rad |

重、輕雜質的透射群延遲分別約為 +0.795 和 −0.795 個時間單位。預設值、收斂檢查和兩項長波擬合記在[驗證紀錄](docs/verification.md)。

## 文件與測試

- [物理模型與量測方法](docs/physics-model.md) 說明色散、離散能量、探針基準與解析解。
- [驗證紀錄與重現步驟](docs/verification.md) 說明數值測試、離線測試與 CSV 欄位。
- [助教題目 Bonus 5，§2.1](Week%2013%20Phonon-20261210/ThermoPhysics_TA_Bonus5.pdf) 第 3–4 頁列出題目，第 6 頁提供物理提示。

數值測試直接執行 `index.html` 裡的物理核心，只需要 Node.js。瀏覽器測試使用 Playwright 的 Chromium，詳細安裝與執行方式見驗證紀錄。

```sh
node --test tests/physics.test.cjs
node --test tests/browser.test.cjs
```

## GitHub Pages

`main` 根目錄已有首頁 `index.html` 與 `.nojekyll`。在儲存庫開啟 **Settings → Pages**，選 **Deploy from a branch**，指定 **main** 和 **/(root)** 後儲存。到 **Actions** 確認 Pages 部署完成，再在預定網址跑一次預設實驗。 [GitHub Pages 設定](https://github.com/PingScientist/Simulator-Phonon/settings/pages) · [GitHub 官方說明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

[部署完成後的預定網址](https://pingscientist.github.io/Simulator-Phonon/)
