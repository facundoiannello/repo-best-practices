---
name: rbp-alerts
description: Enforce central alerting, catalog-to-runbook parity, 3-tier graduated self-healing (Class A/B/C), silence detection, synthetic fire drills, and Rule-of-Two harness upgrades (RBP-07, RBP-04). Use when adding services, crons, webhooks, pipelines, or fixing production incidents.
metadata:
  version: "1.0.0"
---

# rbp-alerts

Before adding a failure-prone integration/job or closing a production incident, read `standards/07-alerts-and-self-healing.md` and `standards/04-review-and-adrs.md`.

## Non-Negotiable Rules
1. Route all operational alerts to one central hub using the standard JSON envelope (`alert_id`, `fingerprint`, `severity`, `remediation_class`, `deploy_sha`, `runbook_id`, `observed_at`, `evidence_url`).
2. Register every `alert_id` in `alerts/catalog.json` and maintain its matching `runbooks/<runbook_id>.md` file.
3. Bound every Class A auto-heal with idempotency, reversibility, `cooldown_seconds > 0`, and `max_auto_actions_per_window >= 1`; always run **Detect -> Investigate -> Act -> Verify**. Set `max_auto_actions_per_window: 0` for Class C.
4. Add silence detection (`expected_interval_seconds`) to every recurring job, sync stream, and webhook receiver.
5. Verify alert delivery end-to-end with `node scripts/alert-self-test.mjs --dry-run`.
6. Close every P0/P1 incident and every repeated failure (Rule of Two in `registry/failures.json`) with an enforced Harness Upgrade PR — never prose advice.

## Done Gate
Run both commands and confirm zero errors before reporting done:
```bash
rbp audit --dir .
node scripts/alert-self-test.mjs --dry-run
```
