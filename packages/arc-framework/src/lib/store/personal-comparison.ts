/** the personal publication question supported by a completed pull */

import type { UnansweredPersonalHold } from "./personal-report.js";
import type { PullResult } from "./sync.js";

const questions = new WeakMap<PullResult, UnansweredPersonalHold>();

/** attach the ephemeral question to the exact pull result that compared the publisher */
export function recordPersonalComparison(result: PullResult, held: UnansweredPersonalHold): void {
  questions.set(result, held);
}

/** retrieve the question supported by this pull */
export function comparedPersonalPublication(result: PullResult): UnansweredPersonalHold | undefined {
  return questions.get(result);
}
