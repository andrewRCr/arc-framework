/** Decomposition dispatch with the in-repo store selected. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { handleDecompose } from "../../../src/handlers/decompose.js";
import { runStoreDecomposeCommand } from "../../../src/handlers/decompose-store.js";
import { useInRepoStoreForEach } from "../../helpers/in-repo-store-override.js";

const { root } = vi.hoisted(() => ({ root: vi.fn() }));
vi.mock("../../../src/lib/paths.js", async original => ({
  ...await original<typeof import("../../../src/lib/paths.js")>(), resolveArcRoot: root,
}));
vi.mock("../../../src/handlers/decompose-store.js", () => ({ runStoreDecomposeCommand: vi.fn() }));

useInRepoStoreForEach();
let previousExitCode: typeof process.exitCode;
beforeEach(() => {
  vi.resetAllMocks();
  root.mockReturnValue("/repo");
  previousExitCode = process.exitCode;
  process.exitCode = undefined;
});
afterEach(() => { vi.restoreAllMocks(); process.exitCode = previousExitCode; });

it("dispatches a validated request to store decomposition with in-repo state", async () => {
  const stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  vi.mocked(runStoreDecomposeCommand).mockResolvedValue({ status: "ok", result: { kind: "preview" } });

  await handleDecompose(" origin ", { finish: true });

  expect(runStoreDecomposeCommand).toHaveBeenCalledExactlyOnceWith(
    { origin: "origin", finish: true },
    expect.objectContaining({ cwd: "/repo", store: expect.objectContaining({ capabilities: { stateOffBranch: false } }) }),
  );
  expect(stdout).toHaveBeenCalledExactlyOnceWith('{"kind":"preview"}\n');
  expect(stderr).not.toHaveBeenCalled();
  expect(process.exitCode).toBeUndefined();
});
