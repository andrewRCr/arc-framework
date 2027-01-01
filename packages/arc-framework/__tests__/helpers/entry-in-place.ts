/** what tests of a change made where an entry is need around it: its request as listed now, and what its result says */
import { expect } from "vitest";
import { editEntries, type EntryEdit, type EntryEditResult } from "../../src/lib/inbox/edit.js";
import type { EntryRemoveResult } from "../../src/lib/inbox/remove.js";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import { makeGitExec } from "./integration.js";
import { listedEntry } from "./inbox-route.js";

/** what an edit asks for, beside the entry it names */
export type AskedEdit = Omit<EntryEdit, "id" | "in" | "expectedVersion">;

/** an edit of an entry as it is listed now */
export async function editOf(context: InboxContext, list: string, id: string, asked: AskedEdit): Promise<EntryEdit> {
  return { id, in: list, expectedVersion: (await listedEntry(context, list, id)).version, ...asked };
}

/** edit one entry as it is listed now */
export async function editListed(context: InboxContext, list: string, id: string, asked: AskedEdit): Promise<EntryEditResult> {
  return editEntries([await editOf(context, list, id, asked)], context);
}

/** the reason, remedy and data of the one entry a result left */
export function leftIn(result: EntryEditResult | EntryRemoveResult) {
  expect(result).toMatchObject({ state: "settled", entries: expect.arrayContaining([expect.objectContaining({ outcome: "left" })]) });
  const left = result.state === "settled" ? result.entries.find(({ outcome }) => outcome === "left") : undefined;
  if (left?.outcome !== "left") throw new Error("Expected an entry that was left");
  return left;
}

/** the context of a command that runs in the harness's repository, whose marker it then reads */
export function inCheckout(context: InboxContext, root: string): InboxContext {
  return { ...context, checkout: { root, exec: makeGitExec(root) } };
}
