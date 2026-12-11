# 驗證紀錄與重現步驟

## 數值測試

在儲存庫根目錄執行。測試從交付的 `index.html` 擷取內嵌物理核心，使用 Node.js 的內建測試執行器。

```sh
node --test tests/physics.test.cjs
```

| 檢查 | 方法 |
|---|---|
| 解析基準 | 取 `ka = π/2`、`η = ±0.5`，確認反射率為 0.2、透射率為 0.8，並核對相位與群延遲。 |
| 預設三組 | 以 `k₀a = 1.80`、`σ = 0.045`、`δ = 0.60` 跑完整時間窗。核對無雜質的透射、重輕反射率對稱、相位和延遲的符號、能量漂移及分離條件。 |
| 步長與鏈長 | 將預設步長由 0.04 減至 0.02，兩端各加 200 個格點。比較反射率、透射率、相位和延遲。 |
| 長波極限 | 以低頻及低散射強度的樣本，各自檢查反射率對中心頻率與質量差的對數斜率。 |
| 強弱散射 | 以高波數、大質量差檢查能量與解析解。用低波數、小質量差檢查弱反射時的相位空值。 |

預設試驗的最大總能量漂移為 **0.02894%**。步長減半並加長晶格後，漂移降至約 **0.00717%**，反射率改變約 **0.000012 個百分點**。

## 瀏覽器與離線測試

有 Playwright 和所需的 Chromium 時，直接執行。Playwright 安裝在其他位置時，用 `PLAYWRIGHT_MODULE` 指定套件目錄。若需要初次安裝，可將測試工具放在儲存庫以外。

```sh
phonon_test_dir=$(mktemp -d)
npm install --prefix "$phonon_test_dir" playwright
node "$phonon_test_dir/node_modules/playwright/cli.js" install chromium
PLAYWRIGHT_MODULE="$phonon_test_dir/node_modules/playwright" node --test tests/browser.test.cjs
```

1. 建立無快取的新瀏覽器工作階段，啟用離線模式並封鎖 HTTP(S) 請求。從 `file://` 載入首頁，確認網路探測遭封鎖。
2. 在桌面驗證單步、播放、暫停、跑到波包分離、探針顯示模式及零雜質控制組。
3. 以瀏覽器操作完成質量差與長波掃描，下載 CSV 並核對其列數和欄位。另在 375 px 寬度驗證開檔、改動波數與頻寬、跑完數值以及重置。
4. 檢查頁面無外網請求或 JavaScript 錯誤。

預設瀏覽器實跑得到重、輕雜質各反射 **36.431%**、透射 **63.569%**。質量差掃描使用七個幅度。長波掃描包含四個頻率點和五個質量差點，實測對數斜率分別為 **2.001** 和 **1.994**。

## CSV 內容

每列對應一個掃描條件及一組中央質量。質量差掃描匯出 21 列數據，長波掃描匯出 27 列數據。欄位包含波數、頻寬、帶正負號的質量差、反射率與透射率、相位、群延遲、解析值及能量檢查。反射率和透射率在 CSV 中使用 0–1 比例，相位用 rad，延遲用時間單位 `t₀`。

## 發版核對

1. 跑過數值和離線瀏覽器測試，並在本機直接開啟 `index.html` 確認預設實驗。
2. 檢查暫存區中的檔案與差異，再提交。推送後以 `git ls-remote --heads origin refs/heads/main` 核對遠端 SHA。
3. Pages 發布來源選 `main` 根目錄。部署完成後從網站首頁跑預設實驗，確認線上數值與本機相符。 [GitHub Pages 發布設定](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
