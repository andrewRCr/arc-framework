import { isDeepStrictEqual } from "node:util";
import { expect, it } from "vitest";
import { stopped, type UnchangedDerivation, type WriteOptions } from "../../../../src/lib/time-limit-derivation/derive.js";
import { expectedListingLines, readListingLines } from "../../../helpers/time-limit-listings.js";
import type { DerivationLists } from "../../../../src/lib/time-limit-derivation/output-lists.js";
import { describeReading, type DerivationReading } from "../../../../src/lib/time-limit-derivation/reading.js";
import { parseWindow, runTimeLimitDerivation, type DerivationCommand } from "../../../../src/scripts/time-limit-derivation.js";

it("parses dispatches and a lifted run in flag order, with a separately named locator", () => {
  expect(parseWindow(["--lifted", "300", "--run", "200", "--run", "201", "--locating-run", "100", "--nights", "2"]))
    .toEqual({
      nights: 2,
      namedRuns: [{ id: "300", kind: "lifted" }, { id: "200", kind: "dispatch" }, { id: "201", kind: "dispatch" }],
      locatingRunId: "100",
    });
});

it("accepts a lifted-only window and locator", () => {
  expect(parseWindow(["--lifted", "300", "--locating-run", "300"])).toEqual({
    nights: 0, namedRuns: [{ id: "300", kind: "lifted" }], locatingRunId: "300",
  });
});

const record = { sourceRevision: null, locatingRunId: null, runs: [], outputDigest: null };
const reading: DerivationReading = { runs: [], rows: [], cases: [], timeLimits: [], runErrorLimits: [] };

const runError = { kind: "run-error-limit", platform: "Windows", runId: "200",
  artifactName: "full-portability-report-Windows-1-1", source: "unhandled", timer: "case",
  firstLine: "Test timed out in 5000ms." };

function listed(runErrors: readonly unknown[] = []): DerivationLists {
  return { comeDown: [], hangs: [], stopLimits: [], runErrors, conflicts: [], unmapped: [], held: [], defaults: [], other: [] };
}

function writing(expected: WriteOptions, status: "written" | "unchanged", lists: DerivationLists): DerivationCommand["write"] {
  return options => {
    if (!isDeepStrictEqual(options, expected)) throw new Error(`Unexpected write options: ${JSON.stringify(options)}`);
    return status === "written" ? { status, record, written: ["changed.ts"], lists } : { status, record, written: [], lists, runsRead: [] };
  };
}

function run(args: readonly string[], overrides: Partial<DerivationCommand> = {}): {
  readonly exit: number;
  readonly stdout: string;
  readonly stderr: string;
} {
  let stdout = "";
  let stderr = "";
  const exit = runTimeLimitDerivation(args, {
    read: () => reading,
    write: () => { throw new Error("Unexpected write"); },
    lists: () => { throw new Error("Unexpected lists"); },
    replay: () => { throw new Error("Unexpected replay"); },
    stdout: text => { stdout += text; },
    stderr: text => { stderr += text; },
    ...overrides,
  });
  return { exit, stdout, stderr };
}

it.each([
  { flags: ["--write"], status: "written" },
  { flags: ["--write"], status: "unchanged" },
  { flags: ["--write", "--first"], status: "written" },
  { flags: ["--write", "--first"], status: "unchanged" },
] as const)("prints every category for $flags when $status", ({ flags, status }) => {
  const expected = { namedRuns: [
    { id: "200", kind: "dispatch" }, { id: "201", kind: "dispatch" }, { id: "300", kind: "lifted" },
  ], locatingRunId: "201", ...flags.length === 2 ? { first: true } : {} } as const;
  const actual = run(["--run", "200", ...flags, "--run", "201", "--lifted", "300", "--locating-run", "201"], {
    write: writing(expected, status, listed([runError])),
  });

  expect(actual).toMatchObject({ exit: 0, stderr: "" });
  expect(readListingLines(actual.stdout)).toEqual([
    ...expectedListingLines({ defaultStatus: "listed", categories: {
      "time limits that ended no test": { items: [runError] },
    } }),
    ...status === "unchanged" ? [{ category: "runs and attempts read", runs: [] }] : [],
  ]);
});

