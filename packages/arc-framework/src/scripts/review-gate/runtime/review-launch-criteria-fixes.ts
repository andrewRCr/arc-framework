/** bind a bounded criteria read and a performed fix to their approved criteria pass */
import { criteriaStandSince } from "./review-launch-amendment.js";
import type { Store } from "../../../lib/store/contract.js";
import { recordReferences, type OwnerIdentity } from "../../../lib/store/identity.js";
import { readReviewRecord } from "../../../lib/store/kinds/review/access-shared.js";
import { parseReviewAdversarialPass } from "../../../lib/store/kinds/review/adversarial-pass/parser.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import { readReviewLaunch } from "../../../lib/store/kinds/review/launch/access.js";
import { isLiveReviewVehicle, readLiveReviewVehicle } from "../../../lib/store/kinds/review/live-vehicle.js";
import type { CriteriaFixWitness, ReviewFixRoundApproval } from "../../../lib/store/kinds/review/launch/schema.js";
import type { ReviewLaunchCriterion } from "../../../lib/store/kinds/review/launch/criteria.js";
import { readAcceptedStop, readStopsWithFixWithdrawals, stopNamesEveryFix, withdrawnCriteriaFixes } from "../../../lib/store/kinds/review/decision/accepted-stop.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import type { ReviewLaunchBasis } from "../core/review-launch-basis.js";
import type { ReviewLaunchRequest } from "../core/review-launch-command-schema.js";
import { deriveLocalReviewTargetFromCoordinates } from "../hosts/local/repository-target.js";
import type { ReviewInvocationInput } from "./invocation.js";

/** read the approved fixes of a recorded criteria pass */
export async function readApprovedCriteriaFixes(store: Store, owner: OwnerIdentity, number: number) {
  const reference = recordReferences["review/adversarial-pass"](owner, { activity: "criteria", number });
  const record = await readReviewRecord(store, reference);
  const pass = record === null ? null : parseReviewAdversarialPass(record.content);
  if (pass === null || !("launchId" in pass)) return null;
  const launch = await readReviewLaunch(store, owner, pass.launchId);
  if (launch === null || !isLiveReviewVehicle(await readLiveReviewVehicle(store, owner), launch.value.binding.kind)) return null;
  const findingIds = pass.dispositions.filter(disposition => disposition.action === "fix").map(disposition => disposition.findingId);
  return findingIds.length === 0 ? null : { pass, findingIds, launch: launch.value };
}

/** resolve the bounded read's source independently of whether this launch witnesses its fixes */
export async function bindCriteriaFixRead(request: ReviewLaunchRequest, basis: ReviewLaunchBasis,
  store: Store): Promise<{ fixesOf: number } | undefined> {
  const fixesOf = request.criteriaFixesOf;
  if (fixesOf === undefined) return undefined;
  if (basis.kind === "singleton" && request.purpose === "follow-up" && await readApprovedCriteriaFixes(store, basis.owner, fixesOf)) {
    return { fixesOf };
  }
  throw new ReviewOwnerSelectionError("invalid-input", "A bounded criteria read needs a launched criteria pass with approved fixes.",
    { text: "Name the criteria pass with approved fixes on this design unit and launch its follow-up read." });
}

function invalidCriteriaFix(condition: string): ReviewOwnerSelectionError {
  return new ReviewOwnerSelectionError("invalid-input", condition,
    { text: "Use the approved criteria pass and its fix IDs at the exact head where those fixes were performed." });
}

/** bind approved findings to the fixed head using the original read's comparison coordinates */
export async function bindCriteriaFixWitness(request: ReviewLaunchRequest, basis: ReviewLaunchBasis,
  input: ReviewInvocationInput & { store: Store }, target: ReviewTarget): Promise<CriteriaFixWitness | undefined> {
  const selection = request.criteriaFixWitness;
  if (selection === undefined) return undefined;
  if (basis.kind !== "singleton" || request.purpose !== "follow-up") {
    throw invalidCriteriaFix("A criteria fix witness requires a design unit follow-up launch.");
  }
  const approved = await readApprovedCriteriaFixes(input.store, basis.owner, selection.pass);
  if (approved === null || selection.findingIds.some(id => !approved.findingIds.includes(id))) {
    throw invalidCriteriaFix("The named criteria pass did not approve those fixes.");
  }
  const stops = await readStopsWithFixWithdrawals({ store: input.store, owner: basis.owner, repositoryId: target.repositoryId });
  const withdrawn = withdrawnCriteriaFixes(stops, selection.pass);
  if (selection.findingIds.some(id => withdrawn.has(id))) {
    throw new ReviewOwnerSelectionError("invalid-input", "The Owner withdrew a criteria fix named by this witness.",
      { text: "Launch with the approved fixes still owed, or record a new criteria pass and approval before witnessing the withdrawn work." });
  }
  const { launch: source } = approved;
  const read = "criteriaRead" in source ? source.criteriaRead : undefined;
  const { codeHead } = approved.pass;
  if (read === undefined || source.repositoryId !== target.repositoryId || codeHead === target.headSha) {
    throw invalidCriteriaFix("The approved criteria pass must bind a recorded read at the head before the fixes.");
  }
  await deriveLocalReviewTargetFromCoordinates({ ...input, repositoryId: target.repositoryId,
    coordinates: { kind: "change-set", baseRef: target.baseRef, diffBaseSha: read.diffBaseSha, headSha: target.headSha } });
  return { ...selection, readHeadSha: codeHead, baseTipSha: read.baseTipSha, diffBaseSha: read.diffBaseSha };
}

/**
 * keep the marks of a criteria read whose approved fix is witnessed under an accepted stop. a launch that also holds a fix
 * the stop does not name is refused, since one launch cannot both skip the criteria read and ask for it
 */
export async function readAcceptedCriteriaFixMarks(store: Store, basis: ReviewLaunchBasis, repositoryId: string,
  witness: CriteriaFixWitness | undefined, answers: ReviewLaunchRequest["postPublicationFixes"],
  approval?: ReviewFixRoundApproval): Promise<ReviewLaunchCriterion[] | undefined> {
  if (witness === undefined || basis.kind !== "singleton") return undefined;
  const { owner } = basis;
  const stop = await readAcceptedStop({ store, owner, repositoryId });
  if (stop === undefined) return undefined;
  const { choice } = stop.value;
  const fixes = choice.offer.fixes.filter(fix => fix.kind === "criteria" && fix.pass === witness.pass);
  if (!witness.findingIds.every(id => fixes.some(fix => fix.findingIds.includes(id)))) return undefined;
  if (!stopNamesEveryFix(choice, answers, approval)) {
    throw new ReviewOwnerSelectionError("invalid-input",
      "The accepted stop names this criteria fix, and the launch also holds a fix it does not name.",
      { text: "Launch the criteria fix on its own, then launch again for the other fixes. Or offer the Owner a stop that names them "
        + "all." });
  }
  const approved = await readApprovedCriteriaFixes(store, owner, witness.pass);
  const original = approved?.launch;
  if (original === undefined || !("criteria" in original) || !await criteriaStandSince(store, owner, basis.artifacts)(original)) {
    throw new ReviewOwnerSelectionError("invalid-input", "The criteria fix's earlier marks bind a different design or different criteria.",
      { text: "Resolve the changed criteria through the review launch, then witness the approved fix against current marks." });
  }
  return original.criteria;
}
