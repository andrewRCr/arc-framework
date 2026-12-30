/** `arc check new-head` names its elapsed time with the tree it checked, and a replay on that tree keeps the identity. */
import { afterEach, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createDeclaredCheckRepository } from "../fixtures/checks/repository.js";
import { removeGitBackedDirs } from "../helpers/temp-repo.js";
import { environmentForGitCwd } from "../../src/lib/git/process-executor.js";
import { runArc } from "./helpers.js";
import { makeGitExec } from "../helpers/integration.js";
import { observeHostRunTrees } from "../../src/scripts/integration/checkpoint-host-runs.js";
import { timeLimit } from "../helpers/time-limit.js";

const exec = promisify(execFile);
const repositories: string[] = [];
afterEach(async () => { await removeGitBackedDirs(repositories.splice(0)); });
async function git(root: string, args: string[]): Promise<string> {
  return (await exec("git", args, { cwd: root, env: environmentForGitCwd(root) })).stdout.trim();
}
const passes = [process.execPath, "-e", "process.exit(0)"];

it("carries the invocation's elapsed time, and a replay on the same tree keeps its identity", async () => {
  const root = await createDeclaredCheckRepository({ lint: { command: passes, gate: "commit", inputs: ["src/**"] } });
  repositories.push(root);
  const from = await git(root, ["rev-parse", "HEAD"]);
  await writeFile(join(root, "src/a.ts"), "fixed\n");
  await git(root, ["commit", "-am", "fix"]);
  const run = async () => {
    const result = await runArc(["check", "new-head", "--from", from, "--json"], root);
    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
    return JSON.parse(result.stdout).result as { tree: string; elapsed: Record<string, unknown> };
  };
  const first = await run();
  expect(first.elapsed).toMatchObject({
    measure: "new-head-check-elapsed", producer: "arc check new-head", event: "invocation entry to result",
    units: "milliseconds", status: "observed", from, tree: first.tree, outcome: "ran", counted: true,
    hostRun: { match: "unknown" },
  });
  expect(first.tree).toBe(await git(root, ["rev-parse", "HEAD^{tree}"]));
  expect(Number.isInteger(first.elapsed.value)).toBe(true);
  const replay = await run();
  expect(replay.elapsed).toMatchObject({ outcome: "reused", counted: false, identity: first.elapsed.identity,
    hostRun: { match: "skipped" } });
}, timeLimit("derived65685ms"));

it("carries no elapsed time on another check form", async () => {
  const root = await createDeclaredCheckRepository({ lint: { command: passes, gate: "commit", inputs: ["src/**"] } });
  repositories.push(root);
  const result = await runArc(["check", "segment", "--json"], root);
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  expect(JSON.parse(result.stdout).result).not.toHaveProperty("elapsed");
}, timeLimit("derived65685ms"));

it("joins by tree to a host run over a base the head contains, and to none over a base it does not", async () => {
  const root = await createDeclaredCheckRepository({ lint: { command: passes, gate: "commit", inputs: ["src/**"] } });
  repositories.push(root);
  const from = await git(root, ["rev-parse", "HEAD"]);
  await git(root, ["switch", "-c", "elsewhere"]);
  await writeFile(join(root, "src/a.ts"), "elsewhere\n");
  await git(root, ["commit", "-am", "elsewhere"]);
  const elsewhere = await git(root, ["rev-parse", "HEAD"]);
  await git(root, ["switch", "-"]);
  await writeFile(join(root, "src/a.ts"), "fixed\n");
  await git(root, ["commit", "-am", "fix"]);
  const head = await git(root, ["rev-parse", "HEAD"]);
  const result = await runArc(["check", "new-head", "--from", from, "--json"], root);
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  const { elapsed } = JSON.parse(result.stdout).result as { elapsed: { tree: string } };
  const witness = (runId: number, baseSha: string) => ({ name: `CI ${runId}`, state: "green" as const, witness: {
    repository: "owner/repo", pullRequest: 1, headSha: head, event: "pull_request" as const, runId, workflowId: 3, attempt: 1, baseSha } });
  const runs = await observeHostRunTrees({ exec: makeGitExec(root), cwd: root, headSha: head,
    checks: [witness(5, from), witness(6, elsewhere)] });
  expect(runs.filter(run => run.tree.state === "head" && run.tree.oid === elapsed.tree).map(run => run.runId)).toEqual([5]);
}, timeLimit("derived65685ms"));
