/** Status in real linked checkouts lists an aside copy only once it may hold an edit. */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { createFanOutFixture } from "../../../helpers/store/projection/fan-out-fixture.js";
import { success } from "../../../helpers/store/suite-tools.js";
import { endProjection } from "../../../../src/lib/store/projection/engine.js";
import type { ProjectionIndex } from "../../../../src/lib/store/projection/index-schema.js";
import { withProjectionLock } from "../../../../src/lib/store/projection/lock.js";
import { beginProjectionCommand } from "../../../../src/lib/store/projection/process-state.js";
import { renderStampedFile } from "../../../../src/lib/store/projection/stamp.js";
import { readProjectionStatus } from "../../../../src/lib/store/projection/status.js";

const directories: string[] = [];
beforeEach(() => { beginProjectionCommand(); });
afterEach(async () => { beginProjectionCommand(); await removeGitBackedDirs(directories.splice(0)); });

function recordedCopy(index: ProjectionIndex, path: string): string {
  const entry = index.entries[path];
  if (entry?.kind !== "record" || entry.copies[0] === undefined) throw new Error(`No aside copy recorded for ${path}`);
  return entry.copies[0].name;
}

async function refreshedCheckouts() {
  const fixture = await createFanOutFixture(directories);
  const { h, store } = fixture;
  const current = await h.stored();
  success(await store.write({ action: "put", reference: current.reference, expected: current.version,
    content: "Another checkout's write.\n", provenance: { verb: "save", lifecycleAction: "save" } }));
  const status = (root: { checkout: string; location: typeof h.location }) =>
    readProjectionStatus({ store: h.store, checkout: root.checkout, location: root.location });
  return { ...fixture, status };
}

it("lists no unedited copy in either checkout while the command that refreshed them runs", async () => {
  const { h, sibling, siblingPath, disk, status } = await refreshedCheckouts();
  const own = recordedCopy(await h.disk(), h.path), other = recordedCopy(await disk(), siblingPath);
  await expect(readFile(join(h.checkout, own), "utf8")).resolves.not.toContain("Another checkout's write.");
  await expect(readFile(join(sibling.checkout, other), "utf8")).resolves.not.toContain("Another checkout's write.");
  expect(await status(h)).toEqual({ kind: "ready", files: [], copies: [] });
  expect(await status(sibling)).toEqual({ kind: "ready", files: [], copies: [] });
});

it("lists a copy that outlives its command in a locked checkout only once a late save reaches it", async () => {
  const { input, sibling, siblingPath, disk, status } = await refreshedCheckouts();
  await withProjectionLock(sibling.location, () => endProjection(input));
  const copy = recordedCopy(await disk(), siblingPath);
  expect(await status(sibling)).toEqual({ kind: "ready", files: [], copies: [] });
  await writeFile(join(sibling.checkout, copy), renderStampedFile({ content: "A late save.\n", stamp: "a".repeat(40) }));
  expect(await status(sibling)).toMatchObject({ copies: [{ path: siblingPath, copy, withheld: false }] });
});
