---
name: rbp-ci
description: Enforce fast, path-filtered CI workflows, ephemeral Spot/preemptible runners, fail-closed security scanning, rollback-first deploys, and local resource caps (RBP-01, RBP-06, RBP-08, RBP-09). Use when authoring or reviewing CI/CD pipelines or release scripts.
metadata:
  version: "1.0.0"
---

# rbp-ci

Before editing workflows, release scripts, or test runners, read `standards/01-ci-and-spot-runners.md`, `standards/06-previews-and-rollback.md`, `standards/08-security-fail-closed.md`, and `standards/09-local-resources-and-browser.md`.

## Non-Negotiable Rules
1. Set `concurrency: { group: ..., cancel-in-progress: true }` on PR/branch workflows (never cancel in-flight prod deploys).
2. Set explicit `timeout-minutes` on every job (`<= 15` minutes default) and least-privilege `permissions: { contents: read }`.
3. Filter heavy suites with `paths` / `paths-ignore` and cache dependency stores keyed by lockfile hash.
4. Cap test workers (`--test-concurrency=2`, `--maxWorkers=2`, `pytest -n 2`) and route heavy suites to ephemeral Spot/preemptible runners via org overlay variables.
5. Run `gitleaks` secret scanning on every PR and push to `main`.
6. Record `rollback_sha` before production release and run a post-deploy `/healthz` smoke gate within `120s`.

## Done Gate
Run both commands and fix every reported violation before reporting done:
```bash
rbp audit --dir .
node scripts/verify.mjs
```
