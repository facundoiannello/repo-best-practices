import fs from "node:fs";
import path from "node:path";
import { parseFrontmatter, walkFiles } from "./utils.mjs";

const BLIND_TOGGLE_RE =
  /^(?:details?|more(?:\s+info(?:rmation)?)?|click\s+(?:here|to\s+expand)|expand(?:\s+all)?|show\s+more|see\s+more|info|notes?|appendix|section\s*\d*|read\s+more|additional\s+info(?:rmation)?)$/i;

const PASSIVE_VOICE_RE =
  /\b(?:is|are|was|were|be|been|being|should\s+be|must\s+be|can\s+be|will\s+be|has\s+been|have\s+been|had\s+been)\s+(?:[a-z]{3,}ed|built|done|driven|found|given|hidden|kept|known|made|put|read|run|seen|sent|set|shown|split|taken|told|written)\b/i;

const BUREAUCRATIC_WORDS_RE =
  /\b(?:utilize|utilizes|utilized|utilizing|utilization|initiate|initiates|initiated|initiating|terminate|terminates|terminated|terminating|commence|commences|commenced|endeavor|endeavors|facilitate|facilitates|facilitated|aforementioned|heretofore|subsequently|consequently|comprehensively|synergize|paradigm|ameliorate|ascertain|disseminate|effectuate|promulgate)\b/i;

const THROAT_CLEARING_RE =
  /\b(?:in\s+order\s+to|it\s+is\s+important\s+to\s+note|it\s+should\s+be\s+noted|for\s+the\s+purpose\s+of|with\s+respect\s+to|in\s+the\s+event\s+that|at\s+this\s+point\s+in\s+time|due\s+to\s+the\s+fact\s+that|as\s+a\s+matter\s+of\s+fact)\b/i;

const VANITY_COUNT_RE =
  /\b\d+\s+(?:layers?|rules?|sections?|modules?|principles?|pillars?|headings?|chapters?)\b/i;

const BOTTOM_LINE_MD_RE =
  /(?:\*\*(?:Bottom\s+line|TL;DR|Summary|Decision)\s*:?\*\*|^(?:Bottom\s+line|TL;DR|Decision)\s*:)/im;

const EXEMPT_COMMENT_RE = /<!--\s*layer3\s*:\s*exempt\s*-->/i;

export function decodeEntities(text) {
  return String(text)
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&mdash;/g, " — ")
    .replace(/&ndash;/g, " – ");
}

