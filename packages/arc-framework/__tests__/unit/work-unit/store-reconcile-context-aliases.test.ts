/** Artifact alias resolution through the store-backed reconcile context. */
import { expect, it, vi } from "vitest";
import { createLifecycleHarness, lifecycleSuccess } from "../../helpers/store/lifecycle-harness.js";
import { SlugSchema, type Slug } from "../../../src/lib/kernel/schema/slug.js";
import type { Store } from "../../../src/lib/store/contract.js";
import { OwnerIdentitySchema, recordReferences, type RecordReference } from "../../../src/lib/store/identity.js";
import { writeLineageRecord } from "../../../src/lib/store/kinds/lineage/writer.js";
import { writeMetaTitle } from "../../../src/lib/store/kinds/meta/writers.js";
import { batchLifecycleWrites, recordPut } from "../../../src/lib/store/lifecycle-write.js";
import type { LookupResult } from "../../../src/lib/store/lookup.js";
import type { StoreRecord } from "../../../src/lib/store/read.js";
import type { StoreResult } from "../../../src/lib/store/refusal.js";
import { planReferenceReconcile } from "../../../src/lib/work-unit/reference-reconcile.js";
import { createStoreReconcilePrepareContext } from "../../../src/lib/work-unit/store-reconcile-context.js";

async function aliasFixture(content: string) {
  const harness = createLifecycleHarness();
  const current = await harness.seedMeta("current-unit");
  await harness.seed(recordReferences["work-item/notes"](current.reference.owner), content);
  const store: Store = harness.store;
  const lookup = vi.spyOn(store, "lookup");
  const prepare = () => createStoreReconcilePrepareContext("/project", store, "current-unit", current.reference);
  return { harness, store, lookup, prepare };
}

function missingAlias(slug: Slug): StoreResult<LookupResult> {
  return { status: "refused", refusal: { code: "not-found", class: "recoverable", lookup: { kind: "slug", slug },
    condition: "No owner matches the slug.", remedy: { text: "Use a current slug." } } };
}

function matchedAlias(reference: RecordReference): StoreResult<LookupResult> {
  return { status: "ok", result: { reference } };
}

function unreadableAlias(slug: string): StoreResult<LookupResult> {
  return { status: "refused", refusal: { code: "namespace-corrupt", class: "terminal", namespace: "work-item",
    condition: `The holder of ${slug} is unreadable.`, remedy: { text: `Restore the holder of ${slug}.` } } };
}

async function renameUnit(harness: ReturnType<typeof createLifecycleHarness>, prior: StoreRecord, name: string) {
  const owner = OwnerIdentitySchema.parse({ ...prior.reference.owner, name });
  const written = lifecycleSuccess(await harness.store.write({ ...recordPut(prior, { content: writeMetaTitle(prior.content, owner.name) }),
    reference: recordReferences["work-item/meta"](owner), provenance: { verb: "rename", lifecycleAction: "rename" } }));
  return { owner, written };
}

async function retireFormerName(harness: ReturnType<typeof createLifecycleHarness>, former: string, retired: string) {
  const { owner, written } = await renameUnit(harness, await harness.seedMeta(former), retired);
  const renamed = lifecycleSuccess(await harness.store.read({ reference: written.reference }));
  lifecycleSuccess(await batchLifecycleWrites(harness.store, [
    { action: "remove", reference: renamed.reference, expected: renamed.version },
    { action: "put", reference: recordReferences["lineage/transition"](owner), expected: null,
      content: writeLineageRecord({ schemaVersion: 2, origin: { name: owner.name, ...(owner.type === "work-item" && { uid: owner.uid }) },
        kind: "abandon", successors: [], incoming: [] }) },
  ], { verb: "abandon", lifecycleAction: "abandon" }));
  return owner;
}

it.each(["_former-name_", "__former-name__", "_after former-name_", "former-name"])("finds the renamed unit mentioned as %s", async mention => {
  const content = `Follows ${mention}.\n`;
  const { harness, lookup, prepare } = await aliasFixture(content);
  const prior = await harness.seedMeta("former-name");
  await renameUnit(harness, prior, "latter-name");
  const { context } = lifecycleSuccess(await prepare());

  expect(context.additionalReferenceTransitions).toEqual([{ subject: "former-name", outcome: { kind: "rename", targetSlug: "latter-name" } }]);
  expect(planReferenceReconcile({ transitions: context.additionalReferenceTransitions ?? [], artifacts: [{ path: "notes-current-unit.md", content }] }).advisories)
    .toMatchObject([{ subject: "former-name", suggestedDisposition: "review-rename" }]);
  expect(lookup).not.toHaveBeenCalledWith({ kind: "slug", slug: "ollows" });
});

