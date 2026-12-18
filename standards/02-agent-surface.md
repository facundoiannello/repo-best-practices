---
id: RBP-02
title: Agent Surface, Version Sync, and Human-Gated Evals
version: 1.0.0
applies_to: [agent-repos, mcp-servers, skills, cli-tools]
enforced_by: [rbp-audit, agent-surface-check, ci-gate, eval-gate]
---

# RBP-02: Agent Surface, Version Sync, and Human-Gated Evals

Repositories that expose MCP servers, agent skills, or tool schemas break silently when docs, manifests, and runtime versions drift apart. This standard requires a single `agent-surface.json` manifest, hard-blocked version synchronization in CI, fast deterministic gates, and human-gated eval hillclimbing.

## 1. Hard Invariants

Every repository that publishes agent skills, MCP tools, or agent-facing CLIs MUST follow these rules:

- **AS-01 (Single Machine-Readable Manifest):**
  - MUST maintain `agent-surface.json` at the repository root as the source of truth for exposed tools, skills, schemas, and eval suites.
  - MUST include `schema_version`, `name`, `version`, `skills`, `mcp_servers`, and `evals` keys.

- **AS-02 (Hard-Block Version Sync):**
  - MUST keep the `version` in `agent-surface.json` synchronized with `package.json` (when present) and every declared skill's `metadata.version` (or MCP server manifest version).
  - CI MUST fail hard (`exit 1`) on any version mismatch or undeclared skill/tool drift.

- **AS-03 (Fast Deterministic CI Gates First):**
  - MUST validate manifest schema, skill frontmatter, line budgets (`< 100` lines per skill), and contract tests in `< 30s` on every PR using zero LLM calls.
  - MUST NOT run slow or paid LLM evals on every commit by default.

- **AS-04 (Human-Gated Evals and Hillclimb):**
  - MUST gate prompt, skill, or tool-description changes that alter agent behavior behind a reproducible eval suite declared in `agent-surface.json`.
  - MUST require a human reviewer to approve baseline updates or hillclimb score deltas before promoting new prompts or skills to production.
  - MUST record eval score, dataset version, and model ID in the PR description when updating baselines.

- **AS-05 (Explicit Tool Boundaries and Side-Effect Labels):**
  - Every MCP tool or CLI command in `agent-surface.json` MUST declare whether it is `read_only`, `idempotent_write`, or `destructive`.
  - Destructive tools MUST require explicit confirmation flags or human approval gates.

- **AS-06 (Failure-to-Eval Promotion):**
  - Every real-world agent misroute, hallucinated argument, or repeated mistake MUST become a permanent regression case in the eval dataset before closing the issue.

---

## 2. Copy-Ready Manifest Schema (`agent-surface.json`)

```json
{
  "schema_version": 1,
  "name": "example-agent-toolkit",
  "version": "1.0.0",
  "skills": [
    {
      "name": "example-skill",
      "path": "skills/example-skill/SKILL.md",
      "version": "1.0.0"
    }
  ],
  "mcp_servers": [
    {
      "name": "example-mcp",
      "version": "1.0.0",
      "transport": "stdio",
      "tools": [
        {
          "name": "get_status",
          "effect": "read_only"
        }
      ]
    }
  ],
  "evals": {
    "suite_path": "evals/suite.json",
    "human_gated": true,
    "min_pass_rate": 0.95
  }
}
```

---

## 3. Bad vs. Good Examples

### Skill & Manifest Sync (AS-02)

```text
BAD:
  package.json says "version": "1.4.0"
  skills/deploy/SKILL.md says metadata.version: "1.1.0"
  agent-surface.json does not exist -> agents invoke renamed flags and fail in production.

GOOD:
  package.json, agent-surface.json, and skills/*/SKILL.md all declare "1.4.0".
  scripts/check-agent-surface.mjs runs in CI and blocks merge on any version or path mismatch.
```

### Eval Promotion (AS-04)

```text
BAD:
  An agent auto-edits its own system prompt and self-merges when a synthetic score rises by 1%.

GOOD:
  An agent proposes a skill edit + new regression fixture in a PR, runs the eval suite, posts the before/after diff and per-case scores, and waits for human approval to update the baseline.
```

---

## 4. Required Repo Artifacts

Every `agent-surface` repository MUST include:

1. **`agent-surface.json`** at the repository root.
2. **Version & Manifest Sync Script** (`scripts/check-agent-surface.mjs`), invoked by `scripts/verify.mjs` and CI.
3. **Human-Gated Eval Config** declared under `evals` in `agent-surface.json` (`"human_gated": true`).

---

## 5. Automated Checks (`rbp audit`)

`rbp audit --stack agent-surface` verifies:

| Check ID | What It Checks | Remediation Printed on Failure |
| :--- | :--- | :--- |
| `RBP-02a` | `agent-surface.json` exists and passes required schema keys | `[RBP-02] Missing or invalid agent-surface.json. -> Fix: Run rbp init --stack agent-surface to scaffold templates/overlays/agent-surface/agent-surface.json.` |
| `RBP-02b` | `agent-surface.json` version matches `package.json` and every listed skill's `metadata.version` | `[RBP-02] Version mismatch between agent-surface.json and <target>. -> Fix: Align versions and run node scripts/check-agent-surface.mjs.` |
| `RBP-02c` | Every skill path listed in `agent-surface.json` exists and stays under 100 lines | `[RBP-02] Skill <path> is missing or exceeds 100 lines. -> Fix: Keep skills modular and route deep rules to standards/.` |
| `RBP-02d` | `evals.human_gated` is explicitly `true` | `[RBP-02] agent-surface.json must set evals.human_gated: true. -> Fix: Enable human-gated eval approvals in agent-surface.json.` |

---

## 6. Agent Verification Before PR

Before merging changes to skills, prompts, or MCP tools, run:

```bash
rbp audit --stack agent-surface
node scripts/check-agent-surface.mjs
node scripts/verify.mjs
```
