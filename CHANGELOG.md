# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Feishu (Lark) AI Agent mode** (`src/feishu`, `src/agent`, `src/memory`): an
  autonomous agent reachable from Feishu chat over a WebSocket long connection
  (no public IP required). It holds multi-turn conversations, uses the Claude
  Agent SDK toolchain, and persists memory across sessions.
  - `src/feishu` — Lark `WSClient` connection, event parsing/dedup, message sending.
  - `src/agent` — Agent SDK engine, session manager, system-prompt builder, and a
    permission-scoped safety sandbox (command blocklist, path allowlist, tool gating).
  - `src/memory` — SQLite-backed conversation history, user profiles, and a
    knowledge store the agent can grow by writing Markdown files.
- New `npm run dev:feishu` / `npm run start:feishu` scripts.
- Configuration for Feishu / Agent / memory / permissions / sandbox, with
  mode-aware environment validation (`validateEnvVars`).
- Unit and property-based tests for the safety sandbox, context loader, system
  prompt, memory stores, knowledge files, and config parsing.
- GitHub Actions CI (type-check, lint, test on Node 18 & 20).
- `CONTRIBUTING.md` guide.

### Changed

- `.gitignore` now excludes local-only `context/`, `docs/`, `data/`, and
  `knowledge/*.md` to keep internal/personal notes out of version control.

## [1.0.0]

### Added

- Remote gateway for Claude Code CLI: mobile-first Web UI, Bearer-token auth,
  Redis task queue, local Worker executing the CLI, task history, adaptive
  polling, LLM-based safety checker, and project/shortcut dropdowns.
- `service.sh` / `deploy.sh` operational scripts.
