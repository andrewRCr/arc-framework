import { expect, it } from "vitest";
import type { RunRead } from "../../../../src/lib/time-limit-derivation/reading.js";
import { canonicalOutputText, outputDigest, recordRuns, type DerivationOutput } from "../../../../src/lib/time-limit-derivation/record.js";
import { readTableFile } from "../../../../src/lib/time-limit-derivation/table-file.js";

const revision = "a".repeat(40);
const windowsArchive = { name: "full-portability-report-Windows-1-1", digest: `sha256:${"b".repeat(64)}` };
const linuxArchive = { name: "full-portability-report-Linux-1-1", digest: `sha256:${"c".repeat(64)}` };
const liftedArchive = { name: "full-portability-report-Windows-2-1", digest: `sha256:${"d".repeat(64)}` };

it("records runs in read order and sorts each run’s archives by name", () => {
  const night: RunRead = { id: "105", attempt: 1, headSha: revision, kind: "night", platforms: [], archives: [] };
  const dispatch: RunRead = {
    ...night, id: "200", kind: "dispatch", platforms: ["Windows", "Linux"], archives: [windowsArchive, linuxArchive],
  };
  const lifted: RunRead = { ...night, id: "190", kind: "lifted", platforms: ["Windows"], archives: [liftedArchive] };
  expect(recordRuns([night, dispatch, lifted], dispatch)).toEqual({
    locatingRunId: "200",
    runs: [night, { ...dispatch, archives: [linuxArchive, windowsArchive] }, lifted],
  });
  expect(dispatch.archives).toEqual([windowsArchive, linuxArchive]);
});

const table = readTableFile(JSON.stringify({
  classes: { quick: 100, slow: 200 },
  factors: { linux: 1, win32: 2, darwin: 1 },
  hookClass: null,
  settings: { nights: 2 },
  wrappers: [],
  floors: [],
  reviewedInputs: [],
  derivation: { sourceRevision: null, locatingRunId: null, runs: [], outputDigest: null },
}));
const output: DerivationOutput = {
  table,
  classes: [{ id: "b", className: "slow" }, { id: "a", className: "quick" }],
  lists: { hangs: [], other: [{ z: { z: 0, a: 1, "2": 2, "10": 10 }, a: ["c", "b"] }, "notice", null] },
};
const reordered: DerivationOutput = {
  lists: { other: [null, { a: ["c", "b"], z: { "10": 10, "2": 2, a: 1, z: 0 } }, "notice"], hangs: [] },
  classes: [{ className: "quick", id: "a" }, { className: "slow", id: "b" }],
  table: { ...table, factors: { darwin: 1, win32: 2, linux: 1 }, classes: { slow: 200, quick: 100 } },
};
const categoryFixture = [
  '{"category":"what could come down","status":"unavailable","items":[]}',
  '{"category":"suspected hangs","status":"listed","items":[]}',
  '{"category":"helper and hook limits a stop reached","status":"unavailable","items":[]}',
  '{"category":"time limits that ended no test","status":"unavailable","items":[]}',
  '{"category":"cases too slow for the ceiling and changes the script could not make consistent","status":"unavailable","items":[]}',
  '{"category":"rows it could not map","status":"unavailable","items":[]}',
  '{"category":"cases held off the come-down list","status":"unavailable","items":[]}',
  `{"category":"the project defaults' cases that need a class of their own","status":"unavailable","items":[]}`,
  '{"category":"other diagnostics","status":"listed","items":["notice",null,{"a":["c","b"],"z":{"10":10,"2":2,"a":1,"z":0}}]}',
];
const canonicalFixture = '{"classes":[{"className":"quick","id":"a"},{"className":"slow","id":"b"}],'
  + `"lists":[${categoryFixture.join(",")}],`
  + '"table":{"classes":{"quick":100,"slow":200},"derivation":{"locatingRunId":null,"outputDigest":null,'
  + '"runs":[],"sourceRevision":null},"factors":{"darwin":1,"linux":1,"win32":2},"floors":[],"hookClass":null,'
  + '"reviewedInputs":[],"settings":{"nights":2},"wrappers":[]}}';

it("serializes the output with lexically sorted object keys, declaration IDs and listings", () => {
  expect(canonicalOutputText(output)).toBe(canonicalFixture);
});

it("keeps the canonical text stable across key, declaration and listing order", () => {
  expect(canonicalOutputText(reordered)).toBe(canonicalOutputText(output));
});

it("serializes the table’s own output digest as null before hashing", () => {
  const recorded = { ...table, derivation: { ...table.derivation, outputDigest: windowsArchive.digest } };
  expect(canonicalOutputText({ ...output, table: recorded })).toBe(canonicalOutputText(output));
  expect(recorded.derivation.outputDigest).toBe(windowsArchive.digest);
});

it("matches the SHA-256 of the fixed canonical UTF-8 output", () => {
  expect(outputDigest(output)).toBe("sha256:deb65953320bac6783d276a473b931b349037c10b37f77469705101d056c041f");
});

it("keeps the output digest stable when keys and listings are reordered", () => {
  expect(outputDigest(reordered)).toBe(outputDigest(output));
});

it.each([
  ["a table class", { table: { ...table, classes: { ...table.classes, quick: 101 } } }],
  ["a declaration's final class", { classes: [{ id: "a", className: "slow" }, { id: "b", className: "slow" }] }],
  ["a platform factor", { table: { ...table, factors: { ...table.factors, win32: 3 } } }],
  ["a setting", { table: { ...table, settings: { nights: 3 } } }],
  ["the source revision", { table: { ...table, derivation: { ...table.derivation, sourceRevision: revision } } }],
  ["the locating run", { table: { ...table, derivation: { ...table.derivation, locatingRunId: "105" } } }],
  ["the runs read", { table: { ...table, derivation: { ...table.derivation, runs: [
    { id: "105", attempt: 1, headSha: revision, kind: "night", platforms: ["Linux"], archives: [linuxArchive] },
  ] } } }],
  ["a listing", { lists: { ...output.lists, other: [...output.lists.other ?? [], "another notice"] } }],
  ["come-down items", { lists: { ...output.lists, comeDown: [{ kind: "factor", platform: "win32", from: 2, to: 1 }] } }],
  ["a category's availability", { lists: { other: output.lists.other ?? [] } }],
  ["a listing's category", { lists: { hangs: output.lists.other ?? [], other: [] } }],
] satisfies [string, Partial<DerivationOutput>][])("changes the output digest when %s changes", (_, change) => {
  expect(outputDigest({ ...output, ...change })).not.toBe(outputDigest(output));
});

it("records the cap of 6000 ms only on its lifted run", () => {
  const run: RunRead = { id: "105", attempt: 1, headSha: revision, kind: "night", platforms: [], archives: [] };
  const lifted: RunRead = { ...run, id: "190", kind: "lifted", platforms: ["Windows"], archives: [liftedArchive] };

  expect(recordRuns([run, lifted], run, new Map([["190", 6000]]))).toEqual({
    locatingRunId: "105", runs: [run, { ...lifted, liftCapMs: 6000 }],
  });
});
