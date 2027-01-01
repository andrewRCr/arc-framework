/** finished Errands archived with their autonomy grant and log, and the same Errands archived without them */
import { createHash } from "node:crypto";
import { join } from "node:path";
import { serializeTransientIdentityRecord, TransientIdentityRecordSchema } from "../../../src/lib/errand/identity-record.js";
import { ArchiveQuarterSchema, canonicalDigest, SlugSchema } from "../../../src/lib/kernel/index.js";
import {
  createDefaultRefStorePorts, createRefStore, OwnerIdentitySchema, recordReferences, type Mutation, type OwnerIdentity, type RecordReference, type Store,
} from "../../../src/lib/store/index.js";
import { writeAutonomyGrant } from "../../../src/lib/store/kinds/autonomy/index.js";
import { addAutonomyEntry, type AutonomyEntry } from "../../../src/lib/store/kinds/autonomy-log/index.js";
import { wholeGrant } from "../../fixtures/autonomy-grant.js";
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
export const logEntries = 10;

/** the timing workload's smallest live work: a current unit, three more checkouts beside the primary one, and edges to look up */
const liveWork: ProjectionTimingCounts = {
  backlog: 4, active: 4, baselineArchived: 1, archived: 1, quarters: 1, archiveExtra: 0,
  lifecycle: { renamedBacklog: 2, small: { abandoned: 1, decomposed: 1 }, large: { abandoned: 1, decomposed: 1 } },
  workload: { slugWords: 24 }, linkedCheckouts: 4, windowWrites: 5,
};

function hex(seed: string, length: number): string {
  return createHash("sha256").update(seed).digest("hex").slice(0, length);
}

function claimId(slug: string): string { return hex(`claim:${slug}`, 32); }

/** one Errand's grant with every term, and a confirmation as long as a person is shown */
function autonomyGrant(owner: ErrandOwner): string {
  const sentence = "I hand over the commits, the push of this branch and its review passes, up to the merge ask. ";
  const text = sentence.repeat(Math.ceil(1500 / sentence.length)).slice(0, 1500);
  const { coordinates } = wholeGrant();
  return writeAutonomyGrant(wholeGrant({ id: grantId(owner), generation: logEntryId(owner, 0), spanStart: hex(`start:${owner.name}`, 40),
    subject: { kind: "errand", slug: SlugSchema.parse(owner.name), uid: owner.uid, claimId: claimId(owner.name) },
    confirmation: { id: canonicalDigest(text), text },
    coordinates: { ...coordinates, concern: { text: `Finish ${owner.name}.`, description: [{ entry: hex(`entry:${owner.name}`, 8), version: `v1:${hex(`version:${owner.name}`, 16)}` }] } } }));
}

function grantId(owner: ErrandOwner): string { return hex(`grant:${owner.name}`, 8); }

function logEntryId(owner: ErrandOwner, at: number): string { return hex(`log:${owner.name}:${String(at)}`, 8); }

/** add one entry to an Errand's log: first the change that gives its grant, then the acts released under it */
export function withLogEntry(owner: ErrandOwner, log: string | null, at: number): string {
  const entry: AutonomyEntry = at === 0 ? { type: "change", kind: "given", grant: grantId(owner), verb: "arc autonomy set", reason: "The person said so." }
    : { type: "act", kind: "commit", namedBy: "commit", target: { parent: hex(`commit:${owner.name}:${String(at)}`, 40) }, generation: logEntryId(owner, 0) };
  const added = addAutonomyEntry(log, entry, { at: new Date(Date.UTC(2026, 11, 23, 0, at)), random: () => Number.parseInt(logEntryId(owner, at), 16) / 2 ** 32 });
  if (added.status === "refused") throw new Error(added.condition);
  return added.log;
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

/** open Errands with a description each and, where asked, the grant and log that a run under one leaves */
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
    ...withRecords ? [create(recordReferences["work-item/autonomy-grant"](owner), autonomyGrant(owner)),
      create(recordReferences["work-item/autonomy-log"](owner), autonomyLog(owner))] : [],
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

/** whether a set of finished Errands keeps the two autonomy records, and how many Errands it holds */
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
        const slugs = Array.from({ length: set.count }, (_, at) => `finished-${String(at).padStart(4, "0")}`);
        await closeErrands(store, await openErrands(store, slugs, set.withRecords), { together: true });
        success(await store.push());
        await addOtherClone(root);
        return root;
      });
      templates.push({ set, template });
    }
    return { owners: base.owners, counts: base.counts, templates, cleanup };
  } catch (error) { await cleanup(); throw error; }
}
