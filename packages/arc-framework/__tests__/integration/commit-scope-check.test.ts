/** The repository's commit-message hook keeps the `(arc)` scope to lifecycle ceremony subjects. */
import { afterEach, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const script = resolve(import.meta.dirname, "../../../../scripts/check-commit-scope.mjs");
const roots: string[] = [];
afterEach(async () => { await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))); });

async function check(message: string): Promise<{ code: number; stderr: string }> {
  const root = await mkdtemp(join(tmpdir(), "arc-commit-scope-"));
  roots.push(root);
  const file = join(root, "COMMIT_EDITMSG");
  await writeFile(file, message);
  try {
    await run(process.execPath, [script, file]);
    return { code: 0, stderr: "" };
  } catch (error) {
    const failed = error as { code: number; stderr: string };
    return { code: failed.code, stderr: failed.stderr };
  }
}

it.each([
  "fix(hook): keep the recovery marker",
  "feat: add a cross-cutting option",
  "chore(arc): verify naming-conventions",
  "chore(arc): integrate the review copy",
  "chore(arc): re-export the amended spec's review copy",
  "chore(arc): handoff — planning cutover-documentation",
  "chore(arc): record naming-conventions planning artifacts",
  "Merge branch 'main' into topic",
  "# Please enter the commit message\n\nchore(arc): archive naming-conventions\n",
])("accepts %j", async message => {
  expect(await check(`${message}\n\nContext: standalone (maintenance)\n`)).toEqual({ code: 0, stderr: "" });
});

it.each([
  "fix(arc): rewrap the brief",
  "feat(arc)!: change the default",
  "chore(arc): tidy the inbox",
  "chore(arc): recording a decision",
  "# comment\nchore(arc): exporter cleanup",
])("refuses %j with the narrower scopes to use", async message => {
  const result = await check(`${message}\n`);
  expect(result.code).toBe(1);
  expect(result.stderr).toContain("uses the (arc) scope outside a lifecycle ceremony");
  expect(result.stderr).toContain("fix(hook), feat(check)");
});

it("refuses a missing message file argument as a usage error", async () => {
  await expect(run(process.execPath, [script])).rejects.toMatchObject({ code: 2 });
});
