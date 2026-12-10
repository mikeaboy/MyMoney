# 全方位整合帳務與跨幣別資產管理系統 (MyMoney)

本專案採用 **Laravel 11 + Vue 3 (Pinia MVVM) + PWA** 架構，結合 **Google Drive 個人雲端雙向逐筆同步** 與 **Google Cloud Run (`asia-east1`) 零待機成本容器化部署**，並串接 **GitHub Actions + GCP OIDC 無金鑰自動化 CI/CD**。

---

## 🌟 系統架構設計 (MVVM + 零伺服器隱私同步)

```
[ View: Vue 3 SFC 元件 (resources/js/components/) ]
  ├── HeaderNav.vue (頂部導航、隱藏金額切換、寬限期壓力測試、Google OAuth 登入與同步狀態)
  ├── OverviewCards.vue (總淨資產、總負債含卡費、每月淨現金流、資產配置條圖、水位安全警戒)
  ├── NetWorthTrendSection.vue (歷史資產淨值成長曲線、自動/手動快照與刪除墓碑同步)
  ├── BankAssetsSection.vue (銀行現金存款、多幣別匯率換算、預估年息試算)
  ├── StockAssetsSection.vue (台股/美股/債券 ETF 持倉、全市場模糊搜尋、即時報價與美元匯率)
  ├── FundAssetsSection.vue (共同基金配置與淨值損益)
  ├── CryptoAssetsSection.vue (加密貨幣持倉、即時行情與自訂參考價保底)
  ├── InsuranceSection.vue (資產型儲蓄險保單與定期保障型保單管理)
  ├── LoansSection.vue (房貸/信貸試算、寬限期與本息攤還一鍵切換、寬限期結束壓測模擬)
  ├── CreditCardsSection.vue (信用卡當期應繳與未到期分期負債追蹤)
  ├── CashflowSection.vue (每月固定薪資收入與日常生活支出)
  ├── ShopeeInvestSection.vue (獨立電商周轉本金、提領與利潤快照模組)
  └── AssetEditorModal.vue (跨類別統一新增/編輯表單、智慧輸入記憶、舊版備份欄位相容)
          ↕ 響應式狀態與計算屬性 (Pinia)
[ ViewModel: 前端核心狀態管理 (resources/js/stores/) ]
  ├── useFinancialStore.js (財務精算引擎、時間戳記 + Tombstone 雙向合併、訪客零儲存展示防護)
  └── useAuthStore.js (Google Identity Services 最小權限 drive.file 授權與登出快取清理)
          ↕ RESTful 行情代理 API (/api/v1/*, 每分鐘 60 次限流保護)
[ Backend: Laravel 11 + Nginx + PHP 8.3-FPM ]
  └── MarketDataController.php (台灣證交所/櫃買中心 MIS 即時行情、Yahoo 盤後精準收盤備援與外幣匯率)
```

---

## 🚀 本地開發與啟動方式

### 方式一：使用 Docker Compose（免裝 PHP / Composer）
```bash
docker compose up --build
```
啟動後開啟瀏覽器訪問：`http://localhost:8080`

### 方式二：本機直接啟動（需 PHP 8.2+ 與 Node.js 20+）
```bash
# 1. 後端初始化
composer install
cp .env.example .env
php artisan key:generate
touch database/database.sqlite
php artisan migrate

# 2. 前端編譯與開發伺服器
npm ci
npm run dev

# 3. 另開終端機啟動 Laravel
php artisan serve
```

---

## 🧪 單元測試與 API 功能測試

- **前端單元測試（Vitest）**：涵蓋貸款寬限期精算、跨幣別匯率與加密貨幣換算、離線雙向合併與墓碑防復活、舊版備份正規化及訪客零儲存防護。
  ```bash
  npm test
  ```
- **後端 API 測試（PHPUnit 11）**：測試健康檢查、台股/債券 ETF 報價、全市場模糊搜尋與外幣即時匯率端點。
  ```bash
  vendor/bin/phpunit
  ```

---

## 🔄 GitHub Actions 自動化 CI/CD 與無金鑰部署

專案已內建 [`.github/workflows/ci-cd.yml`](.github/workflows/ci-cd.yml) 四階段自動化流水線：

1. **分析檢驗 (`analyze`)**：PHP 8.3 全專案語法檢查 (`php -l`)、`composer validate`、`composer audit` 與 `npm audit` 套件資安漏洞掃描、Vite 生產打包驗證。
2. **單元與 API 測試 (`test`)**：自動執行 `npm test`（Vitest）與 `vendor/bin/phpunit`（PHPUnit）。
3. **構建與容器驗證 (`build`)**：多階段構建生產 Docker 映像檔，並於 CI 內實際啟動容器驗證 `GET /api/v1/ping` 健康檢查。
4. **自動部署 (`deploy`)**：當程式碼合併或推送至 `main` 分支且前序檢驗全數通過時，透過 **GCP Workload Identity Federation (OIDC 無金鑰認證)** 自動將通過驗證之映像檔推送至 Artifact Registry（啟用自動清理僅保留最新 2 版，確保永久維持於 `500 MB` 免費額度內），並部署至 Google Cloud Run `mymoney-app`（`--min-instances 0 --max-instances 1`，保留雲端既有環境變數），最後執行線上正式網址健康檢查。

- **日常開發分支 (`develop` / Pull Request)**：自動執行第 1 ~ 3 階段品質把關。
- **正式上線分支 (`main`)**：自動執行第 1 ~ 4 階段並無縫更新線上服務。
- **本機應急手動部署**：若需由本機直接建置推送，可啟動 Docker 後執行 `./deploy-gcp.sh`。
