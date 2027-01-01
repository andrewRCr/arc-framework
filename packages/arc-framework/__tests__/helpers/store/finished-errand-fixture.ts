/** finished Errands archived with their autonomy log, and the same Errands archived without it */
import { createHash } from "node:crypto";
import { join } from "node:path";
import { serializeTransientIdentityRecord, TransientIdentityRecordSchema } from "../../../src/lib/errand/identity-record.js";
import { ArchiveQuarterSchema } from "../../../src/lib/kernel/index.js";
import {
  createDefaultRefStorePorts, createRefStore, OwnerIdentitySchema, recordReferences, type Mutation, type OwnerIdentity, type RecordReference, type Store,
} from "../../../src/lib/store/index.js";
import type { AutonomyEntry } from "../../../src/lib/store/kinds/autonomy-log/index.js";
import { MERGE_ENTRIES, withLogged } from "../../fixtures/merge-word-log.js";
import { makeGitExec } from "../integration.js";
import { entry } from "../inbox-harness.js";
import { copyPreparedRepository, PREPARED_REMOTE_PATH, prepareRepositoryTemplate, type PreparedRepositoryTemplate } from "../prepared-repository.js";
import { removeGitBackedDirs } from "../temp-repo.js";
import { createSmallProjectionTimingTemplate, type ProjectionTimingCounts } from "./ref-projection-timing.js";
import { success } from "./suite-tools.js";

type Put = Extract<Mutation, { action: "put" }>;
export type ErrandOwner = OwnerIdentity & { type: "work-item"; uid: string };

/** a quarter the timing fixture leaves empty, so that only these Errands fill it */
export const finishedQuarter = ArchiveQuarterSchema.parse("2026-q4");
export const finishedQuarterRef = `refs/arc/archive/${finishedQuarter}`;
const closing = { verb: "archive", lifecycleAction: "archive" };
const writing = { verb: "fixture", lifecycleAction: "seed" };
/** how many entries each seeded log holds, so the next one's index is this */
export const logEntries = 5;

/** the timing workload's smallest live work: a current unit, three more checkouts beside the primary one, and edges to look up */
const liveWork: ProjectionTimingCounts = {
  backlog: 4, active: 4, baselineArchived: 1, archived: 1, quarters: 1, archiveExtra: 0,
  lifecycle: { renamedBacklog: 2, small: { abandoned: 1, decomposed: 1 }, large: { abandoned: 1, decomposed: 1 } },
  workload: { slugWords: 24 }, linkedCheckouts: 4, windowWrites: 5,
};

function hex(seed: string, length: number): string {
  return createHash("sha256").update(seed).digest("hex").slice(0, length);
}

/** the claim each Errand here is opened under */
export function claimId(slug: string): string { return hex(`claim:${slug}`, 32); }

function logEntryId(owner: ErrandOwner, at: number): string { return hex(`log:${owner.name}:${String(at)}`, 8); }

/** two endings, the word given after them, the merge admitted on that word, and its landing. any later entry is one more ending. */
function logEntry(owner: ErrandOwner, at: number): AutonomyEntry {
  const { ending, word, mergeByWord, landed } = MERGE_ENTRIES;
  const entries: readonly AutonomyEntry[] = [ending, ending,
    { ...word, branch: `chore/${owner.name}`, endings: [logEntryId(owner, 0), logEntryId(owner, 1)] },
    { ...mergeByWord, word: logEntryId(owner, 2) }, landed];
  return entries[at] ?? ending;
}

/** add one entry to an Errand's log, each at its own index */
export function withLogEntry(owner: ErrandOwner, log: string | null, at: number): string {
  return withLogged(log, logEntryId(owner, at), logEntry(owner, at));
}

function autonomyLog(owner: ErrandOwner): string {
  return Array.from({ length: logEntries }).reduce<string | null>((log, _, at) => withLogEntry(owner, log, at), null) ?? "";
}

function errandContent(slug: string): string {
  return serializeTransientIdentityRecord(TransientIdentityRecordSchema.parse({ version: 3, kind: "errand", purpose: "errand", slug, claimId: claimId(slug),
    createdAt: "2026-12-22T00:00:00.000Z", updatedAt: "2026-12-22T00:00:00.000Z", branch: `chore/${slug}`, state: "open", savedHead: null,
    changeRequest: null, origin: "description", originEntry: null, intent: `Finish ${slug}.` }));
}

function create(reference: RecordReference, content: string): Put {
  return { action: "put", expected: null, reference, content };
}

