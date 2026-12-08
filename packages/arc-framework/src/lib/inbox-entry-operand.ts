/** Resolve an inbox entry selector against the active storage backend. */

import { matchInboxEntryTitle } from "./store/kinds/entry-fields.js";

/** An argv selector for an exact inbox entry. */
export interface InboxEntryOperand {
  /** The selected backend requires qualified entry IDs. */
  stateOffBranch?: boolean;
  /** The selector passed by the caller. */
  literal?: string;
}

/**
 * Resolve a qualified ID on the ref store or a single-line title on the in-repo backend.
 * The in-repo backend also accepts managed headings and extracts their inner bold title.
 */
export function resolveInboxEntryOperand(operand: InboxEntryOperand): string {
  const { literal, stateOffBranch } = operand;
  if (stateOffBranch) {
    if (literal === undefined || !/^(personal|project):[0-9a-f]{8}$/u.test(literal)) {
      throw new Error("Use --from-inbox personal:<id> or project:<id>. Read arc inbox <list> for entry IDs.");
    }
    return literal;
  }
  if (literal === undefined) throw new Error("Provide an inbox entry with --from-inbox.");
  if (literal.includes("\0") || /[\r\n]/u.test(literal)) {
    throw new Error("The inbox entry title must be a single line without NUL bytes.");
  }
  const title = matchInboxEntryTitle(literal.trim()) ?? literal;
  if (title.trim() === "") throw new Error("The inbox entry title must not be empty.");
  return title;
}
