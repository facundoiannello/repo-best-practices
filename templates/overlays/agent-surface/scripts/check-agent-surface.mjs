#!/usr/bin/env node
/**
 * Agent surface manifest & version synchronization checker (RBP-02).
 * Hard-blocks CI on any manifest, package.json, or SKILL.md version mismatch.
 */
import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const manifestPath = path.join(rootDir, "agent-surface.json");
const errors = [];

if (!fs.existsSync(manifestPath)) {
  console.error(
    "[RBP-02] Missing agent-surface.json. -> Fix: Run rbp init --stack agent-surface."
  );
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
for (const key of ["schema_version", "name", "version", "skills", "mcp_servers", "evals"]) {
  if (!(key in manifest)) {
    errors.push(`[RBP-02] agent-surface.json is missing required key "${key}".`);
  }
}

if (!manifest.evals || manifest.evals.human_gated !== true) {
  errors.push(
    "[RBP-02] agent-surface.json must set evals.human_gated: true. -> Fix: Enable human-gated eval approvals."
  );
}

const pkgPath = path.join(rootDir, "package.json");
if (fs.existsSync(pkgPath)) {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  if (pkg.version && pkg.version !== manifest.version) {
    errors.push(
      `[RBP-02] Version mismatch: package.json (${pkg.version}) != agent-surface.json (${manifest.version}). -> Fix: Synchronize versions.`
    );
  }
}

for (const skill of manifest.skills || []) {
  const full = path.join(rootDir, skill.path);
  if (!fs.existsSync(full)) {
    errors.push(`[RBP-02] Declared skill path not found: ${skill.path}.`);
    continue;
  }
  const content = fs.readFileSync(full, "utf8");
  const lines = content.split("\n");
  if (lines.length >= 100) {
    errors.push(
      `[RBP-02] Skill ${skill.path} has ${lines.length} lines (limit < 100). -> Fix: Route deep rules to standards/.`
    );
  }
  const versionMatch = content.match(/^\s*version:\s*["']?([^"'\n]+)["']?\s*$/m);
  if (!versionMatch) {
    errors.push(`[RBP-02] Skill ${skill.path} is missing version in YAML frontmatter.`);
  } else if (versionMatch[1].trim() !== manifest.version) {
    errors.push(
      `[RBP-02] Version mismatch: ${skill.path} (${versionMatch[1].trim()}) != agent-surface.json (${manifest.version}).`
    );
  }
}

if (errors.length > 0) {
  for (const err of errors) console.error(err);
  process.exit(1);
}

console.log("[check-agent-surface] RBP-02 manifest & version sync passed.");
