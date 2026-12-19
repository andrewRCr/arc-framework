/** Which recorded aside copies projection status lists. */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";

const reading = vi.hoisted(() => ({ failure: null as string | null }));
vi.mock("../../../../src/lib/store/projection/aside-copies.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../../../src/lib/store/projection/aside-copies.js")>();
  return { ...original, observeAsideCopy: async (...args: Parameters<typeof original.observeAsideCopy>) => {
    if (reading.failure !== null) throw Object.assign(new Error("The copy could not be read"), { code: reading.failure });
    return original.observeAsideCopy(...args);
  } };
});

import { writeProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import { writeBackFile } from "../../../../src/lib/store/projection/read-back.js";
import { renderStampedFile } from "../../../../src/lib/store/projection/stamp.js";
import { readProjectionStatus } from "../../../../src/lib/store/projection/status.js";
import { createWriteBackFixture, projectRecordForWriteBack } from "../../../helpers/store/projection/write-back-fixture.js";
import { success } from "../../../helpers/store/suite-tools.js";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { reading.failure = null; await Promise.all(cleanups.splice(0).map(dispose => dispose())); });

async function replacedFile(format: "sha1" | "sha256" = "sha1") {
  const seeded = await createWriteBackFixture();
  cleanups.push(seeded.dispose);
  const record = success(await seeded.store.read({ reference: seeded.entry.reference }));
  const h = await projectRecordForWriteBack({ store: seeded.store, record, identity: "test-user", format });
  cleanups.push(h.dispose);
  await h.edit("first edit\n");
  const written = await writeBackFile(h.context, h.index, h.request);
  const copy = written.result.entry.copies[0];
  if (copy === undefined) throw new Error("Missing displaced copy");
  return { index: written.index, location: h.location, aside: join(h.checkout, copy.name),
    listed: { path: h.path, copy: copy.name, withheld: false }, stamp: h.entry.base.blob,
    copies: async () => {
      const status = await readProjectionStatus({ store: seeded.store, checkout: h.checkout, location: h.location });
      if (status.kind !== "ready") throw new Error(`Projection status is ${status.kind}`);
      return status.copies;
    } };
}

it.each(["sha1", "sha256"] as const)("lists a copy only while it holds an edit, with %s blob ids", async format => {
  const h = await replacedFile(format);
  expect(await h.copies()).toEqual([]);
  await writeFile(h.aside, renderStampedFile({ content: "late aside edit\n", stamp: h.stamp }));
  expect(await h.copies()).toEqual([h.listed]);
  await rm(h.aside);
  expect(await h.copies()).toEqual([]);
});

it("lists a copy replaced by a folder", async () => {
  const h = await replacedFile();
  await rm(h.aside);
  await mkdir(h.aside);
  expect(await h.copies()).toEqual([h.listed]);
});

it("lists a withheld copy that holds no edit", async () => {
  const h = await replacedFile();
  await writeProjectionIndex(h.location, { ...h.index, withheldCopies: [h.listed.copy] });
  expect(await h.copies()).toEqual([{ ...h.listed, withheld: true }]);
});

it("lists a copy it cannot read, but not one deleted while it was being read", async () => {
  const h = await replacedFile();
  reading.failure = "EACCES";
  expect(await h.copies()).toEqual([h.listed]);
  reading.failure = "ENOENT";
  expect(await h.copies()).toEqual([]);
});
