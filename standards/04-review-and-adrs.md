---
id: RBP-04
title: Review Philosophy, ADRs, and Failure Registry
version: 1.0.0
applies_to: [all-repos, code-review, architecture, incident-learning]
enforced_by: [rbp-audit, review-md, failure-registry-schema]
---

# RBP-04: Review Philosophy, ADRs, and Failure Registry

Passing unit tests does not prove a change fits the system's architecture or avoids repeating past mistakes. Every repository MUST document its architectural taste in `REVIEW.md`, require an independent read-only review pass on non-trivial changes, record lasting trade-offs in lightweight ADRs, and track recurring failures in a Git-tracked failure registry that enforces the Rule of Two.

## 1. Hard Invariants

Every repository MUST follow these rules:

- **RV-01 (`REVIEW.md` Vision and Invariants):**
  - MUST maintain `REVIEW.md` at the repository root stating product taste, architectural boundaries, non-negotiable invariants, and rejection triggers.
  - Human and agent reviewers MUST evaluate every PR against `REVIEW.md` before approving.

- **RV-02 (Independent Read-Only Review Pass):**
  - Every non-trivial PR (new module, schema change, security boundary, or multi-file refactor) MUST receive an independent review pass by a reviewer or read-only review agent that did not author the diff.
  - The review pass MUST check correctness, failure modes, security boundaries, and `REVIEW.md` alignment — not just syntax style.

- **RV-03 (Lightweight Architecture Decision Records):**
  - Any irreversible or cross-cutting decision (data store choice, auth boundary, API contract, runner architecture) MUST be captured in a short ADR (`docs/adr/NNNN-<slug>.md`, `< 80` lines) covering Context, Decision, Alternatives Considered, and Consequences.
  - MUST NOT leave major architectural rationales buried inside chat threads or closed PR comments.

- **RV-04 (Rule of Two Harness Upgrades):**
  - If the same bug class, review comment, or operational failure occurs twice (`occurrences >= 2`), the team MUST promote a fix into executable harness code (lint check, contract test, `rbp audit` rule, or `.claude/settings.json` deny rule).
  - Prose reminders ("remember to check X") do not satisfy the Rule of Two.

- **RV-05 (Git-Tracked Failure and Learning Registry):**
  - MUST maintain `registry/failures.json` as a lightweight, version-controlled log of recurring failure classes and their corresponding harness upgrades or eval cases.
  - Every entry with `occurrences >= 2` MUST record a non-empty `harness_upgrade` link/path and reach `status: "enforced"` before closing the second occurrence.

---

## 2. Copy-Ready Schema (`registry/failures.json`)

```json
{
  "schema_version": 1,
  "entries": [
    {
      "id": "FAIL-001",
      "title": "Unregistered alert emitted by background worker",
      "pattern": "emitAlert called without matching entry in alerts/catalog.json",
      "occurrences": 2,
      "status": "enforced",
      "harness_upgrade": "rbp audit check RBP-07c",
      "eval_case": "test/cli-audit.test.mjs#unregistered-alert",
      "recorded_at": "2026-12-18"
    }
  ]
}
```

### Lightweight ADR Template (`docs/adr/0001-example.md`)

```markdown
# ADR-0001: <Decision Title>

- **Date:** YYYY-MM-DD
- **Status:** Accepted

## Context
One paragraph describing the problem and constraints.

## Decision
What we chose and why.

## Alternatives Considered
- Option A — rejected because ...
- Option B — rejected because ...

## Consequences
Trade-offs, follow-up checks, and rollback path.
```

---

## 3. Bad vs. Good Examples

### Handling a Repeated Review Mistake (RV-04, RV-05)

```text
BAD:
  PR #14 reviewer: "Please add timeout-minutes to the workflow."
  PR #29 reviewer: "Please add timeout-minutes to the workflow again."
  Outcome: Repeat comment forever.

GOOD:
  On PR #29 (2nd occurrence):
  1. Log FAIL-002 in registry/failures.json (occurrences: 2).
  2. Add check RBP-01c to scripts/verify.mjs / rbp audit.
  3. Set status: "enforced" and harness_upgrade: "scripts/verify.mjs#check-ci-timeout".
```

---

## 4. Required Repo Artifacts

Every repository MUST include:

1. **`REVIEW.md`** at the repository root.
2. **`registry/failures.json`** matching the schema in Section 2.
3. **`docs/adr/`** directory (created on the first architectural decision).

---

## 5. Automated Checks (`rbp audit`)

`rbp audit` verifies:

| Check ID | What It Checks | Remediation Printed on Failure |
| :--- | :--- | :--- |
| `RBP-04a` | `REVIEW.md` exists and contains non-empty review criteria | `[RBP-04] Missing REVIEW.md. -> Fix: Copy templates/base/REVIEW.md and define repository invariants.` |
| `RBP-04b` | `registry/failures.json` exists and passes JSON schema validation | `[RBP-04] Missing or invalid registry/failures.json. -> Fix: Copy templates/base/registry/failures.json.` |
| `RBP-04c` | Every entry in `registry/failures.json` with `occurrences >= 2` has `status: "enforced"` and a non-empty `harness_upgrade` | `[RBP-04] Rule-of-Two violation for <id> (occurrences >= 2 without enforced harness_upgrade). -> Fix: Add an automated check/eval and update registry/failures.json.` |

---

## 6. Agent Verification Before PR

Before merging a PR, run:

```bash
rbp audit
node scripts/verify.mjs
```

Then run an independent read-only review pass against `REVIEW.md` and confirm any repeated failure has been promoted into `registry/failures.json` with an executable check.
