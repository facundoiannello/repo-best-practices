---
id: RBP-05
title: UI Anti-Slop Standard
version: 1.0.0
applies_to: [web-ui, dashboards, html-reports, design-systems]
enforced_by: [rbp-audit, css-token-lint, review-md, visual-check]
---

# RBP-05: UI Anti-Slop Standard

Models produce generic SaaS clutter when visual rules stay vague. This standard defines hard visual bans, required layout rules, and exact checks for all frontend repositories and HTML reports.

## 1. Hard Invariants

Every UI screen, component, and standalone HTML report MUST follow these rules:

- **UI-01 (Color Palette):**
  - MUST use a small semantic palette anchored to the product brand.
  - MUST pass WCAG AA contrast (`>= 4.5:1` for body text, `>= 3:1` for UI controls and icons) in both dark mode and light mode.
  - MUST NOT use muddy yellow, beige, default Tailwind amber (`amber-*`, `#f59e0b`, `#fbbf24`, `#d97706`), or generic purple-pink gradients.

- **UI-02 (Status Indicators):**
  - MUST show state with calm plain text and a crisp icon, or a `6px` colored dot for active problem states only.
  - MUST NOT use rounded status pills (`rounded-full` filled badges), decorative `BETA` / `NEW` / `AI` chips, or tag soup.

- **UI-03 (Cards and Containers):**
  - MUST use flat `1px` hairline borders, whitespace, and clear typographic scale to separate sections.
  - MUST NOT nest cards inside cards.
  - MUST NOT add `2px`–`4px` colored left or top accent stripe bars on cards.
  - MUST NOT use glowing drop shadows (`box-shadow` with colored glow) or marketing-style icon + uppercase eyebrow stacks inside product UI.

- **UI-04 (Tables and Grouped Lists):**
  - MUST show sticky column headers on every data table.
  - MUST support sorting on primary data columns where users scan or compare rows.
  - MUST apply `font-variant-numeric: tabular-nums` to numbers, counts, currency, and dates.
  - MUST NOT render headerless columns.
  - MUST NOT repeat a field inside rows when a group header already displays that field (example: do not show the owner name on every row inside an "Owner: Alice" group).

- **UI-05 (Dedicated Alert Region):**
  - MUST render warnings, degraded states, and prerequisites in one dedicated alert region at the top of the view or panel.
  - MUST NOT stuff warning banners or error paragraphs inside table rows or scattered cards.

- **UI-06 (Motion and Layout Stability):**
  - MUST maintain `0px` Cumulative Layout Shift (CLS) during load, filter, and sort changes (reserve height/width for async content and images).
  - MUST NOT use `transition: all`. Animate only `transform` and `opacity` with fast `ease-out` timing (`120ms`–`220ms`).
  - MUST honor `@media (prefers-reduced-motion: reduce)`.

- **UI-07 (Accessibility and Focus):**
  - MUST render a visible keyboard focus ring (`:focus-visible`) on every interactive control.
  - MUST use semantic HTML elements (`<button>`, `<nav>`, `<main>`, `<table>`, `<th scope="col">`) rather than clickable `<div>` tags.

- **UI-08 (Worst-Case Data Proof):**
  - MUST test every screen against five states before merge:
    1. Empty state (`0` rows, clear next action)
    2. Single item (`1` row)
    3. Dense list (`200+` rows — sticky header and scroll stay clean)
    4. Extreme strings (`90+` character titles, unbroken URLs, missing optional fields — clean truncation, zero horizontal overflow)
    5. Active error / degraded state (renders inside the dedicated alert region)

- **UI-09 (Viewport and Theme Proof):**
  - MUST verify the live UI at desktop width (`1440px`) and mobile width (`390px`) in both dark mode and light mode before declaring UI work complete.
  - Follow the 3-tier browser rule (`RBP-09`): use HTTP/DOM checks first; open headless Chromium only for real visual screenshots and layout/CLS checks, and close tabs immediately after.

---

## 2. Bad vs. Good Examples

### Status Indicator (UI-02)

```html
<!-- BAD: rounded amber pill + decorative tag -->
<span class="rounded-full bg-amber-100 text-amber-800 px-3 py-1 text-xs font-semibold">
  PENDING REVIEW
</span>
<span class="rounded-full bg-purple-500/20 text-purple-300 px-2 py-0.5 text-xs">
  AI BETA
</span>

<!-- GOOD: calm plain text; 6px dot only for active problem states -->
<span class="state-muted">Waiting on review</span>
<span class="state-danger"><span class="dot-6px" aria-hidden="true"></span>Sync failed</span>
```

