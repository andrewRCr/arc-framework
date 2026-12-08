/**
 * Unit tests for user handlers.
 */

import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";

// --- Mocks ---

const mockIntro = vi.fn();
const mockOutro = vi.fn();
const mockLog = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const mockNote = vi.fn();
const mockSpinnerInstance = { start: vi.fn(), stop: vi.fn() };

vi.mock("@clack/prompts", () => ({
  intro: (...args: unknown[]) => mockIntro(...args),
  outro: (...args: unknown[]) => mockOutro(...args),
  log: mockLog,
  note: (...args: unknown[]) => mockNote(...args),
  spinner: () => mockSpinnerInstance,
}));

const mockRunUserSave = vi.fn();
const mockRunUserAdd = vi.fn();
const mockBuildSaveSummary: Mock<(result: unknown) => string> = vi.fn(() => "");

vi.mock("../../src/commands/user.js", () => ({
  runUserSave: (...args: unknown[]) => mockRunUserSave(...args),
  runUserAdd: (...args: unknown[]) => mockRunUserAdd(...args),
  buildSaveSummary: (result: unknown) => mockBuildSaveSummary(result),
}));

const mockResolveUserIdentity = vi.fn();

// Mock runWithSpinner to just call the fn directly (skip spinner ceremony)
const mockRunWithSpinner = vi.fn(
  async (
    output: unknown,
    label: string,
    fn: () => Promise<unknown>,
    done: string,
  ) => { void output; void label; void done; return fn(); },
);

vi.mock("../../src/handlers/shared.js", () => ({
  resolveUserIdentity: (...args: unknown[]) => mockResolveUserIdentity(...args),
  runWithSpinner: (...args: unknown[]) =>
    mockRunWithSpinner(
      ...(args as [unknown, string, () => Promise<unknown>, string]),
    ),
  isHandledError: () => false,
  requireArcProjectRoot: () => process.cwd(),
}));

const mockGitExec = vi.fn();
vi.mock("../../src/lib/io-context.js", () => ({
  createGitExec: () => mockGitExec,
  createUserIOContext: () => ({}),
}));

vi.mock("../../src/lib/paths.js", () => ({
  getInternalTemplatePath: () => "/templates",
}));

vi.mock("../../src/lib/git/index.js", () => ({
  slugifyIdentity: (s: string) => s.toLowerCase(),
}));

const { handleUserAdd } = await import("../../src/handlers/user.js");

/**
 * Re-establish construction-time defaults after `vi.resetAllMocks()`.
 * `vi.resetAllMocks()` clears implementations as well as call history.
 */
function resetMockDefaults() {
  mockRunWithSpinner.mockImplementation(
    async (
      output: unknown,
      label: string,
      fn: () => Promise<unknown>,
      done: string,
    ) => { void output; void label; void done; return fn(); },
  );
  mockBuildSaveSummary.mockReturnValue("");
}

describe("handleUserAdd", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    resetMockDefaults();
    process.exitCode = undefined;
  });

  afterEach(() => {
    process.exitCode = undefined;
  });

  it("sets a failing exit code for an invalid identity", async () => {
    await handleUserAdd("!!!");

    expect(mockRunUserAdd).not.toHaveBeenCalled();
    expect(mockLog.error).toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
  });
});
