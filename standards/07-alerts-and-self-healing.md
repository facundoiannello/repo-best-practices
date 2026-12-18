---
id: RBP-07
title: Alerts Everywhere, Self-Healing, and Self-Improving Systems
version: 1.0.0
applies_to: [backend, workers, cron, webhooks, pipelines, integrations]
enforced_by: [rbp-audit, alert-catalog-schema, ci-gate, incident-close-gate]
---

# RBP-07: Alerts Everywhere, Self-Healing, and Self-Improving Systems

Every potential point of failure MUST report to one central alert hub with a standard classification and a documented action path. Self-healing recovers today's incident in minutes. Self-improving removes the failure class permanently.

## 1. Hard Invariants

Every service, scheduled job, webhook handler, and data pipeline MUST follow these rules:

- **AL-01 (Central Hub & Standard Envelope):**
  - MUST route all operational alerts to one central distribution hub configured by the repo or org overlay (never ad-hoc console logs or scattered personal emails).
  - MUST emit every alert using the standard JSON envelope (Section 2) including `alert_id`, `fingerprint`, `severity`, `remediation_class`, `service`, `environment`, `deploy_sha`, `runbook_id`, `summary`, `observed_at`, and `evidence_url`.

- **AL-02 (Alert Catalog as Single Source of Truth):**
  - MUST register every `alert_id` in `alerts/catalog.json`.
  - MUST map every catalog entry to an existing runbook file under `runbooks/<runbook_id>.md`.
  - CI MUST fail if source code emits an unregistered `alert_id` or if a catalog entry points to a missing runbook.

- **AL-03 (3-Tier Graduated Autonomy):**
  - Every alert MUST declare exactly one `remediation_class`:
    - **Class A (`auto_heal`):** Reversible, idempotent recovery only (example: replay missed webhook, clear stale lock, rollback canary to last known-good SHA). MUST enforce a hard rate limit (max `1` auto-action per cooldown window) so an automated healer can never thrash.
    - **Class B (`agent_drafts`):** Agent correlates logs and recent `deploy_sha`, drafts a verified fix PR or exact rollback command, and requests human approval. Agent MUST NOT merge or run destructive production changes without approval.
    - **Class C (`human_only`):** Access, IAM, billing, secret rotation, or business policy decisions. Agent identifies the exact blocker, prints the single required command or link, and stops retrying.

- **AL-04 (Closed-Loop Verification):**
  - Every automated or agent-assisted action MUST follow four steps: **Detect -> Investigate -> Act -> Verify**.
  - After acting, the healer MUST run a post-action health check. If the health check fails, stop retrying and escalate immediately to Class B or Class C with full evidence.

