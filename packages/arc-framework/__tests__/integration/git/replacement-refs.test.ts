import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";

import { createExecaGitExec } from "../../../src/lib/git/process-executor.js";
import { checkReplacementRefs } from "../../../src/lib/git/replacement-refs.js";
import { cleanupTempDir, createTempRepo, makeGitExec } from "../../helpers/integration.js";

it.each(["loose", "packed"])("names %s replacement refs and passes after their removal", async storage => {
  const cwd = await createTempRepo("arc-replacement-refs-");
  onTestFinished(() => cleanupTempDir(cwd));
  const exec = makeGitExec(cwd);
  const { stdout: original } = await exec("git", ["hash-object", "-w", "--stdin"], { input: "original\n" });
  const { stdout: replacement } = await exec("git", ["hash-object", "-w", "--stdin"], { input: "replacement\n" });
  const ref = `refs/replace/${original}`;
  const nestedRef = "refs/replace/nested/other";
  await exec("git", ["replace", original, replacement]);
  await exec("git", ["update-ref", nestedRef, replacement]);
  expect((await stat(join(cwd, ".git", ref))).isFile()).toBe(true);
  if (storage === "packed") {
    await exec("git", ["pack-refs", "--all", "--prune"]);
    await expect(stat(join(cwd, ".git", ref))).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readFile(join(cwd, ".git", "packed-refs"), "utf8")).toContain(` ${ref}\n`);
  }

  const checkExec = createExecaGitExec();
  const environment = {};
  const check = () => checkReplacementRefs(checkExec, cwd, environment);
  await expect(check()).resolves.toEqual({
    kind: "refused", reason: "replacement-refs", refs: [ref, nestedRef], remedy: "remove-replacement-refs",
  });
  await exec("git", ["update-ref", "-d", ref]);
  await exec("git", ["update-ref", "-d", nestedRef]);
  await expect(check()).resolves.toEqual({ kind: "pass" });
});

it("refuses a symbolic replacement ref whose target is missing", async () => {
  const cwd = await createTempRepo("arc-replacement-refs-");
  onTestFinished(() => cleanupTempDir(cwd));
  const exec = createExecaGitExec();
  const ref = "refs/replace/dangling";
  await exec("git", ["symbolic-ref", ref, "refs/heads/missing"], { cwd });

  await expect(checkReplacementRefs(exec, cwd, {})).resolves.toEqual({
    kind: "refused", reason: "replacement-refs", refs: [ref], remedy: "remove-replacement-refs",
  });
});
