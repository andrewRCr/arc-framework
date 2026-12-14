/** Index the readable holders and refusal evidence for names in one capture. */
import { channel } from "node:diagnostics_channel";
import type { Slug } from "../../kernel/schema/slug.js";
import type { StoreRefusal } from "../refusal.js";
import { isArchiveRef } from "./archive-read.js";
import { matchesFamilyRef } from "./codec.js";
import type { RefLookupCapture } from "./lookup-trees.js";
import type { RefLookupTree } from "./lookup.js";

const nameScopes = ["any", "work-item", "cohort"] as const;
type NameScope = (typeof nameScopes)[number];
type NameTrees = ReadonlyMap<string, RefLookupTree>;

export interface LookupNameIndex {
  bySlug: ReadonlyMap<Slug, NameTrees>;
  unreadable: ReadonlyMap<NameScope, StoreRefusal>;
}

const noTrees: NameTrees = new Map();
const indexBuilds = channel("arc:store:lookup-index");

/** Attach a name index to the session's acquired evidence. */
export function withLookupNameIndex(capture: RefLookupCapture, session: string | undefined): RefLookupCapture {
  if (session === undefined) return capture;
  const bySlug = indexNameTrees(capture.trees);
  const unreadable = new Map<NameScope, StoreRefusal>();
  for (const scope of nameScopes) {
    const refusal = firstUnreadableNameRef(capture.unreadable, scope);
    if (refusal) unreadable.set(scope, refusal);
  }
  if (indexBuilds.hasSubscribers) indexBuilds.publish({ session });
  return { ...capture, nameIndex: { bySlug, unreadable } };
}

function indexNameTrees(trees: NameTrees): Map<Slug, Map<string, RefLookupTree>> {
  const bySlug = new Map<Slug, Map<string, RefLookupTree>>();
  for (const [ref, tree] of trees) {
    const ownerRef = tree.liveRef ?? ref;
    if (!matchesFamilyRef(ownerRef, "work-item") && !matchesFamilyRef(ownerRef, "cohort")) continue;
    const { slug, formerSlugs = [] } = tree.metadata;
    const names = slug === undefined ? formerSlugs : [slug, ...formerSlugs];
    for (const name of names) {
      let holders = bySlug.get(name);
      if (!holders) {
        holders = new Map();
        bySlug.set(name, holders);
      }
      // One ref can name the same slug more than once. Keep its original order relative to other holders.
      holders.set(ref, tree);
    }
  }
  return bySlug;
}

/** Limit indexed ranking to the trees that can hold the requested name. */
export function nameLookupCandidates(capture: RefLookupCapture, slug: Slug): NameTrees {
  return capture.nameIndex ? capture.nameIndex.bySlug.get(slug) ?? noTrees : capture.trees;
}

/** Keep the first unreadable holder in capture order for each kind of name query. */
export function unreadableNameRef(capture: RefLookupCapture, scope: NameScope): StoreRefusal | undefined {
  return capture.nameIndex ? capture.nameIndex.unreadable.get(scope) : firstUnreadableNameRef(capture.unreadable, scope);
}

function firstUnreadableNameRef(unreadable: ReadonlyMap<string, StoreRefusal>, scope: NameScope): StoreRefusal | undefined {
  for (const [ref, refusal] of unreadable) {
    const couldHoldName = scope === "any" ? /^refs\/arc\/(?:work|cohort|archive)\//u.test(ref)
      : matchesFamilyRef(ref, scope) || isArchiveRef(ref);
    if (couldHoldName) return refusal;
  }
  return undefined;
}
