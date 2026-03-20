#!/usr/bin/env bash
# Claude Anywhere 服务端部署脚本（Rocky Linux / RHEL / CentOS）
# 用法：bash deploy.sh

set -euo pipefail

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
CYAN='\033[0;36m'
BOLD='\033[1m'
RESET='\033[0m'

# ─── 系统检测 ────────────────────────────────────────────────────────────────

if [ ! -f /etc/os-release ]; then
  echo -e "${RED}[ERROR]${RESET} 无法识别操作系统（缺少 /etc/os-release）" >&2
  exit 1
fi

source /etc/os-release

case "$ID" in
  rhel|centos|rocky|almalinux|fedora) ;;
  *)
    echo -e "${RED}[ERROR]${RESET} 此脚本仅支持 RHEL / CentOS / Rocky Linux / AlmaLinux / Fedora" >&2
    echo -e "        当前系统：${ID} ${VERSION_ID:-}" >&2
    echo -e "        如需在其他系统部署，请手动安装 Node.js 并运行 npm install && npm run build" >&2
    exit 1
    ;;
esac

if ! command -v systemctl &>/dev/null; then
  echo -e "${RED}[ERROR]${RESET} 此脚本依赖 systemd，当前系统不支持" >&2
  exit 1
fi


YELLOW='\033[1;33m'
RED='\033[0;31m'
CYAN='\033[0;36m'
BOLD='\033[1m'
RESET='\033[0m'

info()    { echo -e "${CYAN}[INFO]${RESET}  $*"; }
success() { echo -e "${GREEN}[OK]${RESET}    $*"; }
warn()    { echo -e "${YELLOW}[SKIP]${RESET}  $*"; }
error()   { echo -e "${RED}[ERROR]${RESET} $*" >&2; }
step()    { echo -e "\n${BOLD}$*${RESET}"; }

# ─── 步骤 1：安装 Node.js ────────────────────────────────────────────────────

step "步骤 1/4  安装 Node.js"

if command -v node &>/dev/null; then
  NODE_MAJOR=$(node -e "console.log(parseInt(process.versions.node.split('.')[0]))")
  if [ "$NODE_MAJOR" -ge 18 ]; then
    warn "Node.js $(node -v) 已安装，跳过"
  else
    warn "Node.js 版本过低（$(node -v)），升级到 Node.js 20..."
    sudo dnf module reset nodejs -y
    sudo dnf module enable nodejs:20 -y
    sudo dnf install nodejs -y
    success "Node.js $(node -v) 安装完成"
  fi
else
  info "安装 Node.js 20..."
  sudo dnf module enable nodejs:20 -y
  sudo dnf install nodejs -y
  success "Node.js $(node -v) 安装完成"
fi

# ─── 步骤 2：安装 npm 依赖并构建 ────────────────────────────────────────────

step "步骤 2/3  安装依赖并构建"

info "npm install（含 devDependencies 用于构建）..."
npm install

info "npm run build..."
npm run build

info "清理 devDependencies..."
npm prune --omit=dev
success "构建完成"

# ─── 步骤 3：配置环境变量 ────────────────────────────────────────────────────

step "步骤 3/3  配置环境变量"

if [ -f ".env" ]; then
  warn ".env 已存在，跳过复制"
else
  cp .env.example .env
  success ".env 已从 .env.example 创建"
fi

# 检查必填变量
REQUIRED_VARS=("REDIS_HOST" "REDIS_PORT")
MISSING_VARS=()
for var in "${REQUIRED_VARS[@]}"; do
  value=$(grep -E "^${var}=" .env | cut -d'=' -f2- | tr -d '"' | tr -d "'" || true)
  if [ -z "$value" ] || [[ "$value" == *"your_"* ]]; then
    MISSING_VARS+=("$var")
  fi
done

if [ ${#MISSING_VARS[@]} -gt 0 ]; then
  echo ""
  warn "请先编辑 .env，填入以下变量后重新运行脚本："
  for var in "${MISSING_VARS[@]}"; do
    echo -e "    ${YELLOW}${var}${RESET}"
  done
  echo ""
  echo -e "  示例："
  echo -e "    REDIS_HOST=your_redis_host"
  echo -e "    REDIS_PORT=6379"
  echo -e "    REDIS_PASSWORD=your_password"
  exit 1
fi

success ".env 配置检查通过"

# ─── 完成 ────────────────────────────────────────────────────────────────────

PORT_VALUE=$(grep -E "^PORT=" .env | cut -d'=' -f2- | tr -d '"' | tr -d "'" || echo "3000")
PORT_VALUE=${PORT_VALUE:-3000}

echo ""
echo -e "${GREEN}${BOLD}✓ 环境部署完成！${RESET}"
echo ""
echo -e "  接下来使用 service.sh 管理服务："
echo ""
echo -e "    启动全部（server + worker）：${CYAN}bash service.sh start${RESET}"
echo -e "    只启动 server：             ${CYAN}bash service.sh start server${RESET}"
echo -e "    查看运行状态：              ${CYAN}bash service.sh status${RESET}"
echo -e "    查看日志：                  ${CYAN}bash service.sh logs server${RESET}"
echo ""
echo -e "  Server 地址：${CYAN}http://$(hostname -I | awk '{print $1}'):${PORT_VALUE}${RESET}"
echo ""
