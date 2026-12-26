import { readFileSync } from "node:fs";
import { load } from "js-yaml";
import { describe, expect, it } from "vitest";
import { NIGHTLY_SHARD_MINUTES, ceilingMs, readTableFile, requireTableSettings, toTimeLimitFitSettings, toTimeLimitTable, writeTableFile } from "../../../../src/lib/time-limit-derivation/table-file.js";

const tableUrl = new URL("../../../helpers/time-limits.json", import.meta.url);
const revision = "a".repeat(40);
const reference = { kind: "binding", file: "__tests__/helpers/example.ts", name: "HELPER_LIMIT" } as const;
const call = { kind: "call", file: "__tests__/unit/example.test.ts", cases: ["suite reads its input"] } as const;
const emptyRecord = { sourceRevision: null, locatingRunId: null, runs: [], outputDigest: null };

const fixture = {
  classes: { short: 100, long: 200.5 },
  factors: { linux: 1, win32: 2, darwin: 1.5 },
  hookClass: { className: "long", revision },
  settings: { linuxFloorMs: 25, percentile: 0.9751, classRatio: 1.01, margin: 1.1, ceilingShare: 0.6658,
    nights: 4, nearLimitShare: 0.75, rederivationDays: 30, successNights: 5 },
  wrappers: [{ wrapper: "example", module: "__tests__/helpers/example.ts", declaration: "HELPER_LIMIT",
    declarationModule: "__tests__/helpers/example.ts" }],
  floors: [{ reference, platform: "win32", effectiveMs: 100, revision }],
  reviewedInputs: [{ kind: "helper", reference, revision }, { kind: "move", reference: call, revision },
    { kind: "pair", outer: call, inner: reference, platforms: ["linux", "win32"], revision }],
  derivation: {
    sourceRevision: revision, locatingRunId: "100",
    runs: [{ id: "100", attempt: 1, headSha: revision, kind: "night", platforms: ["Linux"],
      archives: [{ name: "full-portability-report-Linux-1-1", digest: `sha256:${"b".repeat(64)}` }] }],
    outputDigest: `sha256:${"c".repeat(64)}`,
  },
};

describe("read the derivation table", () => {
  it("accepts an interim table with an empty record and no settings", () => {
    const table = readTableFile(JSON.stringify({ ...fixture, hookClass: null, settings: {}, derivation: emptyRecord }));
    expect(table.derivation).toEqual(emptyRecord);
    expect(table.settings).toEqual({});
  });

  it("preserves the settings, reviewed inputs and populated record of a valid table", () => {
    expect(readTableFile(JSON.stringify(fixture))).toEqual(fixture);
  });

  it.each([
    [{ factor: 2 }, /factor.*Remove/u],
    [{ factors: { ...fixture.factors, freebsd: 1 } }, /factors\.freebsd.*Remove/u],
    [{ settings: { nights: 2, extra: 1 } }, /settings\.extra.*Remove/u],
    [{ settings: { margin: 1.00001 } }, /settings\.margin.*four decimal places/u],
    [{ settings: { classRatio: 1.0099 } }, /settings\.classRatio.*at least 1\.01/u],
    [{ settings: { nights: 0 } }, /settings\.nights.*positive integer/u],
    [{ settings: { linuxFloorMs: 0 } }, /settings\.linuxFloorMs.*positive integer/u],
    [{ settings: { ceilingShare: 1.0001 } }, /settings\.ceilingShare.*at most 1/u],
    [{ settings: { nearLimitShare: 1 } }, /settings\.nearLimitShare.*below 1/u],
    [{ floors: [{ ...fixture.floors[0], reference: { kind: "binding", file: reference.file, cases: call.cases } }] },
      /floors\[0\]\.reference\.name.*Repair/u],
    [{ hookClass: { className: "undefinedClass", revision } }, /hookClass\.className.*class defined/u],
    [{ reviewedInputs: [{ kind: "pair", outer: call, inner: reference, platforms: ["linux", "linux"], revision }] },
      /reviewedInputs\[0\]\.platforms.*once/u],
    [{ derivation: { ...fixture.derivation, outputDigest: "sha256:ABC" } },
      /derivation\.outputDigest.*64 lowercase hexadecimal digits/u],
  ] as const)("names the invalid field and its remedy for %j", (changes, remedy) => {
    expect(() => readTableFile(JSON.stringify({ ...fixture, ...changes }), "candidate.json")).toThrow(remedy);
  });

  it("names the file and remedy when its JSON is malformed", () => {
    expect(() => readTableFile("{", "candidate.json")).toThrow(/candidate\.json.*Repair.*JSON/u);
  });
});

