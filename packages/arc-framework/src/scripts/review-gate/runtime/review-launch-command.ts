/** confirm a submitted sizing against the committed checkout before recording a launch */
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { createReviewLaunch } from "../../../lib/store/kinds/review/launch/access.js";
import { sameOwner } from "../../../lib/store/identity.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import { ReviewLaunchEnvelopeSchema, type CriteriaAmendment, type ReviewLaunchRequest } from "../core/review-launch-command-schema.js";
import { validateReviewTarget } from "../core/gate-contract-v2.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "./invocation.js";
import { readReviewLaunchHead, readReviewLaunchSource } from "./review-launch-source.js";
import { bindReviewLaunchCriteria, invalidCriteria } from "./review-launch-criteria.js";
import { prepareCriteriaAmendment, publishCriteriaAmendment } from "./review-launch-amendment.js";
import { bindCriteriaFixRead, bindCriteriaFixWitness, readAcceptedCriteriaFixMarks } from "./review-launch-criteria-fixes.js";
import { launchPermitsWholeTarget, readReviewLaunchRouting } from "./review-launch-routing.js";
import { compareLaunchMarks, hasAcceptedFixMarks, observeMarksWitness, readMarkingToResume, readPriorLaunchMarks } from "./review-launch-marks.js";
import { readLocalReviewBaseTip, resolveObservedReviewDiffBase } from "../hosts/local/repository-target.js";
import { withRepositoryReviewOperationLock } from "../hosts/local/git-common-state.js";
import type { ReviewLaunch, ReviewLaunchCodeRead, ReviewLaunchCriteriaMarkingSchema, ReviewLaunchReadSkip } from "../../../lib/store/kinds/review/launch/schema.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import type { ReviewLaunchCriterion } from "../../../lib/store/kinds/review/launch/criteria.js";
import type { StoredReviewFact } from "../core/ports.js";
import type { z } from "zod";

type LaunchInput = ReviewInvocationInput & ReturnType<typeof resolveReviewInvocation>;
type LaunchSource = Awaited<ReturnType<typeof readReviewLaunchSource>>;
type CodeReadAdmission = { target: ReviewTarget; codeRead: ReviewLaunchCodeRead; supersedes?: string };
type LaunchRouting = Awaited<ReturnType<typeof readReviewLaunchRouting>>;
type PreparedAmendment = Awaited<ReturnType<typeof prepareCriteriaAmendment>>;
type LaunchResult = z.infer<typeof ReviewLaunchEnvelopeSchema>;
type LaunchPlan = { request: ReviewLaunchRequest; input: LaunchInput; routing: LaunchRouting; target: ReviewTarget;
  admission?: CodeReadAdmission; amendment?: PreparedAmendment };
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
  facts: { criteriaAmendment?: CriteriaAmendment; chunkedCodeRead?: LaunchRouting["chunkedCodeRead"] } = {}): LaunchResult {
  const { reference, version, value: launch } = written;
  return { schemaVersion: 1, mode: "review-launch", state: "recorded", nextAction: "none", diagnostics,
    payload: { reference, version, launch,
      ...("criteriaMarking" in launch && launch.criteriaMarking !== undefined ? { criteriaMarks: launch.criteriaMarking } : {}),
      ...facts } };
}

function findLaunchAmendment(source: LaunchSource, request: ReviewLaunchRequest, input: LaunchInput, target: ReviewTarget,
  admission?: CodeReadAdmission) {
  if (source.basis.kind !== "singleton" || admission !== undefined
    || request.criteriaFixesOf !== undefined || request.criteriaFixWitness !== undefined) return undefined;
  return prepareCriteriaAmendment({ store: input.store, owner: source.basis.owner,
    repositoryId: target.repositoryId, headSha: target.headSha },
  source.basis.artifacts, source.taskList?.content ?? "", request.marks);
}

