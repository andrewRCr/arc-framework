/** queue entries that a person approved in the first of two clones, and the real commands that start and link them in either */
import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { vi } from "vitest";
import { andrew, queuedEntries, THREE, type QueueClient } from "./queued-entries.js";
import type { RefSyncFixture } from "./ref-sync.js";
import { success } from "./suite-tools.js";
import { handleErrandLink, handleErrandOpen } from "../../../src/handlers/errand.js";
import { raiseEntryGrants } from "../../../src/lib/autonomy/entry-grants.js";
import { raiseErrandGrant, type RaiseInput } from "../../../src/lib/autonomy/raise.js";
import { readAutonomyStanding } from "../../../src/lib/autonomy/read-standing.js";
import { ErrandOperationResultSchema, type ErrandOperationResult } from "../../../src/lib/errand/operation-result.js";
import { listInbox } from "../../../src/lib/inbox/listing.js";
import { SlugSchema } from "../../../src/lib/kernel/index.js";
import { recordReferences, type Store } from "../../../src/lib/store/index.js";
import type { EntryGrant } from "../../../src/lib/store/kinds/autonomy/index.js";
import { parseAutonomyLog } from "../../../src/lib/store/kinds/autonomy-log/index.js";

const binding = vi.hoisted(() => ({ store: null as Store | null }));
// a handler opens its checkout's own store, and these run through the store a test gives
vi.mock("../../../src/handlers/lifecycle-shared.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../../src/handlers/lifecycle-shared.js")>();
  return { ...original, openDefaultStore: (...args: Parameters<typeof original.openDefaultStore>) => binding.store ?? original.openDefaultStore(...args) };
});

/** one of the two clones */
export type Client = RefSyncFixture["a"];
/** the options of an open or a link, as the command line gives them */
type Options = Parameters<typeof handleErrandOpen>[1] & Parameters<typeof handleErrandLink>[1];
/** an open that went ahead, with the checkout it gives */
export type OpenedErrand = Extract<ErrandOperationResult, { outcome: "applied" | "idempotent" }> & { readonly checkout: string };

/** how a start names an entry */
export const fromInbox = (id: string): string => `${id === THREE ? "project" : "personal"}:${id}`;

/** the two clones of `queuedEntries`, each with a free primary checkout that an Errand can open in */
export async function approvedStarts() {
  const q = await queuedEntries(), { h } = q;
  for (const { root, exec } of [h.a, h.b]) {
    await mkdir(join(root, ".git/info"), { recursive: true });
    await appendFile(join(root, ".git/info/exclude"), "\n.arc/\n");
    await exec("git", ["branch", "--set-upstream-to", "origin/main", "main"]);
  }
  let drawn = 0;
  const drawing = { now: () => new Date("2027-01-01T12:00:00Z"), random: () => (drawn = (drawn + 0.137) % 1) };
  /** ask for a run of these entries and answer the text as it is */
  const approve = async ({ root, exec, store }: Client, ...entries: string[]): Promise<readonly EntryGrant[]> => {
    const ask = (confirm: string | null) => raiseEntryGrants({ store, checkoutRoot: root, exec, identity: andrew, entries, reviewSource: null, confirm, ...drawing });
    const asked = await ask(null), given = await ask(asked.outcome === "confirmation-required" ? asked.confirmation.id : null);
    if (given.outcome !== "applied") throw new Error(`Nothing was approved: ${JSON.stringify(given)}`);
    return given.grants;
  };
  /** run an open or a link in a clone, through the store given or the clone's own, and give what it printed */
  const run = async ({ root, store }: Client, command: "open" | "link", options: Options, slug = SLUG, through: Store = store): Promise<string> => {
    const cwd = process.cwd(), exitCode = process.exitCode;
    let printed = "";
    const out = vi.spyOn(process.stdout, "write").mockImplementation(chunk => { printed += String(chunk); return true; });
    try {
      binding.store = through; process.chdir(root);
      await (command === "open" ? handleErrandOpen : handleErrandLink)(slug, options);
      return printed;
    } finally { binding.store = null; out.mockRestore(); process.chdir(cwd); process.exitCode = exitCode; }
  };
  /** run an open or a link, and read its result whatever came of it */
  const errand = async (client: Client, command: "open" | "link", options: Options, through?: Store): Promise<ErrandOperationResult> =>
    ErrandOperationResultSchema.parse(JSON.parse(await run(client, command, { ...options, json: true }, SLUG, through)));
  /** start an Errand from an entry, which has to open */
  const start = async (client: Client, id: string, options: Options = {}, through?: Store): Promise<OpenedErrand> =>
    opened(await errand(client, "open", { fromInbox: fromInbox(id), ...options }, through));
  /** the IDs of the entries in the person's own inbox */
  const inboxIds = async (client: QueueClient): Promise<string[]> => {
    const listed = await listInbox({ list: "personal" }, q.contextOf(client));
    if (listed.state === "refused") throw new Error(listed.reason);
    return listed.entries.map(({ id }) => id);
  };
  const ownerOf = async ({ store }: QueueClient, slug = SLUG) => success(await store.lookup({ kind: "slug", slug: SlugSchema.parse(slug) })).reference.owner;
  const standing = async (client: Client, checkoutRoot = client.root, slug = SLUG) =>
    success(await readAutonomyStanding({ store: client.store, owner: await ownerOf(client, slug), checkoutRoot, exec: client.exec, identity: "andrew" }));
  /** the entries of an Errand's log in their order */
  const logged = async (client: Client, slug = SLUG) => {
    const read = await client.store.read({ reference: recordReferences["work-item/autonomy-log"](await ownerOf(client, slug)) });
    return parseAutonomyLog(read.status === "ok" ? read.result.content : null).entries;
  };
  /** ask for a run of the open Errand as `arc autonomy set merge-ready` does, or answer with an ID */
  const raise = ({ root, exec, store }: Client, changes: Partial<RaiseInput> = {}) => raiseErrandGrant({ store, checkoutRoot: root, exec, identity: andrew,
    plan: null, reviewSource: null, move: false, confirm: null, ...drawing, ...changes });
  /** ask for a run of the open Errand, and answer the text as it is */
  const give = async (client: Client) => {
    const asked = await raise(client), given = await raise(client, { confirm: asked.outcome === "confirmation-required" ? asked.confirmation.id : null });
    if (given.outcome !== "applied") throw new Error(`No run was given: ${JSON.stringify(given)}`);
    return given;
  };
  return { ...q, drawing, approve, run, errand, start, inboxIds, ownerOf, standing, logged, raise, give };
}
/** what `approvedStarts` gives */
export type ApprovedStarts = Awaited<ReturnType<typeof approvedStarts>>;

/** the slug that `start` opens an Errand under */
export const SLUG = "tidy-up";

/** the result of an open that went ahead, or a failure that shows what came instead */
export function opened(result: ErrandOperationResult): OpenedErrand {
  if ((result.outcome !== "applied" && result.outcome !== "idempotent") || result.allocation === null) throw new Error(`The Errand did not open: ${JSON.stringify(result)}`);
  return { ...result, checkout: result.allocation.checkoutPath };
}
