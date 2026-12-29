/**
 * Reconfigure E2E tests.
 *
 * Exercises `arc init --reconfigure`, `arc init --reconfigure --dry-run`,
 * `arc join --reconfigure`, role gates, idempotency, and --yes mode
 * removal defaults against real temporary git repos.
 */

import { execFile } from "node:child_process";
import { readFile, writeFile, access, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { runArc, cleanupTempDir, commitAll } from "./helpers.js";
import { initializedRepository } from "../helpers/initialized-repository.js";

const execFileAsync = promisify(execFile);

/** Check whether a path exists. */
async function pathExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/** The installed workflow for external project integration. */
function externalIntegrationPath(cwd: string): string {
  return join(cwd, ".arc", "system", "workflows", "arc", "initial-setup", "03_configure-external-integration.md");
}

async function readInstallManifest(cwd: string): Promise<{
  files: Record<string, { classification: string }>;
}> {
  const manifestRaw = await readFile(
    join(cwd, ".arc", "system", ".internal", "manifest.json"),
    "utf-8",
  );
  return JSON.parse(manifestRaw) as {
    files: Record<string, { classification: string }>;
  };
}

describe("arc init --reconfigure", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await initializedRepository("claude-initialized");
    await commitAll(tmpDir);
  });

  afterEach(async () => {
    await cleanupTempDir(tmpDir);
  });

  it("uncommitted changes to a file it rewrites refuse the reconfigure until committed", async () => {
    const configPath = join(tmpDir, ".arc", "system", "arc-config.yml");
    const customized = `${await readFile(configPath, "utf-8")}\n# Local note\n`;
    await writeFile(configPath, customized, "utf-8");

    const refused = await runArc(["init", "--reconfigure", "--yes", "--pm-mode", "external"], tmpDir);

    expect(refused.exitCode).toBe(1);
    expect(refused.stdout + refused.stderr).toContain("manifest.uncommitted-changes");
    expect(refused.stdout + refused.stderr).toContain(".arc/system/arc-config.yml");
    expect(await pathExists(externalIntegrationPath(tmpDir))).toBe(false);

    await commitAll(tmpDir);
    const reconf = await runArc(["init", "--reconfigure", "--yes", "--pm-mode", "external"], tmpDir);

    expect(reconf.exitCode, reconf.stdout + reconf.stderr).toBe(0);
    expect(await pathExists(externalIntegrationPath(tmpDir))).toBe(true);
    expect(await readFile(configPath, "utf-8")).toContain("# Local note");
  });

  it.each([
    { name: "new settings", args: ["--pm-mode", "external"] },
    { name: "a preview", args: ["--pm-mode", "external", "--dry-run"] },
    { name: "the same settings", args: [] },
  ])("refuses an installation newer than itself before it writes anything, given $name", async ({ args }) => {
    const manifestPath = join(tmpDir, ".arc", "system", ".internal", "manifest.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf-8")) as Record<string, unknown>;
    await writeFile(manifestPath, `${JSON.stringify({ ...manifest, framework_version: "99.0.0" }, null, 2)}\n`, "utf-8");
    await commitAll(tmpDir);
    const config = join(tmpDir, ".git", "config");
    await execFileAsync("git", ["config", "--local", "--unset-all", "arc.role"], { cwd: tmpDir }).catch(() => {});
    const before = await readFile(config, "utf-8");

    const refused = await runArc(["init", "--reconfigure", "--yes", ...args], tmpDir);

    expect(refused.exitCode, refused.stdout + refused.stderr).toBe(1);
    expect(refused.stdout + refused.stderr).toContain("MANIFEST_VERSION_UNSUPPORTED");
    expect(await readFile(config, "utf-8")).toBe(before);
  });

  it("reconfigure pm.mode adds files, update preserves new config", async () => {
    // Reconfigure: none → external
    const reconf = await runArc(
      ["init", "--reconfigure", "--yes", "--pm-mode", "external"],
      tmpDir,
    );
    expect(reconf.exitCode).toBe(0);

    // external files should now exist, none of them in a projected root
    expect(await pathExists(externalIntegrationPath(tmpDir))).toBe(true);
    expect(await pathExists(join(tmpDir, ".arc", "backlog"))).toBe(false);

    // Manifest should reflect new config
    const manifestRaw = await readFile(
      join(tmpDir, ".arc", "system", ".internal", "manifest.json"),
      "utf-8",
    );
    const manifest = JSON.parse(manifestRaw) as { install_config: { pm_mode: string } };
    expect(manifest.install_config.pm_mode).toBe("external");

    // Once committed, update should preserve the new config
    await commitAll(tmpDir);
    const update = await runArc(["update"], tmpDir);
    expect(update.exitCode).toBe(0);

    // Files still present after update
    expect(await pathExists(externalIntegrationPath(tmpDir))).toBe(true);

    // Manifest still has external
    const postUpdateManifest = JSON.parse(
      await readFile(join(tmpDir, ".arc", "system", ".internal", "manifest.json"), "utf-8"),
    ) as { install_config: { pm_mode: string } };
    expect(postUpdateManifest.install_config.pm_mode).toBe("external");
  });

  it("--dry-run preview matches actual reconfigure results", async () => {
    // Dry run: none → external
    const dryRun = await runArc(
      ["init", "--reconfigure", "--dry-run", "--yes", "--pm-mode", "external"],
      tmpDir,
    );
    expect(dryRun.exitCode).toBe(0);
    const dryOutput = dryRun.stdout + dryRun.stderr;
    expect(dryOutput).toContain("dry run");
    expect(dryOutput).toContain("Would add");

    // No files should have been created
    expect(await pathExists(externalIntegrationPath(tmpDir))).toBe(false);

    // Manifest should still show pm.mode: none
    const manifestRaw = await readFile(
      join(tmpDir, ".arc", "system", ".internal", "manifest.json"),
      "utf-8",
    );
    const manifest = JSON.parse(manifestRaw) as { install_config: { pm_mode: string } };
    expect(manifest.install_config.pm_mode).toBe("none");

    // Now actually reconfigure
    const actual = await runArc(
      ["init", "--reconfigure", "--yes", "--pm-mode", "external"],
      tmpDir,
    );
    expect(actual.exitCode).toBe(0);

    // Files now exist
    expect(await pathExists(externalIntegrationPath(tmpDir))).toBe(true);
  });

  it("contributor gets clear error on init --reconfigure", async () => {
    // Set role to contributor
    await execFileAsync("git", ["config", "arc.role", "contributor"], { cwd: tmpDir });

    const result = await runArc(
      ["init", "--reconfigure", "--yes", "--pm-mode", "external"],
      tmpDir,
    );
    expect(result.exitCode).toBe(1);

    const output = result.stdout + result.stderr;
    expect(output).toContain("ROLE_FORBIDDEN");
    expect(output).toContain("Contributors cannot reconfigure");
  });

  it("reconfigure leaves per-file methods untouched", async () => {
    const baselineManifest = await readInstallManifest(tmpDir);
    const methodNames = Object.keys(baselineManifest.files)
      .map((key) => key.match(/^system\/methods\/(.+)\.md$/)?.[1])
      .filter((name): name is string => name !== undefined && name !== "README")
      .sort();
    expect(methodNames).toContain("assess-evidence-applicability");

    // Snapshot per-file content before reconfigure (fresh init baseline).
    const before: Record<string, string> = {};
    for (const name of methodNames) {
      const rel = `system/methods/${name}.md`;
      before[rel] = await readFile(join(tmpDir, ".arc", rel), "utf-8");
    }
    before["system/methods/README.md"] = await readFile(
      join(tmpDir, ".arc/system/methods/README.md"), "utf-8",
    );

    // Reconfigure pm.mode — orthogonal to methods.
    const reconf = await runArc(
      ["init", "--reconfigure", "--yes", "--pm-mode", "external"],
      tmpDir,
    );
    expect(reconf.exitCode).toBe(0);

    // Every per-file method remains present and byte-identical.
    for (const [rel, original] of Object.entries(before)) {
      const current = await readFile(join(tmpDir, ".arc", rel), "utf-8");
      expect(current, `${rel} changed during reconfigure`).toBe(original);
    }

    // The manifest retains every per-file entry with unchanged classification.
    const manifest = await readInstallManifest(tmpDir);
    for (const name of methodNames) {
      const key = `system/methods/${name}.md`;
      expect(manifest.files[key]!.classification).toBe("Configurable");
    }
    expect(manifest.files["system/methods/README.md"]!.classification).toBe(
      "Framework",
    );

    // No unexpected entries — reconfigure must not add files to these dirs.
    const expectedMethodKeys = [
      ...methodNames.map((n) => `system/methods/${n}.md`),
      "system/methods/README.md",
    ].sort();
    const actualMethodKeys = Object.keys(manifest.files)
      .filter((k) => k.startsWith("system/methods/"))
      .sort();
    const actualExtensionKeys = Object.keys(manifest.files)
      .filter((k) => k.startsWith("system/extensions/"))
      .sort();
    expect(actualMethodKeys).toEqual(expectedMethodKeys);
    expect(actualExtensionKeys).toEqual([]);
    expect(await pathExists(join(tmpDir, ".arc/system/extensions"))).toBe(false);
  });

  it("reconfigure with same values is a no-op", async () => {
    // Reconfigure with identical values
    const result = await runArc(
      ["init", "--reconfigure", "--yes"],
      tmpDir,
    );
    expect(result.exitCode).toBe(0);

    const output = result.stdout + result.stderr;
    expect(output).toContain("Nothing to change");
  });

  it("--yes mode removes the external Framework file", async () => {
    // Start with external installed
    const setup = await runArc(
      ["init", "--reconfigure", "--yes", "--pm-mode", "external"],
      tmpDir,
    );
    expect(setup.exitCode).toBe(0);
    expect(await pathExists(externalIntegrationPath(tmpDir))).toBe(true);

    // Reconfigure back to none from the committed external install — removals happen via --yes defaults
    await commitAll(tmpDir);
    const reconf = await runArc(
      ["init", "--reconfigure", "--yes", "--pm-mode", "none"],
      tmpDir,
    );
    expect(reconf.exitCode).toBe(0);

    // Framework files (03_configure-external-integration.md) should be auto-removed
    expect(await pathExists(externalIntegrationPath(tmpDir))).toBe(false);
  });
});