function requireCodeReadRoute(routing: LaunchRouting, request: ReviewLaunchRequest, admission?: CodeReadAdmission): void {
  if (admission?.codeRead.kind === "hosted" && !launchPermitsWholeTarget(request)) {
    throw new ReviewOwnerSelectionError("invalid-input", "The launch does not select the whole target for hosted review.",
      { text: "Choose a whole-target complete hosted pass, recover the local reader, or obtain an Owner-accepted stop." });
  }
  if (admission !== undefined && (routing.skippedReads.some(skip => skip.read === "code")
    || (admission.codeRead.kind === "local" && request.localCodeReaderUnavailable === true)
    || (admission.codeRead.kind === "local" && request.codeSource !== undefined && request.codeSource !== "delegated-agent"))) {
    throw new ReviewOwnerSelectionError("invalid-input", "The current routing skips the code read.",
      { text: "Launch the remaining reads with the current routing, or enable a code reader before preparing another look." });
  }
}

/** require the exact branch and head captured by the caller's sizing */
async function confirmReviewLaunchSizing(request: ReviewLaunchRequest, input: Pick<ReviewInvocationInput, "cwd" | "exec">) {
  const { launchBasis } = request.sizing.payload;
  if (launchBasis === undefined) {
    throw new ReviewOwnerSelectionError("invalid-input", "The sizing result does not carry a launch basis.",
      { text: "Run arc review changeset resolve with forLaunch set to true and retry with its result." });
  }
  const target = validateReviewTarget(request.sizing.payload.target);
  const { branch, headSha } = await readReviewLaunchHead(input);
  if (target.headSha !== headSha || launchBasis.branch !== branch) {
    const remedy = request.purpose === "criteria-walk" && launchBasis.kind === "singleton" && launchBasis.branch === branch
      ? "Size the current head with arc review changeset resolve. Re-mark every criterion and record a marks-only launch "
        + "using the older result as previousSizing before launching the first look."
      : "Size the current head again with arc review changeset resolve before launching.";
    throw new ReviewOwnerSelectionError("invalid-input",
      `The checkout head or branch moved since sizing ${target.headSha} on ${launchBasis.branch}. Observed ${headSha} on ${branch}.`,
      { text: remedy });
  }
  return { target, basis: launchBasis };
}

/** write one immutable launch for the exact source named by the sizing result */
export async function recordReviewLaunch(request: ReviewLaunchRequest, options: ReviewInvocationInput,
  admission?: CodeReadAdmission):
Promise<z.infer<typeof ReviewLaunchEnvelopeSchema>> {
  return (await prepareReviewLaunch(request, options, admission))();
}

