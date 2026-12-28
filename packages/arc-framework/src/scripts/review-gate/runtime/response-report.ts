/** Compose the human report from authoritative review facts and separate caller judgments. */
import type { ApprovedDispositionRecord } from "../core/advisory-records.js";
import type { CriteriaResponseProposal, EarlierCodePass } from "../core/adversarial-record-schema.js";
import type { ApprovedDispositionSet, ProposedDispositionSet } from "../core/disposition-records.js";
import { renderDispositionEvidence, renderDispositionReport } from "../core/disposition-report.js";
import type { NormalizedReviewFinding } from "../core/finding-records.js";
import { ReviewReportInputError, validateReviewFixTags, validateReviewReportInput,
  type ReviewEarlierFinding, type ReviewFindingGroup, type ReviewFixQuestion,
  type ReviewFixTags, type ReviewReportInput } from "../core/review-report-inputs.js";
import { escapeReviewFindingDisplayText } from "../core/finding-records.js";
import { approvalQuestion, gradeCounts, plural } from "../core/findings-report.js";
import { ReviewAskReplyError } from "../core/review-response-ask.js";
import { criticalMajorSeries, trendLooks } from "../policy/next-pass-offer-text.js";
import { projectProvisionalPassAssessment, type ProvisionalStandardPassFacts } from "./provisional-pass-assessment.js";
import type { ReviewResult } from "../core/review-result.js";
import type { ReviewResultReader } from "../core/ports.js";
import { LocalReviewResultReaderError } from "../hosts/local/review-result-reader.js";
import type { ReviewCopyInDiff } from "../core/review-primitives.js";
import type { RefusedHostedCompletion } from "../hosted/completion.js";
import type { ReviewProposalClosure } from "../review-closure-schema.js";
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
  standardFacts: ProvisionalStandardPassFacts | undefined;
  closure?: ReviewProposalClosure;
  disclosure?: string | null;
}

/** The lane position, then the finding counts by verified grade. */
function reportHeader(input: ProposedResponseReportInput): { title: string; details: string[] } {
  return { title: input.assessment.positionText, details: gradeCounts(input.proposal.dispositionSet.findings) };
}

/** The looks a fix leaves the lane, then the agent's labelled recommendation, a decision apart from approval. */
function reportDecisions(input: ProposedResponseReportInput): string[] {
  const { nextActivityText: next, laneOffer } = input.assessment;
  const recommendation = input.report.successorRecommendation;
  const complete = laneOffer?.completePass;
  const refused = input.refusedHostedCompletion;
  return [
    `${next === null ? "" : `After the fix: ${next}. `}Recommended: ${recommendation}`,
    ...renderFixReads(input),
    ...(refused === undefined ? [] : [`Hosted completion refused: ${refused.detail} The pass was charged and establishes no coverage.`]),
    ...(complete == null ? [] : [renderCompletePass(complete,
      input.proposal.dispositionSet.findings.some(finding => finding.disposition === "fix"),
      completePassStage(input.result, input.standardFacts?.published, refused))]),
    ...(laneOffer?.closeOnLocalFixReads === true ? ["Close the lane if the local fix reads are clean."] : []),
    ...(input.assessment.recurrenceStops ?? []).map(({ cause, looks }) =>
      `Recurring cause ${cause}: ${looks.map(({ producerId, findingIds }) =>
        `${producerId} (${findingIds.join(", ")})`).join(", ")}. The cause needs an explicit restart to continue.`),
    ...renderResponseClosure(input.closure),
    ...renderResponseStop(input),
    ...(input.report.earlierFindings ?? []).map(({ findingId, earlierFindingId, producerId }) =>
      `${findingId} cites ${earlierFindingId} from look ${producerId}.`),
  ];
}

