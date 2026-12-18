/** recover accepted stops and their exact stored fix witnesses */
import { applyAcceptedStopFix } from "../../../../git/accepted-stop-starting-point.js";
import type { GitExec } from "../../../../git/exec.js";
import type { ReviewStartingPoint } from "../../../../git/review-comparison.js";
import { readAncestry } from "../../../../work-unit/git-decomposition-object-readers.js";
import type { Store } from "../../../contract.js";
import { sameOwner, type OwnerIdentity } from "../../../identity.js";
import type { StoredReviewFact } from "../../../../../scripts/review-gate/core/ports.js";
import { reviewFactListingError } from "../fact-access.js";
import { listReviewLaunches, reviewLaunchRequestIds } from "../launch/access.js";
import type { ReviewLaunch } from "../launch/schema.js";
import { reviewOutcomeLaunchRequestId } from "../launch/request-id.js";
import { createReviewResponsePort } from "../evidence-root-selection/responses.js";
import { createReviewDecisionPort } from "./access.js";
import { reviewDecisionKey } from "./key.js";
import type { ReviewDecision } from "./schema.js";

type Choice = Extract<ReviewDecision["choice"], { kind: "accepted-stop" }>;
type Stop = ReviewDecision & { choice: Choice };
type OwnerContext = { store: Store; owner: OwnerIdentity; repositoryId: string };
type StopContext = OwnerContext & { cwd: string; exec: GitExec };
type CodeFix = Extract<Choice["offer"]["fixes"][number], { kind: "code" }>;

function isAcceptedStop(record: StoredReviewFact<ReviewDecision>): record is StoredReviewFact<Stop> {
  return record.value.choice.kind === "accepted-stop";
}

/** find the owner's hosted launches whose pre-admission or ambiguous state a recorded stop supersedes */
export async function readStoppedHostedLaunches(input: OwnerContext, launches: readonly ReviewLaunch[]): Promise<ReadonlySet<string>> {
  if (!launches.some(launch => launch.codeRead?.kind === "hosted")) return new Set();
  const listing = await createReviewDecisionPort(input.store, input.owner).list();
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  const stops = listing.records.filter(isAcceptedStop).map(({ value }) => value).filter(value =>
    value.choice.offer.repositoryId === input.repositoryId && sameOwner(value.choice.offer.owner, input.owner));
  return new Set(launches.filter(launch => {
    const { codeRead } = launch;
    return launch.repositoryId === input.repositoryId && codeRead?.kind === "hosted" && stops.some(stop =>
      stop.choice.offer.pair.headSha === codeRead.admission.headSha
      && Date.parse(launch.recordedAt) <= Date.parse(stop.decidedAt ?? ""));
  }).map(launch => launch.id));
}

/** take the latest unwithdrawn stop for this repository and owner generation */
export async function readAcceptedStop(input: OwnerContext): Promise<StoredReviewFact<Stop> | undefined> {
  const listing = await createReviewDecisionPort(input.store, input.owner).list();
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  const newest = listing.records.filter(isAcceptedStop).filter(({ value }) =>
    value.choice.offer.repositoryId === input.repositoryId && sameOwner(value.choice.offer.owner, input.owner))
    .sort((a, b) => Date.parse(b.value.decidedAt ?? "") - Date.parse(a.value.decidedAt ?? "")
      || reviewDecisionKey(b.value).localeCompare(reviewDecisionKey(a.value)))[0];
  if (newest === undefined || listing.records.some(({ value }) =>
    value.choice.kind === "withdrawal" && value.choice.decisionKey === newest.reference.key)) return undefined;
  return newest;
}

function criteriaHeads(choice: Choice, launches: readonly ReviewLaunch[]): string[] {
  return launches.flatMap(launch => {
    if (launch.binding.kind !== "singleton" || !("criteriaFixWitness" in launch)) return [];
    const witness = launch.criteriaFixWitness;
    const approved = choice.offer.fixes.filter(fix => fix.kind === "criteria" && fix.pass === witness?.pass)
      .flatMap(fix => fix.findingIds);
    return witness !== undefined && witness.findingIds.every(id => approved.includes(id)) ? [launch.binding.singleton.headSha] : [];
  });
}

function codeFindingsMatch(fixes: readonly CodeFix[], ids: readonly string[], dispositionSetId: string): boolean {
  const selected = fixes.filter(fix => fix.dispositionSetId === dispositionSetId).flatMap(fix => fix.findingIds);
  return selected.length === ids.length && ids.every(id => selected.includes(id));
}

async function codeFixHeads(input: OwnerContext, choice: Choice, launches: readonly ReviewLaunch[]): Promise<string[]> {
  const fixes = choice.offer.fixes.filter(fix => fix.kind === "code");
  if (fixes.length === 0) return [];
  const { evidence, outcomes } = await createReviewResponsePort(input.store, input.owner).list();
  const requests = reviewLaunchRequestIds(launches);
  const producers = new Set(outcomes.filter(({ value }) => value.lane === "standard" && value.lineage.kind !== "delivery-member"
    && value.target.repositoryId === input.repositoryId && requests.has(reviewOutcomeLaunchRequestId(value) ?? ""))
    .map(({ value }) => value.attemptId));
  return evidence.flatMap(({ value }) => {
    const { performance, dispositionSet, binding } = value;
    const response = performance?.fixResponse;
    if (response === undefined || binding?.kind !== choice.offer.vehicle || !producers.has(dispositionSet.producerId)) return [];
    const ids = dispositionSet.findings.filter(finding => finding.disposition === "fix").map(finding => finding.findingId);
    if (!codeFindingsMatch(fixes, ids, dispositionSet.dispositionSetId)) return [];
    return [response.newTarget.headSha];
  });
}

/** advance the original pair through performed fixes from their stored response or launch */
export async function readAcceptedStopPair(input: StopContext, choice: Choice,
  launches?: readonly ReviewLaunch[]): Promise<ReviewStartingPoint> {
  if (choice.offer.fixes.length === 0) return choice.pair;
  const ownLaunches = (launches ?? (await listReviewLaunches(input.store, input.owner)).map(record => record.value))
    .filter(launch => launch.repositoryId === input.repositoryId);
  const heads = [...new Set([...criteriaHeads(choice, ownLaunches), ...await codeFixHeads(input, choice, ownLaunches)])];
  const exec: GitExec = (command, args, controls) => input.exec(command, args, { ...controls, cwd: input.cwd });
  let head = choice.pair.headSha;
  for (const candidate of heads) {
    if (await readAncestry(exec, head, candidate) === "ancestor") head = candidate;
    else if (await readAncestry(exec, candidate, head) !== "ancestor") {
      throw new Error("Cannot establish one head holding the accepted stop's performed fixes. "
        + "Restore the commits and their exact fix records, then retry.");
    }
  }
  return applyAcceptedStopFix(choice.pair, head);
}
