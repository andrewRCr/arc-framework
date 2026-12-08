/**
 * Unit tests for user handlers.
 */

import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";

import { UserFacingError } from "../../src/lib/errors.js";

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
const mockRunUserStatus = vi.fn();
const mockRunUserSessionInitStatus = vi.fn();
const mockBuildSaveSummary: Mock<(result: unknown) => string> = vi.fn(() => "");
const mockBuildUserStatusSummary = vi.fn((result: { summary?: string }) => result.summary ?? "");
const mockBuildUserSessionInitStatusSummary = vi.fn((result: { summary?: string }) => result.summary ?? "");

vi.mock("../../src/commands/user.js", () => ({
  runUserSave: (...args: unknown[]) => mockRunUserSave(...args),
  runUserAdd: (...args: unknown[]) => mockRunUserAdd(...args),
  runUserStatus: (...args: unknown[]) => mockRunUserStatus(...args),
  runUserSessionInitStatus: (...args: unknown[]) => mockRunUserSessionInitStatus(...args),
  buildSaveSummary: (result: unknown) => mockBuildSaveSummary(result),
  buildUserSessionInitStatusSummary: (result: { summary?: string }) => mockBuildUserSessionInitStatusSummary(result),
  buildUserStatusSummary: (result: { summary?: string }) => mockBuildUserStatusSummary(result),
}));

const mockResolveUserIdentity = vi.fn();
const mockReadConfigSettings = vi.fn();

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
  ARC_PROJECT_ROOT_ERROR: "Not inside an ARC project (no .arc/ directory found walking up from cwd).",
}));

vi.mock("../../src/lib/config/status-reader.js", () => ({
  readConfigSettings: (...args: unknown[]) => mockReadConfigSettings(...args),
}));

const mockGitExec = vi.fn();
vi.mock("../../src/lib/io-context.js", () => ({
  createGitExec: () => mockGitExec,
  createUserIOContext: () => ({}),
}));

const mockResolveArcRoot = vi.fn();

vi.mock("../../src/lib/paths.js", () => ({
  getInternalTemplatePath: () => "/templates",
  resolveArcRoot: (startDir?: string) => mockResolveArcRoot(startDir),
}));

vi.mock("../../src/lib/git/index.js", () => ({
  slugifyIdentity: (s: string) => s.toLowerCase(),
}));

const {
  handleUserAdd, handleUserStatus,
} = await import("../../src/handlers/user.js");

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
  mockBuildUserStatusSummary.mockImplementation((result: { summary?: string }) => result.summary ?? "");
  mockBuildUserSessionInitStatusSummary.mockImplementation((result: { summary?: string }) => result.summary ?? "");
  mockReadConfigSettings.mockResolvedValue({
    settings: {
      "branch.base": "main",
      "branch.protection": "partial",
      "commit.format": "conventional",
      "commit.context_footer": "required",
      "commit.custom_pattern": "",
      "commit.context_pattern": "",
      "merge.strategy": "merge",
      "platform.type": "github",
      "review.frontline_sources": "[]",
      "pm.mode": "none",
      "team.mode": "false",
      "session.remote_sync": "enabled",
      "user.notes_push": "on-sync",
    },
    defaultsApplied: [],
    errors: [],
  });
  mockResolveArcRoot.mockReturnValue(process.cwd());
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

describe("handleUserStatus", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    resetMockDefaults();
    mockResolveUserIdentity.mockResolvedValue("andrew");
    process.exitCode = undefined;
  });

  it("renders the status summary from the command layer", async () => {
    mockRunUserStatus.mockResolvedValue({
      summary: "andrew: remote note ahead",
    });

    await handleUserStatus({});

    expect(mockRunUserStatus).toHaveBeenCalledWith(
      expect.objectContaining({ cwd: process.cwd(), identity: "andrew", offline: undefined, all: undefined }),
    );
    expect(mockNote).toHaveBeenCalledWith("andrew: remote note ahead", "Status");
    expect(mockOutro).toHaveBeenCalledWith("Done.");
  });

  it("passes offline and all flags through to the status command", async () => {
    mockRunUserStatus.mockResolvedValue({
      summary: "andrew: in sync (offline)",
    });

    await handleUserStatus({ offline: true, all: true });

    expect(mockRunUserStatus).toHaveBeenCalledWith(
      expect.objectContaining({ offline: true, all: true }),
    );
  });

  it("uses the session-init probe surface when requested", async () => {
    mockRunUserSessionInitStatus.mockResolvedValue({
      summary: "andrew: session-init remote notes ahead",
    });

    await handleUserStatus({ sessionInit: true });

    expect(mockRunUserSessionInitStatus).toHaveBeenCalledWith(
      expect.objectContaining({ cwd: process.cwd(), identity: "andrew", remoteSyncEnabled: true }),
    );
    expect(mockRunUserStatus).not.toHaveBeenCalled();
    expect(mockNote).toHaveBeenCalledWith("andrew: session-init remote notes ahead", "Session Init");
  });
});

