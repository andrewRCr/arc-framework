/** what ARC can detect as wrong in an order, each with the command or the edit that puts it right */
import { DIRECTION_NAMES, directionCommand, nameCheckCommand, PROJECT_DIRECTION, type DirectionDocument } from "../inbox/direction-name.js";
import { formatConflictToken } from "../status/conflict-token.js";
import type { RecordReference } from "../store/identity.js";
import type { ParsedListEntry } from "../store/kinds/entry-list.js";
import type { UnsettledName } from "./names.js";
import type { Flag } from "./schema.js";

/** flag what is wrong with an outcome
 * @param item - the outcome, not in conflict
 * @param setting - how many entries stand beneath it, the date on the local calendar as YYYY-MM-DD, and which document
 *   holds it, the project's when that is left out
 */
export function flagOutcome(item: ParsedListEntry, { entries, today, document = "project" }: { readonly entries: number; readonly today: string; readonly document?: DirectionDocument }): Flag[] {
  const list = DIRECTION_NAMES[document], { fields: { By: by }, misplaced = [], version } = item, id = item.id ?? "<id>", found: Flag[] = [];
  if (misplaced.length > 0) found.push(flagItem("work-on-outcome", item, "Put the work in an entry beneath the outcome."));
  if (by !== undefined && by < today) found.push(flagItem("by-passed", item,
    `Give the outcome a new date: arc entry edit ${id} --in ${list} --expected-version ${version} --by <date>.`));
  if (entries === 0) found.push(flagItem("outcome-empty", item,
    `Decide whether the outcome is done. If it is, remove it: arc entry remove ${id} --from ${list} --expected-version ${version} --as done --reason <why>.`));
  return found;
}

/** flag what is wrong with an entry
 * @param item - the entry, not in conflict
 * @param setting - the names it gives that settle on no unit, whether it names units and all of them have shipped, and which
 *   document holds it, the project's when that is left out
 */
export function flagEntry(item: ParsedListEntry, { unsettled, shipped, document = "project" }: { readonly unsettled: ReadonlyMap<string, UnsettledName>; readonly shipped: boolean; readonly document?: DirectionDocument }): Flag[] {
  const names = [...unsettled].map(([name, reason]): Flag => {
    const check = nameCheckCommand(document, name);
    return { code: `name-${reason}`, about: { kind: "name", name }, remedy: { text: `See what the records show about the name: ${check}.`, argv: check.split(" ") } };
  });
  const fields = [...new Set((item.misplaced ?? []).map(({ field }) => field))]
    .map(field => flagItem("outcome-field-on-entry", item, `Put \`${field}\` on an outcome. It does nothing on an entry.`));
  return [...shipped ? [flagItem("all-shipped", item, "Remove every entry whose work has all shipped: arc direction tidy.", ["arc", "direction", "tidy"])] : [],
    ...names, ...fields];
}

/** flag an item in conflict, which is settled in the document's file as an entry of any other list is
 * @param item - the outcome or the entry
 * @param conflicts - the records of its open conflicts, at least one
 */
export function flagConflict({ id }: ParsedListEntry, conflicts: readonly RecordReference[]): Flag {
  return flagClash({ kind: "item", id: id ?? null }, conflicts, resolve => "to the text you want and delete the conflict markers, then run arc save and arc sync. "
    + `If the file shows a notice instead of markers, run ${resolve} in place of arc save.`);
}

/** flag a document whose open conflicts are about no item that it shows
 * @param conflicts - the records of those conflicts, at least one
 */
export function flagDocumentConflict(conflicts: readonly RecordReference[]): Flag {
  return flagClash({ kind: "order" }, conflicts, resolve => `to the result you want, then run ${resolve} and arc sync.`);
}

/** flag a conflict with the commands that show its versions, and what to do in the document's file to settle it */
function flagClash(about: Flag["about"], conflicts: readonly RecordReference[], settle: (resolve: string) => string): Flag {
  const tokens = conflicts.map(formatConflictToken), each = (command: string): string => tokens.map(token => `${command} ${token}`).join("; ");
  return { code: "conflict", about, remedy: { text: `View both versions: ${each("arc status --conflicts")}. Edit the document's file ${settle(each("arc save --resolve"))}`,
    argv: ["arc", "status", "--conflicts", ...tokens.slice(0, 1)] } };
}

/** flag a unit that is running in no entry of the project's order */
export function flagUnnamedUnit(name: string): Flag {
  return { code: "unit-in-no-entry", about: { kind: "unit", name }, remedy: { text: `Add an entry that names the unit: arc route --to ${PROJECT_DIRECTION}.` } };
}

/** flag an order that a merge left for a person to confirm
 * @param document - which document it is, the project's when that is left out
 */
export function flagUnconfirmed(document: DirectionDocument = "project"): Flag {
  return { code: "order-unconfirmed", about: { kind: "order" },
    remedy: { text: `Read the order with ${directionCommand(document)}, then confirm it: ${directionCommand(document, "arc direction confirm")} --expected-version <version>.` } };
}

function flagItem(code: Flag["code"], { id }: ParsedListEntry, text: string, argv?: string[]): Flag {
  return { code, about: { kind: "item", id: id ?? null }, remedy: { text, ...argv === undefined ? {} : { argv } } };
}

/** say what a flag found wrong, in the sentence that stands before its remedy */
export function describeFlag({ code, about }: Flag): string {
  const name = "name" in about ? `\`${about.name}\`` : "";
  switch (code) {
    case "all-shipped": return "All of its work has shipped.";
    case "name-unmatched": return `${name} fits no design unit.`;
    case "name-ambiguous": return `More than one open design unit has the name ${name}.`;
    case "name-unreadable": return `The record of design unit ${name} cannot be read.`;
    case "work-on-outcome": return "It names work, which does nothing on an outcome.";
    case "outcome-field-on-entry": return "It has a field that belongs to an outcome.";
    case "by-passed": return "Its date has passed.";
    case "outcome-empty": return "No entry stands beneath it.";
    case "unit-in-no-entry": return `${name} is running and no entry names it.`;
    case "order-unconfirmed": return "Nobody has confirmed the order since a merge changed it.";
    case "conflict": return about.kind === "order" ? "The document has a conflict that belongs to no item shown here." : "Two versions of it clash.";
  }
}
