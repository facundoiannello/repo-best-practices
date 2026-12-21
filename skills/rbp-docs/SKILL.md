---
name: rbp-docs
description: Enforce the LAYER-3 Human-Efficient Document Standard (RBP-10) on RFCs, ADRs, postmortems, policies, SLAs, specs, trackers, and HTML reports. Use when writing, auditing, or refactoring scan-first technical documents.
metadata:
  version: "1.0.0"
---

# rbp-docs

Before writing or refactoring scan-first technical docs, read `standards/10-human-efficient-documents.md`. For standalone HTML docs, also read `standards/05-ui-anti-slop.md`.

## Scope & Boundary
- **Use LAYER-3 for:** Architecture RFCs, ADRs, incident postmortems, security audits, specs, policies, SLAs, QA plans, and status trackers.
- **Do NOT use for:** Linear tutorials or legal contracts that readers must read word-for-word in sequence (mark `doc_type: tutorial` / `doc_type: legal` or `layer3: exempt`).

## Non-Negotiable Rules (L3-01 to L3-08)
1. **Layer 0 (10s):** Lead with one `**Bottom line:**`, surface any reader ask at the top, add `0–4` real metrics only (zero vanity KPI boxes on qualitative docs), and write zero intro paragraphs under headings (`L3-01`).
2. **Layer 1 (30s):** Cap every section at `<= 7` visible blocks, rows, or items (`L3-02`).
3. **Scented toggles:** Every `<summary>` states its topic and 1-line takeaway — never vague labels like `"Details"` or `"More info"` (`L3-03`).
4. **Layer 2 (on demand):** Keep all `<details>` toggles closed by default (zero `open` attributes) (`L3-04`).
5. **Word budgets:** Keep headers `<= 12` words, table cells `<= 18` words, and bullets `<= 20` words (`L3-05`).
6. **ASD-STE100 clarity:** Keep `>= 80%` of sentences `<= 20` words in active voice with plain words (`L3-06`).
7. **Visual craft & truth:** Follow `RBP-05` for HTML docs (flat 1px hairlines, dark + light, 0px overflow) and state an explicit date with verified claims only (`L3-07`, `L3-08`).

## Done Gate
Run both checks and fix every violation before reporting done:
```bash
rbp audit --dir . --stack docs
rbp audit --file <path/to/doc.md>
```
