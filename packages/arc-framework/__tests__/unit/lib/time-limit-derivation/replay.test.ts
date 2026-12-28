import { expect, it } from "vitest";
import { deriveAndWrite, type DerivationPorts } from "../../../../src/lib/time-limit-derivation/derive.js";
import { replayDerivation } from "../../../../src/lib/time-limit-derivation/replay.js";
import { readTableFile, TABLE_FILE, writeTableFile,
  type DerivationTableFile } from "../../../../src/lib/time-limit-derivation/table-file.js";
import { runReport } from "../../../helpers/time-limit-runs.js";

const revision = "a".repeat(40);
const moved = "b".repeat(40);
const digest = `sha256:${"d".repeat(64)}`;
const recorded: DerivationTableFile = {
  classes: { small: 1000, large: 2000 },
  factors: { linux: 1, win32: 2, darwin: 1 },
  hookClass: null,
  settings: { linuxFloorMs: 100, percentile: 1, classRatio: 2, margin: 1.2, ceilingShare: 0.01, nights: 2,
    nearLimitShare: 0.9, rederivationDays: 30, successNights: 3 },
  wrappers: [],
  floors: [],
  reviewedInputs: [],
  derivation: { sourceRevision: revision, locatingRunId: "80", runs: [], outputDigest: digest },
};

function unexpected(): never {
  throw new Error("Unexpected access");
}

function cleanPorts(tree: DerivationPorts["tree"] = { head: () => revision, differences: () => [] }): DerivationPorts {
  return {
    tree,
    runs: { run: unexpected, nightlies: unexpected, artifacts: unexpected, download: unexpected },
    files: { read: unexpected, write: unexpected },
    source: { list: unexpected, read: unexpected },
    changes: { changed: unexpected },
    defaultExclude: [],
  };
}

it("refuses a result table without a source revision before reading anything", () => {
  const table = { ...recorded, derivation: { ...recorded.derivation, sourceRevision: null } };
  expect(replayDerivation(table, cleanPorts({ head: unexpected, differences: unexpected }))).toMatchObject({
    status: "stopped", reason: expect.stringContaining("sourceRevision"),
  });
});

it("tells the user to check out the recorded revision when HEAD moved", () => {
  expect(replayDerivation(recorded, cleanPorts({ head: () => moved, differences: unexpected }))).toEqual({
    status: "stopped", reason: `Check out ${revision} clean and retry.`,
    lists: { reached: { conflicts: [{ kind: "head", readAt: revision, head: moved }] } },
  });
});

it("tells the user to clean the checkout and lists the dirty watched file", () => {
  expect(replayDerivation(recorded, cleanPorts({ head: () => revision, differences: () => ["vitest.config.ts"] })))
    .toEqual({
      status: "stopped", reason: `Check out ${revision} clean and retry.`,
      lists: { reached: { conflicts: [{ kind: "tree", files: ["vitest.config.ts"] }] } },
    });
});

const archive = "full-portability-report-Linux-1-1";
const otherArchive = "full-portability-report-macOS-1-1";
const otherDigest = `sha256:${"e".repeat(64)}`;
const evidence: DerivationTableFile["derivation"]["runs"][number] = {
  id: "80", kind: "night", headSha: revision, attempt: 1, platforms: ["Linux"], archives: [{ name: archive, digest }],
};
const listed = { name: archive, expired: false, digest };

function withEvidence(...runs: DerivationTableFile["derivation"]["runs"]): DerivationTableFile {
  return { ...recorded, derivation: { ...recorded.derivation, runs } };
}

function reportPorts(runs: Partial<DerivationPorts["runs"]>): DerivationPorts {
  const ports = cleanPorts();
  return { ...ports, runs: { ...ports.runs, ...runs },
    files: { read: path => path === "portability-known-failures.json" ? '{"entries":[]}' : undefined, write: unexpected } };
}

it.each([
  { problem: "missing", listing: [] },
  { problem: "expired", listing: [{ ...listed, expired: true }] },
  { problem: "digest", listing: [{ ...listed, digest: otherDigest }] },
  { problem: "digest", listing: [{ name: archive, expired: false }] },
  { problem: "digest", listing: [{ ...listed, digest: { toString: null } }] },
])("names the run and archive when its evidence has a $problem problem", ({ problem, listing }) => {
  const result = replayDerivation(withEvidence(evidence), reportPorts({ artifacts: () => listing }));
  expect(result).toMatchObject({ status: "stopped", reason: expect.stringContaining(`Run 80`) });
  if (result.status !== "stopped") throw new Error("Expected the archive to stop replay");
  expect(result.reason).toContain(archive);
  expect(result.reason).toContain(problem);
});

