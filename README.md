# repo-best-practices

Portable, machine-verifiable engineering standards (`RBP-01` through `RBP-10`), modular AI agent skills (`<100` lines each), copy-ready templates, and a zero-dependency Node.js CLI (`rbp`).

## Why This Exists

Long engineering handbooks go stale and AI agents forget prose rules under context pressure. `repo-best-practices` turns core engineering invariants — CI workflow diet, fail-closed security, anti-slop UI rules, central alerting with graduated self-healing, agent surface version sync, local resource hygiene, and LAYER-3 human-efficient documents — into executable checks, minimal skills, and deterministic repo templates.

## Quickstart

### 1. Install Agent Skills
```bash
npx skills add facundoiannello/repo-best-practices
```

### 2. Scaffold a Repository (`rbp init`)
Requires Node.js `>= 20` (zero third-party runtime dependencies).

```bash
# Preview what will be scaffolded
npx --yes github:facundoiannello/repo-best-practices init --dir . --stack base --dry-run

# Stamp base harness + optional stack overlays
node bin/rbp.mjs init --dir ./my-service --stack base,nextjs-ui,agent-surface
```

Available stacks:
- `base` — `CLAUDE.md`, `REVIEW.md`, `.claude/settings.json`, `scripts/verify.mjs`, `scripts/alert-self-test.mjs`, `alerts/catalog.json`, `runbooks/`, `registry/failures.json`, `.github/workflows/ci.yml`
- `nextjs-ui` (alias `web-ui`) — `styles/tokens.css`, `scripts/check-ui.mjs`, `ui-checklist.json`
- `agent-surface` — `agent-surface.json`, `scripts/check-agent-surface.mjs`
- `python-data` — `pyproject.toml`, `scripts/check_contracts.py`
- `docs` (aliases `layer3`, `layer-3`) — `docs/rfc-template.md`, `scripts/check-docs.mjs`

### 3. Audit Compliance (`rbp audit`)
```bash
node bin/rbp.mjs audit --dir ./my-service
node bin/rbp.mjs audit --dir ./my-service --stack base,nextjs-ui,docs --json
node bin/rbp.mjs audit --file ./docs/rfc.md
```

Every failure prints a remediation-grade line:
```text
[RBP-07] Runbook runbooks/rb-sync-silent.md is missing for alert "sync_silent". -> Fix: Copy templates/base/runbooks/TEMPLATE.md to runbooks/rb-sync-silent.md.
```

### 4. Generate the Human HTML Playbook (`rbp build-playbook`)
```bash
node bin/rbp.mjs build-playbook --out docs/playbook.html
```

## Private Org Overlay Pattern

Keep this public corpus 100% generic. Inject private team channels, self-hosted Spot runner labels, or deploy rollback commands at scaffold time via `--overlay`:

```bash
node bin/rbp.mjs init --dir ./my-service --stack base --overlay ./my-org-overlay.json
```

See [templates/org-overlay.example.json](templates/org-overlay.example.json) for the supported template variables (`SERVICE_NAME`, `ORG_ALERT_CHANNEL`, `CI_RUNNER`, `OWNER_TEAM`, `ROLLBACK_COMMAND`).

## Standards Index

| ID | Standard | Focus |
| :--- | :--- | :--- |
| `RBP-01` | [01-ci-and-spot-runners.md](standards/01-ci-and-spot-runners.md) | Path-filtered CI, `cancel-in-progress`, caches, Spot/preemptible runners |
| `RBP-02` | [02-agent-surface.md](standards/02-agent-surface.md) | `agent-surface.json`, hard-blocked version sync, human-gated evals |
| `RBP-03` | [03-ci-over-prose-and-hooks.md](standards/03-ci-over-prose-and-hooks.md) | Executable CI over prose, fail-closed `.claude/settings.json`, `scripts/verify.mjs` |
| `RBP-04` | [04-review-and-adrs.md](standards/04-review-and-adrs.md) | `REVIEW.md`, independent review pass, ADRs, Rule-of-Two `registry/failures.json` |
| `RBP-05` | [05-ui-anti-slop.md](standards/05-ui-anti-slop.md) | Semantic dark/light tokens, banned amber/pills/stripes, sticky tables, worst-case UI proof |
| `RBP-06` | [06-previews-and-rollback.md](standards/06-previews-and-rollback.md) | Cheap ephemeral previews, `rollback_sha`-first deploys, post-deploy smoke gate |
| `RBP-07` | [07-alerts-and-self-healing.md](standards/07-alerts-and-self-healing.md) | Central alert envelope, catalog-to-runbook parity, Class A/B/C autonomy, silence detection |
| `RBP-08` | [08-security-fail-closed.md](standards/08-security-fail-closed.md) | Fail-closed auth, `gitleaks`, `.env` deny rules, least-privilege tokens |
| `RBP-09` | [09-local-resources-and-browser.md](standards/09-local-resources-and-browser.md) | 3-tier browser hierarchy (HTTP -> Lightpanda -> shared Chrome tabs), worker caps, teardown |
| `RBP-10` | [10-human-efficient-documents.md](standards/10-human-efficient-documents.md) | LAYER-3 scan-first docs (Layer 0 bottom line, `<=7` Layer 1 chunks, closed Layer 2 toggles, `>=80%` ASD-STE100) |

## Modular Skills & Routing (`skills/`)

| Work Type | Skill | Standards |
| :--- | :--- | :--- |
| Bootstrap / audit any repository | [rbp-new-repo](skills/rbp-new-repo/SKILL.md) | `RBP-01`..`RBP-10` |
| UI, dashboards, HTML reports, design tokens | [rbp-ui](skills/rbp-ui/SKILL.md) | `RBP-05`, `RBP-09` |
| CI workflows, previews, releases, rollbacks, security | [rbp-ci](skills/rbp-ci/SKILL.md) | `RBP-01`, `RBP-06`, `RBP-08`, `RBP-09` |
| Integrations, crons, webhooks, alerting, incidents | [rbp-alerts](skills/rbp-alerts/SKILL.md) | `RBP-07`, `RBP-04` |
| MCP servers, agent skills, eval suites | [rbp-agent-surface](skills/rbp-agent-surface/SKILL.md) | `RBP-02` |
| Scan-first RFCs, ADRs, postmortems, policies, trackers | [rbp-docs](skills/rbp-docs/SKILL.md) | `RBP-10`, `RBP-05` |

## Repository Structure

```text
bin/rbp.mjs              Zero-dependency ESM CLI entrypoint
src/                     CLI modules (init, audit, docs-audit, playbook, utils)
standards/01..10-*.md    Canonical machine-verifiable engineering standards
skills/rbp-*/SKILL.md    Focused modular agent skill routers (<100 lines each)
templates/base/          Base repository harness templates
templates/overlays/      Stack overlays (nextjs-ui, agent-surface, python-data, docs)
test/                    Node built-in test suite (node --test)
```

## Development

```bash
node --test --test-concurrency=2
node bin/rbp.mjs build-playbook --out /tmp/playbook.html
```

## License

MIT
