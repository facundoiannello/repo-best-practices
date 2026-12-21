---
standard: LAYER-3
doc_type: rfc
date: 2026-01-01
---

# {{SERVICE_NAME}}: Architecture RFC Template

**Bottom line:** Replace this line with your core decision in one plain sentence.

**Review ask:** Approve the proposed design or comment on open trade-offs before implementation.

---

## 1. Decision Summary

| Dimension | Proposed Choice | Impact |
| :--- | :--- | :--- |
| **Owner** | {{OWNER_TEAM}} | Owns rollout and post-deploy verification. |
| **Rollback** | `{{ROLLBACK_COMMAND}}` | Restores prior stable release cleanly. |
| **Risk Level** | Low | Keeps API and schema backward-compatible. |

---

## 2. Design Details

<details>
<summary><strong>Context &amp; Constraints</strong> — Why this change solves the current bottleneck</summary>

- **Problem:** State the verified bottleneck in one active sentence.
- **Constraint:** Keep zero downtime and backward-compatible data contracts.
- **Success check:** Verify latency and error budget remain green after rollout.

</details>

<details>
<summary><strong>Rejected Alternatives</strong> — Why we dropped higher-risk options</summary>

- **Option A (Rewrite):** Adds high migration risk with no clear speed gain.
- **Option B (No change):** Leaves the bottleneck unresolved as traffic grows.

</details>

<details>
<summary><strong>Rollout &amp; Rollback Plan</strong> — Staged release steps and instant recovery</summary>

- **Step 1:** Record the current `rollback_sha` before deploying changes.
- **Step 2:** Deploy to staging and run `node scripts/verify.mjs`.
- **Step 3:** Promote to production and check `/healthz` within 120 seconds.

</details>
