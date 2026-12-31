/** derive and replay through the command handler and a temporary package checkout */
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";
import { configDefaults } from "vitest/config";
import { sanitizeGitRepositoryEnvironment } from "../../src/lib/git/repository-environment.mjs";
import { deriveAndWrite, type DerivationPorts } from "../../src/lib/time-limit-derivation/derive.js";
import type { DerivationPort } from "../../src/lib/time-limit-derivation/github.js";
import { replayDerivation } from "../../src/lib/time-limit-derivation/replay.js";
import { gitSourceChanges } from "../../src/lib/time-limit-derivation/source-changes.js";
import { gitSourceTree, packageSourceFiles } from "../../src/lib/time-limit-derivation/source-tree.js";
import { type DerivationTableFile, readTableFile, TABLE_FILE } from "../../src/lib/time-limit-derivation/table-file.js";
import { packageSourcePort } from "../../src/lib/time-limit-derivation/test-sources.js";
import { runTimeLimitDerivation } from "../../src/scripts/time-limit-derivation.js";
import { cleanupTempDir, commitAll, createTempRepo } from "../helpers/integration.js";
import { LOCATION_FIXTURES, readLocationReport, type LocationReport } from "../helpers/time-limit-locations.js";
import { LINUX_REPORT } from "../helpers/time-limit-runs.js";
import { expectedListingLines, readListingLines } from "../helpers/time-limit-listings.js";
import { timeLimit } from "../helpers/time-limit.js";

const packageRoot = fileURLToPath(new URL("../../", import.meta.url));
const packagePath = "packages/arc-framework";
const casesPath = `${LOCATION_FIXTURES}/cases.test.ts`;
const protectedPath = `${LOCATION_FIXTURES}/protected.test.ts`;
const knownFailures = "portability-known-failures.json";
const windows = "full-portability-report-Windows-1-1";
const macOS = "full-portability-report-macOS-1-1";
const revisionReviewed = "a".repeat(40);
const digestOf = (digit: string): string => `sha256:${digit.repeat(64)}`;
const writeArgs = ["--write", "--run", "120", "--lifted", "130", "--locating-run", "120"];
const prior: DerivationTableFile = {
  classes: { interim5s: 5000, interim10s: 10_000, interim20s: 20_000, derived5767ms: 5767, derived12975ms: 12_975,
    derived19462ms: 19_462, derived29193ms: 29_193, derived43790ms: 43_790 },
  factors: { linux: 1, win32: 1, darwin: 1 },
  hookClass: { className: "interim10s", revision: revisionReviewed },
  settings: { linuxFloorMs: 500, percentile: 1, margin: 1.2, classRatio: 2, ceilingShare: 0.02, nights: 2,
    nearLimitShare: 0.9, rederivationDays: 30, successNights: 3 },
  wrappers: [{ wrapper: "registerNow", module: `${LOCATION_FIXTURES}/register.ts`, declaration: "REGISTERED_LIMIT",
    declarationModule: `${LOCATION_FIXTURES}/register.ts` }],
  floors: [{ reference: { kind: "binding", file: protectedPath, name: "INNER" }, platform: "linux",
    effectiveMs: 10_000, revision: revisionReviewed }],
  reviewedInputs: [{ kind: "pair", outer: { kind: "binding", file: protectedPath, name: "OUTER" },
    inner: { kind: "binding", file: protectedPath, name: "INNER" },
    platforms: ["linux", "win32", "darwin"], revision: revisionReviewed }],
  derivation: { sourceRevision: revisionReviewed, locatingRunId: null, runs: [], outputDigest: null },
};

const protectedSource = [
  'import { it } from "vitest";',
  'import { timeLimit } from "../../helpers/time-limit.js";',
  'const OUTER = timeLimit("interim20s");',
  'const INNER = timeLimit("interim10s");',
  'it("outer", () => {}, OUTER);',
  'it("inner", () => {}, INNER);',
  "",
].join("\n");

type Archive = readonly [name: string, digit: string, sameLineMs: number, arrayEachMs: number];
const hosted: Readonly<Record<string, readonly Archive[]>> = {
  "110": [[windows, "1", 104_000, 27_000], [LINUX_REPORT, "2", 44_000, 12_750]],
  "100": [[macOS, "3", 44_000, 13_500]],
  "120": [[macOS, "4", 42_000, 12_750], [windows, "5", 84_000, 24_000], [LINUX_REPORT, "6", 40_000, 12_000]],
  "130": [[LINUX_REPORT, "7", 52_000, 13_500]],
};

