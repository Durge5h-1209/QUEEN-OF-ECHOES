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

- **queen-of-echoes** (`artifacts/queen-of-echoes`, `/`) — "Queen of Echoes" 2D browser action game. Player controls the queen boss; the knight is an adaptive AI bot that learns from the queen's attack habits and grows stronger across 10 levels. Knight progression: L1–3 sword only (5% queen-HP damage); L4–6 add jump, 20% dodge chance, +25% HP, and a poison bow (5-arrow volley, 5% direct + 15% DoT after 3s); L7+ add a fireball magic cast (12% queen-HP); L10 knight HP = 1.5× queen HP. Single-page React + HTML Canvas, no backend. Queen rendered from `src/assets/queen_idle.png`. Knight rendered from a per-state sprite set (`knight_idle.png`, `knight_walk.png`, `knight_attack.png`, `knight_jump.png`, `knight_roll.png`, `knight_bow.png`) all sliced from the generated sprite sheet `attached_assets/generated_images/knight_sprite_sheet_v3.png`, background-keyed with sharp. The renderer picks a sprite per knight state (idle/walk-step animation while approaching/retreating, attack pose during sword swing, bow pose during shot, tucked-roll pose during dodge, idle pose with cyan halo during cast). All sprites are scaled to a fixed display height while preserving aspect ratio. Backdrop is a dark castle interior (stone walls, hanging banners, arched moonlit window, columns, flickering torches). Knight visual upgrades: dark/gold tint overlay on the sprite from L4, cyan magic halo and casting orb at L7+.
