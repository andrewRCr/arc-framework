/** Stable error envelopes shared by review command transports. */
import { RemedySchema } from "../lib/store/refusal.js";
import { ZodError, type ZodType } from "zod";
import { nativeRefusalReport } from "../lib/store/native-refusal.js";
import { FrontlineReviewWorkError } from "../lib/store/kinds/review/stored-frontline.js";
import { ReduceCommandError } from "../scripts/review-gate/runtime/reduce-command.js";
import { reviewFailureRequestRemedy, reviewFailureSpineRemedy, reviewRequestRetryArgv } from "../scripts/review-gate/runtime/project-identity-remedy.js";
import { LocalTargetDerivationError, type LocalTargetInvalidReason } from "../scripts/review-gate/hosts/local/repository-target.js";
import { LocalReviewResultReaderError } from "../scripts/review-gate/hosts/local/review-result-reader.js";
import { HostedReviewAdmissionError } from "../scripts/review-gate/runtime/review-policy-remedy.js";
import { ReviewRunRefusalError } from "../scripts/review-gate/runtime/review-act.js";
import { ReviewDriverAdmissionError } from "../scripts/review-gate/policy/review-execution-admission.js";
import { ReviewCommandModeSchema, type ReviewCommandMode, type ReviewCommandErrorCode } from "../scripts/review-gate/core/review-command-envelope.js";
import type { MergeLockCommandMode } from "../scripts/review-gate/merge-lock-command-envelope.js";
import { SpineRemedySchema, type SpineRemedy } from "../scripts/integration/spine-refusal.js";
export type ReviewHandlerErrorPhase = "request" | "execution" | "output";
export type ReviewFamilyMode = ReviewCommandMode | MergeLockCommandMode;
const DURABLE_CORRUPTION_CODES = new Set([
  "invalid-receipt-reference",
  "malformed-ledger",
  "malformed-operation-state",
  "operation-id-mismatch",
  "repository-mismatch",
]);

/** what a refused request needs, for the commands whose request a session writes by hand */
const REQUEST_HELP: Partial<Record<ReviewFamilyMode, string>> = {
  "review-adversarial-record": "Expected an approved adversarial record request; inspect arc review adversarial record --schema.",
  "review-report": "If there is a report to make, correct the named fields and run arc review report again; "
    + "arc review report --schema prints the whole request.",
};

function errorCode(error: unknown): string | null {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && typeof error.code === "string"
    ? error.code
    : null;
}

function reviewErrorCode(mode: ReviewFamilyMode, error: unknown): string | null {
  // Reduction reads the operation it names, so the shared error is its saved state; every other command was asked to act
  // on review work this version cannot carry.
  if (error instanceof FrontlineReviewWorkError) return mode === "review-reduce" ? "corrupt-state" : "invalid-input";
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
    case "invalid-base":
    case "merge-base-unavailable":
    case "no-merge-base":
    case "unavailable-base-tip":
    case "unresolved-base":
      return "base-resolved" as const;
  }
}

function reviewBreakOut(error: unknown) {
  const { breakOut } = error instanceof HostedReviewAdmissionError ? error.admission : error instanceof ReviewDriverAdmissionError ? error : {};
  return breakOut === undefined ? {} : { breakOut };
}

function reviewCommandDiagnostics(error: unknown, message: string) {
  if (error instanceof ReviewRunRefusalError) return error.diagnostics;
  if (error instanceof ReviewDriverAdmissionError) return error.diagnostics;
  if (error instanceof HostedReviewAdmissionError) return error.admission.diagnostics;
  if (error instanceof LocalTargetDerivationError) {
    return [{ code: "repository-precondition" as const, message, precondition: repositoryPrecondition(error.reason) }];
  }
  return [];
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
    // a request remedy that names what the caller adds is that refusal's own continuation
    remedy: fallback !== undefined && "supply" in fallback ? fallback
      : reviewFailureSpineRemedy(report.condition, report.remedy, fallback?.argv ?? ["arc", "review", "--help"], fallback?.stdin) });
}

/** The shared frontline remedy as stated, with the request a retry reading stdin needs. */
export function frontlineRetryRemedy(invariant: string, text: string, argv: readonly string[], request: unknown): SpineRemedy {
  return SpineRemedySchema.parse({ invariant, text, argv: [...argv],
    ...(argv.at(-1) === "-" && request !== undefined ? { stdin: request } : {}) });
}

/** Project one failure through the error schema owned by its command family. */
export function reviewCommandError(
  mode: ReviewFamilyMode,
  error: unknown,
  phase: ReviewHandlerErrorPhase,
  errorSchema: ZodType,
  remedyFor?: (code: ReviewCommandErrorCode) => SpineRemedy,
  submittedRequest?: unknown,
) {
  const detail = error instanceof Error ? error.message : String(error);
  const help = phase === "request" ? REQUEST_HELP[mode] : undefined;
  const message = help === undefined ? detail : `${detail} ${help}`;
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
    ...reviewBreakOut(error),
    ...(frontlineRemedy === undefined ? (remedy === undefined ? {} : { remedy }) : {
      remedy: frontlineRetryRemedy(message, frontlineRemedy.text,
        (commandMode.success ? reviewRequestRetryArgv(commandMode.data) : undefined) ?? remedy?.argv ?? ["arc", "review", "--help"],
        submittedRequest ?? remedy?.stdin),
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
        ? stableCode
        : stableCode !== null && DURABLE_CORRUPTION_CODES.has(stableCode)
          ? "corrupt-state"
          : "unexpected-failure";
}
