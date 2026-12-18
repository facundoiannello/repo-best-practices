import fs from "node:fs";
import path from "node:path";
import {
  PACKAGE_ROOT,
  applyTemplateVars,
  normalizeStacks,
  walkFiles,
} from "./utils.mjs";

export function runInit(options = {}) {
  const targetDir = path.resolve(options.dir || process.cwd());
  const stacks = normalizeStacks(options.stack || "base");
  const force = Boolean(options.force);
  const dryRun = Boolean(options.dryRun);

  const vars = {
    SERVICE_NAME: path.basename(targetDir) || "my-service",
    ORG_ALERT_CHANNEL: "#ops-alerts",
    CI_RUNNER: "ubuntu-latest",
    OWNER_TEAM: "platform",
    ROLLBACK_COMMAND: "git revert --no-edit HEAD",
  };

  if (options.overlay) {
    const overlayPath = path.resolve(options.overlay);
    if (!fs.existsSync(overlayPath)) {
      throw new Error(`Overlay file not found: ${overlayPath}`);
    }
    const overlayData = JSON.parse(fs.readFileSync(overlayPath, "utf8"));
    for (const [k, v] of Object.entries(overlayData)) {
      const normalizedKey = k.replace(/^\{\{|\}\}$/g, "").toUpperCase();
      vars[normalizedKey] = String(v);
    }
  }

  const templateDirs = [];
  for (const stack of stacks) {
    const dir =
      stack === "base"
        ? path.join(PACKAGE_ROOT, "templates", "base")
        : path.join(PACKAGE_ROOT, "templates", "overlays", stack);
    if (fs.existsSync(dir)) {
      templateDirs.push({ stack, dir });
    }
  }

  const created = [];
  const overwritten = [];
  const skipped = [];

  for (const { dir } of templateDirs) {
    const files = walkFiles(dir, { skipDirs: new Set([".git"]) });
    for (const srcPath of files) {
      const relPath = path.relative(dir, srcPath);
      const destPath = path.join(targetDir, relPath);
      const exists = fs.existsSync(destPath);

      if (exists && !force) {
        skipped.push(relPath);
        continue;
      }

      const raw = fs.readFileSync(srcPath, "utf8");
      const rendered = applyTemplateVars(raw, vars);

      if (!dryRun) {
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.writeFileSync(destPath, rendered, "utf8");
        if (relPath.endsWith(".mjs") || relPath.endsWith(".py") || relPath.endsWith(".sh")) {
          try {
            fs.chmodSync(destPath, 0o755);
          } catch {
            // Ignore chmod errors on platforms without POSIX mode bits
          }
        }
      }

      if (exists) {
        overwritten.push(relPath);
      } else {
        created.push(relPath);
      }
    }
  }

  return {
    targetDir,
    stacks,
    dryRun,
    created,
    overwritten,
    skipped,
  };
}