/** render the exact observed stop and the reads it waives */
export function renderResponseStop({ stopOffer, stopPreview, stopUnconfirmedCriteria, stopUnavailable }: ResponseStopFacts): string[] {
  const offer = stopOffer?.payload.offer ?? stopPreview?.offer;
  if (offer === undefined) return stopUnavailable === undefined ? []
    : [`${stopUnavailable.condition} ${stopUnavailable.remedy.text}`];
  const { pair, fixes, heldPass } = offer;
  return [
    `Accepted stop at ${pair.headSha}, using base ${pair.diffBaseSha}.`,
    ...(fixes.length === 0 && stopPreview === undefined ? [] : [
      "Waives the reads shown above for the fixes it covers. Those fixes remain owed and their criteria stay unconfirmed. "
      + "The stop relies on the session's record of what the fixed tree contains. Required gates still run.",
    ]),
    ...(stopUnconfirmedCriteria === undefined ? [] : [
      `Criteria left unconfirmed: ${stopUnconfirmedCriteria.map(({ locus }) => locus).join(", ")}.`,
    ]),
    ...(heldPass === undefined ? [] : [`Ends the held complete pass ${heldPass}.`]),
    "Later hosted findings stay on the pull request, outside this review. Another complete pass is available.",
  ];
}

/** render cancelled looks and the credited code bar */
export function renderResponseClosure(closure: ReviewProposalClosure | undefined): string[] {
  const codeBar = closure?.codeBar;
  return [
    ...(closure?.cancelled ?? []).map(({ headSha, operationId }) =>
      `Local review cancelled before a result was recorded: ${operationId} at ${headSha}.`),
    ...(codeBar === undefined ? [] : [`Credited code bar through ${codeBar.throughProducerId}: `
      + `${codeBar.critical} critical, ${codeBar.major} major.`]),
  ];
}

/** describe the projected code read after a repair */
export function describeCodeFixRead(reader: NonNullable<ProposedResponseReportInput["assessment"]["fixReader"]>): string {
  switch (reader.kind) {
    case "local": return `local code read (${reader.source}) where the fixed-head comparison calls for a read`;
    case "hosted": return `complete hosted read (${reader.sources.join(", ")}) if admitted at the fixed head`;
    case "accepted-stop": return "the current route has no reader and needs an accepted stop";
  }
}

/**
 * offer another complete pass, naming the later command that takes one past the ceiling where this reply cannot
 *
 * a reply grants that pass only with an approved code fix
 */
export function renderCompletePass(complete: { sources: readonly string[]; ceilingOverrideRequired: boolean },
  hasCodeFix: boolean, stage: keyof typeof additionalPassCommand): string {
  const pass = `Complete pass (${complete.sources.join(", ")})`;
  if (!complete.ceilingOverrideRequired) return `${pass}: available.`;
  if (hasCodeFix) return `${pass}: requires a ceiling override.`;
  return `${pass}: with Owner approval, take it past the ceiling via ${additionalPassCommand[stage]}.`;
}

const additionalPassCommand = {
  "design-unit-before-publication": "arc review pre-publication with standard.additionalPassAuthorization in the lane file",
  "errand-before-opening": "arc review resolve with additionalPassAuthorization in the request",
  published: "arc review status --additional-pass once the pull request is open",
  other: "arc review status --ceiling-override",
} as const;

function completePassStage(result: ReviewResult | undefined, published: boolean | undefined,
  refusedHostedCompletion: RefusedHostedCompletion | undefined): keyof typeof additionalPassCommand {
  if (refusedHostedCompletion !== undefined) return "other";
  const lineage = result?.admission.lineage;
  if (lineage?.kind !== "head-bound" || (lineage.vehicleKind !== "singleton" && lineage.vehicleKind !== "errand")
    || published === undefined) return "other";
  if (published) return "published";
  return lineage.vehicleKind === "singleton" ? "design-unit-before-publication" : "errand-before-opening";
}

/** name how to take the pass after finishing the original pending approval */
export function lateHeldPassRemedy(result: ReviewResult, published: boolean, hosted: ResponseHostedFacts | undefined): string {
  return "This approval is pending without an additional complete pass. Send the first answer again to finish the approval, "
    + `then take the extra pass via ${additionalPassCommand[completePassStage(result, published, hosted?.refusedHostedCompletion)]}.`;
}

