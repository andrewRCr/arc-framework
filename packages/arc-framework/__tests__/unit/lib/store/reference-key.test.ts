/** one key per logical record, so a listing answers a read without comparing it with every other record */
import { expect, it } from "vitest";
import { logicalReferenceKey, RecordReferenceSchema, sameReference } from "../../../../src/lib/store/identity.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import type { ListInput, StoreRecord } from "../../../../src/lib/store/read.js";
import type { ProjectionSource } from "../../../../src/lib/store/projection/record-source.js";
import { readProjectionInventory } from "../../../../src/lib/store/projection/inventory.js";

const uid = "123e4567-e89b-42d3-a456-426614174000", other = "123e4567-e89b-42d3-a456-426614174001";
const references = [
  { kind: "work-item/meta", owner: { type: "work-item", name: "alpha" } },
  { kind: "work-item/record", owner: { type: "work-item", name: "alpha" } },
  { kind: "work-item/meta", owner: { type: "work-item", name: "alpha", uid } },
  { kind: "work-item/meta", owner: { type: "work-item", name: "renamed", uid } },
  { kind: "work-item/record", owner: { type: "work-item", name: "alpha", uid } },
  { kind: "work-item/notes", owner: { type: "work-item", name: "alpha", uid } },
  { kind: "work-item/meta", owner: { type: "work-item", name: "alpha", uid: other } },
  { kind: "work-item/companion", key: "one", owner: { type: "work-item", name: "alpha", uid } },
  { kind: "work-item/companion", key: "two", owner: { type: "work-item", name: "alpha", uid } },
  { kind: "personal/document", key: "scratch/one.md", owner: { type: "person", name: "andrew" } },
  { kind: "personal/document", key: "scratch/one.md", owner: { type: "person", name: "sam" } },
  { kind: "project-inbox/inbox", owner: { type: "project", name: "project" } },
  { kind: "project-inbox/inbox", owner: { type: "project", name: "project", uid } },
].map(reference => RecordReferenceSchema.parse(reference));

it("gives two references one key exactly when they name the same record", () => {
  for (const left of references) for (const right of references) {
    expect(logicalReferenceKey(left) === logicalReferenceKey(right), `${JSON.stringify(left)} ${JSON.stringify(right)}`).toBe(sameReference(left, right));
  }
});

it("answers a read from a listing without going through the other listed records", async () => {
  const visitsFor = async (count: number) => {
    let visits = 0;
    const records = Array.from({ length: count }, (_, i) => {
      const reference = RecordReferenceSchema.parse({ kind: "personal/document", key: `scratch/${i}.md`, owner: { type: "person", name: "andrew" } });
      return { get reference() { visits++; return reference; }, content: `${i}\n`, conflicts: [] } as unknown as StoreRecord;
    });
    const unexpected = () => Promise.reject(new Error("The store was read"));
    const source = { list: (input: ListInput) => Promise.resolve({ status: "ok", result: input.family === "personal" ? { status: "complete", records, diagnostics: [], missed: false }
      : { status: "absent" } }), read: unexpected, changes: unexpected, version: unexpected } as unknown as ProjectionSource;
    const inventory = await readProjectionInventory(source, SlugSchema.parse("andrew"), "state" as never);
    const last = RecordReferenceSchema.parse({ kind: "personal/document", key: `scratch/${count - 1}.md`, owner: { type: "person", name: "andrew" } });
    visits = 0;
    expect(await inventory.source.read({ reference: last })).toMatchObject({ status: "ok", result: { content: `${count - 1}\n` } });
    return visits;
  };
  expect(await visitsFor(200)).toBe(await visitsFor(2));
});
