import { clashRepair } from "../../src/lib/store/clash-repair.js";
import { describe, expect, it } from "vitest";
import { createRefReadFixture } from "../helpers/store/ref-read.js";
import { plantRef, removeLooseObject, type PlantTreeEntry } from "../helpers/store/ref-plant.js";
import { success } from "../helpers/store/suite-tools.js";
import { RecordReferenceSchema } from "../../src/lib/store/index.js";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { createRefFixture } from "../helpers/store/ref-fixture.js";
import { makeGitExec } from "../helpers/integration.js";
import { seed, update } from "../helpers/store/suite-tools.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { createRefStore, withRefReadSession } from "../../src/lib/store/create.js";
import { lookupByRoute, pointReadRoutes, withPointReadRoutes } from "../helpers/store/point-read-routes.js";

const firstUid = "00000000-0000-4000-8000-000000000001";
const secondUid = "00000000-0000-4000-8000-000000000002";
const thirdUid = "00000000-0000-4000-8000-000000000003";

async function plantOwner(root: string, uid: string, name: string, formerSlugs: string[] = [], kind: "work-item/meta" | "cohort/document" = "work-item/meta") {
  const cohort = kind === "cohort/document";
  const reference = RecordReferenceSchema.parse({ owner: { type: cohort ? "cohort" : "work-item", name, uid }, kind });
  const ref = `refs/arc/${cohort ? "cohort" : "work"}/${uid}`;
  await plantRef(root, ref, [
    { path: `metadata-${uid}.json`, content: JSON.stringify({ formatVersion: 1, formats: {}, slug: name, formerSlugs,
      ...(cohort ? {} : { primary: { role: kind, placement: { kind: "active" } } }) }) },
    { path: `${cohort ? "cohort" : "meta"}-${name}.md`, content: cohort ? `# Cohort: ${name}\n` : makeMetaFixture(name) },
  ]);
  return reference;
}

