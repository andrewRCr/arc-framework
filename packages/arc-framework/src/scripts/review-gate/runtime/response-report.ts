/** Compose the human report from authoritative review facts and separate caller judgments. */
import type { ApprovedDispositionRecord } from "../core/advisory-records.js";
import type { CriteriaResponseProposal, EarlierCodePass } from "../core/adversarial-record-schema.js";
import type { ApprovedDispositionSet, ProposedDispositionSet } from "../core/disposition-records.js";
import { dispositionReportRead, renderDispositionEvidence, renderDispositionReport } from "../core/disposition-report.js";
import type { NormalizedReviewFinding } from "../core/finding-records.js";
import { ReviewReportInputError, validateReviewFixTags, validateReviewReportInput,
  type ReviewEarlierFinding, type ReviewFindingGroup, type ReviewFixQuestion,
  type ReviewFixTags, type ReviewReportInput } from "../core/review-report-inputs.js";
import { approvalQuestion, findingLabels, gradeCounts, plural, renderFindingBlocks, renderFindingsEvidence, renderWriteUps } from "../core/findings-report.js";
import { criteriaReportRead } from "../core/reported-findings.js";
import { ReviewAskReplyError } from "../core/review-response-ask.js";
import { criticalMajorSeries, trendLooks } from "../policy/next-pass-offer-text.js";
import type { LaterReviewSource } from "../policy/review-source-eligibility.js";
import { projectProvisionalPassAssessment, type ProvisionalStandardPassFacts } from "./provisional-pass-assessment.js";
import type { ReviewResponseLaneOffer } from "../core/provisional-pass-assessment.js";
import type { ReviewResult } from "../core/review-result.js";
import type { ReviewResultReader } from "../core/ports.js";
import { LocalReviewResultReaderError } from "../hosts/local/review-result-reader.js";
import type { ReviewCopyInDiff } from "../core/review-primitives.js";
import type { RefusedHostedCompletion } from "../hosted/completion.js";
import type { ReviewProposalClosure } from "../review-closure-schema.js";
import { acceptedStopDisclosure } from "../../../lib/store/kinds/review/decision/accepted-stop-schema.js";
import type { OfferedReviewStop, ResponseStopPreview } from "../core/review-stop-command-schema.js";
import type { ReviewLaunchCriterionIdentity } from "../../../lib/store/kinds/review/launch/criteria.js";
import type { Remedy } from "../../../lib/store/refusal.js";
import type { RespondCommandDependencies } from "./respond-command.js";

/** What approving a proposal releases beyond its fixes, as the caller's interlocks and hosted plan decide. */
export interface ResponseApprovalRelease {
  /** Approval releases the fix commit, then its push. */
  commit: boolean;
  push: boolean;
  /** Hosted threads settled by approval alone, and those settled once the fix is pushed; null when unknown. */
  threads: { beforeFix: number; afterFix: number } | null;
}

/** the observed stop or the reason the stop command could not offer one */
export interface ResponseStopFacts {
  stopOffer?: OfferedReviewStop;
  stopPreview?: ResponseStopPreview;
  stopUnconfirmedCriteria?: ReviewLaunchCriterionIdentity[];
  stopUnavailable?: { condition: string; remedy: Remedy };
}

/** the admitted comparison and any sealed refusal from a hosted producer */
export interface ResponseHostedFacts {
  reviewCopyInDiff?: ReviewCopyInDiff;
  refusedHostedCompletion?: RefusedHostedCompletion;
}

interface ResponseCriteriaFacts {
  criteria?: CriteriaResponseProposal;
  earlierCodePasses?: EarlierCodePass[];
}

interface ProposedResponseReportInput extends ResponseStopFacts, ResponseCriteriaFacts, ResponseHostedFacts {
  proposal: ProposedDispositionSet;
  result?: ReviewResult;
  release: ResponseApprovalRelease;
  producerFindings: readonly NormalizedReviewFinding[];
  assessment: ReturnType<typeof projectProvisionalPassAssessment>;
  report: ReviewReportInput;
  earlierProducers?: ReadonlyMap<string, ReviewResult>;
  standardFacts: ProvisionalStandardPassFacts | undefined;
  closure?: ReviewProposalClosure;
  disclosure?: string | null;
}

