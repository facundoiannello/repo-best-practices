---
id: RBP-10
title: Human-Efficient Document Standard (LAYER-3)
version: 1.0.0
applies_to: [rfcs, adrs, postmortems, policies, slas, specs, trackers, html-reports]
enforced_by: [rbp-audit, review-md, docs-lint]
---

# RBP-10: Human-Efficient Document Standard (LAYER-3)

**Bottom line:** Every scan-first document gives the main answer in 10 seconds and hides detail inside toggles.

**Standard:** LAYER-3 v1.1 · **Effective:** 2026-12-21 · **Metrics:** 0 vanity KPI boxes on qualitative docs.

---

## 1. Hard Invariants

| Layer | Scan Time | Purpose | What Goes Here |
| :--- | :--- | :--- | :--- |
| **Layer 0** | 10 seconds | Decision Strip | One bottom line, any reader ask, and optional decision metrics (0 to 4). |
| **Layer 1** | 30 seconds | Scannable Map | At most 7 clear blocks per section with scent labels (topics, decisions, or items). |
| **Layer 2** | On demand | Hidden Detail | Evidence, tables, checklists, code, and edge cases inside default-closed toggles. |

---

## 2. Standard Specification

<details>
<summary><strong>Foundations, Scope &amp; Boundaries</strong> — Fits scan-first technical docs and excludes linear prose</summary>

- **Minto Pyramid:** Put the main conclusion at the top and supporting proof below.
- **Information Mapping:** Cap each group at 7 chunks or fewer and label every block clearly.
- **Progressive Disclosure:** Hide secondary detail inside toggles with clear scent in each header.
- **Smart Brevity + ASD-STE100:** Cut filler words and keep every sentence short, active, and direct.
- **Fits these documents:** RFCs, ADRs, incident postmortems, security audits, specs, policies, SLAs, QA plans, and trackers.
- **Do not use for:** Linear tutorials or legal contracts that people must read word-for-word in sequence.

</details>

<details>
<summary><strong>The 8 Hard Rules (L3-01 to L3-08)</strong> — Auditable limits that stop text walls and vanity counts</summary>

| Rule | Requirement | Hard Limit | Automated Check |
| :--- | :--- | :--- | :--- |
| `L3-01` | Answer first (Layer 0) | 1 bottom line + optional ask + 0–4 real metrics | Zero intro paragraphs; zero vanity count boxes. |
| `L3-02` | Chunk cap (Layer 1) | At most 7 visible blocks per section | Count direct child blocks per section. |
| `L3-03` | Scented toggle headers | Topic + 1-line takeaway (metric only if real) | Every `<summary>` states its takeaway. |
| `L3-04` | Default-closed Layer 2 | All detail toggles start closed | Zero `open` flags on detail blocks. |
| `L3-05` | Word budgets | Headers <= 12w · Cells <= 18w · Bullets <= 20w | Word-count parser fails over-limit text. |
| `L3-06` | ASD-STE100 clarity | At least 80% compliant sentences | Max 20 words, active voice, plain words. |
| `L3-07` | Clean visual craft | Flat 1px lines, dark + light, 0px overflow | Passes UI audit at 1440px and 390px. |
| `L3-08` | Verified truth &amp; date | Explicit date + verified claims only | No stale numbers or guessed facts. |

</details>

<details>
<summary><strong>Adapting Layer 1 to Any Document Type</strong> — Same 3 layers work for RFCs, postmortems, policies, and trackers</summary>

| Document Type | Layer 0 Metrics | Layer 1 Blocks (<= 7) | Layer 2 Hidden Detail |
| :--- | :--- | :--- | :--- |
| **Architecture RFC / ADR** | 0 (qualitative) | Context, Chosen Design, Trade-offs, Risks, Rollback | Diagrams, rejected options, benchmarks. |
| **Incident Postmortem** | 2–3 (duration, impact) | Impact, Root Cause, Fix, Prevention Actions | Minute-by-minute timeline, raw logs. |
| **Policy / SLA / Standard** | 0 (qualitative) | Scope, Commitments, Rules, Boundaries | Clause definitions, audit scripts, examples. |
| **Status / QA Tracker** | 2–4 (% done, pass rate) | Workstreams, Next Steps, QA Tracks | Subtasks, individual test cases, notes. |

