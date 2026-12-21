import fs from "node:fs";
import path from "node:path";
import { PACKAGE_ROOT, escapeHtml, parseFrontmatter } from "./utils.mjs";

function formatInline(text) {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return out;
}

function renderMarkdown(md) {
  const lines = md.split(/\r?\n/);
  const html = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code blocks
    if (line.trim().startsWith("```")) {
      const lang = line.trim().slice(3).trim();
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing fence
      const cls = lang ? ` class="lang-${escapeHtml(lang)}"` : "";
      html.push(`<pre><code${cls}>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
      continue;
    }

    // Native <details> / <summary> progressive disclosure blocks
    if (/^<details(?:\s[^>]*)?>$/i.test(line.trim())) {
      html.push(line.trim());
      i++;
      continue;
    }
    if (/^<\/details>$/i.test(line.trim())) {
      html.push("</details>");
      i++;
      continue;
    }
    if (/^<summary\b[^>]*>[\s\S]*<\/summary>$/i.test(line.trim())) {
      html.push(line.trim());
      i++;
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(line.trim())) {
      html.push("<hr />");
      i++;
      continue;
    }

    // Headings
    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      const level = Math.min(heading[1].length + 1, 5);
      html.push(`<h${level}>${formatInline(heading[2])}</h${level}>`);
      i++;
      continue;
    }

    // Tables (sticky header, semantic <th scope="col">)
    if (
      line.trim().startsWith("|") &&
      i + 1 < lines.length &&
      /^\|\s*[-:]+/.test(lines[i + 1].trim())
    ) {
      const headerCells = line
        .trim()
        .replace(/^\||\|$/g, "")
        .split("|")
        .map((c) => c.trim());
      i += 2; // skip header + separator
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const cells = lines[i]
          .trim()
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((c) => c.trim());
        rows.push(cells);
        i++;
      }
      const thead = `<thead><tr>${headerCells
        .map((c) => `<th scope="col">${formatInline(c)}</th>`)
        .join("")}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map(
          (r) =>
            `<tr>${r.map((c) => `<td>${formatInline(c)}</td>`).join("")}</tr>`
        )
        .join("")}</tbody>`;
      html.push(`<div class="table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    // Unordered list
    if (/^\s*-\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*-\s+/.test(lines[i])) {
        const text = lines[i].replace(/^\s*-\s+/, "");
        items.push(`<li>${formatInline(text)}</li>`);
        i++;
      }
      html.push(`<ul>${items.join("")}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const text = lines[i].replace(/^\s*\d+\.\s+/, "");
        items.push(`<li>${formatInline(text)}</li>`);
        i++;
      }
      html.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    // Paragraph
    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith("```") &&
      !/^#{1,4}\s+/.test(lines[i]) &&
      !/^---+$/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith("|") &&
      !/^\s*-\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !/^<\/?(?:details|summary)\b/i.test(lines[i].trim())
    ) {
      para.push(lines[i].trim());
      i++;
    }
    html.push(`<p>${formatInline(para.join(" "))}</p>`);
  }

  return html.join("\n");
}

