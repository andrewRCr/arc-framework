import { expect, it } from "vitest";

import { createRefStore, RecordReferenceSchema, runStoreConflict } from "../../src/lib/store/index.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { createRefFixture } from "../helpers/store/ref-fixture.js";
import { removeLooseObject } from "../helpers/store/ref-plant.js";
import { seed, success, update } from "../helpers/store/suite-tools.js";
import { timeLimit } from "../helpers/time-limit.js";

it.each(["default", "separate"] as const)("returns a live conflict's Missing history unchanged without pulling in %s", async layout => {
  const f = await createRefFixture({}, layout);
  if (f.gitDir) await f.ports.exec("git", [`--git-dir=${f.gitDir}`, "config", "remote.backing.arc-state", "push"]);
  const base = await seed(f, f.reference("work-item/companion"), "base\n");
  success(await f.store.write(update(f, base, "current\n")));
  const changed = success(await f.store.write(update(f, base, "incoming\n")));
  expect(changed.conflicts).toHaveLength(1);
  const conflict = changed.conflicts[0];
  if (conflict?.kind !== "work-item/conflict-record" || conflict.owner.type !== "work-item" || !conflict.owner.uid) {
    throw new Error("Expected a genuine work-item conflict");
  }
  const input = { uid: conflict.owner.uid, kind: conflict.kind, id: String(conflict.key) };
  const home = expandStoredPath(conflict), scope = f.gitDir ? [`--git-dir=${f.gitDir}`] : [];
  const oid = (await f.ports.exec("git", [...scope, "rev-parse", `${home.ref}:${home.path}`])).stdout.trim();
  const bytes = (await f.ports.rawExec([...scope, "cat-file", "blob", oid])).stdout;
  await removeLooseObject(f.root, oid, f.gitDir);
  const operand = RecordReferenceSchema.parse({ ...conflict, owner: { ...conflict.owner, name: input.uid } });
  const original = await f.store.history({ reference: operand });
  expect(original).toMatchObject({ status: "refused", refusal: {
    code: "state-unresolvable", historyRefs: [], remedy: { text: expect.stringMatching(/restore|fetch/iu) },
  } });
  const ports = { ...f.ports, exec: async (...args: Parameters<typeof f.ports.exec>) => {
    if (args[1].includes("fetch")) throw new Error("An empty history route must not fetch");
    return f.ports.exec(...args);
  } };
  expect(await runStoreConflict(ports, input)).toEqual(original);
  const restored = await f.ports.rawExec([...scope, "hash-object", "-t", "blob", "-w", "--stdin"], { input: bytes });
  expect(Buffer.from(restored.stdout).toString().trim()).toBe(oid);
  expect(success(await runStoreConflict(ports, input))).toMatchObject({ status: "present", reference: conflict });
}, timeLimit("derived65685ms"));

it("preserves the point-read refusal and its separate history diagnostic listing in a batch", async () => {
  const f = await createRefFixture();
  const reference = f.reference("work-item/companion");
  const base = await seed(f, reference, "base\n");
  success(await f.store.write(update(f, base, "current\n")));
  const { conflicts } = success(await f.store.write(update(f, base, "incoming\n")));
  const [conflict] = conflicts;
  if (!conflict) throw new Error("Expected a conflict");
  const home = expandStoredPath(conflict);
  const oid = (await f.ports.exec("git", ["rev-parse", `${home.ref}:${home.path}`])).stdout.trim();
  await removeLooseObject(f.root, oid);
  const listings: string[][] = [];
  const store = createRefStore({ ...f.ports, rawExec: (args, options) => {
    if (args.includes("for-each-ref")) listings.push([...args]);
    return f.ports.rawExec(args, options);
  } });
  const single = await store.read({ reference });
  expect(single).toMatchObject({ status: "refused", refusal: {
    code: "state-unresolvable", historyRefs: [], remedy: { text: expect.stringMatching(/restore|fetch/iu) },
  } });
  const singleListings = listings.splice(0);
  expect(singleListings).toHaveLength(2);
  expect(singleListings[0]).toContain("--exclude=refs/arc/history/");
  expect(singleListings[1]).not.toContain("--exclude=refs/arc/history/");
  if (!store.readMany) throw new Error("Expected a batched ref reader");
  const absent = f.reference("work-item/companion", "absent");
  const expected = await store.read({ reference: absent });
  listings.length = 0;
  expect(await store.readMany({ references: [absent, reference, absent] })).toEqual([expected, single, expected]);
  expect(listings).toEqual(singleListings);
});
