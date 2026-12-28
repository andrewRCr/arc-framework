/** Read one ready checkout claim without rebinding its work item by a public name. */
import { decodeWorktreeMarkerOwnership, readWorktreeMarker, type WorktreeMarkerSubject } from "../../git/worktree-marker.js";
import { SlugSchema } from "../../kernel/index.js";
import { CheckoutClaimSchema } from "../lookup.js";
import { workUnitCheckoutClaim } from "../work-unit-claim.js";
import { nativeRefusalReport } from "../native-refusal.js";
import type { StoreRecord } from "../read.js";
import type { ProjectionSelectionContext } from "./selection-context.js";
import { readFrozenProjectionClaim } from "./claim-evidence.js";
import type { RefusedMark } from "./index-schema.js";
import { markStoreRefusal } from "./refusal-mark.js";

type ClaimOwner = { kind: "owned"; record: StoreRecord } | { kind: "refused"; mark: RefusedMark };
type ClaimSubject = Extract<WorktreeMarkerSubject, { kind: "work-unit" | "errand" }>;
type ClaimInput = Pick<ProjectionSelectionContext, "checkout" | "store" | "claim" | "local"> & {
  readonly context: Pick<ProjectionSelectionContext["context"], "verb">;
};

/** Resolve the generation represented by the same physical claim used to classify the file. */
export function readAdoptionClaim(root: ClaimInput): Promise<ClaimOwner> {
  return root.local === undefined ? readLiveClaim(root) : readCapturedClaim(root, root.local);
}

async function readLiveClaim(root: ClaimInput): Promise<ClaimOwner> {
  let subject: WorktreeMarkerSubject | undefined;
  try {
    const marker = await readWorktreeMarker(root.checkout);
    if (marker.kind !== "present") return missingClaim(undefined, marker.kind === "malformed" ? marker.message : undefined);
    const ownership = decodeWorktreeMarkerOwnership(marker.marker);
    if (ownership.kind !== "current") return missingClaim();
    subject = ownership.subject;
    if (marker.marker.husk !== undefined) return missingClaim(subject);
    if (subject.kind === "work-unit") {
      if (subject.name !== root.claim || subject.uid === undefined) return missingClaim(subject);
      return await readClaimOwner(root, subject);
    }
    if (subject.kind !== "errand" || ownership.provisioning !== "ready" || subject.slug !== root.claim) return missingClaim(subject);
    return await readClaimOwner(root, subject);
  } catch (error) {
    const native = nativeRefusalReport(error);
    return native?.refusal === undefined ? missingClaim(subject, error instanceof Error ? error.message : String(error))
      : { kind: "refused", mark: markStoreRefusal(native.refusal, root.context.verb) };
  }
}

async function readCapturedClaim(root: ClaimInput, local: NonNullable<ClaimInput["local"]>): Promise<ClaimOwner> {
  const read = await readFrozenProjectionClaim(root.store, local);
  if (read.status === "refused") return { kind: "refused", mark: markStoreRefusal(read.refusal, root.context.verb) };
  if (read.result !== null) return { kind: "owned", record: read.result };
  return missingClaim(local.marker?.kind === "current" ? local.marker.subject : undefined);
}

async function readClaimOwner(root: ClaimInput, subject: ClaimSubject): Promise<ClaimOwner> {
  const claim = subject.kind === "work-unit" ? workUnitCheckoutClaim(root.store, subject.name, subject.uid)
    : CheckoutClaimSchema.parse({ kind: "errand", slug: subject.slug, claimId: subject.claimId });
  const kind = subject.kind === "work-unit" ? "work-item/meta" : "work-item/record";
  const found = await root.store.lookup({ kind: "claim", claim });
  if (found.status === "refused") return found.refusal.code === "not-found" ? missingClaim(subject)
    : { kind: "refused", mark: markStoreRefusal(found.refusal, root.context.verb) };
  const read = await root.store.read({ reference: found.result.reference });
  if (read.status === "refused") return { kind: "refused", mark: markStoreRefusal(read.refusal, root.context.verb) };
  return read.result.reference.kind === kind && read.result.placement?.kind === "active"
    ? { kind: "owned", record: read.result } : missingClaim(subject);
}

function missingClaim(subject?: WorktreeMarkerSubject, detail?: string): Extract<ClaimOwner, { kind: "refused" }> {
  const repair = "Repair the checkout's ownership marker and retry.";
  let materialize = "For a design unit, run arc materialize <slug> --here. "
    + "To resume a retained Errand, run arc errand materialize <slug> and continue in the allocated checkout.";
  if (subject?.kind === "work-unit" && SlugSchema.safeParse(subject.name).success) {
    materialize = `To materialize the design unit in this checkout, run arc materialize ${subject.name} --here.`;
  } else if (subject?.kind === "errand") {
    materialize = `To resume the retained Errand, run arc errand materialize ${subject.slug} and continue in the allocated checkout.`;
  }
  return { kind: "refused", mark: { reason: detail ?? "This checkout has no active, bound work-item claim.",
    remedy: { text: `${repair} ${materialize}` } } };
}
