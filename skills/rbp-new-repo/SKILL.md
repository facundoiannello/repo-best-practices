---
name: rbp-new-repo
description: Bootstrap or audit any repository against the full RBP-01 through RBP-10 engineering baseline using rbp init and rbp audit. Use when creating a new repository, onboarding an existing repo, or auditing repo hygiene.
metadata:
  version: "1.0.0"
---

# rbp-new-repo

Scaffold and verify the baseline engineering harness for any repository.

## Standards Loaded On Demand
- `standards/03-ci-over-prose-and-hooks.md` (CLAUDE.md, fail-closed `.claude/settings.json`, `scripts/verify.mjs`)
- `standards/04-review-and-adrs.md` (`REVIEW.md`, ADRs, `registry/failures.json`, Rule of Two)
- `standards/06-previews-and-rollback.md` (previews, rollback-point-first releases)
- `standards/08-security-fail-closed.md` (fail-closed auth, gitleaks, env isolation)
- `standards/09-local-resources-and-browser.md` (3-tier browser policy, worker caps)
- `standards/10-human-efficient-documents.md` (LAYER-3 scan-first docs, ASD-STE100)

## Workflow
1. Choose stacks (`base`, plus any of `nextjs-ui`, `agent-surface`, `python-data`, `docs`).
2. Preview scaffolding with a dry run:
   ```bash
   rbp init --dir . --stack base --dry-run
   ```
3. Stamp files (optionally injecting private defaults via `--overlay <path>`):
   ```bash
   rbp init --dir . --stack base
   ```
4. Customize `CLAUDE.md`, `REVIEW.md`, `alerts/catalog.json`, and `runbooks/README.md` for the target service.
5. Never commit `.env` files, private keys, or internal company strings to public repositories.

## Done Gate
Run both commands and resolve every reported violation before reporting done:
```bash
rbp audit --dir .
node scripts/verify.mjs
```