/** open Errands with a description each and, where asked, the log that a merge on a word leaves */
export async function openErrands(store: Store, slugs: readonly string[], withRecords: boolean): Promise<ErrandOwner[]> {
  const opened = success(await store.batch({ provenance: writing, writes: slugs.map(slug => ({
    ...create(recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: slug })), errandContent(slug)),
    placement: { kind: "active" } })) }));
  const owners = opened.writes.map(({ reference: { owner } }) => {
    if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("An opened Errand needs a UID");
    return owner as ErrandOwner;
  });
  success(await store.batch({ provenance: writing, writes: owners.flatMap(owner => [
    create(recordReferences["work-item/description"](owner), `## Description\n\n${entry(hex(`entry:${owner.name}`, 8), `Finish ${owner.name}`)}\n`),
    // every record a finished Errand keeps for a comparison is created here, and nothing else names one
    ...withRecords ? [create(recordReferences["work-item/autonomy-log"](owner), autonomyLog(owner))] : [],
  ]) }));
  return owners;
}

/** close each Errand in a write of its own, as separate runs do, or all in one batch */
export async function closeErrands(store: Store, owners: readonly ErrandOwner[], options: { together?: boolean } = {}): Promise<void> {
  const writes = await Promise.all(owners.map(async (owner): Promise<Put> => {
    const { reference, version, content } = success(await store.read({ reference: recordReferences["work-item/record"](owner) }));
    return { action: "put", reference, expected: version, content, placement: { kind: "completed", quarter: finishedQuarter } };
  }));
  for (const batch of options.together === true ? [writes] : writes.map(write => [write])) {
    success(await store.batch({ writes: batch, provenance: closing }));
  }
}

/** the other clone of the state's remote, inside the repository that holds the remote */
export function otherClone(root: string): string { return join(root, ".arc-fixture", "other"); }

export function errandStore(checkoutRoot: string): Store {
  return createRefStore(createDefaultRefStorePorts({ checkoutRoot, backingRepository: async () => null }));
}

async function addOtherClone(root: string): Promise<void> {
  const clone = otherClone(root), git = makeGitExec(root);
  await git("git", ["clone", "--quiet", join(root, PREPARED_REMOTE_PATH), clone]);
  for (const [key, value] of [["arc.identity", "andrew"], ["remote.origin.arc-state", "push"], ["gc.auto", "0"],
    ["user.name", "Other Clone"], ["user.email", "other@example.test"]] as const) {
    await git("git", ["config", key, value], { cwd: clone });
  }
  await git("git", ["fetch", "--quiet", "origin", "refs/arc/*:refs/arc/*"], { cwd: clone });
}

/** the names of a set's finished Errands. a larger set holds every Errand of a smaller one. */
export function finishedNames(count: number): string[] {
  return Array.from({ length: count }, (_, at) => `finished-${String(at).padStart(4, "0")}`);
}

/** whether a set of finished Errands keeps the autonomy records, and how many Errands it holds */
export interface FinishedErrandSet { readonly count: number; readonly withRecords: boolean }

export type FinishedErrandFixture = Awaited<ReturnType<typeof createFinishedErrandTemplates>>;

/**
 * build one template for each set of finished Errands over the same live work, with the state published and a second
 * clone that holds all of it
 */
export async function createFinishedErrandTemplates(sets: readonly FinishedErrandSet[]) {
  const base = await createSmallProjectionTimingTemplate(liveWork);
  const templates: { set: FinishedErrandSet; template: PreparedRepositoryTemplate }[] = [];
  const cleanup = async () => {
    await removeGitBackedDirs(templates.map(({ template }) => template.root));
    await base.cleanup();
  };
  try {
    if (base.baseline.shape.kind !== "multi-clone") throw new Error("The finished Errands need linked checkouts");
    const shape = base.baseline.shape;
    for (const set of sets) {
      const template = await prepareRepositoryTemplate({ kind: "multi-clone", key: `finished-errands-${JSON.stringify(set)}` }, async () => {
        const root = await copyPreparedRepository(base.baseline, shape), store = errandStore(root);
        await closeErrands(store, await openErrands(store, finishedNames(set.count), set.withRecords), { together: true });
        success(await store.push());
        await addOtherClone(root);
        return root;
      });
      templates.push({ set, template });
    }
    return { owners: base.owners, counts: base.counts, templates, cleanup };
  } catch (error) { await cleanup(); throw error; }
}
