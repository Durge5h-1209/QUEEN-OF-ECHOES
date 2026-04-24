# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.

## Artifacts

- **queen-of-echoes** (`artifacts/queen-of-echoes`, `/`) — "Queen of Echoes" 2D browser action game. Player controls the queen boss; the knight is an adaptive AI bot that learns from the queen's attack habits and grows stronger across 10 levels (HP, damage, shield at L3, bow at L4, double-jump at L6). Single-page React + HTML Canvas, no backend. Queen rendered from a custom sprite (`src/assets/queen_idle.png`, background-removed) on a dark castle interior backdrop (stone walls, hanging banners, arched moonlit window, columns, flickering torches).
