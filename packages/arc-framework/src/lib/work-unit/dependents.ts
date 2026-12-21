/** work units whose stored dependencies resolve to one exact owner */
import type { Store } from "../store/contract.js";
import type { LifecycleEntry } from "../store/lifecycle-index.js";
import { sameOwner, type OwnerIdentity } from "../store/identity.js";
import { SlugSchema } from "../kernel/index.js";

/** select the entries with a `Depends On` edge to `owner`, whether the edge holds its current name or a former one */
export async function dependentsOf(store: Store, entries: readonly LifecycleEntry[], owner: OwnerIdentity): Promise<LifecycleEntry[]> {
  const dependents: LifecycleEntry[] = [];
  for (const entry of entries) {
    for (const prerequisite of entry.fields.dependsOn) {
      if (prerequisite === owner.name || await dependencyIncludesOwner(store, prerequisite, owner)) {
        dependents.push(entry);
        break;
      }
    }
  }
  return dependents;
}

async function dependencyIncludesOwner(store: Store, prerequisite: string, owner: OwnerIdentity): Promise<boolean> {
  const resolved = await store.lookup({ kind: "slug", slug: SlugSchema.parse(prerequisite) });
  if (resolved.status === "ok") return sameOwner(resolved.result.reference.owner, owner);
  if (resolved.refusal.code === "not-found") return false;
  if (resolved.refusal.code === "ambiguous-match") return resolved.refusal.candidates.some(candidate => sameOwner(candidate.owner, owner));
  throw Error(`${resolved.refusal.condition} ${resolved.refusal.remedy.text}`);
}
