# Project State

## Current Position
- **Phase**: 0 of 5 (not started)
- **Status**: Initialized — ready for `/triad:plan 1`
- **Last Activity**: Project initialization (2026-12-15)

## Progress
```
[....................] 0% — 0/16 plans complete
```

## Recent Decisions
- Approach B: pnpm monorepo (apps/server, apps/web, packages/shared) in one container
- Fastify + @fastify/websocket, Drizzle + better-sqlite3 (WAL)
- React + Vite + Tailwind + vite-plugin-pwa
- MCP over Streamable HTTP at /mcp with a per-session bearer token, passed by inline --mcp-config
- Orchestrator turns use claude -p --resume <session_id>
- Orchestrator defaults to Claude
- Every project gets a private GitHub remote via gh with GH_TOKEN from .env
- Merges always wait for user approval
- Approval-gated MCP tools return pending and create an Approval row

## Next Action
Run `/triad:plan 1` to begin Phase 1: Foundation