it("names the run and required archives when the hosting service cannot list the run", () => {
  const required = { ...evidence, archives: [...evidence.archives, { name: otherArchive, digest: otherDigest }] };
  const result = replayDerivation(withEvidence(required), reportPorts({
    artifacts: () => { throw new Error("Run listing unavailable"); },
  }));

  expect(result).toMatchObject({ status: "stopped", reason: expect.stringMatching(
    /run 80.*full-portability-report-Linux-1-1.*full-portability-report-macOS-1-1.*Run listing unavailable/u) });
});

it("replays an empty recorded night with no archives even if listing it would now return some", () => {
  const empty = { ...evidence, id: "81", platforms: [], archives: [] };
  const result = replayDerivation(withEvidence(empty, evidence), reportPorts({
    artifacts: id => id === "81" ? [listed, { name: otherArchive, expired: true }] : [listed],
    download: id => id === "81" ? unexpected() : new Map([[archive, { report: "invalid" }]]),
  }));

  expect(result).toMatchObject({ status: "stopped", reason: expect.stringContaining(`Invalid Vitest JSON report in ${archive} for run 80.`) });
});

it("reads only recorded archives and never selects a window even when a newer night exists", () => {
  const result = replayDerivation(withEvidence(evidence), reportPorts({
    nightlies: () => [{
      id: "99", path: ".github/workflows/full-portability.yml", head_branch: "main",
      head_sha: moved, event: "schedule", status: "completed", run_attempt: 1,
    }],
    artifacts: id => id === "80" ? [listed, { name: otherArchive, expired: false, digest: otherDigest }] : unexpected(),
    download: (id, archives) => id === "80" && archives.every(({ name }) => name === archive)
      ? new Map([[archive, { report: "invalid" }]]) : unexpected(),
  }));

  expect(result).toMatchObject({ status: "stopped",
    reason: expect.stringContaining(`Invalid Vitest JSON report in ${archive} for run 80.`) });
});

const testFile = "__tests__/unit/replay-fixture.test.ts";
const failuresFile = "portability-known-failures.json";
const classFile = "__tests__/helpers/time-limit.ts";
const windows = { name: "full-portability-report-Windows-1-1", expired: false, digest: otherDigest };
const source = [
  'import { it } from "vitest";',
  'import { timeLimit } from "../helpers/time-limit.js";',
  'const OUTER = timeLimit("large");',
  'const INNER = timeLimit("small");',
  'it("outer", () => {}, OUTER);',
  'it("inner", () => {}, INNER);',
  "",
].join("\n");

function passingReport(id: string, name: string, outerDuration: number): string {
  const scale = name === windows.name ? 2 : 1;
  return runReport({ [testFile]: [
    { fullName: "outer", duration: outerDuration * scale, ...id === "80" ? { location: { line: 5, column: 1 } } : {} },
    { fullName: "inner", duration: 500 * scale, ...id === "80" ? { location: { line: 6, column: 1 } } : {} },
  ] });
}

function derivationFixture(): {
  readonly result: DerivationTableFile;
  readonly prior: DerivationTableFile;
  readonly files: Map<string, string>;
  readonly ports: DerivationPorts;
} {
  const outer = { kind: "binding", file: testFile, name: "OUTER" } as const;
  const inner = { kind: "binding", file: testFile, name: "INNER" } as const;
  const prior: DerivationTableFile = {
    ...recorded, classes: { small: 1000, middle: 1500, large: 2000 }, factors: { linux: 1, win32: 1, darwin: 1 },
    hookClass: { className: "large", revision },
    floors: [{ reference: inner, platform: "linux", effectiveMs: 1000, revision }],
    reviewedInputs: [{ kind: "pair", outer, inner, platforms: ["linux", "win32", "darwin"], revision }],
  };
  const files = new Map([[TABLE_FILE, writeTableFile(prior)], [testFile, source], [failuresFile, '{"entries":[]}'],
    [classFile, "export function timeLimit(name: string): number { return 0; }"]]);
  const base = cleanPorts();
  const ports: DerivationPorts = {
    ...base,
    files: { read: path => files.get(path), write: (path, text) => { files.set(path, text); } },
    source: { list: directory => [...files.keys()].filter(path => path.startsWith(`${directory}/`)),
      read: path => files.get(path) },
    changes: { changed: () => new Set() },
    runs: { ...base.runs,
      nightlies: () => ["90", "80"].map(id => ({
        id, path: ".github/workflows/full-portability.yml", head_branch: "main",
        head_sha: revision, event: "schedule", status: "completed", run_attempt: 1,
      })),
      artifacts: () => [windows, listed],
      download: (id, archives) => new Map(archives.map(({ name }) => [name, { report: passingReport(id, name, 2300) }])),
    },
  };
  const written = deriveAndWrite({ locatingRunId: "80" }, ports);
  const text = files.get(TABLE_FILE);
  if (written.status !== "written" || text === undefined) throw new Error("The fixture must produce a recorded write");
  const result = readTableFile(text);
  files.set(TABLE_FILE, writeTableFile(prior));
  files.set(testFile, source);
  return { result, prior, files, ports: {
    ...ports, files: { ...ports.files, write: unexpected }, runs: { ...ports.runs, nightlies: unexpected },
  } };
}