/** The lane position, then the finding counts by verified grade. */
function reportHeader(input: ProposedResponseReportInput): { title: string; details: string[] } {
  return { title: input.assessment.positionText, details: gradeCounts(input.proposal.dispositionSet.findings) };
}

/** name the code read that follows a criteria fix */
export function criteriaFixCodeRead(reader: LaterReviewSource | null, atCeiling: boolean): string {
  if (reader === null || reader.kind === "accepted-stop") return "no code read";
  if (reader.kind === "local") return "a short local code read by the delegated agent";
  const providers = reader.sources.map(source => source === "codex-pr" ? "Codex" : "CodeRabbit").join(" or ");
  return `a complete pull-request review by ${providers}${atCeiling ? " past the limit" : ""}`;
}

/** the looks after the fix and the choices open to the approver */
function reportDecisions(input: ProposedResponseReportInput, labels: ReadonlyMap<string, string>): string[] {
  const { nextActivityText, fixReader, capPosition, laneOffer, recurrenceStops } = input.assessment;
  const criteriaRead = input.criteria?.findings.some(finding => finding.disposition === "fix") === true
    ? "a bounded criteria read" : null;
  // a code fix's consequence names its own read, so only a criteria fix alone still needs one named here
  const next = nextActivityText ?? (criteriaRead === null || fixReader === undefined ? null
    : criteriaFixCodeRead(fixReader, capPosition !== "below-ceiling"));
  const nextRead = fixReader?.kind === "accepted-stop" ? "an accepted stop is needed to continue" : next;
  const activity = [criteriaRead, nextRead].filter(read => read !== null).join(" and ");
  const recurrences = (recurrenceStops ?? []).map(({ cause, looks }) => {
    const current = looks.find(({ producerId }) => producerId === input.result?.producerId);
    const findings = (current?.findingIds ?? []).flatMap(id => labels.get(id) ?? []);
    const cited = findings.length === 0 ? "" : ` (${findings.join(", ")})`;
    return `Recurring cause ${cause}${cited} appeared in ${looks.length} looks. Decide whether to restart it.`;
  });
  return [
    ...(activity === "" ? [] : [`After the fix: ${activity}.`]),
    ...renderResponseChoices(laneOffer, input),
    ...recurrences,
  ];
}

/** retain the stop's terms in the result for the session carrying out the choice */
export function withResponseStopDisclosure(facts: ResponseStopFacts | undefined): ResponseStopFacts | undefined {
  const { stopOffer, stopPreview } = facts ?? {};
  const fixTerms = "The stop waives the reads for the fixes it covers. Those fixes remain owed and their criteria stay unconfirmed. "
    + "The stop relies on the session's record of what the fixed tree contains. Required gates still run.";
  if (stopPreview !== undefined) {
    return { ...facts, stopPreview: { ...stopPreview, disclosure: { ...acceptedStopDisclosure, fixTerms } } };
  }
  if (stopOffer !== undefined && stopOffer.payload.offer.fixes.length > 0) {
    return { ...facts, stopOffer: { ...stopOffer, disclosure: { ...stopOffer.disclosure, fixTerms } } };
  }
  return facts;
}

/** name the runnable alternatives and what stopping leaves unread */
export function renderResponseChoices(laneOffer: ReviewResponseLaneOffer | undefined,
  { stopOffer, stopPreview, stopUnconfirmedCriteria }: ResponseStopFacts): string[] {
  const complete = laneOffer?.completePass;
  const offer = stopOffer?.payload.offer ?? stopPreview?.offer;
  const choices = [
    ...(complete == null ? [] : [`Run another complete review${complete.ceilingOverrideRequired ? " past the limit" : ""}.`]),
    ...(laneOffer?.closeOnLocalFixReads === true ? ["Close the lane if the local fix reads are clean."] : []),
  ];
  if (offer === undefined) return choices;
  const takesFixes = offer.fixes.length > 0 || stopPreview !== undefined;
  const unread = takesFixes ? "with its fixes unread" : "without another complete review";
  const count = stopUnconfirmedCriteria?.length ?? 0;
  const criteria = count === 0 ? "" : ` and ${count === 1 ? "1 success criterion" : `${count} success criteria`} unconfirmed`;
  const held = offer.heldPass === undefined ? "" : " It also ends the extra review chosen earlier.";
  const stop = choices.length === 0 ? "Stop here: accept" : "Or stop here: accept";
  const evidence = takesFixes ? ", relies on the session's record of what the fixes changed," : "";
  const terms = `The stop is measured from ${offer.baseRef} at ${offer.pair.diffBaseSha.slice(0, 8)}${evidence} and excludes later pull-request findings.`;
  return [...choices, `${stop} the change ${unread}${criteria}.${held} ${terms}`];
}

