/** Operational merge-gate invocation through the declared-check runner. */
import { onTestFinished, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runMergeGate } from "../../../../src/handlers/check/run-cli.js";
import { createDeclaredCheckRepository } from "../../../fixtures/checks/repository.js";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";

const git = promisify(execFile);

it("runs for new content and reuses only matching content", async () => {
  const cwd = await createDeclaredCheckRepository({ verify: {
    gate: "merge", inputs: ["src/**"], command: [process.execPath, "-e", "process.exit(0)"],
  } });
  onTestFinished(() => removeGitBackedDirs([cwd]));
  const commit = async () => {
    await git("git", ["add", "-A"], { cwd });
    await git("git", ["commit", "-m", "verified input"], { cwd });
    return (await git("git", ["rev-parse", "HEAD^{tree}"], { cwd })).stdout.trim();
  };
  const tree = await commit();
  await expect(runMergeGate(cwd)).resolves.toMatchObject({ kind: "result", exitCode: 0,
    result: { tree, checks: [{ id: "verify", outcome: "passed" }] } });
  await expect(runMergeGate(cwd)).resolves.toMatchObject({ kind: "result", exitCode: 0,
    result: { tree, checks: [{ id: "verify", outcome: "reused" }] } });
  await writeFile(join(cwd, "src/a.ts"), "changed again\n");
  const changed = await commit();
  await expect(runMergeGate(cwd)).resolves.toMatchObject({ kind: "result", exitCode: 0,
    result: { tree: changed, checks: [{ id: "verify", outcome: "passed" }] } });
});
