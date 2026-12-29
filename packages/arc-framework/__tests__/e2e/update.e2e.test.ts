/**
 * Update command E2E tests.
 *
 * Exercises `arc update` over committed projects for clean updates (no
 * changes), customization preservation through three-way merge, and conflict
 * detection when adopter and framework changes overlap.
 */

import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { assertEditorDocumentsProvisioned, resetEditorDocumentsProvisioning } from "./editor-document-helpers.js";
import { runArc, createTempRepo, cleanupTempDir, commitAll, git } from "./helpers.js";
import { ARC_IGNORE_BLOCK } from "../helpers/arc-ignore-block.js";
import { hashContent } from "../../src/lib/manifest/hash.js";
import type { Manifest } from "../../src/lib/types.js";

describe("update", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await createTempRepo();
  });

  afterEach(async () => {
    await cleanupTempDir(tmpDir);
  });

  it("clean update with no changes exits 0 and reports no changes", async () => {
    // Init, then immediately update — same templates, no modifications
    const init = await runArc(["init", "--yes", "--name", "test-project"], tmpDir);
    expect(init.exitCode).toBe(0);

    const ignoresBefore = await readFile(join(tmpDir, ".gitignore"), "utf8");
    await resetEditorDocumentsProvisioning(tmpDir);
    await commitAll(tmpDir);
    const update = await runArc(["update"], tmpDir);
    await assertEditorDocumentsProvisioned(tmpDir);
    expect(await readFile(join(tmpDir, ".gitignore"), "utf8")).toBe(ignoresBefore);

    expect(update.exitCode).toBe(0);
    const output = update.stdout + update.stderr;
    expect(output).toContain("unchanged");
    expect(await git(tmpDir, ["status", "--porcelain"])).toBe("");
  });

  it("leaves an unchanged .ignore byte-identical", async () => {
    expect((await runArc(["init", "--yes", "--name", "test-project"], tmpDir)).exitCode).toBe(0);
    const before = await readFile(join(tmpDir, ".ignore"), "utf8");
    await commitAll(tmpDir);
    expect((await runArc(["update"], tmpDir)).exitCode).toBe(0);
    expect(await readFile(join(tmpDir, ".ignore"), "utf8")).toBe(before);
  });

  it("rewrites only ARC's block in an edited .ignore", async () => {
    expect((await runArc(["init", "--yes", "--name", "test-project"], tmpDir)).exitCode).toBe(0);
    await writeFile(join(tmpDir, ".ignore"), `docs/build/\n\n${ARC_IGNORE_BLOCK.replace("!.arc/backlog/\n", "")}\n`);
    await commitAll(tmpDir);
    expect((await runArc(["update"], tmpDir)).exitCode).toBe(0);
    expect(await readFile(join(tmpDir, ".ignore"), "utf8")).toBe(`docs/build/\n\n${ARC_IGNORE_BLOCK}\n`);
  });

  it("concurrent clean updates preserve valid manifest state", async () => {
    const init = await runArc(["init", "--yes", "--name", "test-project"], tmpDir);
    expect(init.exitCode).toBe(0);

    await commitAll(tmpDir);
    const updates = await Promise.all([
      runArc(["update"], tmpDir),
      runArc(["update"], tmpDir),
    ]);

    expect(updates.map((result) => result.exitCode), JSON.stringify(updates, null, 2)).toEqual([0, 0]);
    const internalDir = join(tmpDir, ".arc", "system", ".internal");
    const manifest = JSON.parse(
      await readFile(join(internalDir, "manifest.json"), "utf8"),
    ) as {
      install_config: { project_name: string };
      files: Record<string, unknown>;
    };
    const pristine = JSON.parse(
      await readFile(join(internalDir, "pristine.json"), "utf8"),
    ) as Record<string, string>;
    expect(Object.keys(manifest.files).length).toBeGreaterThan(0);
    expect(manifest.install_config.project_name).toBe("test-project");
    expect(Object.keys(pristine).length).toBeGreaterThan(0);
  });

  it("customization preserved: adopter changes survive update", async () => {
    const init = await runArc(["init", "--yes", "--name", "test-project"], tmpDir);
    expect(init.exitCode).toBe(0);

    // Modify a Configurable file — DEV-RULES.PROJECT.md
    const rulesPath = join(tmpDir, ".arc", "system", "rules", "DEV-RULES.PROJECT.md");
    const original = await readFile(rulesPath, "utf-8");
    const customized = original + "\n## My Custom Section\n\nProject-specific rules here.\n";
    await writeFile(rulesPath, customized, "utf-8");
    await commitAll(tmpDir);

    // Update — same template version, so no framework-side changes
    const update = await runArc(["update"], tmpDir);
    expect(update.exitCode).toBe(0);

    // Adopter customization preserved
    const afterUpdate = await readFile(rulesPath, "utf-8");
    expect(afterUpdate).toContain("## My Custom Section");
    expect(afterUpdate).toContain("Project-specific rules here.");
  });

  it("conflict handling: overlapping changes produce conflict markers", async () => {
    const init = await runArc(["init", "--yes", "--name", "test-project"], tmpDir);
    expect(init.exitCode).toBe(0);

    // Pick a Configurable file — merge behavior (three-way merge with conflict
    // detection) only applies to Configurable files. Framework files are
    // wholesale-replaced on update.
    const configFile = "system/rules/DEV-RULES.PROJECT.md";
    const filePath = join(tmpDir, ".arc", configFile);
    const pristineStorePath = join(tmpDir, ".arc", "system", ".internal", "pristine.json");

    // Read current content
    const original = await readFile(filePath, "utf-8");
    const lines = original.split("\n");

    // Modify the installed file (adopter's version) — change the first line
    lines[0] = "# My Customized Rules";
    await writeFile(filePath, lines.join("\n"), "utf-8");

    // record another text as the one installed, in the pristine store and in the manifest that vouches for it, so the
    // three-way merge sees the current template as a "new" change at the same location
    const storeRaw = await readFile(pristineStorePath, "utf-8");
    const store = JSON.parse(storeRaw) as Record<string, string>;
    store[configFile] = "# Old Rules Title\n" + lines.slice(1).join("\n");
    await writeFile(pristineStorePath, JSON.stringify(store, null, 2) + "\n", "utf-8");
    const manifestFile = join(tmpDir, ".arc", "system", ".internal", "manifest.json");
    const manifest = JSON.parse(await readFile(manifestFile, "utf-8")) as Manifest;
    manifest.files[configFile]!.pristine_hash = hashContent(store[configFile]);
    await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + "\n", "utf-8");
    await commitAll(tmpDir);

    // Now update: base (pristine) = "# Old Rules Title", current = "# My Customized Rules",
    // updated (template) = "# Development Rules (Project)" — all three differ on line 1 → conflict.
    // arc update exits 0 even with conflicts — conflicts are an expected merge outcome
    // (like git merge-file), not an error. The adopter resolves markers manually.
    const update = await runArc(["update"], tmpDir);

    expect(update.exitCode).toBe(0);
    const output = update.stdout + update.stderr;
    expect(output.toLowerCase()).toContain("conflict");

    // File should contain conflict markers
    const afterUpdate = await readFile(filePath, "utf-8");
    expect(afterUpdate).toContain("<<<<<<<");
    expect(afterUpdate).toContain(">>>>>>>");
  });

  it.each(["none", "assume-unchanged", "skip-worktree"])(
    "refuses uncommitted changes, with index flag %s, then updates after repair", async flag => {
      const init = await runArc(["init", "--yes", "--name", "test-project"], tmpDir);
      expect(init.exitCode).toBe(0);
      await commitAll(tmpDir);
      const rules = ".arc/system/rules/DEV-RULES.PROJECT.md";
      const rulesPath = join(tmpDir, rules);
      if (flag !== "none") await git(tmpDir, ["update-index", `--${flag}`, "--", rules]);
      const customized = `${await readFile(rulesPath, "utf-8")}\n## Local rule\n`;
      await writeFile(rulesPath, customized, "utf-8");

      if (flag !== "none") expect(await git(tmpDir, ["status", "--porcelain", "--", rules])).toBe("");

      const refused = await runArc(["update"], tmpDir);

      expect(refused.exitCode).toBe(1);
      expect(refused.stdout + refused.stderr).toContain("manifest.uncommitted-changes");
      expect(refused.stdout + refused.stderr).toContain(rules);
      expect(await readFile(rulesPath, "utf-8")).toBe(customized);

      if (flag !== "none") {
        expect(refused.stdout + refused.stderr).toContain(`--no-${flag}`);
        await git(tmpDir, ["update-index", `--no-${flag}`, "--", rules]);
        expect(await git(tmpDir, ["status", "--porcelain", "--", rules])).toContain(rules);
      }

      await commitAll(tmpDir);
      const update = await runArc(["update"], tmpDir);

      expect(update.exitCode, update.stdout + update.stderr).toBe(0);
      expect(await readFile(rulesPath, "utf-8")).toBe(customized);
    },
  );

  it("outside a git repository, refuses before updating", async () => {
    const init = await runArc(["init", "--yes", "--name", "test-project"], tmpDir);
    expect(init.exitCode).toBe(0);
    await rm(join(tmpDir, ".git"), { recursive: true, force: true });

    const update = await runArc(["update"], tmpDir);

    expect(update.exitCode).toBe(1);
    expect(update.stdout + update.stderr).toContain("Not inside a git repository");
  });
});