it("uses the recorded locator even when a newer recorded night has no locations", () => {
  const { result, ports } = derivationFixture();

  expect(replayDerivation(result, ports)).toMatchObject({ status: "matched", digest: result.derivation.outputDigest });
  const differentLocator = { ...result, derivation: { ...result.derivation, locatingRunId: "90" } };
  expect(replayDerivation(differentLocator, ports)).toMatchObject({ status: "different" });
});

it("takes all reviewed inputs and settings from the result and fits against the checkout classes and factors", () => {
  const { result, prior, files, ports } = derivationFixture();
  files.set(TABLE_FILE, writeTableFile({ ...prior, settings: {}, hookClass: null, floors: [], reviewedInputs: [] }));

  expect(replayDerivation(result, ports)).toMatchObject({ status: "matched", digest: result.derivation.outputDigest });
});

it("matches a recorded write without changing the prior table bytes or source", () => {
  const { result, files, ports } = derivationFixture();
  const before = new Map(files);

  expect(replayDerivation(result, ports)).toMatchObject({ status: "matched", digest: result.derivation.outputDigest });
  expect(files).toEqual(before);
});

it("reports a digest difference after a declaration's class changes at the reported revision", () => {
  const { result, files, ports } = derivationFixture();
  files.set(testFile, source.replace('"small"', '"middle"'));
  const before = new Map(files);

  const replayed = replayDerivation(result, ports);

  expect(replayed).toMatchObject({ status: "different", expected: result.derivation.outputDigest,
    actual: expect.stringMatching(/^sha256:[0-9a-f]{64}$/u) });
  expect(replayed).not.toMatchObject({ actual: result.derivation.outputDigest });
  expect(files).toEqual(before);
});

it.each([4500, 600])("detects a changed report with the same name and digest and duration %i", duration => {
  const { result, files, ports } = derivationFixture();
  const before = new Map(files);
  const runs = { ...ports.runs, download: (id: string, archives: Parameters<typeof ports.runs.download>[1]) =>
    new Map(archives.map(({ name }) => [name, { report: passingReport(id, name, duration) }])) };

  const replayed = replayDerivation(result, { ...ports, runs });

  expect(replayed).toMatchObject({ status: "different", expected: result.derivation.outputDigest,
    actual: expect.stringMatching(/^sha256:[0-9a-f]{64}$/u) });
  expect(replayed).not.toMatchObject({ actual: result.derivation.outputDigest });
  expect(files).toEqual(before);
});

it.each(["locatingRunId", "outputDigest"] as const)("refuses to replay a record with no %s", field => {
  const table = withEvidence(evidence);
  table.derivation[field] = null;

  expect(replayDerivation(table, cleanPorts())).toMatchObject({
    status: "stopped", reason: expect.stringContaining(field),
  });
});

it("reports that no output would be written when the reports no longer call for a raise", () => {
  const { result, files, ports } = derivationFixture();
  const before = new Map(files);
  const runs = { ...ports.runs, download: (id: string, archives: Parameters<typeof ports.runs.download>[1]) =>
    new Map(archives.map(({ name }) => [name, { report: passingReport(id, archive, 600) }])) };

  expect(replayDerivation(result, { ...ports, runs })).toMatchObject({
    status: "different", expected: result.derivation.outputDigest, actual: null,
  });
  expect(files).toEqual(before);
});
