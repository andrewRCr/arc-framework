/** bind and size the committed checkout before recording a launch */
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { createReviewLaunch } from "../../../lib/store/kinds/review/launch/access.js";
import { ReviewOwnerSelectionError, ReviewRemarkingRequiredError } from "../../../lib/store/kinds/review/errors.js";
import { ReviewLaunchEnvelopeSchema, type CriteriaAmendment, type ReviewLaunchRequest } from "../core/review-launch-command-schema.js";
import { resolveReviewLaunchInvocation, type ReviewInvocationInput } from "./invocation.js";
import type { readReviewLaunchSource } from "./review-launch-source.js";
import { requireRoutedLaunchCaptures } from "./review-launch-captures.js";
import { observeReviewLaunchTarget, sizeReviewLaunch } from "./review-launch-sizing.js";
import { bindReviewLaunchCriteria, identifyCriteria, invalidCriteria, requireMetCriteriaMarks } from "./review-launch-criteria.js";
import { prepareCriteriaAmendment, publishCriteriaAmendment } from "./review-launch-amendment.js";
import { bindCriteriaFixRead, bindCriteriaFixWitness, readAcceptedCriteriaFixMarks } from "./review-launch-criteria-fixes.js";
import { HostedWholeTargetRequiredError } from "./hosted-request-input.js";
import { launchPermitsWholeTarget, readOwedReviewSources, readReviewLaunchRouting } from "./review-launch-routing.js";
import { hasDeliveryReviewPlan } from "./accepted-stop-policy.js";
import { createReviewOutcomePort } from "../../../lib/store/kinds/review/outcome/access.js";
import { compareLaunchMarks, hasAcceptedFixMarks, hasDeclinedCriteriaRead, observeMarksWitness, readMarkingToResume, readPriorLaunchMarks } from "./review-launch-marks.js";
import { withRepositoryReviewOperationLock } from "../hosts/local/git-common-state.js";
import type { ReviewFixRoundApproval, ReviewLaunch, ReviewLaunchCodeRead, ReviewLaunchCriteriaMarkingSchema, ReviewLaunchReadSkip } from "../../../lib/store/kinds/review/launch/schema.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import type { ReviewLaunchCriterion } from "../../../lib/store/kinds/review/launch/criteria.js";
import type { StoredReviewFact } from "../core/ports.js";
import type { z } from "zod";
import type { ReviewLaunchDesign } from "../core/review-launch-design.js";
import { readBoundLaunchDesign } from "./review-launch-design.js";
import { carryFixRound } from "./review-launch-fix-round.js";

type LaunchInput = ReviewInvocationInput & ReturnType<typeof resolveReviewLaunchInvocation>;
type LaunchSource = Awaited<ReturnType<typeof readReviewLaunchSource>>;
type CodeReadAdmission = { target: ReviewTarget; codeRead: ReviewLaunchCodeRead; supersedes?: string };
type LaunchRouting = Awaited<ReturnType<typeof readReviewLaunchRouting>>;
type PreparedAmendment = Awaited<ReturnType<typeof prepareCriteriaAmendment>>;
type LaunchResult = z.infer<typeof ReviewLaunchEnvelopeSchema>;
type LaunchPlan = { request: ReviewLaunchRequest; input: LaunchInput; routing: LaunchRouting; target: ReviewTarget;
  admission?: CodeReadAdmission; amendment?: PreparedAmendment; baseTipSha: string; approval?: ReviewFixRoundApproval };
type PriorCriteria = { criteria: ReviewLaunchCriterion[]; marking?: z.infer<typeof ReviewLaunchCriteriaMarkingSchema> };

function amendmentPayload(amendment: PreparedAmendment, request: ReviewLaunchRequest): { criteriaAmendment?: CriteriaAmendment } {
  if (amendment === undefined) return {};
  return { criteriaAmendment: { ...amendment.facts,
    marksOnly: amendment.facts.affected.length > 0 && request.criteriaReaderUnavailable === true } };
}

function launchRecordedAt(previousRecordedAt: string | undefined): string {
  const precedingInstant = previousRecordedAt === undefined ? 0 : Date.parse(previousRecordedAt);
  return new Date(Math.max(Date.now(), precedingInstant + 1)).toISOString();
}

