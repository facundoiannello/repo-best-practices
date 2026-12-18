#!/usr/bin/env node
/**
 * Anti-slop UI token & CSS/TSX/HTML checker (RBP-05).
 */
import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const uiExts = new Set([".css", ".tsx", ".jsx", ".html"]);
const skipDirs = new Set(["node_modules", ".git", ".next", "dist", "build", "out"]);

const rules = [
  {
    id: "UI-01",
    pattern: /\b(?:bg|text|border|from|to|via)-(?:amber|yellow)-\d+|#(?:f59e0b|fbbf24|d97706)\b/i,
    message: "Found banned amber/yellow token",
    fix: "Replace with semantic --accent or --danger token from styles/tokens.css.",
  },
  {
    id: "UI-02",
    pattern: /rounded-full[^\n]*(?:status|badge|state)|(?:status|badge|state)[^\n]*rounded-full/i,
    message: "Rounded status pill detected",
    fix: "Replace with plain text + icon or a 6px dot for active problems.",
  },
  {
    id: "UI-03",
    pattern: /\bborder-[lt]-[24]\b/,
    message: "Side/top accent stripe detected",
    fix: "Use a flat 1px hairline border (--border).",
  },
  {
    id: "UI-06",
    pattern: /transition\s*:\s*all\b|\btransition-all\b/i,
    message: "Found transition: all",
    fix: "Restrict transitions to transform and opacity.",
  },
];

function walk(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, results);
    else if (uiExts.has(path.extname(entry.name))) results.push(full);
  }
  return results;
}

const failures = [];
if (!fs.existsSync(path.join(rootDir, "styles/tokens.css"))) {
  failures.push("[RBP-05] Missing styles/tokens.css. -> Fix: Run rbp init --stack nextjs-ui.");
}

for (const file of walk(rootDir)) {
  const rel = path.relative(rootDir, file);
  const lines = fs.readFileSync(file, "utf8").split("\n");
  lines.forEach((line, idx) => {
    for (const rule of rules) {
      if (rule.pattern.test(line)) {
        failures.push(`[${rule.id}] ${rule.message} in ${rel}:${idx + 1}. -> Fix: ${rule.fix}`);
      }
    }
  });
}

if (failures.length > 0) {
  for (const f of failures) console.error(f);
  process.exit(1);
}

console.log("[check-ui] RBP-05 anti-slop checks passed.");
