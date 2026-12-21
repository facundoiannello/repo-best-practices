# {{SERVICE_NAME}} — Agent Guide

Keep this file concise (`<= 250` lines). Move repeatable rules into `scripts/verify.mjs` and CI (`RBP-03`).

## Quick Commands
- Verify everything locally: `node scripts/verify.mjs`
- Run synthetic alert drill: `node scripts/alert-self-test.mjs --dry-run`
- Audit against standards: `rbp audit --dir .`

## Repository Map
- `REVIEW.md` — Architectural taste, invariants, and PR rejection triggers (`RBP-04`)
- `.claude/settings.json` — Fail-closed secret and destructive command deny rules (`RBP-03`, `RBP-08`)
- `alerts/catalog.json` & `runbooks/` — Central alert registry and runbooks (`RBP-07`)
- `registry/failures.json` — Recurring failure log enforcing the Rule of Two (`RBP-04`)
- `scripts/verify.mjs` — Single verification entrypoint shared by local dev and CI (`RBP-03`)

## Hard Guardrails
- **Security (`RBP-08`):** Fail closed on missing auth/env secrets. Never commit `.env` files or secrets.
- **Releases (`RBP-06`):** Record `rollback_sha` before production promotion and verify `/healthz` after deploy.
- **Alerts (`RBP-07`):** Register every `alert_id` in `alerts/catalog.json` with a matching runbook in `runbooks/`.
- **Local Resources & Browser Policy (`RBP-09`):** Follow the 3-tier browser hierarchy (Tier 0 HTTP -> Tier 1 Lightpanda -> Tier 2 shared Chromium tabs only for visuals, always closed on exit). Cap test workers (`--test-concurrency=2` / `--maxWorkers=2` / `pytest -n 2`).
- **Human-Efficient Docs (`RBP-10`):** Use LAYER-3 (10s Layer 0 bottom line, `<= 7` Layer 1 blocks, default-closed `<details>` Layer 2 toggles, `>= 80%` ASD-STE100) for scan-first RFCs, ADRs, postmortems, policies, and trackers (exclude linear tutorials and legal prose).
- **Rule of Two (`RBP-04`):** Any failure class occurring twice MUST be promoted into automated enforcement in `scripts/verify.mjs` or CI and logged in `registry/failures.json`.
