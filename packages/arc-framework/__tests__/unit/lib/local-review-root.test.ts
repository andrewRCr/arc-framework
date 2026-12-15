import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import type { GitExec } from "../../../src/lib/git/exec.js";
import { isLocalReviewRoot } from "../../../src/lib/local-review-root.js";
import { makeGitProcessError } from "../../helpers/git-exec-fake.js";

const commonDir = resolve("author", ".git");
const segments = ["arc", "review-gate", "materializations", "operation-1"];
const reviewRoot = join(commonDir, ...segments);
const unchanged = async (path: string) => path;

function gitCommonDirAt(reviewCheckout: string, result = commonDir) {
  const calls: string[] = [];
  const exec: GitExec = async (_command, args, options) => {
    const cwd = options?.cwd ?? "";
    calls.push(cwd);
    if (cwd !== reviewCheckout) throw makeGitProcessError({ command: "git", args, exitCode: 128 });
    return { stdout: `${result}\n` };
  };
  return { exec, calls };
}

describe("local review root recognition", () => {
  it.each(["/", "\\"].flatMap(separator => ["", "subdir", "nested-worktree", "nested-repository"]
    .map(child => ({ separator, child }))))("recognizes $child with $separator separators", async ({ separator, child }) => {
    const checkout = reviewRoot.replaceAll(/[\\/]/gu, separator);
    const { exec, calls } = gitCommonDirAt(checkout);
    const cwd = child === "" ? checkout : `${checkout}${separator}${child}`;
    const realPath = async (path: string) => path.replaceAll(/[\\/]/gu, "/");
    expect(await isLocalReviewRoot(cwd, exec, realPath)).toBe(true);
    expect(calls).toEqual([checkout]);
  });

  it.each([resolve("ordinary"), join(commonDir, ...segments.slice(0, -1)), join(commonDir, "xarc", ...segments.slice(1))])(
    "skips Git and realpath for %s", async cwd => {
      const { exec, calls } = gitCommonDirAt(reviewRoot);
      const realPath = async () => { throw new Error("unexpected realpath"); };
      expect(await isLocalReviewRoot(cwd, exec, realPath)).toBe(false);
      expect(calls).toEqual([]);
    },
  );

  it("probes a lookalike once at the operation directory", async () => {
    const lookalike = resolve("elsewhere", ...segments);
    const { exec, calls } = gitCommonDirAt(lookalike, join(lookalike, ".git"));
    expect(await isLocalReviewRoot(join(lookalike, "child"), exec, unchanged)).toBe(false);
    expect(calls).toEqual([lookalike]);
  });

  it("recognizes a genuine root beneath a lookalike ancestor, probing each root-shaped place once", async () => {
    const author = resolve("elsewhere", ...segments);
    const genuine = join(author, ".git", ...segments);
    const calls: string[] = [];
    const exec: GitExec = async (_command, _args, options) => {
      calls.push(options?.cwd ?? "");
      return { stdout: `${join(author, ".git")}\n` };
    };
    expect(await isLocalReviewRoot(join(genuine, "child"), exec, unchanged)).toBe(true);
    expect(calls).toEqual([author, genuine]);
  });

  it("recognizes a genuine root whose path overlaps a lookalike place", async () => {
    const overlappingCommonDir = resolve("overlap", ...segments.slice(0, -1));
    const genuine = join(overlappingCommonDir, ...segments);
    const calls: string[] = [];
    const exec: GitExec = async (_command, _args, options) => {
      calls.push(options?.cwd ?? "");
      return { stdout: `${overlappingCommonDir}\n` };
    };
    expect(await isLocalReviewRoot(genuine, exec, unchanged)).toBe(true);
    expect(calls).toEqual([join(overlappingCommonDir, "arc"), genuine]);
  });

  it("recognizes a root an evaluator made a lookalike directory in", async () => {
    const lookalikeInside = join(reviewRoot, "work", ...segments);
    const { exec, calls } = gitCommonDirAt(reviewRoot);
    expect(await isLocalReviewRoot(lookalikeInside, exec, unchanged)).toBe(true);
    expect(calls).toEqual([reviewRoot]);
  });

  it("does not recognize a lookalike when Git fails there", async () => {
    const lookalike = resolve("elsewhere", ...segments);
    const { exec, calls } = gitCommonDirAt(reviewRoot);
    expect(await isLocalReviewRoot(lookalike, exec, unchanged)).toBe(false);
    expect(calls).toEqual([lookalike]);
  });

  it("compares both sides after resolving them", async () => {
    const linkedRoot = resolve("linked-temp", "author", ".git", ...segments);
    const { exec } = gitCommonDirAt(linkedRoot);
    const realPath = async (path: string) => {
      if (path !== linkedRoot && path !== reviewRoot) throw new Error(`unexpected realpath: ${path}`);
      return resolve("real-temp", "author", ".git", ...segments);
    };
    expect(await isLocalReviewRoot(linkedRoot, exec, realPath)).toBe(true);
  });

  it("recognizes a root reached under another case on a case-insensitive file system", async () => {
    const mixedCase = join(commonDir, "ARC", "Review-Gate", "Materializations", "operation-1");
    const { exec, calls } = gitCommonDirAt(mixedCase);
    const realPath = async (path: string) => path.toLowerCase();
    expect(await isLocalReviewRoot(join(mixedCase, "child"), exec, realPath)).toBe(true);
    expect(calls).toEqual([mixedCase]);
  });

  it("probes a lookalike spelled in another case once and runs", async () => {
    const lookalike = resolve("elsewhere", "Arc", "REVIEW-GATE", "materializations", "operation-1");
    const { exec, calls } = gitCommonDirAt(lookalike, join(lookalike, ".git"));
    expect(await isLocalReviewRoot(lookalike, exec, unchanged)).toBe(false);
    expect(calls).toEqual([lookalike]);
  });

  it("allows drive-letter case to differ in Windows real paths", async () => {
    const realPath = async (path: string) => `${path === reviewRoot ? "c" : "C"}:\\author\\.git\\${segments.join("\\")}`;
    const checkout = resolve("other", ...segments);
    const atOther = gitCommonDirAt(checkout).exec;
    expect(await isLocalReviewRoot(checkout, atOther, realPath)).toBe(true);
  });
});
