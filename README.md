# Claude Anywhere

[![CI](https://github.com/OuterCloud/claude-anywhere/actions/workflows/ci.yml/badge.svg)](https://github.com/OuterCloud/claude-anywhere/actions/workflows/ci.yml)

Remote gateway for [Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code) — submit tasks from your phone or any browser, execute on your local machine.

## How It Works

```
Phone / Browser (any network)
    ↓ POST /tasks
Server (your server, always-on)
    ↓ Redis queue
Worker (your local machine)
    ↓ Claude Code CLI
    ↓ result → Redis
Phone / Browser (polling)
```

The **Server** hosts a Web UI and API, pushing tasks into a Redis queue. The **Worker** runs on your local machine (where Claude Code CLI is installed), polls the queue, executes tasks, and writes results back. Your phone polls for results.

## Features

- 📱 Mobile-first Web UI with dark theme
- 🎤 Voice input (long-press to talk, requires HTTPS)
- 🔐 Bearer token authentication
- 🛡️ LLM-based safety checker before CLI execution (configurable)
- 📋 Task history with pagination
- ⚡ Adaptive polling (fast initially, then slower)
- 🔧 Project & shortcut command dropdowns (configurable via JSON)
- 📦 Queue overflow protection (max 50 tasks, 10min TTL)
- 🤖 **Feishu (Lark) AI Agent mode** — chat with an autonomous agent that reads/edits code, runs commands, and remembers context across conversations (see below)

## Prerequisites

- Node.js >= 20
- Redis instance
- [Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code) installed and authenticated (Worker only)

## Quick Start

```bash
git clone https://github.com/OuterCloud/claude-anywhere.git
cd claude-anywhere
npm install
```

### Configure

```bash
cp .env.example .env
# Edit .env — fill in Redis connection info and AUTH_TOKEN
```

Optional: set up project shortcuts and workspace context:

```bash
cp projects.example.json projects.local.json
cp workspace.md workspace.local.md
# Edit both files with your project paths and preferences
```

### Run with service.sh (recommended)

`service.sh` auto-detects source changes and rebuilds as needed.

```bash
# Start both server + worker
bash service.sh start

# Start individually
bash service.sh start server
bash service.sh start worker

# Stop / restart / status
bash service.sh stop
bash service.sh restart
bash service.sh status

# View logs
bash service.sh logs server
```

### Run manually

```bash
npm run build

# Server (deploy to your always-on machine)
npm run start:server

# Worker (run on your local dev machine)
npm run start:worker
```

### Deploy to Linux server

For Rocky Linux / RHEL / CentOS, use the one-click deploy script:

```bash
bash deploy.sh
# Then use service.sh to start
```

## Feishu (Lark) AI Agent Mode

Besides the Web UI gateway, Claude Anywhere can run as an **autonomous AI agent inside Feishu (Lark)**. Instead of one-shot task forwarding, the agent holds multi-turn conversations, uses the full Claude Agent SDK toolchain (Read / Write / Edit / Bash / Glob / Grep / WebSearch), and persists memory across sessions.

```
Feishu chat / @bot
    ↓ WebSocket long connection (no public IP needed)
Event Handler  → parse message, identify user, dedup
    ↓
Memory Loader  → recent conversation + learned knowledge + project context
    ↓
Agent Engine (Claude Agent SDK)  → streaming, session resume, permission-scoped tools
    ↓
Memory Writer  → store conversation; agent can write knowledge to ./knowledge/*.md
    ↓
Reply  → answer back in the Feishu chat
```

This mode is **independent of the Redis/Worker gateway** — it does not require `REDIS_HOST` or `AUTH_TOKEN`.

### Modules

| Module        | Responsibility                                                        |
| ------------- | --------------------------------------------------------------------- |
| `src/feishu`  | Lark `WSClient` connection, event parsing, message sending            |
| `src/agent`   | Agent SDK engine, session manager, system-prompt builder, safety sandbox |
| `src/memory`  | SQLite-backed conversation history, user profiles, knowledge store    |

### Setup

1. Create an app in the [Feishu Open Platform](https://open.feishu.cn/) and obtain its **App ID** and **App Secret**.
2. Enable **bot** capability and grant messaging scopes (read/receive messages, send messages).
3. Subscribe to the `im.message.receive_v1` event using **long connection** mode (no webhook URL / public IP required).
4. Fill the Feishu variables in `.env` (see the environment table below).

### Run

```bash
# Development (ts-node)
npm run dev:feishu

# Production
npm run build
npm run start:feishu
```

### In-chat commands

| Command  | Description                          |
| -------- | ------------------------------------ |
| `/help`  | Show available commands              |
| `/reset` | Reset the current conversation       |
| any text | Sent to the AI agent for processing  |

### Permissions & safety

- `AUTHORIZED_USERS` — allowlist of Feishu `open_id`s (empty = everyone allowed).
- `ADMIN_USERS` — admins get the full toolchain with only extreme-destructive commands blocked.
- Non-admin users are restricted to `ALLOWED_WORK_DIRS`, and dangerous commands (`rm -rf`, `sudo`, `curl | bash`, reading `.env`/`.ssh`, etc.) are blocked by a `PreToolUse` hook.
- The agent can grow its own knowledge base by writing Markdown files under `KNOWLEDGE_PATH`.

> **Security note:** if `AUTHORIZED_USERS` is left empty, **anyone** who can message the bot can run the agent. Set an allowlist before exposing the bot to a shared workspace.

## Environment Variables

### Web UI / Worker gateway

| Variable                 | Required | Default                     | Description                                    |
| ------------------------ | -------- | --------------------------- | ---------------------------------------------- |
| `REDIS_HOST`             | Yes      | —                           | Redis host                                     |
| `REDIS_PORT`             | No       | `6379`                      | Redis port                                     |
| `REDIS_PASSWORD`         | No       | —                           | Redis password                                 |
| `REDIS_USER`             | No       | —                           | Redis username (ACL, Redis 6+)                 |
| `PORT`                   | No       | `3000`                      | HTTP listen port                               |
| `AUTH_TOKEN`             | Yes      | —                           | Bearer token for API auth                      |
| `CLAUDE_EXEC_TIMEOUT_MS` | No       | `300000`                    | CLI execution timeout (ms)                     |
| `LLM_API_KEY`            | Yes      | —                           | API key for safety checker (OpenAI-compatible) |
| `LLM_API_BASE_URL`       | No       | `https://api.openai.com/v1` | LLM API base URL                               |
| `LLM_MODEL`              | No       | `claude-haiku-4-5-20251001` | Model for safety checks                        |
| `WORKSPACE_FILE`         | No       | `./workspace.md`            | Workspace context file path                    |
| `PROJECTS_FILE`          | No       | `./projects.local.json`     | Project shortcuts config                       |
| `LOG_LEVEL`              | No       | `info`                      | Log level                                      |

### Feishu AI Agent mode

| Variable             | Required | Default            | Description                                              |
| -------------------- | -------- | ------------------ | -------------------------------------------------------- |
| `FEISHU_APP_ID`      | Yes\*    | —                  | Feishu app ID (`cli_...`)                                |
| `FEISHU_APP_SECRET`  | Yes\*    | —                  | Feishu app secret                                        |
| `FEISHU_ENCRYPT_KEY` | No       | —                  | Event encrypt key (if enabled)                           |
| `AGENT_MAX_TURNS`    | No       | `50`               | Max agent iterations per query                           |
| `AGENT_TIMEOUT_MS`   | No       | `600000`           | Agent execution timeout (ms)                             |
| `SQLITE_DB_PATH`     | No       | `./data/memory.db` | SQLite DB path for memory                                |
| `KNOWLEDGE_PATH`     | No       | `./knowledge`      | Directory for the agent's Markdown knowledge base        |
| `CONTEXT_PATH`       | No       | `./context`        | Directory of `.md` files injected as project context     |
| `AUTHORIZED_USERS`   | No       | — (all allowed)    | Comma-separated Feishu `open_id` allowlist               |
| `ADMIN_USERS`        | No       | —                  | Comma-separated admin `open_id`s                         |
| `ALLOWED_WORK_DIRS`  | No       | — (unrestricted)   | Comma-separated dirs the agent may read/write            |

\* Required only when running the Feishu bot (`npm run dev:feishu` / `start:feishu`).

## API

| Method   | Path                         | Description                   |
| -------- | ---------------------------- | ----------------------------- |
| `GET`    | `/`                          | Web UI                        |
| `GET`    | `/health`                    | Health check (public)         |
| `POST`   | `/tasks`                     | Submit task → `{ taskId }`    |
| `GET`    | `/tasks/:id/result`          | Poll task result              |
| `GET`    | `/history?limit=10&offset=0` | Paginated history             |
| `DELETE` | `/history`                   | Clear history                 |
| `GET`    | `/projects`                  | Load project shortcuts config |

All routes except `/health` and `/` require `Authorization: Bearer <token>` header.

## Development

```bash
npx tsc --noEmit          # Type check
npm run lint              # ESLint
npm test                  # Vitest
```

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for setup,
coding standards, and the verification steps your changes must pass. Notable
changes are tracked in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE)
