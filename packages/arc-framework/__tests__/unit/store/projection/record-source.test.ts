/** A projection round retains its source answers while later rounds observe landed changes. */
import { expect, it } from "vitest";
import type { ReadOnlyStore } from "../../../../src/lib/store/contract.js";
import { createProjectionReadMemo, type ProjectionSource } from "../../../../src/lib/store/projection/record-source.js";
import { createReferenceFixture } from "../../../helpers/store/reference-fixture.js";
import { seed, success, update } from "../../../helpers/store/suite-tools.js";

it("keeps an observed record for one round and accepts writable and read-only stores directly", async () => {
  const h = createReferenceFixture();
  const original = await seed(h, h.reference("personal/document"));
  const round = createProjectionReadMemo(h.store);
  expect(success(await round.read({ reference: original.reference }))).toEqual(original);
  success(await h.store.write(update(h, original, "next round\n")));
  expect(success(await round.read({ reference: original.reference }))).toEqual(original);
  const readOnly: ReadOnlyStore = h.store;
  expect(success(await createProjectionReadMemo(readOnly).read({ reference: original.reference })).content).toBe("next round\n");
});

it("answers the version from the read of it with the documents, so a round asks the store once and has one state", async () => {
  const h = createReferenceFixture(), first = success(await h.store.version()), asked: string[] = [];
  const documents = [{ kind: "project-vector/direction" as const, owner: "project", tip: "0123456789abcdef0123456789abcdef01234567" }];
  const source: ProjectionSource = { read: input => h.store.read(input), list: input => h.store.list(input), changes: input => h.store.changes(input),
    version: () => { asked.push("version"); return h.store.version(); },
    versionWithDocuments: async () => { asked.push("with documents"); return { status: "ok", result: { version: first, documents } }; } };
  const round = createProjectionReadMemo(source);
  expect(await round.versionWithDocuments?.()).toEqual({ status: "ok", result: { version: first, documents } });
  await seed(h, h.reference("personal/document"));
  expect(await round.version()).toEqual({ status: "ok", result: first });
  expect(await round.versionWithDocuments?.()).toEqual({ status: "ok", result: { version: first, documents } });
  expect(asked).toEqual(["with documents"]);
});
