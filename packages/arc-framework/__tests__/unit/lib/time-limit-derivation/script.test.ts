import { expect, it } from "vitest";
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
    replay: () => { throw new Error("Unexpected replay"); },
    stdout: text => { stdout += text; },
    stderr: text => { stderr += text; },
    ...overrides,
  });
  return { exit, stdout, stderr };
}

it.each(["written", "unchanged"] as const)("prints the write listings and exits 0 when %s", status => {
  const actual = run(["--run", "200", "--write", "--run", "201", "--lifted", "300", "--locating-run", "201"], {
    write: options => status === "written" ? { status, record, written: ["changed.ts"], lists: [options] }
      : { status, record, written: [], lists: [options] },
  });
  const expected = { namedRuns: [
    { id: "200", kind: "dispatch" }, { id: "201", kind: "dispatch" }, { id: "300", kind: "lifted" },
  ], locatingRunId: "201" };

  expect(actual).toEqual({ exit: 0, stdout: `${JSON.stringify(expected)}\n`, stderr: "" });
});

it("accepts --write alone and leaves the window length to the table", () => {
  const actual = run(["--write"], {
    write: options => ({ status: "unchanged", written: [], record, lists: [options] }),
  });

  expect(actual).toEqual({ exit: 0, stdout: '{"namedRuns":[]}\n', stderr: "" });
});

it("prints a write stop's listings and remedy and exits 1", () => {
  const reason = "Restore the source revision and retry.";
  const lists = [{ kind: "tree", files: ["vitest.config.ts"] }];
  const actual = run(["--write"], { write: () => ({ status: "stopped", reason, lists }) });

  expect(actual).toEqual({ exit: 1, stdout: `${JSON.stringify(lists[0])}\n`, stderr: `${reason}\n` });
});

it("passes a conflicting nights argument to the write refusal", () => {
  const actual = run(["--write", "--nights", "2"], { write: ({ nights }) => ({
    status: "stopped", reason: `Remove --nights ${String(nights)} and use the table's nights setting.`, lists: [],
  }) });

  expect(actual).toEqual({ exit: 1, stdout: "", stderr: "Remove --nights 2 and use the table's nights setting.\n" });
});

it.each([
  ["--write", "--write"],
  ["--run", "--write", "200"],
  ["--write", "--run"],
  ["--write", "--locating-run", "0"],
].map(args => ({ args })))("exits 1 with usage on malformed write arguments $args", ({ args }) => {
  expect(run(args)).toMatchObject({ exit: 1, stdout: "", stderr: expect.stringMatching(/^Usage: .*--write/u) });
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
      return { status: "matched", digest: sha };
    },
  });
  expect(actual).toEqual({ exit: 0, stdout: `Replay matches ${sha}.\n`, stderr: "" });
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
  expect(run(["--replay", resultFile], { replay: () => ({ status: "different", expected: sha, actual }) }))
    .toEqual({ exit: 1, stdout: "", stderr: message });
});

it("prints the replay stop and its listing and exits 1", () => {
  const reason = "Check out the recorded revision clean and retry.";
  const lists = [{ kind: "tree", files: ["vitest.config.ts"] }];
  expect(run(["--replay", resultFile], { replay: () => ({ status: "stopped", reason, lists }) }))
    .toEqual({ exit: 1, stdout: `${JSON.stringify(lists[0])}\n`, stderr: `${reason}\n` });
});

it("reports a replay file read failure and exits 1", () => {
  expect(run(["--replay", resultFile], { replay: () => { throw new Error(`Cannot read ${resultFile}`); } }))
    .toEqual({ exit: 1, stdout: "", stderr: `Cannot read ${resultFile}\n` });
});

it("passes the first confirmation and the lift cap for its named run", () => {
  const actual = run(["--first", "--write", "--lift-cap", "6000", "--lifted", "300"], {
    write: options => ({ status: "unchanged", written: [], record, lists: [options] }),
  });

  expect(actual).toEqual({ exit: 0, stdout: `${JSON.stringify({
    namedRuns: [{ id: "300", kind: "lifted" }], first: true, liftCapMs: 6000,
  })}\n`, stderr: "" });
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
