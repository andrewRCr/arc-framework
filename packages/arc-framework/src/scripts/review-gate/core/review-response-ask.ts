/** bind reply coordinates to the findings and facts presented in one response */
import { z } from "zod";
import { canonicalDigest } from "../../../lib/kernel/index.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import { CanonicalDigestSchema } from "../../../lib/kernel/schema/vocabulary.js";
import type { CriteriaResponseProposal } from "./adversarial-record-schema.js";
import { findingLabels } from "./findings-report.js";
import { ReportTextSchema } from "./review-report-command-schema.js";
import { DispositionApprovalSchema, type ProposedDispositionSet } from "./disposition-records.js";
import type { ReviewCauseRecurrence } from "./review-cause-facts.js";
import type { ReviewResult } from "./review-result.js";
import { requireExactIdentities, ReviewFixAnswerSchema, ReviewReportInputError, type ReviewFindingGroup,
  type ReviewFixAnswer, type ReviewFixQuestion } from "./review-report-inputs.js";

const AskGroupSchema = z.strictObject({
  groupId: z.string().min(1),
  read: z.enum(["criteria", "code"]),
  readId: z.string().min(1),
  title: z.string().min(1),
  findings: z.array(z.strictObject({ findingId: z.string().min(1), label: z.string().min(1) })).min(1),
});
export const ReviewAskIdentityShape = {
  reference: CanonicalDigestSchema,
  revision: CanonicalDigestSchema,
};
export const ReviewAskReplyShape = {
  ...ReviewAskIdentityShape,
  stopOfferReference: z.string().min(1).optional(),
};
const findingEdit = {
  findingId: z.string().trim().min(1),
  disposition: z.enum(["fix", "defer", "reject"]),
};
export const CriteriaAskEditSchema = z.strictObject({ ...findingEdit, read: z.literal("criteria"),
  recommendation: ReportTextSchema.optional() });
export const ReviewAskEditSchema = z.discriminatedUnion("read", [
  z.strictObject({ ...findingEdit, read: z.literal("code"), tag: z.enum(["new-design", "local-correction"]).optional() }),
  CriteriaAskEditSchema,
]);
export type ReviewAskEdit = z.infer<typeof ReviewAskEditSchema>;
export const ReviewAskRevisionReplySchema = z.strictObject({
  ...ReviewAskReplyShape, action: z.literal("revise"), change: ReviewAskEditSchema,
});
export const ReviewAskApprovalReplySchema = z.strictObject({
  ...ReviewAskReplyShape, action: z.literal("approve"), groupIds: z.array(z.string().trim().min(1)).min(1),
  approval: DispositionApprovalSchema.pick({ approvedBy: true, approvedAt: true, restartCauses: true }),
  postPublicationFixAnswers: z.array(ReviewFixAnswerSchema).min(1).optional(),
});
export const ReviewResponseAskSchema = z.strictObject({
  ...ReviewAskIdentityShape,
  groups: z.array(AskGroupSchema).min(1),
  edits: z.array(ReviewAskEditSchema).min(1).optional(),
});
export type ReviewResponseAsk = z.infer<typeof ReviewResponseAskSchema>;
export type ReviewAskIdentity = Pick<ReviewResponseAsk, "reference" | "revision">;

/** a reply that needs the currently observed ask or a corrected answer */
export class ReviewAskReplyError extends ReviewReportInputError {}

/** bind a reply to the exact current presentation before it can change or approve anything */
export function requireCurrentReviewAsk(ask: ReviewAskIdentity | undefined,
  reply: ReviewAskIdentity & { stopOfferReference?: string }, stopOfferReference?: string): void {
  const namesOffer = reply.stopOfferReference === undefined || reply.stopOfferReference === stopOfferReference;
  if (namesOffer && ask !== undefined && ask.reference === reply.reference && ask.revision === reply.revision) return;
  const stop = namesOffer ? "" : "The reply names a different stop offer. ";
  const seen = ask === undefined ? "There is no current ask at this source." : `The current revision is ${ask.revision}.`;
  throw new ReviewAskReplyError(`Reply names ask ${reply.reference}, revision ${reply.revision}. ${stop}${seen} `
    + "Reissue the current proposal without reply, then answer the returned reference and revision.");
}

/** keep a request for write-ups from reading as an answer that was recorded */
export function requireNoReplyWithWriteUps(reply: unknown): void {
  if (reply === undefined) return;
  throw new ReviewAskReplyError("writeUps prints write-ups and records no answer. Remove writeUps to send this reply, or remove reply to "
    + "print them, then retry.");
}

/** require one decision for every displayed group before either recorder is called */
export function requireCompleteReviewReply(ask: ReviewResponseAsk | undefined, groupIds: readonly string[]): void {
  requireExactIdentities("reply.groupIds", ask?.groups.map(group => group.groupId) ?? [],
    groupIds.map(findingId => ({ findingId })));
}

