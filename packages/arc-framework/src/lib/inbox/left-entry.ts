/** why a command left an entry where it was, and what its caller can do next */
import { namesDirection, readingCommand } from "./direction-name.js";
import type { ErrandOffer } from "./offer-reference.js";
import type { RoutingCoordinate } from "./receipts.js";
import { failure } from "./refusals.js";
import type { InboxRefusal } from "./types.js";

/** an entry as a request names it: by its list's selector and its ID there */
export interface EntryName { list: string; id: string }

/** a refusal about one entry, with the new home or the Errand's name as data where the reason names one */
export interface EntryRefusal extends InboxRefusal { home?: RoutingCoordinate; errand?: string; currentOffer?: ErrandOffer | null }

/** one entry's judgment: what its command goes on with, or why the entry is left */
export type EntryVerdict<T> = { status: "ok"; result: T } | LeftVerdict;
/** the refused half of a judgment */
export interface LeftVerdict { status: "refused"; refusal: EntryRefusal }

/** a place an entry went to. `selector` lists it, and is null for another person's inbox, which only they can list.
 * `ended` marks a design unit or Errand that is over, whose list takes and gives up nothing more. */
export interface EntryPlace { coordinate: RoutingCoordinate; label: string; selector: string | null; ended?: true }

/** how an edit that came back is carried to the copy at its new home: the list that holds it, its section where that list
 * has several, and its version where the edit would replace it. a copy that may not be replaced is joined instead. */
export interface EntryCarry { to: string; section?: string; homeVersion?: string }

/** leave an entry that is no longer as its decider saw it
 * @param entry - the entry as the request names it
 * @param foundVersion - its version now
 * @param option - the option that names this version, when it is not the request's own `--expected-version`
 */
export function changedEntry(entry: EntryName, foundVersion: string, option?: string): LeftVerdict {
  return left("changed-entry", `${sortOf(entry)} ${named(entry)} changed after it was read; it is now at version ${foundVersion}.`,
    `Read it again with \`${readingCommand(entry.list)}\`, then retry with that version${option === undefined ? "" : ` as \`${option}\``} if the decision still holds.`, { foundVersion });
}

/** leave an entry that is not in its list any more
 * @param entry - the entry as the request names it
 * @param home - where its receipt says it went, or null when none does
 */
export function entryGone(entry: EntryName, home: EntryPlace | null): LeftVerdict {
  if (namesDirection(entry.list)) return left("entry-gone", `${sortOf(entry)} ${named(entry)} is not in the document as it stands.`,
    `Read the order with \`${readingCommand(entry.list)}\`, and find why an item was removed with \`arc entry removals ${entry.id}\`. Then leave it out of the request.`);
  if (home === null) return left("entry-gone", `Entry ${named(entry)} is no longer in that list, and its new home is not known: no receipt names one.`,
    "Leave it out of the request, or look for it with `arc inbox <list>` in each list it may have gone to.");
  return left("entry-gone", `Entry ${named(entry)} is no longer in that list; it moved to ${home.label}.`, goneRemedy(home, entry.id), { home: home.coordinate });
}

function goneRemedy({ coordinate, label, selector, ended }: EntryPlace, id: string): string {
  if (selector === null) return `Leave it out of the request, or ask ${coordinate.identity ?? "that person"} about it.`;
  if (ended) return `Leave it out of the request: ${label} has ended. \`arc entry removals ${id}\` says why if the entry was removed.`;
  return `Read it with \`arc inbox ${selector}\`, then name it there at the version listed, or leave it out of the request.`;
}

/** leave an entry that an open Errand holds
 * @param entry - the entry as the request names it
 * @param errand - the Errand's name and owner
 * @param returned - an edited copy that came back to the named list: its version, and how it is carried to the one in
 * the Errand, or null when that one has gone
 */
export function entryHeld(entry: EntryName, errand: { slug: string; owner: string | null }, returned?: { version: string; carry: EntryCarry | null }): LeftVerdict {
  const holder = `open Errand ${errand.slug}${errand.owner === null ? "" : `, owned by ${errand.owner}`}`, found = { errand: errand.slug };
  if (returned === undefined) return left("entry-held", `Entry ${named(entry)} is held by ${holder}.`, `Continue it in ${errand.slug}, or leave it out of the request.`, found);
  const back = `Entry ${named(entry)} moved to ${holder}, and an edit made since then brought it back.`;
  return returned.carry === null ? left("entry-held", `${back} The Errand no longer lists a copy.`, KEEP_AS_NEW, found)
    : left("entry-held", back, `Carry the edit into that Errand with \`${carryCommand(entry, returned.version, returned.carry)}\`, or leave it out of the request.`, found);
}

/** leave an entry that a partial Errand open in this clone works on */
export function entryInFlight(entry: EntryName, errand: string): LeftVerdict {
  return left("entry-in-flight", `Entry ${named(entry)} is in flight: partial Errand ${errand} is open on it in this clone's primary checkout.`,
    `Leave it to ${errand}, whose close removes it. If that Errand is abandoned instead, retry.`, { errand });
}

