import { describe, expect, it } from "vitest";
import { RecordReferenceSchema } from "../../../../src/lib/store/identity.js";
import { parseStoreCommitProvenance, renderStoreCommitMessage } from "../../../../src/lib/store/commit-provenance.js";
import { CallerProvenanceSchema } from "../../../../src/lib/store/links.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";

const uid = "00000000-0000-4000-8000-000000000001";
const reference = RecordReferenceSchema.parse({ owner: { type: "work-item", name: "alpha", uid }, kind: "work-item/meta" });
const inbox = RecordReferenceSchema.parse({ owner: { type: "project", name: "project" }, kind: "project-inbox/inbox" });
const inbound = RecordReferenceSchema.parse({ owner: reference.owner, kind: "work-item/inbound" });
const removal = { list: inbox, id: "0a1b2c3d", title: "Drop the flag", kind: "declined" as const, reason: "No longer wanted", removedBy: "andrew" };
const provenance = { verb: "archive", lifecycleAction: "complete", codeHead: "a".repeat(40) };

describe("stored commit provenance", () => {
  it("renders and reads caller facts, the batch, and the record's own UID without the actor", () => {
    const message = renderStoreCommitMessage(provenance, reference, "batch-id", "andrew@machine-id");
    expect(message).toBe(`archive alpha\n\nArc-Lifecycle-Action: complete\nArc-Code-Head: ${provenance.codeHead}\nArc-Owner: ${uid}\nArc-Batch: batch-id\nArc-Actor: andrew@machine-id\n`);
    expect(parseStoreCommitProvenance(message, reference)).toEqual({ ...provenance, reference, ownerUid: uid, batchId: "batch-id" });
    const other = RecordReferenceSchema.parse({ owner: { type: "project", name: "arc" }, kind: "project-registry/counter", key: "capture" });
    expect(parseStoreCommitProvenance(message, other)).toEqual({ ...provenance, reference: other, batchId: "batch-id" });
  });
  it("preserves an archive's reliance on complete lifecycle inventory and the former slug it was given", () => {
    const preparedArchive = { ...provenance, archiveInventory: true as const, archiveOperand: SlugSchema.parse("old-alpha") };
    const message = renderStoreCommitMessage(preparedArchive, reference, "batch-id");
    expect(parseStoreCommitProvenance(message, reference)).toEqual({
      ...preparedArchive, reference, ownerUid: uid, batchId: "batch-id",
    });
  });
  it.each(["capture\nArc-Batch: forged", '"capture', "capture\tverb", "capture\u0000verb", "capture\rverb"])("quotes the verb %j without creating message lines", (verb) => {
    const message = renderStoreCommitMessage({ verb, lifecycleAction: "update" }, reference, "real-batch");
    expect(message.split("\n")[0]).toBe(`${JSON.stringify(verb)} alpha`);
    expect(parseStoreCommitProvenance(message, reference)).toEqual({ verb, lifecycleAction: "update", reference, ownerUid: uid, batchId: "real-batch" });
  });
  it.each(["update\nArc-Batch: forged", '"update', "update\tstate", "update\u007fstate"])("quotes the lifecycle action %j without forging trailers", (lifecycleAction) => {
    const message = renderStoreCommitMessage({ verb: "capture", lifecycleAction }, reference, "real-batch");
    expect(message.split("\n").filter((line) => line.startsWith("Arc-Batch:"))).toEqual(["Arc-Batch: real-batch"]);
    expect(message).toContain(`Arc-Lifecycle-Action: ${JSON.stringify(lifecycleAction)}\n`);
    expect(parseStoreCommitProvenance(message, reference)).toEqual({ verb: "capture", lifecycleAction, reference, ownerUid: uid, batchId: "real-batch" });
  });
  it.each(["\u2028", "\u2029"])("reads a lifecycle action holding %j as one trailer value without a forged code head", (separator) => {
    const lifecycleAction = `update${separator}Arc-Code-Head: ${"b".repeat(40)}`;
    const message = renderStoreCommitMessage({ verb: "capture", lifecycleAction }, reference, "real-batch");
    expect(parseStoreCommitProvenance(message, reference)).toEqual({ verb: "capture", lifecycleAction, reference, ownerUid: uid, batchId: "real-batch" });
  });
  it("reads a verb that opens like a trailer as the subject alone", () => {
    const verb = `Arc-Code-Head: ${"b".repeat(40)}`;
    const message = renderStoreCommitMessage({ verb, lifecycleAction: "update" }, reference, "real-batch");
    expect(parseStoreCommitProvenance(message, reference)).toEqual({ verb, lifecycleAction: "update", reference, ownerUid: uid, batchId: "real-batch" });
  });
  it.each([
    ["one removal", [removal]],
    ["several removals", [
      { ...removal, title: 'Quote "the title": Arc-Batch: forged \\ back', kind: "duplicate" as const,
        kept: { list: inbound, id: "11112222" }, capturedBy: "robin" },
      { ...removal, id: "33334444", title: "受信箱を整理する — Приоритет é 🗂️", kind: "folded" as const },
      { ...removal, id: "55556666", title: "split\nArc-Batch: forged\u2028Arc-Actor: forged", kind: "done" as const, reason: "Fixed: see 'errand'" },
    ]],
  ])("reads back %s as written on one trailer line", (_case, removals) => {
    const caller = { verb: "inbox-remove", lifecycleAction: "remove", removals };
    const message = renderStoreCommitMessage(caller, inbox, "real-batch");
    expect(message.split("\n").filter((line) => line.startsWith("Arc-Removals: "))).toHaveLength(1);
    expect(parseStoreCommitProvenance(message, inbox)).toEqual({ ...caller, reference: inbox, batchId: "real-batch" });
  });
  it.each([
    ["300 letters", "a".repeat(300), true],
    ["300 characters that each take two code units", "🗂".repeat(300), true],
    ["301 letters", "a".repeat(301), false],
    ["a line feed", "first\nsecond", false],
    ["a carriage return", "first\rsecond", false],
    ["a line separator", "first\u2028second", false],
    ["only spaces", "   ", false],
  ])("admits a removal's reason of one line and at most 300 characters: %s", (_case, reason, admitted) => {
    const parsed = CallerProvenanceSchema.safeParse({ verb: "inbox-remove", lifecycleAction: "remove", removals: [{ ...removal, reason }] });
    expect(parsed.success).toBe(admitted);
    expect(parsed.error?.issues.map(({ path }) => path.join(".")) ?? []).toEqual(admitted ? [] : ["removals.0.reason"]);
  });
  it.each<[string, readonly object[] | undefined]>([["without removals", undefined], ["with removals", [removal]]])("reads a commit %s past a trailer it does not know", (_case, removals) => {
    const caller = CallerProvenanceSchema.parse({ verb: "inbox-remove", lifecycleAction: "remove", ...(removals ? { removals } : {}) });
    const message = `${renderStoreCommitMessage(caller, inbox, "real-batch")}Arc-Later-Fact: {"added":"by another build"}\n`;
    expect(parseStoreCommitProvenance(message, inbox)).toEqual({ ...caller, reference: inbox, batchId: "real-batch" });
  });
  it.each<[string, readonly object[]]>([
    ["no entries", []],
    ["a record that holds no list", [{ ...removal, list: reference }]],
    ["a kept entry in a record that holds no list", [{ ...removal, kept: { list: reference, id: "11112222" } }]],
    ["an unknown kind", [{ ...removal, kind: "expired" }]],
  ])("refuses removals with %s", (_case, removals) => {
    expect(CallerProvenanceSchema.safeParse({ verb: "inbox-remove", lifecycleAction: "remove", removals }).success).toBe(false);
  });
});
