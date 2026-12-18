# {{SERVICE_NAME}} — Runbooks and Rollback Guide

Every alert registered in `alerts/catalog.json` MUST map to a runbook file in this directory (`RBP-07`).

## Standard Rollback Procedure (`RBP-06`)
1. Record the live known-good release ref (`rollback_sha`) before every production deployment.
2. If post-deploy verification (`/healthz` or critical route smoke check) fails within `120s`, immediately execute:
   ```bash
   {{ROLLBACK_COMMAND}}
   ```
3. Verify `/healthz` returns HTTP `200` on `rollback_sha` before resuming feature work.
4. Log any recurring incident in `registry/failures.json` and close P0/P1 incidents with a Harness Upgrade PR (`RBP-04`, `RBP-07`).

## Creating a New Runbook
Copy `runbooks/TEMPLATE.md` to `runbooks/<runbook_id>.md` and register its `alert_id` in `alerts/catalog.json`.
