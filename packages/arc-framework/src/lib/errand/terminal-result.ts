/** Public result contract for Errand terminal operations. */

import { z } from "zod";
import type { EntryRefusal } from "../inbox/left-entry.js";
import { ErrandOfferSchema } from "../inbox/offer-reference.js";
import { QueueOfferProblemSchema } from "../inbox/offer.js";

import { SlugSchema } from "../kernel/index.js";
import {
  LocusAbsolutePathSchema,
  LocusChangeRequestV1Schema,
  LocusDigestSchema,
  LocusIdentityV1Schema,
  LocusOpaqueTextSchema,
  LocusTokenSchema,
  type LocusIdentityV1,
} from "../locus/schema/index.js";
import type { ErrandTerminalAuthority } from "./terminal-authority.js";
import { ErrandEntryRefusalSchema, ErrandErrorCodeSchema, ErrandRefusalReasonSchema, errandEntryRefusalFields } from "./result-common.js";

export const ErrandTerminalOperationSchema = z.enum(["errand-close", "errand-abandon", "errand-leave"]);
export const ErrandTerminalSubjectSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("errand"), slug: SlugSchema, claimId: LocusTokenSchema }),
  z.strictObject({ kind: z.literal("partial-errand"), slug: SlugSchema, claimId: z.null() }),
]);
export const ErrandTerminalGenerationSchema = z.union([
  z.string().regex(/^errand-v1\/[a-z0-9]+(?:-[a-z0-9]+)*\/[a-f0-9]{32}$/u),
  LocusDigestSchema,
]);

const common = {
  leftOut: z.array(QueueOfferProblemSchema).optional(),
  skipped: z.array(QueueOfferProblemSchema).optional(),
  operation: ErrandTerminalOperationSchema,
  recommendedPromptText: LocusOpaqueTextSchema,
};
const terminalRefusalReason = ErrandRefusalReasonSchema;

const nextOffer = ErrandOfferSchema.nullable();
const settlement = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("capture"),
    disposition: z.enum(["removed", "retained", "absent"]),
    originEntry: LocusOpaqueTextSchema.nullable(),
    originEntrySourceDigest: LocusDigestSchema.nullable().optional(),
  }),
  z.strictObject({
    kind: z.literal("identity-tail"),
    state: z.enum(["paused", "awaiting-merge"]),
    savedHead: z.string().regex(/^[a-f0-9]{40}$/u).nullable(),
    changeRequest: LocusChangeRequestV1Schema.nullable(),
    originEntry: LocusOpaqueTextSchema.nullable(),
    originEntrySourceDigest: LocusDigestSchema.nullable().optional(),
  }),
]);

const restorationField = { restorationCheckoutPath: LocusAbsolutePathSchema.nullable().optional() };
/** the queued entries that ended with an Errand because its description held them */
export const FinishedQueueEntriesSchema = z.array(z.strictObject({ inbox: z.enum(["personal", "project"]), id: z.string() }));
const finished = FinishedQueueEntriesSchema.optional();
const exactSuccess = {
  ...common,
  finished,
  subject: ErrandTerminalSubjectSchema,
  generation: ErrandTerminalGenerationSchema,
  checkoutPath: LocusAbsolutePathSchema.nullable(),
  parentCheckoutPath: LocusAbsolutePathSchema.nullable(),
  ...restorationField,
  settlement,
  nextOffer,
};

const terminalRefused = {
  outcome: z.literal("refused"),
  ...common,
  subject: ErrandTerminalSubjectSchema.nullable(),
  checkoutPath: LocusAbsolutePathSchema.nullable(),
  generation: ErrandTerminalGenerationSchema.nullable(),
};

