/** Canonical review-progress binding for publication readiness. */
import { canonicalDigest, sortByCanonicalBytes, type CanonicalDigest } from "../../../../kernel/index.js";
import { laneSubjectOwner, type LaneSubjectOwner } from "../../../../../scripts/review-gate/core/lane-admission.js";
import type { ListingOutcome, StoreRecord } from "../../../read.js";
import type { StoreView } from "../../../write-check.js";
import type { OwnerIdentity, StateVersion } from "../../../identity.js";
import { reviewListingRefusal } from "../fact-access.js";
import { StoreRefusalError } from "../../../refusal-error.js";
import { parseReviewOutcome } from "../outcome/parser.js";
import { reviewOutcomeKey } from "../outcome/key.js";
import { parseReviewEvidence } from "../evidence/parser.js";
import { parseReviewDecision } from "../decision/parser.js";
import { decodeReviewEvidenceRootSelection } from "../evidence-root-selection/parser.js";
import { decodeReviewLaunch } from "../launch/schema.js";
import { isLiveReviewVehicle, reviewLineageIsLive } from "../live-vehicle.js";
import { reviewDecisionIsLive } from "../decision/access.js";
import { reviewDecisionKey } from "../decision/key.js";

/** Identity-bearing portion of a pending attempt; the entire supplied state is hashed. */
export interface ReadinessInFlightAttempt {
  attemptId: string;
  hosted?: { admission: { admissionId: string } };
}
/** Completeness evidence plus only the stored fields the canonical binding reads. */
type ReviewReadinessListing = Exclude<ListingOutcome, { status: "complete" }>
  | (Omit<Extract<ListingOutcome, { status: "complete" }>, "records"> & {
    records: readonly Pick<StoreRecord, "reference" | "content">[];
  });
export interface ReviewReadinessInput {
  outcomes: ReviewReadinessListing;
  evidence: ReviewReadinessListing;
  decisions: ReviewReadinessListing;
  subjectOwner: LaneSubjectOwner;
  inFlight: readonly ReadinessInFlightAttempt[];
}
interface SingletonReadinessInput {
  singletonFacts: readonly Pick<StoreRecord, "reference" | "content">[];
  subjectOwner: Extract<LaneSubjectOwner, { kind: "head-bound" }>;
  inFlight: readonly ReadinessInFlightAttempt[];
}
export type ReviewReadinessBinding = { status: "complete"; digest: CanonicalDigest }
  | { status: "incomplete"; condition: string };

/** Select standard-lane progress for one subject owner without backend-version dependence. */
export function deriveReviewReadinessBinding(input: ReviewReadinessInput | SingletonReadinessInput): ReviewReadinessBinding {
  try {
    if ("singletonFacts" in input) return deriveSingletonReadiness(input);
    const outcomes = readListing(input.outcomes, "review/outcome", parseReviewOutcome, reviewOutcomeKey)
      .filter(({ value }) => value.lane === "standard"
        && canonicalDigest(laneSubjectOwner(value.lineage)) === canonicalDigest(input.subjectOwner));
    const outcomeKeys = new Set(outcomes.map(({ key }) => key));
    const evidence = readListing(input.evidence, "review/evidence", parseReviewEvidence, (value) => value.dispositionSet.dispositionSetId)
      .filter(({ value }) => outcomeKeys.has(value.result.outcomeKey));
    const decisions = readListing(input.decisions, "review/decision", parseReviewDecision, reviewDecisionKey);
    const grants = decisions.filter(({ value }) => value.lane === "standard"
      && canonicalDigest(laneSubjectOwner(value.subject.lineage)) === canonicalDigest(input.subjectOwner)
      && value.choice.kind === "extra-pass" && value.choice.precondition.kind === "approved-fix");
    const grantKeys = new Set(grants.map(({ key }) => key));
    const withdrawals = decisions.filter(({ value }) => value.choice.kind === "withdrawal" && grantKeys.has(value.choice.decisionKey));
    const endedAttempts = new Set(outcomes.map(({ value }) => value.attemptId));
    const endedAdmissions = new Set(outcomes.flatMap(({ value }) => value.hosted === undefined ? [] : [value.hosted.admission.admissionId]));
    const inFlight = input.inFlight.filter((attempt) => !endedAttempts.has(attempt.attemptId)
      && (attempt.hosted === undefined || !endedAdmissions.has(attempt.hosted.admission.admissionId)))
      .map((attempt) => ({ attemptId: attempt.attemptId, digest: canonicalDigest(attempt) }));
    return { status: "complete", digest: canonicalDigest({ domain: "arc.review.readiness/v1",
      outcomes: bindingEntries(outcomes), evidence: bindingEntries(evidence),
      decisions: bindingEntries([...grants, ...withdrawals]), inFlight: sortByCanonicalBytes(inFlight) }) };
  } catch (error) {
    return { status: "incomplete", condition: error instanceof Error ? error.message : String(error) };
  }
}

interface BindingRecord<T> { key: string; digest: CanonicalDigest; value: T }

function bindingEntries(records: readonly BindingRecord<unknown>[]) {
  return sortByCanonicalBytes(records.map(({ key, digest }) => ({ key, digest })));
}