/** require an explicit restart for each stopped cause whose repairs the reply would release */
export function requireCauseRestarts(proposal: ProposedDispositionSet, stops: readonly ReviewCauseRecurrence[] = [],
  restarts: readonly string[] = []): void {
  if (stops.length === 0) return;
  const repairs = new Set(proposal.dispositionSet.findings.flatMap(finding =>
    finding.disposition === "fix" && finding.cause !== undefined ? [finding.cause] : []));
  const missing = stops.map(({ cause }) => cause).filter(cause => repairs.has(cause) && !restarts.includes(cause));
  if (missing.length === 0) return;
  throw new ReviewAskReplyError(`Repairs are stopped for these recurring causes: ${missing.join(", ")}. `
    + "Include each cause the Owner restarts in reply.approval.restartCauses and retry, or revise its proposed repairs to defer or reject.");
}

/** require one answer pair per published fix, qualified by its read */
export function requirePostPublicationFixAnswers(questions: readonly ReviewFixQuestion[] | undefined,
  answers: readonly ReviewFixAnswer[] | undefined): void {
  const reference = ({ read, findingId }: ReviewFixQuestion): string => `${read} ${findingId}`;
  requireExactIdentities("reply.postPublicationFixAnswers", (questions ?? []).map(reference),
    (answers ?? []).map(answer => ({ findingId: reference(answer) })),
    "Give both shippedOutcomeChanged and addsDeferral for each listed repair.");
}

function defaultGroups(code: string[], criteria: string[]): ReviewFindingGroup[] {
  const groups: ReviewFindingGroup[] = [
    { groupId: "code", read: "code", title: "Code findings", findingIds: code },
    { groupId: "criteria", read: "criteria", title: "Criteria findings", findingIds: criteria },
  ];
  return groups.filter(group => group.findingIds.length > 0);
}

/** identify the groups without changing either read's canonical finding IDs or labels */
export function reviewResponseGroups(result: ReviewResult | undefined, criteria: CriteriaResponseProposal | undefined,
  requested: readonly ReviewFindingGroup[] | undefined): ReviewResponseAsk["groups"] {
  const labels = findingLabels(result?.findings ?? []);
  const codeIds = [...labels.keys()];
  const criteriaIds = criteria?.findings.map(({ findingId }) => findingId) ?? [];
  const groups = requested ?? defaultGroups(codeIds, criteriaIds);
  const groupIds = groups.map(group => group.groupId);
  if (new Set(groupIds).size !== groupIds.length) {
    throw new ReviewReportInputError("The report repeats a group ID. Give the groups distinct IDs and retry.");
  }
  for (const [read, expected] of [["code", codeIds], ["criteria", criteriaIds]] as const) {
    requireExactIdentities(`report.groups for ${read}`, expected, groups.filter(group => group.read === read)
      .flatMap(group => group.findingIds.map(findingId => ({ findingId }))));
  }
  return groups.map(({ groupId, title, read, findingIds }) => ({
    groupId, title, read, readId: (read === "code" ? result?.producerId : criteria?.launchId) ?? "",
    findings: findingIds.map(findingId => ({ findingId, label: read === "code" ? labels.get(findingId) ?? findingId : findingId })),
  }));
}

/** derive an ask reference and revision without publishing a pending approval record */
export function reviewResponseAsk(result: ReviewResult, criteria: CriteriaResponseProposal | undefined,
  groups: ReviewResponseAsk["groups"], offer: object, edits: ReviewAskEdit[] | undefined): ReviewResponseAsk {
  return bindResponseAsk({ repositoryId: result.repositoryId, owner: result.workItem ?? result.admission.lineage,
    producerId: result.producerId, criteriaLaunchId: criteria?.launchId ?? null }, groups, offer, edits);
}

/** bind the offer directly to the criteria result when there are no code findings */
export function criteriaResponseAsk(input: {
  repositoryId: string; owner: OwnerIdentity; criteria: CriteriaResponseProposal;
  groups: ReviewResponseAsk["groups"]; offer: object; edits?: ReviewAskEdit[];
}): ReviewResponseAsk {
  const { repositoryId, owner, criteria, groups, offer, edits } = input;
  return bindResponseAsk({ repositoryId, owner, producerId: null, criteriaLaunchId: criteria.launchId }, groups, offer, edits);
}

function bindResponseAsk(coordinates: object, groups: ReviewResponseAsk["groups"], offer: object,
  edits: ReviewAskEdit[] | undefined): ReviewResponseAsk {
  const reference = canonicalDigest({ domain: "arc.review.response-ask/v1", ...coordinates });
  const revision = canonicalDigest({ domain: "arc.review.response-revision/v1", reference, groups, offer, edits: edits ?? [] });
  return { reference, revision, groups, ...(edits?.length ? { edits } : {}) };
}
