---
id: RBP-06
title: Cheap Live Previews and Rollback-Point-First Releases
version: 1.0.0
applies_to: [web-ui, backend, apis, deployable-services]
enforced_by: [rbp-audit, deploy-workflow, runbook-check]
---

# RBP-06: Cheap Live Previews and Rollback-Point-First Releases

Shipping blind to production turns minor mistakes into outages. Every deployable repository MUST provide cheap ephemeral PR previews, record a verified rollback point before every production release, and run an automated post-deploy health verification immediately after traffic shifts.

## 1. Hard Invariants

Every deployable web app, API, or service MUST follow these rules:

- **PR-01 (Cheap Ephemeral Previews):**
  - Every pull request touching app code MUST produce a disposable preview URL (or local containerized preview environment) using non-production credentials and isolated data.
  - Preview environments MUST auto-destroy when the PR closes or merges so idle infrastructure costs stay near zero.

- **PR-02 (Rollback Point First):**
  - Before promoting a new release to production, the release pipeline MUST record the currently live known-good deployment ID or commit SHA (`rollback_sha`).
  - MUST NOT deploy a production release unless a verified single-command rollback path exists and is documented in `runbooks/`.

- **PR-03 (Expand-and-Contract Schema Safety):**
  - Database and API migrations MUST stay backward-compatible across at least two consecutive releases (expand new columns/fields first, backfill, switch readers, contract old columns in a later PR).
  - MUST NOT ship destructive drop/rename migrations in the same release as application code changes, because doing so breaks instant rollback.

- **PR-04 (Post-Deploy Verification Gate):**
  - Every production release MUST run an automated post-deploy smoke check (`/healthz`, critical route HTTP 200, key API contract assertion) within `120s` of promotion.
  - If post-deploy verification fails, the pipeline MUST halt promotion or trigger an automatic Class A rollback to `rollback_sha`.

- **PR-05 (Immutable Artifacts and SHA Traceability):**
  - Production deployments MUST expose the running `deploy_sha` via health headers, build metadata, or structured logs so alerts (`RBP-07`) correlate errors to the exact release.

---

## 2. Bad vs. Good Examples

### Release Sequence (PR-02, PR-04)

```text
BAD:
  1. Push directly to main.
  2. Run destructive ALTER TABLE DROP COLUMN during deploy.
  3. Notice 500 errors 20 minutes later with no recorded rollback SHA.

GOOD:
  1. PR deploys an isolated preview URL and passes smoke + visual checks.
  2. Release script records rollback_sha=$(current_prod_sha) before promotion.
  3. Deploy promotes immutable build artifact tagged with deploy_sha.
  4. Post-deploy smoke test checks /healthz + critical route within 60s.
  5. Any smoke failure triggers immediate rollback to rollback_sha.
```

### Minimal Post-Deploy Smoke Check

```bash
#!/usr/bin/env bash
set -euo pipefail

TARGET_URL="${1:?Usage: post-deploy-check.sh <url>}"
EXPECTED_SHA="${2:-}"

STATUS=$(curl -sS -o /tmp/health.json -w "%{http_code}" "${TARGET_URL}/healthz")
if [ "$STATUS" != "200" ]; then
  echo "[RBP-06] Health check failed with HTTP ${STATUS}. Trigger rollback to rollback_sha."
  exit 1
fi

if [ -n "$EXPECTED_SHA" ] && ! grep -q "$EXPECTED_SHA" /tmp/health.json; then
  echo "[RBP-06] Deployed SHA mismatch on ${TARGET_URL}/healthz."
  exit 1
fi
```

---

## 3. Required Repo Artifacts

Every deployable repository MUST include:

1. **Rollback Procedure** documented in `runbooks/README.md` (or `runbooks/rb-rollback.md`) specifying how `rollback_sha` is captured and executed.
2. **CI Gate Before Release** in `.github/workflows/ci.yml` so broken builds cannot merge to `main`.
3. **Preview & Rollback Checklist** reflected in `REVIEW.md` and `alerts/catalog.json` (`deploy_sha` / `rollback_sha` fields per `RBP-07`).

---

## 4. Automated Checks (`rbp audit`)

`rbp audit` verifies:

| Check ID | What It Checks | Remediation Printed on Failure |
| :--- | :--- | :--- |
| `RBP-06a` | `runbooks/README.md` exists and documents rollback / `rollback_sha` procedure | `[RBP-06] Missing rollback guidance in runbooks/README.md. -> Fix: Copy templates/base/runbooks/README.md and document rollback_sha recovery.` |
| `RBP-06b` | Primary CI workflow runs verification before any deploy or merge gate | `[RBP-06] CI workflow does not invoke scripts/verify.mjs. -> Fix: Add node scripts/verify.mjs step to .github/workflows/ci.yml.` |

---

## 5. Agent Verification Before PR

Before declaring a deployable feature or infrastructure change ready, run:

```bash
rbp audit
node scripts/verify.mjs
```

Verify the PR preview URL responds with HTTP `200`, confirm zero destructive same-release schema drops, and verify the rollback command is documented in `runbooks/README.md`.
