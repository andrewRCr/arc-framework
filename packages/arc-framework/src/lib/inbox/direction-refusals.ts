/** what a command that does not take a direction document answers when a request names one: what to use in its place */
import { describeDocument, documentNamed, namesDirection, readingCommand } from "./direction-name.js";
import { ENTRY_CONFIGS } from "../store/kinds/entry-configs.js";
import type { LeftVerdict } from "./left-entry.js";
import { failure } from "./refusals.js";

/** an entry as a request names it, which can lack what a complete one would have */
interface AskedEntry { readonly id?: string; readonly expectedVersion?: string }

/** refuse to list a direction document as an inbox
 * @param list - the list as the request names it
 * @returns the refusal, or null for any other list
 */
export function refuseDirectionListing(list: string): LeftVerdict | null {
  return !namesDirection(list) ? null : failure("unsupported", `${list} is ${describeDocument(documentNamed(list))}, and no inbox.`,
    `Read it with \`${readingCommand(list)}\`, which shows each item's ID and version.`);
}

/** refuse to put several items in the place of one
 * @param split - the item, and the list as the request names it
 * @returns the refusal, or null for an entry of any other list
 */
export function refuseDirectionSplit({ list, id = "<id>", expectedVersion = "<version>" }: AskedEntry & { readonly list: string }): LeftVerdict | null {
  return !namesDirection(list) ? null : failure("unsupported", `An item of ${list} cannot be split.`,
    `Give it the text of its first part with \`arc entry edit ${id} --in ${list} --expected-version ${expectedVersion} --text <file>\`. Then add each other part on standard input, in order, with \`arc route --to ${list} --after <previous-id>\`. Use ${id} for the first insertion and the ID printed by the preceding insertion for each one after that.`);
}

/** refuse a move into a direction document, out of it, from one to the other, or from one place in it to another
 * @param move - the entry, and both lists as the request names them
 * @returns the refusal, or null for a move between other lists
 */
export function refuseDirectionMove({ from = "<list>", to, section, id = "<id>", expectedVersion = "<version>" }: AskedEntry & { readonly from?: string; readonly to: string; readonly section?: string }): LeftVerdict | null {
  if (!namesDirection(from) && !namesDirection(to)) return null;
  const remove = `\`arc entry remove ${id} --from ${from} --expected-version ${expectedVersion} --as folded --reason <text>\``;
  const insert = to === "personal" ? personalInsertion(section) : `\`arc route --to ${to}\``;
  if (from !== to && namesDirection(from)) return failure("unsupported", `\`arc route\` cannot move an item ${namesDirection(to) ? `from ${from} to ${to}` : `out of ${from}`}.`,
    `Add it to ${namesDirection(to) ? to : "the other list"} as an entry of its own, with ${insert} and its text on standard input. Once the add succeeds, take the item out with ${remove}.`);
  if (!namesDirection(from)) return failure("unsupported", `\`arc route\` cannot move an entry into ${to}.`,
    `Add an item of its own there, with \`arc route --to ${to}\` and its text on standard input. If nothing of the entry is left to do where it is, remove it with ${remove}.`);
  return failure("unsupported", `\`arc route\` cannot move an item within ${to}.`,
    `Move it with \`arc entry edit ${id} --in ${to} --expected-version ${expectedVersion} --before <id>\`. In place of --before it takes --after <id>, or --under with an outcome's ID or none.`);
}

/** name a section usable by the personal inbox's insertion form */
function personalInsertion(section: string | undefined): string {
  const sections: readonly string[] = ENTRY_CONFIGS["personal/inbox"].sections;
  return section !== undefined && sections.includes(section)
    ? `\`arc route --to personal --section ${JSON.stringify(section)}\``
    : `\`arc route --to personal --section <section>\` (choose a destination section: ${sections.join(" or ")})`;
}
