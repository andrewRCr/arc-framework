/** The tracked-state predicate treats only an unborn HEAD or a missing repository as tracking nothing. */

import { describe, expect, it } from "vitest";
import { findTrackedStateRoots, refusingStore, type TrackedStateRefusal } from "../../../../src/lib/store/selection.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import { RecordReferenceSchema } from "../../../../src/lib/store/identity.js";
import type { GitExec } from "../../../../src/lib/git/exec.js";
import { makeGitProcessError } from "../../../helpers/git-exec-fake.js";

function failingHead(exitCode: number, stderr: string): GitExec {
  return async (command, args) => { throw makeGitProcessError({ command, args, exitCode, stderr }); };
}

describe("tracked-state predicate failures", () => {
  it("finds nothing tracked over an unborn HEAD", async () => {
    const exec: GitExec = async (command, args) => {
      if (args[0] === "symbolic-ref") return { stdout: "refs/heads/main\n" };
      if (args[0] === "show-ref" && args[2] === "refs/heads/main") {
        throw makeGitProcessError({ command, args, exitCode: 2, stderr: "error: reference does not exist" });
      }
      return failingHead(1, "")(command, args);
    };
    expect(await findTrackedStateRoots(exec)).toEqual([]);
  });

  it("finds nothing tracked outside a Git repository", async () => {
    expect(await findTrackedStateRoots(failingHead(128, "fatal: not a git repository (or any of the parent directories): .git")))
      .toEqual([]);
  });

  it("throws any other Git failure rather than reading it as a tree that tracks nothing", async () => {
    const dubious = "fatal: detected dubious ownership in repository at '/shared'";
    await expect(findTrackedStateRoots(failingHead(128, dubious))).rejects.toThrow(/dubious ownership/u);
  });

  it("throws when the tree listing fails", async () => {
    const exec: GitExec = async (command, args) => {
      if (args[0] === "rev-parse") return { stdout: "4b825dc642cb6eb9a060e54bf8d69288fbee4904\n", stderr: "" };
      throw makeGitProcessError({ command, args, exitCode: 128, stderr: "fatal: not a tree object" });
    };
    await expect(findTrackedStateRoots(exec)).rejects.toThrow(/not a tree object/u);
  });
});

it("returns the tracked-state refusal for each item and no results for empty batches", async () => {
  const refusal: TrackedStateRefusal = { code: "tracked-state", class: "recoverable", roots: ["tracked-state/"],
    condition: "The checkout still tracks state.", remedy: { text: "Migrate the tracked state." } };
  const store = refusingStore(refusal);
  const slugs = ["first", "second"].map(slug => SlugSchema.parse(slug));
  const references = slugs.map(name => RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name } }));
  const item = { status: "refused", refusal };
  expect(await store.readMany?.({ references })).toEqual([item, item]);
  expect(await store.lookupSlugs?.({ slugs })).toEqual([item, item]);
  expect(await store.openWork?.()).toEqual(item);
  expect(await store.pastRemovals?.({ lists: "all", ids: ["12345678"] })).toEqual(item);
  for (const reference of references) expect(await store.pastVersion?.({ reference, savedBy: new Date(0) })).toEqual(item);
  expect(await store.readMany?.({ references: [] })).toEqual([]);
  expect(await store.lookupSlugs?.({ slugs: [] })).toEqual([]);
});
