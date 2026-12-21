/** Durable retry cleanup for Errand close checkout locks. */

import { mkdtemp, mkdir, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { closeHeadLockReceipt } from "../../helpers/close-head-lock-receipt.js";
import { scriptGitExec } from "../../helpers/git-exec-fake.js";
import {
  recoverFinalizedErrandCloseHeadLock,
  type CloseHeadLockFileIO,
} from "../../../src/lib/errand/close-head-lock.js";
import type { GitExec } from "../../../src/lib/git/exec.js";

let CHECKOUT: string;
let LOCK_PATH: string;

beforeEach(async () => {
  CHECKOUT = await mkdtemp(join(tmpdir(), "arc-close-head-lock-"));
  LOCK_PATH = join(CHECKOUT, ".git", "HEAD.lock");
});
afterEach(async () => { await rm(CHECKOUT, { recursive: true, force: true }); });

function errno(message: string, code: string): Error & { code: string } {
  return Object.assign(new Error(message), { code });
}

function fakeGit(): GitExec {
  return scriptGitExec([
    { match: ["worktree", "list", "--porcelain", "-z"],
      responses: [{ stdout: `worktree ${CHECKOUT}\0HEAD ${"a".repeat(40)}\0branch refs/heads/main\0\0`, stderr: "" }] },
    { match: ["rev-parse", "--git-path", "HEAD"],
      responses: [{ stdout: `${join(CHECKOUT, ".git", "HEAD")}\n`, stderr: "" }] },
  ]).exec;
}

function fakeFileIO(): {
  fileIO: CloseHeadLockFileIO;
  files: Map<string, string>;
  replaceAfterNextRead(bytes: string): void;
} {
  const files = new Map<string, string>();
  let replacementAfterRead: string | null = null;
  return {
    files,
    replaceAfterNextRead: (bytes) => { replacementAfterRead = bytes; },
    fileIO: {
      read: async (path) => {
        const value = files.get(path);
        if (value === undefined) throw errno("not found", "ENOENT");
        if (replacementAfterRead !== null) {
          files.set(path, replacementAfterRead);
          replacementAfterRead = null;
        }
        return value;
      },
      unlink: async (path) => {
        if (!files.delete(path)) throw errno("not found", "ENOENT");
      },
    },
  };
}

function plant(runtime: ReturnType<typeof fakeFileIO>, options: {
  slug?: string;
  claimId?: string;
  checkoutPath?: string;
} = {}): void {
  const checkoutPath = options.checkoutPath ?? CHECKOUT;
  runtime.files.set(join(checkoutPath, ".git", "HEAD.lock"), closeHeadLockReceipt({
    slug: options.slug ?? "done",
    claimId: options.claimId ?? "c".repeat(32),
    checkoutPath,
  }));
}

describe("Errand close HEAD lock recovery", () => {
  it("recovers an exact ARC-owned receipt after terminal identity absence", async () => {
    const runtime = fakeFileIO();
    plant(runtime);

    await expect(recoverFinalizedErrandCloseHeadLock({
      exec: fakeGit(), slug: "done", fileIO: runtime.fileIO,
    })).resolves.toEqual({ kind: "recovered" });
    expect(runtime.files.has(LOCK_PATH)).toBe(false);
  });

  it("preserves a receipt owned by another Errand", async () => {
    const runtime = fakeFileIO();
    plant(runtime, { slug: "other" });

    await expect(recoverFinalizedErrandCloseHeadLock({
      exec: fakeGit(), slug: "done", fileIO: runtime.fileIO,
    })).resolves.toEqual({ kind: "absent" });
    expect(runtime.files.has(LOCK_PATH)).toBe(true);
  });

  it("preserves a replacement generation published after the receipt read", async () => {
    const runtime = fakeFileIO();
    plant(runtime);
    runtime.replaceAfterNextRead(closeHeadLockReceipt({
      slug: "done",
      claimId: "c".repeat(32),
      checkoutPath: CHECKOUT,
      generation: "replacement",
    }));

    await expect(recoverFinalizedErrandCloseHeadLock({
      exec: fakeGit(), slug: "done", fileIO: runtime.fileIO,
    })).resolves.toMatchObject({ kind: "blocked" });
    expect(runtime.files.has(LOCK_PATH)).toBe(true);
  });

  it("recovers only the selected claim's receipts when two Errands share a slug", async () => {
    const runtime = fakeFileIO(), otherCheckout = join(CHECKOUT, "other");
    await mkdir(otherCheckout);
    const exec = scriptGitExec([
      { match: ["worktree", "list", "--porcelain", "-z"], responses: [{ stdout:
        `worktree ${CHECKOUT}\0HEAD ${"a".repeat(40)}\0branch refs/heads/main\0\0worktree ${otherCheckout}\0HEAD ${"a".repeat(40)}\0branch refs/heads/chore/done\0\0`, stderr: "" }] },
      { match: ["rev-parse", "--git-path", "HEAD"], responses: [call => ({ stdout: `${join(call.options?.cwd ?? "", ".git", "HEAD")}\n`, stderr: "" })] },
    ]).exec;
    plant(runtime, { claimId: "a".repeat(32) });
    plant(runtime, { claimId: "b".repeat(32), checkoutPath: otherCheckout });
    const otherLock = join(otherCheckout, ".git", "HEAD.lock"), otherReceipt = runtime.files.get(otherLock);

    expect(await recoverFinalizedErrandCloseHeadLock({ exec, slug: "done", claimId: "a".repeat(32), fileIO: runtime.fileIO }))
      .toEqual({ kind: "recovered" });
    expect(runtime.files.has(LOCK_PATH)).toBe(false);
    expect(runtime.files.get(otherLock)).toBe(otherReceipt);
  });

  function topologyGit(options: { headFailure?: () => boolean } = {}): GitExec {
    const missingPath = join(CHECKOUT, "missing");
    return scriptGitExec([
      { match: ["worktree", "list", "--porcelain", "-z"], responses: [{
        stdout: `worktree ${CHECKOUT}\0HEAD ${"a".repeat(40)}\0branch refs/heads/main\0\0`
          + `worktree ${missingPath}\0HEAD ${"a".repeat(40)}\0detached\0`
          + "prunable gitdir file points to non-existent location\0\0",
        stderr: "",
      }] },
      { match: ["rev-parse", "--git-path", "HEAD"], responses: [async (call) => {
        await access(call.options?.cwd ?? "");
        if (options.headFailure?.()) throw new Error("cannot read HEAD");
        return { stdout: `${join(call.options?.cwd ?? "", ".git", "HEAD")}\n`, stderr: "" };
      }] },
    ]).exec;
  }

  it("recovers a live checkout's receipt while an unrelated registered folder is missing", async () => {
    const runtime = fakeFileIO();
    plant(runtime);

    expect(await recoverFinalizedErrandCloseHeadLock({
      exec: topologyGit(), slug: "done", fileIO: runtime.fileIO,
    })).toEqual({ kind: "recovered" });
    expect(runtime.files.size).toBe(0);
  });

  it("names a live checkout's HEAD-path failure and repair before a successful retry", async () => {
    const runtime = fakeFileIO();
    plant(runtime);
    let failed = true;
    const options = { exec: topologyGit({ headFailure: () => failed }), slug: "done", fileIO: runtime.fileIO };

    const refusal = await recoverFinalizedErrandCloseHeadLock(options);
    expect(refusal).toMatchObject({ kind: "error", message: expect.stringContaining(CHECKOUT) });
    expect(refusal).toMatchObject({ message: expect.stringContaining("retry") });
    expect(runtime.files.has(LOCK_PATH)).toBe(true);

    failed = false;
    await expect(recoverFinalizedErrandCloseHeadLock(options)).resolves.toEqual({ kind: "recovered" });
    expect(runtime.files.size).toBe(0);
  });
});