export function stripMarkup(text) {
  return decodeEntities(
    String(text)
      .replace(/<[^>]+>/g, " ")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/`([^`]*)`/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/_([^_]+)_/g, "$1")
  )
    .replace(/\s+/g, " ")
    .trim();
}

export function countWords(text) {
  const plain = stripMarkup(text);
  if (!plain) return 0;
  return plain
    .split(/\s+/)
    .filter((tok) => /[A-Za-z0-9]/.test(tok)).length;
}

function splitMarkdownTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells = [];
  let current = "";
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === "\\" && trimmed[i + 1] === "|") {
      current += "|";
      i++;
    } else if (trimmed[i] === "|") {
      cells.push(current.trim());
      current = "";
    } else {
      current += trimmed[i];
    }
  }
  cells.push(current.trim());
  return cells;
}

function splitSentences(rawText) {
  const plain = stripMarkup(rawText);
  if (!plain) return [];
  // Protect common abbreviations, version numbers, and dotted filenames before splitting.
  const protectedText = plain
    .replace(/\b(e\.g|i\.e|vs|etc|Dr|Mr|Ms)\./gi, "$1<DOT>")
    .replace(/(\d)\.(\d)/g, "$1<DOT>$2")
    .replace(/\b([a-zA-Z0-9_-]+)\.(mjs|js|ts|tsx|jsx|md|html|json|yml|yaml|css|py|sh|txt)\b/gi, "$1<DOT>$2");

  return protectedText
    .split(/[.!?]+(?:\s+|$)/)
    .map((s) => s.replace(/<DOT>/g, ".").trim())
    .filter((s) => countWords(s) >= 4);
}

export function evaluateSentenceSte100(rawSentence) {
  const withoutLabel = rawSentence.replace(/^\s*(?:\*\*[^*]+:\*\*|<strong>[^<]+<\/strong>)\s*/i, "");
  const plain = stripMarkup(withoutLabel);
  const words = countWords(plain);
  const reasons = [];

  if (words > 20) {
    reasons.push(`>20 words (${words}w)`);
  }

  // Strip quoted anti-examples and inline code before passive/plain-word scanning.
  const grammarTarget = decodeEntities(
    withoutLabel
      .replace(/`[^`]*`/g, " ")
      .replace(/<em>\s*["“][^"”]*["”]\s*<\/em>/gi, " ")
      .replace(/\*["“][^"”]*["”]\*/g, " ")
      .replace(/["“][^"”]*["”]/g, " ")
      .replace(/\binstead\s+of\s+(?:\*[^*]+\*|<em>[^<]+<\/em>|[a-z]+)/gi, " ")
      .replace(/<[^>]+>/g, " ")
  );

  if (PASSIVE_VOICE_RE.test(grammarTarget)) {
    reasons.push("passive voice");
  }
  if (BUREAUCRATIC_WORDS_RE.test(grammarTarget)) {
    reasons.push("non-plain word");
  }
  if (THROAT_CLEARING_RE.test(grammarTarget)) {
    reasons.push("throat-clearing phrase");
  }

  return {
    sentence: plain,
    words,
    compliant: reasons.length === 0,
    reasons,
  };
}

function isExemptDoc(content, ext) {
  if (EXEMPT_COMMENT_RE.test(content)) return true;
  if (ext === ".md") {
    const { data } = parseFrontmatter(content);
    if (!data) return false;
    if (data.layer3 === false || String(data.layer3).toLowerCase() === "exempt") return true;
    const docType = String(data.doc_type || "").toLowerCase();
    if (docType === "tutorial" || docType === "legal" || docType === "contract") return true;
  }
  return false;
}

function checkSummaryScent(rawSummary, isHtml = false) {
  const plain = stripMarkup(rawSummary);
  if (!plain) {
    return { ok: false, reason: "empty <summary> header" };
  }
  if (BLIND_TOGGLE_RE.test(plain)) {
    return { ok: false, reason: `blind toggle label "${plain}"` };
  }
  if (isHtml && /class="[^"]*\bsum-scent\b[^"]*"/i.test(rawSummary)) {
    return { ok: true };
  }
  const hasSeparator = /\s(?:—|–|-)\s|:\s/.test(plain);
  const words = countWords(plain);
  if (words < 4 || (!hasSeparator && words < 5)) {
    return { ok: false, reason: `toggle header lacks 1-line takeaway scent ("${plain}")` };
  }
  return { ok: true };
}

function auditMarkdown(content, relPath) {
  const { body } = parseFrontmatter(content);
  const lines = body.split(/\r?\n/);

  const findings = {
    "L3-01": [],
    "L3-02": [],
    "L3-03": [],
    "L3-04": [],
    "L3-05": [],
    "L3-06": [],
  };

  let inCodeFence = false;
  let detailsDepth = 0;
  let seenFirstH2 = false;
  let layer0Lines = [];
  let currentSection = null;
  const sections = [];
  const sentences = [];

  // Summary multi-line buffer
  let inSummary = false;
  let summaryBuf = "";
  let summaryLine = 0;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (/^```/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      i++;
      continue;
    }
    if (inCodeFence) {
      i++;
      continue;
    }

    // Track <summary> across single or multiple lines
    if (inSummary) {
      summaryBuf += " " + trimmed;
      if (/<\/summary>/i.test(trimmed)) {
        const inner = summaryBuf.replace(/^[\s\S]*?<summary\b[^>]*>/i, "").replace(/<\/summary>[\s\S]*$/i, "");
        const scent = checkSummaryScent(inner, false);
        if (!scent.ok) {
          findings["L3-03"].push(`${relPath}:${summaryLine} — ${scent.reason}`);
        }
        inSummary = false;
        summaryBuf = "";
      }
      i++;
      continue;
    }

    // Check <details> opening tags
    const openDetailsMatch = trimmed.match(/<details\b([^>]*)>/i);
    if (openDetailsMatch) {
      const attrs = openDetailsMatch[1] || "";
      if (/\bopen(?:\s*=|\s|$)/i.test(attrs)) {
        findings["L3-04"].push(`${relPath}:${i + 1} — <details open> must start closed by default`);
      }
      if (detailsDepth === 0 && currentSection) {
        currentSection.visibleBlocks++;
      }
      detailsDepth++;
      // Handle single-line <details><summary>...</summary>...</details>
      if (/<summary\b[^>]*>[\s\S]*?<\/summary>/i.test(trimmed)) {
        const m = trimmed.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
        const scent = checkSummaryScent(m[1], false);
        if (!scent.ok) {
          findings["L3-03"].push(`${relPath}:${i + 1} — ${scent.reason}`);
        }
      }
      if (/<\/details>/i.test(trimmed)) {
        detailsDepth = Math.max(0, detailsDepth - 1);
      }
      i++;
      continue;
    }

    if (/<\/details>/i.test(trimmed)) {
      detailsDepth = Math.max(0, detailsDepth - 1);
      i++;
      continue;
    }

    if (/<summary\b[^>]*>/i.test(trimmed)) {
      if (/<\/summary>/i.test(trimmed)) {
        const m = trimmed.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
        const scent = checkSummaryScent(m[1], false);
        if (!scent.ok) {
          findings["L3-03"].push(`${relPath}:${i + 1} — ${scent.reason}`);
        }
      } else {
        inSummary = true;
        summaryBuf = trimmed;
        summaryLine = i + 1;
      }
      i++;
      continue;
    }

    if (!trimmed || /^---+$/.test(trimmed)) {
      i++;
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const w = countWords(text);
      if (w > 12) {
        findings["L3-05"].push(`${relPath}:${i + 1} — heading has ${w} words (max 12): "${stripMarkup(text).slice(0, 60)}"`);
      }
      if (level === 2 && detailsDepth === 0) {
        seenFirstH2 = true;
        currentSection = { title: stripMarkup(text), line: i + 1, visibleBlocks: 0, visibleSubheadings: 0 };
        sections.push(currentSection);
      } else if (level === 3 && detailsDepth === 0 && currentSection) {
        currentSection.visibleSubheadings++;
      }
      i++;
      continue;
    }

    if (!seenFirstH2) {
      layer0Lines.push({ text: trimmed, line: i + 1 });
    }

    // Markdown Tables
    if (
      trimmed.startsWith("|") &&
      i + 1 < lines.length &&
      /^\|\s*[-:]+/.test(lines[i + 1].trim())
    ) {
      const headerCells = splitMarkdownTableRow(trimmed);
      for (const cell of headerCells) {
        const w = countWords(cell);
        if (w > 18) {
          findings["L3-05"].push(`${relPath}:${i + 1} — table header cell has ${w} words (max 18)`);
        }
      }
      // Check vanity count table in Layer 0
      if (!seenFirstH2 && headerCells.some((c) => VANITY_COUNT_RE.test(stripMarkup(c)))) {
        findings["L3-01"].push(`${relPath}:${i + 1} — vanity count box detected in Layer 0`);
      }
      i += 2; // skip header + separator
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const rowCells = splitMarkdownTableRow(lines[i]);
        if (detailsDepth === 0 && currentSection) {
          currentSection.visibleBlocks++;
        }
        if (!seenFirstH2 && rowCells.some((c) => VANITY_COUNT_RE.test(stripMarkup(c)))) {
          findings["L3-01"].push(`${relPath}:${i + 1} — vanity count metric detected in Layer 0`);
        }
        for (const cell of rowCells) {
          const w = countWords(cell);
          if (w > 18) {
            findings["L3-05"].push(
              `${relPath}:${i + 1} — table cell has ${w} words (max 18): "${stripMarkup(cell).slice(0, 60)}"`
            );
          }
          if (w >= 5) {
            sentences.push(...splitSentences(cell));
          }
        }
        i++;
      }
      continue;
    }

    // List items
    const listMatch = line.match(/^\s*(?:[-*]|\d+\.)\s+(.+)$/);
    if (listMatch) {
      const itemText = listMatch[1];
      const w = countWords(itemText);
      if (w > 20) {
        findings["L3-05"].push(
          `${relPath}:${i + 1} — bullet has ${w} words (max 20): "${stripMarkup(itemText).slice(0, 60)}"`
        );
      }
      if (detailsDepth === 0 && currentSection) {
        currentSection.visibleBlocks++;
      }
      sentences.push(itemText);
      i++;
      continue;
    }

    // Plain prose paragraph
    const paraStart = i + 1;
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^```/.test(lines[i].trim()) &&
      !/^#{1,4}\s+/.test(lines[i].trim()) &&
      !/^---+$/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith("|") &&
      !/^\s*(?:[-*]|\d+\.)\s+/.test(lines[i]) &&
      !/^<\/?(?:details|summary)\b/i.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    const paraText = paraLines.join(" ");
    const isMetaStrip = /^\*\*[A-Za-z0-9 /_-]+:?\*\*/.test(paraText) || /^(?:Bottom\s+line|TL;DR|Action|Decision|Standard|Scope)\s*:/i.test(paraText);

    if (!seenFirstH2) {
      // Layer 0 prose check: disallow prose wall paragraphs
      if (!isMetaStrip || countWords(paraText) > 35) {
        findings["L3-01"].push(
          `${relPath}:${paraStart} — intro prose wall in Layer 0 (${countWords(paraText)}w); keep only a 1-line Bottom line`
        );
      }
    } else if (detailsDepth === 0) {
      // Ban 1: never write an introductory paragraph under a section heading
      findings["L3-01"].push(
        `${relPath}:${paraStart} — intro wall paragraph under section "${currentSection?.title || "unknown"}"; move prose into Layer 2 toggles or bullets`
      );
    }

    sentences.push(...splitSentences(paraText));
  }

  // L3-01: Must have Layer 0 bottom line
  const layer0Text = layer0Lines.map((l) => l.text).join("\n");
  if (!BOTTOM_LINE_MD_RE.test(layer0Text)) {
    findings["L3-01"].push(`${relPath}:1 — missing Layer 0 "**Bottom line:**" lead before first section`);
  }

  // L3-02: Section chunk cap <= 7
  for (const sec of sections) {
    const count = Math.max(sec.visibleBlocks, sec.visibleSubheadings);
    if (count > 7) {
      findings["L3-02"].push(
        `${relPath}:${sec.line} — section "${sec.title}" has ${count} visible Layer 1 blocks (max 7)`
      );
    }
  }

  // L3-06: ASD-STE100 >= 80%
  const evals = sentences.map((s) => evaluateSentenceSte100(s)).filter((e) => e.words >= 4);
  if (evals.length > 0) {
    const compliant = evals.filter((e) => e.compliant).length;
    const pct = Math.round((compliant / evals.length) * 100);
    if (compliant / evals.length < 0.8) {
      const sample = evals
        .filter((e) => !e.compliant)
        .slice(0, 3)
        .map((e) => `"${e.sentence.slice(0, 48)}..." (${e.reasons.join(", ")})`)
        .join("; ");
      findings["L3-06"].push(
        `${relPath} — ${pct}% ASD-STE100 compliant (${compliant}/${evals.length} sentences, min 80%): ${sample}`
      );
    }
  }

  return findings;
}

function auditHtml(content, relPath) {
  const findings = {
    "L3-01": [],
    "L3-02": [],
    "L3-03": [],
    "L3-04": [],
    "L3-05": [],
    "L3-06": [],
  };

  // Strip non-content regions
  const cleaned = content
    .replace(/<head\b[\s\S]*?<\/head>/gi, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<pre\b[\s\S]*?<\/pre>/gi, "")
    .replace(/<code\b[^>]*class="[^"]*\bblock\b[^"]*"[^>]*>[\s\S]*?<\/code>/gi, "");

  // L3-01: Layer 0 bottom line
  const firstSectionIdx = cleaned.search(/<section\b|<h2\b/i);
  const layer0Chunk = firstSectionIdx === -1 ? cleaned : cleaned.slice(0, firstSectionIdx);
  const hasBluf =
    /class="[^"]*\bbluf\b[^"]*"/i.test(layer0Chunk) ||
    /Bottom\s+line\s*:|TL;DR\s*:|Decision\s*:/i.test(stripMarkup(layer0Chunk));
  if (!hasBluf) {
    findings["L3-01"].push(`${relPath} — missing Layer 0 bottom line (.bluf or "Bottom line:") before first section`);
  }

  // L3-01: Vanity KPI count boxes in Layer 0
  const kpiBoxRe = /<(?:div|span|article)\b[^>]*class="[^"]*\b(?:kpi|metric|stat)(?:-(?:box|card|item))?\b[^"]*"[^>]*>((?:(?!<(?:div|article)\b)[\s\S])*?)<\/(?:div|span|article)>/gi;
  for (const m of layer0Chunk.matchAll(kpiBoxRe)) {
    const kpiText = stripMarkup(m[1]);
    if (VANITY_COUNT_RE.test(kpiText)) {
      findings["L3-01"].push(`${relPath} — vanity count box detected in Layer 0 ("${kpiText.slice(0, 40)}")`);
    }
  }

  // L3-04: Default-closed Layer 2 toggles
  for (const m of cleaned.matchAll(/<details\b([^>]*)>/gi)) {
    if (/\bopen(?:\s*=|\s|$)/i.test(m[1] || "")) {
      findings["L3-04"].push(`${relPath} — <details open> must start closed by default`);
    }
  }

  // L3-03: Scented <summary> headers
  for (const m of cleaned.matchAll(/<summary\b[^>]*>([\s\S]*?)<\/summary>/gi)) {
    const scent = checkSummaryScent(m[1], true);
    if (!scent.ok) {
      findings["L3-03"].push(`${relPath} — ${scent.reason}`);
    }
  }

  // L3-01 (section intro walls) & L3-02 (chunk cap <= 7)
  const sections = [...cleaned.matchAll(/<section\b[^>]*>([\s\S]*?)<\/section>/gi)];
  for (const secMatch of sections) {
    const secHtml = secMatch[1];
    const h2Match = secHtml.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i);
    const secTitle = h2Match ? stripMarkup(h2Match[1]) : "section";

    const detailsCount = (secHtml.match(/<details\b/gi) || []).length;
    const withoutDetails = secHtml
      .replace(/<details\b[\s\S]*?<\/details>/gi, "")
      .replace(/<div\b[^>]*class="[^"]*\bsec-head\b[^"]*"[^>]*>[\s\S]*?<\/div>/gi, "");

    // Check intro wall paragraphs outside <details>
    for (const pMatch of withoutDetails.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi)) {
      const attrs = pMatch[1] || "";
      if (/class="[^"]*\b(?:bluf|eyebrow|sec-meta)\b[^"]*"/i.test(attrs)) continue;
      const w = countWords(pMatch[2]);
      if (w >= 8) {
        findings["L3-01"].push(
          `${relPath} — intro wall paragraph (${w}w) inside section "${secTitle}"`
        );
      }
    }

    const visibleLayerCells = (withoutDetails.match(/class="[^"]*\blayer-cell\b[^"]*"/gi) || []).length;
    const visibleTbodyRows = [...withoutDetails.matchAll(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/gi)].reduce(
      (sum, tb) => sum + (tb[1].match(/<tr\b/gi) || []).length,
      0
    );
    const visibleListItems = (withoutDetails.match(/<li\b/gi) || []).length;
    const totalVisible = detailsCount + visibleLayerCells + visibleTbodyRows + visibleListItems;

    if (totalVisible > 7) {
      findings["L3-02"].push(
        `${relPath} — section "${secTitle}" has ${totalVisible} visible Layer 1 blocks (max 7)`
      );
    }
  }

  // L3-05: Word budgets (headers <= 12w, cells <= 18w, bullets <= 20w)
  for (const m of cleaned.matchAll(/<h[1-4]\b[^>]*>([\s\S]*?)<\/h[1-4]>/gi)) {
    const w = countWords(m[1]);
    if (w > 12) {
      findings["L3-05"].push(`${relPath} — heading has ${w} words (max 12): "${stripMarkup(m[1]).slice(0, 60)}"`);
    }
  }
  for (const m of cleaned.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)) {
    const w = countWords(m[1]);
    if (w > 18) {
      findings["L3-05"].push(`${relPath} — table cell has ${w} words (max 18): "${stripMarkup(m[1]).slice(0, 60)}"`);
    }
  }
  for (const m of cleaned.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
    const w = countWords(m[1]);
    if (w > 20) {
      findings["L3-05"].push(`${relPath} — bullet has ${w} words (max 20): "${stripMarkup(m[1]).slice(0, 60)}"`);
    }
  }

  // L3-06: ASD-STE100 sentences >= 80%
  const sentences = [];
  for (const m of cleaned.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
    sentences.push(m[1]);
  }
  for (const m of cleaned.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi)) {
    if (/class="[^"]*\beyebrow\b[^"]*"/i.test(m[1] || "")) continue;
    sentences.push(...splitSentences(m[2]));
  }
  for (const m of cleaned.matchAll(/<span\b[^>]*class="[^"]*\blayer-desc\b[^"]*"[^>]*>([\s\S]*?)<\/span>/gi)) {
    sentences.push(...splitSentences(m[1]));
  }
  for (const m of cleaned.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)) {
    if (countWords(m[1]) >= 5) {
      sentences.push(...splitSentences(m[1]));
    }
  }

  const evals = sentences.map((s) => evaluateSentenceSte100(s)).filter((e) => e.words >= 4);
  if (evals.length > 0) {
    const compliant = evals.filter((e) => e.compliant).length;
    const pct = Math.round((compliant / evals.length) * 100);
    if (compliant / evals.length < 0.8) {
      const sample = evals
        .filter((e) => !e.compliant)
        .slice(0, 3)
        .map((e) => `"${e.sentence.slice(0, 48)}..." (${e.reasons.join(", ")})`)
        .join("; ");
      findings["L3-06"].push(
        `${relPath} — ${pct}% ASD-STE100 compliant (${compliant}/${evals.length} sentences, min 80%): ${sample}`
      );
    }
  }

  return findings;
}