function recordedEnvelope(written: StoredReviewFact<ReviewLaunch>,
  diagnostics: LaunchResult["diagnostics"] = [],
  facts: { criteriaAmendment?: CriteriaAmendment; chunkedCodeRead?: LaunchRouting["chunkedCodeRead"]; design?: ReviewLaunchDesign } = {}): LaunchResult {
  const { reference, version, value: launch } = written;
  return { schemaVersion: 1, mode: "review-launch", state: "recorded", nextAction: "none", diagnostics,
    payload: { reference, version, launch,
      ...("criteriaMarking" in launch && launch.criteriaMarking !== undefined ? { criteriaMarks: launch.criteriaMarking } : {}),
      ...facts } };
}

// a launch's criteria read is given the design the launch bound; one whose design moved since cannot be
async function criteriaReadDesign(launch: ReviewLaunch, source: LaunchSource, store: LaunchInput["store"]):
Promise<{ design?: ReviewLaunchDesign }> {
  if (!("criteriaRead" in launch) || launch.criteriaRead === undefined || source.design === undefined) return {};
  if (source.basis.kind === "singleton" && isDeepStrictEqual(launch.artifacts.design, source.basis.artifacts.design)) {
    return { design: source.design };
  }
  return { design: await readBoundLaunchDesign(store, source.basis.owner, launch.artifacts.design,
    "size the changeset and record a criteria-walk launch, which binds the design as it stands.") };
}

function findLaunchAmendment(source: LaunchSource, request: ReviewLaunchRequest, input: LaunchInput, target: ReviewTarget,
  admission?: CodeReadAdmission) {
  if (source.basis.kind !== "singleton" || admission !== undefined
    || request.criteriaFixesOf !== undefined || request.criteriaFixWitness !== undefined) return undefined;
  return prepareCriteriaAmendment({ store: input.store, owner: source.basis.owner,
    repositoryId: target.repositoryId, headSha: target.headSha },
  source.basis.artifacts, source.taskList?.content ?? "", request.marks);
}

async function requireCodeReadRoute(source: LaunchSource, plan: LaunchPlan,
  sizing: Awaited<ReturnType<typeof sizeReviewLaunch>>): Promise<void> {
  const { routing, request, admission } = plan;
  if (admission?.codeRead.kind === "hosted" && !launchPermitsWholeTarget(request, sizing)) {
    const marksRequired = await composeReviewLaunch(source, plan).then(() => false, (error: unknown) => {
      if (error instanceof ReviewRemarkingRequiredError) return true;
      throw error;
    });
    throw new HostedWholeTargetRequiredError(marksRequired);
  }
  if (admission !== undefined && (routing.skippedReads.some(skip => skip.read === "code")
    || (admission.codeRead.kind === "local" && request.localCodeReaderUnavailable === true)
    || (admission.codeRead.kind === "local" && request.codeSource !== undefined && request.codeSource !== "delegated-agent"))) {
    throw new ReviewOwnerSelectionError("invalid-input", "The current routing skips the code read.",
      { text: "Launch the remaining reads with the current routing, or enable a code reader before preparing another look." });
  }
}

/** the order a hosted read still owed on the pull request keeps, whatever the project's list says by now */
async function readRetainedSources(source: LaunchSource, input: LaunchInput, target: ReviewTarget,
  admission: CodeReadAdmission | undefined): Promise<readonly string[] | undefined> {
  const { owner } = source.basis;
  if (admission?.codeRead.kind !== "hosted" || await hasDeliveryReviewPlan({ ...input, owner, baseRef: target.baseRef })) return undefined;
  return readOwedReviewSources({ store: input.store, owner, repositoryId: target.repositoryId,
    outcomes: createReviewOutcomePort(input.store, owner) });
}

function admissionObservation(admission: CodeReadAdmission | undefined) {
  if (admission === undefined) return undefined;
  const { target, codeRead } = admission;
  return { target, baseTipSha: codeRead.kind === "hosted" ? codeRead.admission.observation.baseTipSha : codeRead.baseTipSha };
}

/** write one immutable launch for the exact current review source */
export async function recordReviewLaunch(request: ReviewLaunchRequest, options: ReviewInvocationInput,
  admission?: CodeReadAdmission):
Promise<z.infer<typeof ReviewLaunchEnvelopeSchema>> {
  return (await prepareReviewLaunch(request, options, admission))();
}

/** the ID of the launch a command recorded or found recorded, for a caller that admitted the launch's own code read */
export function recordedLaunchId(result: LaunchResult): string {
  if (result.state !== "recorded") throw new Error("An admitted code read has no recorded launch.");
  return result.payload.launch.id;
}

