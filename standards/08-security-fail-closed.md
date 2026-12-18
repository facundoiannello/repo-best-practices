---
id: RBP-08
title: Fail-Closed Security, Secret Scanning, and Least Privilege
version: 1.0.0
applies_to: [all-repos, auth, secrets, ci, infrastructure]
enforced_by: [rbp-audit, gitleaks, claude-settings-check]
---

# RBP-08: Fail-Closed Security, Secret Scanning, and Least Privilege

Security controls that fail open turn configuration mistakes into breaches. Every repository MUST enforce fail-closed authentication and authorization, scan every commit for leaked secrets, isolate environment credentials, and issue least-privilege tokens.

## 1. Hard Invariants

Every repository and service MUST follow these rules:

- **SC-01 (Fail-Closed Auth and Permissions):**
  - Every API route, webhook handler, and background trigger MUST deny requests by default when auth headers, signatures, session tokens, or required environment variables are missing or invalid.
  - MUST NOT fall back to anonymous access, default admin roles, or permissive CORS (`*` with credentials) when configuration is absent.

- **SC-02 (Automated Secret Scanning in CI):**
  - Every repository MUST run `gitleaks` (or equivalent secret scanner) in CI on every PR and push to `main`.
  - MUST NEVER commit `.env`, `.env.local`, private keys (`.pem`, `.key`), API tokens, or hardcoded credentials. Commit only `.env.example` with placeholder values.

- **SC-03 (Agent Secret Isolation):**
  - `.claude/settings.json` MUST deny reading `.env`, `.env.*`, and private key files (`**/*.pem`, `**/*.key`).
  - Agents MUST NOT print secret values into stdout, logs, commit messages, PR descriptions, or issue comments.

- **SC-04 (Environment Isolation):**
  - Development, preview/staging, and production environments MUST use separate credentials, databases, and webhook signing secrets.
  - Local tests and PR previews MUST NEVER point at production databases or live billing endpoints.

- **SC-05 (Least-Privilege Scoped Tokens):**
  - Every GitHub Actions workflow MUST declare explicit minimal `permissions:` (default `contents: read`).
  - Every API token, service account, and deploy key MUST be scoped to the exact repository, environment, and action required — never reuse broad personal admin tokens in automation.

- **SC-06 (Safe Input Handling and Parameterization):**
  - Database queries MUST use parameterized placeholders; shell invocations MUST pass argument arrays (`execFileSync`/`spawnSync`) rather than interpolated shell strings whenever inputs come from external data.

---

## 2. Bad vs. Good Examples

### Fail-Closed Webhook Signature Check (SC-01)

```js
// BAD: fails open if WEBHOOK_SECRET is unset in production
export function verifyWebhook(req) {
  if (!process.env.WEBHOOK_SECRET) return true;
  return checkSignature(req, process.env.WEBHOOK_SECRET);
}

// GOOD: fails closed when secret or signature is missing
export function verifyWebhook(req) {
  const secret = process.env.WEBHOOK_SECRET;
  if (!secret) {
    throw new Error("WEBHOOK_SECRET is required; rejecting request (fail-closed).");
  }
  return timingSafeCheckSignature(req, secret);
}
```

### CI Secret Scanning Step (SC-02)

```yaml
  secrets:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: gitleaks/gitleaks-action@v2
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

---

## 3. Required Repo Artifacts

Every repository MUST include:

1. **Gitleaks Job** inside `.github/workflows/ci.yml`.
2. **Fail-Closed Secret Deny Rules** inside `.claude/settings.json` (`Read(.env*)`, `Read(**/*.pem)`, `Read(**/*.key)`).
3. **`.gitignore`** ignoring `.env`, `.env.*` (except `.env.example`), `*.pem`, and `*.key`.

---

## 4. Automated Checks (`rbp audit`)

`rbp audit` verifies:

| Check ID | What It Checks | Remediation Printed on Failure |
| :--- | :--- | :--- |
| `RBP-08a` | CI workflow runs `gitleaks` secret scanning | `[RBP-08] CI workflow is missing gitleaks secret scanning. -> Fix: Add the gitleaks job from templates/base/.github/workflows/ci.yml.` |
| `RBP-08b` | `.claude/settings.json` denies reading `.env*` secret files | `[RBP-08] .claude/settings.json does not block .env secret reads. -> Fix: Add Read(.env) and Read(.env.*) to permissions.deny.` |
| `RBP-08c` | No raw `.env` file or leaked token patterns (`ghp_`, `AKIA...`, private keys) exist in the repo | `[RBP-08] Potential secret or tracked .env file found in <file>. -> Fix: Remove the secret, rotate credentials, and add .env to .gitignore.` |

---

## 5. Agent Verification Before PR

Before pushing or opening a PR, run:

```bash
rbp audit
node scripts/verify.mjs
```

Confirm zero tracked `.env` files, zero hardcoded tokens, and fail-closed defaults on every new auth or webhook boundary.
