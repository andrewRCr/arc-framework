/** What a local review's evaluator discloses having loaded, and the one label its answers give. */

import { z } from "zod";

import { CanonicalDigestSchema } from "../../../lib/kernel/schema/vocabulary.js";

const IdentifierSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/u);
/** One line of the evaluator's own words, kept as written. */
const OneLineSchema = z.string().max(2048).refine((value) => value.trim() !== "" && !/[\r\n]/u.test(value), {
  message: "expected one non-empty line",
});

/** How a named file or report reached the evaluator. */
const DisclosedOriginSchema = z.enum(["found", "harness", "assigned", "caller"]);

const PERMITTED_GIVEN_KINDS = [
  "procedure-assigned",
  "method-text",
  "review-scope",
  "governing-documents",
  "partition-and-coverage",
  "fix-locations",
] as const;
const EXCLUDED_GIVEN_KINDS = [
  "author-conclusions",
  "preferred-fixes",
  "self-verification-claims",
  "suspected-weak-spots",
] as const;

/**
 * Every kind of input an evaluator can say it was given. Receipts store these, so the list is this contract's own and
 * not the rubric's: a rubric edit must not narrow what a stored receipt may hold.
 */
export const DISCLOSED_GIVEN_KINDS: readonly string[] = [...PERMITTED_GIVEN_KINDS, ...EXCLUDED_GIVEN_KINDS];

const DisclosedNameShape = {
  name: OneLineSchema,
  origins: z.array(DisclosedOriginSchema).min(1),
  note: OneLineSchema.optional(),
};

function validateCallerNote(
  entry: { origins: readonly z.infer<typeof DisclosedOriginSchema>[]; note?: string },
  context: z.RefinementCtx,
): void {
  if (entry.origins.includes("caller") === (entry.note !== undefined)) return;
  context.addIssue({
    code: "custom",
    message: "a name the caller directed the evaluator to carries one line saying what it read there, and no other does",
    path: ["note"],
  });
}

const DisclosedSessionFileSchema = z.strictObject(DisclosedNameShape).superRefine(validateCallerNote);
const DisclosedReviewSchema = z.strictObject({
  ...DisclosedNameShape,
  /** The writer's run, on a report of this pass only; an earlier pass's report never carries it. */
  samePassRunId: IdentifierSchema.optional(),
}).superRefine(validateCallerNote);
const DisclosedGivenSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.enum(PERMITTED_GIVEN_KINDS) }),
  z.strictObject({ kind: z.enum(EXCLUDED_GIVEN_KINDS), note: OneLineSchema }),
]);

const CompleteEvaluatorStatementsSchema = z.strictObject({
  /** Author-side session files it loaded, or that were loaded for it. */
  sessionFiles: z.array(DisclosedSessionFileSchema),
  /** Reports and records of other reviews it read. */
  otherReviews: z.array(DisclosedReviewSchema),
  /** Every checkout or directory it worked in; `review-root` names the root. */
  workedIn: z.array(OneLineSchema),
  /** What it was given beyond the printed instructions; empty means nothing. */
  given: z.array(DisclosedGivenSchema),
  /** Whether it worked on the change, or continues a conversation that did. */
  workedOnChange: z.boolean(),
});
/** Five answered statements. */
export type CompleteEvaluatorStatements = z.infer<typeof CompleteEvaluatorStatementsSchema>;

const CannotSaySchema = z.literal("cannot-say");
const answers = CompleteEvaluatorStatementsSchema.shape;
const EvaluatorStatementsSchema = z.strictObject({
  sessionFiles: z.union([answers.sessionFiles, CannotSaySchema]).optional(),
  otherReviews: z.union([answers.otherReviews, CannotSaySchema]).optional(),
  workedIn: z.union([answers.workedIn, CannotSaySchema]).optional(),
  given: z.union([answers.given, CannotSaySchema]).optional(),
  workedOnChange: z.union([answers.workedOnChange, CannotSaySchema]).optional(),
});
/** Statements as an evaluator returns them: any may be absent or answered `cannot-say`. */
export type EvaluatorStatements = z.infer<typeof EvaluatorStatementsSchema>;