/** validate the complete launch before entering any other admission writes */
export async function prepareReviewLaunch(submitted: ReviewLaunchRequest, options: ReviewInvocationInput,
  admission?: CodeReadAdmission): Promise<() => Promise<z.infer<typeof ReviewLaunchEnvelopeSchema>>> {
  const input = resolveReviewLaunchInvocation(options);
  const { source, target, baseTipSha, confirmHead } = await observeReviewLaunchTarget(input, submitted, admissionObservation(admission));
  await requireRoutedLaunchCaptures(input, source.basis);
  const carried = await carryFixRound(submitted, input, source.basis, target, admission?.codeRead.requestId);
  const { recorded } = carried;
  if (recorded !== undefined) return async () => {
    await confirmHead();
    return recordedEnvelope(recorded, [], await criteriaReadDesign(recorded.value, source, input.store));
  };
  const { request } = carried;
  if (source.taskList !== undefined) requireMetCriteriaMarks(request.marks);
  if (request.purpose === "marks-only") return prepareMarksOnlyLaunch(source, request, input, target, confirmHead, admission, carried.approval);
  const sizing = await sizeReviewLaunch(input, source, target, baseTipSha, request);
  const resume = await resumeFollowUp(source, request, input, target, admission);
  if (resume !== undefined) return async () => {
    await confirmHead();
    return recordedEnvelope(resume, [], await criteriaReadDesign(resume.value, source, input.store));
  };
  const amendment = await findLaunchAmendment(source, request, input, target, admission);
  const routing: LaunchRouting = amendment === undefined
    ? await readReviewLaunchRouting(input.cwd, source.basis, request, sizing, await readRetainedSources(source, input, target, admission))
    : { skippedReads: request.criteriaReaderUnavailable === true ? [{ read: "criteria", reason: "no-reader" }] : [] };
  const plan = { request, input, routing, target, admission, amendment, baseTipSha, approval: carried.approval };
  await requireCodeReadRoute(source, plan, sizing);
  const chunked = routing.chunkedCodeRead === undefined ? {} : { chunkedCodeRead: routing.chunkedCodeRead };
  if (source.basis.kind === "errand" && admission === undefined && routing.owedCodeRead === undefined) {
    return () => Promise.resolve({ schemaVersion: 1, mode: "review-launch", state: "no-reads", nextAction: "none", payload: chunked,
      diagnostics: [{ code: "no-review-reads", message: "No review reads ran or are owed for this Errand." }] });
  }
  const launch = await composeReviewLaunch(source, plan);
  const diagnostics = launch.skippedReads?.length === 2 ? [
    { code: "no-review-reads", message: "No review reads ran. The launch records the criteria marks and both skip reasons." },
  ] : [];
  const publish = async (): Promise<z.infer<typeof ReviewLaunchEnvelopeSchema>> => {
    await confirmHead();
    const written = await createReviewLaunch(input.store, source.basis.owner, launch, source.observed);
    return recordedEnvelope(written, diagnostics, { ...amendmentPayload(amendment, request), ...chunked,
      ...await criteriaReadDesign(launch, source, input.store) });
  };
  return amendment === undefined ? publish : () => publishCriteriaAmendment({
    ...input, owner: source.basis.owner, repositoryId: target.repositoryId, headSha: target.headSha,
  }, amendment.facts.previousLaunchId, publish);
}

async function resumeFollowUp(source: LaunchSource, request: ReviewLaunchRequest, input: LaunchInput, target: ReviewTarget,
  admission?: CodeReadAdmission) {
  if (source.basis.kind !== "singleton" || request.purpose !== "follow-up" || admission !== undefined
    || request.criteriaFixesOf !== undefined || request.criteriaFixWitness !== undefined
    || request.postPublicationFixes !== undefined) return undefined;
  return readMarkingToResume(input, source.basis, target);
}

