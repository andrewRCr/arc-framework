/** Select pre-publication replay codecs and preserve only the selected backend's call inputs. */
import { spineRemedy } from "../scripts/integration/spine-refusal.js";
import { ReviewCommandErrorEnvelopeSchema } from "../scripts/review-gate/core/review-command-envelope.js";
import { canonicalize, type CanonicalDigest } from "../lib/kernel/index.js";
import type { CandidateRead, PrePublicationSavedGrantChecks, PrePublicationCompositionInput } from "../scripts/review-gate/policy/pre-publication-contract.js";
import type { ReviewTarget } from "../scripts/review-gate/core/gate-contract-v2-schema.js";
import { PrePublicationLaneJudgmentsSchema } from "../scripts/review-gate/policy/pre-publication-request.js";
import { decodePrePublicationReplay, encodePrePublicationReplay, type PrePublicationReplayInput,
  type PrePublicationReplayInputV2 } from "../scripts/review-gate/policy/pre-publication-replay.js";

/** The caller's parsed judgment inputs, each absent unless its option named a source. */
export interface ReviewPrePublicationJudgment {
  selfReview: "settled" | undefined;
  changeSet: unknown;
  lanes: unknown;
  scopeJudgmentTarget?: ReviewTarget;
  /** Internal read-only checks, excluded from every persisted replay projection. */
  savedGrantChecks?: PrePublicationSavedGrantChecks;
}

interface CallInput {
  resume?: string;
  selfReview?: "settled";
  changeSet?: string;
  lanes?: string;
}

/** The handler dependencies reading a call needs: its root, its caller-supplied sources, and the selected backend. */
interface ReplayAccess {
  resolveRoot(cwd: string): string | null;
  readText(source: string): Promise<string>;
  boundarySchemaVersion?(root: string): 1 | 2;
}

type PrePublicationContinuation = Omit<PrePublicationReplayInput, "frontlineCeilingHeadSha">;

/** Decode a saved token for execution, dropping the retired lane's judgments and its ceiling binding. */
export function decodePrePublicationContinuation(token: string, schemaVersion: 1 | 2 = 1): PrePublicationContinuation {
  const replay = decodePrePublicationReplay(token, schemaVersion);
  delete replay.frontlineCeilingHeadSha;
  const { lanes } = replay;
  if (lanes !== null && typeof lanes === "object" && !Array.isArray(lanes)) {
    const retained = { ...lanes };
    delete retained.frontline;
    replay.lanes = retained;
  }
  return replay;
}

/** Read the caller judgments retained by a continuation. */
export function prePublicationReplayJudgment(replay: PrePublicationContinuation): ReviewPrePublicationJudgment {
  return { selfReview: replay.selfReview, changeSet: replay.changeSet, lanes: replay.lanes,
    scopeJudgmentTarget: replay.scopeJudgmentTarget };
}

/** Rebind author judgment after the recorded response proves the exact subject advance. */
export function rebindAdvancedPrePublicationReplay(replay: PrePublicationContinuation | null, candidate: CandidateRead):
  { replay: PrePublicationContinuation; judgment: ReviewPrePublicationJudgment; priorSubject: CanonicalDigest } | null {
  if (replay === null || replay.attestationOrderingRecovery !== undefined || candidate.status !== "current"
    || replay.candidateId !== candidate.candidateId || candidate.reviewResponsePriorSubject === undefined
    || replay.candidateSubjectDigest !== candidate.reviewResponsePriorSubject) return null;
  const { standard } = PrePublicationLaneJudgmentsSchema.parse(replay.lanes ?? {});
  const rebound: PrePublicationContinuation = { candidateId: candidate.candidateId, candidateSubjectDigest: candidate.subjectDigest,
    selfReview: replay.selfReview, changeSet: replay.changeSet, scopeJudgmentTarget: replay.scopeJudgmentTarget,
    lanes: standard?.scopeMode === undefined ? {} : { standard: { scopeMode: standard.scopeMode } } };
  return { replay: rebound, judgment: prePublicationReplayJudgment(rebound), priorSubject: candidate.reviewResponsePriorSubject };
}

/** Route a refused replay to the saved boundary or to fresh author judgment. */
export function advancedPrePublicationReplayRefusal(workUnit: string, reason: string,
  reentry: "fresh-judgment" | "plain-reentry"):
  ReturnType<typeof ReviewCommandErrorEnvelopeSchema.parse> {
  const command = ["arc", "review", "pre-publication", workUnit];
  return ReviewCommandErrorEnvelopeSchema.parse({
    schemaVersion: 1, mode: "review-pre-publication",
    diagnostics: [{ code: "invalid-input", message: reason }],
    error: { code: "invalid-input", message: reason },
    remedy: reentry === "plain-reentry" ? spineRemedy(
      "The saved pre-publication command does not match the current Candidate boundary.",
      "Re-enter the current Candidate's pre-publication procedure",
      command,
    ) : spineRemedy(
      "Pre-publication needs author judgment for the current Candidate subject.",
      "Supply --change-set facts and --lanes judgments in JSON files, and add --self-review settled when the author check ran",
      [...command, "--change-set", "change-set.json", "--lanes", "lanes.json"],
    ),
  });
}

