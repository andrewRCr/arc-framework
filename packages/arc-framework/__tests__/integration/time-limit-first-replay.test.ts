import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { sanitizeGitRepositoryEnvironment } from "../../src/lib/git/repository-environment.mjs";
import { deriveAndWrite, type DerivationPorts } from "../../src/lib/time-limit-derivation/derive.js";
import type { DerivationPort } from "../../src/lib/time-limit-derivation/github.js";
import { replayDerivation } from "../../src/lib/time-limit-derivation/replay.js";
import { gitSourceChanges } from "../../src/lib/time-limit-derivation/source-changes.js";
import { gitSourceTree, packageSourceFiles } from "../../src/lib/time-limit-derivation/source-tree.js";
import { readTableFile, TABLE_FILE, writeTableFile, type DerivationTableFile } from "../../src/lib/time-limit-derivation/table-file.js";
import { packageSourcePort } from "../../src/lib/time-limit-derivation/test-sources.js";
import { runTimeLimitDerivation, type DerivationCommand } from "../../src/scripts/time-limit-derivation.js";
import { cleanupTempDir, commitAll, createTempRepo } from "../helpers/integration.js";
import { LINUX_REPORT, runReport } from "../helpers/time-limit-runs.js";
import { expectedListingLines, readListingLines } from "../helpers/time-limit-listings.js";
import { timeLimit } from "../helpers/time-limit.js";

const testFile = "__tests__/unit/cases.test.ts";
const windows = "full-portability-report-Windows-1-1";
const windowsDigest = `sha256:${"a".repeat(64)}`;
const otherDigest = `sha256:${"b".repeat(64)}`;
const interim: DerivationTableFile = {
  classes: { small: 1000, unused: 500 },
  factors: { linux: 1, win32: 1, darwin: 1 },
  hookClass: null,
  settings: { linuxFloorMs: 100, percentile: 1, margin: 1.2, classRatio: 2, ceilingShare: 0.002, nights: 1,
    nearLimitShare: 0.9, rederivationDays: 30, successNights: 3 },
  wrappers: [], floors: [], reviewedInputs: [],
  derivation: { sourceRevision: null, locatingRunId: null, outputDigest: null, runs: [] },
};

function hosting(head: string): DerivationPort {
  const run = (event: string): ReturnType<DerivationPort["run"]> => ({
    path: ".github/workflows/full-portability.yml", head_branch: "main", head_sha: head,
    event, status: "completed", run_attempt: 1,
  });
  return {
    nightlies: () => [{ id: "90", ...run("schedule") }],
    run: () => run("workflow_dispatch"),
    artifacts: id => (id === "110" ? [windows] : [LINUX_REPORT, windows])
      .map(name => ({ name, expired: false, digest: name === windows ? windowsDigest : otherDigest })),
    download: (_, archives) => new Map(archives.map(({ name }) => [name, { report: runReport({ [testFile]: [
      { fullName: "nested", duration: name === windows ? 1000 : 500, location: { line: 5, column: 1 } },
      { fullName: "inherited", duration: name === windows ? 3800 : 1900, location: { line: 6, column: 1 } },
    ] }) }])),
  };
}

