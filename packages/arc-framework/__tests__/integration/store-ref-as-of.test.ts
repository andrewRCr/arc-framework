import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { RecordReferenceSchema, StateVersionSchema } from "../../src/lib/store/index.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { plantRef, removeLooseObject } from "../helpers/store/ref-plant.js";
import { capturedEntries } from "../helpers/store/ref-fixture-plant.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { canonicalize } from "../../src/lib/kernel/canonical/canonical-json.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { makeGitExec } from "../helpers/integration.js";
import { gitReads, type GitReads } from "../helpers/store/objects-read.js";
import { createRefFixture, type RefConformanceFixture } from "../helpers/store/ref-fixture.js";
import { retireUnit } from "../helpers/store/retired-units.js";
import { fixtureRenameProvenance, seed, success, update } from "../helpers/store/suite-tools.js";

describe("reads from saved ref manifests", () => {
  it("returns earlier record bytes and a listing token's complete saved family", async () => {
    const f = await createRefFixture();
    const first = await seed(f, f.reference("personal/document"), "first\n");
    const second = await seed(f, f.reference("personal/document", "two"), "second\n");
    const listing = success(await f.store.list({ family: "personal" }));
    if (listing.status !== "complete" || !listing.asOf) throw new Error("Expected a retained listing manifest");
    const asOf = await f.settle();
    expect(listing.asOf).toBe(asOf);
    success(await f.store.write(update(f, first, "later\n")));
    success(await f.store.write({ action: "remove", reference: second.reference, expected: second.version,
      provenance: { verb: "remove", lifecycleAction: "remove" } }));
    const third = await seed(f, f.reference("personal/document", "three"), "third\n");
    expect(success(await f.store.read({ reference: first.reference, asOf }))).toEqual(first);
    expect(success(await f.store.read({ reference: second.reference, asOf: listing.asOf }))).toEqual(second);
    expect(await f.store.read({ reference: third.reference, asOf })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    expect(success(await f.store.list({ family: "personal", asOf }))).toEqual(listing);
  });
  it.each(["list", "read"] as const)("%s a saved project inbox record with no more to read after many more units retire", async operation => {
    const f = await createRefFixture();
    await seed(f, f.reference("project-registry/identity"));
    const { reference } = await seed(f, f.reference("project-inbox/inbox")), receipt = await seed(f, f.reference("project-inbox/routing-receipt"));
    const measured = async (): Promise<GitReads> => {
      const asOf = await f.settle();
      return gitReads(f.ports, async store => {
        if (operation === "read") expect(success(await store.read({ reference: receipt.reference, asOf }))).toEqual(receipt);
        else expect(success(await store.list({ family: "project-inbox", asOf }))).toMatchObject({ status: "complete", missed: false, records: [{ reference }, receipt] });
      });
    };
    await retireUnit(f, "first");
    const few = await measured();
    expect(few.objects).toBeGreaterThan(0);
    for (const suffix of ["second", "third", "fourth", "fifth", "sixth"]) await retireUnit(f, suffix);
    expect(await measured()).toEqual(few);
  });

  it("refuses an unavailable manifest and admits rebuilding from current state", async () => {
    const f = await createRefFixture();
    const record = await seed(f, f.reference("personal/document"));
    const asOf = StateVersionSchema.parse("f".repeat(40));
    for (const result of [await f.store.read({ reference: record.reference, asOf }), await f.store.list({ family: "personal", asOf })]) {
      expect(result).toMatchObject({ status: "refused", refusal: { code: "state-unresolvable", stateVersion: asOf,
        historyRefs: [], remedy: { text: expect.stringMatching(/rebuild.*current/iu) } } });
    }
    const rebuilt = await f.settle();
    expect(success(await f.store.read({ reference: record.reference, asOf: rebuilt }))).toEqual(record);
  });

  it.each([true, false])("confines another clone's manifest to this identity with own ref included %s", async (ownIncluded) => {
    const f = await createRefFixture();
    const own = await seed(f, f.reference("personal/document"), "earlier own bytes");
    f.identity("other");
    const other = await seed(f, RecordReferenceSchema.parse({ ...own.reference, owner: { type: "person", name: "other" } }), "other bytes");
    f.identity("test-user");
    const git = makeGitExec(f.root), foreignRef = "refs/arc/user/other/personal";
    const foreignTip = (await git("git", ["rev-parse", foreignRef])).stdout;
    const ownTip = (await git("git", ["rev-parse", "refs/arc/user/test-user/personal"])).stdout;
    const manifest = await plantRef(f.root, "refs/test/foreign-manifest", [
      { path: "user/other/personal", mode: "160000", oid: foreignTip },
      ...(ownIncluded ? [{ path: "user/test-user/personal", mode: "160000" as const, oid: ownTip }] : []),
    ]);
    const asOf = StateVersionSchema.parse(manifest.tree);
    await git("git", ["update-ref", "-d", foreignRef]);
    await removeLooseObject(f.root, foreignTip);
    success(await f.store.write(update(f, own, "current own bytes")));
    expect(await f.store.read({ reference: other.reference, asOf })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    const listing = success(await f.store.list({ family: "personal", asOf }));
    if (ownIncluded) {
      expect(success(await f.store.read({ reference: own.reference, asOf }))).toEqual(own);
      expect(listing).toMatchObject({ status: "complete", records: [own], missed: false, asOf });
    } else {
      expect(await f.store.read({ reference: own.reference, asOf })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
      expect(listing).toEqual({ status: "absent", asOf });
    }
  });

  it.each((["default", "separate"] as const).flatMap(layout => (["work-item/meta", "cohort/document"] as const).map(kind => ({ layout, kind }))))(
    "preserves the archive producer's missing-tree route for saved $kind in $layout", async ({ layout, kind }) => {
    const f = await createRefFixture({}, layout), quarter = ArchiveQuarterSchema.parse("2026-q4");
    const record = await seed(f, f.reference(kind));
    success(await f.store.write({ ...update(f, record, record.content), placement: { kind: "completed", quarter } }));
    const closed = success(await f.store.read({ reference: record.reference })), asOf = await f.settle();
    const archive = `refs/arc/archive/${quarter}`, scope = f.gitDir ? [`--git-dir=${f.gitDir}`] : [];
    const tree = (await f.ports.exec("git", [...scope, "rev-parse", `${archive}^{tree}`])).stdout.trim();
    const bytes = (await f.ports.rawExec([...scope, "cat-file", "tree", tree])).stdout;
    await removeLooseObject(f.root, tree, f.gitDir);
    for (const result of [await f.store.read({ reference: record.reference, asOf }), await f.store.list({ family: kind === "cohort/document" ? "cohort" : "work-item", asOf })]) {
      expect(result).toMatchObject({ status: "refused", refusal: {
        code: "state-unresolvable", class: "recoverable", stateVersion: asOf, historyRefs: [],
        condition: expect.stringContaining(archive), remedy: { text: expect.stringMatching(/restore|fetch/iu) },
      } });
    }
    const restored = await f.ports.rawExec([...scope, "hash-object", "-t", "tree", "-w", "--stdin"], { input: bytes });
    expect(Buffer.from(restored.stdout).toString().trim()).toBe(tree);
    expect(success(await f.store.read({ reference: record.reference, asOf }))).toEqual(closed);
    expect(success(await f.store.list({ family: kind === "cohort/document" ? "cohort" : "work-item", asOf })))
      .toMatchObject({ status: "complete", records: [closed], missed: false });
  });

  it.each(["work-item/meta", "cohort/document"] as const)("names missing ended %s history and admits restored objects", async (kind) => {
    const f = await createRefFixture();
    const record = await seed(f, f.reference(kind));
    const asOf = await f.settle();
    const uid = "uid" in record.reference.owner ? record.reference.owner.uid : undefined;
    const family = kind === "cohort/document" ? "cohort" : "work-item";
    const live = `refs/arc/${family === "cohort" ? "cohort" : "work"}/${uid}`, git = makeGitExec(f.root);
    const tip = (await git("git", ["rev-parse", live])).stdout;
    const bytes = (await f.ports.rawExec(["cat-file", "commit", tip])).stdout;
    success(await f.store.write({ ...update(f, record, record.content), placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }));
    await removeLooseObject(f.root, tip);
    const history = live.replace("refs/arc/", "refs/arc/history/");
    for (const result of [await f.store.read({ reference: record.reference, asOf }), await f.store.list({ family, asOf })]) {
      expect(result).toMatchObject({ status: "refused", refusal: { code: "state-unresolvable", stateVersion: asOf,
        historyRefs: [history], remedy: { text: expect.stringMatching(/(?:restore|fetch).*retry/iu) } } });
    }
    await f.ports.rawExec(["hash-object", "-t", "commit", "-w", "--stdin"], { input: bytes });
    expect(success(await f.store.read({ reference: record.reference, asOf }))).toEqual(record);
  });

  it("reads an older live tip after archive and reopen and ignores later names and roles", async () => {
    const f = await createRefFixture();
    const original = await seed(f, f.reference("work-item/record"));
    const asOf = await f.settle();
    success(await f.store.write({ ...update(f, original, original.content), placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }));
    const closed = success(await f.store.read({ reference: original.reference }));
    const endedAsOf = await f.settle();
    success(await f.store.write({ ...update(f, closed, closed.content), placement: { kind: "active" } }));
    const reopened = success(await f.store.read({ reference: original.reference }));
    const reference = RecordReferenceSchema.parse({ ...reopened.reference, kind: "work-item/meta", owner: { ...reopened.reference.owner, name: "renamed" } });
    success(await f.store.write({ ...update(f, reopened, reopened.content), reference }));
    for (const handle of [original.reference, reference]) {
      expect(success(await f.store.read({ reference: handle, asOf }))).toEqual(original);
      expect(success(await f.store.read({ reference: handle, asOf: endedAsOf }))).toEqual(closed);
    }
    expect(success(await f.store.list({ family: "work-item", asOf }))).toMatchObject({ status: "complete", records: [original], missed: false });
  });

  it("needs no unrelated quarter tip when the manifest directly names the live owner", async () => {
    const f = await createRefFixture();
    const other = await seed(f, f.reference("work-item/meta", "other"));
    const quarter = ArchiveQuarterSchema.parse("2026-q4");
    success(await f.store.write({ ...update(f, other, other.content), placement: { kind: "completed", quarter } }));
    const record = await seed(f, f.reference("work-item/meta"));
    const asOf = await f.settle();
    const tip = (await makeGitExec(f.root)("git", ["rev-parse", `refs/arc/archive/${quarter}`])).stdout;
    await removeLooseObject(f.root, tip);
    expect(success(await f.store.read({ reference: record.reference, asOf }))).toEqual(record);
    expect(success(await f.store.list({ family: "work-item", owner: record.reference.owner, asOf })))
      .toMatchObject({ status: "complete", records: [record], missed: false, asOf });
  });

  it.each(["live", "quarter"] as const)("resolves a saved exact name before an unrelated missing %s tip", async location => {
    const f = await createRefFixture();
    const other = await seed(f, f.reference("work-item/meta", "other"));
    const quarter = ArchiveQuarterSchema.parse("2026-q4");
    if (location === "quarter") success(await f.store.write({ ...update(f, other, other.content), placement: { kind: "completed", quarter } }));
    const record = await seed(f, f.reference("work-item/meta"));
    const asOf = await f.settle();
    const ref = location === "quarter" ? `refs/arc/archive/${quarter}` : expandStoredPath(other.reference).ref;
    const git = makeGitExec(f.root), tip = (await git("git", ["rev-parse", ref])).stdout.trim();
    const bytes = (await f.ports.rawExec(["cat-file", "commit", tip])).stdout;
    await removeLooseObject(f.root, tip);
    const byName = RecordReferenceSchema.parse({ ...record.reference, owner: { type: "work-item", name: record.reference.owner.name } });
    expect(success(await f.store.read({ reference: byName, asOf }))).toEqual(record);
    expect(await f.store.list({ family: "work-item", asOf })).toMatchObject({ status: "refused", refusal: {
      code: "state-unresolvable", stateVersion: asOf } });
    const absent = RecordReferenceSchema.parse({ ...byName, owner: { type: "work-item", name: "absent" } });
    expect(await f.store.read({ reference: absent, asOf })).toMatchObject({ status: "refused", refusal: {
      code: "state-unresolvable", stateVersion: asOf } });
    await f.ports.rawExec(["hash-object", "-t", "commit", "-w", "--stdin"], { input: bytes });
    expect(success(await f.store.list({ family: "work-item", asOf }))).toMatchObject({ status: "complete", missed: false });
    expect(await f.store.read({ reference: absent, asOf })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
  });

  it("names the historical remedy for a saved name read through a damaged quarter folder", async () => {
    const f = await createRefFixture(), quarter = ArchiveQuarterSchema.parse("2026-q4");
    const record = await seed(f, f.reference("work-item/meta"));
    success(await f.store.write({ ...update(f, record, record.content), placement: { kind: "completed", quarter } }));
    const archive = `refs/arc/archive/${quarter}`;
    const parent = (await makeGitExec(f.root)("git", ["rev-parse", archive])).stdout.trim();
    await plantRef(f.root, archive, (await capturedEntries(f, archive)).map((entry) => entry.path.includes("/metadata-")
      ? { path: entry.path, content: "not metadata" } : entry), { parents: [parent] });
    const asOf = await f.settle();
    const byName = RecordReferenceSchema.parse({ ...record.reference, owner: { type: "work-item", name: record.reference.owner.name } });
    expect(await f.store.read({ reference: byName, asOf })).toMatchObject({ status: "refused", refusal: { code: "namespace-corrupt",
      namespace: archive, remedy: { text: expect.stringMatching(/historical|ancestor/iu) } } });
  });

  it("binds saved project inbox reads and ownerless listings to the saved project identity", async () => {
    const f = await createRefFixture();
    const identity = await seed(f, f.reference("project-registry/identity"));
    const inbox = await seed(f, f.reference("project-inbox/inbox"));
    const asOf = await f.settle();
    success(await f.store.write({ action: "remove", reference: identity.reference, expected: identity.version,
      provenance: { verb: "remove", lifecycleAction: "remove" } }));
    const replacement = await seed(f, f.reference("project-registry/identity"), JSON.stringify({ projectId: randomUUID() }));
    expect(replacement.reference.owner).not.toEqual(identity.reference.owner);
    expect(success(await f.store.read({ reference: inbox.reference, asOf }))).toEqual(inbox);
    expect(success(await f.store.list({ family: "project-inbox", asOf })))
      .toMatchObject({ status: "complete", records: [inbox], missed: false, asOf });
  });

});

const lifecycleKinds = ["work-item/meta", "cohort/document"] as const;
const olderQuarter = ArchiveQuarterSchema.parse("2026-q3"), quarter = ArchiveQuarterSchema.parse("2026-q4");

function named(record: StoreRecord, name: string = record.reference.owner.name) {
  return RecordReferenceSchema.parse({ ...record.reference, owner: { type: record.reference.owner.type, name } });
}

/** open a second store on the fixture's repository that keeps every object ID it asks Git for */
function watchedStore(f: RefConformanceFixture) {
  const asked = new Set<string>();
  const watch = (text: string) => { for (const [oid] of text.matchAll(/\b[0-9a-f]{40}\b/gu)) asked.add(oid); };
  const store = createRefStore({ ...f.ports, rawExec: (args, options) => {
    watch(args.join(" "));
    if (options?.input) watch(typeof options.input === "string" ? options.input : new TextDecoder().decode(options.input));
    return f.ports.rawExec(args, options);
  } });
  return { store, asked };
}

describe.each(lifecycleKinds)("saved %s reads by name", kind => {
  const ended = (at: typeof quarter) => ({ kind: "completed" as const, quarter: at });
  /** seed an owner whose record differs from the target's, so the two never share one stored object */
  const seedOther = (f: RefConformanceFixture, name: string, of: typeof kind | "work-item/record" = kind) =>
    seed(f, f.reference(of, name), f.content(f.reference(of, name), "changed"));
  const blobOf = async (f: RefConformanceFixture, content: string) => {
    const result = await f.ports.rawExec(["hash-object", "--stdin"], { input: new TextEncoder().encode(content) });
    return new TextDecoder().decode(result.stdout).trim();
  };
  const tipOf = async (f: RefConformanceFixture, ref: string) => (await makeGitExec(f.root)("git", ["rev-parse", ref])).stdout.trim();
  const archive = async (f: RefConformanceFixture, record: StoreRecord, at: typeof quarter) => {
    success(await f.store.write({ ...update(f, record, record.content), placement: ended(at) }));
    return success(await f.store.read({ reference: record.reference }));
  };
  /** give a live owner another owner's name outside the store, which refuses to create that state itself */
  const plantName = async (f: RefConformanceFixture, record: StoreRecord, name: string, primary: "kept" | "lost") => {
    const from = expandStoredPath(record.reference);
    const to = expandStoredPath(RecordReferenceSchema.parse({ ...record.reference, owner: { ...record.reference.owner, name } }));
    const parent = await tipOf(f, from.ref);
    const metadata = JSON.parse((await makeGitExec(f.root)("git", ["show", `${parent}:${from.metadataPath}`])).stdout) as object;
    const entries = (await capturedEntries(f, from.ref)).flatMap(entry => {
      if (entry.path === from.metadataPath) return [{ path: to.metadataPath, content: canonicalize({ ...metadata, slug: name }) }];
      if (entry.path !== from.path) return [entry];
      return [{ ...entry, path: primary === "kept" ? to.path : `${to.root}conflicts/left-over.json` }];
    });
    await plantRef(f.root, from.ref, entries, { parents: [parent] });
  };

  it("reads a live owner without opening an archived quarter or another owner's records", async () => {
    const f = await createRefFixture();
    await archive(f, await seedOther(f, "ended"), quarter);
    const others = [await seedOther(f, "other"), await seedOther(f, "errand", "work-item/record")];
    const target = await seed(f, f.reference(kind));
    const asOf = await f.settle(), { store, asked } = watchedStore(f);

    expect(success(await store.read({ reference: named(target), asOf }))).toEqual(target);
    expect(asked).toContain(await blobOf(f, target.content));
    expect(asked).not.toContain(await tipOf(f, `refs/arc/archive/${quarter}`));
    for (const record of others) expect(asked).not.toContain(await blobOf(f, record.content));
  });

  it("reads an archived owner without opening another owner's records", async () => {
    const f = await createRefFixture();
    const others = [await seedOther(f, "live"), await seedOther(f, "live-errand", "work-item/record"),
      await archive(f, await seedOther(f, "other"), olderQuarter),
      await archive(f, await seedOther(f, "ended-errand", "work-item/record"), olderQuarter)];
    const target = await archive(f, await seed(f, f.reference(kind)), quarter);
    const asOf = await f.settle(), { store, asked } = watchedStore(f);

    expect(success(await store.read({ reference: named(target), asOf }))).toEqual(target);
    expect(asked).toContain(await blobOf(f, target.content));
    for (const record of others) expect(asked).not.toContain(await blobOf(f, record.content));
  });

  it("selects the owner that held the name then, whatever holds it now", async () => {
    const f = await createRefFixture();
    const original = await seed(f, f.reference(kind));
    const successor = await seed(f, f.reference(kind, "two"));
    const asOf = await f.settle();
    const archived = await archive(f, original, quarter);
    const archivedAsOf = await f.settle();
    const renamed = RecordReferenceSchema.parse({ ...successor.reference,
      owner: { ...successor.reference.owner, name: original.reference.owner.name } });
    success(await f.store.write({ ...update(f, successor, successor.content), reference: renamed, provenance: fixtureRenameProvenance }));
    const renamedAsOf = await f.settle();

    expect(success(await f.store.read({ reference: named(original), asOf }))).toEqual(original);
    expect(success(await f.store.read({ reference: named(original), asOf: archivedAsOf }))).toEqual(archived);
    expect(success(await f.store.read({ reference: named(original), asOf: renamedAsOf })))
      .toMatchObject({ reference: renamed, content: successor.content });
    expect(success(await f.store.read({ reference: named(successor), asOf: renamedAsOf })))
      .toMatchObject({ reference: renamed, content: successor.content });
  });

  it("selects an archived owner over a live one that kept the name but lost its primary record", async () => {
    const f = await createRefFixture();
    const target = await archive(f, await seed(f, f.reference(kind)), quarter);
    const remnant = await seed(f, f.reference(kind, "two"));
    await plantName(f, remnant, target.reference.owner.name, "lost");
    const asOf = await f.settle();

    expect(success(await f.store.read({ reference: named(target), asOf }))).toEqual(target);
  });

  it("refuses a name two live owners held", async () => {
    const f = await createRefFixture();
    const first = await seed(f, f.reference(kind)), second = await seed(f, f.reference(kind, "two"));
    await plantName(f, second, first.reference.owner.name, "kept");
    const asOf = await f.settle();

    expect(await f.store.read({ reference: named(first), asOf })).toMatchObject({ status: "refused", refusal: { code: "ambiguous-match" } });
    expect(success(await f.store.read({ reference: first.reference, asOf }))).toEqual(first);
  });
});