/** put review outcomes that carry no choice beside the reviewer's disclosure */
export function renderResponseReviewNotes({ refusedHostedCompletion, closure }: ResponseHostedFacts & {
  closure?: ReviewProposalClosure;
}): string[] {
  const cancelled = closure?.cancelled ?? [];
  const entries = cancelled.map(({ headSha, operationId }) => ({ commit: headSha.slice(0, 8), operationId }));
  const reviews = entries.map(entry => entries.some(other => other !== entry && other.commit === entry.commit)
    ? `${entry.commit} (${entry.operationId.replace(/^local-/u, "").slice(0, 8)})` : entry.commit);
  const cancellation = reviews.length === 1 ? `The local review at ${reviews[0]} was`
    : `The local reviews at ${reviews.join(", ")} were`;
  return [
    ...(refusedHostedCompletion === undefined ? [] : [
      "A pull-request review was refused after it finished. It used one of the allowed reviews and covers nothing.",
    ]),
    ...(reviews.length === 0 ? [] : [`${cancellation} cancelled before a result was recorded.`]),
  ];
}

/** the command that stores the Owner's choice of another complete pass, by where the change stands */
export const additionalPassCommand = {
  "design-unit-read-locally": "arc review pre-publication with standard.additionalPassAuthorization in the lane file",
  "errand-before-opening": "arc review resolve with additionalPassAuthorization in the request",
  published: "arc review status --additional-pass once the pull request is open",
  other: "arc review status --ceiling-override",
} as const;

/** attach the command where the response itself cannot take another complete review, unless an earlier answer took it */
export function withCompletePassAuthorization(laneOffer: ReviewResponseLaneOffer | undefined,
  hasCodeFix: boolean, stage: keyof typeof additionalPassCommand, passHeld?: true): ReviewResponseLaneOffer | undefined {
  const completePass = laneOffer?.completePass;
  if (laneOffer === undefined || completePass == null || hasCodeFix) return laneOffer;
  // a stage named `other` has a command only for a review past the limit
  return !completePass.ceilingOverrideRequired && (passHeld === true || stage === "other") ? laneOffer
    : { ...laneOffer, completePass: { ...completePass, authorizationCommand: additionalPassCommand[stage] } };
}

/** name the follow-up command for a code or joint proposal where the reply cannot grant a pass */
export function responseAssessmentWithAuthorization(assessment: ProposedResponseReportInput["assessment"],
  proposal: ProposedDispositionSet, result: ReviewResult, { published, passHeld }: Pick<ProvisionalStandardPassFacts, "published" | "passHeld">,
  refused: RefusedHostedCompletion | undefined): ProposedResponseReportInput["assessment"] {
  const laneOffer = withCompletePassAuthorization(assessment.laneOffer,
    proposal.dispositionSet.findings.some(finding => finding.disposition === "fix"),
    completePassStage(result, published, refused), passHeld);
  return laneOffer === undefined ? assessment : { ...assessment, laneOffer };
}

function completePassStage(result: ReviewResult | undefined, published: boolean | undefined,
  refusedHostedCompletion: RefusedHostedCompletion | undefined): keyof typeof additionalPassCommand {
  if (refusedHostedCompletion !== undefined) return "other";
  const lineage = result?.admission.lineage;
  if (lineage?.kind !== "head-bound" || (lineage.vehicleKind !== "singleton" && lineage.vehicleKind !== "errand")
    || published === undefined) return "other";
  // publication reserves a pull-request pass only for a unit read there, so one read locally keeps the publication command
  if (lineage.vehicleKind === "singleton" && (!published || result?.kind === "attested-local")) return "design-unit-read-locally";
  return published ? "published" : "errand-before-opening";
}

