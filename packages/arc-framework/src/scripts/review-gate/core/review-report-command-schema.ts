/** a finding set's judgments as a session supplies them, and the report text returned for it */
import { z } from "zod";
import { DispositionCauseSchema, DispositionTitleSchema } from "./disposition-records.js";
import { ReviewFindingIdentitySchema } from "./finding-records.js";
import { startsWithBlock } from "./findings-report.js";
import { reviewCommandEnvelopeVariant } from "./review-command-envelope-base.js";
import { FindingDispositionSchema, ReviewSeveritySchema } from "./review-primitives.js";
import { ReviewFixTagSchema, ReviewTriggerClassSchema, ReviewWriteUpsSchema, RubricAnchorSchema, TrendReadingSchema } from "./review-report-inputs.js";

/** whether text leaves the report's own structure alone */
function keepsReportShape(value: string): boolean {
  return !/^ {0,3}(?:#{1,6}(?:[ \t]|$)|(?:[-*_][ \t]*){3,}$|[-=]+[ \t]*$)/mu.test(value);
}

/**
 * whether text avoids the openers likeliest to hide every later finding when closed wrongly. this catches slips in a
 * session's own text and does not prove that the rest of the report shows, which would take a Markdown parser.
 */
function opensNoHidingBlock(value: string): boolean {
  return !/^(?:[ \t>]|[-*+][ \t]|\d{1,9}[.)][ \t])*(?:`{3}|~{3}|<(?:[!?]|(?:pre|script|style|textarea)\b))/imu.test(value);
}

const oneLine = (value: string): boolean => !/[\r\n]/u.test(value);
const ONE_LINE = "keep this to one line";
const LOOP_NUMBER = { error: "give a whole number from 1 to 99", abort: true };

/** Markdown the report shows as written */
export const ReportTextSchema = z.string().trim().min(1)
  .refine(keepsReportShape, "leave out headings and divider lines, which would read as the report's own structure")
  .refine(opensNoHidingBlock, "leave out fenced code blocks, and lines that start an HTML comment or a pre, script, style or textarea "
    + "block, which can hide what follows; use a code span, or name the file and line");
/** Markdown that follows other words on its line, where an opening block would not read as one */
const ReportSentenceSchema = ReportTextSchema.refine(value => !startsWithBlock(value),
  "start with a sentence, since this follows other words on its line; a list, quote or table can come after it");
const ReportLineSchema = z.string().trim().min(1).refine(oneLine, ONE_LINE);
/** a place in a review loop. a mistyped one stops validation here, before a check that walks every earlier pass */
const LoopNumberSchema = z.int().min(1, LOOP_NUMBER).max(99, LOOP_NUMBER);

const ReportedFindingShape = {
  findingId: ReviewFindingIdentitySchema,
  locus: ReportLineSchema,
  verificationRefs: z.array(ReportLineSchema).min(1),
  reportedSeverity: ReviewSeveritySchema.optional(),
  reportedNit: z.literal(true).optional(),
  title: DispositionTitleSchema.refine(oneLine, ONE_LINE),
  issue: ReportTextSchema,
  recommendation: ReportTextSchema,
  rationale: ReportTextSchema,
  openQuestions: z.array(ReportSentenceSchema),
  fails: RubricAnchorSchema.refine(oneLine, ONE_LINE),
};

/** one finding with the session's judgments, whichever command reports it */
export const ReportedFindingSchema = z.discriminatedUnion("sourceVerification", [
  z.strictObject({
    ...ReportedFindingShape,
    sourceVerification: z.literal("verified"),
    verifiedSeverity: ReviewSeveritySchema,
    verifiedNit: z.literal(true).optional(),
    cause: DispositionCauseSchema.optional(),
    disposition: FindingDispositionSchema,
    trigger: ReviewTriggerClassSchema,
    tag: ReviewFixTagSchema.shape.tag.optional(),
  }),
  z.strictObject({
    ...ReportedFindingShape,
    sourceVerification: z.literal("not-supported"),
    disposition: z.literal("reject"),
  }),
]);
export type ReportedFinding = z.infer<typeof ReportedFindingSchema>;

/** a planning or criteria review's place in its loop */
const ReviewLoopPositionSchema = z.strictObject({
  kind: z.enum(["design", "spec", "task-list", "amendment", "criteria"]),
  loop: LoopNumberSchema.optional(),
  pass: LoopNumberSchema,
  round: LoopNumberSchema.optional(),
  passLimit: LoopNumberSchema,
});
export type ReviewLoopPosition = z.infer<typeof ReviewLoopPositionSchema>;

/** a code review with no recorded result for `arc review respond` to answer, by what ran it */
const StandaloneCodeReviewSchema = z.strictObject({
  kind: z.literal("code"),
  run: z.enum(["author-self-review", "author-run", "unknown-runner", "separation-failure", "replaced-report"]),
});

const ReviewReportFieldsSchema = z.strictObject({
  schemaVersion: z.literal(1),
  review: z.discriminatedUnion("kind", [ReviewLoopPositionSchema, StandaloneCodeReviewSchema]),
  findings: z.array(ReportedFindingSchema).min(1, "a look that found nothing needs no report: instead, tell the approver in one line its "
    + "position, that it is clean, and each earlier look's critical and major count"),
  trend: z.strictObject({
    reading: TrendReadingSchema,
    rationale: ReportSentenceSchema,
    earlierLooks: z.array(z.strictObject({
      pass: LoopNumberSchema,
      counts: z.array(z.int().nonnegative().nullable()).min(1),
    })),
  }).optional(),
  recommendation: ReportSentenceSchema.optional(),
  decisions: z.array(ReportTextSchema).optional(),
  releases: z.array(ReportLineSchema).optional(),
  writeUps: ReviewWriteUpsSchema.optional(),
});
export type ReviewReportRequest = z.infer<typeof ReviewReportFieldsSchema>;

type Refuse = (path: PropertyKey[], message: string) => void;

function checkNit(field: "reportedNit" | "verifiedNit", severity: string | undefined, kind: ReviewReportRequest["review"]["kind"],
  refuse: (field: string, message: string) => void): void {
  if (kind !== "code") refuse(field, "only a code review grades a nit; remove it");
  else if (severity !== "minor") refuse(field, "only a minor finding can be a nit");
}

function checkJudgments(finding: Extract<ReportedFinding, { sourceVerification: "verified" }>, planning: boolean,
  refuse: (field: string, message: string) => void): void {
  const fix = finding.disposition === "fix";
  if (!fix && finding.tag !== undefined) refuse("tag", "only a fix takes a tag; remove it");
  if (fix && planning && finding.tag === undefined) refuse("tag", "a planning fix needs its tag: `local-correction` or `new-design`");
}

/** hold a criteria read's findings to the rules its own report applies */
export function refineCriteriaFindings(findings: readonly ReportedFinding[], refuse: Refuse): void {
  checkFindings({ review: { kind: "criteria" }, findings }, refuse);
}

function checkFindings({ review, findings }: { review: Pick<ReviewReportRequest["review"], "kind">; findings: readonly ReportedFinding[] },
  refuse: Refuse): void {
  const planning = review.kind !== "code" && review.kind !== "criteria";
  const seen = new Set<string>();
  for (const [index, finding] of findings.entries()) {
    const refuseField = (field: string, message: string): void => { refuse(["findings", index, field], message); };
    if (seen.has(finding.findingId)) refuseField("findingId", `'${finding.findingId}' is already used; give each finding its own ID`);
    seen.add(finding.findingId);
    if (finding.reportedNit === true) checkNit("reportedNit", finding.reportedSeverity, review.kind, refuseField);
    if (finding.sourceVerification === "not-supported") continue;
    if (finding.verifiedNit === true) checkNit("verifiedNit", finding.verifiedSeverity, review.kind, refuseField);
    checkJudgments(finding, planning, refuseField);
  }
}

/** whether a fix leaves the approver a next look to decide */
export function leavesNextLook(review: ReviewReportRequest["review"], findings: readonly ReportedFinding[]): review is ReviewLoopPosition {
  return review.kind !== "code" && findings.some(({ disposition }) => disposition === "fix");
}

function checkPosition({ review }: ReviewReportRequest, refuse: Refuse): void {
  if (review.kind === "criteria" && review.round !== undefined) refuse(["review", "round"], "criteria verification has no fix check; "
    + "remove the round, and give a later look as its own pass");
}

/** the looks before this one, as the pass each belongs to and how many it had, where the position settles it */
function earlierLooks({ kind, pass, round }: ReviewLoopPosition): { pass: number; looks: number | null }[] {
  const before = Array.from({ length: pass - 1 }, (_, index) => ({ pass: index + 1, looks: kind === "criteria" ? 1 : null }));
  return round === undefined ? before : [...before, { pass, looks: round }];
}

function checkTrend({ review, trend }: ReviewReportRequest, refuse: Refuse): void {
  const expected = review.kind === "code" ? [] : earlierLooks(review);
  if (expected.length === 0) {
    if (trend !== undefined) refuse(["trend"], "a first look and a standalone code report have no trend; remove it");
    return;
  }
  const matches = trend !== undefined && trend.earlierLooks.length === expected.length
    && expected.every(({ pass, looks }, index) => trend.earlierLooks[index]?.pass === pass
      && (looks === null || trend.earlierLooks[index].counts.length === looks));
  if (matches) return;
  const entries = expected.map(({ pass, looks }) => looks === null ? `pass ${pass} with a count for it and each fix check after it`
    : looks === 1 ? `pass ${pass} with 1 count` : `pass ${pass} with ${looks} counts, for it and each fix check before this round`);
  refuse(trend === undefined ? ["trend"] : ["trend", "earlierLooks"], "this look needs a trend whose `earlierLooks` give the critical "
    + `and major findings at each earlier look, in order: ${entries.join("; ")}. Count findings that share a cause once, and use `
    + "null for a count no note holds");
}

function checkRecommendation({ review, findings, recommendation }: ReviewReportRequest, refuse: Refuse): void {
  if (recommendation === undefined && leavesNextLook(review, findings)) refuse(["recommendation"], "a fix leaves the next look to decide; say which you recommend and why");
}

export const ReviewReportRequestSchema = ReviewReportFieldsSchema.superRefine((request, context) => {
  const refuse: Refuse = (path, message) => { context.addIssue({ code: "custom", path, message }); };
  // an empty set is refused above with what to do instead of a report, so nothing else about it needs correcting
  if (request.findings.length === 0) return;
  checkPosition(request, refuse);
  checkFindings(request, refuse);
  checkTrend(request, refuse);
  checkRecommendation(request, refuse);
});

/** the write-ups a request named, in place of a report or an ask */
export const ReviewWriteUpsPayloadSchema = z.strictObject({ writeUpText: z.string().trim().min(1) });

export const ReviewReportEnvelopeSchema = z.union([
  reviewCommandEnvelopeVariant("review-report", "rendered", "show-report", z.strictObject({
    showReportWhole: z.string().trim().min(1),
    dispositionReportText: z.string().trim().min(1),
    dispositionEvidenceText: z.string().trim().min(1),
  })),
  reviewCommandEnvelopeVariant("review-report", "write-ups-rendered", "none", ReviewWriteUpsPayloadSchema),
]);
export type ReviewReportEnvelope = z.infer<typeof ReviewReportEnvelopeSchema>;
