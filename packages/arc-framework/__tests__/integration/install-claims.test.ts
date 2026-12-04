/** Install ownership and package discovery through the installation commands. */

import { chmod, stat } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runUpdate } from "../../src/commands/update.js";
import { runReconfigure } from "../../src/commands/reconfigure.js";
import { runInit } from "../../src/commands/init.js";
import { resolveInitCommandInput } from "../../src/commands/init-input.js";
import { getInternalTemplatePath } from "../../src/lib/paths.js";
import type { PackageListingFs } from "../../src/lib/template/package-listing.js";
import type { InstallClaimsTable } from "../../src/lib/template/claims-schema.js";
import { literalClaims, makeClaimsTable } from "../helpers/claims-table.js";
import {
  cleanupTempDir, commitAll, createTemplateDir, createTempRepo, join, listFiles, makeIOContext,
  manifestPath, mkdir, readFile, readManifestFile, readdir, rm, setupInitialState, writeFile,
} from "../helpers/integration.js";

describe("package install claims", () => {
  let cwd: string;
  let templateDir: string;

  beforeEach(async () => {
    cwd = await createTempRepo("arc-install-claims-");
    templateDir = await createTemplateDir({
      "guide/guide.md": "# Guide\n",
      "guide/settings.template.md": "# {{PROJECT_NAME}}\n",
      "guide/seed.md": "# Seed\n",
      "guide/internal.md": "# Internal\n",
      "guide/external.md": "# External\n",
    });
  });

  afterEach(async () => {
    await Promise.all([cleanupTempDir(cwd), cleanupTempDir(templateDir)]);
  });

  async function install(recipe: InstallClaimsTable, tools = "") {
    const input = await resolveInitCommandInput({
      cwd,
      options: { name: "Claims test", pmMode: "none", tools, team: false, identity: "test-user" },
      context: { interaction: "forbidden" },
      prompt: async (supplied) => ({
        projectName: supplied.projectName ?? "",
        tools: supplied.tools ?? [],
        pmMode: supplied.pmMode ?? "none",
        teamMode: supplied.teamMode ?? false,
      }),
      resolveIdentity: async () => null,
    });
    if (input.kind !== "resolved") throw new Error("Expected valid init options");
    const { value } = input;
    return runInit({
      cwd, io: makeIOContext(cwd), templateDir, recipe, internalTemplateDir: getInternalTemplatePath(),
      prompts: { project_name: value.projectName, tools: value.tools, pm_mode: value.pmMode, team_mode: value.teamMode },
      identityResult: value.identity ?? null,
    });
  }

  it("installs and generates a new skill source matched by the package glob", async () => {
    const skillDir = "system/.internal/skills/arc-new-workflow";
    const skill = `${skillDir}/SKILL.md`;
    const content = "---\nname: arc-new-workflow\ndescription: Run a new workflow.\n---\n";
    await mkdir(join(templateDir, skillDir), { recursive: true });
    await writeFile(join(templateDir, skill), content);
    const recipe = makeClaimsTable([{ target: "system/.internal/skills/arc-*/SKILL.md", class: "Framework" }]);

    await install(recipe, "claude");

    expect(await readFile(join(cwd, ".arc", skill), "utf-8")).toBe(content);
    expect(await listFiles(join(cwd, ".claude/skills")), "the harness should include the new claimed source")
      .toContain("arc-new-workflow/SKILL.md");
    expect(await readFile(join(cwd, ".claude/skills/arc-new-workflow/SKILL.md"), "utf-8")).toBe(content);
  });

  it("writes exactly the resolved files and their classes", async () => {
    const recipe = makeClaimsTable([
      { target: "guide/guide.md", class: "Framework" },
      { target: "guide/settings.template.md", class: "Configurable" },
      { target: "guide/seed.md", class: "Scaffolded" },
      { target: "guide/external.md", class: "Framework", condition: "pm.mode == external" },
    ]);

    const result = await install(recipe);

    const expectedClasses = {
      "guide/guide.md": "Framework",
      "guide/seed.md": "Scaffolded",
      "guide/settings.md": "Configurable",
    };
    expect(result?.filesWritten.slice().sort()).toEqual(Object.keys(expectedClasses));
    expect(await listFiles(join(cwd, ".arc", "guide"))).toEqual(["guide.md", "seed.md", "settings.md"]);
    const { files } = await readManifestFile(cwd);
    expect(Object.fromEntries(Object.entries(files).map(([path, entry]) => [path, entry.classification])))
      .toEqual(expectedClasses);
  });

  it.skipIf(process.platform === "win32").each([
    { command: "update", missing: false },
    { command: "update", missing: true },
    { command: "reconfigure", missing: false },
    { command: "reconfigure", missing: true },
  ])("$command installs new executable scaffolds and preserves existing ones (missing: $missing)",
    async ({ command, missing }) => {
      const existing = "scripts/local.sh";
      const added = "scripts/new.sh";
      const script = "#!/bin/sh\nexit 0\n";
      const existingPath = join(cwd, ".arc", existing);
      await setupInitialState(cwd, { [existing]: { classification: "Scaffolded", content: script } });
      await commitAll(cwd);
      if (missing) await rm(existingPath);
      else await chmod(existingPath, 0o644);

      await mkdir(join(templateDir, "scripts"));
      await writeFile(join(templateDir, existing), script);
      await writeFile(join(templateDir, added), script);
      const options = { cwd, io: makeIOContext(cwd), templateDir, recipe: literalClaims([existing, added], "Scaffolded") };

      const { install_config } = await readManifestFile(cwd);
      const result = command === "update"
        ? runUpdate(options)
        : runReconfigure({ ...options, newInstallConfig: install_config });
      await expect(result).resolves.toMatchObject({ added: [added] });

      if (missing) await expect(stat(existingPath)).rejects.toMatchObject({ code: "ENOENT" });
      else expect((await stat(existingPath)).mode & 0o777).toBe(0o644);
      expect((await stat(join(cwd, ".arc", added))).mode & 0o111).toBe(0o111);
      const { files } = await readManifestFile(cwd);
      expect(files[existing]?.classification).toBe("Scaffolded");
      expect(files[added]).toEqual({ classification: "Scaffolded" });
    });


  it.each(["init", "update"])("%s refuses every ambiguous source before writing", async (command) => {
    const recipe = makeClaimsTable([
      { target: "guide/*.md", class: "Framework" },
      { target: "guide/g*.md", class: "Framework" },
      { target: "guide/s*.md", class: "Configurable" },
      { target: "guide/settings.template.md", class: "Framework" },
    ]);
    const tracked = "guide/guide.md";
    const local = "Previously installed\n";
    if (command === "update") {
      await setupInitialState(cwd, { [tracked]: { classification: "Framework", content: local } });
      await commitAll(cwd);
    }
    const rootEntries = (await readdir(cwd)).sort();
    const manifestBefore = command === "update" ? await readFile(manifestPath(cwd), "utf-8") : undefined;

    const result = command === "init" ? install(recipe) : runUpdate({
      cwd, io: makeIOContext(cwd), templateDir, recipe,
    });
    await expect(result).rejects.toMatchObject({
      name: "UserFacingError",
      code: "install.claim-ambiguous",
      whatHappened: expect.stringContaining("package defect"),
      why: expect.stringMatching(/guide\/guide\.md[^\n]*0, 1[\s\S]*guide\/seed\.md[^\n]*0, 2/u),
      whatToDo: expect.stringMatching(/literal claim.*claims table/u),
    });

    expect((await readdir(cwd)).sort()).toEqual(rootEntries);
    if (command === "update") {
      expect(await readFile(manifestPath(cwd), "utf-8")).toBe(manifestBefore);
      expect(await readFile(join(cwd, ".arc", tracked), "utf-8")).toBe(local);
    }
  });

  it("installs a new file found under a glob claim without changing the table", async () => {
    const recipe = makeClaimsTable([{ target: "guide/*.md", class: "Configurable" }]);
    const newPath = "guide/new.md";
    const content = "# New package guide\n";
    await writeFile(join(templateDir, newPath), content);

    await install(recipe);

    await expect(readFile(join(cwd, ".arc", newPath), "utf-8")).resolves.toBe(content);
    expect((await readManifestFile(cwd)).files[newPath]?.classification).toBe("Configurable");
  });

  it.each(["readdir", "stat"])("refuses a failed package %s and completes after access is restored", async (operation) => {
    const tracked = "guide/guide.md";
    const added = "guide/settings.template.md";
    const local = "# Previously installed\n";
    await setupInitialState(cwd, { [tracked]: { classification: "Framework", content: local } });
    await commitAll(cwd);

    const trackedPath = join(cwd, ".arc", tracked);
    const addedPath = join(cwd, ".arc", "guide", "settings.md");
    const manifestBefore = await readFile(manifestPath(cwd), "utf-8");
    const deniedPath = join(templateDir, operation === "readdir" ? "guide" : tracked);
    const accessDenied = Object.assign(new Error("simulated access denied"), { code: "EACCES" });
    const fs: PackageListingFs = {
      readdir: (path) => operation === "readdir" && path === deniedPath
        ? Promise.reject(accessDenied) : readdir(path),
      stat: (path) => operation === "stat" && path === deniedPath
        ? Promise.reject(accessDenied) : stat(path),
    };
    const options = { cwd, io: makeIOContext(cwd), templateDir, recipe: literalClaims([tracked, added]) };

    await expect(runUpdate({ ...options, fs })).rejects.toMatchObject({
      code: "package.listing-failed",
      whatHappened: expect.stringContaining(deniedPath),
      why: "EACCES: simulated access denied",
      whatToDo: expect.stringMatching(/restoring read access or reinstalling the package, then retry/u),
    });

    expect(await readFile(trackedPath, "utf-8")).toBe(local);
    await expect(stat(addedPath)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readFile(manifestPath(cwd), "utf-8")).toBe(manifestBefore);

    await expect(runUpdate(options)).resolves.toMatchObject({ added: ["guide/settings.md"], updated: 1 });
    expect(await readFile(trackedPath, "utf-8")).toBe("# Guide\n");
    expect(await readFile(addedPath, "utf-8")).toBe("# Test Project\n");
    expect((await readManifestFile(cwd)).files["guide/settings.md"]?.classification).toBe("Framework");
  });
});
