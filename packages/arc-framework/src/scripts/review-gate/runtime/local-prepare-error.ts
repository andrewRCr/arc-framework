/** Stable local preparation errors shared by fresh and replay admission. */
import { LocalPrepareEnvelopeSchema } from "../core/review-command-envelope.js";
import type { LaterReviewSource } from "../policy/review-source-eligibility.js";

export class LocalPrepareCommandError extends Error {
  readonly code = "corrupt-state" as const;

  constructor(message: string) {
    super(message);
    this.name = "LocalPrepareCommandError";
  }
}

/** give local preparation diagnostics the command's standard shape */
export function localPrepareDiagnostics(messages: readonly string[]) {
  return messages.map(message => ({ code: "local-prepare", message }));
}

/** return the recovery route when no local preparation can be admitted */
export function unavailableLocalPreparation(messages: readonly string[], laterRead?: LaterReviewSource) {
  return LocalPrepareEnvelopeSchema.parse({
    schemaVersion: 1, mode: "review-local-prepare", diagnostics: localPrepareDiagnostics(messages),
    state: "unavailable", nextAction: "operator-repair", payload: laterRead === undefined ? {} : { laterRead },
  });
}

/** a local preparation refusal the caller must act on, carrying what to do in its message */
export class LocalPrepareInputError extends Error {
  readonly code = "invalid-input" as const;

  constructor(message: string) {
    super(message);
    this.name = "LocalPrepareInputError";
  }
}
