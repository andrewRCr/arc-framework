/** an Errand that two clones share and each holds in its checkout, with a run that the first was given */
import { vi } from "vitest";
import { ENTRIES, withEntry } from "../../fixtures/autonomy-log.js";
import { wholeGrant } from "../../fixtures/autonomy-grant.js";
import type { RefSyncFixture } from "./ref-sync.js";
import { CLONE_IDS, configureClones, put, sharedErrand } from "./shared-errand.js";
import { success } from "./suite-tools.js";
import { CALL_LIMIT } from "../call-limit.js";
import { readAutonomyStanding } from "../../../src/lib/autonomy/read-standing.js";
import type { RunLogInput } from "../../../src/lib/autonomy/run-log.js";
import { writeWorktreeMarker, type WorktreeMarker } from "../../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../../src/lib/kernel/index.js";
import { parseEntryList, recordReferences, type Store } from "../../../src/lib/store/index.js";
import { writeAutonomyGrant, type AutonomyGrant } from "../../../src/lib/store/kinds/autonomy/index.js";
import { parseAutonomyLog, type AutonomyEntry } from "../../../src/lib/store/kinds/autonomy-log/index.js";

/** one of the two clones */
export type Client = RefSyncFixture["a"];
/** the branch the Errand is worked on */
export const BRANCH = "chore/tidy-imports";
/** the ID of the entry that gives the run, which is also the grant's generation */
export const GIVEN = "00000001";

/** the limit of a case that asks the boundaries of a run in force one after another. each reads the work in flight through some sixty git processes, and windows starts each one slowly */
export const BOUNDARIES_MS = 2 * CALL_LIMIT;

/** have a checkout hold the Errand, as an open leaves it */
export const holdErrand = (root: string, claimId = "ab".repeat(16)): Promise<void> => writeWorktreeMarker(root, { spawnedByArc: false, spawningIdentity: "andrew",
  createdAt: new Date(0).toISOString(), createdFor: { kind: "errand", slug: SlugSchema.parse("tidy-imports"), claimId }, provisioning: "ready" } as WorktreeMarker);

/** the Errand in both clones, which share its records. no run is given yet */
export async function runErrand() {
  const shared = await sharedErrand(), { h, owner, description } = shared, log = recordReferences["work-item/autonomy-log"](owner);
  await configureClones(h);
  for (const { root, exec } of [h.a, h.b]) {
    await exec("git", ["checkout", "-q", "-b", BRANCH]);
    await holdErrand(root);
  }
  const parsed = parseEntryList(success(await h.a.store.read({ reference: description })).content, "work-item/description");
  const entry = parsed.success ? parsed.data.entries[0] : undefined;
  if (entry?.id === undefined) throw new Error("The description has no entry");
  if (owner.type === "person" || owner.uid === undefined) throw new Error("The Errand has no UID");
  const head = (await h.a.exec("git", ["rev-parse", "HEAD"])).stdout.trim();
  let drawn = 0x10;
  const input = ({ root, exec, store }: Client, changes: Partial<RunLogInput> = {}): RunLogInput => ({ store, checkoutRoot: root, exec, identity: SlugSchema.parse("andrew"),
    now: () => new Date("2026-12-24T12:00:00Z"), random: () => drawn++ / 0x1_0000_0000, ...changes });
  /** both records as they are stored, to see that nothing was written */
  const stored = async ({ store }: Client) => Promise.all([shared.grant, log].map(async reference => {
    const read = await store.read({ reference });
    return read.status === "ok" ? { content: read.result.content, version: read.result.version, conflicts: read.result.conflicts } : null;
  }));
  const text = async (client: Client): Promise<string | null> => (await stored(client))[1]?.content ?? null;
  const add = async (client: Client, id: string, added: AutonomyEntry): Promise<void> => { await put(client.store, log, withEntry(await text(client), id, added)); };
  const entriesOf = async (client: Client) => parseAutonomyLog(await text(client)).entries;
  /** a grant that is in force in the clone it names, which is the first unless another is given */
  const grantOf = (changes: Record<string, unknown> = {}): AutonomyGrant => wholeGrant({ source: null, spanStart: head, clone: CLONE_IDS[0], generation: GIVEN, coordinates: { owner: "andrew",
    concern: { text: "Sort the imports.", description: [{ entry: entry.id, version: entry.version }] },
    publication: { repository: "example/project", baseBranch: "main", changeRequest: null }, reviewSources: ["delegated-agent"] }, ...changes });
  const give = async (client: Client, changes?: Record<string, unknown>): Promise<AutonomyGrant> => {
    const grant = grantOf(changes);
    await put(client.store, shared.grant, writeAutonomyGrant(grant));
    await add(client, grant.generation, { ...ENTRIES.given, grant: grant.id });
    return grant;
  };
  const standing = async ({ root, exec, store }: Client) => success(await readAutonomyStanding({ store, owner, checkoutRoot: root, exec, identity: "andrew" }));
  /** take each clone's changes to the other */
  const sync = async (): Promise<void> => {
    success(await h.a.store.push()); success(await h.b.store.pull());
    success(await h.b.store.push()); success(await h.a.store.pull());
  };
  return { ...shared, uid: owner.uid, log, head, input, stored, text, add, entriesOf, grantOf, give, standing, sync };
}
/** what `runErrand` gives */
export type RunErrand = Awaited<ReturnType<typeof runErrand>>;

/** a store that hears of a change after its caller read and before its next write, each change once */
export function hearing(store: Store, ...changes: readonly (() => Promise<void>)[]): Store {
  const left = [...changes];
  return new Proxy(store, { get: (target, name) => {
    if (name === "batch") return async (batch: Parameters<Store["batch"]>[0]) => { await left.shift()?.(); return target.batch(batch); };
    const value: unknown = Reflect.get(target, name);
    return typeof value === "function" ? value.bind(target) as unknown : value;
  } });
}

/** the kinds of record each batch of a store wrote, from now on */
export function watchBatches(store: Store): () => string[][] {
  const batch = vi.spyOn(store, "batch");
  return () => batch.mock.calls.map(([{ writes }]) => writes.map(({ reference }) => reference.kind));
}