/** Find a verified advance for which the call has neither a bound token nor fresh author judgment. */
export function missingAdvancedPrePublicationJudgment(candidate: CandidateRead,
  replay: PrePublicationContinuation | null, saved: PrePublicationContinuation | null, input: CallInput): boolean {
  return candidate.status === "current" && candidate.reviewResponsePriorSubject !== undefined
    && replay?.candidateId === undefined && saved?.candidateId === undefined
    && (input.changeSet === undefined || input.lanes === undefined);
}

/** Read caller sources and the selected strict replay contract with the existing request/execution error boundary. */
export async function readPrePublicationCall(input: CallInput, access: ReplayAccess): Promise<
  | { status: "ready"; root: string; schemaVersion: 1 | 2; replay: PrePublicationContinuation | null; judgment: ReviewPrePublicationJudgment }
  | { status: "failed"; error: unknown; stage: "request" | "execution" }
> {
  let replay: PrePublicationContinuation | null;
  let judgment: ReviewPrePublicationJudgment;
  try {
    replay = input.resume === undefined ? null : decodePrePublicationContinuation(input.resume);
    const read = async (source: string | undefined): Promise<unknown> =>
      source === undefined ? undefined : JSON.parse(await access.readText(source));
    judgment = replay === null ? { selfReview: input.selfReview, changeSet: await read(input.changeSet),
      lanes: input.lanes === undefined ? undefined : PrePublicationLaneJudgmentsSchema.parse(await read(input.lanes)) } : prePublicationReplayJudgment(replay);
  } catch (error) { return { status: "failed", error, stage: "request" }; }
  let root: string;
  let schemaVersion: 1 | 2;
  try {
    const resolved = access.resolveRoot(process.cwd());
    if (resolved === null) throw new Error("Not inside an ARC project.");
    root = resolved;
    schemaVersion = access.boundarySchemaVersion?.(root) ?? 1;
  } catch (error) { return { status: "failed", error, stage: "execution" }; }
  try {
    if (input.resume !== undefined && schemaVersion === 2) {
      replay = decodePrePublicationContinuation(input.resume, 2);
      judgment = prePublicationReplayJudgment(replay);
    }
    return { status: "ready", root, schemaVersion, replay, judgment };
  } catch (error) { return { status: "failed", error, stage: "request" }; }
}

/**
 * Whether a saved scope judgment still binds this call: its target is one the call examined. A singleton call examines
 * its one target; a delivery call examines each member its selection passed through.
 */
export function scopeJudgmentTargetExamined(examined: readonly (ReviewTarget | null)[], saved: ReviewTarget): boolean {
  const key = canonicalize(saved);
  return examined.some(target => target !== null && canonicalize(target) === key);
}

type ReplayLaneJudgment = NonNullable<ReturnType<typeof PrePublicationLaneJudgmentsSchema.parse>["standard"]>;

/** Keep one lane's call inputs, and its grants only when no subject has recorded them. */
function nativeReplayLane(judgment: ReplayLaneJudgment, retainGrants: boolean) {
  const { ceilingOverride, additionalPassAuthorization } = retainGrants ? judgment : {};
  return { ...(judgment.scopeMode === undefined ? {} : { scopeMode: judgment.scopeMode }),
    ...(judgment.invocation === undefined ? {} : { invocation: judgment.invocation }),
    ...(ceilingOverride === undefined ? {} : { ceilingOverride }),
    ...(additionalPassAuthorization === undefined ? {} : { additionalPassAuthorization }) };
}

/** Project the native token's call inputs, retaining only grants no subject has recorded when requested. */
function nativeReplayLanes(input: unknown, retainGrants: boolean): Pick<NonNullable<PrePublicationReplayInputV2["lanes"]>, "standard"> | undefined {
  if (input === undefined) return undefined;
  const { standard } = PrePublicationLaneJudgmentsSchema.parse(input);
  if (standard === undefined) return undefined;
  const call = nativeReplayLane(standard, retainGrants);
  return Object.keys(call).length === 0 ? undefined : { standard: call };
}

type RecordedGrantMatch = (judgment: unknown) => Promise<boolean>;

async function nativeLaneGrantsMatch(supplied: ReplayLaneJudgment | undefined,
  retained: ReplayLaneJudgment | undefined, recordedGrant?: RecordedGrantMatch): Promise<boolean> {
  for (const field of ["ceilingOverride", "additionalPassAuthorization"] as const) {
    const value = supplied?.[field];
    if (value === undefined) continue;
    const prior = retained?.[field];
    if (prior === undefined) {
      if (!await recordedGrant?.({ [field]: value })) return false;
    } else if (canonicalize(value) !== canonicalize(prior)) return false;
  }
  return true;
}