/** the questions a fix after publication owes; an Errand owes none, since only completion notes read the answers */
function postPublicationFixQuestions(input: ProposedResponseReportInput): ReviewFixQuestion[] {
  const lineage = input.result?.admission.lineage;
  if (input.standardFacts?.published !== true || (lineage?.kind === "head-bound" && lineage.vehicleKind === "errand")) return [];
  const criteriaFixes = input.criteria?.findings.filter(finding => finding.disposition === "fix") ?? [];
  const codeFixes = input.proposal.dispositionSet.findings.filter(finding => finding.disposition === "fix");
  const codeIds = new Set(codeFixes.map(({ findingId }) => findingId));
  const shared = criteriaFixes.find(({ findingId }) => codeIds.has(findingId));
  if (shared !== undefined) {
    throw new ReviewAskReplyError(`The code and criteria fixes share finding ID ${shared.findingId}. `
      + "Give the criteria finding its own ID in criteria.findings and propose again.");
  }
  return [
    ...criteriaFixes.map(({ findingId }) => ({ read: "criteria" as const, findingId })),
    ...codeFixes.map(({ findingId }) => ({ read: "code" as const, findingId })),
  ];
}

function verificationDetails(set: ProposedDispositionSet["dispositionSet"]): string[] {
  return set.proposedVerification === undefined ? [] : [`${set.proposedVerification} verification`];
}

/**
 * render the criteria read's count, tables and write-ups under its own heading
 *
 * @param findingCount - every finding the look has, the code read's included, which decides whether write-ups are shown
 */
export function renderCriteriaRead(criteria: CriteriaResponseProposal, groups: readonly ReviewFindingGroup[] | undefined,
  findingCount = criteria.findings.length): string {
  return [`**Criteria read** · ${plural(criteria.findings.length, "finding")}`,
    ...renderFindingBlocks({ ...criteriaReportRead(criteria, groups), findingCount })].join("\n\n");
}

/** bind criteria dispositions to the code producer's launch or a verified same-head amendment */
export async function readProposalCriteria(
  result: ReviewResult, criteria: CriteriaResponseProposal | undefined,
  dependencies: Pick<RespondCommandDependencies, "readProposalCriteriaLaunch" | "readProposalAmendment" | "readPendingCriteriaLaunch">,
): Promise<ResponseCriteriaFacts> {
  if (criteria === undefined) {
    await requireConcludedProposalCriteria(result, dependencies);
    return {};
  }
  const expected = await dependencies.readProposalCriteriaLaunch?.(result);
  if (criteria.launchId === expected) return { criteria };
  const earlierCodePasses = result.kind === "attested-local"
    ? await dependencies.readProposalAmendment?.(result, criteria.launchId) : undefined;
  if (earlierCodePasses?.some(({ attemptId }) => attemptId === result.producerId) === true) {
    const { diffBaseSha, headSha } = result.target;
    return { criteria, earlierCodePasses: earlierCodePasses.map(pass =>
      pass.kind === "local" && pass.attemptId === result.producerId ? { ...pass, comparison: { diffBaseSha, headSha } } : pass) };
  }
  const replacement = expected === undefined ? "Remove criteria for this code-only look"
    : `Supply the criteria findings from launch ${expected}`;
  throw new ReviewReportInputError(`The criteria findings name launch ${criteria.launchId}. ${replacement}, then retry the proposal.`);
}

/** do not approve a code-only response while the launch's companion criteria result awaits its dispositions */
export async function requireConcludedProposalCriteria(result: ReviewResult,
  dependencies: Pick<RespondCommandDependencies, "readPendingCriteriaLaunch">): Promise<void> {
  const pending = await dependencies.readPendingCriteriaLaunch?.(result);
  if (pending === undefined) return;
  throw new ReviewReportInputError(`Criteria read ${pending} still awaits its record. Run arc review respond with its criteria `
    + "result alongside the code proposal, then reply to that joint ask.");
}