export const ErrandTerminalResultSchema = z.union([
  z.strictObject({
    outcome: z.literal("applied"),
    ...exactSuccess,
  }),
  z.union([
    z.strictObject({ outcome: z.literal("idempotent"), ...exactSuccess }),
    z.strictObject({
      outcome: z.literal("idempotent"),
      ...common,
      finished,
      subject: z.null(),
      generation: z.null(),
      checkoutPath: z.null(),
      parentCheckoutPath: z.null(),
      ...restorationField,
      settlement,
      nextOffer,
    }),
  ]),
  z.strictObject({
    outcome: z.literal("confirmation-required"),
    ...common,
    subject: ErrandTerminalSubjectSchema,
    checkoutPath: LocusAbsolutePathSchema.nullable(),
    generation: ErrandTerminalGenerationSchema,
    destructiveEffect: LocusOpaqueTextSchema,
  }),
  z.strictObject({ ...terminalRefused, reason: terminalRefusalReason }),
  ErrandEntryRefusalSchema.extend(terminalRefused),
  z.strictObject({
    outcome: z.literal("error"),
    ...common,
    subject: ErrandTerminalSubjectSchema.nullable(),
    checkoutPath: LocusAbsolutePathSchema.nullable(),
    generation: ErrandTerminalGenerationSchema.nullable(),
    error: z.strictObject({ code: ErrandErrorCodeSchema, message: LocusOpaqueTextSchema }),
  }),
]);
export type ErrandTerminalResult = z.infer<typeof ErrandTerminalResultSchema>;

const terminalOperationOutcomeCommon = {
  operation: ErrandTerminalOperationSchema,
  recommendedPromptText: LocusOpaqueTextSchema,
};

const ordinaryTerminalOutcome = z.discriminatedUnion("outcome", [
  z.strictObject({
    outcome: z.enum(["applied", "idempotent"]),
    ...terminalOperationOutcomeCommon,
    identity: LocusIdentityV1Schema.nullable(),
    nextOffer,
  }),
  z.strictObject({
    outcome: z.literal("refused"),
    ...terminalOperationOutcomeCommon,
    reason: ErrandRefusalReasonSchema,
  }),
  z.strictObject({
    outcome: z.literal("error"),
    ...terminalOperationOutcomeCommon,
    error: z.strictObject({ code: ErrandErrorCodeSchema, message: LocusOpaqueTextSchema }),
  }),
]);

const TerminalOperationOutcomeSchema = z.union([
  ordinaryTerminalOutcome,
  ErrandEntryRefusalSchema.extend({ ...terminalOperationOutcomeCommon, outcome: z.literal("refused") }),
]);

/** expose the inbox evidence that prevented an Errand from ending */
export function createTerminalEntryRefusal(operation: "errand-close" | "errand-abandon", refusal: EntryRefusal): TerminalOperationOutcome {
  return createTerminalOperationOutcome({ operation, outcome: "refused", ...errandEntryRefusalFields(refusal) });
}

/** Private composition outcome consumed only while constructing the public terminal result. */
export type TerminalOperationOutcome = z.infer<typeof TerminalOperationOutcomeSchema>;

/** Validate an internal terminal composition outcome. */
export function createTerminalOperationOutcome(
  value: z.input<typeof TerminalOperationOutcomeSchema>,
): TerminalOperationOutcome {
  return TerminalOperationOutcomeSchema.parse(value);
}

/** Validate one complete terminal-operation result at its producer boundary. */
export function createErrandTerminalResult(
  value: z.input<typeof ErrandTerminalResultSchema>,
): ErrandTerminalResult {
  return ErrandTerminalResultSchema.parse(value);
}

export interface CompleteErrandTerminalResultOptions {
  readonly result: TerminalOperationOutcome;
  readonly authority: ErrandTerminalAuthority | null;
  readonly evidence: {
    readonly subject: z.input<typeof ErrandTerminalSubjectSchema>;
    readonly generation: string;
    readonly checkoutPath: string | null;
    readonly parentCheckoutPath: string | null;
    readonly settlement: z.input<typeof settlement>;
  } | null;
}

