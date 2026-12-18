---
id: RBP-03
title: Executable CI Over Prose and Fail-Closed Hooks
version: 1.0.0
applies_to: [all-repos, agent-harnesses, local-dev, ci]
enforced_by: [rbp-audit, claude-settings-check, verify-script]
---

# RBP-03: Executable CI Over Prose and Fail-Closed Hooks

Long handbooks decay immediately and agents forget prose rules under context pressure. Enforce every repeatable invariant with executable code — lint rules, schema checks, fail-closed hook settings, and one canonical `scripts/verify.mjs` command shared by humans, agents, and CI.

## 1. Hard Invariants

Every repository MUST follow these rules:

- **EC-01 (Executable Enforcement Beats Prose):**
  - MUST convert any rule that can be checked mechanically (formatting, schema validity, banned patterns, version sync, secret bans) into an automated check inside `scripts/verify.mjs` and CI.
  - MUST NOT add paragraphs to `CLAUDE.md` to compensate for missing lint rules or missing tests.

- **EC-02 (Short, Routing-Only `CLAUDE.md`):**
  - MUST keep root `CLAUDE.md` concise (`<= 250` lines; target `< 100` lines).
  - MUST contain only build/test commands, repository map, hard invariants, and pointers to detailed docs or standards.

- **EC-03 (Fail-Closed `.claude/settings.json`):**
  - MUST commit `.claude/settings.json` with explicit `permissions.deny` rules blocking secret reads (`.env*`, private keys), destructive shell commands (`rm -rf /`, `git push --force`), and direct production mutations.
  - MUST default to deny when a boundary is unclear; agents MUST ask before widening permissions.

- **EC-04 (Single Verification Entrypoint):**
  - MUST expose one deterministic command (`node scripts/verify.mjs`) that runs lint, schema validation, unit tests, and repository checks locally and in CI.
  - MUST return exit code `0` only when every check passes and print remediation-grade errors on failure.

- **EC-05 (Remediation-Grade Failure Output):**
  - Every custom lint, hook, or audit failure MUST state three facts in one line: the rule ID, the exact file/condition that failed, and the exact fix command or template path.
  - MUST NOT exit with vague messages such as `Error: check failed`.

---

## 2. Bad vs. Good Examples

### Enforcing a Rule (EC-01, EC-05)

```text
BAD (prose-only instruction in CLAUDE.md):
  "Please remember not to commit .env files or leave amber Tailwind classes in components."

GOOD (executable fail-closed settings + verify check):
  1. .claude/settings.json denies Read(.env*) and Bash(git push --force*)
  2. scripts/verify.mjs exits 1 with:
     [RBP-08] Secret file .env detected in working tree. -> Fix: Remove .env from git and add it to .gitignore.
```

### Fail-Closed `.claude/settings.json` (EC-03)

```json
{
  "permissions": {
    "deny": [
      "Read(.env)",
      "Read(.env.*)",
      "Read(**/*.pem)",
      "Read(**/*.key)",
      "Bash(rm -rf /*)",
      "Bash(git push --force*)",
      "Bash(git push -f *)",
      "Bash(git reset --hard*)"
    ]
  }
}
```

---

## 3. Required Repo Artifacts

Every repository MUST include:

1. **`CLAUDE.md`** at the repository root (`<= 250` lines).
2. **`.claude/settings.json`** with non-empty `permissions.deny` covering secrets and destructive commands.
3. **`scripts/verify.mjs`** as the single local + CI verification entrypoint.

---

## 4. Automated Checks (`rbp audit`)

`rbp audit` verifies:

| Check ID | What It Checks | Remediation Printed on Failure |
| :--- | :--- | :--- |
| `RBP-03a` | `CLAUDE.md` exists and is `<= 250` lines | `[RBP-03] Missing or oversized CLAUDE.md (> 250 lines). -> Fix: Copy templates/base/CLAUDE.md and move deep rules into scripts/verify.mjs.` |
| `RBP-03b` | `.claude/settings.json` exists and defines `permissions.deny` | `[RBP-03] Missing fail-closed .claude/settings.json deny rules. -> Fix: Copy templates/base/.claude/settings.json.` |
| `RBP-03c` | `scripts/verify.mjs` exists | `[RBP-03] Missing single verification entrypoint scripts/verify.mjs. -> Fix: Copy templates/base/scripts/verify.mjs.` |

---

## 5. Agent Verification Before PR

Before reporting any task complete, run:

```bash
rbp audit
node scripts/verify.mjs
```
