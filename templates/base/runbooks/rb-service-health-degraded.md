# Runbook: rb-service-health-degraded

- **Alert ID:** `service_health_degraded`
- **Severity:** `P1`
- **Remediation Class:** `A` (Auto-Heal, max 1 attempt per 15 minutes)

## 1. Detect
Triggered when `/healthz` fails consecutive probes or no heartbeat arrives within `300s`.

## 2. Investigate
1. Check recent logs and error rate for `deploy_sha`.
2. Verify upstream connectivity and environment configuration.
3. Check whether a deployment occurred in the last 30 minutes.

## 3. Agent Action (Class A)
1. If errors started right after a deployment, roll back immediately to `rollback_sha` using `{{ROLLBACK_COMMAND}}`.
2. Otherwise restart the unhealthy worker instance once (idempotent).

## 4. Post-Action Verify
Confirm `/healthz` returns HTTP `200` for two consecutive checks within `120s`.
If verification fails, stop retrying and escalate to Class B with logs and `deploy_sha` attached.

## 5. Post-Incident Harness Upgrade (Rule of Two)
If this failure occurs twice, log it in `registry/failures.json` and add a regression check to `scripts/verify.mjs`.
