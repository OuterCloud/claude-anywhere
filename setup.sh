#!/usr/bin/env bash
# Claude Anywhere 安装引导脚本
# 用法：bash setup.sh

set -euo pipefail

# ─── 颜色输出 ────────────────────────────────────────────────────────────────

GREEN='\033[0;32m'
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

# ─── 步骤 1：检查前置条件 ────────────────────────────────────────────────────

step "步骤 1/4  检查前置条件"

if ! command -v node &>/dev/null; then
  error "未找到 Node.js，请先安装 Node.js >= 18：https://nodejs.org"
  exit 1
fi

NODE_MAJOR=$(node -e "console.log(parseInt(process.versions.node.split('.')[0]))")
if [ "$NODE_MAJOR" -lt 18 ]; then
  error "Node.js 版本过低（当前 $(node -v)），需要 >= 18"
  exit 1
fi
success "Node.js $(node -v)"

# ─── 步骤 2：安装 npm 依赖 ───────────────────────────────────────────────────

step "步骤 2/4  安装 npm 依赖"

if [ -d "node_modules" ] && [ -f "node_modules/.package-lock.json" ]; then
  warn "node_modules 已存在，跳过（如需重装请先删除 node_modules/）"
else
  info "正在运行 npm install..."
  npm install
  success "依赖安装完成"
fi

# ─── 步骤 3：配置环境变量 ────────────────────────────────────────────────────

step "步骤 3/4  配置环境变量"

if [ -f ".env" ]; then
  warn ".env 文件已存在，跳过复制"
else
  cp .env.example .env
  success ".env 文件已从 .env.example 创建"
fi

# 检查必填 Redis 变量是否已填写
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
  warn "以下必填变量尚未配置，请编辑 .env 文件填入真实值："
  for var in "${MISSING_VARS[@]}"; do
    echo -e "    ${YELLOW}${var}${RESET}"
  done
  echo ""
  echo -e "  Redis 配置示例："
  echo -e "    REDIS_HOST=your_redis_host"
  echo -e "    REDIS_PORT=6379"
  echo -e "    REDIS_USER=root"
  echo -e "    REDIS_PASSWORD=your_password"
  echo ""

  read -rp "已完成 .env 配置？按 Enter 继续，或 Ctrl+C 退出后再配置... "

  STILL_MISSING=()
  for var in "${REQUIRED_VARS[@]}"; do
    value=$(grep -E "^${var}=" .env | cut -d'=' -f2- | tr -d '"' | tr -d "'" || true)
    if [ -z "$value" ] || [[ "$value" == *"your_"* ]]; then
      STILL_MISSING+=("$var")
    fi
  done

  if [ ${#STILL_MISSING[@]} -gt 0 ]; then
    error "仍有未配置的必填变量，请先完成配置再运行此脚本"
    exit 1
  fi
fi

success ".env 配置检查通过"

# ─── 步骤 4：构建 ────────────────────────────────────────────────────────────

step "步骤 4/4  构建项目"

NEEDS_BUILD=true
if [ -d "dist" ] && [ -f "dist/server.js" ]; then
  NEWER=$(find src -name "*.ts" -newer dist/server.js 2>/dev/null | head -1)
  if [ -z "$NEWER" ]; then
    warn "dist/ 已是最新，跳过构建"
    NEEDS_BUILD=false
  fi
fi

if [ "$NEEDS_BUILD" = true ]; then
  info "正在运行 npm run build..."
  npm run build
  success "构建完成，输出目录：dist/"
fi

# ─── 完成 ────────────────────────────────────────────────────────────────────

PORT_VALUE=$(grep -E "^PORT=" .env | cut -d'=' -f2- | tr -d '"' | tr -d "'" || echo "3000")
PORT_VALUE=${PORT_VALUE:-3000}

echo ""
echo -e "${GREEN}${BOLD}✓ 所有步骤完成！${RESET}"
echo ""
echo -e "  在${BOLD}公司服务器${RESET}上运行（接收任务 + Web UI）："
echo -e "    ${CYAN}npm run start:server${RESET}"
echo -e "    Web UI：http://0.0.0.0:${PORT_VALUE}"
echo ""
echo -e "  在${BOLD}本地电脑${RESET}上运行（轮询 Redis + 执行 Claude CLI）："
echo -e "    ${CYAN}npm run start:worker${RESET}"
echo ""
