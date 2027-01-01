/** compose and release a findings ask whose only dispositions belong to the criteria read */
import { z } from "zod";
import { AutonomyGenerationShape } from "../core/run-fields.js";
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import { reviewFactListingError } from "../../../lib/store/kinds/review/fact-access.js";
import { reviewOutcomeLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import type { ReviewOutcome } from "../../../lib/store/kinds/review/outcome/schema.js";
import { criteriaPassDispositions, CriteriaResponseProposalSchema, ReviewAdversarialRecordRequestSchema } from "../core/adversarial-record-schema.js";
import { CODE_REVIEW_STYLE } from "../core/disposition-report.js";
import { renderDecisions, renderFindingsEvidence, renderWriteUpNote, renderWriteUps, WRITE_UP_LIMIT } from "../core/findings-report.js";
import { criteriaReportRead } from "../core/reported-findings.js";
import { projectReviewLaneOffer } from "../core/review-convergence.js";
import { ReviewFindingGroupSchema, ReviewReportInputError, ReviewWriteUpsSchema } from "../core/review-report-inputs.js";
import {
  criteriaResponseAsk, CriteriaAskEditSchema, requireCompleteReviewReply, requireCurrentReviewAsk, requireNoReplyWithWriteUps,
  requirePostPublicationFixAnswers, ReviewAskApprovalReplySchema, ReviewAskReplyShape, ReviewAskReplyError, reviewResponseGroups,
} from "../core/review-response-ask.js";
import { responseStopOfferReference } from "../core/review-stop-offer-reference.js";
import { fixRoundAnswers, LocalCodeReaderUnavailableSchema } from "../core/review-fix-round.js";
import { releaseCriteriaFixes } from "../core/review-fix-round-release.js";
import { withRepositoryReviewOperationLock } from "../hosts/local/git-common-state.js";
import { corroborateLocalReviewOwner, readLocalReviewLiveContext } from "../hosts/local/live-context.js";
import { readLocalReviewBaseTip } from "../hosts/local/repository-target.js";
import { resolveLocalReviewVehicle } from "../hosts/local/review-authority.js";
import { resolveConfiguredLanePolicy } from "../policy/lane-policy-config.js";
import { REVIEW_SOURCE_CAPABILITIES, selectLaterReviewSource } from "../policy/review-source-eligibility.js";
import { launchOwedReadAt } from "../review-closure-schema.js";
import { RespondCriteriaEnvelopeSchema, type RespondCriteriaEnvelope, type RespondWriteUpsEnvelope } from "../review-respond-envelope.js";
import { recordApprovedAdversarialPass, requireCriteriaLaunch } from "./adversarial-record-command.js";
import { createReviewCompositionContext } from "./composition-context.js";
import { renderRecordedDisclosureLine } from "./evaluator-disclosure-line.js";
import { readRunnableCompleteSources } from "./hosted-request-observation.js";
import type { ReviewInvocationContext, ReviewInvocationInput } from "./invocation.js";
import { laneContinuationOperationId } from "../lane-progress.js";
import { isDesignUnitPublished } from "./design-unit-publication.js";
import { resolveRespondLocalPolicyTarget } from "./respond-composition.js";
import { editCriteriaFinding } from "./response-ask-edit.js";
import { bindResponseStopPreview, proposedCriteriaFixIds, readResponseStopOffer } from "./response-look-facts.js";
import { criteriaFixCodeRead, renderCriteriaRead, renderEarlierCodeInput, renderResponseChoices, renderResponseReviewNotes,
  SHOW_REPORT_WHOLE, withCompletePassAuthorization, withResponseStopDisclosure } from "./response-report.js";
import { readReviewClosure } from "./review-closure.js";
import { readAmendmentCriteriaScope } from "./review-launch-amendment.js";
import { readEarlierCodePasses } from "./review-launch-earlier-code.js";
import { readReviewLaunchHead } from "./review-launch-source.js";
import { requireCurrentReviewPublication, singletonPublicationLineage } from "./singleton-publication.js";

const CriteriaEditReplySchema = z.strictObject({ ...ReviewAskReplyShape, action: z.literal("revise"), change: CriteriaAskEditSchema });
const CriteriaApprovalReplySchema = ReviewAskApprovalReplySchema.extend({
  approval: ReviewAskApprovalReplySchema.shape.approval.omit({ restartCauses: true }),
});
export const RespondCriteriaRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  ...AutonomyGenerationShape,
  source: CriteriaResponseProposalSchema.safeExtend({ kind: z.literal("criteria") }),
  groups: z.array(ReviewFindingGroupSchema).min(1).optional(),
  edits: z.array(CriteriaAskEditSchema).min(1).optional(),
  writeUps: ReviewWriteUpsSchema.optional(),
  localCodeReaderUnavailable: LocalCodeReaderUnavailableSchema,
  reply: z.discriminatedUnion("action", [CriteriaEditReplySchema, CriteriaApprovalReplySchema]).optional(),
});
type CriteriaRequest = z.infer<typeof RespondCriteriaRequestSchema>;
type CriteriaOffer = Extract<RespondCriteriaEnvelope, { state: "awaiting-approval" }>["payload"];
const header = { schemaVersion: 1, mode: "review-respond", diagnostics: [] } as const;

