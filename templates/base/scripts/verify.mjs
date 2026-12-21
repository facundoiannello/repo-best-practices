#!/usr/bin/env node
/**
 * Single verification entrypoint shared by humans, agents, and CI (RBP-03).
 * Runs with bounded concurrency (RBP-09) and zero third-party dependencies.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const rootDir = process.cwd();
const errors = [];

function runCheck(label, cmd, args) {
  const res = spawnSync(cmd, args, { cwd: rootDir, stdio: "inherit" });
  if (res.error) {
    errors.push(`[verify] Failed to start ${label}: ${res.error.message}`);
    return;
  }
  if (res.status !== 0) {
    errors.push(`[verify] ${label} exited with code ${res.status}`);
  }
}

// 1. Validate core JSON manifests
for (const rel of [".claude/settings.json", "alerts/catalog.json", "registry/failures.json"]) {
  const full = path.join(rootDir, rel);
  if (!fs.existsSync(full)) {
    errors.push(`[RBP-03] Missing required file ${rel}. -> Fix: Run rbp init.`);
    continue;
  }
  try {
    JSON.parse(fs.readFileSync(full, "utf8"));
  } catch (err) {
    errors.push(`[RBP-03] Invalid JSON in ${rel}: ${err.message}`);
  }
}

// 2. Run optional stack checks when present
const optionalScripts = [
  ["UI anti-slop check", "scripts/check-ui.mjs"],
  ["Agent surface sync check", "scripts/check-agent-surface.mjs"],
  ["LAYER-3 docs check", "scripts/check-docs.mjs"],
  ["Alert self-test dry run", "scripts/alert-self-test.mjs", "--dry-run"],
];

for (const [label, scriptRel, ...extraArgs] of optionalScripts) {
  const scriptPath = path.join(rootDir, scriptRel);
  if (fs.existsSync(scriptPath)) {
    runCheck(label, process.execPath, [scriptPath, ...extraArgs]);
  }
}

// 3. Run Node tests with bounded concurrency (--test-concurrency=2) when test/ exists
const testDir = path.join(rootDir, "test");
if (fs.existsSync(testDir)) {
  const testFiles = fs
    .readdirSync(testDir)
    .filter((name) => name.endsWith(".test.mjs") || name.endsWith(".test.js"));
  if (testFiles.length > 0) {
    runCheck("Unit tests", process.execPath, [
      "--test",
      "--test-concurrency=2",
      ...testFiles.map((f) => path.join("test", f)),
    ]);
  }
}

if (errors.length > 0) {
  console.error("\nVerification failed:");
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log("[verify] All checks passed.");