/** read the producers that resolve each earlier finding citation */
export async function readEarlierFindingProducers(
  citations: readonly ReviewEarlierFinding[] | undefined, current: ReviewResult, reader: ReviewResultReader,
): Promise<ReadonlyMap<string, ReviewResult>> {
  const producers = new Map<string, ReviewResult>();
  if (citations === undefined) return producers;
  const ids = new Set(current.findings.map(finding => finding.findingId));
  for (const citation of citations) {
    const { findingId, producerId, earlierFindingId } = citation;
    if (!ids.has(findingId)) throw new ReviewReportInputError(`This look has no finding ${findingId}. Correct or remove its citation and retry.`);
    if (producerId === current.producerId) throw new ReviewReportInputError(`Look ${producerId} is the current producer. Name the earlier producer and retry.`);
    const producer = producers.get(producerId) ?? await readCitedProducer(producerId, reader);
    if (producer === undefined || producer.repositoryId !== current.repositoryId
      || !producer.findings.some(finding => finding.findingId === earlierFindingId)) {
      throw new ReviewReportInputError(`Look ${producerId} has no usable finding ${earlierFindingId}. Correct or remove the citation and retry.`);
    }
    producers.set(producerId, producer);
  }
  return producers;
}

async function readCitedProducer(producerId: string, reader: ReviewResultReader): Promise<ReviewResult | undefined> {
  try {
    return await reader.readResult(producerId);
  } catch (failure) {
    if (failure instanceof LocalReviewResultReaderError
      && (failure.code === "missing-producer" || failure.code === "missing-result")) return undefined;
    throw failure;
  }
}

/** ask for the set's approval, naming what it releases and never the next pass, which approval leaves open */
function reportCloser(input: ProposedResponseReportInput): string {
  const set = input.proposal.dispositionSet;
  const { commit, push, threads } = input.release;
  const codeFix = set.findings.some(finding => finding.disposition === "fix");
  const hasFix = codeFix || input.criteria?.findings.some(finding => finding.disposition === "fix") === true;
  const fixSteps = hasFix
    ? [...(codeFix ? verificationDetails(set) : []), ...(commit ? ["commit"] : []), ...(commit && push ? ["push"] : [])] : [];
  const settled = threads === null ? 0 : threads.beforeFix + (commit && push ? threads.afterFix : 0);
  const settleSteps = settled === 0 ? [] : [`settle ${plural(settled, "thread")}`];
  return approvalQuestion(set.findings, [...fixSteps, ...settleSteps], input.criteria?.findings.length);
}

/** The agent's reading of a lane with two or more looks, over the series of its critical and major counts. */
function reportTrend(input: ProposedResponseReportInput): { reading: string; series: string[] } | undefined {
  const facts = input.standardFacts?.facts;
  if (facts === undefined || trendLooks(facts).length < 2) return undefined;
  return { reading: `${input.report.reading.kind} — ${input.report.reading.rationale}`, series: criticalMajorSeries(facts) };
}

/** what the session does with the report before it asks; approval binds to what the approver read */
export const SHOW_REPORT_WHOLE = "Show the approver `dispositionReportText` whole, as written, in your reply before you ask for "
  + "approval. A summary, a file path or a link does not stand in for it.";

const HOSTED_COMPARISON_TEXT: Record<ReviewCopyInDiff, string> = {
  held: "The recorded pull request comparison included the design copy.",
  "not-held": "The recorded pull request comparison did not include the design copy.",
  "could-not-read": "Whether the recorded pull request comparison included the design copy is unknown.",
};

/** describe what earlier code reviews were given */
export function renderEarlierCodeInput({ earlierCodePasses }: ResponseCriteriaFacts): string[] {
  return (earlierCodePasses ?? []).map(pass => {
    if (pass.kind === "hosted") return `An earlier hosted reviewer was given the pull request. ${HOSTED_COMPARISON_TEXT[pass.reviewCopyInDiff]}`;
    const local = pass.comparison === undefined ? "An earlier code review ran locally." : "The earlier local code read was given Git coordinates.";
    return `${local} The earlier code review was given an earlier version of the design.`;
  });
}

