/** the lifted-limit launcher: the argument list it builds from a plan, and each plan it refuses before starting anything */
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { childExitCode, launch, scriptEnvironment, type JobCommand } from "../../../src/scripts/lifted-run-job.js";

const packageRoot = resolve(import.meta.dirname, "../../..");
const spine = "__tests__/e2e/publication-spine.e2e.test.ts";
const other = "__tests__/integration/store-ref-follow-copy-end.test.ts";
// full names hold a single quote and a non-ASCII arrow; the plan escapes only the pattern's own characters
const pattern = "^(?:attest → pre-publication → publish on 'the store' offers a review"
  + "|retains 'confirmed' history when ending a \\(read\\) successor)$";
const planned = ["--shard=1/1", "-t", pattern, spine, other];
const plan = {
  lift: { multiplier: 10, capMs: 3_600_000 },
  platforms: [
    { platform: "Windows", jobs: [
      { platform: "Windows", job: 1, files: [{ file: spine, names: [] }, { file: other, names: [] }], names: [],
        namePattern: pattern, testFullArguments: planned },
      { platform: "Windows", job: 2, files: [], names: [], namePattern: "^(?:x)$",
        testFullArguments: ["--shard=1/1", "-t", "^(?:x)$"] },
      { platform: "Windows", job: 3, files: [{ file: spine }], names: [], namePattern: "^(?:x)$",
        testFullArguments: ["--shard=1/1", "-t", "^(?:x)$"] },
    ] },
    { platform: "macOS", jobs: [] },
  ],
};

let directory: string;
let planPath: string;
let errors: string[];

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "lifted-run-job-"));
  planPath = join(directory, "lifted-run-plan.json");
  writeFileSync(planPath, JSON.stringify(plan));
  errors = [];
  vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
    errors.push(String(chunk));
    return true;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(directory, { recursive: true, force: true });
});

async function launched(args: readonly string[], exitCode = 0): Promise<{ code: number; started: JobCommand[] }> {
  const started: JobCommand[] = [];
  const code = await launch(args, command => {
    started.push(command);
    return Promise.resolve(exitCode);
  });
  return { code, started };
}

describe("lifted-limit launcher", () => {
  it("starts test:full's tier script with the job's planned arguments and the run flags as one argument list", async () => {
    const { code, started } = await launched([planPath, "Windows", "1"], 7);
    expect(code).toBe(7);
    expect(started).toEqual([{
      command: process.execPath,
      cwd: packageRoot,
      args: ["--import", "tsx", "src/scripts/run-local-test-tier.ts", "full", "--shard=1/1", "-t", pattern, spine, other,
        "--includeTaskLocation", "--reporter=default", "--reporter=json", "--outputFile=full-portability-report.json"],
      env: scriptEnvironment(process.env, packageRoot),
    }]);
    const passed = started[0]?.args[6];
    expect(passed).toBe(pattern);
    expect(passed).toContain("attest → pre-publication");
    expect(passed).toContain("retains 'confirmed' history");
    expect(errors).toEqual([]);
  });

  it("lists the same selection through vitest list and runs none of it", async () => {
    const { code, started } = await launched(["--list", planPath, "Windows", "1"]);
    expect(code).toBe(0);
    const [cli, ...rest] = started[0]?.args ?? [];
    expect(started[0]).toMatchObject({ command: process.execPath, cwd: packageRoot });
    expect(cli).toMatch(/[\\/]vitest[\\/]vitest\.mjs$/u);
    expect(existsSync(cli ?? "")).toBe(true);
    expect(rest).toEqual(["list", ...planned]);
  });

  it.each([
    ["no arguments", () => [], "Usage: node --import tsx src/scripts/lifted-run-job.ts [--list]"],
    ["a list with no job", () => ["--list", planPath, "Windows"], "Usage:"],
    ["an extra argument", () => [planPath, "Windows", "1", "2"], "Usage:"],
    ["a missing plan file", () => [join(directory, "absent.json"), "Windows", "1"],
      "absent.json. Pass the lifted-limit plan the commit carries, lifted-run-plan.json."],
    ["a plan file that is not JSON", () => [writePlan("{"), "Windows", "1"], "is not JSON"],
    ["a file that is not a plan", () => [writePlan("{}"), "Windows", "1"], "is not a lifted-limit plan"],
    ["an unknown platform", () => [planPath, "Linux", "1"], "The plan names no platform Linux. It names: Windows, macOS."],
    ["an unknown job", () => [planPath, "Windows", "4"], "The plan has no Windows job 4. Its Windows jobs: 1, 2, 3."],
    ["a job that is not a number", () => [planPath, "Windows", "01"], "The plan has no Windows job 01."],
    ["a platform with no jobs", () => [planPath, "macOS", "1"], "The plan has no macOS job 1. Its macOS jobs: none."],
    ["a job with no files", () => [planPath, "Windows", "2"], "Windows job 2 names no files."],
    ["a job whose arguments leave out its files", () => [planPath, "Windows", "3"],
      `Windows job 3's arguments leave out its files ${spine}.`],
  ])("refuses %s before starting anything", async (_, args, message) => {
    const { code, started } = await launched(args());
    expect(code).toBe(1);
    expect(started).toEqual([]);
    expect(errors.join("")).toContain(message);
  });

  it("exits with the child's code, or 1 when a signal ended it", () => {
    expect(childExitCode(0)).toBe(0);
    expect(childExitCode(3)).toBe(3);
    expect(childExitCode(null)).toBe(1);
  });
});

describe("the job's environment", () => {
  const root = resolve("/work/repo/packages/arc-framework");

  it("puts each node_modules/.bin from the package root up ahead of PATH, as npm run does for test:full", () => {
    const env = scriptEnvironment({ PATH: "existing", OTHER: "kept" }, root);
    const entries = env.PATH?.split(delimiter) ?? [];
    expect(entries.slice(0, 3)).toEqual([root, dirname(root), dirname(dirname(root))]
      .map(directory => join(directory, "node_modules", ".bin")));
    expect(entries.at(-1)).toBe("existing");
    expect(env.OTHER).toBe("kept");
  });

  it("keeps PATH's own name, so Windows' Path gains no second variable", () => {
    const env = scriptEnvironment({ Path: "existing" }, root);
    expect(Object.keys(env)).toEqual(["Path"]);
    expect(env.Path?.startsWith(join(root, "node_modules", ".bin") + delimiter)).toBe(true);
    expect(env.Path?.endsWith(`${delimiter}existing`)).toBe(true);
  });

  it("starts with only the bin directories when there is no PATH", () => {
    const env = scriptEnvironment({}, root);
    expect(env.PATH?.split(delimiter)[0]).toBe(join(root, "node_modules", ".bin"));
    expect(env.PATH?.endsWith(delimiter)).toBe(false);
  });
});

function writePlan(text: string): string {
  const path = join(directory, "other-plan.json");
  writeFileSync(path, text);
  return path;
}
