---
id: RBP-01
title: CI Workflow Diet and Ephemeral Spot Runners
version: 1.0.0
applies_to: [all-repos, ci, github-actions, build-pipelines]
enforced_by: [rbp-audit, ci-lint, workflow-review]
---

# RBP-01: CI Workflow Diet and Ephemeral Spot Runners

Slow, noisy CI wastes developer attention, stalls agent loops, and inflates compute bills. Every repository MUST run a minimal, path-filtered CI graph with automatic cancellation, warm dependency caches, bounded test workers, and ephemeral Spot/preemptible runners for heavy workloads.

## 1. Hard Invariants

Every CI workflow file under `.github/workflows/` MUST follow these rules:

- **CI-01 (Cancel Superseded Runs):**
  - MUST define a top-level `concurrency:` block with `cancel-in-progress: true` on PR and branch workflows.
  - MUST NOT cancel in-flight production deploy workflows (`cancel-in-progress: false` for release/deploy jobs only).

- **CI-02 (Path Filtering and Job Skipping):**
  - MUST gate expensive build, lint, and test jobs with `paths` / `paths-ignore` or changed-file filters so documentation-only edits skip heavy suites.
  - MUST keep secret scanning and metadata checks running on every PR regardless of path filters.

- **CI-03 (Explicit Job Timeouts):**
  - MUST set `timeout-minutes` on every job (default `<= 15` minutes for standard CI jobs).
  - MUST NOT rely on GitHub's 360-minute default timeout, which lets hung processes burn runner quotas.

- **CI-04 (Dependency and Build Caching):**
  - MUST cache package manager stores (`npm`, `pnpm`, `pip`/`uv`, `cargo`) keyed by lockfile hash.
  - MUST NOT re-download full toolchains or unpinned dependencies on every commit.

- **CI-05 (Bounded Test Concurrency):**
  - MUST cap parallel test workers (`--test-concurrency=2`, `--maxWorkers=2`, or `pytest -n 2`) in CI and local scripts so runners do not OOM-thrash.
  - MUST fail fast on lint and type checks before launching integration or browser jobs.

- **CI-06 (Ephemeral Spot / Preemptible Runners for Heavy Jobs):**
  - MUST run compute-heavy builds, container builds, and large test matrices on ephemeral Spot/preemptible runners (configured via org overlay or `runs-on`) with idempotent retry on preemption.
  - MUST treat every runner as disposable: zero persistent host state, zero shared mutable caches across untrusted forks, and clean workspace teardown after each job.

- **CI-07 (Pinned Actions and Minimal Permissions):**
  - MUST declare explicit `permissions:` at workflow or job level following least privilege (default `contents: read`).
  - MUST pin third-party GitHub Actions to a full commit SHA or verified major release tag with Dependabot/Renovate updates.

---

## 2. Bad vs. Good Examples

### Workflow Concurrency, Timeout, and Path Diet (CI-01, CI-02, CI-03)

```yaml
# BAD: no concurrency cancel, no timeout, runs full suite on typo fixes in docs
on: [push, pull_request]
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm install && npm test
```

```yaml
# GOOD: cancel superseded runs, least-privilege permissions, path filter, timeout, cached install
on:
  push:
    branches: [main]
  pull_request:
    paths-ignore:
      - "docs/**"
      - "*.md"

permissions:
  contents: read

concurrency:
  group: ci-${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

jobs:
  verify:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
          cache: "npm"
      - run: npm ci
      - run: node scripts/verify.mjs
```

### Heavy Job on Ephemeral Spot Runner (CI-06)

```yaml
# GOOD: ephemeral Spot runner via org overlay variable with safe preemption retry
jobs:
  heavy-integration:
    runs-on: ${{ vars.SPOT_RUNNER_LABEL || 'ubuntu-latest' }}
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
      - run: node --test --test-concurrency=2 test/integration/*.test.mjs
```

---

## 3. Required Repo Artifacts

Every repository MUST include:

1. **Primary CI Workflow** (`.github/workflows/ci.yml`):
   - Sets top-level `permissions: contents: read` and `concurrency: cancel-in-progress: true`.
   - Sets `timeout-minutes` on every job.
   - Invokes `node scripts/verify.mjs` (or language-equivalent single entrypoint) and secret scanning.
2. **Runner Label Indirection** (optional private org overlay):
   - Injects private Spot/preemptible runner labels (for example, self-hosted AWS Spot or GCP Preemptible fleet labels) via repository variables or `.rbp-overlay.json` rather than hardcoding internal infrastructure names in public templates.

---

## 4. Automated Checks (`rbp audit`)

`rbp audit` verifies:

| Check ID | What It Checks | Remediation Printed on Failure |
| :--- | :--- | :--- |
| `RBP-01a` | At least one workflow exists under `.github/workflows/` | `[RBP-01] No CI workflow found in .github/workflows/. -> Fix: Run rbp init or copy templates/base/.github/workflows/ci.yml.` |
| `RBP-01b` | Workflow defines `concurrency:` with `cancel-in-progress: true` | `[RBP-01] Workflow <file> is missing concurrency.cancel-in-progress: true. -> Fix: Add concurrency block from templates/base/.github/workflows/ci.yml.` |
| `RBP-01c` | Workflow sets `timeout-minutes` on jobs | `[RBP-01] Workflow <file> is missing timeout-minutes. -> Fix: Add timeout-minutes: 10 to each job in <file>.` |
| `RBP-01d` | Workflow declares least-privilege `permissions:` | `[RBP-01] Workflow <file> does not declare permissions. -> Fix: Add permissions: { contents: read } to <file>.` |

---

## 5. Agent Verification Before PR

Before opening or updating a pull request that touches CI workflows, run:

```bash
rbp audit
node scripts/verify.mjs
```

Confirm that CI completes in under 5 minutes for normal PRs and that a second rapid push cancels the superseded run automatically.
