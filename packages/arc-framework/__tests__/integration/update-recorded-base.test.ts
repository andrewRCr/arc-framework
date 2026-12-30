/** updates and reconfigures over real repositories whose stored merge bases Git has left behind the manifest */

import { afterEach, describe, expect, it } from "vitest";

import { runReconfigure } from "../../src/commands/reconfigure.js";
import { runUpdate } from "../../src/commands/update.js";
import type { UpdateOptions } from "../../src/commands/update.js";
import { makeClaimsTable } from "../helpers/claims-table.js";
import {
  cleanupTempDir, commitAll, createTempRepo, createTemplateDir, join, makeGitExec, makeIOContext, manifestPath,
  readFile, readManifestFile, readPristineStore, setupInitialState, writeFile, writePristineStore,
} from "../helpers/integration.js";

const PATH = "system/rules/DEV-RULES.PROJECT.md";
const recipe = makeClaimsTable([{ target: PATH, class: "Configurable" }]);
const created: string[] = [];

afterEach(async () => { await Promise.all(created.splice(0).map((dir) => cleanupTempDir(dir))); });

/** a file with two lines far enough apart that changes to one never touch the other */
function rules(first: string, last: string): string {
  return `# Rules\n\nFirst: ${first}\n\nmiddle\n\nstill the middle\n\nLast: ${last}\n`;
}

/** a committed project installed from one text and holding another, with its stored base left out of Git */
async function project(installed: string, current = installed) {
  const cwd = await createTempRepo("arc-recorded-base-");
  created.push(cwd);
  const file = join(cwd, ".arc", PATH);
  await setupInitialState(cwd, { [PATH]: { content: installed, classification: "Configurable" } });
  await makeGitExec(cwd)("git", ["config", "core.autocrlf", "false"], { cwd });
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/pristine.json\n");
  await writeFile(file, current);
  await commitAll(cwd);
  const packageWith = async (content: string) => {
    const templateDir = await createTemplateDir({ [PATH]: content });
    created.push(templateDir);
    return templateDir;
  };
  return {
    cwd,
    /** the file, with the temporary folder in each conflict marker's label left out */
    read: async () => (await readFile(file, "utf8")).replaceAll(/^(<{7}|>{7}) .*$/gmu, "$1"),
    commit: async (content: string) => { await writeFile(file, content); await commitAll(cwd); },
    undo: () => makeGitExec(cwd)("git", ["checkout", "--", ".arc"], { cwd }),
    store: async (base: string) => writePristineStore(cwd, { ...await readPristineStore(cwd), [PATH]: base }),
    update: async (content: string, options: Partial<UpdateOptions> = {}) => runUpdate({
      cwd, io: makeIOContext(cwd), templateDir: await packageWith(content), recipe, ...options,
    }),
    reconfigure: async (content: string) => runReconfigure({
      cwd, io: makeIOContext(cwd), templateDir: await packageWith(content), recipe,
      newInstallConfig: (await readManifestFile(cwd)).install_config,
    }),
  };
}

describe("an update undone with Git", () => {
  it.each([
    { name: "an unedited file", current: rules("one", "one"), conflicts: [] },
    { name: "a customized file", current: rules("ours", "one"), conflicts: [] },
    { name: "a file it left in conflict", current: rules("one", "ours"), conflicts: [PATH] },
  ])("gives $name the same result when it runs again", async ({ current, conflicts }) => {
    const p = await project(rules("one", "one"), current);
    const first = await p.update(rules("one", "two"));
    const result = await p.read();
    expect(first.conflicts).toEqual(conflicts);
    expect(result).toContain("Last: two");

    await p.undo();
    expect(await p.read()).toBe(current);
    expect(await p.update(rules("one", "two"))).toEqual(first);
    expect(await p.read()).toBe(result);
  });

  it("still has its base after the same version ran twice", async () => {
    const p = await project(rules("one", "one"), rules("ours", "one"));
    await p.update(rules("one", "two"));
    expect(await p.update(rules("one", "two"), { io: ignoringUncommitted(p.cwd) })).toMatchObject({ updated: 0, unchanged: 1 });

    await p.undo();
    expect(await p.update(rules("one", "two"))).toMatchObject({ updated: 1, conflicts: [] });
    expect(await p.read()).toBe(rules("ours", "two"));
  });
});