it("keeps both terminal alias targets in prose while refusing only the ambiguous origin", async () => {
  const { harness, prepare } = await aliasFixture("Shared name: retired-alias\n");
  await retireFormerName(harness, "retired-alias", "retired-first");
  await retireFormerName(harness, "retired-alias", "retired-second");
  const { context } = lifecycleSuccess(await prepare());

  expect.soft(await context.queryDisposition?.({ origin: "retired-alias", dependentSlug: "current-unit" }))
    .toEqual({ status: "ambiguous" });
  expect.soft(await context.queryDisposition?.({ origin: "retired-first", dependentSlug: "current-unit" }))
    .toEqual({ status: "unique", disposition: { kind: "abandoned" } });
  expect(context.additionalReferenceTransitions).toEqual([
    { subject: "retired-alias", outcome: { kind: "rename", targetSlug: "retired-first" } },
    { subject: "retired-alias", outcome: { kind: "rename", targetSlug: "retired-second" } },
  ]);
});

it("uses the exact terminal UID even when the supplied former name is ambiguous", async () => {
  const { harness, prepare } = await aliasFixture("Shared name: retired-alias\n");
  const owner = await retireFormerName(harness, "retired-alias", "retired-first");
  await retireFormerName(harness, "retired-alias", "retired-second");
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a terminal work-item UID");
  const { context } = lifecycleSuccess(await prepare());

  expect(await context.queryDisposition?.({ origin: "retired-alias", dependentSlug: "current-unit",
    reference: { name: SlugSchema.parse("retired-alias"), uid: owner.uid } }))
    .toEqual({ status: "unique", disposition: { kind: "abandoned" } });
});

it("resolves the candidates absent from the index in one ordered batch", async () => {
  const { harness, store, lookup, prepare } = await aliasFixture("zeta-word indexed-unit alpha-word zeta-word\n");
  await harness.seedMeta("indexed-unit");
  const legacy = lifecycleSuccess(await prepare());
  const inputs = lookup.mock.calls.map(([input]) => input);
  lookup.mockClear();
  const lookupSlugs = vi.fn<NonNullable<Store["lookupSlugs"]>>(({ slugs }) => Promise.resolve(slugs.map(missingAlias)));
  store.lookupSlugs = lookupSlugs;

  const batched = lifecycleSuccess(await prepare());

  const slugs = inputs.map(input => {
    if (input.kind !== "slug") throw new Error(`Unexpected lookup kind ${input.kind}`);
    return input.slug;
  });
  expect(slugs.filter(slug => slug.endsWith("-word"))).toEqual(["zeta-word", "alpha-word"]);
  expect(slugs).not.toContain("indexed-unit");
  expect(slugs).not.toContain("current-unit");
  expect(slugs.every(slug => SlugSchema.safeParse(slug).success)).toBe(true);
  expect(lookupSlugs.mock.calls).toEqual([[{ slugs }]]);
  expect(lookup).not.toHaveBeenCalled();
  expect(batched.context.additionalReferenceTransitions).toEqual(legacy.context.additionalReferenceTransitions);
});

it("preserves candidate order when interpreting mixed batch results", async () => {
  const { harness, store, lookup, prepare } = await aliasFixture("zulu-alias retired-alias tied-alias same-name cohort-alias alpha-alias\n");
  const zulu = await harness.seedMeta("zulu-current");
  const alpha = await harness.seedMeta("alpha-current");
  await retireFormerName(harness, "retired-alias", "retired-first");
  await retireFormerName(harness, "retired-alias", "retired-second");
  await retireFormerName(harness, "tied-alias", "retired-tie");
  const results = new Map<string, StoreResult<LookupResult>>([
    ["zulu-alias", matchedAlias(zulu.reference)],
    ["tied-alias", { status: "refused", refusal: { code: "ambiguous-match", class: "recoverable",
      candidates: [zulu.reference, alpha.reference], condition: "The slug has multiple owners.", remedy: { text: "Choose an owner." } } }],
    ["same-name", matchedAlias(recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name: "same-name" })))],
    ["cohort-alias", matchedAlias(recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "cohort-current" })))],
    ["alpha-alias", matchedAlias(alpha.reference)],
  ]);
  store.lookupSlugs = ({ slugs }) => Promise.resolve(slugs.map(slug => results.get(slug) ?? missingAlias(slug)));

  const { context } = lifecycleSuccess(await prepare());

  expect(context.additionalReferenceTransitions).toEqual([
    { subject: "zulu-alias", outcome: { kind: "rename", targetSlug: "zulu-current" } },
    { subject: "retired-alias", outcome: { kind: "rename", targetSlug: "retired-first" } },
    { subject: "retired-alias", outcome: { kind: "rename", targetSlug: "retired-second" } },
    { subject: "alpha-alias", outcome: { kind: "rename", targetSlug: "alpha-current" } },
  ]);
  expect(lookup).not.toHaveBeenCalled();
});

