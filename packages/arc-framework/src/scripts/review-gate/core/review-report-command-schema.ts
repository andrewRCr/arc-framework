/** a finding set's judgments as a session supplies them, and the report text returned for it */
import { z } from "zod";
import { DispositionCauseSchema, DispositionTitleSchema } from "./disposition-records.js";
import { ReviewFindingIdentitySchema } from "./finding-records.js";
import { reviewCommandEnvelopeVariant } from "./review-command-envelope-base.js";
import { FindingDispositionSchema, ReviewSeveritySchema } from "./review-primitives.js";
import { ReviewFixTagSchema, ReviewTriggerClassSchema, RubricAnchorSchema, TrendReadingSchema } from "./review-report-inputs.js";

/** whether text leaves the report's own structure alone; a closed code fence may hold anything */
function keepsReportShape(value: string): boolean {
  const prose = value.replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n(?:[^\n]*\n)*? {0,3}\1[ \t]*$/gmu, "");
  return !/^ {0,3}(?:#{1,6}(?:[ \t]|$)|(?:[-*_][ \t]*){3,}$|[-=]+[ \t]*$|`{3}|~{3})/mu.test(prose);
}

const oneLine = (value: string): boolean => !/[\r\n]/u.test(value);
const ONE_LINE = "keep this to one line";

/** Markdown the report shows as written */
const ReportTextSchema = z.string().trim().min(1).refine(keepsReportShape,
  "leave out headings, divider lines and unclosed code fences, which would read as the report's own structure");
const ReportLineSchema = z.string().trim().min(1).refine(oneLine, ONE_LINE);
const PositiveIntSchema = z.int().positive();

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
  openQuestions: z.array(ReportTextSchema),
  fails: RubricAnchorSchema.refine(oneLine, ONE_LINE),
};

const ReportedFindingSchema = z.discriminatedUnion("sourceVerification", [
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
  loop: PositiveIntSchema.optional(),
  pass: PositiveIntSchema,
  round: PositiveIntSchema.optional(),
  passLimit: PositiveIntSchema,
  stopReason: ReportLineSchema.optional(),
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
  findings: z.array(ReportedFindingSchema).min(1),
  trend: z.strictObject({
    reading: TrendReadingSchema,
    rationale: ReportTextSchema,
    earlierLooks: z.array(z.strictObject({
      pass: PositiveIntSchema,
      counts: z.array(z.int().nonnegative().nullable()).min(1),
    })),
  }).optional(),
  recommendation: ReportTextSchema.optional(),
  decisions: z.array(ReportTextSchema).optional(),
  releases: z.array(ReportLineSchema).optional(),
});
export type ReviewReportRequest = z.infer<typeof ReviewReportFieldsSchema>;

type Refuse = (path: PropertyKey[], message: string) => void;

const NIT_HELP = "only a minor finding can be a nit";

function checkJudgments(finding: Extract<ReportedFinding, { sourceVerification: "verified" }>, planning: boolean,
  refuse: (field: string, message: string) => void): void {
  if (finding.verifiedNit === true && finding.verifiedSeverity !== "minor") refuse("verifiedNit", NIT_HELP);
  const fix = finding.disposition === "fix";
  if (!fix && finding.tag !== undefined) refuse("tag", "only a fix takes a tag; remove it");
  if (fix && planning && finding.tag === undefined) refuse("tag", "a planning fix needs its tag: `local-correction` or `new-design`");
}

function checkFindings({ review, findings }: ReviewReportRequest, refuse: Refuse): void {
  const planning = review.kind !== "code" && review.kind !== "criteria";
  const seen = new Set<string>();
  for (const [index, finding] of findings.entries()) {
    const refuseField = (field: string, message: string): void => { refuse(["findings", index, field], message); };
    if (seen.has(finding.findingId)) refuseField("findingId", `'${finding.findingId}' is already used; give each finding its own ID`);
    seen.add(finding.findingId);
    if (finding.reportedNit === true && finding.reportedSeverity !== "minor") refuseField("reportedNit", NIT_HELP);
    if (finding.sourceVerification === "verified") checkJudgments(finding, planning, refuseField);
  }
}

/** the looks before this one, as the pass each belongs to and how many it had */
function earlierLooks({ pass, round }: ReviewLoopPosition): { pass: number; looks: number | null }[] {
  const before = Array.from({ length: pass - 1 }, (_, index) => ({ pass: index + 1, looks: null }));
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
    : `pass ${pass} with ${looks} count${looks === 1 ? "" : "s"}, for it and each fix check before this round`);
  refuse(trend === undefined ? ["trend"] : ["trend", "earlierLooks"], "this look needs a trend whose `earlierLooks` give the critical "
    + `and major findings at each earlier look, in order: ${entries.join("; ")}. Count findings that share a cause once, and use `
    + "null for a count no note holds");
}

function checkRecommendation({ review, findings, recommendation }: ReviewReportRequest, refuse: Refuse): void {
  if (review.kind === "code" || recommendation !== undefined || findings.every(({ disposition }) => disposition !== "fix")) return;
  refuse(["recommendation"], "a fix leaves the next look to decide; say which you recommend and why");
}

export const ReviewReportRequestSchema = ReviewReportFieldsSchema.superRefine((request, context) => {
  const refuse: Refuse = (path, message) => { context.addIssue({ code: "custom", path, message }); };
  checkFindings(request, refuse);
  checkTrend(request, refuse);
  checkRecommendation(request, refuse);
});

export const ReviewReportEnvelopeSchema = reviewCommandEnvelopeVariant("review-report", "rendered", "show-report", z.strictObject({
  showReportWhole: z.string().trim().min(1),
  dispositionReportText: z.string().trim().min(1),
  dispositionEvidenceText: z.string().trim().min(1),
}));
export type ReviewReportEnvelope = z.infer<typeof ReviewReportEnvelopeSchema>;