/** The disclosure as an evaluator returns it, so a missing answer is a typed stop and not a malformed result. */
export const EvaluatorDisclosureSchema = z.strictObject({
  statements: EvaluatorStatementsSchema,
  contributors: z.array(z.strictObject({
    reviewRunId: IdentifierSchema,
    statements: EvaluatorStatementsSchema,
  })).optional(),
});
export type EvaluatorDisclosure = z.infer<typeof EvaluatorDisclosureSchema>;

/** A disclosure with every answer given, by the evaluator and by each contributor. */
export const CompleteEvaluatorDisclosureSchema = z.strictObject({
  statements: CompleteEvaluatorStatementsSchema,
  contributors: z.array(z.strictObject({
    reviewRunId: IdentifierSchema,
    statements: CompleteEvaluatorStatementsSchema,
  })).optional(),
});
export type CompleteEvaluatorDisclosure = z.infer<typeof CompleteEvaluatorDisclosureSchema>;

/** The Owner's word that one exact result counts although the caller's reasoning reached its evaluator. */
export const SeparationAcceptanceSchema = z.strictObject({
  acceptedBy: IdentifierSchema,
  acceptedAt: z.iso.datetime({ offset: true }),
  resultDigest: CanonicalDigestSchema,
});
export type SeparationAcceptance = z.infer<typeof SeparationAcceptanceSchema>;

/** A disclosure as its receipt keeps it. An author's run is never recorded, so it has no label here. */
export const RecordedEvaluatorDisclosureSchema = z.strictObject({
  ...CompleteEvaluatorDisclosureSchema.shape,
  label: z.enum(["independent", "separation-failure"]),
  acceptance: SeparationAcceptanceSchema.optional(),
}).superRefine((disclosure, context) => {
  if ((disclosure.label === "separation-failure") !== (disclosure.acceptance !== undefined)) {
    context.addIssue({
      code: "custom",
      message: "a recorded separation failure carries its acceptance, and an independent run carries none",
      path: ["acceptance"],
    });
  }
  const { statements, contributors } = disclosure;
  if (deriveEvaluatorLabel({ statements, ...(contributors === undefined ? {} : { contributors }) }) !== disclosure.label) {
    context.addIssue({
      code: "custom",
      message: "a recorded label is the one its statements and its contributors' statements give",
      path: ["label"],
    });
  }
});
export type RecordedEvaluatorDisclosure = z.infer<typeof RecordedEvaluatorDisclosureSchema>;

/** What one complete disclosure says about whose reasoning reached the review. */
export type EvaluatorLabel = "independent" | "separation-failure" | "author-run";

/**
 * Narrow a returned disclosure to one that can be labelled.
 *
 * @param disclosure - The disclosure as its evaluator returned it
 * @returns The same answers, or null when any statement of any account is absent or answered `cannot-say`
 */
export function completeEvaluatorDisclosure(disclosure: EvaluatorDisclosure): CompleteEvaluatorDisclosure | null {
  return CompleteEvaluatorDisclosureSchema.safeParse(disclosure).data ?? null;
}

/**
 * Derive the review's label, taking the worst across the evaluator and every contributor.
 *
 * @param disclosure - The disclosure as its evaluator returned it
 * @returns The label, or null when an answer is missing: the missing one may be the authorship answer
 */
export function deriveEvaluatorLabel(disclosure: EvaluatorDisclosure): EvaluatorLabel | null {
  const complete = completeEvaluatorDisclosure(disclosure);
  if (complete === null) return null;
  const accounts = [complete.statements, ...(complete.contributors ?? []).map(({ statements }) => statements)];
  if (accounts.some(({ workedOnChange }) => workedOnChange)) return "author-run";
  return accounts.some(carriesCallerReasoning) ? "separation-failure" : "independent";
}

function carriesCallerReasoning(statements: CompleteEvaluatorStatements): boolean {
  return statements.given.some((given) => "note" in given)
    || [...statements.sessionFiles, ...statements.otherReviews].some(({ origins }) => origins.includes("caller"));
}
