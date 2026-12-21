#!/usr/bin/env node
/**
 * LAYER-3 human-efficient document checker (RBP-10: L3-01..L3-06).
 */
import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const docsDir = path.join(rootDir, "docs");
const skipDirs = new Set(["node_modules", ".git", ".next", "dist", "build", "out"]);

const blindToggleRe =
  /^(?:details?|more(?:\s+info(?:rmation)?)?|click\s+(?:here|to\s+expand)|expand|show\s+more|see\s+more|info|notes?)$/i;
const passiveRe =
  /\b(?:is|are|was|were|be|been|being|should\s+be|must\s+be|can\s+be|will\s+be|has\s+been|have\s+been)\s+(?:[a-z]{3,}ed|built|done|found|given|hidden|kept|made|put|read|run|seen|sent|set|shown|taken|written)\b/i;
const bureaucraticRe =
  /\b(?:utilize|utilizes|utilized|initiate|initiates|initiated|terminate|terminates|terminated|commence|endeavor|facilitate|aforementioned|subsequently|consequently|comprehensively)\b/i;
const throatClearRe =
  /\b(?:in\s+order\s+to|it\s+is\s+important\s+to\s+note|for\s+the\s+purpose\s+of|due\s+to\s+the\s+fact\s+that)\b/i;

function stripMarkup(str) {
  return String(str)
    .replace(/<[^>]+>/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[`*_]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function countWords(str) {
  const plain = stripMarkup(str);
  return plain ? plain.split(/\s+/).filter((t) => /[A-Za-z0-9]/.test(t)).length : 0;
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(?:md|html?)$/i.test(entry.name) && entry.name.toLowerCase() !== "playbook.html") {
      out.push(full);
    }
  }
  return out.sort();
}

const files = walk(docsDir);
if (files.length === 0) {
  console.error("[RBP-10] No LAYER-3 documents found in docs/. -> Fix: Add scan-first docs under docs/.");
  process.exit(1);
}

const failures = [];

for (const file of files) {
  const rel = path.relative(rootDir, file);
  const raw = fs.readFileSync(file, "utf8");
  if (/<!--\s*layer3\s*:\s*exempt\s*-->/i.test(raw) || /^doc_type:\s*(?:tutorial|legal)\b/im.test(raw)) {
    continue;
  }

  const body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
  const lines = body.split(/\r?\n/);
  let inFence = false;
  let detailsDepth = 0;
  let seenH2 = false;
  let hasBottomLine = false;
  let sectionTitle = "";
  let sectionBlocks = 0;
  const sentences = [];

  const flushSection = () => {
    if (seenH2 && sectionBlocks > 7) {
      failures.push(`[RBP-10] L3-02: ${rel} section "${sectionTitle}" has ${sectionBlocks} visible blocks (max 7).`);
    }
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const trimmed = lines[idx].trim();
    if (/^```/.test(trimmed)) {
      inFence = !inFence;
      continue;
    }
    if (inFence || !trimmed || /^---+$/.test(trimmed)) continue;

    if (/<details\b/i.test(trimmed)) {
      if (/<details\b[^>]*\bopen(?:\s*=|\s|$)/i.test(trimmed)) {
        failures.push(`[RBP-10] L3-04: ${rel}:${idx + 1} has <details open> (must start closed).`);
      }
      if (detailsDepth === 0 && seenH2) sectionBlocks++;
      detailsDepth++;
      continue;
    }
    if (/<\/details>/i.test(trimmed)) {
      detailsDepth = Math.max(0, detailsDepth - 1);
      continue;
    }
    const sumMatch = trimmed.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
    if (sumMatch) {
      const plain = stripMarkup(sumMatch[1]);
      if (blindToggleRe.test(plain) || countWords(plain) < 4) {
        failures.push(`[RBP-10] L3-03: ${rel}:${idx + 1} blind toggle label "${plain}".`);
      }
      continue;
    }

    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      if (countWords(hMatch[2]) > 12) {
        failures.push(`[RBP-10] L3-05: ${rel}:${idx + 1} heading exceeds 12 words.`);
      }
      if (hMatch[1].length === 2 && detailsDepth === 0) {
        flushSection();
        seenH2 = true;
        sectionTitle = stripMarkup(hMatch[2]);
        sectionBlocks = 0;
      }
      continue;
    }

    if (!seenH2 && /\*\*(?:Bottom\s+line|TL;DR|Summary|Decision)\s*:?\*\*/i.test(trimmed)) {
      hasBottomLine = true;
      continue;
    }

    const listMatch = lines[idx].match(/^\s*(?:[-*]|\d+\.)\s+(.+)$/);
    if (listMatch) {
      if (countWords(listMatch[1]) > 20) {
        failures.push(`[RBP-10] L3-05: ${rel}:${idx + 1} bullet exceeds 20 words.`);
      }
      if (detailsDepth === 0 && seenH2) sectionBlocks++;
      sentences.push(listMatch[1]);
      continue;
    }

    if (trimmed.startsWith("|")) {
      if (!/^\|\s*[-:]+/.test(trimmed) && detailsDepth === 0 && seenH2) {
        const isHeader = idx + 1 < lines.length && /^\|\s*[-:]+/.test(lines[idx + 1].trim());
        if (!isHeader) sectionBlocks++;
      }
      continue;
    }

    if (seenH2 && detailsDepth === 0) {
      failures.push(`[RBP-10] L3-01: ${rel}:${idx + 1} intro wall paragraph under "${sectionTitle}".`);
    }
    sentences.push(trimmed);
  }
  flushSection();

  if (!hasBottomLine && !/class="[^"]*\bbluf\b[^"]*"/i.test(raw)) {
    failures.push(`[RBP-10] L3-01: ${rel} missing Layer 0 bottom line.`);
  }

  const evals = sentences
    .map((s) => s.replace(/^\s*\*\*[^*]+:\*\*\s*/, ""))
    .filter((s) => countWords(s) >= 4);
  if (evals.length > 0) {
    const ok = evals.filter(
      (s) => countWords(s) <= 20 && !passiveRe.test(s) && !bureaucraticRe.test(s) && !throatClearRe.test(s)
    ).length;
    if (ok / evals.length < 0.8) {
      failures.push(`[RBP-10] L3-06: ${rel} below 80% ASD-STE100 compliance (${ok}/${evals.length}).`);
    }
  }
}

if (failures.length > 0) {
  for (const f of failures) console.error(f);
  process.exit(1);
}

console.log(`[check-docs] RBP-10 LAYER-3 checks passed (${files.length} file(s)).`);
