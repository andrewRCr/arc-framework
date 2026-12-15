/** What a local evaluator discloses, for tests that attest a complete result. */
import type {
  CompleteEvaluatorStatements,
  EvaluatorDisclosure,
  EvaluatorStatements,
  RecordedEvaluatorDisclosure,
} from "../../src/scripts/review-gate/core/evaluator-disclosure.js";

const ANSWERED: CompleteEvaluatorStatements =
  { sessionFiles: [], otherReviews: [], workedIn: ["review-root"], given: [], workedOnChange: false };

/** Five answered statements; the defaults are an evaluator that worked in the root and loaded nothing else. */
export function answeredStatements(overrides: Partial<EvaluatorStatements> = {}): Required<EvaluatorStatements> {
  return { ...ANSWERED, ...overrides };
}

/** One evaluator's disclosure, independent unless the overrides say otherwise. */
export function evaluatorDisclosure(overrides: Partial<EvaluatorStatements> = {}): EvaluatorDisclosure {
  return { statements: answeredStatements(overrides) };
}

/** A chunked review's aggregate: one chunk's report handed to it, listed with that chunk's own disclosure. */
export function chunkedEvaluatorDisclosure(): EvaluatorDisclosure {
  return {
    statements: answeredStatements({ otherReviews: [{ name: "chunk-1 report", origins: ["assigned"], samePassRunId: "chunk-1" }] }),
    contributors: [{ reviewRunId: "chunk-1", statements: answeredStatements() }],
  };
}

/** The independent disclosure a review prepared with this scope returns. */
export function evaluatorDisclosureFor(scopeMode: "whole-target" | "chunked"): EvaluatorDisclosure {
  return scopeMode === "chunked" ? chunkedEvaluatorDisclosure() : evaluatorDisclosure();
}

/** An independent run's disclosure as its receipt keeps it. */
export function recordedDisclosure(overrides: Partial<CompleteEvaluatorStatements> = {}): RecordedEvaluatorDisclosure {
  return { statements: { ...ANSWERED, ...overrides }, label: "independent" };
}

/** A separation failure as its receipt keeps it, with the acceptance that let it count. */
export function acceptedDisclosure(
  acceptance: Partial<NonNullable<RecordedEvaluatorDisclosure["acceptance"]>> = {},
): RecordedEvaluatorDisclosure {
  return {
    statements: { ...ANSWERED, given: [{ kind: "preferred-fixes", note: "Keep the retry loop." }] },
    label: "separation-failure",
    acceptance: { acceptedBy: "owner-1", acceptedAt: "2026-12-10T18:00:00Z", resultDigest: `sha256:${"a".repeat(64)}`,
      ...acceptance },
  };
}
