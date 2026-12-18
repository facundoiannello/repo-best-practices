---
name: rbp-ui
description: Enforce anti-slop UI standards (RBP-05) and 3-tier browser verification (RBP-09) on any frontend app, dashboard, component, or standalone HTML report. Use whenever building, editing, or reviewing UI.
metadata:
  version: "1.0.0"
---

# rbp-ui

Before writing or reviewing UI code, read `standards/05-ui-anti-slop.md` and `standards/09-local-resources-and-browser.md`.

## Non-Negotiable Rules
1. Use semantic tokens in `styles/tokens.css` (dark + light, WCAG AA `>= 4.5:1`). Zero muddy yellow, beige, Tailwind `amber-*` / `yellow-*`, or purple-pink gradients.
2. Zero rounded status pills (`rounded-full` filled badges) or decorative `BETA` / `NEW` / `AI` chips. Use calm plain text + crisp icon, or a `6px` dot for active problem states only.
3. Zero card-in-card nesting, colored `border-l-2`/`border-l-4` side stripes, or glowing drop shadows. Use flat `1px` hairline borders.
4. Every data table needs sticky `<thead>` headers, sortable columns, `tabular-nums`, and zero repeated group attributes.
5. Render warnings and degraded states in one dedicated alert region — never inside table rows.
6. Zero `transition: all`, `0px` CLS, visible `:focus-visible` rings, semantic HTML (`<button>`, `<table>`, `<th scope="col">`).
7. Verify five worst-case states (`0` rows, `1` row, `200+` rows, `90+` char strings, active alert) at `1440px` and `390px` in dark and light themes using the 3-tier browser policy (close tabs when done).

## Done Gate
Run both commands and fix every reported violation before reporting done:
```bash
rbp audit --dir . --stack nextjs-ui
node scripts/verify.mjs
```
