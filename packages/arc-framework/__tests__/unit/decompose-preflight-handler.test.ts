import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockIntro = vi.fn();
const mockLogError = vi.fn();
vi.mock("@clack/prompts", () => ({
  intro: (...args: unknown[]) => mockIntro(...args),
  log: { error: (...args: unknown[]) => mockLogError(...args) },
}));

const mockResolveArcRoot = vi.fn();
vi.mock("../../src/lib/paths.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../src/lib/paths.js")>(),
  resolveArcRoot: (...args: unknown[]) => mockResolveArcRoot(...args),
}));

const { handleDecompose } = await import("../../src/handlers/decompose.js");

let stdout = "";
let stderr = "";
let stdoutSpy: ReturnType<typeof vi.spyOn>;
let stderrSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.resetAllMocks();
  process.exitCode = undefined;
  stdout = "";
  stderr = "";
  stdoutSpy = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    stdout += String(chunk);
    return true;
  });
  stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
    stderr += String(chunk);
    return true;
  });
  mockResolveArcRoot.mockReturnValue("/repo");
});

afterEach(() => {
  stdoutSpy.mockRestore();
  stderrSpy.mockRestore();
  process.exitCode = undefined;
});

describe("handleDecompose preflight mode", () => {
  it("refuses an invocation without preflight authority before emitting machine output", async () => {
    await handleDecompose("origin", {});

    expect(stdout).toBe("");
    expect(stderr).toBe("");
    expect(mockLogError).toHaveBeenCalledWith(expect.stringContaining("preflight"));
    expect(process.exitCode).toBe(1);
  });

  it("keeps a project-root refusal outside the selected-mode envelope", async () => {
    mockResolveArcRoot.mockReturnValue(null);

    await handleDecompose("origin", { preflight: true });

    expect(stdout).toBe("");
    expect(stderr).toContain("Not inside an ARC project");
    expect(process.exitCode).toBe(1);
    expect(mockIntro).not.toHaveBeenCalled();
  });
});