### Card & Warning Placement (UI-03, UI-05)

```html
<!-- BAD: card-in-card, colored left stripe, warning inside table row -->
<div class="card shadow-lg border-l-4 border-amber-500">
  <div class="card inner-card">
    <tr><td>Deploy</td><td class="bg-amber-50">Warning: token expires soon!</td></tr>
  </div>
</div>

<!-- GOOD: flat hairline container + dedicated alert region -->
<section class="alert-region" role="status">
  <strong>Action needed:</strong> Auth token expires in 2 days. Refresh credentials before next deploy.
</section>
<div class="table-wrap">
  <table>
    <thead><tr><th scope="col">Service</th><th scope="col">State</th></tr></thead>
    <tbody><tr><td>Deploy</td><td>Healthy</td></tr></tbody>
  </table>
</div>
```

### Grouped List (UI-04)

```text
BAD (repeats group key on every row):
  Group: Backend
  - Fix retry cap      | Backend | Open
  - Add health check   | Backend | Open

GOOD (hides attribute already shown in group header):
  Group: Backend
  - Fix retry cap      | Open
  - Add health check   | Open
```

---

## 3. Required Repo Artifacts

Every frontend repo MUST include:

1. **Semantic CSS Token File** (`styles/tokens.css` or Tailwind `@theme`):
   - Defines `--bg`, `--surface`, `--border`, `--text`, `--text-muted`, `--accent`, `--ok`, `--danger` for both light and dark themes.
   - Contains zero amber/yellow/beige hex values.
2. **Automated Token & Anti-Slop Lint** (`scripts/check-ui.mjs`, run inside `scripts/verify.mjs` and CI):
   - Blocks `transition: all`, `amber-`, `yellow-`, `#f59e0b`, `#fbbf24`, `#d97706`, and `border-l-4` / `border-l-2` accent stripes.
3. **`REVIEW.md` UI Section:**
   - States the product's visual philosophy and explicitly references `RBP-05` so human and agent reviewers reject technically valid but visually sloppy PRs.

---

## 4. Automated Checks (`rbp audit`)

`rbp audit --stack nextjs-ui` verifies:

| Check ID | What It Scans | Remediation Printed on Failure |
| :--- | :--- | :--- |
| `RBP-05a` | Presence of `styles/tokens.css` with semantic light/dark tokens | `[RBP-05] Missing semantic token file styles/tokens.css. -> Fix: Run rbp init --stack nextjs-ui.` |
| `RBP-05b` | Banned Tailwind `amber-*` / `yellow-*` classes and muddy yellow hex codes in CSS/TSX/HTML | `[RBP-05] Found banned amber/yellow token in <file>:<line>. -> Fix: Replace with semantic --accent or --danger token from styles/tokens.css.` |
| `RBP-05c` | Status components using `rounded-full` with status keywords (`status`, `badge`, `state`) | `[RBP-05] Rounded status pill detected in <file>:<line>. -> Fix: Replace with plain text + icon or a 6px dot for active problems.` |
| `RBP-05d` | Colored `border-l-2` / `border-l-4` / `border-t-2` / `border-t-4` accent stripes | `[RBP-05] Side-stripe accent detected in <file>:<line>. -> Fix: Use a flat 1px hairline border (--border).` |
| `RBP-05e` | `transition: all` or `transition-all` in styles/components | `[RBP-05] Found transition: all in <file>:<line>. -> Fix: Restrict transitions to transform and opacity.` |
| `RBP-05f` | `<table>` elements missing `<thead>` / `<th>` headers | `[RBP-05] Table in <file>:<line> lacks <thead> column headers. -> Fix: Add sticky <thead> with <th scope="col">.` |

---

## 5. Agent Verification Before PR

Before marking any UI task complete, run:

```bash
rbp audit --stack nextjs-ui
node scripts/verify.mjs
```

Then capture and inspect screenshots (or DOM layout metrics) for:
- `1440px` desktop (dark + light)
- `390px` mobile (dark + light)
- Worst-case fixture (`0` rows, `200+` rows, long strings, active alert region)
