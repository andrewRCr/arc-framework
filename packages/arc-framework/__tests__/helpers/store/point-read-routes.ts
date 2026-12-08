/** Exercise single and batched point reads against the same fixture. */

import { expect } from "vitest";
import type { Slug } from "../../../src/lib/kernel/schema/slug.js";
import type { Store } from "../../../src/lib/store/contract.js";
import type { LookupResult } from "../../../src/lib/store/lookup.js";
import type { ReadInput, StoreRecord } from "../../../src/lib/store/read.js";
import type { StoreResult } from "../../../src/lib/store/refusal.js";
import { RecordReferenceSchema } from "../../../src/lib/store/identity.js";
import { SlugSchema } from "../../../src/lib/kernel/schema/slug.js";

export const pointReadRoutes = ["single", "batch of one", "batch of several"] as const;
type PointReadRoute = (typeof pointReadRoutes)[number];
export type PointReadFixture = { store: Store };

/** Cross existing case parameters with each point-read route. */
export function withPointReadRoutes<T extends readonly unknown[]>(cases: readonly T[]): [...T, PointReadRoute][] {
  return cases.flatMap((parameters) => pointReadRoutes.map((route): [...T, PointReadRoute] => [...parameters, route]));
}

/** Read the case's target and compare every batch item with its single read. */
export async function readByRoute({ store }: PointReadFixture, route: PointReadRoute,
  input: ReadInput): Promise<StoreResult<StoreRecord>> {
  if (route === "single" || input.asOf) return store.read(input);
  if (!store.readMany) throw new Error("Expected a batched ref reader");
  const references = surround(route, input.reference, absentPersonal("absent-before.txt"), absentPersonal("absent-after.txt"));
  const results = await store.readMany({ references });
  const expected = [];
  for (const reference of references) expected.push(await store.read({ reference }));
  expect(results).toEqual(expected);
  return targetResult(results, route);
}

/** Resolve the case's target and compare every batch item with its single lookup. */
export async function lookupByRoute({ store }: PointReadFixture, route: PointReadRoute,
  slug: Slug): Promise<StoreResult<LookupResult>> {
  if (route === "single") return store.lookup({ kind: "slug", slug });
  if (!store.lookupSlugs) throw new Error("Expected a batched ref lookup");
  const slugs = surround(route, slug, SlugSchema.parse("absent-before"), SlugSchema.parse("absent-after"));
  const results = await store.lookupSlugs({ slugs });
  const expected = [];
  for (const slug of slugs) expected.push(await store.lookup({ kind: "slug", slug }));
  expect(results).toEqual(expected);
  return targetResult(results, route);
}

function absentPersonal(key: string) {
  return RecordReferenceSchema.parse({ owner: { type: "person", name: "andrew" }, kind: "personal/document", key });
}

function surround<T>(route: PointReadRoute, target: T, before: T, after: T): T[] {
  return route === "batch of one" ? [target] : [before, target, after];
}

function targetResult<T>(results: T[], route: PointReadRoute): T {
  const result = results[route === "batch of one" ? 0 : 1];
  if (result === undefined) throw new Error("Expected the target result");
  return result;
}