describe("an update undone where Git writes Windows line endings", () => {
  const crlf = (text: string): string => text.replaceAll("\n", "\r\n");

  it.each([
    { name: "an unedited file", current: rules("one", "one"), merged: rules("one", "two") },
    { name: "a customized file, keeping its endings", current: rules("ours", "one"), merged: crlf(rules("ours", "two")) },
  ])("merges $name", async ({ current, merged }) => {
    const p = await project(rules("one", "one"), current);
    await p.update(rules("one", "two"));
    await makeGitExec(p.cwd)("git", ["config", "core.autocrlf", "true"], { cwd: p.cwd });
    await p.undo();
    expect(await p.read()).toBe(crlf(current));

    expect(await p.update(rules("one", "two"))).toMatchObject({ updated: 1, conflicts: [] });
    expect(await p.read()).toBe(merged);
  });

  it("takes a file that already holds the new text, with no base left to compare", async () => {
    const p = await project(rules("one", "one"), crlf(rules("one", "two")));
    await p.store("not the installed text\n");

    expect(await p.update(rules("one", "two"))).toMatchObject({ unchanged: 1, conflicts: [], pristineRebuilt: [] });
    expect(await p.read()).toBe(crlf(rules("one", "two")));
  });

  it.each([
    { name: "only the line that changes", current: rules("one", "one").replace("Last: one\n", "Last: one\r\n") },
    { name: "every line but one", current: crlf(rules("one", "one")).replace("middle\r\n", "middle\n") },
  ])("takes the new text of an unedited file with Windows endings on $name", async ({ current }) => {
    for (const stored of [rules("one", "one"), "not the installed text\n"]) {
      const p = await project(rules("one", "one"), current);
      await p.store(stored);

      expect(await p.update(rules("one", "two"))).toMatchObject({ updated: 1, conflicts: [] });
      expect(await p.read()).toBe(rules("one", "two"));
    }
  });

  it("changes only its own line in a file with mixed endings", async () => {
    const mixed = rules("ours", "one").replace("First: ours\n", "First: ours\r\n");
    const p = await project(rules("one", "one"), mixed);

    expect(await p.update(rules("one", "two"))).toMatchObject({ updated: 1, conflicts: [] });
    expect(await p.read()).toBe(mixed.replace("Last: one", "Last: two"));
  });
});

/** the command's own I/O, with its check for uncommitted changes always finding none */
function ignoringUncommitted(cwd: string): UpdateOptions["io"] {
  const io = makeIOContext(cwd);
  return { ...io, exec: async (command, args, options) =>
    args.includes("status") ? { stdout: "", stderr: "" } : io.exec(command, args, options) };
}

describe("a checkout whose stored base is older than the update it pulled", () => {
  const stale = rules("one", "one");
  const installed = rules("one", "two");
  const next = rules("one", "three");

  it.each(["update", "reconfigure"] as const)("takes the new text of a file nobody edited (%s)", async (command) => {
    const p = await project(installed);
    await p.store(stale);

    expect(await p[command](next)).toMatchObject({ updated: 1, conflicts: [] });
    expect(await p.read()).toBe(next);
    expect((await readPristineStore(p.cwd))[PATH]).toBe(next);
  });

  it.each([
    { name: "put back to the older wording", current: stale, merged: undefined },
    { name: "customized elsewhere", current: rules("ours", "two"), merged: rules("ours", "three") },
  ])("refuses a file $name, then merges once the right base is copied in", async ({ current, merged }) => {
    const p = await project(installed, current);
    await p.store(stale);
    const manifest = await readFile(manifestPath(p.cwd), "utf8");

    for (const command of ["update", "reconfigure"] as const) {
      await expect(p[command](next)).rejects.toMatchObject({
        code: "manifest.baseline-missing", why: expect.stringContaining(`.arc/${PATH}`),
      });
    }
    expect(await p.read()).toBe(current);
    expect(await readFile(manifestPath(p.cwd), "utf8")).toBe(manifest);
    expect((await readPristineStore(p.cwd))[PATH]).toBe(stale);

    await p.store(installed);
    const result = await p.update(next);
    expect(result.conflicts).toEqual(merged === undefined ? [PATH] : []);
    if (merged !== undefined) expect(await p.read()).toBe(merged);
  });

  it("keeps a customized file and names it when asked to keep files without a base", async () => {
    const p = await project(installed, rules("ours", "two"));
    await p.store(stale);

    expect(await p.update(next, { keepLocalWithoutBaseline: true })).toMatchObject({
      pristineRebuilt: [PATH], conflicts: [], updated: 0,
    });
    expect(await p.read()).toBe(rules("ours", "two"));
  });

  it("merges a customized file whose package text is still the one installed", async () => {
    const p = await project(installed, rules("ours", "two"));
    await p.store(stale);

    expect(await p.update(installed)).toMatchObject({ unchanged: 1, conflicts: [], pristineRebuilt: [] });
    expect(await p.read()).toBe(rules("ours", "two"));
    expect((await readPristineStore(p.cwd))[PATH]).toBe(installed);
  });

  it("still has the older base once Git takes the pulled update away again", async () => {
    const p = await project(stale, rules("ours", "one"));
    const older = await readPristineStore(p.cwd);
    await p.update(installed);
    await commitAll(p.cwd);
    await writePristineStore(p.cwd, older);
    expect(await p.update(installed)).toMatchObject({ updated: 0, unchanged: 1 });

    await makeGitExec(p.cwd)("git", ["checkout", "HEAD~1", "--", ".arc"], { cwd: p.cwd });
    await commitAll(p.cwd);
    expect(await p.update(installed)).toMatchObject({ updated: 1, conflicts: [] });
    expect(await p.read()).toBe(rules("ours", "two"));
  });
});

describe("a conflict the project settled its own way", () => {
  it("does not return, and later changes elsewhere in the file still arrive", async () => {
    const settled = rules("one", "ours");
    const p = await project(rules("one", "one"), settled);
    expect((await p.update(rules("one", "two"))).conflicts).toEqual([PATH]);
    await p.commit(settled);

    expect(await p.update(rules("one", "two"))).toMatchObject({ conflicts: [], updated: 0, unchanged: 1 });
    expect(await p.read()).toBe(settled);
    await p.commit(settled);

    expect(await p.update(rules("changed", "two"))).toMatchObject({ conflicts: [], updated: 1 });
    expect(await p.read()).toBe(rules("changed", "ours"));
  });
});