function readListing<T>(listing: ReviewReadinessListing, kind: string, parse: (content: string) => T | null,
  keyOf: (value: T) => string): BindingRecord<T>[] {
  if (listing.status === "absent") return [];
  if (listing.status === "unreadable") throw new Error(`${kind}: ${listing.condition}`);
  if (listing.missed || listing.diagnostics.length > 0) throw new Error(`${kind}: incomplete listing`);
  const keys = new Set<string>();
  return listing.records.map((record) => {
    const value = parse(record.content), key = record.reference.key;
    if (value === null || record.reference.kind !== kind || typeof key !== "string"
      || key !== keyOf(value) || keys.has(key)) throw new Error(`${kind}: invalid content or duplicate/mismatched key`);
    keys.add(key);
    return { key, value, digest: canonicalDigest(JSON.parse(record.content) as unknown) };
  });
}

const singletonReadinessKinds = ["review/launch", "review/outcome", "review/evidence",
  "review/evidence-root-selection", "review/decision", "review/adversarial-pass"] as const;

/** read the complete owner-scoped review facts consumed by closure */
export async function readSingletonReadinessFacts(view: Pick<StoreView, "list">, owner: OwnerIdentity):
Promise<readonly StoreRecord[]> {
  const list = (kind: (typeof singletonReadinessKinds)[number], asOf?: StateVersion) =>
    view.list({ family: "review", kind, owner, ...(asOf === undefined ? {} : { asOf }) });
  const [first, ...kinds] = singletonReadinessKinds;
  const launches = await list(first);
  const launchRecords = readinessRecords(launches);
  const asOf = launches.status === "ok" && launches.result.status !== "unreadable" ? launches.result.asOf : undefined;
  const remaining = await Promise.all(kinds.map(kind => list(kind, asOf)));
  return [...launchRecords, ...remaining.flatMap(readinessRecords)];
}

function readinessRecords(result: Awaited<ReturnType<StoreView["list"]>>): StoreRecord[] {
  const refusal = reviewListingRefusal(result);
  if (refusal !== null) throw new StoreRefusalError(refusal, true);
  return result.status === "ok" && result.result.status === "complete" ? result.result.records : [];
}

function deriveSingletonReadiness(input: SingletonReadinessInput): ReviewReadinessBinding {
  const outcomes = input.singletonFacts.flatMap(({ reference, content }) => {
    if (reference.kind !== "review/outcome") return [];
    const outcome = parseReviewOutcome(content);
    if (outcome === null) throw new Error("review/outcome: invalid content");
    return [outcome];
  });
  const liveOutcomes = outcomes.filter(outcome => reviewLineageIsLive("singleton", outcome.lineage));
  const historical = new Set(outcomes.filter(outcome => !reviewLineageIsLive("singleton", outcome.lineage)).map(reviewOutcomeKey));
  const facts = input.singletonFacts.filter(record => singletonReadinessFact(record, historical))
    .map(({ reference, content }) => ({
      kind: reference.kind, key: reference.key, digest: canonicalDigest(JSON.parse(content) as unknown),
    }));
  const endedAttempts = new Set(liveOutcomes.map(outcome => outcome.attemptId));
  const endedAdmissions = new Set(liveOutcomes.flatMap(outcome => outcome.hosted === undefined ? [] : [outcome.hosted.admission.admissionId]));
  const pending = input.inFlight.filter(attempt => !endedAttempts.has(attempt.attemptId)
    && (attempt.hosted === undefined || !endedAdmissions.has(attempt.hosted.admission.admissionId)));
  return { status: "complete", digest: canonicalDigest({
    domain: "arc.review.singleton-readiness/v1", owner: input.subjectOwner.vehicleIdentity,
    facts: sortByCanonicalBytes(facts), pending: sortByCanonicalBytes(pending.map(attempt => canonicalDigest(attempt))),
  }) };
}


function singletonReadinessFact({ reference, content }: SingletonReadinessInput["singletonFacts"][number],
  historical: ReadonlySet<string>): boolean {
  switch (singletonReadinessKinds.find(kind => kind === reference.kind)) {
    case "review/launch": {
      const parsed = decodeReviewLaunch(content);
      if (!parsed.success) throw new Error("review/launch: invalid content");
      return isLiveReviewVehicle("singleton", parsed.data.binding.kind);
    }
    case "review/outcome":
      return !historical.has(reference.key as string);
    case "review/evidence": {
      const evidence = parseReviewEvidence(content);
      if (evidence === null) throw new Error("review/evidence: invalid content");
      return !isLiveReviewVehicle("errand", evidence.binding?.kind ?? "") && !historical.has(evidence.result.outcomeKey);
    }
    case "review/evidence-root-selection": {
      const selection = decodeReviewEvidenceRootSelection(content);
      if (!selection.success) throw new Error("review/evidence-root-selection: invalid content");
      return !historical.has(selection.data.outcomeKey);
    }
    case "review/decision": {
      const decision = parseReviewDecision(content);
      if (decision === null) throw new Error("review/decision: invalid content");
      return reviewDecisionIsLive("singleton", decision);
    }
    case "review/adversarial-pass":
    case undefined:
      return true;
  }
}