/** validate the complete launch before entering any other admission writes */
export async function prepareReviewLaunch(request: ReviewLaunchRequest, options: ReviewInvocationInput,
  admission?: CodeReadAdmission): Promise<() => Promise<z.infer<typeof ReviewLaunchEnvelopeSchema>>> {
  const input = { ...options, ...resolveReviewInvocation(options) };
  const { target, basis } = await confirmReviewLaunchSizing(request, input);
  if (admission !== undefined && admission.target.targetId !== target.targetId) {
    throw new ReviewOwnerSelectionError("invalid-input", "The review admission differs from the sized target.",
      { text: "Size the observed change set again and refresh the launch's marks before preparing the read." });
  }
  const repositoryId = await input.projectId();
  if (target.repositoryId !== repositoryId || target.kind !== "change-set") {
    throw new ReviewOwnerSelectionError("invalid-input", "The sizing result belongs to a different repository or review vehicle.",
      { text: "Size the change set in this checkout with arc review changeset resolve, then retry." });
  }
  const source = await readReviewLaunchSource(input, basis.branch);
  if (!isDeepStrictEqual(basis, source.basis) || (input.workItem !== undefined && !sameOwner(input.workItem, source.basis.owner))) {
    throw new ReviewOwnerSelectionError("invalid-input", "The review owner or artifact versions changed since sizing.",
      { text: "Size the current inputs again and renew any affected criteria marks." });
  }
  if (request.purpose === "marks-only") return prepareMarksOnlyLaunch(source, request, input, target, admission);
  const resume = await resumeFollowUp(source, request, input, target, admission);
  if (resume !== undefined) return async () => {
    await confirmReviewLaunchSizing(request, input);
    return recordedEnvelope(resume);
  };
  const amendment = await findLaunchAmendment(source, request, input, target, admission);
  const routing: LaunchRouting = amendment === undefined
    ? await readReviewLaunchRouting(input.cwd, source.basis, request)
    : { skippedReads: request.criteriaReaderUnavailable === true ? [{ read: "criteria", reason: "no-reader" }] : [] };
  requireCodeReadRoute(routing, request, admission);
  const chunked = routing.chunkedCodeRead === undefined ? {} : { chunkedCodeRead: routing.chunkedCodeRead };
  if (source.basis.kind === "errand" && admission === undefined && routing.owedCodeRead === undefined) {
    return () => Promise.resolve({ schemaVersion: 1, mode: "review-launch", state: "no-reads", nextAction: "none", payload: chunked,
      diagnostics: [{ code: "no-review-reads", message: "No review reads ran or are owed for this Errand." }] });
  }
  const launch = await composeReviewLaunch(source, { request, input, routing, target, admission, amendment });
  const diagnostics = launch.skippedReads?.length === 2 ? [
    { code: "no-review-reads", message: "No review reads ran. The launch records the criteria marks and both skip reasons." },
  ] : [];
  const publish = async (): Promise<z.infer<typeof ReviewLaunchEnvelopeSchema>> => {
    await confirmReviewLaunchSizing(request, input);
    const written = await createReviewLaunch(input.store, source.basis.owner, launch, source.observed);
    return recordedEnvelope(written, diagnostics, { ...amendmentPayload(amendment, request), ...chunked });
  };
  return amendment === undefined ? publish : () => publishCriteriaAmendment({
    ...input, owner: source.basis.owner, repositoryId, headSha: target.headSha,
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
  target: ReviewTarget, admission?: CodeReadAdmission): () => Promise<LaunchResult> {
  const { basis, observed } = source;
  if (basis.kind !== "singleton" || basis.owner.type !== "work-item" || basis.owner.uid === undefined) {
    throw invalidCriteria("A marks-only launch requires a linked design unit.");
  }
  if (admission !== undefined || request.criteriaFixesOf !== undefined || request.criteriaFixWitness !== undefined
    || request.postPublicationFixes !== undefined || request.criteriaReaderUnavailable !== undefined
    || request.localCodeReaderUnavailable !== undefined || request.codeSource !== undefined) {
    throw new ReviewOwnerSelectionError("invalid-input", "A marks-only launch takes the sized head and criterion marks.",
      { text: "Submit the marks-only launch on its own. Use a follow-up launch when admitting a read or witnessing fixes." });
  }
  const { name: workUnit, uid } = basis.owner;
  const criteria = bindReviewLaunchCriteria(source.taskList?.content ?? "", request.marks);
  const unmet = criteria.find(criterion => criterion.state === "[ ]");
  if (unmet !== undefined) throw invalidCriteria(`Criterion ${unmet.locus} is unmet.`);
  return () => withRepositoryReviewOperationLock(input.exec, input.cwd, `review-admission/${uid}`, 10_000, async () => {
    const { latest, replay } = await observeMarksWitness(input, basis, target, request);
    await confirmReviewLaunchSizing(request, input);
    if (replay !== undefined) {
      if (!isDeepStrictEqual(replay.value.criteria, criteria)) throw invalidCriteria("The re-marking at this head is already witnessed.");
      return recordedEnvelope(replay);
    }
    const launch = { id: randomUUID(), schemaVersion: 1 as const, recordedAt: launchRecordedAt(latest?.recordedAt),
      repositoryId: target.repositoryId, artifacts: basis.artifacts, criteria, criteriaMarking: "re-marked" as const,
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
  { request, input, target, admission, routing }: LaunchPlan): Promise<PriorCriteria | undefined> {
  if (admission === undefined && request.criteriaFixesOf === undefined && request.criteriaFixWitness === undefined
    && await hasAcceptedFixMarks(input, basis, target)) {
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
  marking?: z.infer<typeof ReviewLaunchCriteriaMarkingSchema>) {
  const carried = marking === "carried";
  const accepted = marking === "accepted-unconfirmed";
  const owedCodeRead = carried || accepted ? undefined : routing.owedCodeRead;
  const skippedReads = carried ? [] : acceptedCriteriaSkip(routing.skippedReads, accepted);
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
  const criteria = await composeSingletonCriteria(source, plan);
  return { ...header, ...composeLaunchRouting(plan, criteria.criteriaMarking), ...criteria,
    artifacts: source.basis.artifacts,
    binding: { kind: "singleton", singleton: { workUnit: owner.name, uid: owner.uid, headSha: target.headSha } } };
}

async function composeSingletonCriteria(source: LaunchSource, plan: LaunchPlan) {
  const { request, input, target, admission, amendment } = plan;
  const prior = await priorCriteria(source, plan);
  const criteriaFixWitness = await bindCriteriaFixWitness(request, source.basis, input, target);
  const acceptedMarks = await readAcceptedCriteriaFixMarks(input.store, source.basis, target.repositoryId, criteriaFixWitness);
  const marking = acceptedMarks === undefined ? prior?.marking : "accepted-unconfirmed";
  const fixRead = await bindCriteriaFixRead(request, source.basis, input.store);
  const codeOnlyFollowUp = request.purpose === "follow-up" && prior !== undefined && fixRead === undefined
    && (admission !== undefined || plan.routing.owedCodeRead !== undefined);
  const readCriteria = marking !== "carried" && !codeOnlyFollowUp && marking !== "accepted-unconfirmed"
    && request.criteriaReaderUnavailable !== true && amendment?.facts.affected.length !== 0;
  const codeRead = admission?.codeRead;
  const observedTip = codeRead?.kind === "hosted" ? codeRead.admission.observation.baseTipSha : codeRead?.baseTipSha;
  return {
    criteria: acceptedMarks ?? prior?.criteria ?? amendment?.criteria ?? bindReviewLaunchCriteria(source.taskList?.content ?? "", request.marks),
    ...(marking === undefined ? {} : { criteriaMarking: marking }),
    ...(readCriteria ? {
      criteriaRead: { ...await observeCriteriaRead(input, target, observedTip), ...fixRead },
    } : {}),
    ...(criteriaFixWitness === undefined ? {} : { criteriaFixWitness }),
    ...(request.postPublicationFixes === undefined ? {} : { postPublicationFixes: request.postPublicationFixes }),
  };
}

function acceptedCriteriaSkip(skips: ReviewLaunchReadSkip[], accepted: boolean): ReviewLaunchReadSkip[] {
  return accepted ? [...skips.filter(skip => skip.read !== "criteria"), { read: "criteria", reason: "owner-accepted" }] : skips;
}

async function observeCriteriaRead(input: Pick<ReviewInvocationInput, "cwd" | "exec">,
  target: ReviewTarget, observedTip?: string): Promise<{ baseTipSha: string; diffBaseSha: string }> {
  if (observedTip !== undefined) return { baseTipSha: observedTip, diffBaseSha: target.diffBaseSha };
  const baseTipSha = await readLocalReviewBaseTip({ ...input, baseRef: target.baseRef });
  return { baseTipSha, diffBaseSha: await resolveObservedReviewDiffBase({ ...input, headSha: target.headSha, baseTipSha }) };
}
