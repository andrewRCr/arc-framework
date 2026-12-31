/** switching AI tools with `arc join` clears the copies ARC made for the earlier ones and keeps edited copies */
import { access, mkdir, readFile, readdir, rename, rm, rmdir, symlink, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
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
const SOURCES = join(".arc", "system", ".internal", "skills");
const CLAUDE = join(".claude", "skills"), SHARED = join(".agents", "skills"), CODEX = join(".codex", "skills");

const SESSION = join("arc-session", "SKILL.md");
type Command = "join" | "join --reconfigure";
let cwd: string, skillNames: readonly string[];

beforeEach(async () => {
  cwd = await initializedRepository("claude-initialized");
  skillNames = [...claimedSkillNames(await loadRecipe(), await listPackageFiles(templateDir))].sort();
}, INSTALL_TIMEOUT_MS);

afterEach(async () => { await cleanupTempDir(cwd); });

async function runSwitch(command: Command, tools: string[], recording: "works" | "fails" = "works") {
  const io = makeIOContext(cwd), removeIO = { access, unlink, rmdir }, { exec } = io;
  if (recording === "fails") {
    io.exec = (file, args, ...rest) => args.includes("arc.tools") && (args.includes("codex") || args.includes("--unset"))
      ? Promise.reject(new Error("could not lock config file")) : exec(file, args, ...rest);
  }
  const shared = { cwd, io, templateDir, skillNames, prompts: { role: "maintainer" as const, tools }, removeIO };
  return command === "join" ? runJoin({ ...shared, internalTemplateDir: getInternalTemplatePath(), identityResult: null })
    : runJoinReconfigure({ ...shared, previousTools: await readRecordedTools(io.exec) });
}

/** ARC-named skills in a folder that a tool can load, reached through links too */
async function copies(dir: string): Promise<string[]> {
  const names = (await readdir(join(cwd, dir)).catch(() => [])).filter(name => name.startsWith("arc-"));
  const loaded = await Promise.all(names.map(name => access(join(cwd, dir, name, "SKILL.md")).then(() => true, () => false)));
  return names.filter((_, index) => loaded[index]).sort();
}

/** link one path in the project to another, creating the folder that holds the link */
async function link(path: string, target: string): Promise<void> {
  await mkdir(dirname(join(cwd, path)), { recursive: true });
  await symlink(join(cwd, target), join(cwd, path), "junction");
}

async function recordInstalledSkill(name: string, text: string): Promise<void> {
  const manifest = JSON.parse(await readFile(manifestPath(cwd), "utf8")) as { files: Record<string, object> };
  manifest.files[`system/.internal/skills/${name}/SKILL.md`] = { classification: "Framework", pristine_hash: hashContent(text) };
  await writeFile(manifestPath(cwd), JSON.stringify(manifest));
}

describe.each<Command>(["join", "join --reconfigure"])("arc %s", command => {
  const switchTo = (...tools: string[]) => runSwitch(command, tools);

  it("removes the copies the install made and keeps the project's own skill", async () => {
    const own = join(cwd, CLAUDE, "project-check", "SKILL.md");
    await mkdir(join(own, ".."), { recursive: true });
    await writeFile(own, "Run project checks.\n");
    const result = await switchTo("codex");
    expect(await copies(CLAUDE)).toEqual([]);
    expect(await copies(SHARED)).toEqual(skillNames);
    expect(await readFile(own, "utf8")).toBe("Run project checks.\n");
    expect(result).toMatchObject({ keptSkills: [] });
    expect(result.removedSkills).toHaveLength(skillNames.length);
  });

  it("removes copies from the shared folder once the earlier tool has a folder of its own", async () => {
    await switchTo("codex");
    await mkdir(join(cwd, CODEX), { recursive: true });
    await switchTo("claude");
    expect(await copies(SHARED)).toEqual([]);
    expect(await copies(CLAUDE)).toEqual(skillNames);
  });

  it("keeps every folder a selected tool still uses", async () => {
    const result = await switchTo("claude", "codex");
    expect(await copies(CLAUDE)).toEqual(skillNames);
    expect(await copies(SHARED)).toEqual(skillNames);
    expect(result).toMatchObject({ removedSkills: [], keptSkills: [] });
  });

  it("keeps the installed tool's copies when no tool is selected", async () => {
    expect(await switchTo()).toMatchObject({ removedSkills: [], keptSkills: [] });
    expect(await copies(CLAUDE)).toEqual(skillNames);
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
    const earlier = "An earlier release's text.\n";
    await writeFile(join(cwd, CLAUDE, SESSION), earlier);
    await recordInstalledSkill("arc-session", earlier);
    await mkdir(join(cwd, CLAUDE, "arc-dropped"));
    await writeFile(join(cwd, CLAUDE, "arc-dropped", "SKILL.md"), earlier);
    await recordInstalledSkill("arc-dropped", earlier);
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
    expect(await copies(SHARED)).toEqual(skillNames);
  });

  it.each([[[]], [["claude"]]])("keeps the earlier tool's copies until the new ones are in place, after joining for %j", async joined => {
    for (const tool of joined) await switchTo(tool);
    await mkdir(join(cwd, ".agents"));
    await writeFile(join(cwd, SHARED), "in the way\n");
    await expect(switchTo("codex")).rejects.toThrow();
    expect(await copies(CLAUDE)).toEqual(skillNames);
    await unlink(join(cwd, SHARED));
    await switchTo("codex");
    expect(await copies(CLAUDE)).toEqual([]);
    expect(await copies(SHARED)).toEqual(skillNames);
  });

  it("keeps the recorded tool's copies when Git cannot record the new one", async () => {
    await switchTo("claude");
    await expect(runSwitch(command, ["codex"], "fails")).rejects.toThrow("could not lock config file");
    expect(await copies(CLAUDE)).toEqual(skillNames);
  });

  it("passes over a skill folder that links to itself", async () => {
    await rm(join(cwd, CLAUDE, "arc-session"), { recursive: true });
    await link(join(CLAUDE, "arc-session"), join(CLAUDE, "arc-session"));
    expect(await switchTo("codex")).toMatchObject({ keptSkills: [] });
    expect(await copies(CLAUDE)).toEqual([]);
    expect(await copies(SHARED)).toEqual(skillNames);
  });

  describe.each([[[]], [["claude"]]])("with folders linked together, after joining for %j", joined => {
    beforeEach(async () => { for (const tool of joined) await switchTo(tool); });

    it("keeps a copy the new tool's folder links to", async () => {
      await link(join(SHARED, "arc-session"), join(CLAUDE, "arc-session"));
      await switchTo("codex");
      expect(await copies(SHARED)).toEqual(skillNames);
      expect(await copies(CLAUDE)).toEqual(["arc-session"]);
    });

    it("keeps every copy when the new tool's folder links to the earlier one", async () => {
      await link(SHARED, CLAUDE);
      expect(await switchTo("codex")).toMatchObject({ removedSkills: [], keptSkills: [] });
      expect(await copies(SHARED)).toEqual(skillNames);
    });

    it("keeps a new copy the earlier tool's folder links to", async () => {
      await mkdir(join(cwd, SHARED), { recursive: true });
      await rename(join(cwd, CLAUDE, "arc-session"), join(cwd, SHARED, "arc-session"));
      await link(join(CLAUDE, "arc-session"), join(SHARED, "arc-session"));
      await switchTo("codex");
      expect(await copies(SHARED)).toEqual(skillNames);
    });

    it("keeps the project's skill sources when the earlier tool's skills link to them", async () => {
      for (const name of skillNames) {
        await rm(join(cwd, CLAUDE, name), { recursive: true });
        await link(join(CLAUDE, name), join(SOURCES, name));
      }
      await switchTo("codex");
      expect(await copies(SOURCES)).toEqual(skillNames);
      expect(await copies(SHARED)).toEqual(skillNames);
    });

    it("keeps the project's skill sources when the earlier tool's folder links to them", async () => {
      await rm(join(cwd, CLAUDE), { recursive: true });
      await link(CLAUDE, SOURCES);
      expect(await switchTo("codex")).toMatchObject({ removedSkills: [], keptSkills: [] });
      expect(await copies(SOURCES)).toEqual(skillNames);
    });

    it.each([["the earlier tool's folder", "codex"], ["the project's skill sources", "claude"]])(
      "keeps edits in the skill sources when the selected tool's folder leads to them through %s", async (_through, tool) => {
        for (const name of skillNames) {
          await writeFile(join(cwd, SOURCES, name, "SKILL.md"), "My own version.\n");
          await rm(join(cwd, CLAUDE, name), { recursive: true });
          await link(join(CLAUDE, name), join(SOURCES, name));
        }
        await link(SHARED, CLAUDE);
        await switchTo(tool);
        for (const name of skillNames) expect(await readFile(join(cwd, SOURCES, name, "SKILL.md"), "utf8")).toBe("My own version.\n");
      });

    it("keeps the new tool's settings when an earlier copy's settings folder links to them", async () => {
      const settings = join("arc-session", "agents");
      await link(join(CLAUDE, settings), join(SHARED, settings));
      await switchTo("codex");
      expect(await readFile(join(cwd, SHARED, settings, "openai.yaml"), "utf8")).toContain("display_name:");
      expect(await copies(CLAUDE)).toEqual([]);
    });

    it("keeps every new copy when the earlier tool's folder links to the new one", async () => {
      await mkdir(join(cwd, ".agents"));
      await rename(join(cwd, CLAUDE), join(cwd, SHARED));
      await link(CLAUDE, SHARED);
      expect(await switchTo("codex")).toMatchObject({ removedSkills: [], keptSkills: [] });
      expect(await copies(SHARED)).toEqual(skillNames);
    });
  });

  it("keeps and names an edited copy in the shared folder", async () => {
    await switchTo("codex");
    await writeFile(join(cwd, SHARED, SESSION), "My own version.\n");
    await mkdir(join(cwd, CODEX), { recursive: true });
    expect(await switchTo("claude")).toMatchObject({ keptSkills: [".agents/skills/arc-session"] });
    expect(await copies(SHARED)).toEqual(["arc-session"]);
  });

  it("names a copy whose settings file alone was edited", async () => {
    await switchTo("codex");
    const settings = join(cwd, SHARED, "arc-session", "agents", "openai.yaml");
    await writeFile(settings, "interface: {}\n");
    await mkdir(join(cwd, CODEX), { recursive: true });
    const result = await switchTo("claude");
    expect(result).toMatchObject({ keptSkills: [".agents/skills/arc-session"] });
    expect(result.removedSkills).toHaveLength(skillNames.length - 1);
    expect(await readFile(settings, "utf8")).toBe("interface: {}\n");
    expect(await copies(SHARED)).toEqual([]);
  });

  it("switches when a file has replaced the earlier tool's folder", async () => {
    await rm(join(cwd, CLAUDE), { recursive: true });
    await writeFile(join(cwd, CLAUDE), "not a folder\n");
    expect(await switchTo("codex")).toMatchObject({ removedSkills: [], keptSkills: [] });
    expect(await copies(SHARED)).toEqual(skillNames);
  });
});

describe("a recorded tool's folder", () => {
  it("keeps an edited copy on a plain join", async () => {
    await runSwitch("join", ["claude"]);
    await writeFile(join(cwd, CLAUDE, SESSION), "My own version.\n");
    expect(await runSwitch("join", ["codex"])).toMatchObject({ keptSkills: [".claude/skills/arc-session"] });
    expect(await copies(CLAUDE)).toEqual(["arc-session"]);
  });

  it("stays when --reconfigure selects no tool and Git cannot clear the recorded one", async () => {
    await runSwitch("join", ["claude"]);
    await expect(runSwitch("join --reconfigure", [], "fails")).rejects.toThrow("could not lock config file");
    expect(await copies(CLAUDE)).toEqual(skillNames);
  });

  it("is cleared by --reconfigure even when its copies are from another ARC version", async () => {
    await runSwitch("join", ["claude"]);
    for (const name of skillNames) await writeFile(join(cwd, CLAUDE, name, "SKILL.md"), "Another release's text.\n");
    const result = await runSwitch("join --reconfigure", ["codex"]);
    expect(result).toMatchObject({ keptSkills: [] });
    expect(result.removedSkills).toHaveLength(skillNames.length);
    expect(await copies(CLAUDE)).toEqual([]);
  });
});