describe("write the derivation table", () => {
  it("writes the checked-in table back byte-identically", () => {
    const text = readFileSync(tableUrl, "utf8");
    expect(writeTableFile(readTableFile(text))).toBe(text);
  });

  it("uses file order even if the caller built the table in a different order", () => {
    const { classes, ...rest } = readTableFile(JSON.stringify(fixture));
    const { sourceRevision, ...record } = rest.derivation;
    const text = writeTableFile({ ...rest, classes, derivation: { ...record, sourceRevision } });
    expect(text).toBe(JSON.stringify(fixture, null, 2) + "\n");
  });
});

describe("require all derivation settings", () => {
  it("names every absent setting in file order without supplying defaults", () => {
    const { settings } = readTableFile(JSON.stringify({ ...fixture, settings: { nights: 3 } }));
    expect(() => requireTableSettings(settings)).toThrow(
      /Missing.*linuxFloorMs, percentile, classRatio, margin, ceilingShare, nearLimitShare, rederivationDays, successNights.*Set/u,
    );
  });

  it("returns the nine reviewed values", () => {
    expect(requireTableSettings(readTableFile(JSON.stringify(fixture)).settings)).toEqual(fixture.settings);
  });
});

it("uses the shard job’s 150-minute timeout", () => {
  const workflowUrl = new URL("../../../../../../.github/workflows/full-portability.yml", import.meta.url);
  const workflow = load(readFileSync(workflowUrl, "utf8")) as
    { jobs: { "full-portability": { "timeout-minutes": number } } };
  expect(workflow.jobs["full-portability"]["timeout-minutes"]).toBe(150);
  expect(NIGHTLY_SHARD_MINUTES).toBe(workflow.jobs["full-portability"]["timeout-minutes"]);
});

describe("ceiling in whole milliseconds", () => {
  it("gives the exact ceiling for 0.6658 and the full job share", () => {
    expect([ceilingMs(0.6658), ceilingMs(1)]).toEqual([5_992_200, 9_000_000]);
  });

  it("gives the exact ceiling at every positive share with at most four decimal places", () => {
    const ceilings = Array.from({ length: 10_000 }, (_, index) => ceilingMs((index + 1) / 10_000));
    const mismatch = ceilings.findIndex((value, index) => value !== (index + 1) * 900);
    expect(mismatch, `first mismatch at share ${(mismatch + 1) / 10_000}`).toBe(-1);
  });
});

it("projects only the classes and factors for the time-limit evaluator", () => {
  const table = readTableFile(JSON.stringify(fixture));
  expect(toTimeLimitTable(table)).toEqual({ classes: fixture.classes, factors: fixture.factors });
});

it("projects the fit settings with its exact whole-millisecond ceiling", () => {
  const table = readTableFile(JSON.stringify(fixture));
  expect(toTimeLimitFitSettings(requireTableSettings(table.settings))).toEqual({
    linuxFloorMs: 25, percentile: 0.9751, classRatio: 1.01, margin: 1.1, ceilingMs: 5_992_200,
  });
});

it("round trips a cap of 6000 ms on a lifted entry", () => {
  const capped = { ...fixture, derivation: { ...fixture.derivation,
    runs: [{ ...fixture.derivation.runs[0], kind: "lifted", liftCapMs: 6000 }],
  } };
  const table = readTableFile(JSON.stringify(capped));
  expect(readTableFile(writeTableFile(table))).toEqual(capped);
});

it.each([
  { kind: "night", liftCapMs: 6000, problem: /liftCapMs.*only.*lifted/u },
  { kind: "dispatch", liftCapMs: 6000, problem: /liftCapMs.*only.*lifted/u },
  { kind: "lifted", liftCapMs: 0, problem: /liftCapMs.*positive integer/u },
  { kind: "lifted", liftCapMs: 6000.5, problem: /liftCapMs.*positive integer/u },
])("refuses $liftCapMs ms on a $kind entry when it is invalid", ({ kind, liftCapMs, problem }) => {
  const candidate = { ...fixture, derivation: { ...fixture.derivation,
    runs: [{ ...fixture.derivation.runs[0], kind, liftCapMs }],
  } };
  expect(() => readTableFile(JSON.stringify(candidate))).toThrow(problem);
});
