/** entry removals as a command records them: the entry leaves its list, and the write's provenance says why */
import { recordReferences, type RecordReference, type RemovalRecord, type StoreRecord } from "../../../src/lib/store/index.js";
import { renderStoreCommitMessage } from "../../../src/lib/store/commit-provenance.js";
import { expandStoredPath } from "../../../src/lib/store/stored-path.js";
import { makeGitExec, makeGitExecInput } from "../integration.js";
import type { ConformanceFixture } from "./fixture-contract.js";
import type { RefConformanceFixture } from "./ref-fixture.js";
import { seed, success, update } from "./suite-tools.js";

type ListKind = "personal/inbox" | "project-inbox/inbox" | "work-item/inbound";
const HEADINGS = { "personal/inbox": "Work Unit", "project-inbox/inbox": "Inbox", "work-item/inbound": "Inbound" } as const;

/** the bytes of a list that holds one entry for each ID */
export function listContent(kind: ListKind, ids: readonly string[]): string {
  return `## ${HEADINGS[kind]}\n${ids.map(id => `\n### **Concern ${id}**\n- _Created:_ \`2026-01-01\`\n- _Id:_ \`${id}\`\n\nProse\n`).join("")}`;
}

/** seed a list of `kind`; an inbound list belongs to `unit`, whose record must exist */
export function seedList(f: ConformanceFixture, kind: ListKind, ids: readonly string[], unit?: StoreRecord): Promise<StoreRecord> {
  const reference = unit ? recordReferences["work-item/inbound"](unit.reference.owner) : f.reference(kind);
  return seed(f, reference, listContent(kind, ids));
}

/** what a removal of `id` records, declined with a reason unless told otherwise */
export function removalRecord(list: RecordReference, id: string, fields: Partial<RemovalRecord> = {}): RemovalRecord {
  return { list, id, title: `Concern ${id}`, kind: "declined", reason: `No need for ${id}`, removedBy: "test-user", ...fields };
}

/** remove entries from a seeded list in one write that records each removal */
export async function removeEntries(f: ConformanceFixture, list: StoreRecord, removals: readonly RemovalRecord[]): Promise<StoreRecord> {
  const { reference } = list, removed = new Set(removals.map(({ id }) => id));
  const kind = reference.kind as ListKind;
  const kept = [...list.content.matchAll(/_Id:_ `([0-9a-f]{8})`/gu)].flatMap(([, id]) => id && !removed.has(id) ? [id] : []);
  const current = success(await f.store.read({ reference }));
  success(await f.store.batch({ writes: [{ action: "put", reference, expected: current.version, content: listContent(kind, kept) }],
    provenance: { verb: "entry-remove", lifecycleAction: "remove", removals: [...removals] } }));
  return success(await f.store.read({ reference }));
}

/** drop one entry from a list as a saved edit does, with no removal recorded */
export async function deleteByHand(f: ConformanceFixture, list: StoreRecord, keep: readonly string[]): Promise<void> {
  success(await f.store.write(update(f, list, listContent(list.reference.kind as ListKind, keep))));
}

/** commit onto a list's ref as a write at `date` did, keeping its tree; the message is the store's own unless given */
export async function plantRemovalCommit(f: RefConformanceFixture, list: RecordReference,
  planted: { date: Date; batchId: string; removals?: RemovalRecord[]; message?: string; ref?: string }): Promise<string> {
  const git = makeGitExec(f.root), ref = planted.ref ?? expandStoredPath(list, { registry: f.ports.registry }).ref;
  const parent = (await git("git", ["rev-parse", ref])).stdout, tree = (await git("git", ["rev-parse", `${ref}^{tree}`])).stdout;
  const message = planted.message ?? renderStoreCommitMessage({ verb: "entry-remove", lifecycleAction: "remove",
    ...planted.removals && { removals: planted.removals } }, list, planted.batchId, "test-user@machine");
  const person = `Fixture <fixture@example.test> ${String(planted.date.getTime() / 1000)} +0000`;
  const commit = (await makeGitExecInput(f.root)(["hash-object", "-t", "commit", "-w", "--stdin"],
    `tree ${tree}\nparent ${parent}\nauthor ${person}\ncommitter ${person}\n\n${message}`)).trim();
  await git("git", ["update-ref", ref, commit]);
  return commit;
}
