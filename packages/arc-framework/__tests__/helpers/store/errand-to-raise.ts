/** an Errand that two clones share and each holds in its checkout, and the calls that give, move, end and read its run in either */
import { withEntry } from "../../fixtures/autonomy-log.js";
import type { RefSyncFixture } from "./ref-sync.js";
import { configureClones, put, sharedErrand } from "./shared-errand.js";
import { success } from "./suite-tools.js";
import { endErrandGrant, type EndResult } from "../../../src/lib/autonomy/end.js";
import { raiseErrandGrant, type RaiseInput, type RaiseResult } from "../../../src/lib/autonomy/raise.js";
import { readAutonomyStanding, type ReadAutonomyStanding } from "../../../src/lib/autonomy/read-standing.js";
import { writeWorktreeMarker, type WorktreeMarker } from "../../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../../src/lib/kernel/index.js";
import { recordReferences } from "../../../src/lib/store/index.js";
import { parseAutonomyLog } from "../../../src/lib/store/kinds/autonomy-log/index.js";

/** one of the two clones */
export type Client = RefSyncFixture["a"];
/** the Errand's branch and claim */
export const BRANCH = "chore/tidy-imports", CLAIM = "ab".repeat(16);
/** the plan a run is asked for with, unless a test names another */
export const PLAN = "Use the linter's own fix.";

/** write the claim that a checkout holds */
export const hold = (root: string, createdFor: WorktreeMarker["createdFor"] = { kind: "errand", slug: SlugSchema.parse("tidy-imports"), claimId: CLAIM }): Promise<void> =>
  writeWorktreeMarker(root, { spawnedByArc: false, spawningIdentity: "andrew", createdAt: new Date(0).toISOString(), createdFor,
    ...(createdFor?.kind === "errand" ? { provisioning: "ready" } : {}) } as WorktreeMarker);

/** the Errand of `sharedErrand`, each clone on its branch and holding its claim */
export async function errandToRaise() {
  const shared = await sharedErrand(), { h, owner } = shared, log = recordReferences["work-item/autonomy-log"](owner);
  await configureClones(h);
  for (const { root, exec } of [h.a, h.b]) {
    await exec("git", ["checkout", "-q", "-b", BRANCH]);
    await hold(root);
  }
  let drawn = 0;
  const drawing = { now: () => new Date("2026-12-24T12:00:00Z"), random: () => (drawn = (drawn + 0.137) % 1) };
  const raise = ({ root, exec, store }: Client, changes: Partial<RaiseInput> = {}): Promise<RaiseResult> => raiseErrandGrant({ store, checkoutRoot: root, exec, identity: SlugSchema.parse("andrew"),
    plan: PLAN, reviewSource: null, move: false, confirm: null, ...drawing, ...changes });
  /** ask for a run and give the ID of its text */
  const idOf = async (client: Client, changes?: Partial<RaiseInput>): Promise<string> => asked(await raise(client, changes)).confirmation.id;
  /** ask, and answer the text as it is */
  const give = async (client: Client, changes: Partial<RaiseInput> = {}) => {
    const given = await raise(client, { ...changes, confirm: await idOf(client, changes) });
    if (given.outcome !== "applied") throw new Error(`No run was given: ${JSON.stringify(given)}`);
    return given;
  };
  /** end the run as `arc autonomy set task` does */
  const end = ({ root, store }: Client, identity = "andrew"): Promise<EndResult> => endErrandGrant({ store, checkoutRoot: root, identity: SlugSchema.parse(identity), ...drawing });
  const standing = async ({ root, exec, store }: Client): Promise<ReadAutonomyStanding> => success(await readAutonomyStanding({ store, owner, checkoutRoot: root, exec, identity: "andrew" }));
  /** both records as they are stored, to see that nothing was written */
  const stored = async ({ store }: Client) => Promise.all([shared.grant, log].map(async reference => {
    const read = await store.read({ reference });
    return read.status === "ok" ? { content: read.result.content, version: read.result.version, conflicts: read.result.conflicts } : null;
  }));
  /** the log's entries in their order, each with its ID */
  const entries = async (client: Client) => parseAutonomyLog((await stored(client))[1]?.content ?? null).entries;
  const add = async ({ store }: Client, id: string, entry: Parameters<typeof withEntry>[2]): Promise<void> => {
    const before = await store.read({ reference: log });
    await put(store, log, withEntry(before.status === "ok" ? before.result.content : null, id, entry));
  };
  /** take what one clone has changed to the other, and then the other's changes back */
  const sync = async (ahead: Client, behind: Client): Promise<void> => {
    success(await ahead.store.push()); success(await behind.store.pull());
    success(await behind.store.push()); success(await ahead.store.pull());
  };
  return { ...shared, log, drawing, raise, idOf, give, end, standing, stored, entries, add, sync };
}
/** what `errandToRaise` gives */
export type ErrandToRaise = Awaited<ReturnType<typeof errandToRaise>>;

/** the text a call asked about, or a failure that shows what came instead */
export function asked(result: RaiseResult): Extract<RaiseResult, { outcome: "confirmation-required" }> {
  if (result.outcome !== "confirmation-required") throw new Error(`No text was given: ${JSON.stringify(result)}`);
  return result;
}
