/**
 * Unit tests for user handlers.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// --- Mocks ---

const mockIntro = vi.fn();
const mockOutro = vi.fn();
const mockLog = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const mockSpinnerInstance = { start: vi.fn(), stop: vi.fn() };

vi.mock("@clack/prompts", () => ({
  intro: (...args: unknown[]) => mockIntro(...args),
  outro: (...args: unknown[]) => mockOutro(...args),
  log: mockLog,
  spinner: () => mockSpinnerInstance,
}));

const mockRunUserAdd = vi.fn();

vi.mock("../../src/commands/user.js", () => ({
  runUserAdd: (...args: unknown[]) => mockRunUserAdd(...args),
}));

vi.mock("../../src/handlers/shared.js", () => ({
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

describe("handleUserAdd", () => {
  beforeEach(() => {
    vi.resetAllMocks();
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
