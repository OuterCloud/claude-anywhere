# Contributing to Claude Anywhere

Thanks for your interest in contributing! This guide covers how to set up the
project, the coding standards we follow, and the checks your changes must pass.

## Development setup

Requirements: Node.js >= 20 and (for the Web UI / Worker gateway) a Redis instance.

```bash
git clone https://github.com/OuterCloud/claude-anywhere.git
cd claude-anywhere
npm install
cp .env.example .env   # fill in the values you need
```

Depending on what you're working on:

```bash
npm run dev:server   # Web UI + API
npm run dev:worker   # Claude Code CLI worker
npm run dev:feishu   # Feishu (Lark) AI agent
```

## Project layout

| Path         | Responsibility                                                     |
| ------------ | ------------------------------------------------------------------ |
| `src/`       | Web UI/Worker gateway (server, worker, queue, dispatcher, executor)|
| `src/feishu` | Lark `WSClient` connection, event parsing, message sending         |
| `src/agent`  | Agent SDK engine, session manager, system prompt, safety sandbox   |
| `src/memory` | SQLite conversation history, user profiles, knowledge store        |

## Coding standards

- **TypeScript strict mode.** No `any` — use `unknown` and narrow. All exported
  functions need explicit return types (enforced by ESLint).
- **Naming.** Files `kebab-case`; types/interfaces `PascalCase`; functions/vars
  `camelCase`; constants `UPPER_SNAKE_CASE`.
- **Docs.** Every exported function/class/interface gets a JSDoc comment.
- **Errors.** Wrap fallible work in `try/catch`; never swallow errors silently
  (at minimum log them with context).
- **Secrets.** Read all credentials (tokens, secrets, keys) from environment
  variables — never hard-code them. Logs are redacted for `token`/`secret`/
  `key`/`password` fields; keep it that way.
- **Do not commit** company-internal or personal data. Local-only directories
  such as `context/`, `docs/`, `data/`, and `knowledge/*.md` are git-ignored on
  purpose.

## Testing

Tests live next to the code they cover as `*.test.ts` and run on
[Vitest](https://vitest.dev/) with property-based tests via
[fast-check](https://github.com/dubzzz/fast-check).

- Add or update tests for any new feature or bug fix.
- Mock only external dependencies (network, child processes, filesystem, SDKs) —
  never mock the module under test.
- Keep tests order-independent; each test must pass in isolation.

```bash
npm test                 # run once
npx vitest               # watch mode
```

## Verification before opening a PR

Run the full check suite in this order and make sure every step is green
(this is exactly what CI runs):

```bash
npx tsc --noEmit                          # 1. type check
npm run lint                              # 2. eslint (--max-warnings=0)
npm test                                  # 3. vitest
```

## Pull requests

- Branch from `master` using a descriptive name (`feat/...`, `fix/...`).
- Keep the PR focused; describe **what** changed, **why**, and **how you tested**.
- Ensure CI passes. PRs that fail type-check, lint, or tests won't be merged.

## Commit messages

Follow [Conventional Commits](https://www.conventionalcommits.org/):
`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`, etc.
