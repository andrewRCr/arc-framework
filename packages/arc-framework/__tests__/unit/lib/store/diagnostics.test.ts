import { expect, it } from "vitest";
import { decodeKey, type DecodeKeyInput } from "../../../../src/lib/store/diagnostics.js";
import { RecordReferenceSchema } from "../../../../src/lib/store/identity.js";

it("keeps every record decode input in its key", () => {
  const reference = RecordReferenceSchema.parse({
    owner: { name: "andrew", type: "person" }, kind: "personal/document", key: "note.md",
  });
  const conflict = RecordReferenceSchema.parse({ owner: reference.owner, kind: "personal/conflict-record", key: "deadbeef" });
  const input = {
    type: "record", reference, contentBlob: "a".repeat(40), metadataBlob: "b".repeat(40),
    path: "andrew/note.md.andrew", conflicts: [], mode: "listing", source: "live",
  } satisfies DecodeKeyInput;
  const variants: DecodeKeyInput[] = [
    { ...input, reference: { ...reference, key: "other.md" } },
    { ...input, contentBlob: "c".repeat(40) },
    { ...input, metadataBlob: "d".repeat(40) },
    { ...input, path: "another/path" },
    { ...input, conflicts: [conflict] },
    { ...input, placement: { kind: "active" } },
    { ...input, mode: "point" },
    { ...input, mode: "validation" },
    { ...input, source: "saved" },
  ];
  expect(new Set([input, ...variants].map(decodeKey)).size).toBe(variants.length + 1);
  const reordered = { key: reference.key, ...reference };
  expect(decodeKey({ ...input, reference: reordered })).toBe(decodeKey(input));
});

it("keeps every archive folder input and exact path bytes in its key", () => {
  const rawRoot = Buffer.from("01_alpha/");
  const entry = { path: "01_alpha/\uFFFD", oid: "a".repeat(40), mode: "100644",
    invalidName: true as const, rawPath: Uint8Array.from([...rawRoot, 0xfa]) };
  const input = {
    type: "archive-folder", family: "work-item", ref: "refs/arc/archive/2026-q1",
    root: "01_alpha/", entries: [entry], source: "live",
  } satisfies DecodeKeyInput;
  const variants: DecodeKeyInput[] = [
    { ...input, family: "cohort" },
    { ...input, ref: "refs/arc/archive/2026-q2" },
    { ...input, root: "02_alpha/" },
    { ...input, entries: [{ ...entry, oid: "b".repeat(40) }] },
    { ...input, entries: [{ ...entry, path: "other/\uFFFD" }] },
    { ...input, entries: [{ ...entry, mode: "100755" }] },
    { ...input, entries: [{ ...entry, rawPath: Uint8Array.from([...rawRoot, 0xfb]) }] },
    { ...input, source: "saved" },
  ];
  expect(new Set([input, ...variants].map(decodeKey)).size).toBe(variants.length + 1);
  expect(decodeKey({ ...input, entries: [{ ...entry, rawPath: Buffer.from(entry.rawPath) }] })).toBe(decodeKey(input));
});