export function auditDocument(content, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (isExemptDoc(content, ext)) {
    return {
      exempt: true,
      findings: { "L3-01": [], "L3-02": [], "L3-03": [], "L3-04": [], "L3-05": [], "L3-06": [] },
    };
  }
  const findings = ext === ".html" || ext === ".htm"
    ? auditHtml(content, filePath)
    : auditMarkdown(content, filePath);
  return { exempt: false, findings };
}

const RULE_META = [
  {
    code: "L3-01",
    checkId: "RBP-10a",
    passMsg: "Layer 0 bottom line present with zero intro walls or vanity count boxes.",
    fix: "Add a 1-line **Bottom line:** at the top and delete intro paragraphs or vanity count boxes.",
  },
  {
    code: "L3-02",
    checkId: "RBP-10b",
    passMsg: "All Layer 1 sections stay within the <= 7 visible blocks cap.",
    fix: "Group extra Layer 1 items into <= 7 blocks and move detail into closed Layer 2 toggles.",
  },
  {
    code: "L3-03",
    checkId: "RBP-10c",
    passMsg: "All <summary> toggle headers state topic and clear takeaway scent.",
    fix: "Replace vague toggle labels with '<strong>Topic</strong> — 1-line takeaway'.",
  },
  {
    code: "L3-04",
    checkId: "RBP-10d",
    passMsg: "All Layer 2 <details> toggles start closed by default.",
    fix: "Remove the open attribute from Layer 2 <details> tags.",
  },
  {
    code: "L3-05",
    checkId: "RBP-10e",
    passMsg: "All headers (<=12w), table cells (<=18w), and bullets (<=20w) stay within budget.",
    fix: "Trim headers to <=12 words, table cells to <=18 words, and bullets to <=20 words.",
  },
  {
    code: "L3-06",
    checkId: "RBP-10f",
    passMsg: "All scanned docs meet >= 80% ASD-STE100 clarity.",
    fix: "Shorten sentences to <=20 words, switch passive voice to active, and use plain words.",
  },
];

