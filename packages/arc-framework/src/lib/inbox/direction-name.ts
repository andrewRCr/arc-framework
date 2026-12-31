/** the direction documents as commands name them, and how a reader of any list sees that list again */

/** the name that selects each document in a command. a design unit of such a name is reached by its UID, as one named
 * `personal` or `project` is. */
export const DIRECTION_NAMES = { personal: "personal-direction", project: "project-direction" } as const;
/** which document: the person's own, or the project's */
export type DirectionDocument = keyof typeof DIRECTION_NAMES;
/** the name of a direction document in a command */
export type DirectionName = (typeof DIRECTION_NAMES)[DirectionDocument];
/** the name that selects the project's document */
export const PROJECT_DIRECTION = DIRECTION_NAMES.project;

/** the `arc direction` command that acts on a document
 * @param document - which one
 * @param command - the command as it stands for the project's
 */
export function directionCommand(document: DirectionDocument, command = "arc direction"): string {
  return document === "personal" ? `${command} --personal` : command;
}

/** whether a list's name selects a direction document
 * @param selector - the name as a command or a result gives it
 */
export function namesDirection(selector: string): boolean { return selector === PROJECT_DIRECTION; }

/** the command that shows a list as it stands, at the versions that a request names
 * @param selector - the list's name
 */
export function readingCommand(selector: string): string { return namesDirection(selector) ? "arc direction" : `arc inbox ${selector}`; }

/** what a message calls one member of a list: a direction document holds outcomes as well as entries
 * @param selector - the list's name
 */
export function memberOf(selector: string): "Item" | "Entry" { return namesDirection(selector) ? "Item" : "Entry"; }