function earlierFindingNotes({ report, earlierProducers, standardFacts }: ReviewedFindingsInput): ReadonlyMap<string, string> | undefined {
  if (report.earlierFindings === undefined) return undefined;
  const looks = standardFacts === undefined ? [] : trendLooks(standardFacts.facts);
  // where a finding has several citations, the decline that spares its write-up is the one to name
  const cited = [...report.earlierFindings].sort((left, right) => Number(left.declineHolds === true) - Number(right.declineHolds === true));
  return new Map(cited.map(({ findingId, producerId, earlierFindingId }) => {
    const producer = earlierProducers?.get(producerId);
    const look = looks.find(entry => entry.producerId === producerId);
    const admittedPass = producer?.admission.effectiveCoverage === "complete" ? `complete pass ${producer.admission.logicalPass}` : undefined;
    const position = look?.coverage === "complete" ? `complete pass ${look.pass}` : look?.position ?? admittedPass;
    const label = producer === undefined ? undefined : findingLabels(producer.findings).get(earlierFindingId);
    return [findingId, position === undefined || label === undefined ? `repeats an earlier finding (${earlierFindingId})`
      : `repeats ${label} from ${position}`];
  }));
}

type ReviewedFindingsInput = Pick<ProposedResponseReportInput, "proposal" | "producerFindings" | "report" | "earlierProducers" | "standardFacts">;

/** the code read's findings with the judgments its report shows beside them */
function codeReportInput(input: ReviewedFindingsInput) {
  const { proposal, producerFindings, report } = input;
  return { dispositionSet: proposal.dispositionSet, producerFindings, tags: report.tags, fails: report.fails, triggers: report.triggers,
    groups: report.groups?.filter(group => group.read === "code"), earlierFindingNotes: earlierFindingNotes(input),
    heldDeclines: heldDeclines(input) };
}

/** the repeats of a recorded decline, which the report need not write up again */
function heldDeclines({ report, standardFacts }: ReviewedFindingsInput): ReadonlySet<string> {
  const held = report.earlierFindings?.filter(({ declineHolds }) => declineHolds === true) ?? [];
  // reviewers number their findings from one each time, so two looks can use the same ID
  const unknown = held.find(cited => standardFacts?.earlierRejections?.some(({ producerId, findingId }) =>
    producerId === cited.producerId && findingId === cited.earlierFindingId) !== true);
  if (unknown !== undefined) {
    throw new ReviewReportInputError(`The look ${unknown.findingId} cites records no decline of ${unknown.earlierFindingId}. `
      + "Remove that citation's declineHolds, so the report writes the finding up, and retry.");
  }
  return new Set(held.map(({ findingId }) => findingId));
}

/** print the write-ups the request names from the same judgments its report is composed from */
export function readResponseWriteUps(input: ReviewedFindingsInput & Pick<ProposedResponseReportInput, "criteria">, names: readonly string[]): string {
  validateReviewReportInput(input.proposal.dispositionSet.findings, input.report);
  return renderWriteUps([...(input.criteria === undefined ? [] : [criteriaReportRead(input.criteria, input.report.groups)]),
    dispositionReportRead(codeReportInput(input))], names);
}

