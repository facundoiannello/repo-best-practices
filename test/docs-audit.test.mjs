import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { auditDocument } from "../src/docs-audit.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const CLI = path.join(REPO_ROOT, "bin", "rbp.mjs");

function runRbp(args) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
}

function makeTempDir(prefix = "rbp-docs-test-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("RBP-10 self-hosted standard passes rbp audit --file with zero failures", () => {
  const stdPath = path.join(REPO_ROOT, "standards", "10-human-efficient-documents.md");
  const res = runRbp(["audit", "--file", stdPath, "--json"]);
  assert.equal(res.status, 0, `Self-audit failed:\n${res.stdout}\n${res.stderr}`);
  const parsed = JSON.parse(res.stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.summary.passed, 6);
  assert.equal(parsed.summary.failed, 0);
});

test("passing LAYER-3 Markdown and HTML documents pass all L3-01..L3-06 checks", () => {
  const goodMd = `# Auth Migration RFC

**Bottom line:** Move service auth from static keys to short-lived OIDC tokens.

**Review ask:** Approve the rollout plan before Friday.

---

## 1. Rollout Plan

| Stage | Target | Verification |
| :--- | :--- | :--- |
| **Stage 1** | Staging API | Verify token refresh succeeds without errors. |
| **Stage 2** | Prod canary | Check latency stays flat for 30 minutes. |
| **Stage 3** | Full rollout | Revoke static keys after zero auth failures. |

---

## 2. Supporting Detail

<details>
<summary><strong>Rejected Options</strong> — Why we dropped shared API keys and mTLS</summary>

- **Static keys:** Shared secrets leak easily and need manual rotation.
- **Custom mTLS:** Adds certificate plumbing with no clear gain for this service.

</details>

<details>
<summary><strong>Rollback Procedure</strong> — Instant switch back if token minting fails</summary>

- **Step 1:** Re-enable the prior auth flag in config.
- **Step 2:** Verify \`/healthz\` returns 200 within 60 seconds.

</details>
`;

  const mdResult = auditDocument(goodMd, "docs/auth-rfc.md");
  assert.equal(mdResult.exempt, false);
  for (const [code, issues] of Object.entries(mdResult.findings)) {
    assert.deepEqual(issues, [], `Unexpected ${code} issues on valid Markdown: ${issues.join("; ")}`);
  }

  const goodHtml = `<!DOCTYPE html>
<html lang="en">
<head><title>Incident Postmortem</title></head>
<body>
  <main>
    <header>
      <h1>Queue Delay Postmortem</h1>
      <p class="bluf"><strong>Bottom line:</strong> A missing retry cap stalled queue workers for 14 minutes.</p>
    </header>
    <section>
      <div class="sec-head"><h2>1. Root Cause &amp; Fix</h2></div>
      <details>
        <summary><span class="sum-title">Root Cause</span><span class="sum-scent">Unbounded retries exhausted database connections</span></summary>
        <ul>
          <li><strong>Trigger:</strong> Downstream timeouts spiked retry traffic tenfold.</li>
          <li><strong>Fix:</strong> Cap retries at three attempts with exponential backoff.</li>
        </ul>
      </details>
    </section>
  </main>
</body>
</html>`;

  const htmlResult = auditDocument(goodHtml, "docs/postmortem.html");
  assert.equal(htmlResult.exempt, false);
  for (const [code, issues] of Object.entries(htmlResult.findings)) {
    assert.deepEqual(issues, [], `Unexpected ${code} issues on valid HTML: ${issues.join("; ")}`);
  }
});

test("boundary opt-out skips linear tutorials and legal prose cleanly", () => {
  const tutorial = `---
doc_type: tutorial
---

# Getting Started Step by Step

This tutorial walks through installation sequentially so new engineers can follow each step carefully without collapsing anything into toggles.
`;
  const legal = `<!-- layer3: exempt -->
<h1>Terms of Service</h1>
<p>This agreement governs your access to the platform and must be read in full sequence without truncation or progressive disclosure.</p>
`;

  assert.equal(auditDocument(tutorial, "docs/tutorial.md").exempt, true);
  assert.equal(auditDocument(legal, "docs/terms.html").exempt, true);
});

test("fails L3-01 on missing bottom line, intro walls, and vanity KPI count boxes", () => {
  const badMd = `# Architecture Notes

This introductory paragraph sits right at the top without any bottom line or decision strip.

## 1. Overview

This intro wall paragraph sits directly under a section heading and slows readers down.

- **Item:** Short active bullet point.
`;

  const resMd = auditDocument(badMd, "docs/bad-l3-01.md");
  assert.ok(resMd.findings["L3-01"].length >= 2, `Expected L3-01 failures, got: ${resMd.findings["L3-01"]}`);

  const badHtml = `<!DOCTYPE html>
<html><body>
  <header>
    <h1>Policy Standard</h1>
    <p class="bluf"><strong>Bottom line:</strong> Keep policy documents scan-first.</p>
    <div class="kpi-grid"><div class="kpi-box"><strong>3</strong><span>Layers</span></div></div>
  </header>
  <section>
    <h2>1. Rules</h2>
    <p>This intro wall paragraph appears directly inside a section outside any collapsed detail block.</p>
  </section>
</body></html>`;

  const resHtml = auditDocument(badHtml, "docs/bad-l3-01.html");
  assert.ok(
    resHtml.findings["L3-01"].some((m) => /vanity count/i.test(m)),
    `Expected vanity count failure, got: ${resHtml.findings["L3-01"]}`
  );
  assert.ok(
    resHtml.findings["L3-01"].some((m) => /intro wall/i.test(m)),
    `Expected intro wall failure, got: ${resHtml.findings["L3-01"]}`
  );
});

