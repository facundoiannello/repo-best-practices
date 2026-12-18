---
name: rbp-agent-surface
description: Enforce agent-surface.json manifest integrity, hard-blocked MCP/skill version synchronization, fast deterministic CI gates, and human-gated eval hillclimbing (RBP-02). Use when building or updating MCP servers, agent skills, tool schemas, or eval suites.
metadata:
  version: "1.0.0"
---

# rbp-agent-surface

Before creating or changing MCP tools, skills, prompt contracts, or eval baselines, read `standards/02-agent-surface.md`.

## Non-Negotiable Rules
1. Maintain `agent-surface.json` at the repo root with `schema_version`, `name`, `version`, `skills`, `mcp_servers`, and `evals`.
2. Keep `version` strictly synchronized across `agent-surface.json`, `package.json` (if present), and every skill's `metadata.version` — hard-block CI on any drift.
3. Keep every `SKILL.md` focused and strictly under `100` lines; move full specifications into `standards/`.
4. Label every exposed MCP tool or CLI action with its side-effect class (`read_only`, `idempotent_write`, or `destructive`).
5. Run fast zero-LLM schema and contract checks on every PR; keep LLM eval suites human-gated (`evals.human_gated: true`) and require human approval for baseline promotions.
6. Promote every real-world agent misroute or repeated failure into `registry/failures.json` and an eval regression case.

## Done Gate
Run both commands and confirm zero errors before reporting done:
```bash
rbp audit --dir . --stack agent-surface
node scripts/check-agent-surface.mjs
```
