/** Recovery observes the destination after the checkpoints that can delay its writes. */
import { afterEach, expect, it, vi } from "vitest";
import { retriedMoves } from "../../../../src/lib/store/projection/aside-moves.js";

const destination = vi.hoisted(() => ({ blocked: false, makeFolder: vi.fn(async () => null) }));
vi.mock("../../../../src/lib/store/projection/discovery-links.js", async original => ({
  ...await original<typeof import("../../../../src/lib/store/projection/discovery-links.js")>(),
  readProjectionLinkBoundary: async () => () => destination.blocked ? ".arc/active" : null,
}));
vi.mock("../../../../src/lib/store/projection/lay-folder.js", async original => ({
  ...await original<typeof import("../../../../src/lib/store/projection/lay-folder.js")>(),
  ensureLayFolder: destination.makeFolder,
}));

afterEach(() => {
  destination.blocked = false;
  destination.makeFolder.mockClear();
});

it.each([1, 2])("keeps the copy when the destination check fails at checkpoint %i", async blockedAt => {
  const link = vi.fn(async () => {});
  let called = 0;
  const moves = retriedMoves({ fs: { link }, checkpoint: async () => { destination.blocked = ++called >= blockedAt; } });
  const result = await moves.linkProjectionPath("saved-copy", "checkout", ".arc/active/current/notes-alpha.md");
  expect(result).toMatchObject({ kind: "blocked", remedy: { text: expect.stringContaining(".arc/active") } });
  expect(destination.makeFolder).toHaveBeenCalledTimes(blockedAt - 1);
  expect(link).not.toHaveBeenCalled();
});
