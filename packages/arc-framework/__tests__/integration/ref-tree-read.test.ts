/**
 * Integration tests for the fail-open tree-ref readers (`readTreeEntries`,
 * `readRefTip`) against a real temporary git repo: a read pins to the tree root
 * from any directory, and an absent or unreadable ref reads as empty / null.
 */

import { mkdir } from "node:fs/promises";
import { join } from "node:path";

import { describe, it, expect, beforeEach, afterEach } from "vitest";

import {
  createTempRepo,
  cleanupTempDir,
  makeCommit,
  makeGitExec,
  makeGitExecInput,
} from "../helpers/integration.js";
import {
  writeTreeCommit,
  readTreeEntries,
  readRefTip,
  hashBlob,
  type RefTreeWriteIO,
} from "../../src/lib/git/ref-tree.js";

const REF = "refs/arc/test/read";

describe("fail-open tree-ref readers", () => {
  let dir: string;
  let io: RefTreeWriteIO;

  beforeEach(async () => {
    dir = await createTempRepo();
    // An orphan state-ref needs no history, but a HEAD keeps the repo normal.
    await makeCommit(dir, "init");
    io = { exec: makeGitExec(dir), execInput: makeGitExecInput(dir) };
  });

  afterEach(async () => {
    try {
      await cleanupTempDir(dir);
    } catch {
      // ignored
    }
  });

  it("reads the tree root when invoked from a repo subdirectory", async () => {
    // A bare `ls-tree <ref>` implicitly scopes to the invoking directory's path
    // within the tree, so an exec bound to a subdirectory read a record tree as
    // empty — a record removal precheck then silently no-ops while the caller
    // reports success. The reader must pin the read to the tree root.
    const blob = await hashBlob(io.execInput, "value");
    await writeTreeCommit(io, REF, new Map([["k", blob]]), "create", [], null);

    const subdir = join(dir, "packages", "nested");
    await mkdir(subdir, { recursive: true });
    const subdirExec = makeGitExec(subdir);

    expect(await readTreeEntries(subdirExec, REF)).toEqual(new Map([["k", blob]]));
  });

  it("reads an absent or unreadable ref as empty, and an absent ref's tip as null", async () => {
    const blob = await hashBlob(io.execInput, "not a tree");

    // `readTreeEntries` collapses both absent and errored reads to empty.
    expect(await readTreeEntries(io.exec, REF)).toEqual(new Map());
    expect(await readTreeEntries(io.exec, blob)).toEqual(new Map());
    // `readRefTip` returns null for an absent ref.
    expect(await readRefTip(io.exec, REF)).toBeNull();
  });
});