describe("handleUserStatus --json retrofit", () => {
  const originalWrite = process.stdout.write.bind(process.stdout);
  let writes: string[];

  beforeEach(() => {
    vi.resetAllMocks();
    resetMockDefaults();
    mockResolveUserIdentity.mockResolvedValue("andrew");
    process.exitCode = undefined;
    writes = [];
    process.stdout.write = ((chunk: string | Uint8Array): boolean => {
      writes.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString());
      return true;
    }) as typeof process.stdout.write;
  });

  afterEach(() => {
    process.stdout.write = originalWrite;
  });

  it("writes the full status result as JSON to stdout and skips Clack ceremony", async () => {
    const result = {
      identity: "andrew",
      headline: "git note up to date",
      remoteStatus: "in sync",
      diskStatus: "current",
      summary: "andrew: git note up to date",
      actionHint: null,
      detailLines: [],
      remoteChecked: true,
      refState: "same",
      diskState: "same",
      savedCommit: "abc1234",
      savedFromAncestor: false,
      ancestorDistance: 0,
      savedAtRelative: null,
      unsavedDirection: null,
      backupFiles: [],
      remoteIdentities: [],
    };
    mockRunUserStatus.mockResolvedValue(result);

    await handleUserStatus({ json: true });

    expect(mockIntro).not.toHaveBeenCalled();
    expect(mockOutro).not.toHaveBeenCalled();
    expect(mockNote).not.toHaveBeenCalled();

    const out = writes.join("");
    const parsed = JSON.parse(out.trim()) as typeof result;
    expect(parsed).toEqual(result);
  });

  it("writes the session-init result as JSON when --json and --session-init are combined", async () => {
    const result = {
      identity: "andrew",
      state: "clean",
      summary: "andrew: session-init remote state clean",
      detailLines: ["Remote notes match local notes."],
      actionHint: null,
      shouldPromptToPull: false,
    };
    mockRunUserSessionInitStatus.mockResolvedValue(result);

    await handleUserStatus({ json: true, sessionInit: true });

    expect(mockNote).not.toHaveBeenCalled();
    expect(mockRunUserStatus).not.toHaveBeenCalled();

    const out = writes.join("");
    const parsed = JSON.parse(out.trim()) as typeof result;
    expect(parsed).toEqual(result);
  });

  it("passes offline and all flags through alongside --json", async () => {
    mockRunUserStatus.mockResolvedValue({ identity: "andrew", summary: "" });

    await handleUserStatus({ json: true, offline: true, all: true });

    expect(mockRunUserStatus).toHaveBeenCalledWith(
      expect.objectContaining({ offline: true, all: true }),
    );
  });

  it("emits a JSON error envelope and skips Clack when identity is unresolvable under --json", async () => {
    mockResolveUserIdentity.mockRejectedValue(new UserFacingError({
      code: "IDENTITY_MISSING",
      whatHappened: "No identity configured.",
      why: "User commands require arc.identity to be set in git config.",
      whatToDo: "Run 'arc init' first.",
    }));

    await handleUserStatus({ json: true });

    expect(mockIntro).not.toHaveBeenCalled();
    expect(mockOutro).not.toHaveBeenCalled();
    expect(mockNote).not.toHaveBeenCalled();
    expect(mockLog.error).not.toHaveBeenCalled();
    expect(mockRunUserStatus).not.toHaveBeenCalled();

    const out = writes.join("");
    const parsed = JSON.parse(out.trim()) as { error: { code: string; message: string } };
    expect(parsed.error.code).toBe("IDENTITY_MISSING");
    expect(parsed.error.message).toBe("No identity configured.");
    expect(process.exitCode).toBe(1);
  });

  it("emits a JSON error envelope when the cwd is not inside an ARC project under --json", async () => {
    mockResolveArcRoot.mockReturnValue(null);

    await handleUserStatus({ json: true });

    expect(mockIntro).not.toHaveBeenCalled();
    expect(mockOutro).not.toHaveBeenCalled();
    expect(mockNote).not.toHaveBeenCalled();
    expect(mockLog.error).not.toHaveBeenCalled();
    expect(mockRunUserStatus).not.toHaveBeenCalled();

    const out = writes.join("");
    const parsed = JSON.parse(out.trim()) as { error: { code: string; message: string } };
    expect(parsed.error.code).toBe("NOT_IN_ARC_PROJECT");
    expect(parsed.error.message).toContain("Not inside an ARC project");
    expect(process.exitCode).toBe(1);
  });
});
