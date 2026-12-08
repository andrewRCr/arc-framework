/** Acquired records are checked in preparation order against fresh store results. */
import { expect, it, vi } from "vitest";
import { createLifecycleHarness } from "../../helpers/store/lifecycle-harness.js";
import type { Store } from "../../../src/lib/store/contract.js";
import { RecordVersionSchema } from "../../../src/lib/store/identity.js";
import type { StoreRecord } from "../../../src/lib/store/read.js";
import type { StoreResult } from "../../../src/lib/store/refusal.js";
import { revalidateLifecycleRecords } from "../../../src/lib/work-unit/prepared-lifecycle-write.js";

async function fixture() {
  const harness = createLifecycleHarness();
  const first = await harness.seedMeta("first");
  const second = await harness.seedMeta("second");
  const third = await harness.seedMeta("third");
  const missing: StoreResult<StoreRecord> = { status: "refused", refusal: {
    code: "not-found", class: "recoverable", reference: second.reference,
    condition: "The acquired record is missing.", remedy: { text: "Restore the record and prepare again." },
  } };
  const changed = { ...third, version: RecordVersionSchema.parse("changed") };
  const conflict: StoreResult<true> = { status: "refused", refusal: {
    code: "version-conflict", class: "recoverable", records: [third.reference],
    condition: "An acquired record changed after preparation; no edits were applied.",
    remedy: { text: "Acquire the complete record group again, prepare against its current versions, then retry." },
  } };
  return { first, second, third, missing, changed, conflict };
}

function found(record: StoreRecord): StoreResult<StoreRecord> {
  return { status: "ok", result: record };
}

it.each(["refusal", "version conflict"] as const)("batches all acquired references and returns the first %s", async (firstFailure) => {
  const { first, second, third, missing, changed, conflict } = await fixture();
  const refusalFirst = firstFailure === "refusal";
  const records = refusalFirst ? [first, second, third] : [first, third, second];
  const outcomes = refusalFirst ? [found(first), missing, found(changed)] : [found(first), found(changed), missing];
  const readMany = vi.fn<NonNullable<Store["readMany"]>>().mockResolvedValue(outcomes);
  const read = vi.fn<Store["read"]>().mockResolvedValue(found(first));
  const store = { read, readMany };

  expect(await revalidateLifecycleRecords(store, records)).toEqual(refusalFirst ? missing : conflict);
  expect(readMany).toHaveBeenCalledExactlyOnceWith({ references: records.map(record => record.reference) });
  expect(read).not.toHaveBeenCalled();
});

async function sequentialReads(firstFailure: "refusal" | "version conflict") {
  const { first, second, third, missing, changed, conflict } = await fixture();
  const refusalFirst = firstFailure === "refusal";
  const records = refusalFirst ? [first, second, third] : [first, third, second];
  const read = vi.fn<Store["read"]>().mockResolvedValueOnce(found(first))
    .mockResolvedValueOnce(refusalFirst ? missing : found(changed))
    .mockRejectedValue(new Error("Reads must stop after the first refusal or version conflict."));
  return { records, read, expected: refusalFirst ? missing : conflict };
}

it.each(["refusal", "version conflict"] as const)("without readMany, reads in order and stops at the first %s", async (firstFailure) => {
  const { records, read, expected } = await sequentialReads(firstFailure);

  expect(await revalidateLifecycleRecords({ read }, records)).toEqual(expected);
  expect(read.mock.calls).toEqual(records.slice(0, 2).map(record => [{ reference: record.reference }]));
});

it.each(["refusal", "version conflict"] as const)("after readMany throws, reads in order and stops at the first %s", async (firstFailure) => {
  const { records, read, expected } = await sequentialReads(firstFailure);
  const readMany = vi.fn<NonNullable<Store["readMany"]>>().mockRejectedValue(new Error("Batch read failed."));

  expect(await revalidateLifecycleRecords({ read, readMany }, records)).toEqual(expected);
  expect(readMany).toHaveBeenCalledExactlyOnceWith({ references: records.map(record => record.reference) });
  expect(read.mock.calls).toEqual(records.slice(0, 2).map(record => [{ reference: record.reference }]));
});
