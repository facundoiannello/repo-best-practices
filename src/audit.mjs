import fs from "node:fs";
import path from "node:path";
import { runDocsChecks } from "./docs-audit.mjs";
import { normalizeStacks, parseFrontmatter, walkFiles } from "./utils.mjs";

const SECRET_PATTERNS = [
  { name: "GitHub PAT", regex: /\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/ },
  { name: "AWS Access Key", regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "Slack Token", regex: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ },
  { name: "Private Key Block", regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
];

const UI_RULES = [
  {
    id: "RBP-05",
    regex: /\b(?:bg|text|border|from|to|via)-(?:amber|yellow)-\d+|#(?:f59e0b|fbbf24|d97706)\b/i,
    msg: "Found banned amber/yellow token",
    fix: "Replace with semantic --accent or --danger token from styles/tokens.css.",
  },
  {
    id: "RBP-05",
    regex: /rounded-full[^\n]*(?:status|badge|state)|(?:status|badge|state)[^\n]*rounded-full/i,
    msg: "Rounded status pill detected",
    fix: "Replace with plain text + icon or a 6px dot for active problems.",
  },
  {
    id: "RBP-05",
    regex: /\bborder-[lt]-[24]\b/,
    msg: "Side or top accent stripe detected",
    fix: "Use a flat 1px hairline border (--border).",
  },
  {
    id: "RBP-05",
    regex: /transition\s*:\s*all\b|\btransition-all\b/i,
    msg: "Found transition: all",
    fix: "Restrict transitions to transform and opacity.",
  },
];

const RAW_BROWSER_PATTERNS = [
  /chromium\.launch\s*\(/,
  /Google Chrome[^\n]*--headless/i,
  /--remote-debugging-port(?:=|\s+)\d+/,
];

function detectStacks(rootDir, stackArg) {
  if (stackArg) {
    return normalizeStacks(stackArg);
  }
  const stacks = ["base"];
  if (
    fs.existsSync(path.join(rootDir, "styles/tokens.css")) ||
    fs.existsSync(path.join(rootDir, "ui-checklist.json")) ||
    fs.existsSync(path.join(rootDir, "next.config.mjs")) ||
    fs.existsSync(path.join(rootDir, "next.config.js")) ||
    fs.existsSync(path.join(rootDir, "next.config.ts"))
  ) {
    stacks.push("nextjs-ui");
  }
  if (fs.existsSync(path.join(rootDir, "agent-surface.json"))) {
    stacks.push("agent-surface");
  }
  if (fs.existsSync(path.join(rootDir, "pyproject.toml"))) {
    stacks.push("python-data");
  }
  if (fs.existsSync(path.join(rootDir, "scripts/check-docs.mjs"))) {
    stacks.push("docs");
  }
  return stacks;
}

export function runAudit(options = {}) {
  const rootDir = path.resolve(options.dir || process.cwd());
  const checks = [];
  const failures = [];

  function pass(rule, checkId, detail) {
    checks.push({ rule, checkId, status: "pass", detail });
  }

  function fail(rule, checkId, problem, fix) {
    const formatted = `[${rule}] ${problem} -> Fix: ${fix}`;
    checks.push({ rule, checkId, status: "fail", detail: formatted });
    failures.push({ rule, checkId, message: formatted });
  }

  // Standalone single-file / docs-target mode (RBP-10)
  if (options.file) {
    runDocsChecks({ rootDir, fileArg: options.file, pass, fail });
    const passedCount = checks.filter((c) => c.status === "pass").length;
    const failedCount = failures.length;
    return {
      ok: failedCount === 0,
      dir: rootDir,
      file: path.resolve(options.file),
      stacks: ["docs"],
      summary: { passed: passedCount, failed: failedCount },
      checks,
      failures,
    };
  }

  const stacks = detectStacks(rootDir, options.stack);

  // --- RBP-01: CI Workflow Diet & Spot Runners ---
  const workflowsDir = path.join(rootDir, ".github", "workflows");
  const workflowFiles = fs.existsSync(workflowsDir)
    ? fs
        .readdirSync(workflowsDir)
        .filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"))
        .map((f) => path.join(workflowsDir, f))
    : [];

  let anyGitleaks = false;
  let anyVerifyStep = false;

  if (workflowFiles.length === 0) {
    fail(
      "RBP-01",
      "RBP-01a",
      "No CI workflow found in .github/workflows/.",
      "Run rbp init or copy templates/base/.github/workflows/ci.yml."
    );
  } else {
    pass("RBP-01", "RBP-01a", `Found ${workflowFiles.length} CI workflow(s).`);
    for (const wf of workflowFiles) {
      const rel = path.relative(rootDir, wf);
      const content = fs.readFileSync(wf, "utf8");

      if (/concurrency\s*:/m.test(content) && /cancel-in-progress\s*:\s*true/m.test(content)) {
        pass("RBP-01", "RBP-01b", `${rel} cancels superseded runs.`);
      } else {
        fail(
          "RBP-01",
          "RBP-01b",
          `Workflow ${rel} is missing concurrency.cancel-in-progress: true.`,
          "Add the concurrency block from templates/base/.github/workflows/ci.yml."
        );
      }

      if (/timeout-minutes\s*:\s*\d+/m.test(content)) {
        pass("RBP-01", "RBP-01c", `${rel} sets explicit timeout-minutes.`);
      } else {
        fail(
          "RBP-01",
          "RBP-01c",
          `Workflow ${rel} is missing timeout-minutes.`,
          `Add timeout-minutes: 10 to each job in ${rel}.`
        );
      }

      if (/permissions\s*:/m.test(content)) {
        pass("RBP-01", "RBP-01d", `${rel} declares explicit permissions.`);
      } else {
        fail(
          "RBP-01",
          "RBP-01d",
          `Workflow ${rel} does not declare least-privilege permissions.`,
          `Add permissions: { contents: read } to ${rel}.`
        );
      }

      if (/gitleaks/i.test(content)) anyGitleaks = true;
      if (/verify\.mjs|node\s+--test|npm\s+test/i.test(content)) anyVerifyStep = true;
    }
  }

  // --- RBP-02: Agent Surface (optional stack) ---
  if (stacks.includes("agent-surface")) {
    const manifestPath = path.join(rootDir, "agent-surface.json");
    if (!fs.existsSync(manifestPath)) {
      fail(
        "RBP-02",
        "RBP-02a",
        "Missing agent-surface.json.",
        "Run rbp init --stack agent-surface to scaffold templates/overlays/agent-surface/agent-surface.json."
      );
    } else {
      try {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        const requiredKeys = ["schema_version", "name", "version", "skills", "mcp_servers", "evals"];
        const missing = requiredKeys.filter((k) => !(k in manifest));
        if (missing.length > 0) {
          fail(
            "RBP-02",
            "RBP-02a",
            `agent-surface.json is missing required key(s): ${missing.join(", ")}.`,
            "Copy required fields from templates/overlays/agent-surface/agent-surface.json."
          );
        } else {
          pass("RBP-02", "RBP-02a", "agent-surface.json schema is valid.");
        }

        if (manifest.evals && manifest.evals.human_gated === true) {
          pass("RBP-02", "RBP-02d", "agent-surface.json enables human-gated evals.");
        } else {
          fail(
            "RBP-02",
            "RBP-02d",
            "agent-surface.json must set evals.human_gated: true.",
            "Set evals.human_gated to true in agent-surface.json."
          );
        }

        const pkgPath = path.join(rootDir, "package.json");
        if (fs.existsSync(pkgPath)) {
          const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
          if (pkg.version && manifest.version && pkg.version !== manifest.version) {
            fail(
              "RBP-02",
              "RBP-02b",
              `Version mismatch between package.json (${pkg.version}) and agent-surface.json (${manifest.version}).`,
              "Align versions in package.json and agent-surface.json, then run node scripts/check-agent-surface.mjs."
            );
          } else {
            pass("RBP-02", "RBP-02b", "package.json and agent-surface.json versions match.");
          }
        }

        for (const skill of manifest.skills || []) {
          const skillFull = path.join(rootDir, skill.path || "");
          if (!fs.existsSync(skillFull)) {
            fail(
              "RBP-02",
              "RBP-02c",
              `Declared skill path not found: ${skill.path}.`,
              "Create the skill file or remove the stale entry from agent-surface.json."
            );
            continue;
          }
          const skillContent = fs.readFileSync(skillFull, "utf8");
          const lineCount = skillContent.split(/\r?\n/).length;
          if (lineCount >= 100) {
            fail(
              "RBP-02",
              "RBP-02c",
              `Skill ${skill.path} has ${lineCount} lines (must be < 100).`,
              "Trim SKILL.md and move deep specification into standards/."
            );
          }
          const { data } = parseFrontmatter(skillContent);
          const skillVer = data?.metadata?.version || data?.version;
          if (skillVer !== manifest.version) {
            fail(
              "RBP-02",
              "RBP-02b",
              `Version mismatch between ${skill.path} (${skillVer || "missing"}) and agent-surface.json (${manifest.version}).`,
              "Align skill metadata.version with agent-surface.json."
            );
          }
        }
      } catch (err) {
        fail(
          "RBP-02",
          "RBP-02a",
          `Invalid JSON in agent-surface.json (${err.message}).`,
          "Fix JSON syntax or copy templates/overlays/agent-surface/agent-surface.json."
        );
      }
    }

    if (!fs.existsSync(path.join(rootDir, "scripts/check-agent-surface.mjs"))) {
      fail(
        "RBP-02",
        "RBP-02e",
        "Missing scripts/check-agent-surface.mjs.",
        "Run rbp init --stack agent-surface to scaffold scripts/check-agent-surface.mjs."
      );
    } else {
      pass("RBP-02", "RBP-02e", "scripts/check-agent-surface.mjs is present.");
    }
  }

  // --- RBP-03: Executable CI over Prose & Fail-Closed Hooks ---
  const claudeMdPath = path.join(rootDir, "CLAUDE.md");
  let claudeMdText = "";
  if (!fs.existsSync(claudeMdPath)) {
    fail(
      "RBP-03",
      "RBP-03a",
      "Missing root CLAUDE.md.",
      "Run rbp init or copy templates/base/CLAUDE.md."
    );
  } else {
    claudeMdText = fs.readFileSync(claudeMdPath, "utf8");
    const lineCount = claudeMdText.split(/\r?\n/).length;
    if (lineCount > 250) {
      fail(
        "RBP-03",
        "RBP-03a",
        `CLAUDE.md has ${lineCount} lines (limit <= 250).`,
        "Move repeatable rules into scripts/verify.mjs and keep CLAUDE.md concise."
      );
    } else {
      pass("RBP-03", "RBP-03a", `CLAUDE.md is concise (${lineCount} lines).`);
    }
  }

  const claudeSettingsPath = path.join(rootDir, ".claude", "settings.json");
  let deniesEnvSecrets = false;
  if (!fs.existsSync(claudeSettingsPath)) {
    fail(
      "RBP-03",
      "RBP-03b",
      "Missing fail-closed .claude/settings.json.",
      "Run rbp init or copy templates/base/.claude/settings.json."
    );
  } else {
    try {
      const settings = JSON.parse(fs.readFileSync(claudeSettingsPath, "utf8"));
      const denyList = settings?.permissions?.deny;
      if (!Array.isArray(denyList) || denyList.length === 0) {
        fail(
          "RBP-03",
          "RBP-03b",
          ".claude/settings.json is missing non-empty permissions.deny rules.",
          "Copy templates/base/.claude/settings.json."
        );
      } else {
        pass("RBP-03", "RBP-03b", `.claude/settings.json declares ${denyList.length} deny rule(s).`);
        deniesEnvSecrets = denyList.some((rule) => /\.env/i.test(String(rule)));
      }
    } catch (err) {
      fail(
        "RBP-03",
        "RBP-03b",
        `Invalid JSON in .claude/settings.json (${err.message}).`,
        "Fix JSON syntax or copy templates/base/.claude/settings.json."
      );
    }
  }

  const verifyScriptPath = path.join(rootDir, "scripts", "verify.mjs");
  let verifyScriptText = "";
  if (!fs.existsSync(verifyScriptPath)) {
    fail(
      "RBP-03",
      "RBP-03c",
      "Missing single verification entrypoint scripts/verify.mjs.",
      "Run rbp init or copy templates/base/scripts/verify.mjs."
    );
  } else {
    verifyScriptText = fs.readFileSync(verifyScriptPath, "utf8");
    pass("RBP-03", "RBP-03c", "scripts/verify.mjs is present.");
  }

  // --- RBP-04: Review Philosophy, ADRs & Failure Registry ---
  const reviewMdPath = path.join(rootDir, "REVIEW.md");
  if (!fs.existsSync(reviewMdPath) || fs.readFileSync(reviewMdPath, "utf8").trim().length < 40) {
    fail(
      "RBP-04",
      "RBP-04a",
      "Missing or empty REVIEW.md.",
      "Run rbp init or copy templates/base/REVIEW.md."
    );
  } else {
    pass("RBP-04", "RBP-04a", "REVIEW.md is present.");
  }

  const failuresPath = path.join(rootDir, "registry", "failures.json");
  if (!fs.existsSync(failuresPath)) {
    fail(
      "RBP-04",
      "RBP-04b",
      "Missing registry/failures.json.",
      "Run rbp init or copy templates/base/registry/failures.json."
    );
  } else {
    try {
      const reg = JSON.parse(fs.readFileSync(failuresPath, "utf8"));
      if (typeof reg.schema_version !== "number" || !Array.isArray(reg.entries)) {
        fail(
          "RBP-04",
          "RBP-04b",
          "registry/failures.json must include numeric schema_version and entries array.",
          "Copy templates/base/registry/failures.json."
        );
      } else {
        pass("RBP-04", "RBP-04b", "registry/failures.json schema is valid.");
        let ruleOfTwoOk = true;
        for (const entry of reg.entries) {
          if (
            typeof entry.occurrences === "number" &&
            entry.occurrences >= 2 &&
            (entry.status !== "enforced" || !entry.harness_upgrade)
          ) {
            ruleOfTwoOk = false;
            fail(
              "RBP-04",
              "RBP-04c",
              `Rule-of-Two violation for ${entry.id || "unnamed"} (occurrences >= 2 without enforced harness_upgrade).`,
              "Add an automated check/eval and set status: 'enforced' with harness_upgrade in registry/failures.json."
            );
          }
        }
        if (ruleOfTwoOk) {
          pass("RBP-04", "RBP-04c", "Rule-of-Two failure registry checks passed.");
        }
      }
    } catch (err) {
      fail(
        "RBP-04",
        "RBP-04b",
        `Invalid JSON in registry/failures.json (${err.message}).`,
        "Fix JSON syntax or copy templates/base/registry/failures.json."
      );
    }
  }

  // --- RBP-05: UI Anti-Slop (when nextjs-ui stack active) ---
  if (stacks.includes("nextjs-ui")) {
    const tokenCandidates = [
      "styles/tokens.css",
      "src/styles/tokens.css",
      "app/tokens.css",
    ];
    const tokenFile = tokenCandidates.find((rel) => fs.existsSync(path.join(rootDir, rel)));
    if (!tokenFile) {
      fail(
        "RBP-05",
        "RBP-05a",
        "Missing semantic token file styles/tokens.css.",
        "Run rbp init --stack nextjs-ui to scaffold templates/overlays/nextjs-ui/styles/tokens.css."
      );
    } else {
      const tokenCss = fs.readFileSync(path.join(rootDir, tokenFile), "utf8");
      const reqTokens = ["--bg", "--surface", "--border", "--text", "--accent", "--danger"];
      const missingTokens = reqTokens.filter((t) => !tokenCss.includes(t));
      if (missingTokens.length > 0) {
        fail(
          "RBP-05",
          "RBP-05a",
          `${tokenFile} is missing semantic token(s): ${missingTokens.join(", ")}.`,
          "Define all required tokens from templates/overlays/nextjs-ui/styles/tokens.css."
        );
      } else {
        pass("RBP-05", "RBP-05a", `${tokenFile} defines semantic light/dark tokens.`);
      }
    }

    const uiExts = new Set([".css", ".tsx", ".jsx", ".html"]);
    const allUiFiles = walkFiles(rootDir).filter((f) => uiExts.has(path.extname(f)));
    let uiViolations = 0;

    for (const file of allUiFiles) {
      const rel = path.relative(rootDir, file);
      const content = fs.readFileSync(file, "utf8");
      const lines = content.split(/\r?\n/);

      lines.forEach((line, idx) => {
        for (const rule of UI_RULES) {
          if (rule.regex.test(line)) {
            uiViolations++;
            fail(rule.id, "RBP-05b", `${rule.msg} in ${rel}:${idx + 1}.`, rule.fix);
          }
        }
      });

      if (/<table\b/i.test(content) && !/<thead\b/i.test(content)) {
        uiViolations++;
        fail(
          "RBP-05",
          "RBP-05f",
          `Table in ${rel} lacks <thead> column headers.`,
          "Add a sticky <thead> with <th scope='col'> headers."
        );
      }
    }

    if (uiViolations === 0) {
      pass("RBP-05", "RBP-05b", `Scanned ${allUiFiles.length} UI file(s) with zero anti-slop violations.`);
    }
  }

  // --- RBP-06: Previews & Rollback-Point-First ---
  const runbooksReadmePath = path.join(rootDir, "runbooks", "README.md");
  if (!fs.existsSync(runbooksReadmePath)) {
    fail(
      "RBP-06",
      "RBP-06a",
      "Missing runbooks/README.md with rollback instructions.",
      "Run rbp init or copy templates/base/runbooks/README.md."
    );
  } else {
    const rbReadme = fs.readFileSync(runbooksReadmePath, "utf8");
    if (!/rollback/i.test(rbReadme)) {
      fail(
        "RBP-06",
        "RBP-06a",
        "runbooks/README.md does not document rollback / rollback_sha recovery.",
        "Add the rollback procedure from templates/base/runbooks/README.md."
      );
    } else {
      pass("RBP-06", "RBP-06a", "runbooks/README.md documents rollback recovery.");
    }
  }

  if (workflowFiles.length > 0) {
    if (anyVerifyStep) {
      pass("RBP-06", "RBP-06b", "CI workflow runs verification gate before release.");
    } else {
      fail(
        "RBP-06",
        "RBP-06b",
        "CI workflow does not invoke scripts/verify.mjs or test verification.",
        "Add a node scripts/verify.mjs step to .github/workflows/ci.yml."
      );
    }
  }

  // --- RBP-07: Alerts Everywhere & Self-Healing ---
  const catalogPath = path.join(rootDir, "alerts", "catalog.json");
  const registeredAlerts = new Set();

  if (!fs.existsSync(catalogPath)) {
    fail(
      "RBP-07",
      "RBP-07a",
      "Missing alerts/catalog.json.",
      "Run rbp init to scaffold templates/base/alerts/catalog.json."
    );
  } else {
    try {
      const catalog = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
      if (
        typeof catalog.schema_version !== "number" ||
        !catalog.service ||
        !catalog.hub_target ||
        !Array.isArray(catalog.alerts) ||
        catalog.alerts.length === 0
      ) {
        fail(
          "RBP-07",
          "RBP-07a",
          "alerts/catalog.json is missing required fields (schema_version, service, hub_target, non-empty alerts).",
          "Copy templates/base/alerts/catalog.json and register service alerts."
        );
      } else {
        pass("RBP-07", "RBP-07a", `alerts/catalog.json registers ${catalog.alerts.length} alert(s).`);
        const validSev = new Set(["P0", "P1", "P2", "P3"]);
        const validClass = new Set(["A", "B", "C"]);

        for (const alert of catalog.alerts) {
          if (!alert.alert_id || !validSev.has(alert.severity) || !validClass.has(alert.remediation_class) || !alert.runbook_id) {
            fail(
              "RBP-07",
              "RBP-07a",
              `Invalid alert entry "${alert.alert_id || "unnamed"}" in alerts/catalog.json.`,
              "Ensure alert_id, severity (P0-P3), remediation_class (A/B/C), and runbook_id are set."
            );
            continue;
          }
          registeredAlerts.add(alert.alert_id);

          const rbFile = path.join(rootDir, "runbooks", `${alert.runbook_id}.md`);
          if (!fs.existsSync(rbFile)) {
            fail(
              "RBP-07",
              "RBP-07b",
              `Runbook runbooks/${alert.runbook_id}.md is missing for alert "${alert.alert_id}".`,
              `Copy templates/base/runbooks/TEMPLATE.md to runbooks/${alert.runbook_id}.md.`
            );
          } else {
            pass("RBP-07", "RBP-07b", `Runbook exists for alert "${alert.alert_id}".`);
          }

          if (
            alert.remediation_class === "A" &&
            (!(typeof alert.cooldown_seconds === "number" && alert.cooldown_seconds > 0) ||
              !(typeof alert.max_auto_actions_per_window === "number" && alert.max_auto_actions_per_window >= 1))
          ) {
            fail(
              "RBP-07",
              "RBP-07d",
              `Class A alert "${alert.alert_id}" lacks rate-limit bounds.`,
              "Set cooldown_seconds > 0 and max_auto_actions_per_window >= 1 in alerts/catalog.json."
            );
          } else if (
            alert.remediation_class === "C" &&
            alert.max_auto_actions_per_window !== 0
          ) {
            fail(
              "RBP-07",
              "RBP-07d",
              `Class C alert "${alert.alert_id}" must set max_auto_actions_per_window: 0.`,
              "Update max_auto_actions_per_window to 0 in alerts/catalog.json."
            );
          } else {
            pass("RBP-07", "RBP-07d", `Alert "${alert.alert_id}" rate-limit bounds are valid.`);
          }
        }
      }
    } catch (err) {
      fail(
        "RBP-07",
        "RBP-07a",
        `Invalid JSON in alerts/catalog.json (${err.message}).`,
        "Fix JSON syntax or copy templates/base/alerts/catalog.json."
      );
    }
  }

  // Scan source code for emitAlert("<id>") calls
  const codeExts = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".py"]);
  const repoFiles = walkFiles(rootDir);
  let unregisteredCount = 0;
  for (const file of repoFiles) {
    if (!codeExts.has(path.extname(file))) continue;
    const rel = path.relative(rootDir, file);
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    lines.forEach((line, idx) => {
      const m = line.match(/\bemitAlert\(\s*["']([a-zA-Z0-9_.-]+)["']/);
      if (m && registeredAlerts.size > 0 && !registeredAlerts.has(m[1])) {
        unregisteredCount++;
        fail(
          "RBP-07",
          "RBP-07c",
          `Unregistered alert_id "${m[1]}" in ${rel}:${idx + 1}.`,
          "Register it in alerts/catalog.json with a matching runbook."
        );
      }
    });
  }
  if (unregisteredCount === 0 && registeredAlerts.size > 0) {
    pass("RBP-07", "RBP-07c", "No unregistered emitAlert() calls found.");
  }

  const scriptsDir = path.join(rootDir, "scripts");
  const hasAlertSelfTest =
    fs.existsSync(scriptsDir) &&
    fs.readdirSync(scriptsDir).some((name) => /^alert-self-test\./.test(name));
  if (!hasAlertSelfTest) {
    fail(
      "RBP-07",
      "RBP-07e",
      "Missing synthetic alert fire drill script (scripts/alert-self-test.*).",
      "Run rbp init or copy templates/base/scripts/alert-self-test.mjs."
    );
  } else {
    pass("RBP-07", "RBP-07e", "Synthetic alert self-test script is present.");
  }

  // --- RBP-08: Fail-Closed Security & Secret Scanning ---
  if (workflowFiles.length > 0) {
    if (anyGitleaks) {
      pass("RBP-08", "RBP-08a", "CI workflow includes gitleaks secret scanning.");
    } else {
      fail(
        "RBP-08",
        "RBP-08a",
        "CI workflow is missing gitleaks secret scanning.",
        "Add the gitleaks job from templates/base/.github/workflows/ci.yml."
      );
    }
  }

  if (fs.existsSync(claudeSettingsPath)) {
    if (deniesEnvSecrets) {
      pass("RBP-08", "RBP-08b", ".claude/settings.json denies reading .env secret files.");
    } else {
      fail(
        "RBP-08",
        "RBP-08b",
        ".claude/settings.json does not block .env secret reads.",
        "Add Read(.env) and Read(.env.*) to permissions.deny in .claude/settings.json."
      );
    }
  }

  let secretFindings = 0;
  for (const file of repoFiles) {
    const base = path.basename(file);
    const rel = path.relative(rootDir, file);
    if ((base === ".env" || base.startsWith(".env.")) && base !== ".env.example") {
      secretFindings++;
      fail(
        "RBP-08",
        "RBP-08c",
        `Tracked/present secret env file ${rel}.`,
        "Remove the .env file, rotate credentials, and ignore .env* in .gitignore."
      );
      continue;
    }
    const stat = fs.statSync(file);
    if (stat.size > 512 * 1024) continue;
    const text = fs.readFileSync(file, "utf8");
    for (const sp of SECRET_PATTERNS) {
      if (sp.regex.test(text)) {
        secretFindings++;
        fail(
          "RBP-08",
          "RBP-08c",
          `Potential ${sp.name} found in ${rel}.`,
          "Remove the credential immediately, rotate it, and load secrets from environment variables."
        );
      }
    }
  }
  if (secretFindings === 0) {
    pass("RBP-08", "RBP-08c", "No .env files or hardcoded secret patterns detected.");
  }

  // --- RBP-09: Local Resource Hygiene & 3-Tier Browser Policy ---
  let rawBrowserFindings = 0;
  for (const file of repoFiles) {
    if (!codeExts.has(path.extname(file)) && path.extname(file) !== ".sh") continue;
    const rel = path.relative(rootDir, file);
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    lines.forEach((line, idx) => {
      for (const pat of RAW_BROWSER_PATTERNS) {
        if (pat.test(line)) {
          rawBrowserFindings++;
          fail(
            "RBP-09",
            "RBP-09a",
            `Raw headless browser launch detected in ${rel}:${idx + 1}.`,
            "Use Tier 0 HTTP, Tier 1 Lightpanda, or shared Tier 2 tabs with guaranteed teardown."
          );
        }
      }
    });
  }
  if (rawBrowserFindings === 0) {
    pass("RBP-09", "RBP-09a", "No raw headless browser launches found.");
  }

  if (verifyScriptText) {
    if (/--test-concurrency|--maxWorkers|-n\s*2/.test(verifyScriptText)) {
      pass("RBP-09", "RBP-09b", "scripts/verify.mjs enforces bounded test concurrency.");
    } else {
      fail(
        "RBP-09",
        "RBP-09b",
        "scripts/verify.mjs does not cap test worker concurrency.",
        "Pass --test-concurrency=2 (or --maxWorkers=2 / -n 2) in scripts/verify.mjs."
      );
    }
  }

  if (claudeMdText) {
    if (/RBP-09|3-tier browser|test-concurrency|maxWorkers/i.test(claudeMdText)) {
      pass("RBP-09", "RBP-09c", "CLAUDE.md documents local resource and browser hygiene (RBP-09).");
    } else {
      fail(
        "RBP-09",
        "RBP-09c",
        "CLAUDE.md does not reference local resource / 3-tier browser hygiene (RBP-09).",
        "Include the RBP-09 guardrails from templates/base/CLAUDE.md."
      );
    }
  }

  // --- Optional Stack: python-data ---
  if (stacks.includes("python-data")) {
    const pyprojPath = path.join(rootDir, "pyproject.toml");
    if (!fs.existsSync(pyprojPath)) {
      fail(
        "RBP-03",
        "RBP-PYa",
        "Missing pyproject.toml for python-data stack.",
        "Run rbp init --stack python-data to scaffold templates/overlays/python-data/pyproject.toml."
      );
    } else {
      const pyproj = fs.readFileSync(pyprojPath, "utf8");
      if (/\[tool\.ruff\]|\[tool\.pytest/i.test(pyproj)) {
        pass("RBP-03", "RBP-PYa", "pyproject.toml configures ruff/pytest.");
      } else {
        fail(
          "RBP-03",
          "RBP-PYa",
          "pyproject.toml is missing [tool.ruff] or [tool.pytest.ini_options].",
          "Copy lint/test configuration from templates/overlays/python-data/pyproject.toml."
        );
      }
    }

    const contractScript = path.join(rootDir, "scripts", "check_contracts.py");
    if (!fs.existsSync(contractScript)) {
      fail(
        "RBP-03",
        "RBP-PYb",
        "Missing scripts/check_contracts.py for python-data stack.",
        "Run rbp init --stack python-data to scaffold scripts/check_contracts.py."
      );
    } else {
      pass("RBP-03", "RBP-PYb", "scripts/check_contracts.py is present.");
    }
  }

  // --- RBP-10: Human-Efficient Document Standard (LAYER-3) ---
  if (stacks.includes("docs")) {
    runDocsChecks({ rootDir, pass, fail });
  }

  const passedCount = checks.filter((c) => c.status === "pass").length;
  const failedCount = failures.length;

  return {
    ok: failedCount === 0,
    dir: rootDir,
    stacks,
    summary: { passed: passedCount, failed: failedCount },
    checks,
    failures,
  };
}