function prepareMarksOnlyLaunch(source: LaunchSource, request: ReviewLaunchRequest, input: LaunchInput,
  target: ReviewTarget, confirmHead: () => Promise<void>, admission?: CodeReadAdmission,
  approval?: ReviewFixRoundApproval): () => Promise<LaunchResult> {
  const { basis, observed } = source;
  if (basis.kind !== "singleton" || basis.owner.type !== "work-item" || basis.owner.uid === undefined) {
    throw invalidCriteria("A marks-only launch requires a linked design unit.");
  }
  // a fix round's answers ride with the re-marking where no read follows the fix
  const { postPublicationFixes } = request;
  if (admission !== undefined || request.criteriaFixesOf !== undefined || request.criteriaFixWitness !== undefined
    || (postPublicationFixes !== undefined && request.fixRound === undefined) || request.criteriaReaderUnavailable !== undefined
    || request.localCodeReaderUnavailable !== undefined || request.codeSource !== undefined) {
    throw new ReviewOwnerSelectionError("invalid-input", "A marks-only launch takes the sized head and criterion marks.",
      { text: "Submit the marks-only launch on its own. Use a follow-up launch when admitting a read or witnessing fixes." });
  }
  const { name: workUnit, uid } = basis.owner;
  const criteria = bindReviewLaunchCriteria(source.taskList?.content ?? "", request.marks);
  return () => withRepositoryReviewOperationLock(input.exec, input.cwd, `review-admission/${uid}`, 10_000, async () => {
    const { latest, replay } = await observeMarksWitness(input, basis, target, request);
    await confirmHead();
    if (replay !== undefined) {
      if (!isDeepStrictEqual(replay.value.criteria, criteria)
        || !isDeepStrictEqual(replay.value.postPublicationFixes, postPublicationFixes)
        || (replay.value.fixRoundApproval !== undefined && !isDeepStrictEqual(replay.value.fixRoundApproval, approval))) {
        throw invalidCriteria("The re-marking at this head is already witnessed.");
      }
      return recordedEnvelope(replay);
    }
    const launch = { id: randomUUID(), schemaVersion: 1 as const, recordedAt: launchRecordedAt(latest?.recordedAt),
      repositoryId: target.repositoryId, artifacts: basis.artifacts, criteria, criteriaMarking: "re-marked" as const,
      ...(approval === undefined ? {} : { fixRoundApproval: approval }),
      ...(postPublicationFixes === undefined ? {} : { postPublicationFixes }),
      binding: { kind: "singleton" as const, singleton: { workUnit, uid, headSha: target.headSha } } };
    return recordedEnvelope(await createReviewLaunch(input.store, basis.owner, launch, observed));
  }, input.reads);
}

async function priorCriteria(source: LaunchSource, plan: LaunchPlan): Promise<PriorCriteria | undefined> {
  const { request, input, target, admission, amendment } = plan;
  const { basis } = source;
  if (basis.kind !== "singleton" || amendment !== undefined) return undefined;
  const previous = await readPriorLaunchMarks(input.store, basis, target.repositoryId);
  if (previous === undefined) return undefined;
  if (previous.binding.singleton.headSha === target.headSha) {
    const witnessedBeforeWalk = request.purpose === "criteria-walk" && previous.criteriaMarking === "re-marked";
    const codeFollowUp = request.purpose === "follow-up" && admission !== undefined;
    return witnessedBeforeWalk || codeFollowUp ? { criteria: previous.criteria } : undefined;
  }
  return request.purpose === "follow-up" ? marksAtMovedHead(basis, previous.criteria, plan) : undefined;
}

async function marksAtMovedHead(basis: Extract<LaunchSource["basis"], { kind: "singleton" }>, criteria: ReviewLaunchCriterion[],
  { request, input, target, admission, routing, approval }: LaunchPlan): Promise<PriorCriteria | undefined> {
  if (admission === undefined && request.criteriaFixesOf === undefined && request.criteriaFixWitness === undefined
    && await hasAcceptedFixMarks(input, basis, target, request.postPublicationFixes, approval)) {
    return { criteria, marking: "accepted-unconfirmed" as const };
  }
  if (admission !== undefined || (request.criteriaFixesOf !== undefined && request.criteriaReaderUnavailable !== true)) {
    return { criteria, marking: "re-mark-after-read" as const };
  }
  if (request.criteriaFixWitness === undefined && (await compareLaunchMarks(input, basis, target)).comparison.kind === "carries") {
    return { criteria, marking: "carried" as const };
  }
  if (routing.owedCodeRead !== undefined) return { criteria, marking: "re-mark-after-read" as const };
  return routing.skippedReads.length === 2 ? { criteria, marking: "re-mark-required" as const } : undefined;
}

