# Runbook: <runbook_id>

- **Alert ID:** `<alert_id>`
- **Severity:** `P1`
- **Remediation Class:** `A` (Auto-Heal) | `B` (Agent Drafts) | `C` (Human Only)

## 1. Detect
Describe the metric, error threshold, or silence timeout (`expected_interval_seconds`) that triggers this alert.

## 2. Investigate
1. Check service health endpoint and recent logs.
2. Correlate failure timestamp with `deploy_sha`.
3. Inspect upstream dependency status.

## 3. Action
- **Class A:** Reversible, idempotent recovery command (bounded by cooldown and `max_auto_actions_per_window`).
- **Class B:** Draft fix PR or rollback command for human approval.
- **Class C:** Print the exact single blocker/command for the human owner and stop retrying.

## 4. Post-Action Verify
Confirm health endpoint returns HTTP `200` and normal traffic recovers within `120s`. Escalate immediately if verification fails.

## 5. Post-Incident Harness Upgrade (Rule of Two)
If this failure happens twice, record it in `registry/failures.json` and add an automated check or test before closing.