test("fails L3-02 when Layer 1 exceeds 7 visible blocks per section", () => {
  const bullets = Array.from({ length: 9 }, (_, i) => `- **Track ${i + 1}:** Ship milestone ${i + 1} cleanly.`).join("\n");
  const badMd = `# Status Tracker

**Bottom line:** Nine tracks remain active this sprint.

## 1. Active Workstreams

${bullets}
`;
  const res = auditDocument(badMd, "docs/bad-l3-02.md");
  assert.equal(res.findings["L3-02"].length, 1);
  assert.match(res.findings["L3-02"][0], /9 visible Layer 1 blocks \(max 7\)/);
});

test("fails L3-03 on blind toggle labels and L3-04 on open Layer 2 toggles", () => {
  const badMd = `# Service Spec

**Bottom line:** Enforce strict schemas on every webhook event.

## 1. Details

<details open>
<summary>Details</summary>

- **Schema:** Reject payloads missing event signatures.

</details>

<details open class="extra">
<summary>More info</summary>

- **Retry:** Back off after transient failures.

</details>
`;

  const res = auditDocument(badMd, "docs/bad-toggles.md");
  assert.equal(res.findings["L3-03"].length, 2, `Expected 2 L3-03 errors, got: ${res.findings["L3-03"]}`);
  assert.equal(res.findings["L3-04"].length, 2, `Expected 2 L3-04 errors, got: ${res.findings["L3-04"]}`);
});

test("fails L3-05 on over-budget headers (>12w), cells (>18w), and bullets (>20w)", () => {
  const badMd = `# One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen

**Bottom line:** Keep headers, cells, and bullets tight.

## 1. Budget Test

| Column | Description |
| :--- | :--- |
| **Cell** | One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty. |

<details>
<summary><strong>Long Bullet Example</strong> — Tests the twenty-word ceiling on bullets</summary>

- **Overflow:** One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twentyone.

</details>
`;

  const res = auditDocument(badMd, "docs/bad-l3-05.md");
  assert.ok(res.findings["L3-05"].some((m) => /heading has 13 words/i.test(m)));
  assert.ok(res.findings["L3-05"].some((m) => /table cell has 20 words/i.test(m)));
  assert.ok(res.findings["L3-05"].some((m) => /bullet has 22 words/i.test(m)));
});

test("fails L3-06 when ASD-STE100 compliance drops below 80%", () => {
  const badMd = `# Quarterly Review

**Bottom line:** Review the compliance findings below.

## 1. Findings

<details>
<summary><strong>Audit Summary</strong> — Lists passive and bureaucratic prose violations</summary>

- In order to facilitate improvements, the workflow should be initiated by the team.
- The deployment pipeline was terminated when the configuration was utilized by mistake.
- Subsequently, all alerts were verified after the service was restarted by operators.
- Consequently, the database migration must be executed before traffic is routed back.
- Run the smoke test.

</details>
`;

  const res = auditDocument(badMd, "docs/bad-l3-06.md");
  assert.equal(res.findings["L3-06"].length, 1);
  assert.match(res.findings["L3-06"][0], /ASD-STE100 compliant.*min 80%/);
});

test("rbp audit --dir <repo> --stack docs catches failing docs and passes valid scaffolded docs", () => {
  const dir = makeTempDir("rbp-docs-cli-");
  try {
    const init = runRbp(["init", "--dir", dir, "--stack", "base,docs"]);
    assert.equal(init.status, 0, init.stderr);

    // Clean scaffolded repo passes both rbp audit and scripts/verify.mjs
    const passAudit = runRbp(["audit", "--dir", dir, "--stack", "base,docs", "--json"]);
    assert.equal(passAudit.status, 0, `Expected pass:\n${passAudit.stdout}\n${passAudit.stderr}`);
    const passJson = JSON.parse(passAudit.stdout);
    assert.equal(passJson.ok, true);
    assert.ok(passJson.stacks.includes("docs"));

    // Add a failing document into docs/
    fs.writeFileSync(
      path.join(dir, "docs", "broken.md"),
      `# Broken Doc

## 1. Wall

This intro paragraph violates L3-01 and has passive text that should be fixed and utilized in order to facilitate compliance.

<details open>
<summary>Details</summary>

- One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twentyone.

</details>
`
    );

    const failAudit = runRbp(["audit", "--dir", dir, "--stack", "base,docs", "--json"]);
    assert.equal(failAudit.status, 1);
    const failJson = JSON.parse(failAudit.stdout);
    assert.equal(failJson.ok, false);
    const rbp10Failures = failJson.failures.filter((f) => f.rule === "RBP-10");
    assert.ok(rbp10Failures.length >= 4, `Expected >=4 RBP-10 failures, got ${rbp10Failures.length}`);
    for (const f of rbp10Failures) {
      assert.match(f.message, /^\[RBP-10\] L3-0[1-6]:.*-> Fix:/);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
