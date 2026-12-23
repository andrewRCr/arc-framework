/** work units whose stored dependencies resolve to one exact owner */
import type { Store } from "../store/contract.js";
import type { LifecycleEntry } from "../store/lifecycle-index.js";
import { sameOwner, type OwnerIdentity } from "../store/identity.js";
import { resolveRetiredEdge } from "../store/retired-edge.js";
import { SlugSchema } from "../kernel/index.js";

/** select the entries with a `Depends On` edge to `owner`, under its current name, a former one, or one it replaced */
export async function dependentsOf(store: Store, entries: readonly LifecycleEntry[], owner: OwnerIdentity): Promise<LifecycleEntry[]> {
  const dependents: LifecycleEntry[] = [];
  for (const entry of entries) {
    for (const prerequisite of entry.fields.dependsOn) {
      if (prerequisite === owner.name || await dependencyIncludesOwner(store, prerequisite, owner, entry.reference.owner)) {
        dependents.push(entry);
        break;
      }
    }
  }
  return dependents;
}

async function dependencyIncludesOwner(store: Store, prerequisite: string, owner: OwnerIdentity, dependent: OwnerIdentity): Promise<boolean> {
  const resolved = await store.lookup({ kind: "slug", slug: SlugSchema.parse(prerequisite) });
  if (resolved.status === "ok") return sameOwner(resolved.result.reference.owner, owner);
  if (resolved.refusal.code === "not-found") return retiredEdgeNames(store, prerequisite, owner, dependent);
  if (resolved.refusal.code === "ambiguous-match") return resolved.refusal.candidates.some(candidate => sameOwner(candidate.owner, owner));
  throw Error(`${resolved.refusal.condition} ${resolved.refusal.remedy.text}`);
}

/** whether a retired prerequisite's record hands this dependent's edge to `owner` */
async function retiredEdgeNames(store: Store, prerequisite: string, owner: OwnerIdentity, dependent: OwnerIdentity): Promise<boolean> {
  const retired = await resolveRetiredEdge(store, prerequisite, dependent);
  if (retired.status === "refused") throw Error(`${retired.refusal.condition} ${retired.refusal.remedy.text}`);
  const disposition = retired.result?.disposition;
  return disposition?.kind === "replace" && disposition.replacementTargets.includes(owner.name);
}