describe("lookup over live state refs", () => {
  it.each(withPointReadRoutes([["current"], ["former"]] as const))("resolves a live primary by its %s slug (%s)", async (match, route) => {
    const f = await createRefReadFixture();
    const reference = await plantOwner(f.root, firstUid, "alpha", ["before-alpha"]);
    const slug = SlugSchema.parse(match === "current" ? "alpha" : "before-alpha");
    expect(success(await lookupByRoute(f, route, slug))).toEqual({ reference });
  });

  it.each(pointReadRoutes)("ranks a cohort current slug above a work item's former slug (%s)", async (route) => {
    const f = await createRefReadFixture();
    const work = await plantOwner(f.root, firstUid, "alpha", ["beta"]);
    const reference = await plantOwner(f.root, secondUid, "beta", [], "cohort/document");
    const slug = SlugSchema.parse("beta");
    const live = await lookupByRoute(f, route, slug);
    expect(success(live)).toEqual({ reference });
    const typed = RecordReferenceSchema.parse({ ...work, owner: { type: "work-item", name: slug } });
    const liveRead = await f.store.read({ reference: typed });
    expect(success(liveRead).reference).toEqual(work);
    await withRefReadSession(f.ports, async store => {
      expect.soft(await store.lookup({ kind: "slug", slug })).toEqual(live);
      expect(await store.read({ reference: typed })).toEqual(liveRead);
    });
  });

  it.each(withPointReadRoutes([["current"], ["former"]] as const))("resolves a cohort-only %s slug (%s)", async (match, route) => {
    const f = await createRefReadFixture();
    const reference = await plantOwner(f.root, thirdUid, "gamma", ["before-gamma"], "cohort/document");
    const slug = SlugSchema.parse(match === "current" ? "gamma" : "before-gamma");
    expect(success(await lookupByRoute(f, route, slug))).toEqual({ reference });
  });

  it.each(pointReadRoutes)("does not claim a live slug from retained metadata without its primary path (%s)", async (route) => {
    const f = await createRefReadFixture();
    await plantRef(f.root, `refs/arc/work/${firstUid}`, [
      { path: `metadata-${firstUid}.json`, content: JSON.stringify({ formatVersion: 1, formats: {}, slug: "alpha",
        primary: { role: "work-item/meta", placement: { kind: "active" } } }) },
      { path: "extra-alpha.md", content: "Retained companion.\n" },
    ]);
    const slug = SlugSchema.parse("alpha");
    const live = await lookupByRoute(f, route, slug);
    expect(live).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    const reference = RecordReferenceSchema.parse({ owner: { type: "work-item", name: slug }, kind: "work-item/companion", key: "extra" });
    const liveRead = await f.store.read({ reference });
    expect(success(liveRead)).toMatchObject({ reference: { owner: { uid: firstUid } }, content: "Retained companion.\n" });
    await withRefReadSession(f.ports, async store => {
      expect.soft(await store.lookup({ kind: "slug", slug })).toEqual(live);
      expect(await store.read({ reference })).toEqual(liveRead);
    });
  });

  it.each(withPointReadRoutes([["current"], ["former"]] as const))("names both owners when the highest %s-slug tier is ambiguous (%s)", async (tier, route) => {
    const f = await createRefReadFixture();
    const first = await plantOwner(f.root, firstUid, tier === "current" ? "shared" : "alpha", ["shared"]);
    const second = await plantOwner(f.root, secondUid, tier === "current" ? "shared" : "beta", ["shared"]);
    const slug = SlugSchema.parse("shared");
    const live = await lookupByRoute(f, route, slug);
    expect(live).toMatchObject({ status: "refused", refusal: {
      code: "ambiguous-match", tie: { liveness: "live", name: tier }, candidates: expect.arrayContaining([first, second]),
      remedy: clashRepair([first, second], { liveness: "live", name: tier }),
    } });
    const reference = RecordReferenceSchema.parse({ ...first, owner: { type: "work-item", name: slug } });
    const liveRead = await f.store.read({ reference });
    await withRefReadSession(f.ports, async store => {
      expect.soft(await store.lookup({ kind: "slug", slug })).toEqual(live);
      expect(await store.read({ reference })).toEqual(liveRead);
    });
  });

  it.each(["uid", "slug"])("resolves a lineage origin by %s from registry metadata and path presence", async (match) => {
    const f = await createRefReadFixture();
    const reference = RecordReferenceSchema.parse({ owner: { type: "work-item", name: "origin", uid: firstUid }, kind: "lineage/transition" });
    await plantRef(f.root, "refs/arc/project/registry", [
      { path: "metadata-registry.json", content: JSON.stringify({ formatVersion: 1, formats: {}, lineage: { [firstUid]: "origin", [secondUid]: "absent-origin" } }) },
      { path: `lineage/${firstUid}.json`, content: JSON.stringify({ schemaVersion: 2, origin: { name: "origin", uid: firstUid }, kind: "abandon", successors: [], incoming: [] }) },
    ]);
    expect(success(await f.store.lookup({ kind: "lineage", origin: match === "uid" ? firstUid : SlugSchema.parse("origin") }))).toEqual({ reference });
    expect(await f.store.lookup({ kind: "lineage", origin: secondUid })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
  });

  it("treats a lineage UUID as its path coordinate when another origin uses that UUID as its slug", async () => {
    const f = await createRefReadFixture();
    await plantRef(f.root, "refs/arc/project/registry", [
      { path: "metadata-registry.json", content: JSON.stringify({ formatVersion: 1, formats: {}, lineage: { [firstUid]: "origin", [secondUid]: firstUid } }) },
      ...[[firstUid, "origin"], [secondUid, firstUid]].map(([uid, name]) => ({ path: `lineage/${uid}.json`,
        content: JSON.stringify({ schemaVersion: 2, origin: { uid, name }, kind: "abandon", successors: [], incoming: [] }) })),
    ]);
    expect(success(await f.store.lookup({ kind: "lineage", origin: firstUid })).reference).toEqual(RecordReferenceSchema.parse({
      owner: { type: "work-item", name: "origin", uid: firstUid }, kind: "lineage/transition",
    }));
  });

  it.each(withPointReadRoutes([["files"], ["reftable"]] as const))("reuses unchanged metadata and reloads changed tips (%s, %s)", async (format, route) => {
    const f = await createRefReadFixture(format);
    const first = await plantOwner(f.root, firstUid, "alpha");
    await plantOwner(f.root, secondUid, "beta", [], "cohort/document");
    const start = f.processes();
    expect(success(await lookupByRoute({ store: createRefStore(f.ports) }, route, SlugSchema.parse("alpha")))).toEqual({ reference: first });
    if (route === "single") expect(f.processes() - start).toBe(2);
    expect(success(await lookupByRoute(f, route, SlugSchema.parse("alpha")))).toEqual({ reference: first });
    if (route === "single") expect(f.processes() - start).toBe(3);
    const renamed = await plantOwner(f.root, firstUid, "renamed", ["alpha"]);
    expect(success(await lookupByRoute(f, route, SlugSchema.parse("alpha")))).toEqual({ reference: renamed });
    if (route === "single") expect(f.processes() - start).toBe(5);
  });

  it.each(pointReadRoutes)("does not retain a failed metadata scan after its missing object is restored at the same tip (%s)", async (route) => {
    const f = await createRefReadFixture();
    const reference = await plantOwner(f.root, firstUid, "alpha");
    const query = `refs/arc/work/${firstUid}:metadata-${firstUid}.json`;
    const metadata = (await f.exec("git", ["show", query])).stdout;
    const oid = (await f.exec("git", ["rev-parse", query])).stdout;
    await removeLooseObject(f.root, oid);
    const slug = SlugSchema.parse("alpha");
    expect(await lookupByRoute(f, route, slug)).toMatchObject({ status: "refused", refusal: { code: "state-unresolvable", class: "recoverable",
      historyRefs: [], remedy: { text: expect.stringMatching(/restore|fetch/iu) },
    } });
    await f.execInput(["hash-object", "-w", "--stdin"], metadata);
    expect(success(await lookupByRoute(f, route, slug))).toEqual({ reference });
  });
  const cohortPriorities = [
    { name: "live cohort above completed current name", metaCompleted: true, cohortCompleted: false, winner: "cohort" },
    { name: "live current name above live cohort", metaCompleted: false, cohortCompleted: false, winner: "meta" },
    { name: "completed current name above completed cohort", metaCompleted: true, cohortCompleted: true, winner: "meta" },
  ] as const;
  it.each(cohortPriorities.flatMap((scenario) => pointReadRoutes.map((route) => ({ ...scenario, route }))))(
    "cohort former-name priority: $name ($route)", async ({ metaCompleted, cohortCompleted, winner, route }) => {
      const f = await createRefFixture(), git = makeGitExec(f.root), quarter = ArchiveQuarterSchema.parse("2026-q4");
      const meta = await seed(f, f.reference("work-item/meta", "shared"));
      if (metaCompleted) success(await f.store.write({ ...update(f, meta, meta.content), placement: { kind: "completed", quarter } }));
      let cohort = await seed(f, f.reference("cohort/document", "renamed"));
      if (cohort.reference.owner.type !== "cohort" || !cohort.reference.owner.uid) throw new Error("Expected an allocated cohort UID");
      const ref = `refs/arc/cohort/${cohort.reference.owner.uid}`, metadataPath = `metadata-${cohort.reference.owner.uid}.json`;
      const parent = (await git("git", ["rev-parse", ref])).stdout;
      const metadata = JSON.parse((await git("git", ["show", `${ref}:${metadataPath}`])).stdout) as Record<string, unknown>;
      metadata.formerSlugs = [meta.reference.owner.name];
      const rows = (await git("git", ["ls-tree", "-r", "--format=%(objectmode)%x09%(objectname)%x09%(path)", ref])).stdout.split("\n").filter(Boolean);
      const entries = rows.map((row): PlantTreeEntry => {
        const [mode, oid, path] = row.split("\t");
        if (mode !== "100644" || !oid || !path) throw new Error("Expected a regular stored file in the Git tree");
        return path === metadataPath ? { path, content: JSON.stringify(metadata) } : { path, oid, mode };
      });
      await plantRef(f.root, ref, entries, { parents: [parent] });
      cohort = success(await f.store.read({ reference: cohort.reference }));
      if (cohortCompleted) success(await f.store.write({ ...update(f, cohort, cohort.content), placement: { kind: "completed", quarter } }));
      expect(success(await lookupByRoute(f, route, meta.reference.owner.name)).reference)
        .toEqual(winner === "cohort" ? cohort.reference : meta.reference);
    });

});