function renderFixReads({ assessment, proposal, criteria }: ProposedResponseReportInput): string[] {
  const { fixReader } = assessment;
  const codeRead = fixReader === undefined ? undefined : describeCodeFixRead(fixReader);
  const criteriaFixes = criteria?.dispositions.filter(finding => finding.action === "fix") ?? [];
  const codeFixes = proposal.dispositionSet.findings.filter(finding => finding.disposition === "fix");
  return [
    ...criteriaFixes.map(({ findingId }) => `Criteria ${findingId}: a bounded criteria read where its reader can run`
      + (codeRead === undefined ? "." : ` and ${codeRead}.`)),
    ...(codeRead === undefined ? [] : codeFixes.map(({ findingId }) => `${findingId}: ${codeRead}.`)),
  ];
}

/** the questions a fix after publication owes; an Errand owes none, since only completion notes read the answers */
function postPublicationFixQuestions(input: ProposedResponseReportInput): ReviewFixQuestion[] {
  const lineage = input.result?.admission.lineage;
  if (input.standardFacts?.published !== true || (lineage?.kind === "head-bound" && lineage.vehicleKind === "errand")) return [];
  const criteriaFixes = input.criteria?.dispositions.filter(finding => finding.action === "fix") ?? [];
  const codeFixes = input.proposal.dispositionSet.findings.filter(finding => finding.disposition === "fix");
  const codeIds = new Set(codeFixes.map(({ findingId }) => findingId));
  const shared = criteriaFixes.find(({ findingId }) => codeIds.has(findingId));
  if (shared !== undefined) {
    throw new ReviewAskReplyError(`The code and criteria fixes share finding ID ${shared.findingId}. `
      + "Give the criteria finding its own ID in criteria.dispositions and propose again.");
  }
  return [
    ...criteriaFixes.map(({ findingId }) => ({ read: "criteria" as const, findingId })),
    ...codeFixes.map(({ findingId }) => ({ read: "code" as const, findingId })),
  ];
}

function verificationDetails(set: ProposedDispositionSet["dispositionSet"]): string[] {
  return set.proposedVerification === undefined ? [] : [`${set.proposedVerification} verification`];
}

/** render the criteria count and its dispositions grouped by the ask */
export function renderCriteriaDispositions(criteria: CriteriaResponseProposal, groups: readonly ReviewFindingGroup[] | undefined): string {
  const rows = criteria.dispositions.map(({ action, account, findingId }) => ({
    findingId, text: `- ${escapeReviewFindingDisplayText(findingId)} · ${action.toUpperCase()} · ${escapeReviewFindingDisplayText(account)}`,
  }));
  const count = plural(criteria.dispositions.length, "finding");
  const blocks = groups === undefined ? [rows.map(row => row.text).join("\n")] : groups.flatMap(group => [
    `## Group ${group.groupId} — ${escapeReviewFindingDisplayText(group.title)}`,
    rows.filter(row => group.findingIds.includes(row.findingId)).map(({ text }) => text).join("\n"),
  ]);
  return [`**Criteria read** · ${count}`, ...blocks].join("\n\n");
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
  if (earlierCodePasses?.some(({ attemptId }) => attemptId === result.producerId) === true) return { criteria, earlierCodePasses };
  const replacement = expected === undefined ? "Remove criteria for this code-only look"
    : `Supply the criteria dispositions from launch ${expected}`;
  throw new ReviewReportInputError(`The criteria dispositions name launch ${criteria.launchId}. ${replacement}, then retry the proposal.`);
}

