# Claude Anywhere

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

## Prerequisites

- Node.js >= 18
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

## Environment Variables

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

## License

[MIT](LICENSE)
