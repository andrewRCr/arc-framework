/** What a local evaluator discloses, for tests that attest a complete result. */
import type {
  EvaluatorDisclosure,
  EvaluatorStatements,
} from "../../src/scripts/review-gate/core/evaluator-disclosure.js";

/** Five answered statements; the defaults are an evaluator that worked in the root and loaded nothing else. */
export function answeredStatements(overrides: Partial<EvaluatorStatements> = {}): Required<EvaluatorStatements> {
  return { sessionFiles: [], otherReviews: [], workedIn: ["review-root"], given: [], workedOnChange: false, ...overrides };
}

/** One evaluator's disclosure, independent unless the overrides say otherwise. */
export function evaluatorDisclosure(overrides: Partial<EvaluatorStatements> = {}): EvaluatorDisclosure {
  return { statements: answeredStatements(overrides) };
}
