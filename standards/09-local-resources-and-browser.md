---
id: RBP-09
title: Local Resource Hygiene and 3-Tier Browser Policy
version: 1.0.0
applies_to: [all-repos, browser-automation, local-dev, testing]
enforced_by: [rbp-audit, verify-script, browser-policy]
---

# RBP-09: Local Resource Hygiene and 3-Tier Browser Policy

Unbounded test runners and stray headless Chrome instances exhaust local RAM and stall multi-agent workspaces. Every repository and agent workflow MUST follow a strict 3-tier browser hierarchy, cap test worker concurrency, bound background processes, and guarantee teardown on exit.

## 1. Hard Invariants

Every local script, test suite, and browser automation flow MUST follow these rules:

- **LR-01 (3-Tier Browser Hierarchy):**
  - **Tier 0 — HTTP First (`0 MB` RAM):** MUST use `curl`, native `fetch`, HTTP-only readers, APIs, or MCP tools whenever data can be fetched or verified without rendering a browser.
  - **Tier 1 — Lightweight Headless DOM Engine (`~50–100 MB` RAM):** MUST use a lightweight JS/DOM engine (such as Lightpanda via `agent-browser --engine lightpanda`) for non-visual SPA reading, form filling, clicking, and scraping.
  - **Tier 2 — Single Shared Chromium + Tabs (Visuals Only):** MUST open Chromium only for real visual screenshots, CSS/layout/CLS verification, PDFs, or sites blocked by Tier 1. Reuse one shared default session and isolate pages with tabs — NEVER spawn per-task browser sessions or launch raw `Google Chrome --headless`, `chromium.launch()`, or `--remote-debugging-port` directly.

- **LR-02 (Bounded Test Concurrency):**
  - MUST cap parallel test workers locally and in CI:
    - Node test runner: `node --test --test-concurrency=2`
    - Jest / Vitest: `--maxWorkers=2`
    - Pytest: `pytest -n 2` (or serial when suite runs under `5s`)
  - MUST NOT leave test runners unbounded on high-core developer laptops.

- **LR-03 (Guaranteed Teardown on Exit):**
  - Every script that opens a browser tab, dev server, or temporary child process MUST register cleanup handlers (`trap '...' EXIT` in shell, `try { ... } finally { ... }` in JS/Python) to close tabs and terminate child processes even on failure.
  - Idle browser daemons MUST enforce an auto-exit timeout (`<= 30s`).

- **LR-04 (Zero Heavy Runtime Bloat in Core Tooling):**
  - Repo hygiene scripts and CLI tools (`scripts/verify.mjs`, `rbp`) SHOULD use standard-library runtime modules (`node:fs`, `node:path`, `node:test`, `node:child_process`) so checks execute in milliseconds with minimal memory overhead.

- **LR-05 (Clean Temp Files and Artifacts):**
  - Tests and scripts MUST write scratch outputs into OS temp directories (`os.tmpdir()`) and clean them up in `after` / `finally` hooks — never leave stray artifacts in the repository root.

---

## 2. Bad vs. Good Examples

### Browser Verification (LR-01, LR-03)

```bash
# BAD: spawns a dedicated headless Chrome process just to check an HTTP 200 API health check
google-chrome --headless --remote-debugging-port=9222 https://app.example.com/healthz

# GOOD: Tier 0 HTTP check (0 MB browser RAM)
curl -fsS https://app.example.com/healthz

# GOOD: Tier 2 visual screenshot only when layout needs verification, with guaranteed close
trap 'agent-browser tab close || true' EXIT
agent-browser tab new http://localhost:3000/dashboard
agent-browser screenshot /tmp/dashboard-desktop.png
```

### Bounded Test Runner (LR-02)

```json
{
  "scripts": {
    "test": "node --test --test-concurrency=2",
    "verify": "node scripts/verify.mjs"
  }
}
```

---

## 3. Required Repo Artifacts

Every repository MUST include:

1. **Bounded Test Invocation** inside `scripts/verify.mjs` (and `package.json` or `pyproject.toml` where applicable).
2. **Resource & Browser Policy Pointer** inside `CLAUDE.md` referencing `RBP-09` (3-tier browser rule + worker cap).

---

## 4. Automated Checks (`rbp audit`)

`rbp audit` verifies:

| Check ID | What It Checks | Remediation Printed on Failure |
| :--- | :--- | :--- |
| `RBP-09a` | Source and scripts contain zero raw browser launches (`chromium.launch(`, `Google Chrome --headless`, `--remote-debugging-port`) | `[RBP-09] Raw headless browser launch detected in <file>:<line>. -> Fix: Use Tier 0 HTTP, Tier 1 Lightpanda, or shared Tier 2 tabs with guaranteed teardown.` |
| `RBP-09b` | `scripts/verify.mjs` enforces bounded test concurrency (`--test-concurrency`, `--maxWorkers`, or bounded runner) | `[RBP-09] scripts/verify.mjs does not cap test concurrency. -> Fix: Pass --test-concurrency=2 (or --maxWorkers=2 / -n 2) in scripts/verify.mjs.` |
| `RBP-09c` | `CLAUDE.md` documents local resource / 3-tier browser hygiene (`RBP-09`) | `[RBP-09] CLAUDE.md does not reference local resource / browser hygiene (RBP-09). -> Fix: Include the RBP-09 guardrails from templates/base/CLAUDE.md.` |

---

## 5. Agent Verification Before PR

Before reporting work complete, run:

```bash
rbp audit
node scripts/verify.mjs
```

Confirm all opened browser tabs, background servers, and temporary files are closed and removed.
