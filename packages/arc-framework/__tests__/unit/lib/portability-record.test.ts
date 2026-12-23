import { expect, it } from "vitest";
import { parsePortabilityRecord, type PortabilityRecord } from "../../../src/lib/portability-record.js";

const task = { kind: "file", id: "file-id", parentId: null, file: "tests/fixture.test.ts", name: "",
  state: "passed", errors: [] } as const;
const record = { schemaVersion: 1, platform: "linux", shard: null, tasks: [task], runErrors: [] } satisfies PortabilityRecord;

it.each([
  { ...task, file: "/outside/fixture.test.ts" },
  { ...task, file: "tests\\fixture.test.ts" },
  { ...task, file: "../fixture.test.ts" },
  { ...task, state: "unknown" },
  { ...task, id: "" },
])("rejects invalid task evidence %j", (invalid) => {
  expect(parsePortabilityRecord({ ...record, tasks: [invalid] })).toBeNull();
});

it.each([
  { ...record, schemaVersion: 2 },
  { ...record, shard: { index: 3, count: 2 } },
  { ...record, runErrors: [{ source: "other", error: { name: "Error", message: "failure", causes: [] } }] },
  { ...record, runErrors: [{ source: "close", error: { name: "Error", message: "failure", causes: [{ message: "cause" }] } }] },
])("rejects malformed shard input %j", (invalid) => {
  expect(parsePortabilityRecord(invalid)).toBeNull();
});