/** Complete one terminal result from its operation outcome and exact authority evidence. */
export function completeErrandTerminalResult(
  options: CompleteErrandTerminalResultOptions,
): ErrandTerminalResult {
  const operation = ErrandTerminalOperationSchema.parse(options.result.operation);
  const commonResult = { operation, recommendedPromptText: options.result.recommendedPromptText };
  if (options.result.outcome === "applied" || options.result.outcome === "idempotent") {
    const path = options.authority?.kind === "authorized" ? options.authority.restorationCheckoutPath : undefined;
    const restoration = {
      ...(path === undefined ? {} : { restorationCheckoutPath: path }),
      recommendedPromptText: path == null ? commonResult.recommendedPromptText
        : `${commonResult.recommendedPromptText} Continue from checkout '${path}'.`,
    };
    const offer = options.result.nextOffer;
    const nextOffer = offer !== null && path !== undefined && offer.parentCheckoutPath !== path
      ? { ...offer, parentCheckoutPath: null }
      : offer;
    if (options.evidence === null) {
      if (options.result.outcome === "applied") {
        return createErrandTerminalResult({
          outcome: "error",
          ...commonResult,
          subject: null,
          checkoutPath: null,
          generation: null,
          error: {
            code: terminalHandlerErrorCode(operation),
            message: "Applied terminal result has no exact subject generation.",
          },
        });
      }
      return createErrandTerminalResult({
        outcome: "idempotent",
        ...commonResult,
        subject: null,
        generation: null,
        checkoutPath: null,
        parentCheckoutPath: null,
        settlement: { kind: "capture", disposition: "absent", originEntry: null },
        ...restoration,
        nextOffer,
      });
    }
    if (options.result.identity !== null
      && !terminalEvidenceMatchesIdentity(options.evidence, options.result.identity)) {
      return createErrandTerminalResult({
        outcome: "error",
        ...commonResult,
        subject: null,
        checkoutPath: null,
        generation: null,
        error: {
          code: terminalHandlerErrorCode(operation),
          message: "Terminal result evidence does not match the runtime-consumed identity generation.",
        },
      });
    }
    return createErrandTerminalResult({
      outcome: options.result.outcome,
      ...commonResult,
      ...options.evidence,
      ...restoration,
      nextOffer,
    });
  }
  if (options.result.outcome === "refused") {
    return completeTerminalRefusal(options.result, options);
  }
  if (!("error" in options.result)) {
    throw new Error(`Unsupported terminal outcome: ${String(options.result.outcome)}`);
  }
  return createErrandTerminalResult({
    outcome: "error",
    ...commonResult,
    subject: options.evidence?.subject ?? null,
    checkoutPath: options.evidence?.checkoutPath ?? null,
    generation: options.evidence?.generation ?? null,
    error: options.result.error,
  });
}

function completeTerminalRefusal(result: Extract<TerminalOperationOutcome, { outcome: "refused" }>,
  { authority, evidence }: CompleteErrandTerminalResultOptions): ErrandTerminalResult {
  if (authority?.kind === "confirmation-required" && result.recommendedPromptText === authority.recommendedPromptText) {
    return createErrandTerminalResult({
      outcome: "confirmation-required",
      operation: result.operation,
      recommendedPromptText: result.recommendedPromptText,
      subject: authority.subject,
      checkoutPath: authority.checkoutPath,
      generation: authority.generation,
      destructiveEffect: authority.destructiveEffect,
    });
  }
  const basis = {
    subject: evidence?.subject ?? null,
    checkoutPath: evidence?.checkoutPath ?? null,
    generation: evidence?.generation ?? null,
  };
  if ("condition" in result) return createErrandTerminalResult({ ...result, ...basis });
  return createErrandTerminalResult({ ...result, ...basis,
    reason: authority?.kind === "refused" ? terminalRefusalReason.parse(authority.reason) : result.reason });
}

function terminalEvidenceMatchesIdentity(
  evidence: NonNullable<CompleteErrandTerminalResultOptions["evidence"]>,
  identity: LocusIdentityV1,
): boolean {
  if (identity.kind !== "errand" || identity.purpose !== "errand") return false;
  return evidence.subject.kind === "errand"
    && evidence.subject.slug === identity.key
    && evidence.subject.claimId === identity.claimId
    && evidence.generation === `errand-v1/${identity.key}/${identity.claimId}`;
}

function terminalHandlerErrorCode(
  operation: z.infer<typeof ErrandTerminalOperationSchema>,
): z.infer<typeof ErrandErrorCodeSchema> {
  switch (operation) {
    case "errand-close": return "locus.errand-close.handler";
    case "errand-abandon": return "locus.errand-abandon.handler";
    case "errand-leave": return "locus.errand-leave.handler";
  }
}
