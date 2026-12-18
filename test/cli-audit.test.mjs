import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const CLI = path.join(REPO_ROOT, "bin", "rbp.mjs");

function runRbp(args) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
}

function makeTempDir(prefix = "rbp-audit-test-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("rbp audit exits 1 with remediation-grade messages on an empty directory", () => {
  const dir = makeTempDir();
  try {
    const res = runRbp(["audit", "--dir", dir]);
    assert.equal(res.status, 1);
    assert.match(res.stderr, /\[RBP-01\].*-> Fix:/);
    assert.match(res.stderr, /\[RBP-03\].*-> Fix:/);
    assert.match(res.stderr, /\[RBP-04\].*-> Fix:/);
    assert.match(res.stderr, /\[RBP-06\].*-> Fix:/);
    assert.match(res.stderr, /\[RBP-07\].*-> Fix:/);

    const jsonRes = runRbp(["audit", "--dir", dir, "--json"]);
    assert.equal(jsonRes.status, 1);
    const parsed = JSON.parse(jsonRes.stdout);
    assert.equal(parsed.ok, false);
    assert.ok(parsed.failures.length >= 5);
    for (const f of parsed.failures) {
      assert.match(f.message, /^\[RBP-\d{2}\].*-> Fix:/);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("rbp audit catches specific RBP-02, RBP-04, RBP-05, RBP-07, RBP-08, RBP-09 violations", () => {
  const dir = makeTempDir("rbp-audit-violations-");
  try {
    const init = runRbp([
      "init",
      "--dir",
      dir,
      "--stack",
      "base,nextjs-ui,agent-surface",
    ]);
    assert.equal(init.status, 0, init.stderr);

    // 1. Trigger RBP-02 version mismatch
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({ name: "demo", version: "2.0.0" })
    );

    // 2. Trigger RBP-04 Rule-of-Two violation
    fs.writeFileSync(
      path.join(dir, "registry/failures.json"),
      JSON.stringify({
        schema_version: 1,
        entries: [
          {
            id: "FAIL-999",
            pattern: "Repeated bug",
            occurrences: 2,
            status: "open",
            harness_upgrade: "",
          },
        ],
      })
    );

    // 3. Trigger RBP-05 UI anti-slop violations
    fs.mkdirSync(path.join(dir, "components"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "components/BadCard.tsx"),
      `<div className="border-l-4 bg-amber-500 transition-all">
        <span className="status rounded-full">BAD</span>
        <table><tbody><tr><td>No header</td></tr></tbody></table>
      </div>`
    );

    // 4. Trigger RBP-07 unregistered alert + RBP-09 raw browser launch
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "src/worker.mjs"),
      `emitAlert("unregistered_phantom_alert");\nawait chromium.launch({ headless: true });\n`
    );

    // 5. Trigger RBP-08 tracked .env file
    fs.writeFileSync(path.join(dir, ".env"), "API_KEY=not-for-git\n");

    const res = runRbp([
      "audit",
      "--dir",
      dir,
      "--stack",
      "base,nextjs-ui,agent-surface",
      "--json",
    ]);
    assert.equal(res.status, 1);

    const parsed = JSON.parse(res.stdout);
    const rulesHit = new Set(parsed.failures.map((f) => f.rule));
    assert.ok(rulesHit.has("RBP-02"), "Expected RBP-02 failure");
    assert.ok(rulesHit.has("RBP-04"), "Expected RBP-04 failure");
    assert.ok(rulesHit.has("RBP-05"), "Expected RBP-05 failure");
    assert.ok(rulesHit.has("RBP-07"), "Expected RBP-07 failure");
    assert.ok(rulesHit.has("RBP-08"), "Expected RBP-08 failure");
    assert.ok(rulesHit.has("RBP-09"), "Expected RBP-09 failure");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
