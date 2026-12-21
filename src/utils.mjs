import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PACKAGE_ROOT = path.resolve(__dirname, "..");

export function readPackageVersion() {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(PACKAGE_ROOT, "package.json"), "utf8")
  );
  return pkg.version;
}

export function normalizeStacks(stackArg) {
  const aliases = {
    "web-ui": "nextjs-ui",
    ui: "nextjs-ui",
    agent: "agent-surface",
    python: "python-data",
    documents: "docs",
    layer3: "docs",
    "layer-3": "docs",
  };
  const valid = new Set(["base", "nextjs-ui", "agent-surface", "python-data", "docs", "alerts", "all"]);
  if (!stackArg) return ["base"];
  const raw = String(stackArg)
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .map((s) => aliases[s] || s);

  if (raw.includes("all")) {
    return ["base", "nextjs-ui", "agent-surface", "python-data", "docs"];
  }

  for (const s of raw) {
    if (!valid.has(s)) {
      throw new Error(
        `Unknown stack "${s}". Valid stacks: base, nextjs-ui (alias: web-ui), agent-surface, python-data, docs, all.`
      );
    }
  }

  const out = [];
  if (!raw.includes("base")) out.push("base");
  for (const s of raw) {
    if (s === "alerts") continue; // included in base
    if (!out.includes(s)) out.push(s);
  }
  return out;
}

export function walkFiles(dir, { skipDirs = new Set(["node_modules", ".git", ".next", "dist", "build", "out", "__pycache__"]) } = {}) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, { skipDirs }));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results.sort();
}

export function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { data: null, body: content };
  const yamlText = match[1];
  const body = match[2];
  const data = {};
  let currentParent = null;

  for (const rawLine of yamlText.split(/\r?\n/)) {
    if (!rawLine.trim() || rawLine.trim().startsWith("#")) continue;
    const indented = rawLine.match(/^\s{2,}([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (indented && currentParent) {
      if (typeof data[currentParent] !== "object" || data[currentParent] === null) {
        data[currentParent] = {};
      }
      data[currentParent][indented[1]] = parseYamlScalar(indented[2]);
      continue;
    }
    const top = rawLine.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (top) {
      const key = top[1];
      const val = top[2].trim();
      if (val === "") {
        data[key] = {};
        currentParent = key;
      } else {
        data[key] = parseYamlScalar(val);
        currentParent = null;
      }
    }
  }

  return { data, body };
}

function parseYamlScalar(raw) {
  const trimmed = raw.trim();
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    return trimmed
      .slice(1, -1)
      .split(",")
      .map((s) => s.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean);
  }
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  return trimmed;
}

export function applyTemplateVars(content, vars) {
  return content.replace(/\{\{([A-Z0-9_]+)\}\}/g, (match, key) => {
    return Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : match;
  });
}

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