</details>

<details>
<summary><strong>Sentence Standard (ASD-STE100 >= 80%)</strong> — Short active sentences with plain words</summary>

- **Keep sentences short:** Write 20 words or fewer in every sentence.
- **Use active voice:** Name who acts (write *"Run the check"*, not *"The check should be run"*).
- **State one idea:** Split long compound sentences into two short lines.
- **Pick plain words:** Use *start* instead of *initiate*, *use* instead of *utilize*, and *stop* instead of *terminate*.
- **Cut throat-clearing:** Delete intros like *"In order to ensure we achieve..."*.

</details>

<details>
<summary><strong>Before vs. After &amp; Banned Patterns</strong> — 6 patterns banned across every LAYER-3 document</summary>

```text
FAIL (Old Prose Wall):
In order to comprehensively validate our architecture trade-offs across every
system component, we have documented all background history, rejected
alternatives, and benchmark logs sequentially below so you can read everything
before approving.

PASS (LAYER-3):
Bottom line: Move auth to keyless OIDC.
5 collapsed blocks below: Chosen Design, Security, Rejected Options, Rollback, Benchmarks.
```

- **Ban 1 (Intro walls):** Never write an introductory paragraph under a section heading.
- **Ban 2 (Vanity metrics):** Never invent filler count boxes (like *"3 layers"* or *"8 rules"*) on qualitative docs.
- **Ban 3 (Row dumps):** Never show more than 7 open items or rows on initial load.
- **Ban 4 (Blind toggles):** Never use vague toggle labels like *"Details"* or *"More info"*.
- **Ban 5 (Hidden asks):** Never bury blockers or reader decisions inside a closed toggle.
- **Ban 6 (Redundant columns):** Never repeat the same group label in every table row.

</details>

<details>
<summary><strong>Portable Pattern &amp; Automated Checks</strong> — Zero-dependency toggles and rbp audit gates (RBP-10a to RBP-10f)</summary>

- **Standalone HTML:** Use a Layer 0 strip, closed `<details>` blocks, and one **Expand all** button.
- **GitHub Markdown:** Use native `<details><summary>` blocks with the exact same 3-layer order.
- **Boundary opt-out:** Set `doc_type: tutorial`, `doc_type: legal`, or `layer3: exempt` on linear prose.
- **Run before PR:** Execute `rbp audit --dir . --stack docs` or `rbp audit --file <doc>`.

```html
<details>
  <summary><strong>Rejected Options</strong> — Why we dropped shared API keys and polling</summary>
  <!-- Layer 2 evidence or table lives here -->
</details>
```

| Check ID | Rule | What It Scans | Remediation Printed on Failure |
| :--- | :--- | :--- | :--- |
| `RBP-10a` | `L3-01` | Layer 0 bottom line, intro walls, vanity count boxes | Add bottom line; delete intro walls and vanity boxes. |
| `RBP-10b` | `L3-02` | Visible Layer 1 blocks per section (`<= 7`) | Group extra blocks into closed Layer 2 toggles. |
| `RBP-10c` | `L3-03` | `<summary>` headers carry topic + clear takeaway | Replace vague toggle labels with topic + takeaway. |
| `RBP-10d` | `L3-04` | All `<details>` tags start closed (zero `open`) | Remove `open` attributes from Layer 2 `<details>` tags. |
| `RBP-10e` | `L3-05` | Headers `<= 12w`, cells `<= 18w`, bullets `<= 20w` | Tighten over-budget headers, table cells, and bullets. |
| `RBP-10f` | `L3-06` | `>= 80%` ASD-STE100 sentences (short, active, plain) | Shorten sentences `<= 20w`; use active voice and plain words. |

</details>
