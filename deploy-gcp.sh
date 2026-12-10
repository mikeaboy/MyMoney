#!/usr/bin/env bash
set -e

# ==============================================================================
# MyMoney 資產管理系統 - 本機應急手動部署腳本 (零 Cloud Storage 暫存費版)
# 日常發布建議直接推送至 GitHub main 分支，由 GitHub Actions OIDC 自動完成測試與部署！
# 目標專案：test-app-513707 (台灣彰化 asia-east1 機房)
# ==============================================================================

echo "=========================================================="
echo "   MyMoney 本機手動部署至 Google Cloud Run (零暫存費方案)  "
echo "   💡 提示：日常上線建議直接 git push origin main 觸發 CI/CD"
echo "=========================================================="

# 1. 檢查 Docker 與 gcloud 指令
if ! command -v docker &> /dev/null || ! docker info &> /dev/null; then
    echo "❌ 錯誤：本機 Docker Desktop 未啟動。請先啟動 Docker，或改用 git push origin main 由 GitHub Actions 免費雲端部署。"
    exit 1
fi

if ! command -v gcloud &> /dev/null; then
    if [ -x "$HOME/google-cloud-sdk/bin/gcloud" ]; then
        export PATH="$HOME/google-cloud-sdk/bin:$PATH"
    else
        echo "❌ 錯誤：找不到 gcloud CLI，請先安裝 Google Cloud SDK。"
        exit 1
    fi
fi

# 2. 檢查 Google Cloud 登入狀態
echo "🔑 檢查 Google Cloud 登入狀態..."
ACTIVE_ACCOUNT=$(gcloud auth list --filter=status:ACTIVE --format="value(account)" 2>/dev/null || echo "")

if [ -z "$ACTIVE_ACCOUNT" ]; then
    echo "⚠️ 尚未登入 Google Cloud 帳戶，現在啟動登入授權流程..."
    gcloud auth login --no-launch-browser
fi

# 3. 設定 GCP 專案、地區與映像檔路徑
DEFAULT_PROJECT="test-app-513707"
if [ -t 0 ]; then
    read -p "請確認您的 GCP Project ID [預設: ${DEFAULT_PROJECT}]: " GCP_PROJECT
fi
GCP_PROJECT=${GCP_PROJECT:-$DEFAULT_PROJECT}
gcloud config set project "$GCP_PROJECT"

SERVICE_NAME="mymoney-app"
REGION="asia-east1"
REPO_HOST="${REGION}-docker.pkg.dev"
IMAGE_TAG=$(git rev-parse --short HEAD 2>/dev/null || date +%Y%m%d%H%M%S)
FULL_IMAGE="${REPO_HOST}/${GCP_PROJECT}/cloud-run-source-deploy/${SERVICE_NAME}:${IMAGE_TAG}"

echo "📍 目標專案: $GCP_PROJECT"
echo "📍 目標地區: $REGION (台灣彰化機房)"
echo "📍 映像標籤: $FULL_IMAGE"
echo "🔒 費用防線: 直接推送映像檔 (不經 Cloud Storage 原始碼桶)，實例限制 0 ~ 1 台"

# 4. 本機建置 linux/amd64 生產映像檔並推送至 Artifact Registry
echo ""
echo "🐳 正在建置並推送生產容器映像檔..."
gcloud auth configure-docker "$REPO_HOST" --quiet
docker buildx build --platform linux/amd64 -t "$FULL_IMAGE" --push .

# 5. 部署至 Cloud Run (保留雲端既有環境變數，鎖定免費配額)
echo ""
echo "🚀 正在更新 Cloud Run 服務..."
gcloud run deploy "$SERVICE_NAME" \
    --image "$FULL_IMAGE" \
    --platform managed \
    --region "$REGION" \
    --project "$GCP_PROJECT" \
    --allow-unauthenticated \
    --min-instances 0 \
    --max-instances 1 \
    --memory 512Mi \
    --cpu 1 \
    --port 8080

SERVICE_URL=$(gcloud run services describe "$SERVICE_NAME" --platform managed --region "$REGION" --project "$GCP_PROJECT" --format 'value(status.url)')

echo ""
echo "=========================================================="
echo "🎉 部署完成！線上正式網址："
echo "$SERVICE_URL"
echo "=========================================================="
