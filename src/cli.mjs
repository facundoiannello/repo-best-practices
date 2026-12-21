import { runAudit } from "./audit.mjs";
import { runInit } from "./init.mjs";
import { buildPlaybook } from "./playbook.mjs";
import { readPackageVersion } from "./utils.mjs";

const HELP_TEXT = `rbp — repo-best-practices CLI (v${readPackageVersion()})

Usage:
  rbp init [--dir <path>] [--stack base,nextjs-ui,agent-surface,python-data,docs] [--overlay <path>] [--force] [--dry-run]
  rbp audit [--dir <path>] [--stack <stacks>] [--file <doc-path>] [--json]
  rbp build-playbook [--out <path>]
  rbp --help | -h
  rbp --version | -v

Commands:
  init             Scaffold base and stack-specific templates into a repository.
  audit            Run machine-verifiable RBP-01 through RBP-10 compliance checks.
  build-playbook   Generate a self-contained HTML human playbook from standards/*.md.
`;

function parseFlags(args) {
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token === "--force" || token === "--dry-run" || token === "--json") {
      const key = token.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      flags[key] = true;
    } else if (token.startsWith("--")) {
      const eqIdx = token.indexOf("=");
      if (eqIdx !== -1) {
        const key = token.slice(2, eqIdx).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        flags[key] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        const next = args[i + 1];
        if (!next || next.startsWith("-")) {
          throw new Error(`Flag ${token} requires a value.`);
        }
        flags[key] = next;
        i++;
      }
    } else {
      throw new Error(`Unexpected argument: ${token}`);
    }
  }
  return flags;
}

export function runCli(argv) {
  if (argv.length === 0 || argv.includes("--help") || argv.includes("-h")) {
    console.log(HELP_TEXT);
    return 0;
  }

  if (argv.includes("--version") || argv.includes("-v")) {
    console.log(readPackageVersion());
    return 0;
  }

  const [command, ...rest] = argv;

  try {
    const flags = parseFlags(rest);

    if (command === "init") {
      const res = runInit(flags);
      const mode = res.dryRun ? " (dry-run)" : "";
      console.log(`rbp init${mode} -> ${res.targetDir} [stacks: ${res.stacks.join(", ")}]`);
      for (const f of res.created) console.log(`  + created     ${f}`);
      for (const f of res.overwritten) console.log(`  ~ overwritten ${f}`);
      for (const f of res.skipped) console.log(`  = skipped     ${f}`);
      console.log(
        `Summary: ${res.created.length} created, ${res.overwritten.length} overwritten, ${res.skipped.length} skipped.`
      );
      return 0;
    }

    if (command === "audit") {
      const res = runAudit(flags);
      if (flags.json) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`rbp audit -> ${res.dir} [stacks: ${res.stacks.join(", ")}]`);
        for (const f of res.failures) {
          console.error(`  FAIL ${f.message}`);
        }
        if (res.ok) {
          console.log(`PASS: ${res.summary.passed} checks passed, 0 failed.`);
        } else {
          console.error(
            `FAIL: ${res.summary.passed} passed, ${res.summary.failed} failed.`
          );
        }
      }
      return res.ok ? 0 : 1;
    }

    if (command === "build-playbook") {
      const res = buildPlaybook(flags);
      console.log(
        `Generated playbook at ${res.outPath} (${res.count} standards: ${res.ids.join(", ")})`
      );
      return 0;
    }

    console.error(`Unknown command: ${command}\n\n${HELP_TEXT}`);
    return 1;
  } catch (err) {
    console.error(`Error: ${err.message}`);
    return 1;
  }
}
