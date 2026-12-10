import { constants } from "node:fs";
import { cp } from "node:fs/promises";
import { expect, it, vi } from "vitest";

import { nodeCopyWorktreeDirectory } from "../../src/lib/git/linked-worktree-setup.js";
import { nodeCopyFileIfAbsent } from "../../src/lib/git/worktree-include.js";

vi.mock("node:fs/promises", async (original) => ({
  ...await original<typeof import("node:fs/promises")>(),
  cp: vi.fn(async () => undefined),
}));

it("requests a copy-on-write clone for worktree include files", async () => {
  await nodeCopyFileIfAbsent("primary/.env", "linked/.env");

  expect(cp).toHaveBeenCalledWith("primary/.env", "linked/.env", {
    force: false,
    errorOnExist: false,
    verbatimSymlinks: true,
    mode: constants.COPYFILE_FICLONE,
  });
});

it("requests a copy-on-write clone for registered harness directories", async () => {
  await nodeCopyWorktreeDirectory("primary/.codex", "linked/.codex");

  expect(cp).toHaveBeenCalledWith("primary/.codex", "linked/.codex", {
    recursive: true,
    force: true,
    verbatimSymlinks: true,
    mode: constants.COPYFILE_FICLONE,
  });
});