function report(fixtures: LocationReport, located: boolean, [, , sameLineMs, arrayEachMs]: Archive): string {
  const durations = new Map([["same-line call", sameLineMs], ["array each a", arrayEachMs]]);
  return JSON.stringify({ testResults: fixtures.testResults.filter(({ name }) => name.endsWith(`/${casesPath}`))
    .map(({ name, assertionResults }) => ({
      name, assertionResults: assertionResults.flatMap(({ fullName, location, status, failureMessages }) => {
        const duration = durations.get(fullName);
        return duration === undefined ? [] : [{ fullName, duration, status, failureMessages, ...located ? { location } : {} }];
      }),
    })) });
}

type ArchiveListing = ReturnType<DerivationPort["artifacts"]>[number];

function hosting(head: string, fixtures: LocationReport): DerivationPort {
  const run = (event: string): ReturnType<DerivationPort["run"]> => ({
    path: ".github/workflows/full-portability.yml", head_branch: "main", head_sha: head,
    event, status: "completed", run_attempt: 1,
  });
  function archives(id: string): readonly Archive[] {
    const available = hosted[id];
    if (available === undefined) throw new Error(`Unexpected run ${id}`);
    return available;
  }
  return {
    nightlies: () => ["110", "100"].map(id => ({ id, ...run("schedule") })),
    run: () => run("workflow_dispatch"),
    artifacts: id => archives(id).map(([name, digit]) => ({ name, expired: false, digest: digestOf(digit) })),
    download: (id, selected) => new Map(selected.map(({ name }) => {
      const entry = archives(id).find(([known]) => name === known);
      if (entry === undefined) throw new Error(`Unexpected archive ${name} in run ${id}`);
      return [name, { report: report(fixtures, id === "120", entry) }];
    })),
  };
}

let repo: string;
let checkout: string;
let sourceRevision: string;
let resultRevision: string;
let resultFile: string;
let fixtures: LocationReport;
let writeStdout: string;

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: repo, encoding: "utf8", env: sanitizeGitRepositoryEnvironment(process.env) });
}