/** Require explicit inputs to retain saved authority while comparing native routing in its normalized form. */
export async function prePublicationJudgmentMatchesSaved(caller: ReviewPrePublicationJudgment,
  saved: PrePublicationContinuation, schemaVersion: 1 | 2, recordedGrant?: RecordedGrantMatch): Promise<boolean> {
  const projection = (value: ReviewPrePublicationJudgment) => {
    const lanes = schemaVersion === 2 ? nativeReplayLanes(value.lanes, false) : value.lanes;
    return { ...(value.selfReview === undefined ? {} : { selfReview: value.selfReview }),
      ...(value.changeSet === undefined ? {} : { changeSet: value.changeSet }),
      ...(lanes === undefined ? {} : { lanes }) };
  };
  if (canonicalize(projection(caller)) !== canonicalize(projection(prePublicationReplayJudgment(saved)))) return false;
  if (schemaVersion === 1) return true;
  if (caller.scopeJudgmentTarget !== undefined
    && canonicalize(caller.scopeJudgmentTarget) !== canonicalize(saved.scopeJudgmentTarget ?? null)) return false;
  const supplied = PrePublicationLaneJudgmentsSchema.parse(caller.lanes ?? {});
  const retained = PrePublicationLaneJudgmentsSchema.parse(saved.lanes ?? {});
  return nativeLaneGrantsMatch(supplied.standard, retained.standard, recordedGrant);
}

/** Defer stripped-grant comparison until composition has selected its exact subject and progress. */
export async function prepareSavedPrePublicationJudgment(caller: ReviewPrePublicationJudgment,
  saved: PrePublicationContinuation, schemaVersion: 1 | 2, judgment: ReviewPrePublicationJudgment,
  binding: Omit<PrePublicationSavedGrantChecks, "checks">): Promise<ReviewPrePublicationJudgment | null> {
  const checks: PrePublicationSavedGrantChecks["checks"][number][] = [];
  const matches = await prePublicationJudgmentMatchesSaved(caller, saved, schemaVersion, grant => {
    const parsed = PrePublicationLaneJudgmentsSchema.parse({ standard: grant }).standard;
    if (parsed === undefined) return Promise.resolve(false);
    checks.push({ lane: "standard", judgment: parsed });
    return Promise.resolve(true);
  });
  return !matches ? null : checks.length === 0 ? judgment : { ...judgment, savedGrantChecks: { ...binding, checks } };
}

/** Project only composition inputs; internal checks never enter a replay token. */
export function prePublicationCompositionInput(workUnit: string, judgment: ReviewPrePublicationJudgment): PrePublicationCompositionInput {
  return { workUnit,
    ...(judgment.scopeJudgmentTarget === undefined ? {} : { scopeJudgmentTarget: judgment.scopeJudgmentTarget }),
    ...(judgment.selfReview === undefined ? {} : { selfReview: judgment.selfReview }),
    ...(judgment.changeSet === undefined ? {} : { changeSet: judgment.changeSet }),
    ...(judgment.lanes === undefined ? {} : { lanes: judgment.lanes }),
    ...(judgment.savedGrantChecks === undefined ? {} : { savedGrantChecks: judgment.savedGrantChecks }) };
}

/**
 * Emit an exact continuation, retaining decisions only in the repository replay contract. A native continuation keeps
 * the call's ceiling-override and additional-pass grants only when `retainGrants` says no subject has recorded them.
 */
export function buildPrePublicationResumeCommand(input: {
  workUnit: string; candidateId: CanonicalDigest; candidateSubjectDigest: CanonicalDigest;
  judgment: ReviewPrePublicationJudgment; replaySelfReview: "settled" | undefined; replayLanes: unknown;
  scopeJudgmentTarget?: ReviewTarget;
  schemaVersion: 1 | 2; retainGrants?: boolean;
}): string {
  const common = { candidateId: input.candidateId, candidateSubjectDigest: input.candidateSubjectDigest,
    ...(input.replaySelfReview === undefined ? {} : { selfReview: input.replaySelfReview }),
    ...(input.judgment.changeSet === undefined ? {} : { changeSet: input.judgment.changeSet }),
    ...(input.scopeJudgmentTarget === undefined ? {} : { scopeJudgmentTarget: input.scopeJudgmentTarget }) };
  const lanes = input.schemaVersion === 2 ? nativeReplayLanes(input.replayLanes, input.retainGrants === true) : input.replayLanes;
  const resume = encodePrePublicationReplay({ ...common, ...(lanes === undefined ? {} : { lanes }) }, input.schemaVersion);
  return `arc review pre-publication ${input.workUnit} --resume ${resume}`;
}

/** Preserve the saved command as the remedy when explicit post-attestation judgment differs. */
export function postAttestJudgmentMismatch(command: string): ReturnType<typeof ReviewCommandErrorEnvelopeSchema.parse> {
  const message = "The explicit Owner judgment differs from the pending post-attest continuation for this Candidate and head.";
  return ReviewCommandErrorEnvelopeSchema.parse({
    schemaVersion: 1,
    mode: "review-pre-publication",
    diagnostics: [{ code: "post-attest-judgment-mismatch", message }],
    error: { code: "post-attest-judgment-mismatch", message },
    remedy: spineRemedy(
      "The pending continuation retains the recorded Owner judgment.",
      "Run the saved resume command",
      command.split(" "),
    ),
  });
}