it("returns the first actionable refusal from the batch with its remedy", async () => {
  const { store, lookup, prepare } = await aliasFixture("zulu-refused alpha-refused\n");
  const first = unreadableAlias("zulu-refused");
  const second = unreadableAlias("alpha-refused");
  const results = new Map([["zulu-refused", first], ["alpha-refused", second]]);
  store.lookupSlugs = ({ slugs }) => Promise.resolve(slugs.map(slug => results.get(slug) ?? missingAlias(slug)));

  expect(await prepare()).toEqual(first);
  expect(lookup).not.toHaveBeenCalled();
});

it.each(["unavailable", "rejected"] as const)("looks up each candidate in order when the batch is %s", async mode => {
  const { harness, store, lookup, prepare } = await aliasFixture("zulu-alias indexed-unit alpha-alias zulu-alias\n");
  const indexed = await harness.seedMeta("indexed-unit");
  const slugs = ["test-user", "none", "internal", "process-task-loop", "zulu-alias", "alpha-alias"].map(slug => SlugSchema.parse(slug));
  lookup.mockImplementation(input => {
    if (input.kind !== "slug") throw new Error(`Unexpected lookup kind ${input.kind}`);
    return Promise.resolve(input.slug.endsWith("-alias") ? matchedAlias(indexed.reference) : missingAlias(input.slug));
  });
  const lookupSlugs = vi.fn<NonNullable<Store["lookupSlugs"]>>().mockRejectedValue(new Error("Could not capture lookup state"));
  if (mode === "rejected") store.lookupSlugs = lookupSlugs;
  else expect(store.lookupSlugs).toBeUndefined();

  const { context } = lifecycleSuccess(await prepare());

  expect(lookup.mock.calls).toEqual(slugs.map(slug => [{ kind: "slug", slug }]));
  expect(lookupSlugs.mock.calls).toEqual(mode === "rejected" ? [[{ slugs }]] : []);
  expect(context.additionalReferenceTransitions).toEqual([
    { subject: "zulu-alias", outcome: { kind: "rename", targetSlug: "indexed-unit" } },
    { subject: "alpha-alias", outcome: { kind: "rename", targetSlug: "indexed-unit" } },
  ]);
});

it("preserves an earlier refusal when a later candidate throws in the batch", async () => {
  const { store, lookup, prepare } = await aliasFixture("earlier-alias later-alias\n");
  const earlier = unreadableAlias("earlier-alias");
  const resolve: Store["lookup"] = input => {
    if (input.kind !== "slug") throw new Error(`Unexpected lookup kind ${input.kind}`);
    if (input.slug === "later-alias") return Promise.reject(new Error("Lookup failed at a later candidate"));
    return Promise.resolve(input.slug === "earlier-alias" ? earlier : missingAlias(input.slug));
  };
  lookup.mockImplementation(resolve);
  const lookupSlugs = vi.fn<NonNullable<Store["lookupSlugs"]>>(async ({ slugs }) => {
    const results: StoreResult<LookupResult>[] = [];
    for (const slug of slugs) results.push(await resolve({ kind: "slug", slug }));
    return results;
  });
  store.lookupSlugs = lookupSlugs;

  expect(await prepare()).toEqual(earlier);
  expect(lookupSlugs).toHaveBeenCalledTimes(1);
  expect(lookup.mock.calls.at(-1)).toEqual([{ kind: "slug", slug: "earlier-alias" }]);
  expect(lookup).not.toHaveBeenCalledWith({ kind: "slug", slug: "later-alias" });
});