- **AL-05 (Silence Detection / Dead-Man's Switches):**
  - Every recurring job, sync stream, and webhook receiver MUST define `expected_interval_seconds` in `alerts/catalog.json`.
  - The system MUST emit an alert when an expected heartbeat or sync stops arriving, not only when an exception throws.

- **AL-06 (Deploy-Correlated Rollback):**
  - Every production deploy MUST record the previous live SHA/deployment ID before release.
  - Every alert MUST include the current `deploy_sha` so post-release error spikes can trigger immediate rollback to the recorded ref.

- **AL-07 (Deduplication and Cooldowns):**
  - Every alert MUST compute a deterministic `fingerprint` (for example: `<service>:<alert_id>:<resource_key>`).
  - The alert hub MUST group repeated events with the same `fingerprint` during the cooldown window into one thread. Never send an alert storm.

- **AL-08 (Synthetic Fire Drills):**
  - Every repository with production alerts MUST ship a non-destructive self-test script (`scripts/alert-self-test.*`) that emits a tagged synthetic alert in dev/staging and verifies end-to-end delivery.
  - Alerting is not "done" until a synthetic fire drill passes.

- **AL-09 (Self-Improving Loop — Rule of Two):**
  - Every `P0` or `P1` incident MUST close with a **Harness Upgrade PR** that prevents the entire failure class (a new lint rule, schema/contract test, `.claude/settings.json` deny rule, or automated runbook).
  - **Rule of Two:** If the same failure mode or review issue occurs twice, promote it out of prose documentation into enforced CI or harness code.
  - Closing an incident with "be more careful next time" is forbidden.

---

## 2. Standard Alert Envelope (JSON Schema)

```json
{
  "alert_id": "webhook_sync_silent",
  "fingerprint": "sync-worker:webhook_sync_silent:github-events",
  "severity": "P1",
  "remediation_class": "A",
  "service": "sync-worker",
  "environment": "production",
  "deploy_sha": "8eda0f1e820ca1c4cf66aa62f4bba91e6c147921",
  "rollback_sha": "437a6319a11e9d04b27c6e4b10a912a8c4e1200f",
  "runbook_id": "rb-webhook-sync-silent",
  "summary": "No GitHub webhook events received in 900s (expected <= 300s).",
  "observed_at": "2026-12-18T19:45:00Z",
  "evidence_url": "https://logs.example.com/traces/abc123"
}
```

### Severity Definitions

| Severity | Meaning | Response Target |
| :--- | :--- | :--- |
| **P0** | Production down, data corruption, or active security/auth leak | Immediate Class A rollback or instant page |
| **P1** | Core workflow degraded, silent sync, or contract break | Auto-heal or Class B fix PR same day |
| **P2** | Non-blocking error, approaching quota, or flaky background task | Triage next business day |
| **P3** | Informational drift or low-impact warning | Batch in weekly digest |

---

## 3. Copy-Ready Repo Templates

### `alerts/catalog.json`

```json
{
  "schema_version": 1,
  "service": "my-service",
  "hub_target": "${ALERT_HUB_TARGET}",
  "alerts": [
    {
      "alert_id": "webhook_sync_silent",
      "severity": "P1",
      "remediation_class": "A",
      "runbook_id": "rb-webhook-sync-silent",
      "cooldown_seconds": 900,
      "max_auto_actions_per_window": 1,
      "expected_interval_seconds": 300,
      "owner_team": "platform"
    },
    {
      "alert_id": "upstream_auth_expired",
      "severity": "P1",
      "remediation_class": "C",
      "runbook_id": "rb-upstream-auth-expired",
      "cooldown_seconds": 3600,
      "max_auto_actions_per_window": 0,
      "owner_team": "platform"
    }
  ]
}
```

### `runbooks/rb-webhook-sync-silent.md`

```markdown
# Runbook: rb-webhook-sync-silent

- **Alert ID:** `webhook_sync_silent`
- **Severity:** `P1`
- **Remediation Class:** `A` (Auto-Heal, max 1 attempt per 15 minutes)

## 1. Detect
Triggered when no webhook event arrives for more than `900s` (expected `<= 300s`).

## 2. Investigate
1. Check provider status endpoint.
2. Check last 20 webhook deliveries and HTTP status codes.
3. Check whether `deploy_sha` changed in the last 30 minutes.

## 3. Agent Action (Class A)
1. Replay missed events since last cursor using `scripts/replay-webhooks.mjs --since <last_cursor>`.
2. If errors correlate with a deploy in the last 30 minutes, roll back to `rollback_sha`.

## 4. Post-Action Verify
Confirm at least 1 fresh event processes with HTTP `200` and cursor advances within `120s`.
If verification fails, stop retrying and escalate to Class B with logs attached.

## 5. Owner Action (Only on Escalation)
Approve the drafted fix PR or rotate the webhook signing secret if signature validation fails.

## 6. Post-Incident Harness Upgrade (Rule of Two)
If this failure happens twice, add a contract test or CI check before closing the incident.
```

### Optional Private Org Overlay (`.rbp-overlay.json` — kept outside public core)

```json
{
  "ORG_ALERT_CHANNEL": "#ops-alerts",
  "MONITOR_AGENT": "ops-monitor-bot",
  "ROLLBACK_COMMAND_TEMPLATE": "vercel rollback {{rollback_sha}}"
}
```

---

## 4. Bad vs. Good Alert Output

```text
BAD:
  "Error: cron failed"
  (No fingerprint, no deploy SHA, no severity, no runbook, no owner/agent path -> ignored or causes alert storm.)

GOOD:
  "[P1 | Class A] sync-worker: webhook_sync_silent
   Fingerprint: sync-worker:webhook_sync_silent:github-events
   Deploy SHA: 8eda0f1 (rollback: 437a631)
   Runbook: runbooks/rb-webhook-sync-silent.md
   Action taken: Replayed 14 missed events -> Post-heal check PASSED (cursor advanced)."
```

---

## 5. Automated Checks (`rbp audit`)

`rbp audit` verifies:

| Check ID | What It Checks | Remediation Printed on Failure |
| :--- | :--- | :--- |
| `RBP-07a` | `alerts/catalog.json` exists and passes JSON schema validation | `[RBP-07] Missing or invalid alerts/catalog.json. -> Fix: Run rbp init to scaffold templates/base/alerts/catalog.json.` |
| `RBP-07b` | Every `runbook_id` in `alerts/catalog.json` exists under `runbooks/<id>.md` | `[RBP-07] Runbook runbooks/<id>.md is missing for alert <alert_id>. -> Fix: Copy templates/base/runbooks/TEMPLATE.md.` |
| `RBP-07c` | Every `emitAlert("<id>")` call in source code is registered in `alerts/catalog.json` | `[RBP-07] Unregistered alert_id "<id>" in <file>:<line>. -> Fix: Register it in alerts/catalog.json with a runbook.` |
| `RBP-07d` | Every Class A alert declares `cooldown_seconds > 0` and `max_auto_actions_per_window >= 1`; Class C sets `max_auto_actions_per_window: 0` | `[RBP-07] Alert "<id>" violates remediation rate-limit bounds. -> Fix: Set cooldown_seconds and max_auto_actions_per_window.` |
| `RBP-07e` | `scripts/alert-self-test.*` exists | `[RBP-07] Missing synthetic alert fire drill script. -> Fix: Copy templates/base/scripts/alert-self-test.mjs.` |

---

## 6. Agent Verification Before PR

Before marking any backend, cron, webhook, or integration task complete, run:

```bash
rbp audit
node scripts/alert-self-test.mjs --dry-run
```
