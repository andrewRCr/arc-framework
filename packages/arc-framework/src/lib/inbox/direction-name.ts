/** the project's direction document as commands name it, and how a reader of any list sees that list again */

/** the name that selects the document. a design unit of that name is reached by its UID, as one named `personal` or
 * `project` is. */
export const PROJECT_DIRECTION = "project-direction";
/** the name of a direction document */
export type DirectionName = typeof PROJECT_DIRECTION;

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