describe("arc join --reconfigure", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await initializedRepository("initialized");
  });

  afterEach(async () => {
    await cleanupTempDir(tmpDir);
  });

  it("role change updates git config", async () => {
    // Initial join as maintainer
    const join1 = await runArc(["join", "--yes", "--tools", "claude"], tmpDir);
    expect(join1.exitCode).toBe(0);

    const { stdout: role1 } = await execFileAsync("git", ["config", "arc.role"], { cwd: tmpDir });
    expect(role1.trim()).toBe("maintainer");

    // Reconfigure to contributor
    const reconf = await runArc(
      ["join", "--reconfigure", "--contributor", "--yes"],
      tmpDir,
    );
    expect(reconf.exitCode).toBe(0);

    const { stdout: role2 } = await execFileAsync("git", ["config", "arc.role"], { cwd: tmpDir });
    expect(role2.trim()).toBe("contributor");
  });

  it("tool change regenerates ARC skills and preserves the project skill", async () => {
    const projectSkillDir = join(tmpDir, ".claude", "skills", "project-check");
    const projectSkill = join(projectSkillDir, "SKILL.md");
    const projectContent = "---\nname: project-check\ndescription: Run project checks.\n---\n";
    await mkdir(projectSkillDir, { recursive: true });
    await writeFile(projectSkill, projectContent, "utf-8");

    // Initial join with claude
    const join1 = await runArc(["join", "--yes", "--tools", "claude"], tmpDir);
    expect(join1.exitCode).toBe(0);
    await expect(readFile(projectSkill, "utf-8"), "generation should preserve the project skill")
      .resolves.toBe(projectContent);

    // Claude skills should exist
    expect(await pathExists(
      join(tmpDir, ".claude", "skills", "arc-session", "SKILL.md"),
    )).toBe(true);

    // Reconfigure to cursor (universal → .agents/skills/)
    const reconf = await runArc(
      ["join", "--reconfigure", "--yes", "--tools", "cursor"],
      tmpDir,
    );
    expect(reconf.exitCode).toBe(0);
    await expect(readFile(projectSkill, "utf-8"), "cleanup should preserve the project skill")
      .resolves.toBe(projectContent);

    // Old claude skills should be removed
    expect(await pathExists(
      join(tmpDir, ".claude", "skills", "arc-session", "SKILL.md"),
    )).toBe(false);

    // New cursor skills should exist (resolves to .agents/skills/)
    expect(await pathExists(
      join(tmpDir, ".agents", "skills", "arc-session", "SKILL.md"),
    )).toBe(true);

    // Tool config should be updated
    const { stdout: tools } = await execFileAsync("git", ["config", "arc.tools"], { cwd: tmpDir });
    expect(tools.trim()).toBe("cursor");
  });
});
