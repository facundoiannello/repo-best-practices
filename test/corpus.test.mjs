import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseFrontmatter, walkFiles } from "../src/utils.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");

const EXPECTED_STANDARDS = [
  ["01-ci-and-spot-runners.md", "RBP-01"],
  ["02-agent-surface.md", "RBP-02"],
  ["03-ci-over-prose-and-hooks.md", "RBP-03"],
  ["04-review-and-adrs.md", "RBP-04"],
  ["05-ui-anti-slop.md", "RBP-05"],
  ["06-previews-and-rollback.md", "RBP-06"],
  ["07-alerts-and-self-healing.md", "RBP-07"],
  ["08-security-fail-closed.md", "RBP-08"],
  ["09-local-resources-and-browser.md", "RBP-09"],
  ["10-human-efficient-documents.md", "RBP-10"],
];

const EXPECTED_SKILLS = [
  "rbp-new-repo",
  "rbp-ui",
  "rbp-ci",
  "rbp-alerts",
  "rbp-agent-surface",
  "rbp-docs",
];

// SHA-256 (16-hex) digests of normalized private/company terms so no internal
// names ever appear in plaintext inside this public repository.
const BLOCKED_TERM_DIGESTS = new Set([
  "c559f6677f635fe6",
  "ce306ebee4a71219",
  "c1745ff8dcf7627f",
  "69bfe1e6e44821df",
  "02ac0fabc35a00b7",
  "f19bde44aa19ba6f",
  "dcec2ce07c65d1aa",
  "e30826d7c63e1a15",
  "f06adf207f59e042",
  "b8edee4b8509db86",
  "0b496246d74b9ba7",
  "6d5906386a0386fd",
  "07b5145d1ccdc994",
]);

function sha16(str) {
  return crypto.createHash("sha256").update(str).digest("hex").slice(0, 16);
}

test("all 10 standards exist with valid YAML frontmatter schema", () => {
  for (const [filename, expectedId] of EXPECTED_STANDARDS) {
    const full = path.join(REPO_ROOT, "standards", filename);
    assert.ok(fs.existsSync(full), `Missing standard ${filename}`);
    const { data, body } = parseFrontmatter(fs.readFileSync(full, "utf8"));
    assert.ok(data, `Missing frontmatter in ${filename}`);
    assert.equal(data.id, expectedId, `Wrong id in ${filename}`);
    assert.equal(data.version, "1.0.0", `Wrong version in ${filename}`);
    assert.ok(typeof data.title === "string" && data.title.length > 5, `Missing title in ${filename}`);
    assert.ok(Array.isArray(data.applies_to) && data.applies_to.length > 0, `Missing applies_to in ${filename}`);
    assert.ok(Array.isArray(data.enforced_by) && data.enforced_by.length > 0, `Missing enforced_by in ${filename}`);
    assert.match(body, /##\s+1\.\s+Hard Invariants/, `Missing Hard Invariants section in ${filename}`);
  }
});

test("all 6 modular skills exist, have valid frontmatter, and are strictly under 100 lines", () => {
  for (const skillName of EXPECTED_SKILLS) {
    const full = path.join(REPO_ROOT, "skills", skillName, "SKILL.md");
    assert.ok(fs.existsSync(full), `Missing skill ${skillName}/SKILL.md`);
    const raw = fs.readFileSync(full, "utf8");
    const lineCount = raw.split(/\r?\n/).length;
    assert.ok(lineCount < 100, `Skill ${skillName} has ${lineCount} lines (must be < 100)`);
    const { data } = parseFrontmatter(raw);
    assert.ok(data, `Missing frontmatter in ${skillName}`);
    assert.equal(data.name, skillName);
    assert.ok(typeof data.description === "string" && data.description.length > 20);
    assert.equal(data.metadata?.version, "1.0.0", `Missing metadata.version in ${skillName}`);
  }
});

test("package.json declares zero third-party runtime dependencies", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
});

test("public hygiene: zero company names, private emails, internal URLs, or secrets anywhere in repo", () => {
  const files = walkFiles(REPO_ROOT, {
    skipDirs: new Set([".git", "node_modules"]),
  });
  assert.ok(files.length > 20, "Expected full repository file list");

  const emailRe = /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g;
  const secretRe = /\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[0-9A-Za-z-]{10,})\b|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/;
  const internalUrlRe = /https?:\/\/[^\s"'`)]*(?:\.internal|\.corp|slack\.com\/archives\/)/i;

  const violations = [];

  for (const file of files) {
    const rel = path.relative(REPO_ROOT, file);
    const content = fs.readFileSync(file, "utf8");

    // 1. Secret patterns
    if (secretRe.test(content)) {
      violations.push(`Secret token pattern detected in ${rel}`);
    }

    // 2. Internal URLs
    if (internalUrlRe.test(content)) {
      violations.push(`Internal URL pattern detected in ${rel}`);
    }

    // 3. Non-placeholder emails
    for (const m of content.matchAll(emailRe)) {
      const domain = m[1].toLowerCase();
      if (domain !== "example.com" && domain !== "users.noreply.github.com") {
        violations.push(`Non-example email "${m[0]}" detected in ${rel}`);
      }
    }

    // 4. Company / internal term n-gram digest check (1-gram, 2-gram, 3-gram + hyphenated tokens)
    const lower = content.toLowerCase();
    const rawTokens = lower.match(/[a-z0-9][a-z0-9._-]*/g) || [];
    for (const tok of rawTokens) {
      const compact = tok.replace(/[^a-z0-9]+/g, "");
      if (BLOCKED_TERM_DIGESTS.has(sha16(tok)) || BLOCKED_TERM_DIGESTS.has(sha16(compact))) {
        violations.push(`Blocked private/company term matched in ${rel} (token digest hit)`);
        break;
      }
    }

    const words = lower.replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean);
    for (let i = 0; i < words.length; i++) {
      const w1 = words[i];
      const w2 = i + 1 < words.length ? `${words[i]} ${words[i + 1]}` : null;
      const w3 = i + 2 < words.length ? `${words[i]} ${words[i + 1]} ${words[i + 2]}` : null;
      const w4 = i + 3 < words.length ? `${words[i]} ${words[i + 1]} ${words[i + 2]} ${words[i + 3]}` : null;
      for (const phrase of [w1, w2, w3, w4]) {
        if (phrase && BLOCKED_TERM_DIGESTS.has(sha16(phrase))) {
          violations.push(`Blocked private/company phrase matched in ${rel}`);
          break;
        }
      }
    }
  }

  assert.deepEqual(violations, [], `Public hygiene violations:\n${violations.join("\n")}`);
});