export function buildPlaybook(options = {}) {
  const standardsDir = path.join(PACKAGE_ROOT, "standards");
  const outPath = path.resolve(options.out || path.join(process.cwd(), "docs", "playbook.html"));

  const files = fs
    .readdirSync(standardsDir)
    .filter((f) => /^\d{2}-.*\.md$/.test(f))
    .sort();

  const standards = files.map((file) => {
    const raw = fs.readFileSync(path.join(standardsDir, file), "utf8");
    const { data, body } = parseFrontmatter(raw);
    const id = data?.id || file.replace(/\.md$/, "");
    const title = data?.title || file;
    const version = data?.version || "1.0.0";
    const appliesTo = Array.isArray(data?.applies_to) ? data.applies_to : [];
    const enforcedBy = Array.isArray(data?.enforced_by) ? data.enforced_by : [];
    const bodyWithoutTopH1 = body.trimStart().replace(/^#\s+.*\r?\n+/, "");
    return {
      file,
      id,
      slug: id.toLowerCase(),
      title,
      version,
      appliesTo,
      enforcedBy,
      html: renderMarkdown(bodyWithoutTopH1),
    };
  });

  const navItems = standards
    .map(
      (s) =>
        `<li><a href="#${escapeHtml(s.slug)}"><span class="nav-id">${escapeHtml(s.id)}</span> ${escapeHtml(s.title)}</a></li>`
    )
    .join("\n");

  const sections = standards
    .map(
      (s) => `
    <article id="${escapeHtml(s.slug)}" class="standard">
      <header class="standard-header">
        <div class="meta-line">
          <span class="std-id">${escapeHtml(s.id)}</span>
          <span class="std-ver">v${escapeHtml(s.version)}</span>
          <span class="std-meta">Applies to: ${escapeHtml(s.appliesTo.join(", "))}</span>
        </div>
        <h2>${escapeHtml(s.id)}: ${escapeHtml(s.title)}</h2>
        <p class="enforced">Enforced by: ${s.enforcedBy.map((e) => `<code>${escapeHtml(e)}</code>`).join(", ")}</p>
      </header>
      <div class="standard-body">
        ${s.html}
      </div>
    </article>`
    )
    .join("\n");

  const firstId = standards[0]?.id || "RBP-01";
  const lastId = standards[standards.length - 1]?.id || "RBP-10";
  const firstNum = standards[0]?.file?.slice(0, 2) || "01";
  const lastNum = standards[standards.length - 1]?.file?.slice(0, 2) || "10";

  const documentHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Engineering Standards Playbook (${escapeHtml(firstId)} to ${escapeHtml(lastId)})</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #ffffff;
      --surface: #f8fafc;
      --border: #e2e8f0;
      --text: #0f172a;
      --text-muted: #475569;
      --accent: #1d4ed8;
      --code-bg: #f1f5f9;
      --danger: #b91c1c;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0b1120;
        --surface: #111827;
        --border: #1f2937;
        --text: #f8fafc;
        --text-muted: #94a3b8;
        --accent: #60a5fa;
        --code-bg: #1e293b;
        --danger: #f87171;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      line-height: 1.6;
    }
    :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .layout {
      display: grid;
      grid-template-columns: 280px minmax(0, 1fr);
      min-height: 100vh;
    }
    aside {
      position: sticky;
      top: 0;
      height: 100vh;
      overflow-y: auto;
      padding: 1.5rem 1.25rem;
      background: var(--surface);
      border-right: 1px solid var(--border);
    }
    aside h1 { font-size: 1rem; margin: 0 0 0.25rem; }
    aside .subtitle { font-size: 0.85rem; color: var(--text-muted); margin: 0 0 1.25rem; }
    nav ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 0.35rem; }
    nav a {
      display: block;
      padding: 0.4rem 0.5rem;
      border-radius: 4px;
      color: var(--text);
      text-decoration: none;
      font-size: 0.875rem;
      transition: opacity 150ms ease-out;
    }
    nav a:hover { color: var(--accent); opacity: 0.9; }
    .nav-id {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
      color: var(--accent);
      margin-right: 0.35rem;
    }
    main { max-width: 920px; padding: 2rem 2.5rem 4rem; }
    .hero { padding-bottom: 1.5rem; margin-bottom: 2rem; border-bottom: 1px solid var(--border); }
    .hero h1 { margin: 0 0 0.5rem; font-size: 1.85rem; }
    .hero p { margin: 0; color: var(--text-muted); }
    .standard {
      padding: 2rem 0;
      border-bottom: 1px solid var(--border);
    }
    .meta-line {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      font-size: 0.82rem;
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
      margin-bottom: 0.35rem;
    }
    .std-id { color: var(--accent); font-weight: 600; font-family: ui-monospace, monospace; }
    .standard h2 { margin: 0 0 0.5rem; font-size: 1.4rem; }
    .standard h3 { margin: 1.5rem 0 0.5rem; font-size: 1.1rem; }
    .standard h4 { margin: 1.25rem 0 0.4rem; font-size: 0.98rem; }
    .enforced { font-size: 0.85rem; color: var(--text-muted); margin: 0 0 1.25rem; }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.86em;
      background: var(--code-bg);
      padding: 0.1rem 0.35rem;
      border-radius: 3px;
    }
    pre {
      background: var(--code-bg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 0.9rem 1rem;
      overflow-x: auto;
      font-size: 0.85rem;
    }
    pre code { background: transparent; padding: 0; }
    .table-wrap { overflow-x: auto; margin: 1rem 0; border: 1px solid var(--border); border-radius: 6px; }
    table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
    thead th {
      position: sticky;
      top: 0;
      background: var(--surface);
      text-align: left;
      padding: 0.65rem 0.75rem;
      border-bottom: 1px solid var(--border);
    }
    td { padding: 0.6rem 0.75rem; border-top: 1px solid var(--border); vertical-align: top; }
    hr { border: 0; border-top: 1px solid var(--border); margin: 1.25rem 0; }
    details {
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--surface);
      margin: 0.65rem 0;
      padding: 0 1rem;
    }
    details[open] { padding-bottom: 0.85rem; }
    summary {
      cursor: pointer;
      padding: 0.7rem 0;
      font-size: 0.92rem;
      color: var(--text);
    }
    @media (max-width: 860px) {
      .layout { grid-template-columns: 1fr; }
      aside { position: static; height: auto; border-right: 0; border-bottom: 1px solid var(--border); }
      main { padding: 1.5rem 1.25rem 3rem; }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { transition-duration: 0.01ms !important; }
    }
  </style>
</head>
<body>
  <div class="layout">
    <aside aria-label="Standards navigation">
      <h1>repo-best-practices</h1>
      <p class="subtitle">Portable Engineering Playbook (${standards.length} standards)</p>
      <nav>
        <ul>
          ${navItems}
        </ul>
      </nav>
    </aside>
    <main>
      <section class="hero">
        <h1>Engineering Standards Playbook</h1>
        <p>Generated directly from <code>standards/${escapeHtml(firstNum)}-*.md</code> through <code>standards/${escapeHtml(lastNum)}-*.md</code>. Every invariant below is machine-verifiable via <code>rbp audit</code>.</p>
      </section>
      ${sections}
    </main>
  </div>
</body>
</html>
`;

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, documentHtml, "utf8");

  return {
    outPath,
    count: standards.length,
    ids: standards.map((s) => s.id),
  };
}
