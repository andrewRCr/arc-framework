/**
 * the lifecycle-artifact facts of a stored design unit, where a singleton owes Completion Notes only when its landing
 * differs from its plan. Both stored readiness callers read through here, so they cannot disagree.
 *
 * @module
 */
import type { Store } from "../../lib/store/contract.js";
import type { StoreRecord } from "../../lib/store/read.js";
import { sameOwner, type OwnerIdentity } from "../../lib/store/identity.js";
import { canonicalize } from "../../lib/kernel/index.js";
import { storeRemedyText } from "../../lib/store/native-refusal.js";
import { StoreRefusalError } from "../../lib/store/refusal-error.js";
import { ReviewOwnerSelectionError } from "../../lib/store/kinds/review/errors.js";
import { listLiveReviewLaunches } from "../../lib/store/kinds/review/launch/access.js";
import type { ReviewLaunch } from "../../lib/store/kinds/review/launch/schema.js";
import { readStoredSubmissionBoundary } from "../../lib/store/kinds/review/integration-boundary/access.js";
import { createReviewDecisionPort } from "../../lib/store/kinds/review/decision/access.js";
import { reviewFactListingError } from "../../lib/store/kinds/review/fact-access.js";
import { readLiveReviewVehicle } from "../../lib/store/kinds/review/live-vehicle.js";
import { lacksCompletionNotes, lifecycleArtifactFacts, type CompletionRequirement, type LandingFix } from "./readiness-artifact-facts.js";
import type { ReviewReadinessFact } from "./readiness-contract.js";

type SingletonLaunch = Extract<ReviewLaunch, { criteria: unknown }>;
type LandingOwner = { store: Store; owner: OwnerIdentity; repositoryId: string };
type KeyedFix = { answer: LandingFix; key: string };

/** the stored meta and the reads its landing evidence comes from */
export interface StoredLifecycleArtifactInput {
  cwd: string;
  store: Store;
  record: StoreRecord;
  path: string;
  projectId: () => Promise<string>;
}

/** a read of the landing's evidence that refused, reported as the fact that takes the place of a requirement */
class LandingEvidenceUnread extends Error {
  constructor(readonly fact: ReviewReadinessFact) {
    super(fact.message);
    this.name = "LandingEvidenceUnread";
  }
}

async function readEvidence<T>(store: Store, evidence: { label: string; path: string }, read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    const refused = error instanceof StoreRefusalError
      ? { code: error.refusal.code, detail: `${error.refusal.condition} ${storeRemedyText(store, error.refusal.remedy)}` }
      : error instanceof ReviewOwnerSelectionError ? { code: "record-malformed", detail: error.message } : undefined;
    if (refused === undefined) throw error;
    const code = refused.code === "not-found" ? "missing-artifact" : refused.code === "record-malformed" ? "malformed-artifact"
      : "unreadable-artifact";
    throw new LandingEvidenceUnread({ code, path: evidence.path,
      message: `Whether Completion Notes are owed is undecided: the ${evidence.label} could not be read. ${refused.detail}` });
  }
}

async function readCompletionRequirement(input: StoredLifecycleArtifactInput): Promise<CompletionRequirement> {
  const { store, record } = input, owner = record.reference.owner;
  // a present section is validated as written, so its evidence is never read
  if (!lacksCompletionNotes(record.content) || owner.type !== "work-item" || owner.uid === undefined) return { kind: "always" };
  const at = (kind: string, label: string) => ({ label, path: `${kind}:${owner.name}` });
  const boundary = await readEvidence(store, at("review/integration-boundary", "integration boundary"),
    () => readStoredSubmissionBoundary(input.cwd, owner.name, { store, owner }));
  // only a singleton's version-three boundary has launched marks; a private delivery plan keeps the section owed
  if (boundary?.schemaVersion !== 3) return { kind: "always" };
  const repositoryId = await input.projectId();
  const launches = (await readEvidence(store, at("review/launch", "review launches"), () => listLiveReviewLaunches(store, owner)))
    .flatMap(({ value }) => "criteria" in value && value.repositoryId === repositoryId ? [value] : []);
  const last = launches.at(-1);
  if (last === undefined) return { kind: "unwitnessed" };
  const stopped = await readEvidence(store, at("review/decision", "accepted stops"),
    () => readStoppedFixes({ store, owner, repositoryId }));
  const criteria = differingCriteria(last);
  const fixes = landingFixes(launches, stopped);
  return criteria.length === 0 && fixes.length === 0 ? { kind: "as-planned" } : { kind: "differs", criteria, fixes };
}

function fixAnswer(answer: LandingFix, pass?: number, dispositionSetId?: string): KeyedFix {
  return { answer, key: canonicalize([pass ?? null, dispositionSetId ?? null, answer.fixId]) };
}

