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
import { bindReviewLaunchCriteria } from "./review-launch-criteria.js";
import { prepareCriteriaAmendment, publishCriteriaAmendment } from "./review-launch-amendment.js";
import { bindCriteriaFixRead, bindCriteriaFixWitness, readAcceptedCriteriaFixMarks } from "./review-launch-criteria-fixes.js";
import { readReviewLaunchRouting } from "./review-launch-routing.js";
import { readLocalReviewBaseTip, resolveObservedReviewDiffBase } from "../hosts/local/repository-target.js";
import type { ReviewLaunch, ReviewLaunchCodeRead, ReviewLaunchReadSkip } from "../../../lib/store/kinds/review/launch/schema.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import type { z } from "zod";

type LaunchInput = ReviewInvocationInput & ReturnType<typeof resolveReviewInvocation>;
type LaunchSource = Awaited<ReturnType<typeof readReviewLaunchSource>>;
type CodeReadAdmission = { target: ReviewTarget; codeRead: ReviewLaunchCodeRead; supersedes?: string };
type LaunchRouting = Awaited<ReturnType<typeof readReviewLaunchRouting>>;
type PreparedAmendment = Awaited<ReturnType<typeof prepareCriteriaAmendment>>;

function amendmentPayload(amendment: PreparedAmendment, request: ReviewLaunchRequest): { criteriaAmendment?: CriteriaAmendment } {
  if (amendment === undefined) return {};
  return { criteriaAmendment: { ...amendment.facts,
    marksOnly: amendment.facts.affected.length > 0 && request.criteriaReaderUnavailable === true } };
}

function launchRecordedAt(previousRecordedAt: string | undefined): string {
  const precedingInstant = previousRecordedAt === undefined ? 0 : Date.parse(previousRecordedAt);
  return new Date(Math.max(Date.now(), precedingInstant + 1)).toISOString();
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
    const remedy = request.purpose === "criteria-walk"
      ? "Size the current head with arc review changeset resolve and re-mark the criteria before launching."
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
  const amendment = await findLaunchAmendment(source, request, input, target, admission);
  const routing: LaunchRouting = amendment === undefined
    ? await readReviewLaunchRouting(input.cwd, source.basis, request)
    : { skippedReads: request.criteriaReaderUnavailable === true ? [{ read: "criteria", reason: "no-reader" }] : [] };
  requireCodeReadRoute(routing, request, admission);
  if (source.basis.kind === "errand" && admission === undefined && routing.owedCodeRead === undefined) {
    return () => Promise.resolve({ schemaVersion: 1, mode: "review-launch", state: "no-reads", nextAction: "none", payload: {},
      diagnostics: [{ code: "no-review-reads", message: "No review reads ran or are owed for this Errand." }] });
  }
  const launch = await composeReviewLaunch(source, { request, input, routing, target, admission, amendment });
  const diagnostics = launch.skippedReads?.length === 2 ? [
    { code: "no-review-reads", message: "No review reads ran. The launch records the criteria marks and both skip reasons." },
  ] : [];
  const publish = async (): Promise<z.infer<typeof ReviewLaunchEnvelopeSchema>> => {
    await confirmReviewLaunchSizing(request, input);
    const written = await createReviewLaunch(input.store, source.basis.owner, launch, source.observed);
    return { schemaVersion: 1, mode: "review-launch", state: "recorded", nextAction: "none", diagnostics,
      payload: { reference: written.reference, version: written.version, launch: written.value,
        ...amendmentPayload(amendment, request) } };
  };
  return amendment === undefined ? publish : () => publishCriteriaAmendment({
    ...input, owner: source.basis.owner, repositoryId, headSha: target.headSha,
  }, amendment.facts.previousLaunchId, publish);
}

async function composeReviewLaunch(source: LaunchSource, { request, input, routing, target, admission, amendment }: {
  request: ReviewLaunchRequest; input: LaunchInput; routing: LaunchRouting; target: ReviewTarget; admission?: CodeReadAdmission;
  amendment?: PreparedAmendment;
}): Promise<ReviewLaunch> {
  const { owner } = source.basis;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Launch owner has no work-item generation.");
  const { owedCodeRead } = routing;
  const { codeRead, supersedes } = admission ?? {};
  const observedTip = codeRead?.kind === "hosted" ? codeRead.admission.observation.baseTipSha : codeRead?.baseTipSha;
  const recordedAt = launchRecordedAt(amendment?.previousRecordedAt);
  const criteriaFixWitness = await bindCriteriaFixWitness(request, source.basis, input, target);
  const acceptedMarks = await readAcceptedCriteriaFixMarks(input.store, source.basis, target.repositoryId, criteriaFixWitness);
  const skippedReads = acceptedCriteriaSkip(routing.skippedReads, acceptedMarks !== undefined);
  const header = { id: randomUUID(), schemaVersion: 1 as const, recordedAt, repositoryId: target.repositoryId,
    ...(skippedReads.length === 0 ? {} : { skippedReads }),
    ...(supersedes === undefined ? {} : { supersedes }),
    ...(codeRead !== undefined ? { codeRead } : owedCodeRead === undefined ? {} : { owedCodeRead }) };
  const fixRead = await bindCriteriaFixRead(request, source.basis, input.store);
  const readCriteria = acceptedMarks === undefined && request.criteriaReaderUnavailable !== true && amendment?.facts.affected.length !== 0;
  return source.basis.kind === "singleton" ? {
    ...header,
    binding: { kind: "singleton" as const, singleton: { workUnit: owner.name, uid: owner.uid, headSha: target.headSha } },
    artifacts: source.basis.artifacts,
    criteria: acceptedMarks ?? amendment?.criteria ?? bindReviewLaunchCriteria(source.taskList?.content ?? "", request.marks),
    ...(readCriteria ? {
      criteriaRead: { ...await observeCriteriaRead(input, target, observedTip), ...fixRead },
    } : {}),
    ...(criteriaFixWitness === undefined ? {} : { criteriaFixWitness }),
    ...(request.postPublicationFixes === undefined ? {} : { postPublicationFixes: request.postPublicationFixes }),
  } : { ...header, binding: { kind: "errand" as const, headSha: target.headSha } };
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