it("accepts --write alone and leaves the window length to the table", () => {
  const actual = run(["--write"], {
    write: writing({ namedRuns: [] }, "unchanged", listed()),
  });

  expect(actual).toMatchObject({ exit: 0, stderr: "" });
  expect(readListingLines(actual.stdout)).toEqual([
    ...expectedListingLines({ defaultStatus: "listed" }),
    { category: "runs and attempts read", runs: [] },
  ]);
});

it.each([{ flags: ["--write"] }, { flags: ["--write", "--first"] }])(
  "prints a write stop's categories and remedy for $flags", ({ flags }) => {
    const reason = "Restore the source revision and retry.";
    const conflicts = [{ kind: "tree", files: ["vitest.config.ts"] }];
    const actual = run(flags, { write: () => stopped(reason, { ...listed(), conflicts }) });

    expect(actual).toMatchObject({ exit: 1, stderr: `${reason}\n` });
    expect(readListingLines(actual.stdout)).toEqual(expectedListingLines({ defaultStatus: "listed", categories: {
      "what could come down": { status: "unavailable" },
      "cases too slow for the ceiling and changes the script could not make consistent": { items: conflicts },
    } }));
  });

function listing(expected: WriteOptions, status: "listed" | "unchanged", lists: DerivationLists): DerivationCommand["lists"] {
  return options => {
    if (!isDeepStrictEqual(options, expected)) throw new Error(`Unexpected lists options: ${JSON.stringify(options)}`);
    const runsRead: UnchangedDerivation["runsRead"] = [{ id: "200", attempt: 1 }];
    return status === "listed" ? { status, written: [], wouldWrite: ["changed.ts", "time-limits.json"], runsRead, lists }
      : { status, record, written: [], lists, runsRead };
  };
}

it.each(["listed", "unchanged"] as const)("prints every category and the runs read for --lists when %s", status => {
  const expected = { namedRuns: [{ id: "200", kind: "dispatch" }, { id: "300", kind: "lifted" }], locatingRunId: "200",
    liftCapMs: 6000 } as const;
  const actual = run(["--run", "200", "--lists", "--lifted", "300", "--lift-cap", "6000", "--locating-run", "200"], {
    lists: listing(expected, status, listed([runError])),
  });

  expect(actual).toMatchObject({ exit: 0,
    stderr: status === "listed" ? "Listed only; --write would change 2 files.\n" : "" });
  expect(readListingLines(actual.stdout)).toEqual([
    ...expectedListingLines({ defaultStatus: "listed", categories: {
      "time limits that ended no test": { items: [runError] },
    } }),
    { category: "runs and attempts read", runs: [{ id: "200", attempt: 1 }] },
  ]);
});

it("prints a lists stop's categories and remedy", () => {
  const reason = "Fix the references or restore their declarations and retry.";
  const actual = run(["--lists"], { lists: () => stopped(reason, listed()) });

  expect(actual).toMatchObject({ exit: 1, stderr: `${reason}\n` });
  expect(readListingLines(actual.stdout)).toEqual(expectedListingLines({ defaultStatus: "listed", categories: {
    "what could come down": { status: "unavailable" },
  } }));
});

it("passes a conflicting nights argument to the write refusal", () => {
  const actual = run(["--write", "--nights", "2"], { write: ({ nights }) => ({
    status: "stopped", reason: `Remove --nights ${String(nights)} and use the table's nights setting.`, lists: {},
  }) });

  expect(actual).toMatchObject({ exit: 1, stderr: "Remove --nights 2 and use the table's nights setting.\n" });
  expect(readListingLines(actual.stdout)).toEqual(expectedListingLines({ defaultStatus: "unavailable" }));
});

it.each([
  ["--write", "--write"],
  ["--run", "--write", "200"],
  ["--write", "--run"],
  ["--write", "--locating-run", "0"],
  ["--lists", "--write"],
  ["--write", "--lists"],
  ["--lists", "--lists"],
  ["--lists", "--first"],
  ["--lists", "--run"],
].map(args => ({ args })))("exits 1 with usage on malformed write arguments $args", ({ args }) => {
  expect(run(args)).toMatchObject({ exit: 1, stdout: "", stderr: expect.stringMatching(/^Usage: .*--write.*--lists/u) });
});