function composeLaunchRouting({ routing, admission }: LaunchPlan,
  marking?: z.infer<typeof ReviewLaunchCriteriaMarkingSchema>, criteriaDeclined = false) {
  const carried = marking === "carried";
  const accepted = marking === "accepted-unconfirmed";
  const owedCodeRead = carried || accepted ? undefined : routing.owedCodeRead;
  const skippedReads = carried ? [] : acceptedCriteriaSkip(routing.skippedReads, accepted || criteriaDeclined);
  const { codeRead, supersedes } = admission ?? {};
  return { ...(skippedReads.length === 0 ? {} : { skippedReads }),
    ...(supersedes === undefined ? {} : { supersedes }),
    ...(codeRead !== undefined ? { codeRead } : owedCodeRead === undefined ? {} : { owedCodeRead }) };
}

async function composeReviewLaunch(source: LaunchSource, plan: LaunchPlan): Promise<ReviewLaunch> {
  const { owner } = source.basis;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Launch owner has no work-item generation.");
  const { target, amendment } = plan;
  const header = { id: randomUUID(), schemaVersion: 1 as const,
    recordedAt: launchRecordedAt(amendment?.previousRecordedAt), repositoryId: target.repositoryId };
  if (source.basis.kind === "errand") {
    return { ...header, ...composeLaunchRouting(plan), binding: { kind: "errand", headSha: target.headSha } };
  }
  const { criteriaRead, ...criteria } = await composeSingletonCriteria(source, plan);
  const declined = criteriaRead !== undefined && criteriaRead.fixesOf === undefined
    && await hasDeclinedCriteriaRead(plan.input, source.basis, target, plan.request.postPublicationFixes, plan.approval);
  return { ...header, ...composeLaunchRouting(plan, criteria.criteriaMarking, declined), ...criteria,
    ...(criteriaRead === undefined || declined ? {} : { criteriaRead }),
    artifacts: source.basis.artifacts,
    binding: { kind: "singleton", singleton: { workUnit: owner.name, uid: owner.uid, headSha: target.headSha } } };
}

async function composeSingletonCriteria(source: LaunchSource, plan: LaunchPlan) {
  const { request, input, target, admission, amendment } = plan;
  const prior = await priorCriteria(source, plan);
  const criteriaFixWitness = await bindCriteriaFixWitness(request, source.basis, input, target);
  const acceptedMarks = await readAcceptedCriteriaFixMarks(input.store, source.basis, target.repositoryId, criteriaFixWitness,
    request.postPublicationFixes, plan.approval);
  const marking = acceptedMarks === undefined ? prior?.marking : "accepted-unconfirmed";
  const fixRead = await bindCriteriaFixRead(request, source.basis, input.store);
  const codeOnlyFollowUp = request.purpose === "follow-up" && prior !== undefined && fixRead === undefined
    && (admission !== undefined || plan.routing.owedCodeRead !== undefined);
  const readCriteria = marking !== "carried" && !codeOnlyFollowUp && marking !== "accepted-unconfirmed"
    && request.criteriaReaderUnavailable !== true && amendment?.facts.affected.length !== 0;
  return {
    criteria: acceptedMarks ?? prior?.criteria ?? amendment?.criteria ?? bindFreshCriteria(source.taskList?.content ?? "", request,
      admission !== undefined),
    ...(marking === undefined ? {} : { criteriaMarking: marking }),
    ...(readCriteria ? {
      criteriaRead: { baseTipSha: plan.baseTipSha, diffBaseSha: target.diffBaseSha, ...fixRead },
    } : {}),
    ...(criteriaFixWitness === undefined ? {} : { criteriaFixWitness }),
    ...(plan.approval === undefined ? {} : { fixRoundApproval: plan.approval }),
    ...(request.postPublicationFixes === undefined ? {} : { postPublicationFixes: request.postPublicationFixes }),
  };
}

// a code follow-up sent with no marks expects its owing launch's to carry; where none stand, it names the re-marking
function bindFreshCriteria(content: string, request: ReviewLaunchRequest, admitted: boolean): ReviewLaunchCriterion[] {
  if (admitted && request.marks.length === 0 && identifyCriteria(content).length > 0) throw new ReviewRemarkingRequiredError();
  return bindReviewLaunchCriteria(content, request.marks);
}

function acceptedCriteriaSkip(skips: ReviewLaunchReadSkip[], accepted: boolean): ReviewLaunchReadSkip[] {
  return accepted ? [...skips.filter(skip => skip.read !== "criteria"), { read: "criteria", reason: "owner-accepted" }] : skips;
}