type BoundInput = ReviewInvocationInput & ReviewInvocationContext;
type CriteriaLook = Awaited<ReturnType<typeof readCriteriaLook>>;
type CriteriaLane = Awaited<ReturnType<typeof readCriteriaLane>>;

/** select the distinct criteria proposal request before resolving a code source reference */
export function namesCriteriaResponse(request: unknown): boolean {
  return typeof request === "object" && request !== null && "source" in request
    && typeof request.source === "object" && request.source !== null && "kind" in request.source && request.source.kind === "criteria";
}

/** answer a criteria-only proposal through its existing launch-based recorder */
export async function executeCriteriaResponse(request: CriteriaRequest, input: BoundInput): Promise<RespondCriteriaEnvelope | RespondWriteUpsEnvelope> {
  const live = await readLocalReviewLiveContext(input);
  const owner = corroborateLocalReviewOwner(input.workItem, live);
  const { vehicle, authorIdentity } = await resolveLocalReviewVehicle({}, { readLiveContext: () => Promise.resolve(live.context) });
  if (vehicle.kind !== "work-unit" || owner?.type !== "work-item" || owner.uid === undefined) {
    throw new ReviewReportInputError(`The current checkout resolves as ${vehicle.kind}. Run the criteria response in its linked design-unit checkout.`);
  }
  const repositoryId = await input.projectId();
  const checkout = await readReviewLaunchHead(input);
  const { headSha } = checkout;
  const workItem = owner;
  const operation = laneContinuationOperationId({ lane: "standard", repositoryId, headSha,
    lineage: singletonPublicationLineage(owner.uid, headSha) });
  return withRepositoryReviewOperationLock(input.exec, input.cwd, operation, 10_000, async () => {
    const bound = { ...input, workItem, store: input.reads?.live ?? input.store };
    await requireCurrentReviewPublication(bound);
    const launch = await requireCriteriaLaunch(bound, owner, request.source.launchId);
    const readHead = async () => (await readReviewLaunchHead(bound)).headSha;
    if (launch.binding.singleton.headSha !== headSha || await readHead() !== headSha) {
      throw new ReviewReportInputError(`Criteria launch ${launch.id} reviewed head ${launch.binding.singleton.headSha}. `
        + "Restore that reviewed head, or launch a new criteria read at the current head and respond to its result.");
    }
    const look = await readCriteriaLook({ ...bound, owner, repositoryId, headSha, readHead,
      localCodeReaderUnavailable: request.localCodeReaderUnavailable }, launch);
    return respondToCriteria(request, look, authorIdentity, bound);
  }, input.reads);
}

