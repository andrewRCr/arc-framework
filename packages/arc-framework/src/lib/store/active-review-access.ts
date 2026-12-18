/** Deferred active-status access to one invocation's native review records and work-branch links. */
import type { MetaFileCandidate } from "../../commands/active/types.js";
import { resolveReviewInvocation, type ReviewInvocationInput, type ReviewInvocationContext } from "../../scripts/review-gate/runtime/invocation.js";
import { readStoredSubmissionBoundary } from "./kinds/review/integration-boundary/access.js";
import { readCandidateRecord } from "./kinds/review/candidate/access.js";
import type { CandidateManagedRecordV1 } from "./kinds/review/candidate/schema.js";
import { unwrapReviewRecordResult } from "./kinds/review/access-shared.js";
import { ReviewOwnerSelectionError } from "./kinds/review/errors.js";
import { readWorkUnit } from "./lifecycle-write.js";
import type { OwnerIdentity } from "./identity.js";
import { selectWorkBranchLink, workBranchName } from "./lifecycle-branch.js";
import { identifyWorkUnitArtifactPath } from "../layout/index.js";
import { readCheckoutLayoutContext } from "./checkout-layout.js";
import { isOffBranchStoreRefusal } from "./refusal-error.js";

/** Native content and exact generation retained beside the public candidate fields. */
interface ActiveReviewSubject {
  candidate: MetaFileCandidate;
  record?: CandidateManagedRecordV1 | null;
  owner?: OwnerIdentity;
}
/** Shared invocation and its capability-selected Candidate reader. */
interface ActiveReviewAccess extends ReviewInvocationContext {
  readSubject(candidate: MetaFileCandidate, owner?: OwnerIdentity): Promise<ActiveReviewSubject>;
}
/** Open or retain one Store for the active reader and all of its review projections. */
export function createActiveReviewAccess(input: ReviewInvocationInput): ActiveReviewAccess {
  const invocation = resolveReviewInvocation(input);
  return { ...invocation, readSubject: async (candidate: MetaFileCandidate, owner?: OwnerIdentity): Promise<ActiveReviewSubject> => {
    if (!invocation.store.capabilities.stateOffBranch) return { candidate };
    // The scan gives the exact owner. Nested paths need the invocation checkout's layout.
    const slug = owner?.name
      ?? identifyWorkUnitArtifactPath(candidate.path)?.slug
      ?? identifyWorkUnitArtifactPath(candidate.path, await readCheckoutLayoutContext(input.cwd))?.slug;
    if (slug === undefined) throw new Error(`Cannot identify ${candidate.filename}`);
    const primary = unwrapReviewRecordResult(invocation.store, await readWorkUnit(invocation.store, slug, owner));
    const selected = primary.reference.owner;
    const candidateAuthorityRequired = candidate.state === "Integrating"
      || (candidate.state === "Active" && candidate.currentWorkflow === "prepare-work-unit");
    const boundary = candidate.state === "Active" || candidate.state === "Integrating"
      ? await readStoredSubmissionBoundary(input.cwd, selected.name, { store: invocation.store, owner: selected }).catch((error: unknown) => {
        if (isOffBranchStoreRefusal(error) && error.refusal.class === "recoverable") return null;
        throw error;
      }) : null;
    const record = candidateAuthorityRequired && boundary?.schemaVersion !== 3
      ? await readCandidateRecord(input.cwd, selected.name, { store: invocation.store, owner: selected }) : null;
    let branch = candidate.branch;
    if (candidate.state === "Integrating") {
      const linked = selectWorkBranchLink(primary, { repository: await invocation.projectId() });
      if (linked.kind !== "linked") {
        throw new ReviewOwnerSelectionError("corrupt-state", linked.kind === "ambiguous" ? linked.reason
          : "The design unit has no work-branch link.", { text: "Repair the design unit's branch links, then retry." });
      }
      branch = workBranchName(linked.link.ref);
    }
    return { candidate: { ...candidate, branch, candidateId: record?.attestation.candidateId ?? null,
      ...(boundary?.schemaVersion === 3 ? { integrationBoundary: boundary } : {}) }, record, owner: selected };
  } };
}
