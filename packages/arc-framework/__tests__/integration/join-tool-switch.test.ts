/** switching AI tools with `arc join` clears the copies ARC made for the earlier ones and keeps edited copies */
import { access, mkdir, readFile, readdir, rm, rmdir, symlink, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readRecordedTools, runJoin, runJoinReconfigure } from "../../src/commands/join.js";
import { hashContent } from "../../src/lib/manifest/index.js";
import { claimedSkillNames } from "../../src/lib/template/claims-resolution.js";
import { listPackageFiles } from "../../src/lib/template/package-listing.js";
import { cleanupTempDir, makeIOContext, manifestPath } from "../helpers/integration.js";
import { initializedRepository } from "../helpers/initialized-repository.js";
import { getArcTemplatePath, getInternalTemplatePath, loadRecipe } from "../helpers/init-temp-repo.js";

const templateDir = getArcTemplatePath();
// the first case runs the install the others copy, which is slow on a cold Windows machine
const INSTALL_TIMEOUT_MS = 60_000;
const CLAUDE = join(".claude", "skills"), SHARED = join(".agents", "skills"), CODEX = join(".codex", "skills");

describe.each(["join", "join --reconfigure"] as const)("arc %s", command => {
  let cwd: string, skillNames: readonly string[];

  beforeEach(async () => {
    cwd = await initializedRepository("claude-initialized");
    skillNames = claimedSkillNames(await loadRecipe(), await listPackageFiles(templateDir));
  }, INSTALL_TIMEOUT_MS);

  afterEach(async () => { await cleanupTempDir(cwd); });

  async function switchTo(...tools: string[]) {
    const io = makeIOContext(cwd), removeIO = { access, unlink, rmdir };
    const shared = { cwd, io, templateDir, skillNames, prompts: { role: "maintainer" as const, tools }, removeIO };
    return command === "join" ? runJoin({ ...shared, internalTemplateDir: getInternalTemplatePath(), identityResult: null })
      : runJoinReconfigure({ ...shared, previousTools: await readRecordedTools(io.exec) });
  }

  async function copies(dir: string): Promise<string[]> {
    return (await readdir(join(cwd, dir)).catch(() => [])).filter(name => name.startsWith("arc-")).sort();
  }

  it("removes the copies the install made and keeps the project's own skill", async () => {
    const own = join(cwd, CLAUDE, "project-check", "SKILL.md");
    await mkdir(join(own, ".."), { recursive: true });
    await writeFile(own, "Run project checks.\n");
    const result = await switchTo("codex");
    expect(await copies(CLAUDE)).toEqual([]);
    expect(await copies(SHARED)).toEqual([...skillNames].sort());
    expect(await readFile(own, "utf8")).toBe("Run project checks.\n");
    expect(result).toMatchObject({ keptSkills: [] });
    expect(result.removedSkills).toHaveLength(skillNames.length);
  });

  it("removes copies from the shared folder once the earlier tool has a folder of its own", async () => {
    await switchTo("codex");
    await mkdir(join(cwd, CODEX), { recursive: true });
    await switchTo("claude");
    expect(await copies(SHARED)).toEqual([]);
    expect(await copies(CLAUDE)).toEqual([...skillNames].sort());
  });

  it("keeps every folder a selected tool still uses", async () => {
    const result = await switchTo("claude", "codex");
    expect(await copies(CLAUDE)).toEqual([...skillNames].sort());
    expect(await copies(SHARED)).toEqual([...skillNames].sort());
    expect(result).toMatchObject({ removedSkills: [], keptSkills: [] });
  });

  it("keeps the installed tool's copies when no tool is selected", async () => {
    expect(await switchTo()).toMatchObject({ removedSkills: [], keptSkills: [] });
    expect(await copies(CLAUDE)).toEqual([...skillNames].sort());
  });

  it("keeps and names a copy someone edited", async () => {
    const edited = ".claude/skills/arc-session";
    await writeFile(join(cwd, edited, "SKILL.md"), "My own version.\n");
    const result = await switchTo("codex");
    expect(await readFile(join(cwd, edited, "SKILL.md"), "utf8")).toBe("My own version.\n");
    expect(await copies(CLAUDE)).toEqual(["arc-session"]);
    expect(result).toMatchObject({ keptSkills: [edited] });
  });

  it("removes copies an earlier ARC version installed", async () => {
    const manifest = JSON.parse(await readFile(manifestPath(cwd), "utf8")) as { files: Record<string, { pristine_hash: string }> };
    await writeFile(join(cwd, CLAUDE, "arc-session", "SKILL.md"), "An earlier release's text.\n");
    manifest.files["system/.internal/skills/arc-session/SKILL.md"]!.pristine_hash = hashContent("An earlier release's text.\n");
    await writeFile(manifestPath(cwd), JSON.stringify(manifest));
    expect(await switchTo("codex")).toMatchObject({ keptSkills: [] });
    expect(await copies(CLAUDE)).toEqual([]);
  });

  it("leaves a folder that links elsewhere alone", async () => {
    const linked = join(cwd, "shared-skills");
    await rm(join(cwd, ".claude"), { recursive: true });
    await mkdir(join(linked, "arc-session"), { recursive: true });
    const text = await readFile(join(templateDir, "system", ".internal", "skills", "arc-session", "SKILL.md"), "utf8");
    await writeFile(join(linked, "arc-session", "SKILL.md"), text);
    await mkdir(join(cwd, ".claude"));
    await symlink(linked, join(cwd, CLAUDE), "junction");
    await switchTo("codex");
    expect(await readFile(join(linked, "arc-session", "SKILL.md"), "utf8")).toBe(text);
  });

  it("still switches when the install record cannot be read", async () => {
    await writeFile(manifestPath(cwd), "not json");
    expect(await switchTo("codex")).toMatchObject({ tools: ["codex"], removedSkills: [] });
    expect(await copies(SHARED)).toEqual([...skillNames].sort());
  });
});