/** Render unstored report judgments beside the canonical proposal and computed lane trend. */
export function readProposedResponseReport(input: ProposedResponseReportInput): {
  showReportWhole: string; dispositionReportText: string; dispositionEvidenceText: string;
  postPublicationFixQuestions?: ReviewFixQuestion[];
  earlierFindings?: ReviewEarlierFinding[];
} {
  validateReviewReportInput(input.proposal.dispositionSet.findings, input.report);
  const trend = reportTrend(input);
  const questions = postPublicationFixQuestions(input);
  const labels = findingLabels(input.producerFindings);
  const criteriaRead = input.criteria === undefined ? undefined : criteriaReportRead(input.criteria, input.report.groups);
  const criteriaQuestions = criteriaRead?.entries.flatMap(({ label, item }) => item.openQuestions.map(question => `${label}: ${question}`)) ?? [];
  const findingCount = input.producerFindings.length + (input.criteria?.findings.length ?? 0);
  const decisions = [...reportDecisions(input, labels), ...criteriaQuestions, ...questions.map(({ read, findingId }) => {
    const subject = read === "criteria" ? `Criteria ${findingId}` : `Code ${labels.get(findingId)}`;
    return `${subject}: Does this fix change a shipped outcome or add a deferral? Give both answers.`;
  })];
  const reportInput = { ...codeReportInput(input), findingCount, header: reportHeader(input), closer: reportCloser(input),
    recommendation: input.report.successorRecommendation, decisions, ...(trend === undefined ? {} : { trend }) };
  const code = renderDispositionReport(reportInput);
  const criteria = input.criteria === undefined ? [] : [renderCriteriaRead(input.criteria, input.report.groups, findingCount), "---"];
  const disclosure = input.disclosure == null ? [] : [input.disclosure];
  const hosted = input.reviewCopyInDiff === undefined ? [] : [
    `The hosted reviewer was given the pull request. ${HOSTED_COMPARISON_TEXT[input.reviewCopyInDiff]}`,
  ];
  const dispositionReportText = [...criteria, ...renderEarlierCodeInput(input), ...disclosure, ...hosted,
    ...renderResponseReviewNotes(input), code].join("\n\n");
  return { showReportWhole: SHOW_REPORT_WHOLE, dispositionReportText,
    ...(input.report.earlierFindings === undefined ? {} : { earlierFindings: input.report.earlierFindings }),
    ...(questions.length === 0 ? {} : { postPublicationFixQuestions: questions }),
    dispositionEvidenceText: [...(criteriaRead === undefined || criteriaRead.entries.length === 0 ? [] : [renderFindingsEvidence(criteriaRead)]),
      renderDispositionEvidence(reportInput)].join("\n\n") };
}

/** Read the same lane facts used by both the provisional assessment and its report. */
export async function readResponsePassAssessment(
  result: ReviewResult, proposal: ProposedDispositionSet,
  dependencies: Pick<RespondCommandDependencies, "readConfiguredLanePolicy" | "readProvisionalPassFacts">,
  { launched, localCodeReaderUnavailable, hasCriteriaFixes }: { launched: boolean; localCodeReaderUnavailable?: true; hasCriteriaFixes: boolean },
) {
  const configured = await dependencies.readConfiguredLanePolicy("standard");
  const standardFacts = await dependencies.readProvisionalPassFacts({
    result, proposal, configuredSources: configured.sources, configuredMaxPasses: configured.maxPasses,
    ...(localCodeReaderUnavailable === undefined ? {} : { localCodeReaderUnavailable }),
  });
  return { standardFacts, assessment: projectProvisionalPassAssessment({ proposal, result, lane: "standard",
    admittedLogicalPass: result.admission.logicalPass, configuredMaxPasses: configured.maxPasses, standardFacts, launched, hasCriteriaFixes }) };
}


/** Read immutable stored tags for an approved, verified-fix, or settlement-replay report. */
export async function readApprovedResponseReport(input: {
  dispositions: ApprovedDispositionSet;
  producerFindings: readonly NormalizedReviewFinding[];
  producerId: string;
  incomingTags: ReviewFixTags | undefined;
  settlementReplay: boolean;
  launched?: boolean;
  readRecord(producerId: string): Promise<ApprovedDispositionRecord | null>;
}): Promise<string> {
  const record = await input.readRecord(input.producerId);
  const set = input.dispositions.dispositionSet;
  const node = record?.approvedDispositionLineage.find(entry =>
    entry.approvedDisposition.dispositionSet.dispositionSetId === set.dispositionSetId);
  if (input.incomingTags !== undefined || (node === undefined && !input.settlementReplay)) {
    validateReviewFixTags(set.findings, input.incomingTags ?? []);
  }
  const tags = node === undefined ? input.incomingTags : node.advisoryFixTags;
  return renderDispositionReport({ dispositionSet: set, producerFindings: input.producerFindings,
    header: { title: `Approved disposition set ${set.dispositionSetId}`, details: input.launched ? [] : verificationDetails(set) },
    includeDecisions: false,
    ...(tags === undefined ? {} : { tags }) });
}
