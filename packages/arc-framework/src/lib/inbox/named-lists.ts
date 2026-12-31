/** the lists a request names, each read once however many of its entries name it */
import { sameReference } from "../store/identity.js";
import type { EntryName } from "./left-entry.js";
import type { NamedList, ResolvedEntryList } from "./lists.js";
import { failure } from "./refusals.js";
import type { InboxContext, InboxOutcome } from "./types.js";

/** each selector a request gives, with its list or why that list could not be read */
export type NamedLists<List extends NamedList = ResolvedEntryList> = ReadonlyMap<string, InboxOutcome<List>>;

/** read every list a request names. two selectors of one list, such as a unit's name and its UID, share one reading.
 * @param selectors - as the request gives them, repeats included
 * @param context - store and current identity
 * @param resolve - `resolveEntryList`, or `resolveAnyList` for a command that takes a direction document too
 */
export async function readNamedLists<List extends NamedList>(selectors: Iterable<string>, context: InboxContext,
  resolve: (selector: string, context: InboxContext) => Promise<InboxOutcome<List>>): Promise<NamedLists<List>> {
  const lists = new Map<string, InboxOutcome<List>>();
  for (const selector of new Set(selectors)) {
    const read = await resolve(selector, context);
    const same = read.status === "ok" ? listsRead(lists).find(({ reference }) => sameReference(reference, read.result.reference)) : undefined;
    lists.set(selector, same === undefined ? read : { status: "ok", result: { ...same, selector } });
  }
  return lists;
}

/** the lists that could be read, each once
 * @param lists - a request's lists
 */
export function listsRead<List extends NamedList>(lists: NamedLists<List>): List[] {
  const read: List[] = [];
  for (const list of lists.values()) {
    if (list.status === "ok" && !read.some(({ reference }) => sameReference(reference, list.result.reference))) read.push(list.result);
  }
  return read;
}

/** refuse a request that names one entry twice, by one selector of its list or by two
 * @param entries - the entries as the request names them
 * @param lists - the lists they are in, as read
 * @returns the refusal of the whole request, or null when every entry is named once
 */
export function refuseRepeatedEntry(entries: readonly EntryName[], lists: NamedLists<NamedList>): ReturnType<typeof failure> | null {
  const seen: EntryName[] = [];
  for (const entry of entries) {
    if (seen.some(prior => prior.id === entry.id && isSameList(prior.list, entry.list, lists))) {
      return failure("invalid-input", `The request names entry ${entry.list}:${entry.id} twice. Nothing was written.`,
        "Name each entry once, with everything the request asks for it in one place, then retry.");
    }
    seen.push(entry);
  }
  return null;
}

function isSameList(one: string, other: string, lists: NamedLists<NamedList>): boolean {
  if (one === other) return true;
  const first = lists.get(one), second = lists.get(other);
  return first?.status === "ok" && second?.status === "ok" && sameReference(first.result.reference, second.result.reference);
}
