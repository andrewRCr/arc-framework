/** what tests of a move need around it: the entry as listed, edits made from an older copy, and remedies run as printed */
import { listInbox } from "../../src/lib/inbox/listing.js";
import { routeEntry, type RouteEntryInput, type RouteResult } from "../../src/lib/inbox/route.js";
import type { MoveRequest } from "../../src/lib/inbox/route-place.js";
import type { InboxContext, InboxRow } from "../../src/lib/inbox/types.js";
import type { Store } from "../../src/lib/store/contract.js";
import type { RecordReference } from "../../src/lib/store/identity.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { success, testProvenance } from "./store/suite-tools.js";

/** every entry a list shows */
export async function listed(context: InboxContext, list: string): Promise<InboxRow[]> {
  const result = await listInbox({ list }, context);
  if (result.state === "refused") throw new Error(`${result.code}: ${result.reason}`);
  return result.entries;
}

/** one entry as its list shows it */
export async function listedEntry(context: InboxContext, list: string, id: string): Promise<InboxRow> {
  const row = (await listed(context, list)).find(entry => entry.id === id);
  if (row === undefined) throw new Error(`${list} does not list ${id}`);
  return row;
}

/** the move form's request for an entry as it is listed now */
export async function moveRequest(context: InboxContext, from: string, id: string, to: string, rest: Partial<RouteEntryInput> = {}): Promise<RouteEntryInput> {
  return { entryId: id, from, expectedVersion: (await listedEntry(context, from, id)).version, to, ...rest };
}

/** one move of a set, for an entry as it is listed now */
export async function moveOf(context: InboxContext, list: string, id: string, to: string, rest: Partial<MoveRequest> = {}): Promise<MoveRequest> {
  return { list, id, expectedVersion: (await listedEntry(context, list, id)).version, to, options: {}, ...rest };
}

/** what a set of moves says of each entry, in the request's order */
export function settledEntries(result: RouteResult) {
  if (result.state !== "settled") throw new Error(`Expected a settled set, not ${JSON.stringify(result)}`);
  return result.entries;
}

/** the request that carries a late edit, with the version of the copy it replaces as its destination lists it now */
export async function carryRequest(context: InboxContext, request: RouteEntryInput & { entryId: string }): Promise<RouteEntryInput> {
  return { ...request, homeVersion: (await listedEntry(context, request.to, request.entryId)).version };
}

/** save a list as another session does, over whatever it holds by then */
export async function saveList(store: Store, reference: RecordReference, change: (content: string) => string): Promise<StoreRecord> {
  const current = await store.read({ reference });
  success(await store.write({ action: "put", reference, provenance: testProvenance,
    expected: current.status === "ok" ? current.result.version : null, content: change(current.status === "ok" ? current.result.content : "") }));
  return success(await store.read({ reference }));
}

/** save an edit made from a copy of the list read earlier, as another clone's sync brings one */
export async function saveLateEdit(store: Store, earlier: StoreRecord, change: (content: string) => string): Promise<void> {
  success(await store.write({ action: "put", reference: earlier.reference, expected: earlier.version, content: change(earlier.content), provenance: testProvenance }));
}

/** the request behind the first `arc route` command that a remedy prints */
export function printedRoute(remedy: string): RouteEntryInput {
  const command = /`arc route ([^`]+)`/u.exec(remedy)?.[1];
  if (command === undefined) throw new Error(`No route to run in: ${remedy}`);
  const words = [...command.matchAll(/"([^"]*)"|(\S+)/gu)].map(([, quoted, bare]) => quoted ?? bare ?? "");
  const input: Record<string, string> = {};
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index] ?? "";
    if (!word.startsWith("--")) { input.entryId = word; continue; }
    input[word.slice(2).replace(/-([a-z])/gu, (_match, letter: string) => letter.toUpperCase())] = words[index += 1] ?? "";
  }
  return { to: "", ...input };
}

/** run the first `arc route` command that a remedy prints */
export function followRoute(remedy: string, context: InboxContext): Promise<RouteResult> {
  return routeEntry(printedRoute(remedy), context);
}

/** a refused route's remedy text */
export function remedyOf(result: RouteResult): string {
  if (result.state !== "refused") throw new Error(`Expected a refusal, not ${result.state}`);
  return result.remedy.text;
}
