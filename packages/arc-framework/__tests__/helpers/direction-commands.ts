/** what tests of the entry commands need around a direction document: one written in shorthand, its order read back the same way, and its items */
import { rowsInList } from "../../src/lib/inbox/listing.js";
import { resolveAnyList } from "../../src/lib/inbox/lists.js";
import type { InboxContext, InboxRow } from "../../src/lib/inbox/types.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { DIRECTION_CONFIG } from "../../src/lib/store/kinds/entry-configs.js";
import { splitEntryList } from "../../src/lib/store/concurrency/entries.js";
import type { ConformanceFixture } from "./store/fixture-contract.js";
import { seed } from "./store/suite-tools.js";

/** the name of the project's document in commands */
export const DIRECTION = "project-direction";
/** the name of a person's own document in commands */
export const PERSONAL_DIRECTION = "personal-direction";
/** both documents by name, each with the command that shows it, for the tests of what holds for either */
export const BOTH_DOCUMENTS = [[DIRECTION, "arc direction"], [PERSONAL_DIRECTION, "arc direction --personal"]] as const;
type Document = (typeof BOTH_DOCUMENTS)[number][0];
/** the line that says when the order was confirmed, as every seeded document has it */
export const CONFIRMED = "- _Order confirmed:_ `2026-01-15`";
/** the text above the first item of a seeded document */
export const TOP_TEXT = `# Direction: the project's order\n\nA note that somebody wrote.\n\n${CONFIRMED}`;

/** the ID of the item that a letter or a digit stands for */
export const idOf = (name: string): string => name.repeat(8);

/** one item as a seeded document holds it: a letter is an outcome, a digit an entry */
export function itemText(name: string, reason = `Reason ${name}`): string {
  return `${/[a-f]/u.test(name) ? "## Outcome" : "### Entry"} ${name}\n\n- _Id:_ \`${idOf(name)}\`\n- _Why here:_ ${reason}\n\nText of ${name}.`;
}

/** write a document from its order: `top 1 | a 2 3 | b | last 4` has entry 1 above every outcome, 2 and 3 under outcome a,
 * nothing under b, and 4 in the last list */
export function directionText(order: string): string {
  const blocks = order.split("|").flatMap(group => {
    const [head = "", ...entries] = group.trim().split(/\s+/u);
    return [...head === "" || head === "top" ? [] : [head === "last" ? "## No outcome" : itemText(head)], ...entries.map(name => itemText(name))];
  });
  return `${[TOP_TEXT, ...blocks].join("\n\n")}\n`;
}

/** read a document's order in the same shorthand. an item whose ID is no repeated digit goes by its title. */
export function orderIn(content: string): string {
  const groups: string[] = [];
  let last = false;
  for (const part of splitEntryList(content, DIRECTION_CONFIG).parts) {
    if (part.kind !== "entry") continue;
    const id = part.id ?? "", name = id === id.charAt(0).repeat(8) ? id.charAt(0) : part.bytes.split("\n")[0]?.replace(/^#+ /u, "") ?? "";
    if (part.item?.role === "outcome") groups.push(name);
    else if (part.item?.place === "above-outcomes") groups[0] = `${groups[0] ?? "top"} ${name}`;
    else if (part.item?.place === "last-list") { groups.push(last ? `${groups.pop() ?? ""} ${name}` : `last ${name}`); last = true; }
    else groups.push(`${groups.pop() ?? ""} ${name}`);
  }
  return groups.join(" | ");
}

/** store a direction document, the project's or that of the person who runs the commands */
export function seedDirection(h: { fixture: ConformanceFixture }, content: string, document: Document = DIRECTION): Promise<StoreRecord> {
  return seed(h.fixture, h.fixture.reference(document === DIRECTION ? "project-vector/direction" : "user-vector/direction"), content);
}

/** the document's text as it is stored now */
export async function directionNow({ context }: { context: InboxContext }, document: Document = DIRECTION): Promise<string> {
  const list = await resolveAnyList(document, context);
  if (list.status === "refused" || list.result.saved === null) throw new Error("No direction document is stored");
  return list.result.saved.content;
}

/** one item as the document holds it now */
export async function directionItem(context: InboxContext, name: string, document: Document = DIRECTION): Promise<InboxRow> {
  const list = await resolveAnyList(document, context);
  if (list.status === "refused") throw new Error(list.refusal.condition);
  const rows = rowsInList(list.result), id = name.length === 1 ? idOf(name) : name;
  const row = rows.status === "ok" ? rows.result.find(each => each.id === id) : undefined;
  if (row === undefined) throw new Error(`The document holds no ${id}`);
  return row;
}