/** leave a personal entry that waits in its person's own Errand queue */
export function entryQueued(entry: EntryName): LeftVerdict {
  return left("entry-queued", `Entry ${named(entry)} is in your Errand queue.`,
    "Take it off first: read the queue with `arc errand queue --json`, then set it without this entry with `arc errand queue set`. Or leave the entry queued.");
}

/** leave an entry that an edit brought back to a list it had moved out of
 * @param entry - the entry as the request names it, at its version there
 * @param home - where its latest receipt says it went
 * @param carry - how the edit is carried to the copy there, or null when none is there that the caller can see
 * @returns the refusal, with the copy's version as `foundVersion` when carrying the edit replaces that copy
 */
export function entryMoved(entry: EntryName & { version: string }, home: EntryPlace, carry: EntryCarry | null): LeftVerdict {
  return left("entry-moved", `Entry ${named(entry)} moved to ${home.label}, and an edit made since then brought it back.`, carry === null ? KEEP_AS_NEW
    : `Compare it with the copy there, then carry the edit with \`${carryCommand(entry, entry.version, carry)}\`, or remove this entry.`,
  { home: home.coordinate, ...(carry?.homeVersion === undefined ? {} : { foundVersion: carry.homeVersion }) });
}

const KEEP_AS_NEW = "To keep the edit, add this entry's text as a new entry on standard input to `arc route --to <destination>`. Then, or to drop the edit, remove this one.";

/** leave an entry whose removal rests on another entry that is not there to stay
 * @param kept - the entry that was to stay
 * @param gone - why it is not in its list, or null when the same request names it for removal
 */
export function keptGone(kept: EntryName, gone: EntryRefusal | null): LeftVerdict {
  if (gone === null) return left("kept-gone", `Entry ${named(kept)} is named as the one that stays, and the same request asks to remove it.`,
    "Leave one of the two in place, then retry.");
  return left("kept-gone", `The entry that was to stay is gone. ${gone.condition}`,
    "Find what covers this entry now and name that as the one that stays, or leave this entry in place.",
    { ...(gone.home === undefined ? {} : { home: gone.home }), ...(gone.errand === undefined ? {} : { errand: gone.errand }) });
}

/** leave an entry of a list that others read, when the entry that would stay is one only its owner sees
 * @param kept - the personal entry that was to stay, at the version compared
 * @param item - the item to remove, when it is one of a direction document: nothing moves the personal entry beside it there
 */
export function keptPrivate(kept: EntryName & { expectedVersion: string }, item?: EntryName & { expectedVersion: string }): LeftVerdict {
  if (item !== undefined) return left("kept-private", `${sortOf(item)} ${named(item)} cannot be removed in favor of an entry in your personal inbox, where the others who read the document cannot see it.`, asFolded(item));
  return left("kept-private", `Entry ${named(kept)} is in your personal inbox, where the others who read this list cannot see that it covers this entry.`,
    `Move it with \`arc route ${kept.id} --from personal --expected-version ${kept.expectedVersion} --to project\` and name it there as the one that stays, or remove the personal entry instead.`);
}

/** leave an entry of any other list when the one that would stay is an item of a direction document. an older version of ARC
 * could then read none of the removals that the list's commit records.
 * @param entry - the entry to remove
 * @param kept - the item that was to stay
 */
export function keptDirection(entry: EntryName & { expectedVersion: string }, kept: EntryName): LeftVerdict {
  return left("kept-direction", `A removal from ${entry.list} cannot name ${named(kept)} as the one that stays.`, asFolded(entry));
}

/** the way out when the entry that stays may not be named, which asks for no name */
function asFolded({ id, list, expectedVersion }: EntryName & { expectedVersion: string }): string {
  return `Remove it with \`arc entry remove ${id} --from ${list} --expected-version ${expectedVersion} --as folded --reason <text>\`, saying in your own words what covers it. `
    + "A removal as duplicate must name the entry that stays, so it cannot go that way.";
}

function left(code: string, condition: string, remedy: string, found: Pick<EntryRefusal, "foundVersion" | "home" | "errand"> = {}): LeftVerdict {
  return { status: "refused", refusal: { ...failure(code, condition, remedy).refusal, ...found } };
}

/** what an entry is called: a direction document holds outcomes too */
function sortOf({ list }: EntryName): string { return namesDirection(list) ? "Item" : "Entry"; }

function named(entry: EntryName): string { return `${entry.list}:${entry.id}`; }

function carryCommand(entry: EntryName, version: string, { to, section, homeVersion }: EntryCarry): string {
  return `arc route ${entry.id} --from ${entry.list} --expected-version ${version} --to ${to}`
    + `${section === undefined ? "" : ` --section ${JSON.stringify(section)}`}${homeVersion === undefined ? "" : ` --home-version ${homeVersion}`}`;
}
