/** one person's queue in two clones, with entries from both inboxes that can be approved */
import { expect } from "vitest";
import { wholeEntryGrant } from "../../fixtures/autonomy-grant.js";
import { entry } from "../inbox-harness.js";
import { asSeen, setQueue } from "../inbox-queue.js";
import { identity as projectIdentity, projectId } from "./remote-move.js";
import { refSyncFixture, type RefSyncFixture } from "./ref-sync.js";
import { configureClones, put } from "./shared-errand.js";
import { success } from "./suite-tools.js";
import type { QueueReference } from "../../../src/lib/inbox/queue-ranks.js";
import { listErrandQueue } from "../../../src/lib/inbox/queue.js";
import type { InboxContext } from "../../../src/lib/inbox/types.js";
import { SlugSchema } from "../../../src/lib/kernel/schema/slug.js";
import { OwnerIdentitySchema, recordReferences, type Store } from "../../../src/lib/store/index.js";
import { entryGrantReference, readStoredEntryGrant, removeEntryGrant, replaceEntryGrant, type StoredEntryGrant } from "../../../src/lib/store/kinds/autonomy/index.js";

export type QueueClient = Pick<RefSyncFixture["a"], "store">;
/** the entries by their IDs. the last is in the project's inbox, and the others are in the person's own */
export const [ONE, TWO, THREE] = ["11111111", "22222222", "33333333"] as const;
export const andrew = SlugSchema.parse("andrew");
export const member = (id: string): QueueReference => ({ inbox: id === THREE ? "project" : "personal", id });
export const grantReference = (id: string) => entryGrantReference(andrew, id);
const provenance = { verb: "user", lifecycleAction: "save" };
const person = OwnerIdentitySchema.parse({ type: "person", name: "andrew" });
export const personalInbox = recordReferences["personal/inbox"](person), queueReference = recordReferences["personal/errand-queue"](person);

/** the personal inbox with each of its entries as given, or as it starts */
export const inboxOf = (one = entry(ONE, "Tidy imports", "Imports are unsorted."), two = entry(TWO, "Cut the log", "The log repeats each line.")): string =>
  `## Work Unit\n\n${one}\n\n${two}\n`;

/** both clones with the same queue, in the order of the IDs, and no grant */
export async function queuedEntries() {
  const h = await refSyncFixture();
  await configureClones(h);
  let drawn = 0;
  const contextOf = ({ store }: QueueClient): InboxContext => ({ store, identity: "andrew", now: () => new Date("2027-01-01T12:00:00Z"), random: () => (drawn = (drawn + 0.137) % 1) });
  await put(h.a.store, projectIdentity, JSON.stringify({ projectId }));
  await put(h.a.store, personalInbox, inboxOf());
  await put(h.a.store, recordReferences["project-inbox/inbox"](OwnerIdentitySchema.parse({ type: "project", name: "project" })), `## Inbox\n\n${entry(THREE, "Name the cache", "Two caches share a name.")}\n`);
  /** set the queue to these entries in this order, as a careful caller does */
  const queue = async (client: QueueClient, ...ids: string[]): Promise<void> => { expect(await setQueue(contextOf(client), ids.map(member))).toMatchObject({ state: "set" }); };
  /** take one clone's changes to the other */
  const share = async (from: QueueClient = h.a, to: QueueClient = h.b): Promise<void> => { success(await from.store.push()); success(await to.store.pull()); };
  await queue(h.a, ONE, TWO, THREE);
  await share();
  return { h, contextOf, queue, share,
    /** the queue's entries in their order */
    queued: async (client: QueueClient): Promise<string[]> => {
      const listed = await listErrandQueue(contextOf(client));
      if (listed.state !== "listed") throw new Error(`The queue was not listed: ${JSON.stringify(listed)}`);
      return listed.members.map(({ id }) => id);
    },
    /** a set's request built from what stands now */
    request: async (client: QueueClient, ...ids: string[]) => {
      const listed = await listErrandQueue(contextOf(client));
      return { schemaVersion: 1, members: await asSeen(contextOf(client), ids.map(member)), expectedVersion: listed.state === "listed" ? listed.version : null };
    } };
}

/** what a person's records hold for an entry now */
export const standingOf = async ({ store }: QueueClient, id: string): Promise<StoredEntryGrant> => success(await readStoredEntryGrant(store, andrew, id));
/** approve an entry over whatever stands, with no question, and with a pass ceiling that tells one grant from another */
export async function approve(client: QueueClient, id: string, passCeiling = 3): Promise<void> {
  const grant = wholeEntryGrant({ passCeiling, source: [{ entry: id, version: "v1:0123456789abcdef" }] });
  expect(await replaceEntryGrant(client.store, { grant, standing: await standingOf(client, id) }, provenance)).toEqual({ status: "written" });
}
/** take an entry's grant back as it stands */
export async function takeBack(client: QueueClient, id: string): Promise<void> {
  const standing = await standingOf(client, id);
  if (standing.status === "none") throw new Error("There is no grant to take back");
  expect(await removeEntryGrant(client.store, { giver: andrew, entry: id, standing }, provenance)).toEqual({ status: "written" });
}
/** leave a clash over an entry's grant in the second clone. the first clone's change is the one that stays */
export async function clash({ h: { a, b }, share }: Awaited<ReturnType<typeof queuedEntries>>, id: string, kept: "grant" | "nothing"): Promise<void> {
  await approve(a, id);
  await share();
  await (kept === "grant" ? approve(a, id, 4) : takeBack(a, id));
  await approve(b, id, 5);
  await share();
  const standing = await standingOf(b, id);
  expect(standing).toMatchObject({ status: "in-conflict", ...(kept === "nothing" ? { version: null } : { version: expect.any(String) }) });
}

/** every record that one change wrote, as `remove` or `put` and its kind, which has to be one batch */
export async function writtenTogether({ store }: QueueClient, change: () => Promise<unknown>): Promise<string[]> {
  const from = success(await store.version());
  await change();
  const changes = success(await store.changes({ from, to: success(await store.version()) }));
  expect(new Set(changes.map(({ provenance: saved }) => "batchId" in saved ? saved.batchId : null)).size).toBe(1);
  return changes.map(({ reference: { kind } }) => kind).sort();
}
/** how many conflicts are open over anything of the person's */
export async function openConflicts(store: Store): Promise<number> {
  const listed = success(await store.list({ family: "personal", kind: "personal/conflict-record" }));
  return listed.status === "complete" ? listed.records.length : 0;
}
