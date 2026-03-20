#!/usr/bin/env bash
# Claude Anywhere 服务管理脚本
# 用法：bash service.sh <命令> [目标]
#
#   目标：server | worker | all（默认 all）
#   命令：start | stop | restart | status | logs
#
# 示例：
#   bash service.sh start           # 启动 server + worker
#   bash service.sh start server    # 只启动 server
#   bash service.sh restart worker  # 重启 worker
#   bash service.sh stop            # 停止全部
#   bash service.sh status          # 查看状态
#   bash service.sh logs server     # 实时查看 server 日志

set -euo pipefail

# ─── 颜色 ────────────────────────────────────────────────────────────────────
GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'
CYAN='\033[0;36m'; BOLD='\033[1m'; RESET='\033[0m'
info()    { echo -e "${CYAN}[INFO]${RESET}  $*"; }
success() { echo -e "${GREEN}[OK]${RESET}    $*"; }
warn()    { echo -e "${YELLOW}[WARN]${RESET}  $*"; }
error()   { echo -e "${RED}[ERROR]${RESET} $*" >&2; }

# ─── 配置 ────────────────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PID_DIR="${SCRIPT_DIR}/.pids"
LOG_DIR="${SCRIPT_DIR}/.logs"
mkdir -p "$PID_DIR" "$LOG_DIR"

SERVER_PID_FILE="${PID_DIR}/server.pid"
WORKER_PID_FILE="${PID_DIR}/worker.pid"
SERVER_LOG="${LOG_DIR}/server.log"
WORKER_LOG="${LOG_DIR}/worker.log"

# ─── 参数解析 ────────────────────────────────────────────────────────────────
CMD="${1:-help}"
TARGET="${2:-all}"

# ─── 工具函数 ────────────────────────────────────────────────────────────────

# 检查 dist/ 是否需要重新编译（src 比 dist 新则重编）
need_build() {
  if [ ! -d "${SCRIPT_DIR}/dist" ] || [ ! -f "${SCRIPT_DIR}/dist/server.js" ]; then
    return 0  # 需要编译
  fi
  # 静态文件目录缺失也需要重新构建
  if [ ! -d "${SCRIPT_DIR}/dist/public" ]; then
    return 0
  fi
  # 找到 src/ 下比 dist/server.js 更新的文件
  if find "${SCRIPT_DIR}/src" -name "*.ts" -newer "${SCRIPT_DIR}/dist/server.js" | grep -q .; then
    return 0  # 需要编译
  fi
  # 检查静态文件是否有更新
  if find "${SCRIPT_DIR}/src/public" -newer "${SCRIPT_DIR}/dist/public/index.html" 2>/dev/null | grep -q .; then
    return 0
  fi
  return 1  # 不需要
}

build_if_needed() {
  if need_build; then
    info "检测到源码变更，重新编译..."
    cd "$SCRIPT_DIR"
    ./node_modules/.bin/tsc 2>/dev/null || tsc
    cp -r "${SCRIPT_DIR}/src/public" "${SCRIPT_DIR}/dist/public"
    success "编译完成"
  else
    info "dist/ 已是最新，跳过编译"
  fi
}

is_running() {
  local pid_file="$1"
  if [ ! -f "$pid_file" ]; then return 1; fi
  local pid
  pid=$(cat "$pid_file")
  kill -0 "$pid" 2>/dev/null
}

do_stop() {
  local name="$1"
  local pid_file="$2"
  if is_running "$pid_file"; then
    local pid
    pid=$(cat "$pid_file")
    kill "$pid" 2>/dev/null || true
    # 等待最多 5 秒
    local i=0
    while kill -0 "$pid" 2>/dev/null && [ $i -lt 10 ]; do
      sleep 0.5; i=$((i + 1))
    done
    if kill -0 "$pid" 2>/dev/null; then
      kill -9 "$pid" 2>/dev/null || true
      warn "${name} 强制终止（SIGKILL）"
    else
      success "${name} 已停止"
    fi
    rm -f "$pid_file"
  else
    warn "${name} 未在运行"
  fi
}

