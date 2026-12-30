/** Permanent applicability and remaining synchronization exclusions for ref conformance. */
import { FAMILY_REGISTRY, KIND_REGISTRY, type FamilyId } from "../../../src/lib/store/index.js";
import type { FixtureDeclarations } from "./fixture-contract.js";

/** Ref mutations are local and support observations, history, placement, links, and UID rename. */
export const refRefusalExclusions: FixtureDeclarations["refusalExclusions"] = {
  "checkout-not-writable": "Ref writes do not require authority to edit the tracked checkout.",
  "store-imported": "The ref store is the import's destination; only the interim backend's writes are sealed.",
  "tracked-state": "The store selection refuses before it builds the ref backend; a ref store built directly never sees the tree.",
  "unsupported:cross-substrate-batch": "Every ref batch publishes through one local ref transaction.",
  "unsupported:uncovered-state-version": "Ref manifests cover every served family but the direction documents, whose refusal has a test of its own.",
  "unsupported:work-item-kind-required": "Ref listings enumerate every registered kind in the family.",
  "unsupported:projection-admission": "Ref batches replay prepared projection decisions at serialized publication.",
  "unsupported:open-work": "Ref storage returns all open work from its live refs' metadata.",
  "unsupported:past-removals": "Ref storage records removals on its commits and searches them.",
  "unsupported:past-version": "Ref storage finds a version by the time of its commit.",
  "unsupported:batch-observations": "Ref batches validate read observations atomically with their writes.",
  "unsupported:personal-history": "Ref storage records personal history.",
  "unsupported:links-write": "Ref storage writes work-item links.",
  "unsupported:placement-move": "Ref storage archives and reopens owners through placement writes.",
  "unsupported:completed-create": "Ref storage can create an owner in completed placement.",
  "unsupported:rename": "Ref storage mints UIDs and renames their owners.",
  "transient-write:unreachable": "Ref mutations are local; synchronization owns transport failures.",
  "transient-write:refused": "Ref mutations do not publish to a remote.",
  "transient-write:retries-exhausted": "Ref mutations do not run a remote publication retry loop.",
  "transient-write:version-conflict": "Ref mutations do not reconcile a transient identity ref during publication.",
  "transient-write:record-malformed": "Ref mutations validate named records before publication; synchronization owns reconciliation.",
};

export function refFamilyExclusions(families: readonly FamilyId[]): FixtureDeclarations["familyExclusions"] {
  const items = { 5: "Every state ref is published in one Git transaction.", 8: "Ref state versions cover every served family but the direction documents." };
  const exclusions: FixtureDeclarations["familyExclusions"] = Object.fromEntries(families.map((family) => [family, { assertions: {},
    items: FAMILY_REGISTRY[family].outsideToken ? { ...items, 7: "No state token covers this family, so none names a change to its records or what one held." } : items }]));
  const add = (family: FamilyId, name: string, reason: string): void => {
    const target = exclusions[family];
    if (target) (target.assertions ??= {})[name] = reason;
  };
  for (const kind of ["project-inbox/inbox", "project-inbox/routing-receipt", "project-registry/identity",
    "project-registry/counter", "project-vector/direction", "lineage/transition", "lineage/conflict-record"] as const) {
    add(KIND_REGISTRY[kind].family, `diagnostic-key-mismatch:${kind}`, "The fixed-ref generic fixture has no admitted second owner coordinate for this kind.");
  }
  return exclusions;
}
