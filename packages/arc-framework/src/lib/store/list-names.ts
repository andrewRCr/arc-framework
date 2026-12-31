/** the names by which commands take the lists that a person or a project has one of, and what a design unit with such a name is
 * taken by */

/** each such name, which selects its list and never a design unit */
const LIST_NAMES: readonly string[] = ["personal", "project", "project-direction", "personal-direction"];

/** give what a command takes for the inbound list of a design unit: its name, or its UID when a list has that name
 * @param unit - the unit's owner identity, which has a UID once it is stored
 */
export function inboundSelector({ name, uid }: { readonly name: string; readonly uid?: string }): string { return LIST_NAMES.includes(name) ? uid ?? name : name; }