function put(path: string, text: string): void {
  const file = join(checkout, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function run(args: readonly string[], runs: DerivationPort): { exit: number; stdout: string; stderr: string } {
  const ports: DerivationPorts = {
    runs, source: packageSourcePort(checkout), changes: gitSourceChanges(checkout), tree: gitSourceTree(checkout),
    files: packageSourceFiles(checkout), defaultExclude: configDefaults.exclude,
  };
  let stdout = "";
  let stderr = "";
  const exit = runTimeLimitDerivation(args, {
    read: () => { throw new Error("Unexpected window read"); },
    write: options => deriveAndWrite(options, ports),
    lists: () => { throw new Error("Unexpected lists"); },
    replay: file => replayDerivation(readTableFile(readFileSync(file, "utf8"), file), ports),
    stdout: text => { stdout += text; },
    stderr: text => { stderr += text; },
  });
  return { exit, stdout, stderr };
}

function replayPort(changeListing: DerivationPort["artifacts"] = hosting(sourceRevision, fixtures).artifacts): DerivationPort {
  const hostedRuns = hosting(sourceRevision, fixtures);
  const unexpectedWindow = (): never => { throw new Error("Replay tried to select a run window"); };
  return { ...hostedRuns, nightlies: unexpectedWindow, run: unexpectedWindow, artifacts: changeListing };
}

function snapshot(): unknown {
  const port = packageSourcePort(checkout);
  return { head: git("rev-parse", "HEAD"), status: git("status", "--porcelain=v1"),
    files: new Map(port.list(".").map(path => [path, port.read(path)])), result: readFileSync(resultFile, "utf8") };
}

beforeEach(async () => {
  repo = await createTempRepo("arc-time-limit-replay-");
  checkout = join(repo, packagePath);
  resultFile = join(repo, "recorded result.json");
  git("config", "core.autocrlf", "false");
  mkdirSync(join(checkout, "__tests__", "fixtures"), { recursive: true });
  cpSync(join(packageRoot, LOCATION_FIXTURES), join(checkout, LOCATION_FIXTURES), { recursive: true,
    filter: path => !path.split(/[\\/]/u).includes("node_modules") });
  for (const file of ["__tests__/helpers/time-limit.ts", "src/lib/test-cost/time-limit.ts"]) {
    mkdirSync(dirname(join(checkout, file)), { recursive: true });
    cpSync(join(packageRoot, file), join(checkout, file));
  }
  put(TABLE_FILE, JSON.stringify(prior, null, 2) + "\n");
  put(protectedPath, protectedSource);
  put(knownFailures, '{"entries":[]}\n');
  put("vitest.config.ts", [
    'import { timeLimit } from "./__tests__/helpers/time-limit.js";',
    `export default { test: { projects: [{ test: { name: "fixtures", include: ["${LOCATION_FIXTURES}/*.test.ts"],`,
    '  testTimeout: timeLimit("interim5s"), hookTimeout: timeLimit("interim10s") } }] } };', "",
  ].join("\n"));
  await commitAll(repo, "Prior tree");
  sourceRevision = git("rev-parse", "HEAD").trim();
  fixtures = await readLocationReport();
  const write = run(writeArgs, hosting(sourceRevision, fixtures));
  expect(write).toMatchObject({ exit: 0, stderr: "" });
  writeStdout = write.stdout;
  await commitAll(repo, "Recorded result");
  resultRevision = git("rev-parse", "HEAD").trim();
  writeFileSync(resultFile, git("show", `${resultRevision}:${packagePath}/${TABLE_FILE}`));
}, timeLimit("derived65685ms"));

afterEach(() => cleanupTempDir(repo));

function expectedRuns(headSha: string): DerivationTableFile["derivation"]["runs"] {
  const archive = (name: string, digit: string): { name: string; digest: string } => ({ name, digest: digestOf(digit) });
  return [
    { id: "110", attempt: 1, headSha, kind: "night", platforms: ["Windows", "Linux"],
      archives: [archive(LINUX_REPORT, "2"), archive(windows, "1")] },
    { id: "100", attempt: 1, headSha, kind: "night", platforms: ["macOS"], archives: [archive(macOS, "3")] },
    { id: "120", attempt: 1, headSha, kind: "dispatch", platforms: ["macOS", "Windows", "Linux"],
      archives: [archive(LINUX_REPORT, "6"), archive(windows, "5"), archive(macOS, "4")] },
    { id: "130", attempt: 1, headSha, kind: "lifted", platforms: ["Linux"], archives: [archive(LINUX_REPORT, "7")] },
  ];
}

it("commits the independently expected raises and record, then replays the saved result at its source revision", () => {
  const recorded = readTableFile(readFileSync(resultFile, "utf8"));
  expect(recorded).toEqual({
    ...prior, classes: { ...prior.classes, derived80000ms: 80_000 }, factors: { linux: 1, win32: 2, darwin: 1 },
    derivation: { sourceRevision, locatingRunId: "120", runs: expectedRuns(sourceRevision),
      outputDigest: expect.stringMatching(/^sha256:[0-9a-f]{64}$/u) },
  });
  expect(git("diff", "--name-only", sourceRevision, resultRevision).trim().split("\n").sort())
    .toEqual([`${packagePath}/${casesPath}`, `${packagePath}/${TABLE_FILE}`].sort());
  const original = git("show", `${sourceRevision}:${packagePath}/${casesPath}`);
  const expected = original
    .replace('it("same-line call", () => {}, timeLimit("derived5767ms"))',
      'it("same-line call", () => {}, timeLimit("derived80000ms"))')
    .replace('])("array each %s", () => {}, timeLimit("derived12975ms"))',
      '])("array each %s", () => {}, timeLimit("derived19462ms"))');
  const edited = git("show", `${resultRevision}:${packagePath}/${casesPath}`);
  expect(edited).toContain('it("same-line call", () => {}, timeLimit("derived80000ms"))');
  expect(edited).toContain('])("array each %s", () => {}, timeLimit("derived19462ms"))');
  expect(edited).toBe(expected);

  expect(readListingLines(writeStdout)[0]).toEqual({
    category: "what could come down", status: "listed", items: [
      { kind: "factor-withheld", platform: "darwin", from: 1, fitted: 1, reason: "fit-not-lower" },
      { kind: "factor-withheld", platform: "win32", from: 2, fitted: 2, reason: "fit-not-lower" },
      { kind: "factor-withheld", platform: "linux", from: 1, reason: "fixed-linux-factor" },
    ],
  });

  git("checkout", "--quiet", "--detach", sourceRevision);
  const before = snapshot();
  const replay = run(["--replay", resultFile], replayPort());
  expect(replay).toEqual({ exit: 0, stdout: writeStdout, stderr: `Replay matches ${recorded.derivation.outputDigest}.\n` });
  expect(snapshot()).toEqual(before);
}, timeLimit("derived65685ms"));

it.each([
  { id: "130", name: LINUX_REPORT, message: "missing", alter: (): ArchiveListing[] => [] },
  { id: "120", name: windows, message: "digest",
    alter: (listing: readonly ArchiveListing[]) => listing.map(entry => entry.name === windows
      ? { ...entry, digest: digestOf("f") } : entry) },
  { id: "110", name: LINUX_REPORT, message: "expired",
    alter: (listing: readonly ArchiveListing[]) => listing.map(entry => ({ ...entry, expired: true })) },
])("stops without a write when run $id has $message evidence, then matches once restored", ({ id, name, message, alter }) => {
  git("checkout", "--quiet", "--detach", sourceRevision);
  const before = snapshot();
  const port = replayPort();
  const unavailable = replayPort(run => run === id ? alter(port.artifacts(run)) : port.artifacts(run));
  const refused = run(["--replay", resultFile], unavailable);

  expect(refused.exit).toBe(1);
  expect(readListingLines(refused.stdout)).toEqual(expectedListingLines({ defaultStatus: "unavailable" }));
  expect(refused.stderr).toContain(`Run ${id} report archive ${name}`);
  expect(refused.stderr).toContain(message);
  expect(snapshot()).toEqual(before);
  expect(run(["--replay", resultFile], port)).toEqual({ exit: 0, stdout: writeStdout,
    stderr: expect.stringMatching(/^Replay matches sha256:[0-9a-f]{64}\.\n$/u) });
  expect(snapshot()).toEqual(before);
}, timeLimit("derived65685ms"));

it.each([
  { problem: "a different HEAD", prepare: (): void => {}, kind: "head" },
  { problem: "a dirty watched file", prepare: () => {
    git("checkout", "--quiet", "--detach", sourceRevision);
    put(knownFailures, '{"entries":[]}\n\n');
  }, kind: "tree" },
])("stops without a write for $problem, then matches from a clean source checkout", ({ prepare, kind }) => {
  prepare();
  const before = snapshot();
  const refused = run(["--replay", resultFile], replayPort());

  expect(refused).toMatchObject({ exit: 1, stderr: `Check out ${sourceRevision} clean and retry.\n` });
  const conflict = kind === "head" ? { kind, head: resultRevision, readAt: sourceRevision } : { kind, files: [knownFailures] };
  expect(readListingLines(refused.stdout)).toEqual(expectedListingLines({ defaultStatus: "unavailable", categories: {
    "cases too slow for the ceiling and changes the script could not make consistent": { items: [conflict] },
  } }));
  expect(snapshot()).toEqual(before);

  git("checkout", "--quiet", "--detach", sourceRevision);
  git("restore", "--", `${packagePath}/${knownFailures}`);
  const repaired = snapshot();
  expect(run(["--replay", resultFile], replayPort())).toEqual({ exit: 0, stdout: writeStdout,
    stderr: expect.stringMatching(/^Replay matches sha256:[0-9a-f]{64}\.\n$/u) });
  expect(snapshot()).toEqual(repaired);
}, timeLimit("derived65685ms"));

it.each([
  {
    problem: "a declaration falls below its floor",
    lower: () => put(protectedPath, protectedSource.replace('INNER = timeLimit("interim10s")', 'INNER = timeLimit("interim5s")')),
    breach: { kind: "below-floor", id: `${protectedPath}:4:15`, platform: "linux",
      floorMs: 10_000, currentMs: 5000, writtenMs: 5000 },
  },
  {
    problem: "the pair ties only on Windows",
    lower: () => {
      const table = readTableFile(readFileSync(resultFile, "utf8"));
      put(TABLE_FILE, JSON.stringify({ ...table, factors: { linux: 1, win32: 0.00001, darwin: 1 } }, null, 2) + "\n");
    },
    breach: { kind: "pair-out-of-order", outer: `${protectedPath}:3:15`, inner: `${protectedPath}:4:15`,
      platform: "win32", outerMs: 1, innerMs: 1 },
  },
])("refuses the next write at R when $problem", ({ lower, breach }) => {
  expect(git("rev-parse", "HEAD").trim()).toBe(resultRevision);
  lower();
  const before = snapshot();
  const write = run(writeArgs, hosting(sourceRevision, fixtures));

  expect(write).toMatchObject({
    exit: 1, stderr: "The prior table breaks a floor or ordered pair. Restore the protected limits and retry.\n",
  });
  expect(readListingLines(write.stdout)).toContainEqual({
    category: "cases too slow for the ceiling and changes the script could not make consistent",
    status: "unavailable", items: [breach],
  });
  expect(snapshot()).toEqual(before);

  git("restore", "--", `${packagePath}/${TABLE_FILE}`, `${packagePath}/${protectedPath}`);
  const repaired = snapshot();
  expect(run(writeArgs, hosting(sourceRevision, fixtures))).toMatchObject({ exit: 0, stderr: "" });
  expect(snapshot()).toEqual(repaired);
}, timeLimit("derived65685ms"));
