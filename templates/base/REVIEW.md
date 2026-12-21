# {{SERVICE_NAME}} — Review Philosophy and Invariants

Every pull request MUST be reviewed against this document before merge (`RBP-04`). Non-trivial changes require an independent read-only review pass.

## Core Invariants
1. **Executable Enforcement (`RBP-03`):** Repeatable rules live in `scripts/verify.mjs`, lint checks, or tests — never prose-only reminders.
2. **Fail-Closed Security (`RBP-08`):** Auth, webhook signatures, and permissions deny by default when configuration or credentials are absent.
3. **Rollback-Safe Changes (`RBP-06`):** Schema and API changes stay backward-compatible across consecutive releases so instant rollback to `rollback_sha` always works.
4. **Observable Failure Modes (`RBP-07`):** Every new external dependency, cron job, or webhook registers its alerts in `alerts/catalog.json` with a runbook under `runbooks/`.
5. **Visual Discipline (`RBP-05`):** Any UI or HTML output uses semantic light/dark tokens (`styles/tokens.css`), flat `1px` hairline borders, sticky sortable tables, zero amber/yellow slop, zero rounded status pills, and zero `transition: all`.
6. **Resource Hygiene (`RBP-09`):** Tests run with bounded concurrency and scripts clean up temp files, background processes, and browser tabs on exit.
7. **Human-Efficient Docs (`RBP-10`):** Scan-first RFCs, ADRs, postmortems, policies, and trackers follow LAYER-3 (10s Layer 0 bottom line, `<= 7` Layer 1 blocks, default-closed scented `<details>` Layer 2 toggles, `>= 80%` ASD-STE100 clarity).

## Automatic Rejection Triggers
- Missing or bypassed tests for changed behavior.
- Hardcoded secrets, tracked `.env` files, or weakened `.claude/settings.json` deny rules.
- Unregistered `emitAlert(...)` calls or catalog alerts without a runbook.
- Second occurrence of a known failure class without a harness upgrade in `registry/failures.json`.
- Architecture-changing decisions without a short ADR under `docs/adr/`.
- Scan-first technical docs containing intro prose walls, vanity KPI count boxes, or open Layer 2 detail dumps (`RBP-10`).
