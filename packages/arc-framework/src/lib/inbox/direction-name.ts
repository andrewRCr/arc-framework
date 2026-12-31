/** the direction documents as commands name them, and how a reader of any list sees that list again */
import type { EntryListKind } from "../store/kinds/entry-configs.js";

/** the name that selects each document in a command. a design unit of such a name is reached by its UID, as one named
 * `personal` or `project` is. */
export const DIRECTION_NAMES = { personal: "personal-direction", project: "project-direction" } as const;
/** which document: the person's own, or the project's */
export type DirectionDocument = keyof typeof DIRECTION_NAMES;
/** the name of a direction document in a command */
export type DirectionName = (typeof DIRECTION_NAMES)[DirectionDocument];
/** the name that selects the project's document */
export const PROJECT_DIRECTION = DIRECTION_NAMES.project;
/** the kind of each document's record */
export const DIRECTION_KINDS = { personal: "user-vector/direction", project: "project-vector/direction" } as const satisfies Record<DirectionDocument, EntryListKind>;
const TITLES = { personal: "your own direction document", project: "the project's direction document" } as const satisfies Record<DirectionDocument, string>;

/** the `arc direction` command that acts on a document
 * @param document - which one
 * @param command - the command as it stands for the project's
 */
export function directionCommand(document: DirectionDocument, command = "arc direction"): string {
  return document === "personal" ? `${command} --personal` : command;
}

/** the command that looks a name up in the records and shows the entries of a document that give it */
export function nameCheckCommand(document: DirectionDocument, name: string): string { return directionCommand(document, `arc direction check ${name}`); }

/** whether a list's name selects a direction document
 * @param selector - the name as a command or a result gives it
 */
export function namesDirection(selector: string): selector is DirectionName { return selector === DIRECTION_NAMES.personal || selector === DIRECTION_NAMES.project; }

/** the document that a name selects */
export function documentNamed(name: DirectionName): DirectionDocument { return name === DIRECTION_NAMES.personal ? "personal" : "project"; }

/** the document that a record of this kind is, or null for any other record */
export function documentOfKind(kind: string): DirectionDocument | null {
  if (kind === DIRECTION_KINDS.personal) return "personal";
  return kind === DIRECTION_KINDS.project ? "project" : null;
}

/** what a sentence calls a document, for the person who acts */
export function describeDocument(document: DirectionDocument): string { return TITLES[document]; }

/** what a sentence that begins with a document calls it */
export function titleOfDocument(document: DirectionDocument): string { return `${TITLES[document].charAt(0).toUpperCase()}${TITLES[document].slice(1)}`; }

/** the command that shows a list as it stands, at the versions that a request names
 * @param selector - the list's name
 */
export function readingCommand(selector: string): string { return namesDirection(selector) ? directionCommand(documentNamed(selector)) : `arc inbox ${selector}`; }

/** what a message calls one member of a list: a direction document holds outcomes as well as entries
 * @param selector - the list's name
 */
export function memberOf(selector: string): "Item" | "Entry" { return namesDirection(selector) ? "Item" : "Entry"; }