/** the answers the unit's stops hold, and the fixes they name that no finding asked for */
interface StoppedFixes { answers: KeyedFix[]; unasked: ReadonlySet<string> }

async function readStoppedFixes({ store, owner, repositoryId }: LandingOwner): Promise<StoppedFixes> {
  const listing = await createReviewDecisionPort(store, owner).list();
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  const stops = listing.records.flatMap(({ value: { choice } }) => choice.kind === "accepted-stop"
    && choice.offer.repositoryId === repositoryId && sameOwner(choice.offer.owner, owner) ? [choice] : []);
  if (stops.length === 0) return { answers: [], unasked: new Set() };
  const vehicle = await readLiveReviewVehicle(store, owner);
  // withdrawal leaves the performed fixes in the landing
  const live = stops.filter(({ offer }) => offer.vehicle === vehicle);
  const answers = live.flatMap(({ postPublicationFixes, offer }) =>
    (postPublicationFixes ?? []).map(answer => {
      const matches = offer.fixes.filter(fix => fix.findingIds.includes(answer.fixId));
      const approval = matches.length === 1 ? matches[0] : undefined;
      return fixAnswer(answer, approval?.kind === "criteria" ? approval.pass : undefined,
        approval?.kind === "code" ? approval.dispositionSetId : undefined);
    }));
  return { answers, unasked: new Set(live.flatMap(({ offer }) => offer.unaskedFixes ?? [])) };
}

/** every answer recorded since the first publication that changes a shipped outcome or adds a deferral, one per fix */
function landingFixes(launches: readonly SingletonLaunch[], stopped: StoppedFixes): LandingFix[] {
  const answers = launches.flatMap(launch => (launch.postPublicationFixes ?? []).map(answer => {
    const approval = launch.fixRoundApproval;
    const criteria = approval?.criteria?.findingIds.includes(answer.fixId) ? approval.criteria.pass : undefined;
    // a stop keys a fix no finding asked for by its name alone, so its launch answer does too
    const code = criteria === undefined && !stopped.unasked.has(answer.fixId) ? approval?.codeDispositionSetId : undefined;
    return fixAnswer(answer, criteria, code);
  }));
  const byFix = new Map<string, LandingFix>();
  for (const { answer, key } of [...answers, ...stopped.answers]) {
    const seen = byFix.get(key);
    byFix.set(key, { fixId: answer.fixId,
      shippedOutcomeChanged: answer.shippedOutcomeChanged || seen?.shippedOutcomeChanged === true,
      addsDeferral: answer.addsDeferral || seen?.addsDeferral === true });
  }
  return [...byFix.values()].filter(fix => fix.shippedOutcomeChanged || fix.addsDeferral);
}

/**
 * each fix after publication whose recorded answers change a shipped outcome or add a deferral, from the unit's launches
 * and every stop, whether or not its Completion Notes are composed
 */
export async function readQualifyingLandingFixes(input: LandingOwner): Promise<LandingFix[]> {
  const { store, owner, repositoryId } = input;
  const launches = (await listLiveReviewLaunches(store, owner))
    .flatMap(({ value }) => "criteria" in value && value.repositoryId === repositoryId ? [value] : []);
  const stopped = await readStoppedFixes(input);
  return landingFixes(launches, stopped);
}

/** a mark met as planned is `[x]` naming no deviation; every other mark is a landing that differs from its plan */
function differingCriteria(launch: SingletonLaunch): string[] {
  return launch.criteria.flatMap(({ locus, state, deviation }) => state === "[x]" && deviation === null ? [] : [locus]);
}

/** read a stored design unit's lifecycle-artifact facts, deciding whether an absent Completion Notes section is owed */
export async function readStoredLifecycleArtifactFacts(input: StoredLifecycleArtifactInput): Promise<ReviewReadinessFact[]> {
  return (await readStoredLifecycleArtifacts(input)).facts;
}

/** read the artifact facts with any failure to establish whether Completion Notes are owed */
export async function readStoredLifecycleArtifacts(input: StoredLifecycleArtifactInput):
Promise<{ facts: ReviewReadinessFact[]; landingEvidenceUnread?: string }> {
  const requirement = await readCompletionRequirement(input).catch((error: unknown) => {
    if (error instanceof LandingEvidenceUnread) return { kind: "unreadable" as const, facts: [error.fact] };
    throw error;
  });
  const facts = lifecycleArtifactFacts(input.record.content, input.path, requirement);
  return { facts, landingEvidenceUnread: requirement.kind === "unreadable" ? requirement.facts[0]?.message : undefined };
}
