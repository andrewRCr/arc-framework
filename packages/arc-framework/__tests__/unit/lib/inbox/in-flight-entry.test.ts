/** what each kind of marker in the primary checkout says about the entry in flight */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";

import { resolveWorktreeMarkerPath, writeWorktreeMarker, type WorktreeMarker } from "../../../../src/lib/git/worktree-marker.js";
import { readPartialErrand, type PartialErrandRead } from "../../../../src/lib/inbox/in-flight-entry.js";
import { designUnitMarker, fullErrandMarker, partialErrandMarker } from "../../../helpers/primary-checkout-markers.js";
import { makeTempRoot } from "../../../helpers/temp-repo.js";

const DIGEST = `sha256:${"b".repeat(64)}`;

/** a folder Git's directory files show to be a primary checkout */
async function primaryCheckout(marker?: WorktreeMarker): Promise<string> {
  const root = await makeTempRoot("arc-in-flight-marker-");
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, ".git"));
  if (marker !== undefined) await writeWorktreeMarker(root, marker);
  return root;
}

function read(checkoutRoot: string): Promise<PartialErrandRead> {
  return readPartialErrand({ checkoutRoot, exec: async () => { throw new Error("Git was started"); } });
}

describe("the entry in flight, by marker", () => {
  it("names an open partial Errand that holds no entry", async () => {
    const root = await primaryCheckout(partialErrandMarker("refresh-fixtures"));
    expect(await read(root)).toEqual({ kind: "open", errand: "refresh-fixtures", entry: null });
  });

  it("gives the title of an entry recorded before entries had IDs", async () => {
    const root = await primaryCheckout(partialErrandMarker("refresh-fixtures", { originEntry: "Refresh: the fixtures", originEntrySourceDigest: DIGEST }));
    expect(await read(root)).toEqual({ kind: "open", errand: "refresh-fixtures", entry: { kind: "title", title: "Refresh: the fixtures" } });
  });

  it("gives a title that reads like an ID as a title when no version was recorded with it", async () => {
    const root = await primaryCheckout(partialErrandMarker("refresh-fixtures", { originEntry: "project:12345678", originEntrySourceDigest: DIGEST }));
    expect(await read(root)).toEqual({ kind: "open", errand: "refresh-fixtures", entry: { kind: "title", title: "project:12345678" } });
  });

  it("says nothing is held while a full Errand is open", async () => {
    expect(await read(await primaryCheckout(fullErrandMarker("refresh-fixtures")))).toEqual({ kind: "none" });
  });

  it("reports a damaged marker by its path", async () => {
    const root = await primaryCheckout(partialErrandMarker("refresh-fixtures"));
    const path = resolveWorktreeMarkerPath(root);
    await writeFile(path, "{");
    expect(await read(root)).toEqual({ kind: "unreadable", reason: `Cannot read the marker at ${path}: worktree marker contains malformed JSON` });
  });

  it("reports a marker the filesystem will not read", async () => {
    const root = await primaryCheckout();
    const path = resolveWorktreeMarkerPath(root);
    await mkdir(path, { recursive: true });
    expect(await read(root)).toEqual({ kind: "unreadable", reason: expect.stringContaining(`Cannot read the marker at ${path}: `) });
  });

  it("reports that the primary checkout is not found when neither Git's files nor Git can name it", async () => {
    const root = await primaryCheckout(partialErrandMarker("refresh-fixtures"));
    await rm(join(root, ".git"), { recursive: true });
    expect(await read(root)).toEqual({ kind: "unreadable", reason: expect.stringMatching(/^Cannot find the primary checkout from .*: Git was started/u) });
  });

  it("reads a primary checkout already identified by the caller without rediscovering worktrees", async () => {
    const root = await primaryCheckout(partialErrandMarker("refresh-fixtures"));
    await rm(join(root, ".git"), { recursive: true });
    const binding = { checkoutRoot: root, primary: true as const, exec: async () => { throw new Error("Git was started"); } };
    expect(await readPartialErrand(binding)).toEqual({ kind: "open", errand: "refresh-fixtures", entry: null });
  });

  it("says nothing is held where the primary checkout has no marker", async () => {
    expect(await read(await primaryCheckout())).toEqual({ kind: "none" });
  });

  it("says nothing is held while the primary checkout is a design unit's", async () => {
    expect(await read(await primaryCheckout(designUnitMarker("refresh-docs")))).toEqual({ kind: "none" });
  });
});
