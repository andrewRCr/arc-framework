import { expect, it } from "vitest";
import {
  compareStoreLatencyCounts, storeFanOutMedianBound, storeLatencyBounds, storeLatencyMedianBound,
  storeLatencyMedianBoundFails, unmeasuredStoreLatencyCountRows,
  type StoreLatencyBounds, type StoreLatencyRun,
} from "../../../../../src/lib/store/projection/latency-bounds.js";
import { decodeKey } from "../../../../../src/lib/store/diagnostics.js";
import { RecordReferenceSchema } from "../../../../../src/lib/store/identity.js";

const location = { command: "arc status --json", case: "caught-up", size: "small" } as const;
const row = { gitStarts: 2, decodes: 2, metadataParses: 0, contentParses: 0 };
const bounds: StoreLatencyBounds = {
  rows: { [location.command]: { "caught-up": { small: { counts: row } } } },
  notKeptKinds: [],
};
const blobId = "a".repeat(40);
const session = "read-1";
const inboxKind = "personal/inbox";
const recordKey = decodeKey({
  type: "record", reference: RecordReferenceSchema.parse({ kind: inboxKind, owner: { type: "person", name: "andrew" } }),
  contentBlob: blobId, metadataBlob: "b".repeat(40), path: "inbox.md", conflicts: [], mode: "point", source: "live",
});
const archiveKey = decodeKey({
  type: "archive-folder", family: "work-item", ref: "refs/arc/archive/2026-q1", root: "01_alpha/",
  entries: [{ path: "01_alpha/metadata.json", oid: blobId, mode: "100644" }], source: "live",
});
const recordDecode = { channel: "decode", payload: { key: recordKey, session } } as const;
const archiveDecode = { channel: "decode", payload: { key: archiveKey, session } } as const;
const metadataParse = { channel: "metadata-parse", payload: { blobId, session } } as const;
const kindParse = { channel: "content-parse", payload: { blobId, kind: inboxKind, session, kept: true } } as const;
const unkeptKindParse = { ...kindParse, payload: { ...kindParse.payload, kept: false } } as const;
const checkParse = { channel: "content-parse", payload: { blobId, check: "project-identity", session, kept: true } } as const;
const noWork = { gitStarts: 0, decodes: 0, metadataParses: 0, contentParses: 0 };

function boundsFor(counts: typeof row, notKeptKinds: StoreLatencyBounds["notKeptKinds"] = []): StoreLatencyBounds {
  return { rows: { [location.command]: { "caught-up": { small: { counts } } } }, notKeptKinds };
}

it("reports all counts above and below the row together", () => {
  const run: StoreLatencyRun = {
    ...location, gitStarts: 3, events: [
      { channel: "metadata-parse", payload: { blobId: "a".repeat(40), session: null } },
      { channel: "content-parse", payload: { blobId: "b".repeat(40), kind: "personal/inbox", kept: false, session: null } },
    ],
  };

  expect(compareStoreLatencyCounts(run, bounds)).toEqual([
    { ...location, reason: "count-mismatch", metric: "gitStarts", count: 3, row },
    { ...location, reason: "count-mismatch", metric: "decodes", count: 0, row },
    { ...location, reason: "count-mismatch", metric: "metadataParses", count: 1, row },
    { ...location, reason: "count-mismatch", metric: "contentParses", count: 1, row },
  ]);
});

it("reports different Git starts across sizes even when each count matches its row", () => {
  const small = { ...row, decodes: 0 };
  const large = { ...small, gitStarts: 4 };
  const pairedBounds: StoreLatencyBounds = {
    ...bounds, rows: { [location.command]: { "caught-up": { small: { counts: small }, large: { counts: large } } } },
  };

  expect(compareStoreLatencyCounts({ ...location, gitStarts: 2, events: [] }, pairedBounds, 4)).toEqual([{
    ...location, reason: "starts-differ", metric: "gitStarts", count: 2, row: small,
    otherSize: "large", otherCount: 4, otherRow: large,
  }]);
  expect(compareStoreLatencyCounts({ ...location, size: "large", gitStarts: 4, events: [] }, pairedBounds, 2)).toEqual([{
    ...location, size: "large", reason: "starts-differ", metric: "gitStarts", count: 4, row: large,
    otherSize: "small", otherCount: 2, otherRow: small,
  }]);
});

it.each([
  { name: "record decode key", event: recordDecode, metric: "decodes" },
  { name: "archive folder decode key", event: archiveDecode, metric: "decodes" },
  { name: "metadata blob", event: metadataParse, metric: "metadataParses" },
  { name: "content blob and kind", event: kindParse, metric: "contentParses" },
  { name: "content blob and check", event: checkParse, metric: "contentParses" },
] as const)("reports a repeated $name in one session", ({ event, metric }) => {
  const counts = { ...noWork, [metric]: 2 };
  const run = { ...location, gitStarts: 0, events: [event, event] };

  expect(compareStoreLatencyCounts(run, boundsFor(counts))).toEqual([{
    ...location, reason: "repeated-in-session", metric, count: 2, row: counts, event, occurrences: 2,
  }]);
});

it.each([
  { scope: "different sessions", first: session, second: "read-2" },
  { scope: "outside sessions", first: null, second: null },
])("permits the same keys $scope", ({ first, second }) => {
  const counts = { ...noWork, decodes: 2, metadataParses: 2, contentParses: 2 };
  const events = [first, second].flatMap((eventSession): StoreLatencyRun["events"] => [
    { ...recordDecode, payload: { ...recordDecode.payload, session: eventSession } },
    { ...metadataParse, payload: { ...metadataParse.payload, session: eventSession } },
    { ...kindParse, payload: { ...kindParse.payload, session: eventSession } },
  ]);

  expect(compareStoreLatencyCounts({ ...location, gitStarts: 0, events }, boundsFor(counts))).toEqual([]);
});