async function readCriteriaLook(input: BoundInput & {
  owner: NonNullable<BoundInput["workItem"]>; repositoryId: string; headSha: string; readHead(): Promise<string>;
  localCodeReaderUnavailable?: true;
}, launch: Awaited<ReturnType<typeof requireCriteriaLaunch>>) {
  const { family } = createReviewCompositionContext(input);
  if (family.mode !== "stored") throw new Error("Restore the owning design unit's off-branch state and retry.");
  const { outcomes, inFlight } = family.ports;
  const [closure, listing, progress, { settings }, amendment] = await Promise.all([
    readReviewClosure({ ...input, observedHeadSha: input.headSha, readOnly: true, compareForSelection: true }),
    outcomes.list(), inFlight.nativeFacts?.readLaunchedPassProgress?.(), readConfigSettings(input.cwd),
    readAmendmentCriteriaScope(input.store, input.owner, launch),
  ]);
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  const code = launch.codeRead === undefined ? undefined
    : listing.records.find(({ value }) => reviewOutcomeLaunchRequestId(value) === launch.codeRead?.requestId)?.value;
  requireCriteriaOnlyCodeRead(launch, closure, code);
  const baseRef = settings["branch.base"];
  const target = { ...await resolveRespondLocalPolicyTarget(input, input.repositoryId, input.headSha, baseRef), headSha: input.headSha };
  const { sources, maxPasses } = resolveConfiguredLanePolicy({ lane: "standard", settings });
  const completeSources = await readRunnableCompleteSources({ ...input, outcomes, baseRef,
    target: { repository: target.repository ?? "", pullRequest: target.pullRequest ?? null, headSha: target.headSha },
    readBaseTip: () => readLocalReviewBaseTip({ ...input, baseRef }), sources, singleton: true });
  const earlierCodePasses = amendment === undefined ? [] : await readEarlierCodePasses(input, input.store, input.owner, launch, amendment.launches);
  const hasPullRequest = target.pullRequest != null;
  const published = hasPullRequest || await isDesignUnitPublished(input, input.owner);
  return { input, launch, code, closure, sources, completeSources, hasPullRequest, published, earlierCodePasses,
    passBudget: { completePasses: progress?.completePasses ?? 0, ceiling: maxPasses } };
}

function requireCriteriaOnlyCodeRead(launch: Awaited<ReturnType<typeof requireCriteriaLaunch>>,
  closure: Awaited<ReturnType<typeof readReviewClosure>>, code: ReviewOutcome | undefined): void {
  if (closure.blockers.some(blocker => blocker.launchId === launch.id && blocker.kind === "code-read-pending")
    || (launch.codeRead !== undefined && code === undefined
      && !closure.cancelled?.some(cancelled => cancelled.launchId === launch.id))) {
    throw new ReviewReportInputError(`Code read ${launch.codeRead?.requestId ?? launch.id} is still pending. `
      + "Finish the admitted code read or cancel its local dispatch, then respond to the completed look.");
  }
  if (code?.outcome === "findings") {
    throw new ReviewReportInputError(`Code read ${code.attemptId} also has findings. Run arc review respond with its code source `
      + "and include these criteria dispositions in the joint proposal.");
  }
}

async function readCriteriaLane(look: CriteriaLook, findingIds: string[], stopOfferReference?: string) {
  const { input, launch, code, completeSources, hasPullRequest, passBudget } = look;
  const codeRead = criteriaCodeRead(look);
  const codeReader = codeRead.kind === "owed" || look.sources.length === 0 ? null
    : selectLaterReviewSource({ sources: completeSources, hasPullRequest });
  const fixes = findingIds.length > 0;
  const completion = code?.hosted?.sealedResult?.completion;
  const refused = completion?.kind === "refused-completion" ? completion : undefined;
  const passHeld = look.closure.blockers.some(blocker => blocker.kind === "additional-pass-owed") ? true : undefined;
  const projected = projectReviewLaneOffer({ critical: look.closure.codeBar?.critical ?? 0, major: look.closure.codeBar?.major ?? 0,
    sources: completeSources, localFixRead: fixes && codeReader?.kind === "local",
    retrigger: code?.requirement?.retrigger ?? "full-final", atCeiling: passBudget.completePasses >= passBudget.ceiling,
    requiredHostedRead: fixes && codeReader?.kind === "hosted", ...(refused === undefined ? {} : { refusedCompletion: true }), passHeld });
  const reservedOnPullRequest = look.published && (codeRead.kind === "owed" || code?.hosted !== undefined);
  const laneOffer = withCompletePassAuthorization(projected, false, reservedOnPullRequest ? "published" : "design-unit-read-locally", passHeld);
  const stop = laneOffer?.acceptedStop === true || codeReader?.kind === "accepted-stop"
    ? withResponseStopDisclosure(await readResponseStopOffer({ ...input, codeFixes: [], criteriaIds: findingIds,
      launches: fixes ? [launch] : [], stopOfferReference })) : undefined;
  const criteriaFixRead = fixes ? { criteria: "bounded" as const, code: codeReader } : undefined;
  return { codeRead, passBudget, ...stop, ...criteriaClosureFacts(look.closure),
    ...(laneOffer === undefined ? {} : { laneOffer }),
    ...(criteriaFixRead === undefined ? {} : { criteriaFixRead }),
    ...(refused === undefined ? {} : { refusedHostedCompletion: refused }),
  };
}