export function collectDocsFiles(rootDir, fileArg) {
  if (fileArg) {
    const resolved = path.resolve(fileArg);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Document file not found: ${resolved}`);
    }
    const stat = fs.statSync(resolved);
    if (stat.isFile()) return [resolved];
    return walkFiles(resolved).filter((f) => /\.(?:md|html?)$/i.test(f));
  }

  const docsDir = path.join(rootDir, "docs");
  if (!fs.existsSync(docsDir)) return [];
  return walkFiles(docsDir).filter(
    (f) => /\.(?:md|html?)$/i.test(f) && path.basename(f).toLowerCase() !== "playbook.html"
  );
}

export function runDocsChecks({ rootDir, fileArg, pass, fail }) {
  const docFiles = collectDocsFiles(rootDir, fileArg);
  if (docFiles.length === 0) {
    fail(
      "RBP-10",
      "RBP-10a",
      "No LAYER-3 documents found in docs/.",
      "Add scan-first docs under docs/ or run rbp init --stack docs."
    );
    return;
  }

  const aggregated = {
    "L3-01": [],
    "L3-02": [],
    "L3-03": [],
    "L3-04": [],
    "L3-05": [],
    "L3-06": [],
  };
  let scannedCount = 0;
  let exemptCount = 0;

  for (const file of docFiles) {
    const rel = path.relative(rootDir, file) || path.basename(file);
    const content = fs.readFileSync(file, "utf8");
    const result = auditDocument(content, rel);
    if (result.exempt) {
      exemptCount++;
      continue;
    }
    scannedCount++;
    for (const code of Object.keys(aggregated)) {
      aggregated[code].push(...result.findings[code]);
    }
  }

  for (const meta of RULE_META) {
    const issues = aggregated[meta.code];
    if (issues.length === 0) {
      pass(
        "RBP-10",
        meta.checkId,
        `${meta.code}: ${meta.passMsg} (${scannedCount} checked, ${exemptCount} exempt).`
      );
    } else {
      for (const issue of issues) {
        fail("RBP-10", meta.checkId, `${meta.code}: ${issue}.`, meta.fix);
      }
    }
  }
}
