/** bind an accepted stop to the exact observed review offer */
import { canonicalDigest } from "../../../lib/kernel/index.js";
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import { deriveAcceptedStopStartingPoint } from "../../../lib/git/accepted-stop-starting-point.js";
import { createReviewDecisionPort } from "../../../lib/store/kinds/review/decision/access.js";
import { reviewDecisionKey } from "../../../lib/store/kinds/review/decision/key.js";
import { readAcceptedStopPair } from "../../../lib/store/kinds/review/decision/accepted-stop.js";
import { AcceptedStopDecisionSchema, type ReviewDecision } from "../../../lib/store/kinds/review/decision/schema.js";
import { AcceptedStopOfferSchema, type AcceptedStopOffer } from "../../../lib/store/kinds/review/decision/accepted-stop-schema.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import { sameOwner } from "../../../lib/store/identity.js";
import type { StoredReviewFact } from "../core/ports.js";
import type { ReviewStopEnvelope, ReviewStopRequest } from "../core/review-stop-command-schema.js";
import { corroborateLocalReviewOwner, readLocalReviewLiveContext } from "../hosts/local/live-context.js";
import { readLocalReviewBaseTip } from "../hosts/local/repository-target.js";
import { resolveLocalReviewVehicle } from "../hosts/local/review-authority.js";
import { createReviewCompositionContext } from "./composition-context.js";
import { hasDeliveryReviewPlan } from "./accepted-stop-policy.js";
import { readReviewLaunchHead } from "./review-launch-source.js";
import { readApprovedCriteriaFixes } from "./review-launch-criteria-fixes.js";
import { createReviewResponsePort } from "../../../lib/store/kinds/review/evidence-root-selection/responses.js";
import { listReviewLaunches, reviewLaunchRequestIds } from "../../../lib/store/kinds/review/launch/access.js";
import { reviewOutcomeLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "./invocation.js";
import { retireStopPendingLooks } from "./review-closure-pending.js";

const header = { schemaVersion: 1, mode: "review-stop" } as const;
const emptyTerms = { fixes: [], withdrawals: [] };

function stopRefusal(condition: string, text: string): ReviewOwnerSelectionError {
  return new ReviewOwnerSelectionError("invalid-input", condition, { text });
}

function changedOffer(condition: string): ReviewOwnerSelectionError {
  return new ReviewOwnerSelectionError("invalid-input", condition, {
    text: "Run arc review stop with action offer and obtain the Owner's decision on that offer.",
    argv: ["arc", "review", "stop", "--schema"],
  });
}

function offerIdentity(offer: AcceptedStopOffer) {
  return canonicalDigest({ domain: "arc.review.stop-offer/v1", offer });
}

async function readStopCheckout(options: ReviewInvocationInput) {
  const input = { ...options, ...resolveReviewInvocation(options) };
  const { settings } = await readConfigSettings(input.cwd);
  const [live, checkout, repositoryId] = await Promise.all([
    readLocalReviewLiveContext(input), readReviewLaunchHead(input), input.projectId(),
  ]);
  const owner = corroborateLocalReviewOwner(input.workItem, live);
  const { vehicle, authorIdentity } = await resolveLocalReviewVehicle({}, { readLiveContext: () => Promise.resolve(live.context) });
  if (!input.store.capabilities.stateOffBranch || owner === undefined || vehicle.kind === "delivery-member"
    || (vehicle.kind === "errand" && settings["branch.protection"] !== "full")) {
    throw stopRefusal("This checkout cannot record a head-bound review stop.",
      "Use the linked checkout of a design unit or a full-protection Errand.");
  }
  const baseRef = settings["branch.base"].trim();
  if (await hasDeliveryReviewPlan({ ...input, owner, baseRef })) {
    throw stopRefusal("This work unit is reviewed as a delivery stack.",
      "Use the delivery member's review status to obtain and accept its stop.");
  }
  const lineage = { kind: "head-bound" as const, vehicleKind: vehicle.kind === "errand" ? "errand" as const : "singleton" as const,
    vehicleIdentity: vehicle.kind === "errand" ? vehicle.claimId : owner.name, headSha: checkout.headSha };
  return { ...input, ...checkout, lineage, owner, authorIdentity, repositoryId, baseRef };
}

type StopCheckout = Awaited<ReturnType<typeof readStopCheckout>>;

async function observeOffer(input: StopCheckout, terms: Pick<AcceptedStopOffer, "fixes" | "withdrawals" | "heldPass">):
Promise<AcceptedStopOffer> {
  const { repositoryId, owner, branch, headSha, baseRef, lineage } = input;
  const baseTipSha = await readLocalReviewBaseTip(input);
  const offer = await deriveAcceptedStopStartingPoint({ ...input, baseTipSha });
  if (offer.kind !== "offered") throw stopRefusal(offer.detail, offer.kind === "reconcile-first" ? offer.remedy : offer.recovery.remedy);
  const { family } = createReviewCompositionContext({ ...input, workItem: owner });
  const progress = await family.ports.inFlight.nativeFacts?.readLaunchedPassProgress?.();
  const current = await readReviewLaunchHead(input);
  if (current.headSha !== headSha || current.branch !== branch || await readLocalReviewBaseTip(input) !== baseTipSha) {
    throw changedOffer("The branch, head or base tip moved while observing the stop.");
  }
  return AcceptedStopOfferSchema.parse({ ...terms, repositoryId, owner, vehicle: lineage.vehicleKind,
    branch, baseRef, baseTipSha, pair: offer.startingPoint, passCount: progress?.completedPasses ?? 0 });
}

async function recordedStop(input: StopCheckout, written: StoredReviewFact<ReviewDecision>): Promise<ReviewStopEnvelope> {
  const { reference, version, value } = written;
  const decision = AcceptedStopDecisionSchema.safeParse(value);
  if (!decision.success) throw new Error("Restore the accepted stop at its exact decision key and retry.");
  const context = createReviewCompositionContext({ ...input, workItem: input.owner });
  if (context.family.mode === "stored") {
    const launches = (await listReviewLaunches(input.store, input.owner)).map(record => record.value);
    await retireStopPendingLooks({ ...input, ...context, ports: context.family.ports,
      readHead: async () => (await readReviewLaunchHead(input)).headSha },
    input.repositoryId, launches, decision.data.choice.offer.pair.headSha, decision.data.decidedAt);
  }
  const startingPoint = await readAcceptedStopPair(input, decision.data.choice);
  return { ...header, diagnostics: [], state: "owner-accepted", nextAction: "none",
    payload: { reference, version, decision: decision.data, startingPoint } };
}

async function approvedCodeFixes(input: StopCheckout, offer: AcceptedStopOffer) {
  const { store, owner, repositoryId } = input;
  const launches = (await listReviewLaunches(store, owner)).map(record => record.value)
    .filter(launch => launch.repositoryId === repositoryId);
  const requests = reviewLaunchRequestIds(launches);
  const { outcomes, evidence } = await createReviewResponsePort(store, owner).list();
  const launched = new Set(outcomes.filter(({ value }) => value.lane === "standard" && value.lineage.kind !== "delivery-member"
    && requests.has(reviewOutcomeLaunchRequestId(value) ?? "")).map(({ value }) => value.attemptId));
  return new Map(evidence.flatMap(({ value }) => {
    const set = value.dispositionSet;
    if (value.binding?.kind !== offer.vehicle || !launched.has(set.producerId)) return [];
    return [[set.dispositionSetId, set.findings.filter(finding => finding.disposition === "fix").map(finding => finding.findingId)] as const];
  }));
}

async function requireApprovedFixes(input: StopCheckout, offer: AcceptedStopOffer): Promise<void> {
  const terms = [...offer.fixes, ...offer.withdrawals];
  const code = terms.some(term => term.kind === "code") ? await approvedCodeFixes(input, offer) : undefined;
  for (const term of terms) {
    const approved = term.kind === "code" ? code?.get(term.dispositionSetId)
      : offer.vehicle === "singleton" ? (await readApprovedCriteriaFixes(input.store, input.owner, term.pass))?.findingIds : undefined;
    if (approved === undefined || term.findingIds.some(id => !approved.includes(id))) {
      throw stopRefusal("The stop names a fix outside the owner's approved fixes.",
        "Record the matching fix approvals and retry the exact offer, or obtain a new offer for corrected fix references.");
    }
  }
}

async function acceptStop(input: StopCheckout, request: Extract<ReviewStopRequest, { action: "accept" }>): Promise<ReviewStopEnvelope> {
  const { offer, offerId, judgment: { mode, ...answer } } = request;
  void mode;
  const { repositoryId, owner, lineage, authorIdentity } = input;
  const ownOffer = offer.repositoryId === repositoryId && sameOwner(offer.owner, owner)
    && offer.vehicle === lineage.vehicleKind && offerId === offerIdentity(offer);
  if (!ownOffer) throw changedOffer("The acceptance does not match the exact offer for this checkout's owner.");
  const { headSha } = offer.pair;
  const decision: ReviewDecision = { schemaVersion: 1, lane: "standard",
    subject: { lineage: { ...lineage, headSha }, headSha, subjectDigest: null },
    choice: { kind: "accepted-stop", offer, pair: offer.pair, ...answer },
    basis: { passCount: offer.passCount }, decidedBy: authorIdentity, decidedAt: new Date().toISOString() };
  const decisions = createReviewDecisionPort(input.store, owner);
  const prior = await decisions.read(reviewDecisionKey(decision));
  if (prior !== null) return recordedStop(input, prior);
  await requireApprovedFixes(input, offer);
  const current = await observeOffer(input, offer);
  if (offerId !== offerIdentity(current)) throw changedOffer("The checkout or review progress changed since the offer.");
  return recordedStop(input, await decisions.create({ ...decision, decidedAt: new Date().toISOString() }));
}

/** offer a stop or record the Owner's exact response to the same offer */
export async function executeReviewStop(request: ReviewStopRequest, options: ReviewInvocationInput): Promise<ReviewStopEnvelope> {
  const input = await readStopCheckout(options);
  if (request.action === "accept") return acceptStop(input, request);
  const offer = await observeOffer(input, request.terms ?? emptyTerms);
  return { ...header, diagnostics: [], state: "offered", nextAction: "obtain-owner-acceptance",
    payload: { offer, offerId: offerIdentity(offer) } };
}
