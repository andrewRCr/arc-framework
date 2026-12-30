/** A clean merge defers declared enforcement to the resulting head and flags absorbed lockfiles. */
import { afterEach, expect, inject, it } from "vitest";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHookManagerRepository, executionReceipt } from "../fixtures/checks/hook-manager.js";
import { cleanupTempDir, git, runArcNoTty } from "./helpers.js";
import { timeLimit } from "../helpers/time-limit.js";

const roots: string[] = [];
afterEach(async () => { await Promise.all(roots.splice(0).map(cleanupTempDir)); });

it("concludes a clean merge and enforces failing checks on the new head", async () => {
  const root = await createHookManagerRepository("core.hooksPath", inject("arcHookManagerTools"));
  roots.push(root);
  await writeFile(join(root, ".arc/system/arc-checks.yml"), JSON.stringify({ checks: { content: {
    gate: "commit", cache: false, inputs: ["**"], command: [process.execPath, "-e",
      "require('node:fs').appendFileSync('receipt.json','executed\\n');process.exit(1)"],
  } } }));
  await git(root, ["add", "-A"]);
  await git(root, ["commit", "-m", "shared inputs"]);
  const remote = join(root, ".git/test-origin");
  await git(root, ["init", "--bare", "--initial-branch=main", remote]);
  await git(root, ["remote", "add", "origin", remote]);
  await git(root, ["push", "origin", "HEAD:refs/heads/main"]);
  await git(root, ["switch", "-c", "incoming"]);
  await writeFile(join(root, "src/0.txt"), "incoming\n");
  await writeFile(join(root, "package-lock.json"), "{}\n");
  await git(root, ["add", "-A"]);
  await git(root, ["commit", "-m", "incoming change"]);
  const base = await git(root, ["rev-parse", "HEAD"]);
  await git(root, ["push", "origin", "HEAD:refs/heads/main"]);
  await git(root, ["switch", "feat/native-hooks"]);
  await writeFile(join(root, "src/1.txt"), "current\n");
  await git(root, ["add", "-A"]);
  await git(root, ["commit", "-m", "current change"]);
  const head = await git(root, ["rev-parse", "HEAD"]);
  const merged = await runArcNoTty(["base", "merge", "--expected-base", base, "--expected-head", head, "--json"], root);
  expect(merged.exitCode, merged.stdout + merged.stderr).toBe(0);
  const result = JSON.parse(merged.stdout) as { actualHead: string };
  expect(result, merged.stdout).toMatchObject({
    state: "merged",
    nextAction: "run-quality-gates",
    dependencyChange: { status: "changed", paths: ["package-lock.json"] },
  });
  expect((await git(root, ["rev-list", "--parents", "-n", "1", "HEAD"])).split(" "))
    .toEqual([result.actualHead, head, base]);
  expect(await git(root, ["status", "--porcelain=v1"])).toBe("");
  expect(await executionReceipt(root)).toBe("");
  const checked = await runArcNoTty(["check", "new-head", "--from", head, "--json"], root);
  expect(checked.exitCode, checked.stdout + checked.stderr).toBe(1);
  expect(JSON.parse(checked.stdout).result.checks).toMatchObject([{ id: "content", kind: "enforcement", outcome: "failed" }]);
  expect(await executionReceipt(root)).toBe("executed\n");
}, timeLimit("derived65685ms"));