it("replays the committed first write from its table and refuses a changed archive digest", async () => {
  const repo = await createTempRepo("arc-time-limit-first-replay-");
  try {
    const checkout = join(repo, "packages", "arc-framework");
    const git = (...args: string[]): string =>
      execFileSync("git", args, { cwd: repo, encoding: "utf8", env: sanitizeGitRepositoryEnvironment(process.env) });
    const put = (path: string, text: string): void => {
      const file = join(checkout, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
    };
    const config = "vitest.config.ts";
    git("config", "core.autocrlf", "false");
    put(TABLE_FILE, writeTableFile(interim));
    put("portability-known-failures.json", '{"entries":[]}\n');
    put("__tests__/helpers/time-limit.ts", "export function timeLimit(name: string): number { return 1000; }\n");
    put("__tests__/helpers/call-limit.ts", "export const WINDOWS_NESTED_RUN_FACTOR = 3;\n"
      + "export function nestedRunLimit(limit: number): number { return limit * WINDOWS_NESTED_RUN_FACTOR; }\n");
    put(config, 'import { timeLimit } from "./__tests__/helpers/time-limit.js";\n'
      + 'export default { test: { projects: [{ test: { name: "unit", include: ["__tests__/unit/*.test.ts"],\n'
      + '  testTimeout: timeLimit("small"), hookTimeout: timeLimit("small") } }] } };\n');
    put(testFile, 'import { beforeAll, it } from "vitest";\n'
      + 'import { timeLimit } from "../helpers/time-limit.js";\n'
      + 'import { nestedRunLimit } from "../helpers/call-limit.js";\n'
      + 'beforeAll(() => {});\nit("nested", () => {}, nestedRunLimit(timeLimit("small")));\n'
      + 'it("inherited", () => {});\n');
    await commitAll(repo, "Interim source and table");
    const sourceRevision = git("rev-parse", "HEAD").trim();
    const files = packageSourceFiles(checkout);
    const ports: DerivationPorts = { files, runs: hosting(sourceRevision), source: packageSourcePort(checkout),
      tree: gitSourceTree(checkout), changes: gitSourceChanges(checkout), defaultExclude: [] };
    const run = (args: readonly string[], mode: Partial<DerivationCommand>): { exit: number; stdout: string; stderr: string } => {
      let stdout = "";
      let stderr = "";
      const exit = runTimeLimitDerivation(args, {
        read: () => { throw new Error("Unexpected window read"); },
        write: () => { throw new Error("Unexpected write"); },
        lists: () => { throw new Error("Unexpected lists"); },
        replay: () => { throw new Error("Unexpected replay"); },
        stdout: text => { stdout += text; },
        stderr: text => { stderr += text; },
        ...mode,
      });
      return { exit, stdout, stderr };
    };
    const written = run(["--write", "--first", "--lifted", "110", "--lift-cap", "6000"], {
      write: options => deriveAndWrite(options, ports),
    });
    expect(written).toMatchObject({ exit: 0, stderr: "" });
    expect(readListingLines(written.stdout)[0]).toEqual({
      category: "what could come down", status: "listed", items: [
        { kind: "factor-withheld", platform: "win32", from: 2, fitted: 2, reason: "fit-not-lower" },
        { kind: "declaration", id: `${testFile}:5:39`, from: "derived2000ms", to: "derived1000ms",
          reference: { kind: "call", file: testFile, cases: ["nested"] } },
        { kind: "factor-withheld", platform: "darwin", from: 1, reason: "no-measured-ratio" },
        { kind: "factor-withheld", platform: "linux", from: 1, reason: "fixed-linux-factor" },
      ],
    });
    const result = readTableFile(readFileSync(join(checkout, TABLE_FILE), "utf8"));
    // 3000 ms nested on Windows fits 2 × 2000. the 6000 ms capped setup fits 2 × 4000.
    expect(files.read(testFile)).toContain('it("nested", () => {}, timeLimit("derived2000ms"));');
    expect(files.read(testFile)).toContain('it("inherited", () => {}, timeLimit("derived4000ms"));');
    expect(result).toMatchObject({ classes: { derived1000ms: 1000, derived2000ms: 2000, derived4000ms: 4000 },
      factors: { linux: 1, win32: 2, darwin: 1 }, hookClass: { className: "derived4000ms", revision: sourceRevision },
      derivation: { sourceRevision, locatingRunId: "90", runs: [{ id: "90" }, { id: "110", liftCapMs: 6000 }],
        outputDigest: expect.stringMatching(/^sha256:[0-9a-f]{64}$/u) },
    });
    await commitAll(repo, "First derivation");
    const committed = readTableFile(git("show", `HEAD:packages/arc-framework/${TABLE_FILE}`));
    git("checkout", "--detach", sourceRevision);
    const unexpected = (): never => { throw new Error("Replay attempted a write or selected a new run"); };
    const replay = { ...ports, files: { ...files, write: unexpected },
      runs: { ...ports.runs, nightlies: unexpected, run: unexpected } };

    expect.soft(run(["--replay", "record.json"], { replay: () => replayDerivation(committed, replay) })).toEqual({
      exit: 0, stdout: written.stdout, stderr: `Replay matches ${result.derivation.outputDigest}.\n`,
    });
    const changed = { ...committed, derivation: { ...committed.derivation, runs: committed.derivation.runs.map(run =>
      run.id === "110" ? { ...run, archives: [{ name: windows, digest: otherDigest }] } : run) } };
    const refused = run(["--replay", "record.json"], { replay: () => replayDerivation(changed, replay) });
    expect(refused).toMatchObject({ exit: 1,
      stderr: `Run 110 report archive ${windows} has a different digest. Expected ${otherDigest}, listed ${windowsDigest}.\n` });
    expect(readListingLines(refused.stdout)).toEqual(expectedListingLines({ defaultStatus: "unavailable" }));
    expect(git("status", "--porcelain=v1")).toBe("");
  } finally {
    cleanupTempDir(repo);
  }
}, timeLimit("derived65685ms"));
