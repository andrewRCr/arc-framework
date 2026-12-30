/** Observe the Git answers returned across review read boundaries */
import { afterEach, expect, it, vi } from "vitest";
import type { GitExec } from "../../../../src/lib/git/exec.js";
import { ReviewGitReadSession } from "../../../../src/lib/git/review-read-session.js";
import { timeLimit } from "../../../helpers/time-limit.js";

const object = "a".repeat(40);
const objectType = ["cat-file", "-t", object];
const checkout = process.cwd();
const caseLimit = timeLimit("derived2563ms");

afterEach(() => vi.unstubAllEnvs());

it("distinguishes the repository, argument list, execution controls and environment", async () => {
  let value = "unset";
  const exec: GitExec = async (_command, args, options) =>
    ({ stdout: [value, options?.cwd, options?.objectAccess, args.at(-1), process.env.ARC_REVIEW_READ_TEST].join(":") });
  const git = new ReviewGitReadSession().wrapExec(exec, checkout, action => action());
  const observe = async (args: string[], options?: Parameters<GitExec>[2]) => (await git("git", args, options)).stdout;
  vi.stubEnv("ARC_REVIEW_READ_TEST", "first");
  value = "first";
  const initial = await observe(objectType);
  value = "second";
  expect(await observe(objectType)).toBe(initial);
  expect(await observe(objectType, { freshObject: true })).toBe(`second:::${object}:first`);
  value = "third";
  expect(await observe(objectType, { freshObject: true })).toBe(`third:::${object}:first`);
  value = "second";
  expect(await observe(objectType, { cwd: checkout + "-other" })).toBe(`second:${checkout}-other::${object}:first`);
  expect(await observe(objectType, { objectAccess: "local-only" })).toBe(`second::local-only:${object}:first`);
  const other = "b".repeat(40);
  expect(await observe(["cat-file", "-t", other])).toBe(`second:::${other}:first`);
  vi.stubEnv("ARC_REVIEW_READ_TEST", "second");
  expect(await observe(objectType)).toBe(`second:::${object}:second`);
}, caseLimit);

it("takes fresh object evidence under a lock and uses a new answer after it exits", async () => {
  let value = "commit";
  const session = new ReviewGitReadSession();
  const git = session.wrapExec(async () => ({ stdout: value }), checkout, action => action());
  const observe = async () => (await git("git", objectType)).stdout;
  expect(await observe()).toBe("commit");
  value = "tree";
  await session.withLiveObjects(async () => {
    expect(await observe()).toBe("tree");
    value = "blob";
    expect(await observe()).toBe("blob");
  });
  value = "tag";
  expect(await observe()).toBe("tag");
}, caseLimit);

it("asks again about shallow history and exact objects after a fetch", async () => {
  let shallow = true;
  const exec: GitExec = async (_command, args) => {
    if (args[0] === "fetch") shallow = false;
    return { stdout: args[0] === "cat-file" ? (shallow ? "tree" : "commit") : String(shallow) };
  };
  const git = new ReviewGitReadSession().wrapExec(exec, checkout, action => action());
  const history = ["rev-parse", "--is-shallow-repository"];
  await expect(git("git", history)).resolves.toEqual({ stdout: "true" });
  await expect(git("git", objectType)).resolves.toEqual({ stdout: "tree" });
  await git("git", ["fetch", "origin"]);
  await expect(git("git", history)).resolves.toEqual({ stdout: "false" });
  await expect(git("git", objectType)).resolves.toEqual({ stdout: "commit" });
}, caseLimit);

it("shares a formatted listing only for the exact tree and path arguments", async () => {
  let value = "first";
  const session = new ReviewGitReadSession();
  const git = session.wrapExec(async () => ({ stdout: value }), checkout, action => action());
  const result = (tree: string, path: string) => git("git", [
    "ls-tree", "-z", "--format=%(objectmode) %(objectname)", tree, "--", `:(literal)${path}`,
  ]);
  await expect(result(object, "src/change.ts")).resolves.toEqual({ stdout: "first" });
  value = "second";
  await expect(result(object, "src/change.ts")).resolves.toEqual({ stdout: "first" });
  await expect(result(object, "src/other.ts")).resolves.toEqual({ stdout: "second" });
  await expect(result("HEAD", "src/change.ts")).resolves.toEqual({ stdout: "second" });
  value = "third";
  await expect(result("HEAD", "src/change.ts")).resolves.toEqual({ stdout: "third" });
}, caseLimit);

it("retries a failed read and never keeps moving refs, replacement checks, diffs or merge trees", async () => {
  let value: string | undefined;
  const git = new ReviewGitReadSession().wrapExec(async () => {
    if (value === undefined) throw new Error("missing object");
    return { stdout: value };
  }, checkout, action => action());
  await expect(git("git", objectType)).rejects.toThrow("missing object");
  value = "commit";
  await expect(git("git", objectType)).resolves.toEqual({ stdout: "commit" });
  const moving = [["rev-parse", "HEAD"], ["rev-parse", "origin/main"], ["rev-parse", object.slice(0, 7)],
    ["for-each-ref", "refs/replace/"], ["diff", object, object], ["merge-tree", "--write-tree", object, object]];
  for (const args of moving) {
    value = "old";
    await expect(git("git", args)).resolves.toEqual({ stdout: "old" });
    value = "new";
    await expect(git("git", args)).resolves.toEqual({ stdout: "new" });
  }
}, caseLimit);
