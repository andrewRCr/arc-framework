/** Stable error envelopes shared by review command transports. */
import { RemedySchema } from "../lib/store/refusal.js";
import { ZodError, type ZodType } from "zod";
import { nativeRefusalReport } from "../lib/store/native-refusal.js";
import { FrontlineReviewWorkError } from "../lib/store/kinds/review/stored-frontline.js";
import { ReduceCommandError } from "../scripts/review-gate/runtime/reduce-command.js";
import { reviewFailureRequestRemedy, reviewFailureSpineRemedy, reviewRequestRetryArgv } from "../scripts/review-gate/runtime/project-identity-remedy.js";
import { LocalTargetDerivationError, type LocalTargetInvalidReason } from "../scripts/review-gate/hosts/local/repository-target.js";
import { LocalReviewResultReaderError } from "../scripts/review-gate/hosts/local/review-result-reader.js";
import { FrontlineAdmissionError } from "../scripts/review-gate/core/frontline-admission-error.js";
import { HostedReviewAdmissionError } from "../scripts/review-gate/runtime/review-policy-remedy.js";
import { ReviewDriverAdmissionError } from "../scripts/review-gate/policy/review-execution-admission.js";
import { ReviewCommandModeSchema, type ReviewCommandMode, type ReviewCommandErrorCode } from "../scripts/review-gate/core/review-command-envelope.js";
import type { MergeLockCommandMode } from "../scripts/review-gate/merge-lock-command-envelope.js";
import type { SpineRemedy } from "../scripts/integration/spine-refusal.js";
export type ReviewHandlerErrorPhase = "request" | "execution" | "output";
export type ReviewFamilyMode = ReviewCommandMode | MergeLockCommandMode;
const DURABLE_CORRUPTION_CODES = new Set([
  "invalid-receipt-reference",
  "malformed-frontline-outcome",
  "malformed-ledger",
  "malformed-operation-state",
  "operation-id-mismatch",
  "repository-mismatch",
]);

function errorCode(error: unknown): string | null {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && typeof error.code === "string"
    ? error.code
    : null;
}

function reviewErrorCode(mode: ReviewFamilyMode, error: unknown): string | null {
  if (error instanceof FrontlineReviewWorkError) {
    if (mode === "review-respond" || mode === "review-resolve") return "invalid-input";
    if (mode === "review-reduce") return "corrupt-state";
  }
  return mode === "review-resolve" && error instanceof LocalReviewResultReaderError
    && error.code === "missing-producer"
    ? "invalid-input"
    : errorCode(error);
}

function repositoryPrecondition(reason: LocalTargetInvalidReason) {
  switch (reason) {
    case "unborn-repository":
      return "repository-born" as const;
    case "dirty-worktree":
      return "clean-worktree" as const;
    case "non-commit-head":
      return "commit-head" as const;
    case "ambiguous-merge-base":
    case "diff-base-mismatch":
    case "invalid-base":
    case "no-merge-base":
    case "unresolved-base":
      return "base-resolved" as const;
  }
}

function reviewCommandDiagnostics(error: unknown, message: string) {
  if (error instanceof ReviewDriverAdmissionError) return error.diagnostics;
  if (error instanceof HostedReviewAdmissionError) return error.admission.diagnostics;
  if (error instanceof LocalTargetDerivationError) {
    return [{ code: "repository-precondition" as const, message, precondition: repositoryPrecondition(error.reason) }];
  }
  return error instanceof FrontlineAdmissionError
    ? [{ code: `frontline-admission-${error.reason}`, message }]
    : [];
}

// A native typed refusal reports under its own code with its remedy, an off-branch store's refusal also carrying
// itself whole; an in-repo store's refusal keeps today's code and message.
function reviewNativeRefusalError(mode: ReviewFamilyMode, error: unknown, errorSchema: ZodType,
  remedyFor?: (code: ReviewCommandErrorCode) => SpineRemedy): unknown {
  const report = nativeRefusalReport(error);
  const parsed = ReviewCommandModeSchema.safeParse(mode);
  if (report === null || !parsed.success) return undefined;
  const fallback = remedyFor?.(report.code) ?? reviewFailureRequestRemedy(parsed.data, error);
  return errorSchema.parse({ schemaVersion: 1, mode, diagnostics: [], error: { code: report.code, message: report.message },
    ...(report.refusal === undefined ? {} : { refusal: report.refusal }),
    remedy: reviewFailureSpineRemedy(report.condition, report.remedy, fallback?.argv ?? ["arc", "review", "--help"],
      fallback?.stdin) });
}

/** Project one failure through the error schema owned by its command family. */
export function reviewCommandError(
  mode: ReviewFamilyMode,
  error: unknown,
  phase: ReviewHandlerErrorPhase,
  errorSchema: ZodType,
  remedyFor?: (code: ReviewCommandErrorCode) => SpineRemedy,
) {
  const detail = error instanceof Error ? error.message : String(error);
  const message = mode === "review-adversarial-record" && phase === "request"
    ? `${detail} Expected an approved adversarial record request; inspect arc review adversarial record --schema.` : detail;
  if (mode === "review-adversarial-record" && errorCode(error) === "unsupported") {
    const remedy = typeof error === "object" && error !== null && "remedy" in error ? error.remedy : undefined;
    return errorSchema.parse({ schemaVersion: 1, mode, diagnostics: [], error: { code: "unsupported", message },
      remedy: RemedySchema.parse(remedy) });
  }
  const nativeRefusal = reviewNativeRefusalError(mode, error, errorSchema, remedyFor);
  if (nativeRefusal !== undefined) return nativeRefusal;
  const code = reviewFailureCode(mode, error, phase);
  const diagnostics = reviewCommandDiagnostics(error, message);
  const remedy = remedyFor?.(code);
  const frontlineRemedy = error instanceof FrontlineReviewWorkError || error instanceof ReduceCommandError
    ? error.remedy : undefined;
  const commandMode = ReviewCommandModeSchema.safeParse(mode);
  return errorSchema.parse({
    schemaVersion: 1,
    mode,
    diagnostics,
    error: { code, message },
    ...(frontlineRemedy === undefined ? (remedy === undefined ? {} : { remedy }) : {
      remedy: { invariant: message, text: frontlineRemedy.text,
        argv: (commandMode.success ? reviewRequestRetryArgv(commandMode.data) : undefined) ?? remedy?.argv ?? ["arc", "review", "--help"] },
    }),
  });
}

function reviewFailureCode(mode: ReviewFamilyMode, error: unknown, phase: ReviewHandlerErrorPhase): ReviewCommandErrorCode {
  const stableCode = reviewErrorCode(mode, error);
  return error instanceof LocalTargetDerivationError
    ? "invalid-input"
    : phase === "request" && (error instanceof ZodError || error instanceof SyntaxError)
      ? "invalid-input"
      : stableCode === "invalid-input" || stableCode === "corrupt-state"
        || stableCode === "uncertain-provider-execution"
        ? stableCode
        : stableCode !== null && DURABLE_CORRUPTION_CODES.has(stableCode)
          ? "corrupt-state"
          : "unexpected-failure";
}
