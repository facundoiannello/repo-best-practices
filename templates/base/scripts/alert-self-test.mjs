#!/usr/bin/env node
/**
 * Non-destructive synthetic alert fire drill (RBP-07 / AL-08).
 * Validates alerts/catalog.json and constructs a standard synthetic envelope.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dryRun = process.argv.includes("--dry-run");
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const catalogPath = path.join(repoRoot, "alerts/catalog.json");

if (!fs.existsSync(catalogPath)) {
  console.error(
    "[RBP-07] Missing alerts/catalog.json. -> Fix: Run rbp init to scaffold templates/base/alerts/catalog.json."
  );
  process.exit(1);
}

const catalog = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
if (!Array.isArray(catalog.alerts) || catalog.alerts.length === 0) {
  console.error(
    "[RBP-07] alerts/catalog.json contains no registered alerts. -> Fix: Register at least one alert entry."
  );
  process.exit(1);
}

const first = catalog.alerts[0];
const runbookPath = path.join(repoRoot, "runbooks", `${first.runbook_id}.md`);
if (!fs.existsSync(runbookPath)) {
  console.error(
    `[RBP-07] Runbook runbooks/${first.runbook_id}.md is missing for alert ${first.alert_id}. -> Fix: Copy templates/base/runbooks/TEMPLATE.md.`
  );
  process.exit(1);
}

const envelope = {
  alert_id: first.alert_id,
  fingerprint: `${catalog.service}:${first.alert_id}:synthetic-drill`,
  severity: first.severity,
  remediation_class: first.remediation_class,
  service: catalog.service,
  environment: process.env.NODE_ENV || "staging",
  deploy_sha: process.env.DEPLOY_SHA || "0000000000000000000000000000000000000000",
  rollback_sha: process.env.ROLLBACK_SHA || "0000000000000000000000000000000000000000",
  runbook_id: first.runbook_id,
  summary: `[SYNTHETIC FIRE DRILL] Verified alert pipeline for ${catalog.service}.`,
  observed_at: new Date().toISOString(),
  evidence_url: "https://logs.example.com/synthetic-fire-drill",
  synthetic: true,
};

if (dryRun) {
  console.log("[alert-self-test] Dry run passed:", JSON.stringify(envelope));
  process.exit(0);
}

console.log(
  `[alert-self-test] Ready to dispatch to ${catalog.hub_target}:`,
  JSON.stringify(envelope)
);