it.each([
  { name: "decode", event: recordDecode, metric: "decodes" },
  { name: "parse", event: unkeptKindParse, metric: "contentParses" },
] as const)("permits a repeated $name of a kind whose results are not kept", ({ event, metric }) => {
  const counts = { ...noWork, [metric]: 2 };
  const run = { ...location, gitStarts: 0, events: [event, event] };

  expect(compareStoreLatencyCounts(run, boundsFor(counts, [inboxKind]))).toEqual([]);
});

it.each([
  { name: "an unnamed kind", event: unkeptKindParse },
  { name: "a check", event: { ...checkParse, payload: { ...checkParse.payload, kept: false } } },
] as const)("reports an unkept session parse for $name even once", ({ event }) => {
  const counts = { ...noWork, contentParses: 1 };
  const run = { ...location, gitStarts: 0, events: [event] };

  expect(compareStoreLatencyCounts(run, boundsFor(counts, ["personal/document"]))).toEqual([{
    ...location, reason: "not-kept-in-session", metric: "contentParses", count: 1, row: counts, event,
  }]);
});

it.each([
  { name: "command", runLocation: { ...location, command: "arc locus" }, runBounds: bounds },
  { name: "case", runLocation: { ...location, case: "long-idle" }, runBounds: bounds },
  { name: "size", runLocation: { ...location, size: "large" }, runBounds: bounds },
  { name: "timing-only row", runLocation: location, runBounds: {
    ...bounds, rows: { [location.command]: { "caught-up": { small: { medianMs: { linux: 1 } } } } },
  } },
] as const)("names the command, case and size when counts are missing for the $name", ({ runLocation, runBounds }) => {
  const run = { ...runLocation, gitStarts: 9, events: [recordDecode, recordDecode, unkeptKindParse] };

  expect(compareStoreLatencyCounts(run, runBounds, row.gitStarts)).toEqual([
    { ...runLocation, reason: "missing-count-row" },
  ]);
});

it("reports count rows for commands, cases and sizes that are never measured", () => {
  const counted = { counts: row };
  const rows = {
    [location.command]: {
      "caught-up": { small: counted, large: counted },
      "long-idle": { small: counted, large: { medianMs: { linux: 1 } } },
    },
    "arc locus": { "caught-up": { small: counted } },
  };

  expect(unmeasuredStoreLatencyCountRows([location], { ...bounds, rows })).toEqual([
    { ...location, size: "large" },
    { ...location, case: "long-idle" },
    { ...location, command: "arc locus" },
  ]);
});

const timedPlatforms = ["linux", "darwin", "win32"] as const;
const twoSecondCommands = ["arc agenda session-init --json", "arc status --session-init --json", "arc status --session-handoff --json"];

it("sets a time bound on each timed platform for every caught-up command at both sizes", () => {
  for (const command of Object.keys(storeLatencyBounds.rows)) {
    for (const size of ["small", "large"] as const) {
      for (const platform of timedPlatforms) {
        expect(storeLatencyMedianBound({ command, case: "caught-up", size }, platform), `${command} ${size} ${platform}`)
          .toBeGreaterThan(0);
      }
    }
  }
});

it("keeps each small-store Linux time bound within its command's bar", () => {
  for (const command of Object.keys(storeLatencyBounds.rows)) {
    const barMs = twoSecondCommands.includes(command) ? 2000 : 1000;
    expect(storeLatencyMedianBound({ command, case: "caught-up", size: "small" }, "linux"), command)
      .toBeLessThanOrEqual(barMs);
  }
});

it("reads no time bound where the table sets none", () => {
  const timed: StoreLatencyBounds = { ...bounds, rows: { [location.command]: { "caught-up": { small: { medianMs: { linux: 5 } } } } } };
  expect(storeLatencyMedianBound(location, "linux", timed)).toBe(5);
  expect(storeLatencyMedianBound(location, "freebsd", timed)).toBeUndefined();
  expect(storeLatencyMedianBound({ ...location, size: "large" }, "linux", timed)).toBeUndefined();
});

it("fails a command median over its bound on Linux and Windows and only reports it on macOS", () => {
  expect(storeLatencyMedianBoundFails("linux")).toBe(true);
  expect(storeLatencyMedianBoundFails("win32")).toBe(true);
  expect(storeLatencyMedianBoundFails("darwin")).toBe(false);
});

it("fails a command median over its bound on every platform the table does not name as reported", () => {
  expect(storeLatencyMedianBoundFails("darwin", bounds)).toBe(true);
  expect(storeLatencyMedianBoundFails("linux", { ...bounds, reportedMedianPlatforms: ["linux"] })).toBe(false);
  expect(storeLatencyMedianBoundFails("win32", { ...bounds, reportedMedianPlatforms: ["linux"] })).toBe(true);
});

it("sets the ten-file fan-out's time bound on each timed platform", () => {
  for (const platform of timedPlatforms) expect(storeFanOutMedianBound(platform), platform).toBeGreaterThan(0);
});

it("reads no fan-out bound where the table sets none", () => {
  expect(storeFanOutMedianBound("linux", { ...bounds, tenFileFanOutMedianMs: { linux: 7 } })).toBe(7);
  expect(storeFanOutMedianBound("freebsd", { ...bounds, tenFileFanOutMedianMs: { linux: 7 } })).toBeUndefined();
  expect(storeFanOutMedianBound("linux", bounds)).toBeUndefined();
});
