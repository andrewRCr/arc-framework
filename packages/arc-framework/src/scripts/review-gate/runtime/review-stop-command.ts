/** bind an accepted stop to the exact observed review offer */
import { canonicalDigest } from "../../../lib/kernel/index.js";
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import { deriveAcceptedStopStartingPoint } from "../../../lib/git/accepted-stop-starting-point.js";
import { createReviewDecisionPort } from "../../../lib/store/kinds/review/decision/access.js";
import { reviewDecisionKey } from "../../../lib/store/kinds/review/decision/key.js";
import { readHeldAdditionalPass } from "../../../lib/store/kinds/review/decision/held-additional-pass.js";
import { projectAcceptedReviewRisk, readAcceptedStopPair } from "../../../lib/store/kinds/review/decision/accepted-stop.js";
import { AcceptedStopDecisionSchema, stopNamesFixOnce, type ReviewDecision } from "../../../lib/store/kinds/review/decision/schema.js";
import { acceptedStopDisclosure, AcceptedStopOfferSchema, type AcceptedStopOffer, type AcceptedStopTerms } from
  "../../../lib/store/kinds/review/decision/accepted-stop-schema.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import { sameOwner } from "../../../lib/store/identity.js";
import type { StoredReviewFact } from "../core/ports.js";
import type { OfferedReviewStop, ReviewStopEnvelope, ReviewStopRequest } from "../core/review-stop-command-schema.js";
import { corroborateLocalReviewOwner, readLocalReviewLiveContext } from "../hosts/local/live-context.js";
import { LocalTargetDerivationError, observeReviewBaseTip } from "../hosts/local/repository-target.js";
import { resolveLocalReviewVehicle } from "../hosts/local/review-authority.js";
import { createReviewCompositionContext } from "./composition-context.js";
import { hasDeliveryReviewPlan } from "./accepted-stop-policy.js";
import { isDesignUnitPublished } from "./design-unit-publication.js";
import { listAdversarialPasses } from "./adversarial-record-command.js";
import { readReviewLaunchHead } from "./review-launch-source.js";
import { readApprovedCriteriaFixes } from "./review-launch-criteria-fixes.js";
import { createReviewResponsePort } from "../../../lib/store/kinds/review/evidence-root-selection/responses.js";
import { listLiveReviewLaunches } from "../../../lib/store/kinds/review/launch/access.js";
import type { ReviewLaunch } from "../../../lib/store/kinds/review/launch/schema.js";
import type { ReviewLaunchCriterionIdentity } from "../../../lib/store/kinds/review/launch/criteria.js";
import { reviewOutcomeLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "./invocation.js";
import { retireStopPendingLooks } from "./review-closure-pending.js";
import { readReviewRun } from "./review-run.js";
import { fixRoundStopAnswers, requireUnlaunchedAnswers } from "./review-launch-fix-round.js";
import { bindReviewStopOfferReference, offerStopAgain, parseReviewStopOfferReference, ReviewStopOfferError }
  from "../core/review-stop-offer-reference.js";

const header = { schemaVersion: 1, mode: "review-stop" } as const;
const emptyTerms = { fixes: [], withdrawals: [] };

function stopRefusal(condition: string, text: string): ReviewOwnerSelectionError {
  return new ReviewOwnerSelectionError("invalid-input", condition, { text });
}

// the offer for the same terms is the remedy; a held pass that is no longer the hold leaves the terms
function changedOffer(condition: string, terms: AcceptedStopTerms): ReviewStopOfferError {
  return new ReviewStopOfferError(condition, offerStopAgain(condition, terms));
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
  await readReviewRun({ ...input, workItem: owner });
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

async function observeOffer(input: StopCheckout, terms: AcceptedStopTerms, readBaseTip: () => Promise<string>):
Promise<AcceptedStopOffer> {
  const { repositoryId, owner, branch, headSha, baseRef, lineage } = input;
  if (terms.unaskedFixes !== undefined) await requireUnaskedFixes(input, terms);
  const baseTipSha = await readBaseTip();
  const offer = await deriveAcceptedStopStartingPoint({ ...input, baseTipSha });
  if (offer.kind !== "offered") throw stopRefusal(offer.detail, offer.kind === "reconcile-first" ? offer.remedy : offer.recovery.remedy);
  const { family } = createReviewCompositionContext({ ...input, workItem: owner });
  const progress = await family.ports.inFlight.nativeFacts?.readLaunchedPassProgress?.();
  if (terms.heldPass !== undefined) await requireOfferedHeldPass(input, terms);
  const current = await readReviewLaunchHead(input);
  if (current.headSha !== headSha || current.branch !== branch || await readBaseTip() !== baseTipSha) {
    throw changedOffer("The branch, head or base tip moved while observing the stop.", terms);
  }
  return AcceptedStopOfferSchema.parse({ ...terms, repositoryId, owner, vehicle: lineage.vehicleKind,
    branch, baseRef, baseTipSha, pair: offer.startingPoint, passCount: progress?.completedPasses ?? 0 });
}

/** only a published design unit can owe a criteria read for a fix no finding asked for, and a finding's fix has its own term */
async function requireUnaskedFixes(input: StopCheckout, terms: AcceptedStopTerms): Promise<void> {
  const { unaskedFixes = [], ...rest } = terms;
  if (input.lineage.vehicleKind !== "singleton" || !await isDesignUnitPublished(input, input.owner)) {
    throw changedOffer(`The stop names ${unaskedFixes.join(", ")} as made after publication, and ${input.owner.name} is not a `
      + "published design unit. Before publication the change's own criteria read stays owed.", rest);
  }
  const [code, passes] = await Promise.all([approvedCodeFixes(input, "singleton"),
    listAdversarialPasses(input.store, input.owner, "criteria")]);
  const approved = new Set([...[...code.values()].flatMap(({ findingIds }) => findingIds),
    ...passes.flatMap(({ pass }) => pass.dispositions.filter(({ action }) => action === "fix").map(({ findingId }) => findingId))]);
  const asked = unaskedFixes.filter(id => approved.has(id));
  if (asked.length === 0) return;
  const unasked = unaskedFixes.filter(id => !approved.has(id));
  throw changedOffer(`The stop names ${asked.join(", ")} as a fix no finding asked for, and a finding's approved fix has that name. `
    + "Name a finding's fix in fixes, with the response or criteria pass that approved it.",
  { ...rest, ...(unasked.length === 0 ? {} : { unaskedFixes: unasked }) });
}

/** the two answers decide whether the landing owes Completion Notes, and no approval record holds them for such a fix */
async function requireUnaskedAnswers(input: StopCheckout, offer: AcceptedStopOffer,
  given: readonly { fixId: string }[] = []): Promise<void> {
  if (offer.unaskedFixes === undefined) return;
  const launches = (await listLiveReviewLaunches(input.store, input.owner)).map(record => record.value)
    .filter(launch => launch.repositoryId === input.repositoryId);
  const answered = new Set([...given, ...launches.flatMap(launch => "artifacts" in launch ? launch.postPublicationFixes ?? [] : [])]
    .map(({ fixId }) => fixId));
  const missing = offer.unaskedFixes.filter(id => !answered.has(id));
  if (missing.length > 0) throw stopRefusal(`The stop names ${missing.join(", ")} without its two answers.`,
    "Ask the Owner whether each fix changed a shipped outcome and whether it adds a deferral. Accept the same offer again with the "
    + "answers in judgment.postPublicationFixes, as { fixId, shippedOutcomeChanged, addsDeferral }.");
}

function requireNamedAnswers(offer: AcceptedStopOffer, given: readonly { fixId: string }[] = []): void {
  const unnamed = given.filter(({ fixId }) => !stopNamesFixOnce(offer, fixId)).map(({ fixId }) => fixId);
  if (unnamed.length > 0) throw stopRefusal(`The judgment answers for ${unnamed.join(", ")}, and the stop does not name exactly one such fix.`,
    "Accept the same offer again without those answers in judgment.postPublicationFixes. To record them too, make a new offer that names "
    + "each fix once.");
}

async function requireOfferedHeldPass(input: StopCheckout, terms: AcceptedStopTerms): Promise<void> {
  const decisions = createReviewDecisionPort(input.store, input.owner);
  const { heldPass, ...rest } = terms;
  if ((await readHeldAdditionalPass(input, decisions))?.reference.key !== heldPass) {
    throw changedOffer(`The additional pass ${heldPass ?? ""} named by this stop is no longer the current hold for this change.`,
      rest);
  }
}

async function recordedStop(input: StopCheckout, written: StoredReviewFact<ReviewDecision>): Promise<ReviewStopEnvelope> {
  const { reference, version, value } = written;
  const decision = AcceptedStopDecisionSchema.safeParse(value);
  if (!decision.success) throw new Error("Restore the accepted stop at its exact decision key and retry.");
  const context = createReviewCompositionContext({ ...input, workItem: input.owner });
  if (context.family.mode === "stored") {
    const launches = (await listLiveReviewLaunches(input.store, input.owner)).map(record => record.value);
    await retireStopPendingLooks({ ...input, ...context, ports: context.family.ports,
      readHead: async () => (await readReviewLaunchHead(input)).headSha },
    input.repositoryId, launches, decision.data.choice.offer.pair.headSha, decision.data.decidedAt);
  }
  const startingPoint = await readAcceptedStopPair(input, decision.data.choice);
  return { ...header, diagnostics: [], state: "owner-accepted", nextAction: "none",
    payload: { reference, version, decision: decision.data, startingPoint, acceptedRisk: projectAcceptedReviewRisk(decision.data) } };
}

async function approvedCodeFixes(input: StopCheckout, vehicle: AcceptedStopOffer["vehicle"]) {
  const { store, owner, repositoryId } = input;
  const launches = (await listLiveReviewLaunches(store, owner)).map(record => record.value)
    .filter(launch => launch.repositoryId === repositoryId && launch.binding.kind === vehicle);
  const requests = new Map(launches.flatMap(launch => launch.codeRead === undefined ? [] : [[launch.codeRead.requestId, launch] as const]));
  const { outcomes, evidence } = await createReviewResponsePort(store, owner).list();
  const launched = new Map(outcomes.filter(({ value }) => value.lane === "standard" && value.lineage.kind !== "delivery-member")
    .map(({ value }) => {
      const requestId = reviewOutcomeLaunchRequestId(value);
      return [value.attemptId, requestId === null ? undefined : requests.get(requestId)] as const;
    }));
  return new Map(evidence.flatMap(({ value }) => {
    const set = value.dispositionSet;
    const binding = value.binding?.kind;
    const ownsApproval = binding === vehicle || (vehicle === "singleton" && binding === "candidate");
    const launch = launched.get(set.producerId);
    if (!ownsApproval || value.successorDispositionSetId !== null || launch === undefined) return [];
    const findingIds = set.findings.filter(finding => finding.disposition === "fix").map(finding => finding.findingId);
    return [[set.dispositionSetId, { findingIds, launch }] as const];
  }));
}

function requireWholeCodeWithdrawals(offer: AcceptedStopOffer, approved: Awaited<ReturnType<typeof approvedCodeFixes>>) {
  const withdrawals = offer.withdrawals.filter(term => term.kind === "code");
  for (const id of new Set(withdrawals.map(term => term.dispositionSetId))) {
    const ids = new Set(withdrawals.filter(term => term.dispositionSetId === id).flatMap(term => term.findingIds));
    const fixes = approved.get(id)?.findingIds;
    if (fixes === undefined || [...ids].some(finding => !fixes.includes(finding))) throw unapprovedFix();
    if (ids.size !== fixes.length || offer.fixes.some(term => term.kind === "code" && term.dispositionSetId === id)) {
      throw new ReviewOwnerSelectionError("invalid-input", `A stop must withdraw the whole approved code-fix set ${id}.`, {
        text: "Use arc review respond to propose and approve an exact successor disposition set, then offer the stop again naming that successor.",
        argv: ["arc", "review", "respond", "--schema"],
      });
    }
  }
}

function unapprovedFix() {
  return stopRefusal("The stop names a fix outside the owner's approved fixes.",
    "Record the matching fix approvals and retry the exact offer, or obtain a new offer for corrected fix references.");
}

async function requireApprovedFixes(input: StopCheckout, offer: AcceptedStopOffer) {
  const terms = [...offer.fixes.map(term => ({ term, covered: true })), ...offer.withdrawals.map(term => ({ term, covered: false }))];
  const code = terms.some(({ term }) => term.kind === "code") ? await approvedCodeFixes(input, offer.vehicle) : undefined;
  if (code !== undefined) requireWholeCodeWithdrawals(offer, code);
  const coveredLaunches: ReviewLaunch[] = [];
  for (const { term, covered } of terms) {
    const approved = term.kind === "code" ? code?.get(term.dispositionSetId) : await approvedCriteriaFix(input, offer, term.pass);
    if (approved === undefined || term.findingIds.some(id => !approved.findingIds.includes(id))) throw unapprovedFix();
    if (covered) coveredLaunches.push(approved.launch);
  }
  return unconfirmedCriteriaForStop(coveredLaunches);
}

async function approvedCriteriaFix(input: StopCheckout, offer: AcceptedStopOffer, pass: number) {
  if (offer.vehicle !== "singleton") return undefined;
  const { store, owner } = input;
  const approved = await readApprovedCriteriaFixes(store, owner, pass);
  if (approved === null) return undefined;
  return { findingIds: approved.findingIds, launch: approved.launch };
}

/** project the unique criteria identities a stop leaves unconfirmed for its covered launches */
export function unconfirmedCriteriaForStop(launches: readonly ReviewLaunch[]): ReviewLaunchCriterionIdentity[] {
  const criteria = new Map<string, ReviewLaunchCriterionIdentity>();
  for (const launch of launches) {
    if (!("criteria" in launch)) continue;
    for (const { locus, headingPath, ordinal, digest } of launch.criteria) {
      const criterion = { locus, headingPath, ordinal, digest };
      criteria.set(canonicalDigest(criterion), criterion);
    }
  }
  return [...criteria.values()];
}

function unaskedFixTerms({ fixes, unaskedFixes = [] }: AcceptedStopOffer): string {
  // a stop that names a finding's fix leaves the earlier marks standing, for every fix it names
  const marks = fixes.length === 0 ? "The author's marks are still owed at the head that lands."
    : "It names a finding's fix too, so the author's earlier marks stand unconfirmed for all of them.";
  return `The stop also ends a criteria read asked for only because of ${unaskedFixes.join(", ")}, so no reader confirms the criteria after `
    + `that. ${marks} A criteria read owed for another reason stays owed: the unit's first, one for a changed design or criterion that the `
    + "author has not marked again, or one for a fix this stop doesn't name. If the read has already returned, record its result before "
    + "accepting, since ARC cannot tell it from one that never ran.";
}

/** bind the observed stop coordinates and exact fix terms for acceptance */
export function bindReviewStopOffer(offer: AcceptedStopOffer): OfferedReviewStop {
  const disclosure = offer.unaskedFixes === undefined ? acceptedStopDisclosure
    : { ...acceptedStopDisclosure, fixTerms: unaskedFixTerms(offer) };
  return { ...header, diagnostics: [], state: "offered", nextAction: "obtain-owner-acceptance", disclosure,
    payload: { offer, offerReference: bindReviewStopOfferReference(offer) } };
}

async function acceptStop(input: StopCheckout, request: Extract<ReviewStopRequest, { action: "accept" }>): Promise<ReviewStopEnvelope> {
  const { offerReference, judgment: { mode, postPublicationFixes: given, ...words } } = request;
  void mode;
  const offer = parseReviewStopOfferReference(offerReference);
  const postPublicationFixes = fixRoundStopAnswers(request.fixRound, offer, given);
  const answer = { ...words, ...(postPublicationFixes === undefined ? {} : { postPublicationFixes }) };
  const { repositoryId, owner, lineage, authorIdentity } = input;
  const ownOffer = offer.repositoryId === repositoryId && sameOwner(offer.owner, owner) && offer.vehicle === lineage.vehicleKind;
  if (!ownOffer) {
    throw changedOffer(`The offer names ${offer.owner.name} in repository ${offer.repositoryId}, not this checkout's owner.`, offer);
  }
  requireNamedAnswers(offer, postPublicationFixes);
  const { headSha } = offer.pair;
  const choice = { kind: "accepted-stop" as const, offer, pair: offer.pair, ...answer };
  const decision: ReviewDecision = { schemaVersion: 1, lane: "standard",
    subject: { lineage: { ...lineage, headSha }, headSha, subjectDigest: null },
    choice,
    basis: { passCount: offer.passCount }, decidedBy: authorIdentity, decidedAt: new Date().toISOString() };
  const decisions = createReviewDecisionPort(input.store, owner);
  const prior = await decisions.read(reviewDecisionKey(decision));
  if (prior !== null) return recordedStop(input, prior);
  const live = { ...input, store: input.reads?.live ?? input.store };
  if (request.fixRound !== undefined) await requireUnlaunchedAnswers(live.store, owner, postPublicationFixes, request.fixRound);
  await requireUnaskedAnswers(live, offer, postPublicationFixes);
  const unconfirmedCriteria = await requireApprovedFixes(live, offer);
  const current = await observeOffer(live, offer, () => Promise.resolve(offer.baseTipSha));
  if (offerIdentity(offer) !== offerIdentity(current)) {
    throw changedOffer("The checkout or review progress changed since the offer.", offer);
  }
  const finalDecision = { ...decision, decidedAt: new Date().toISOString(),
    choice: { ...choice, ...(unconfirmedCriteria.length === 0 ? {} : { unconfirmedCriteria }) } };
  return recordedStop(input, await decisions.create(finalDecision));
}

/** offer a stop or record the Owner's exact response to the same offer */
export async function executeReviewStop(request: ReviewStopRequest, options: ReviewInvocationInput): Promise<ReviewStopEnvelope> {
  const input = await readStopCheckout(options);
  if (request.action === "accept") return acceptStop(input, request);
  const terms = request.terms ?? emptyTerms;
  const readBaseTip = observeReviewBaseTip(input);
  const offer = await observeOffer(input, terms, () => readBaseTip().catch((error: unknown) => {
    if (error instanceof LocalTargetDerivationError && error.reason === "unavailable-base-tip") {
      throw changedOffer(error.message, terms);
    }
    throw error;
  }));
  if (offer.withdrawals.some(term => term.kind === "code")) {
    requireWholeCodeWithdrawals(offer, await approvedCodeFixes(input, offer.vehicle));
  }
  return bindReviewStopOffer(offer);
}