it("keeps the reading and its exit code when no write is requested", () => {
  const actual = run(["--nights", "1"]);

  expect(actual).toEqual({ exit: 0, stdout: `${describeReading(reading)}\n`, stderr: "" });
  expect(actual.stdout).toContain("Runs read: 0");
});

const resultFile = "results/recorded table.json";
const sha = `sha256:${"a".repeat(64)}`;
const otherSha = `sha256:${"b".repeat(64)}`;

it("passes the replay file path intact and prints the matching digest with exit 0", () => {
  const actual = run(["--replay", resultFile], {
    replay: file => {
      if (file !== resultFile) throw new Error(`Cannot read ${file}`);
      return { status: "matched", digest: sha, lists: listed() };
    },
  });
  expect(actual).toMatchObject({ exit: 0, stderr: `Replay matches ${sha}.\n` });
  expect(readListingLines(actual.stdout)).toEqual(expectedListingLines({ defaultStatus: "listed" }));
});

it.each([
  ["--replay"], ["--replay", ""], ["--replay", "--write"], ["--replay", resultFile, "--nights", "1"],
  ["--write", "--replay", resultFile], ["--run", "--replay", resultFile], ["--replay", resultFile, "--replay", resultFile],
].map(args => ({ args })))("exits 1 with usage on malformed replay arguments $args", ({ args }) => {
  expect(run(args)).toMatchObject({ exit: 1, stdout: "", stderr: expect.stringMatching(/^Usage: [\s\S]+--replay <table file>/u) });
});

it.each([
  { actual: otherSha, message: `Replay differs. Expected ${sha}, reproduced ${otherSha}.\n` },
  { actual: null, message: `Replay differs. Expected ${sha}, but no output would be written.\n` },
])("prints the replay difference and exits 1 when the recomputed digest is $actual", ({ actual, message }) => {
  const result = run(["--replay", resultFile], { replay: () => ({ status: "different", expected: sha, actual, lists: listed() }) });
  expect(readListingLines(result.stdout)).toEqual(expectedListingLines({ defaultStatus: "listed" }));
  expect(result).toMatchObject({ exit: 1, stderr: message });
});

it("prints the replay stop and its listing and exits 1", () => {
  const reason = "Check out the recorded revision clean and retry.";
  const lists = [{ kind: "tree", files: ["vitest.config.ts"] }];
  const result = run(["--replay", resultFile], { replay: () => stopped(reason, {}, lists) });
  expect(readListingLines(result.stdout)).toEqual(expectedListingLines({ defaultStatus: "unavailable", categories: {
    "cases too slow for the ceiling and changes the script could not make consistent": { items: lists },
  } }));
  expect(result).toMatchObject({ exit: 1, stderr: `${reason}\n` });
});

it("reports a replay file read failure and exits 1", () => {
  const result = run(["--replay", resultFile], { replay: () => { throw new Error(`Cannot read ${resultFile}`); } });
  expect(readListingLines(result.stdout)).toEqual(expectedListingLines({ defaultStatus: "unavailable" }));
  expect(result).toMatchObject({ exit: 1, stderr: `Cannot read ${resultFile}\n` });
});

it("passes the first confirmation and the lift cap for its named run", () => {
  const actual = run(["--first", "--write", "--lift-cap", "6000", "--lifted", "300"], {
    write: writing({ namedRuns: [{ id: "300", kind: "lifted" }], first: true, liftCapMs: 6000 }, "written", listed()),
  });

  expect(actual).toMatchObject({ exit: 0, stderr: "" });
  expect(readListingLines(actual.stdout)).toEqual(expectedListingLines({ defaultStatus: "listed" }));
});

it.each([
  ["--first", "--nights", "1"],
  ["--write", "--first", "--first"],
  ["--run", "--first", "300", "--write"],
  ["--write", "--lift-cap", "6000", "--run", "300"],
  ["--write", "--lifted", "300", "--lift-cap", "0"],
  ["--write", "--lifted", "300", "--lift-cap", "6.5"],
  ["--write", "--lifted", "300", "--lift-cap", "9007199254740992"],
].map(args => ({ args })))("shows both new flags in usage on malformed arguments $args", ({ args }) => {
  expect(run(args)).toMatchObject({
    exit: 1, stdout: "", stderr: expect.stringMatching(/^Usage: .*--first.*--lift-cap <ms>/u),
  });
});
