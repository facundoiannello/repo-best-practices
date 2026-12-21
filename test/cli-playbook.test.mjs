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

test("rbp --help and --version work cleanly", () => {
  const help = runRbp(["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /rbp init/);
  assert.match(help.stdout, /rbp audit/);
  assert.match(help.stdout, /rbp build-playbook/);

  const ver = runRbp(["--version"]);
  assert.equal(ver.status, 0);
  assert.match(ver.stdout.trim(), /^\d+\.\d+\.\d+$/);
});

test("rbp build-playbook generates valid self-contained HTML with all 10 RBP standards", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rbp-playbook-test-"));
  const outPath = path.join(dir, "playbook.html");
  try {
    const res = runRbp(["build-playbook", "--out", outPath]);
    assert.equal(res.status, 0, res.stderr);
    assert.ok(fs.existsSync(outPath));

    const html = fs.readFileSync(outPath, "utf8");
    assert.match(html, /^<!DOCTYPE html>/);
    assert.match(html, /<th scope="col">/);
    assert.doesNotMatch(html, /&lt;\/code&gt;/);
    assert.doesNotMatch(html, /<p>&lt;details&gt;/);
    assert.match(html, /<details>/);
    assert.match(html, /<summary>/);

    const styleMatch = html.match(/<style>([\s\S]*?)<\/style>/);
    assert.ok(styleMatch, "Playbook should include embedded <style>");
    assert.doesNotMatch(styleMatch[1], /transition\s*:\s*all/i);
    assert.doesNotMatch(styleMatch[1], /#f59e0b|#fbbf24|#d97706/i);

    for (let i = 1; i <= 10; i++) {
      const id = `RBP-${String(i).padStart(2, "0")}`;
      assert.ok(html.includes(id), `Playbook missing ${id}`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
