/** Stable local preparation errors shared by fresh and replay admission. */

export class LocalPrepareCommandError extends Error {
  readonly code = "corrupt-state" as const;

  constructor(message: string) {
    super(message);
    this.name = "LocalPrepareCommandError";
  }
}

/** a local preparation refusal the caller must act on, carrying what to do in its message */
export class LocalPrepareInputError extends Error {
  readonly code = "invalid-input" as const;

  constructor(message: string) {
    super(message);
    this.name = "LocalPrepareInputError";
  }
}