do_start() {
  local name="$1"
  local pid_file="$2"
  local log_file="$3"
  local js_file="$4"

  if is_running "$pid_file"; then
    warn "${name} 已在运行（PID $(cat "$pid_file")），跳过"
    return
  fi

  cd "$SCRIPT_DIR"
  # 加载 .env（如果存在）
  if [ -f "${SCRIPT_DIR}/.env" ]; then
    set -a; source "${SCRIPT_DIR}/.env"; set +a
  fi

  # 检查端口是否已被占用（server 才检查）
  if [ "$js_file" = "server.js" ]; then
    local port="${PORT:-3000}"
    if ss -tlnp 2>/dev/null | grep -q ":${port} " || \
       netstat -tlnp 2>/dev/null | grep -q ":${port} "; then
      error "端口 ${port} 已被占用，请先停止占用该端口的进程："
      echo "  ss -tlnp | grep ${port}"
      echo "  # 若是 systemd 服务：sudo systemctl stop claude-anywhere"
      return 1
    fi
  fi

  nohup node "${SCRIPT_DIR}/dist/${js_file}" >> "$log_file" 2>&1 &
  local pid=$!
  echo "$pid" > "$pid_file"

  # 等待 1 秒确认进程存活
  sleep 1
  if is_running "$pid_file"; then
    success "${name} 已启动（PID ${pid}），日志：${log_file}"
    if [ "$js_file" = "server.js" ]; then
      local port="${PORT:-3000}"
      # 获取本机 IP，兼容 macOS 和 Linux
      local ip
      ip=$(ipconfig getifaddr en0 2>/dev/null || hostname -I 2>/dev/null | awk '{print $1}' || echo "localhost")
      info "Web UI：http://${ip}:${port}"
    fi
  else
    error "${name} 启动失败，查看日志：${log_file}"
    rm -f "$pid_file"
    return 1
  fi
}

show_status() {
  local name="$1"
  local pid_file="$2"
  local log_file="$3"
  if is_running "$pid_file"; then
    local pid
    pid=$(cat "$pid_file")
    echo -e "  ${GREEN}●${RESET} ${BOLD}${name}${RESET}  运行中  PID=${pid}  日志=${log_file}"
  else
    echo -e "  ${RED}○${RESET} ${BOLD}${name}${RESET}  未运行"
  fi
}

# 将 .env.example 中有但 .env 中缺失的 key 自动补入 .env（保留原有值不覆盖）
sync_env() {
  local example="${SCRIPT_DIR}/.env.example"
  local env_file="${SCRIPT_DIR}/.env"
  [ -f "$example" ] || return 0
  [ -f "$env_file" ] || touch "$env_file"

  # 提取 example 中所有 KEY=value 行，过滤掉注释和空行
  local missing
  missing=$(grep -E '^[A-Za-z_][A-Za-z0-9_]*=' "$example" | while IFS= read -r line; do
    key="${line%%=*}"
    grep -q "^${key}=" "$env_file" 2>/dev/null || echo "$line"
  done)

  [ -z "$missing" ] && return 0

  # 追加缺失的行
  echo "$missing" >> "$env_file"

  # 打印补充了哪些 key
  echo "$missing" | while IFS= read -r line; do
    [ -n "$line" ] && info "已补充缺失配置项：${line%%=*}"
  done
  echo ""
}

check_llm_key() {
  # 直接从 .env 文件读取，不依赖当前 shell 环境变量（避免环境变量已设置导致误判）
  local key_in_file=""
  if [ -f "${SCRIPT_DIR}/.env" ]; then
    key_in_file=$(grep "^LLM_API_KEY=" "${SCRIPT_DIR}/.env" 2>/dev/null | cut -d'=' -f2- | tr -d '[:space:]') || true
  fi

  if [ -z "${key_in_file}" ]; then
    echo ""
    warn "未配置 LLM_API_KEY（--dangerously-skip-permissions 模式下必须启用安全审核）"
    echo -e "${CYAN}请输入 LLM_API_KEY（直接回车取消启动）：${RESET}"
    INPUT_KEY=""
    read -r INPUT_KEY || true
    if [ -z "${INPUT_KEY}" ]; then
      error "未输入 LLM_API_KEY，取消启动"
      exit 1
    fi
    # 写入 .env（替换已有空值行，或追加；兼容 GNU/BSD sed）
    if grep -q "^LLM_API_KEY=" "${SCRIPT_DIR}/.env" 2>/dev/null; then
      sed -i.bak "s|^LLM_API_KEY=.*|LLM_API_KEY=${INPUT_KEY}|" "${SCRIPT_DIR}/.env"
      rm -f "${SCRIPT_DIR}/.env.bak"
    else
      echo "LLM_API_KEY=${INPUT_KEY}" >> "${SCRIPT_DIR}/.env"
    fi
    export LLM_API_KEY="${INPUT_KEY}"
    success "LLM_API_KEY 已写入 .env"
  fi

  # 加载完整 .env 供后续进程使用
  if [ -f "${SCRIPT_DIR}/.env" ]; then
    set -a; source "${SCRIPT_DIR}/.env"; set +a
  fi
  info "LLM 安全审核已启用（模型：${LLM_MODEL:-claude-haiku-4-5-20251001}）"
  echo ""
}

