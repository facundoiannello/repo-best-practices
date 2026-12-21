import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const CLI = path.join(REPO_ROOT, "bin", "rbp.mjs");

function runRbp(args, cwd = REPO_ROOT) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd,
    encoding: "utf8",
  });
}

function makeTempDir(prefix = "rbp-init-test-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("rbp init --dry-run reports planned files without writing to disk", () => {
  const dir = makeTempDir();
  try {
    const res = runRbp(["init", "--dir", dir, "--stack", "base", "--dry-run"]);
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /\(dry-run\)/);
    assert.match(res.stdout, /CLAUDE\.md/);
    assert.equal(fs.readdirSync(dir).length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("rbp init stamps base templates, skips on rerun without --force, overwrites with --force, and passes rbp audit", () => {
  const dir = makeTempDir();
  try {
    const init1 = runRbp(["init", "--dir", dir, "--stack", "base"]);
    assert.equal(init1.status, 0, init1.stderr);
    assert.ok(fs.existsSync(path.join(dir, "CLAUDE.md")));
    assert.ok(fs.existsSync(path.join(dir, "REVIEW.md")));
    assert.ok(fs.existsSync(path.join(dir, ".claude/settings.json")));
    assert.ok(fs.existsSync(path.join(dir, "scripts/verify.mjs")));
    assert.ok(fs.existsSync(path.join(dir, "alerts/catalog.json")));
    assert.ok(fs.existsSync(path.join(dir, "registry/failures.json")));
    assert.ok(fs.existsSync(path.join(dir, ".github/workflows/ci.yml")));

    // Modify CLAUDE.md and confirm idempotent skip without --force
    const claudePath = path.join(dir, "CLAUDE.md");
    fs.appendFileSync(claudePath, "\n<!-- custom-marker -->\n");
    const init2 = runRbp(["init", "--dir", dir, "--stack", "base"]);
    assert.equal(init2.status, 0, init2.stderr);
    assert.match(init2.stdout, /skipped\s+CLAUDE\.md/);
    assert.match(fs.readFileSync(claudePath, "utf8"), /custom-marker/);

    // Force overwrite restores template
    const init3 = runRbp(["init", "--dir", dir, "--stack", "base", "--force"]);
    assert.equal(init3.status, 0, init3.stderr);
    assert.match(init3.stdout, /overwritten\s+CLAUDE\.md/);
    assert.doesNotMatch(fs.readFileSync(claudePath, "utf8"), /custom-marker/);

    // Freshly scaffolded repo MUST pass rbp audit with exit 0
    const audit = runRbp(["audit", "--dir", dir]);
    assert.equal(audit.status, 0, `Audit failed:\n${audit.stdout}\n${audit.stderr}`);
    assert.match(audit.stdout, /PASS:/);

    // Scaffolded scripts/verify.mjs MUST also pass with exit 0
    const verify = spawnSync(process.execPath, [path.join(dir, "scripts/verify.mjs")], {
      cwd: dir,
      encoding: "utf8",
    });
    assert.equal(verify.status, 0, `verify.mjs failed:\n${verify.stdout}\n${verify.stderr}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("rbp init supports all stacks + --overlay substitution and passes full audit", () => {
  const dir = makeTempDir("rbp-all-stacks-");
  const overlayPath = path.join(dir, "custom-overlay.json");
  try {
    fs.writeFileSync(
      overlayPath,
      JSON.stringify({
        SERVICE_NAME: "acme-billing",
        ORG_ALERT_CHANNEL: "#acme-ops-alerts",
        CI_RUNNER: "spot-linux-small",
        OWNER_TEAM: "core-eng",
        ROLLBACK_COMMAND: "deploy rollback --to $ROLLBACK_SHA",
      })
    );

    const init = runRbp([
      "init",
      "--dir",
      dir,
      "--stack",
      "base,nextjs-ui,agent-surface,python-data,docs",
      "--overlay",
      overlayPath,
    ]);
    assert.equal(init.status, 0, init.stderr);

    const catalog = JSON.parse(fs.readFileSync(path.join(dir, "alerts/catalog.json"), "utf8"));
    assert.equal(catalog.service, "acme-billing");
    assert.equal(catalog.hub_target, "#acme-ops-alerts");
    assert.equal(catalog.alerts[0].owner_team, "core-eng");

    const ciYml = fs.readFileSync(path.join(dir, ".github/workflows/ci.yml"), "utf8");
    assert.match(ciYml, /runs-on:\s*spot-linux-small/);

    const rbReadme = fs.readFileSync(path.join(dir, "runbooks/README.md"), "utf8");
    assert.match(rbReadme, /deploy rollback --to \$ROLLBACK_SHA/);

    // Verify all overlays exist
    assert.ok(fs.existsSync(path.join(dir, "styles/tokens.css")));
    assert.ok(fs.existsSync(path.join(dir, "agent-surface.json")));
    assert.ok(fs.existsSync(path.join(dir, "pyproject.toml")));
    assert.ok(fs.existsSync(path.join(dir, "scripts/check_contracts.py")));
    assert.ok(fs.existsSync(path.join(dir, "docs/rfc-template.md")));
    assert.ok(fs.existsSync(path.join(dir, "scripts/check-docs.mjs")));

    // Full multi-stack audit passes with exit 0
    const audit = runRbp([
      "audit",
      "--dir",
      dir,
      "--stack",
      "base,nextjs-ui,agent-surface,python-data,docs",
    ]);
    assert.equal(audit.status, 0, `Full audit failed:\n${audit.stdout}\n${audit.stderr}`);

    // verify.mjs executes all optional checks cleanly
    const verify = spawnSync(process.execPath, [path.join(dir, "scripts/verify.mjs")], {
      cwd: dir,
      encoding: "utf8",
    });
    assert.equal(verify.status, 0, `verify.mjs failed:\n${verify.stdout}\n${verify.stderr}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
