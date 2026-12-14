/** Priority editing through the built CLI uses the operational store. */
import { afterEach, expect, it } from "vitest";
import { parseMetaRecord } from "../../src/lib/active/meta-reader.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { makeGitExec } from "../helpers/integration.js";
import { runCli } from "../helpers/run-cli.js";
import { readStoreRecord } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { createTempRepoCore, removeGitBackedDirs } from "../helpers/temp-repo.js";

const roots: string[] = [];
afterEach(async () => { await removeGitBackedDirs(roots.splice(0)); });

async function priorityRepository() {
  const identity = SlugSchema.parse("test-user");
  const root = await createTempRepoCore({ prefix: "arc-priority-cli-", identity });
  roots.push(root);
  const exec = makeGitExec(root);
  const init = await runCli(["--no-input", "init", "--name", "example", "--identity", identity, "--tools", ""],
    { cwd: root });
  expect(init.exitCode, JSON.stringify(init)).toBe(0);
  await exec("git", ["add", "-A"]);
  await exec("git", ["-c", "core.hooksPath=/dev/null", "commit", "-m", "initialize"]);
  await exec("git", ["switch", "-c", "feat/example"]);
  const { meta } = await seedWorkUnit(root, "example", { identity, branch: "feat/example", bind: root,
    meta: { owner: identity, priority: "P3", branch: "feat/example" } });
  const stored = async () => parseMetaRecord((await readStoreRecord(root, identity, meta.reference)).content);
  return { root, exec, stored };
}

it("sets priority on a named or current design unit without changing other fields or the code head", async () => {
  const { root, exec, stored } = await priorityRepository();
  const before = await stored();
  const head = (await exec("git", ["rev-parse", "HEAD"])).stdout;
  const named = await runCli(["--no-input", "set-priority", "P2", "example"], { cwd: root });
  expect(named.exitCode, JSON.stringify(named)).toBe(0);
  expect(await stored()).toEqual({ ...before, priority: "P2" });

  const current = await runCli(["--no-input", "set-priority", "P1"], { cwd: root });
  expect(current.exitCode, JSON.stringify(current)).toBe(0);
  expect(await stored()).toEqual({ ...before, priority: "P1" });
  expect((await exec("git", ["rev-parse", "HEAD"])).stdout).toBe(head);
});

it("refuses priorities outside the stub vocabulary without updating the design unit", async () => {
  const { root, stored } = await priorityRepository();
  const before = await stored();
  const result = await runCli(["--no-input", "set-priority", "P4", "example"], { cwd: root });
  expect(result.exitCode, JSON.stringify(result)).toBe(1);
  expect(`${result.stdout}${result.stderr}`).toMatch(/P1.*P2.*P3/u);
  expect(await stored()).toEqual(before);
});