cmd_start() {
  build_if_needed
  sync_env
  check_llm_key
  case "$TARGET" in
    server) do_start "server" "$SERVER_PID_FILE" "$SERVER_LOG" "server.js" ;;
    worker) do_start "worker" "$WORKER_PID_FILE" "$WORKER_LOG" "worker.js" ;;
    all)
      do_start "server" "$SERVER_PID_FILE" "$SERVER_LOG" "server.js"
      do_start "worker" "$WORKER_PID_FILE" "$WORKER_LOG" "worker.js"
      ;;
    *) error "未知目标：${TARGET}（可选：server | worker | all）"; exit 1 ;;
  esac
}

cmd_stop() {
  echo ""
  case "$TARGET" in
    server) do_stop "server" "$SERVER_PID_FILE" ;;
    worker) do_stop "worker" "$WORKER_PID_FILE" ;;
    all)
      do_stop "server" "$SERVER_PID_FILE"
      do_stop "worker" "$WORKER_PID_FILE"
      ;;
    *) error "未知目标：${TARGET}"; exit 1 ;;
  esac
}

cmd_restart() {
  cmd_stop
  echo ""
  build_if_needed
  sync_env
  check_llm_key
  case "$TARGET" in
    server) do_start "server" "$SERVER_PID_FILE" "$SERVER_LOG" "server.js" ;;
    worker) do_start "worker" "$WORKER_PID_FILE" "$WORKER_LOG" "worker.js" ;;
    all)
      do_start "server" "$SERVER_PID_FILE" "$SERVER_LOG" "server.js"
      do_start "worker" "$WORKER_PID_FILE" "$WORKER_LOG" "worker.js"
      ;;
    *) error "未知目标：${TARGET}"; exit 1 ;;
  esac
}

cmd_status() {
  echo ""
  echo -e "${BOLD}Claude Anywhere 服务状态${RESET}"
  echo "  ─────────────────────────────────────"
  show_status "server" "$SERVER_PID_FILE" "$SERVER_LOG"
  show_status "worker" "$WORKER_PID_FILE" "$WORKER_LOG"
  echo ""
}

cmd_logs() {
  case "$TARGET" in
    server) tail -f "$SERVER_LOG" ;;
    worker) tail -f "$WORKER_LOG" ;;
    all)
      # 同时 tail 两个文件
      tail -f "$SERVER_LOG" "$WORKER_LOG"
      ;;
    *) error "未知目标：${TARGET}"; exit 1 ;;
  esac
}

cmd_help() {
  echo ""
  echo -e "${BOLD}用法：${RESET}bash service.sh <命令> [目标]"
  echo ""
  echo -e "  ${BOLD}目标${RESET}（可选，默认 all）："
  echo "    server   仅操作 HTTP 服务端"
  echo "    worker   仅操作 Worker（本地执行 Claude CLI）"
  echo "    all      同时操作两者"
  echo ""
  echo -e "  ${BOLD}命令：${RESET}"
  echo "    start    启动（自动检测是否需要重新编译）"
  echo "    stop     停止"
  echo "    restart  重启（自动重新编译）"
  echo "    status   查看运行状态"
  echo "    logs     实时查看日志（Ctrl+C 退出）"
  echo ""
  echo -e "  ${BOLD}示例：${RESET}"
  echo "    bash service.sh start           # 启动 server + worker"
  echo "    bash service.sh start server    # 只启动 server"
  echo "    bash service.sh restart worker  # 重启 worker（会重新编译）"
  echo "    bash service.sh stop            # 停止全部"
  echo "    bash service.sh logs server     # 实时查看 server 日志"
  echo ""
}

# ─── 入口 ────────────────────────────────────────────────────────────────────

case "$CMD" in
  start)   cmd_start ;;
  stop)    cmd_stop ;;
  restart) cmd_restart ;;
  status)  cmd_status ;;
  logs)    cmd_logs ;;
  help|--help|-h) cmd_help ;;
  *)
    error "未知命令：${CMD}"
    cmd_help
    exit 1
    ;;
esac