/** do not approve a code-only response while the launch's companion criteria result awaits its dispositions */
export async function requireConcludedProposalCriteria(result: ReviewResult,
  dependencies: Pick<RespondCommandDependencies, "readPendingCriteriaLaunch">): Promise<void> {
  const pending = await dependencies.readPendingCriteriaLaunch?.(result);
  if (pending === undefined) return;
  throw new ReviewReportInputError(`Criteria read ${pending} still awaits its record. Run arc review respond with its criteria `
    + "result alongside the code proposal, then reply to that joint ask.");
}

/** verify each producer-qualified citation without trying to match findings by wording */
export async function verifyEarlierFindingReferences(
  citations: readonly ReviewEarlierFinding[] | undefined, current: ReviewResult, reader: ReviewResultReader,
): Promise<void> {
  if (citations === undefined) return;
  const ids = new Set(current.findings.map(finding => finding.findingId));
  const producers = new Map<string, ReviewResult>();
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
  const hasFix = codeFix || input.criteria?.dispositions.some(finding => finding.action === "fix") === true;
  const fixSteps = hasFix
    ? [...(codeFix ? verificationDetails(set) : []), ...(commit ? ["commit"] : []), ...(commit && push ? ["push"] : [])] : [];
  const settled = threads === null ? 0 : threads.beforeFix + (commit && push ? threads.afterFix : 0);
  const settleSteps = settled === 0 ? [] : [`settle ${plural(settled, "thread")}`];
  return approvalQuestion(set.findings, [...fixSteps, ...settleSteps], input.criteria?.dispositions.length);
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

/** describe earlier code inputs using the launch and the observed hosted comparison */
export function renderEarlierCodeInput(input: Pick<ProposedResponseReportInput, "earlierCodePasses" | "result">): string[] {
  const { result, earlierCodePasses } = input;
  return (earlierCodePasses ?? []).map(pass => {
    if (pass.kind === "hosted") return `Earlier hosted look ${pass.launchId} was given the pull request. `
      + HOSTED_COMPARISON_TEXT[pass.reviewCopyInDiff];
    const versions = pass.design.map(({ part, version }) => `${part} version ${escapeReviewFindingDisplayText(version)}`).join(", ");
    const range = pass.attemptId === result?.producerId ? ` The earlier local code read was given Git coordinates `
      + `${result.target.diffBaseSha} to ${result.target.headSha}.` : "";
    return `Earlier local look ${pass.launchId}.${range} Its launch bound ${versions}.`;
  });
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
  const decisions = [...reportDecisions(input), ...questions.map(({ read, findingId }) =>
    `${read === "criteria" ? "Criteria" : "Code"} ${findingId}: Does this fix change a shipped outcome or add a deferral? Give both answers.`)];
  const reportInput = { dispositionSet: input.proposal.dispositionSet, producerFindings: input.producerFindings,
    header: reportHeader(input), decisions, closer: reportCloser(input), tags: input.report.tags,
    groups: input.report.groups?.filter(group => group.read === "code"),
    fails: input.report.fails, triggers: input.report.triggers, ...(trend === undefined ? {} : { trend }) };
  const code = renderDispositionReport(reportInput);
  const criteria = input.criteria === undefined ? [] : [
    renderCriteriaDispositions(input.criteria, input.report.groups?.filter(group => group.read === "criteria")), "---",
  ];
  const disclosure = input.disclosure == null ? [] : [input.disclosure];
  const hosted = input.reviewCopyInDiff === undefined ? [] : [
    `The hosted reviewer was given the pull request. ${HOSTED_COMPARISON_TEXT[input.reviewCopyInDiff]}`,
  ];
  const dispositionReportText = [...criteria, ...renderEarlierCodeInput(input), ...disclosure, ...hosted, code].join("\n\n");
  return { showReportWhole: SHOW_REPORT_WHOLE, dispositionReportText,
    ...(input.report.earlierFindings === undefined ? {} : { earlierFindings: input.report.earlierFindings }),
    ...(questions.length === 0 ? {} : { postPublicationFixQuestions: questions }),
    dispositionEvidenceText: renderDispositionEvidence(reportInput) };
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