function criteriaCodeRead({ code, closure, input }: CriteriaLook): CriteriaOffer["codeRead"] {
  if (code?.outcome === "clean") return { kind: "clean", producerId: code.attemptId };
  const owed = launchOwedReadAt(closure.owedOnPullRequest, input.headSha);
  if (owed !== undefined) {
    return { kind: "owed", sources: owed.sources.filter(source => REVIEW_SOURCE_CAPABILITIES[source]?.requiresPullRequest === true) };
  }
  return { kind: "skipped" };
}

function criteriaClosureFacts({ cancelled, codeBar }: CriteriaLook["closure"]): Pick<CriteriaOffer, "closure"> {
  if (cancelled === undefined && codeBar === undefined) return {};
  return { closure: {
    ...(cancelled === undefined ? {} : { cancelled }), ...(codeBar === undefined ? {} : { codeBar }),
  } };
}

async function prepareCriteriaOffer(request: CriteriaRequest, look: CriteriaLook): Promise<CriteriaOffer> {
  const { kind, ...source } = request.source;
  void kind;
  const criteria = (request.edits ?? []).reduce(editCriteriaFinding, source);
  const groups = reviewResponseGroups(undefined, criteria, request.groups);
  const fixIds = proposedCriteriaFixIds(criteria);
  const lane = await readCriteriaLane(look, fixIds, request.reply?.stopOfferReference);
  const questions = look.published ? fixIds.map(findingId => ({ read: "criteria" as const, findingId })) : [];
  const offer = { criteria, ...lane, ...(questions.length === 0 ? {} : { postPublicationFixQuestions: questions }),
    ...(look.earlierCodePasses.length === 0 ? {} : { earlierCodePasses: look.earlierCodePasses }) };
  const { owner, repositoryId } = look.input;
  const ask = criteriaResponseAsk({ repositoryId, owner, criteria, groups, offer, edits: request.edits });
  const disclosure = look.code?.local?.receipt?.disclosure;
  const disclosureLine = disclosure === undefined ? null : renderRecordedDisclosureLine(disclosure);
  const { codeRead } = lane;
  const heading = `**Code read** · ${codeRead.kind === "clean" ? "0 findings" : codeRead.kind === "owed"
    ? `owed on the pull request by ${codeRead.sources.join(", ")}` : "skipped"}`;
  const read = criteriaReportRead(criteria, request.groups);
  const closer = "Approve the criteria dispositions?";
  const count = criteria.findings.length;
  const text = [renderCriteriaRead(criteria, request.groups),
    ...renderEarlierCodeInput(offer), heading, ...(disclosureLine === null ? [] : [disclosureLine]),
    ...renderResponseReviewNotes(lane), ...(count > WRITE_UP_LIMIT ? [renderWriteUpNote(count, { groups: request.groups, closer })] : []),
    ...criteriaConsequences(lane, read.entries),
    ...questions.map(({ findingId }) => `Criteria ${findingId}: Does this fix change a shipped outcome or add a deferral? Give both answers.`),
    closer].join("\n\n");
  return { ...offer, ask, showReportWhole: SHOW_REPORT_WHOLE, dispositionReportText: text,
    dispositionEvidenceText: renderFindingsEvidence(read) };
}

