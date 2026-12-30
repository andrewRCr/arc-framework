/** read the exact design text a launch bound, for the brief of each fresh local read */
import type { Store } from "../../../lib/store/contract.js";
import { listRecordConflicts } from "../../../lib/store/conflict-diagnostics.js";
import { recordReferences, type OwnerIdentity, type RecordReference } from "../../../lib/store/identity.js";
import type { StoreRecord } from "../../../lib/store/read.js";
import { unwrapReviewRecordResult } from "../../../lib/store/kinds/review/access-shared.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import type { ReviewLaunchArtifacts } from "../../../lib/store/kinds/review/launch/artifacts.js";
import { ReviewLaunchDesignSchema, type ReviewLaunchDesign } from "../core/review-launch-design.js";

type DesignPart = ReviewLaunchArtifacts["design"][number]["part"];

/** the record that holds one part of a design */
export function designPartReference(owner: OwnerIdentity, part: DesignPart): RecordReference {
  return part === "spec" ? recordReferences["work-item/spec"](owner) : recordReferences["work-item/companion"](owner, `spec-${part}`);
}

function partName(owner: OwnerIdentity, part: DesignPart): string {
  return part === "spec" ? `spec-${owner.name}.md` : `spec-${owner.name}-${part}.md`;
}

/** pair the versions a launch binds with the records it read them from, in the same order */
export function launchDesignText(versions: ReviewLaunchArtifacts["design"], records: readonly StoreRecord[]): ReviewLaunchDesign {
  return ReviewLaunchDesignSchema.parse(versions.map(({ part, version }, index) => ({ part, version, content: records[index]?.content })));
}

async function readBoundPart(store: Store, owner: OwnerIdentity, { part, version }: ReviewLaunchArtifacts["design"][number],
  relaunch: string) {
  const name = partName(owner, part);
  const read = await store.read({ reference: designPartReference(owner, part) });
  if (read.status === "refused" && read.refusal.code === "not-found") {
    throw new ReviewOwnerSelectionError("invalid-input", `The design unit's ${name}, which the launch bound at version ${version}, is missing.`,
      { text: `Restore ${name}, then ${relaunch}` });
  }
  const record = unwrapReviewRecordResult(store, read);
  if (record.conflicts.length > 0) {
    throw new ReviewOwnerSelectionError("invalid-input", `The design unit's ${name} holds unresolved conflicts. ${listRecordConflicts(record.conflicts)}`,
      { text: `Resolve the named conflict records, then retry. If resolving them changed ${name}, ${relaunch}` });
  }
  if (record.version !== version) {
    throw new ReviewOwnerSelectionError("invalid-input",
      `The design unit's ${name} changed after the launch bound version ${version}; it is now version ${record.version}.`,
      { text: relaunch.charAt(0).toUpperCase() + relaunch.slice(1) });
  }
  return { part, version, content: record.content };
}

/** read each part at the version the launch bound, refusing a part that is missing, conflicted or changed since */
export async function readBoundLaunchDesign(store: Store, owner: OwnerIdentity, design: ReviewLaunchArtifacts["design"],
  relaunch: string): Promise<ReviewLaunchDesign> {
  return ReviewLaunchDesignSchema.parse(await Promise.all(design.map(part => readBoundPart(store, owner, part, relaunch))));
}
