/** every open item this clone can see: the store's, and the clone's open partial Errand, which has no stored record */
import type { GitExec } from "../git/exec.js";
import type { Store } from "../store/contract.js";
import type { OpenWork, OpenWorkItem, UnreadWorkItem } from "../store/open-work.js";
import type { StoreResult } from "../store/refusal.js";
import { readPartialErrand, type PartialErrandRead } from "./in-flight-entry.js";

/** the partial Errand open in this clone, which has a name but no UID or record */
export interface OpenPartialErrand {
  readonly type: "partial-errand";
  readonly name: string;
}

/** the clone's partial Errand could not be looked for, so one may be open under any name */
export interface UnreadPartialErrand {
  readonly family: "partial-errand";
  readonly reason: string;
}

/** the open items, and everything that could not be read; a name in no item is over only when nothing is unread */
export interface OpenWorkInClone {
  readonly items: readonly (OpenWorkItem | OpenPartialErrand)[];
  readonly unread: readonly (UnreadWorkItem | UnreadPartialErrand)[];
}

/** let the checks of one request share a reading of open work, made when the first of them asks
 * @param store - the store, which may not offer the read
 */
export function shareOpenWork<T extends Pick<Store, "openWork">>(store: T): T {
  let read: ReturnType<NonNullable<Store["openWork"]>> | undefined;
  return new Proxy(store, { get: (target, key): unknown => key !== "openWork" || target.openWork === undefined ? Reflect.get(target, key)
    : () => read ??= target.openWork?.() });
}

/**
 * read all open work once, for a caller to ask about any number of names and IDs
 *
 * a partial Errand open in another clone cannot be seen from here, so its name is in neither list.
 * @param input - the store, with the root of the worktree asked from and the Git executor the marker's lookup may need, or
 *   with the caller's own reading of the clone's partial Errand
 * @returns the open and the unread items, or the store's own refusal; a marker or primary checkout that cannot be read
 *   is listed as unread and refuses nothing
 */
export async function readOpenWorkInClone(input: { readonly store: Pick<Store, "openWork"> } & (
  { readonly checkoutRoot: string; readonly exec: GitExec } | { readonly partial: Promise<PartialErrandRead> })): Promise<StoreResult<OpenWorkInClone>> {
  if (!input.store.openWork) throw new Error("The store does not implement openWork");
  const [stored, errand] = await Promise.all([input.store.openWork(), "partial" in input ? input.partial : readPartialErrand(input)]);
  return stored.status === "refused" ? stored : { status: "ok", result: withPartialErrand(stored.result, errand) };
}

function withPartialErrand({ items, unread }: OpenWork, errand: PartialErrandRead): OpenWorkInClone {
  if (errand.kind === "open") return { items: [...items, { type: "partial-errand", name: errand.errand }], unread };
  if (errand.kind === "unreadable") return { items, unread: [...unread, { family: "partial-errand", reason: errand.reason }] };
  return { items, unread };
}