function criteriaConsequences(lane: CriteriaLane, entries: ReturnType<typeof criteriaReportRead>["entries"]): string[] {
  const { completePasses, ceiling } = lane.passBudget;
  const budget = `Complete code passes ${completePasses} of ${ceiling}.`;
  const { criteriaFixRead, laneOffer } = lane;
  const recommendation = criteriaFixRead === undefined ? "Approve these answers. None asks for a fix, so no fix needs a read." : "Read the fixes.";
  const afterFix = criteriaFixRead === undefined ? []
    : [`After the fix: a bounded criteria read and ${criteriaFixCodeRead(criteriaFixRead.code, completePasses >= ceiling)}.`];
  return [budget, ...renderDecisions({ recommendation, entries, style: CODE_REVIEW_STYLE,
    decisions: [...afterFix, ...renderResponseChoices(laneOffer, lane)] })];
}

async function respondToCriteria(request: CriteriaRequest, look: CriteriaLook, authorIdentity: string,
  input: BoundInput): Promise<RespondCriteriaEnvelope | RespondWriteUpsEnvelope> {
  if (request.writeUps !== undefined) {
    requireNoReplyWithWriteUps(request.reply);
    const edited = (request.edits ?? []).reduce(editCriteriaFinding, request.source);
    return { ...header, diagnostics: [], state: "write-ups-rendered", nextAction: "none",
      payload: { writeUpText: renderWriteUps([criteriaReportRead(edited, request.groups)], request.writeUps) } };
  }
  const first = await prepareCriteriaOffer(request, look);
  const { reply } = request;
  if (reply === undefined) return criteriaOffer(first);
  requireCurrentReviewAsk(first.ask, reply, responseStopOfferReference(first));
  if (reply.action === "revise") {
    return criteriaOffer(await prepareCriteriaOffer({ ...request, reply: undefined, edits: [...request.edits ?? [], reply.change] }, look));
  }
  requireCompleteReviewReply(first.ask, reply.groupIds);
  requirePostPublicationFixAnswers(first.postPublicationFixQuestions, reply.postPublicationFixAnswers);
  if (reply.approval.approvedBy !== authorIdentity) {
    throw new ReviewAskReplyError(`The reply names approver ${reply.approval.approvedBy}. Reissue it with the active Owner's approval.`);
  }
  const { criteria, stopPreview } = first;
  const answers = fixRoundAnswers(reply.postPublicationFixAnswers);
  const record = ReviewAdversarialRecordRequestSchema.parse({ schemaVersion: 1, activity: "criteria",
    workUnit: look.input.owner.name, launchId: criteria.launchId, dispositions: criteriaPassDispositions(criteria), ...criteria.record, ...reply.approval });
  const { payload: criteriaRecord } = await recordApprovedAdversarialPass(record, input);
  const criteriaFixFindingIds = proposedCriteriaFixIds(criteria);
  const payload = { ask: first.ask, criteriaRecord, postPublicationFixAnswers: reply.postPublicationFixAnswers,
    ...(stopPreview === undefined ? {} : { stopOffer: bindResponseStopPreview(stopPreview, criteriaRecord.key.number) }) };
  if (criteriaFixFindingIds.length === 0) return RespondCriteriaEnvelopeSchema.parse({ ...header, state: "settled", nextAction: "none", payload });
  const { owner, repositoryId } = look.input;
  const fixes = { pass: criteriaRecord.key.number, findingIds: criteriaFixFindingIds };
  const reader = first.criteriaFixRead?.code;
  const codeSource = reader?.kind === "local" ? reader.source : undefined;
  return RespondCriteriaEnvelopeSchema.parse({ ...header, state: "ready-to-fix", nextAction: "apply-fix", payload: { ...payload,
    criteriaFixFindingIds, codeSource, ...releaseCriteriaFixes({ repositoryId, owner, criteria: fixes, answers, codeSource,
      localCodeReaderUnavailable: request.localCodeReaderUnavailable }) } });
}

function criteriaOffer(payload: CriteriaOffer): RespondCriteriaEnvelope {
  return RespondCriteriaEnvelopeSchema.parse({ ...header, state: "awaiting-approval", nextAction: "obtain-approval", payload });
}
