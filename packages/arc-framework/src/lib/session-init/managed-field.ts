/**
 * managed-field readers for USER-INBOX entries.
 *
 * a managed field renders as an italic key with a backtick-delimited value —
 * `` _Field:_ `value` `` — where the backticks are the machine signal that the
 * value is data the probe reads, not prose (a bare `_Field:_ value` is ignored).
 * these helpers read such a field off an entry's raw Markdown block; both the
 * inbox-state probe and the reminder sweep consume them, so the grammar lives
 * here once rather than in each.
 *
 * @module
 */

import { managedFieldValue } from "../store/kinds/entry-fields.js";
export { managedFieldValue } from "../store/kinds/entry-fields.js";

/** read whether a legacy managed flag is exactly true
 * @param raw - entry text
 * @param field - literal field name
 * @returns whether the flag is set
 */
export function managedFlagIsTrue(raw: string, field: string): boolean {
  return managedFieldValue(raw, field) === "true";
}
