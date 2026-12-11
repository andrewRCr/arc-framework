/** Native trees and registry entries emitted by the store for each fixture role. */
import { z } from "zod";
import { setMetaBranch } from "../../../src/lib/active/meta-reader.js";
import { ArchiveQuarterSchema, SlugSchema, type Slug } from "../../../src/lib/kernel/index.js";
import { createDefaultRefStorePorts, createRefStore, RecordReferenceSchema, StoredUidSchema, recordReferences,
  type Mutation, type WritePlacement } from "../../../src/lib/store/index.js";
import { writeLineageRecord } from "../../../src/lib/store/kinds/lineage/index.js";
import { expandStoredPath } from "../../../src/lib/store/stored-path.js";
import { makeMetaFixture } from "../meta-fixture.js";
import { success } from "./suite-tools.js";

type PrototypePorts = ReturnType<typeof createDefaultRefStorePorts>;
export type BaseRole = "backlog" | "active" | "archive";
export interface TreeFile { path: string; content: string }
export interface RegistryEntries {
  files: TreeFile[];
  metadata: z.infer<typeof timingRegistryMetadataSchema>;
}
export interface PrototypeCommit {
  action: "seed" | "rename" | "abandon" | "decompose";
  batchId: string;
  files: TreeFile[];
  registry?: RegistryEntries;
}
export interface Prototype {
  name: Slug;
  uid: string;
  commits: PrototypeCommit[];
  formerName?: Slug;
  successor?: Pick<Prototype, "name" | "uid">;
}

export const provenance = { verb: "fixture", lifecycleAction: "seed" };
export const projectReference = RecordReferenceSchema.parse({ kind: "project-registry/identity", owner: { type: "project", name: "project" } });
// Only these fields receive owner-specific contributions when registry trees are combined.
export const timingRegistryMetadataSchema = z.looseObject({
  formats: z.record(z.string(), z.number()),
  lineage: z.record(StoredUidSchema, SlugSchema).optional(),
  lineageFormerSlugs: z.record(StoredUidSchema, z.array(SlugSchema)).optional(),
});
const registryHome = expandStoredPath(projectReference);
export const registryRef = registryHome.ref;
export const registryMetadataPath = registryHome.metadataPath;
export const prototypeQuarter = "2024-q1";
export const TIMING_ACTIVE_STATE = "Active";

export async function readNativeTree(ports: PrototypePorts, ref: string): Promise<TreeFile[]> {
  const listing = new TextDecoder().decode((await ports.rawExec(["ls-tree", "-r", "--format=%(objectname)%x09%(path)", ref])).stdout)
    .trim().split("\n").filter(Boolean).map(line => line.split("\t"));
  if (listing.length === 0) return [];
  const bytes = Buffer.from((await ports.rawExec(["cat-file", "--batch"], { input: Buffer.from(listing.map(row => row[0]).join("\n") + "\n") })).stdout);
  let offset = 0;
  return listing.map(row => {
    const end = bytes.indexOf(10, offset), header = bytes.subarray(offset, end).toString("utf8").split(" ");
    if (end < offset || header[1] !== "blob" || row[1] === undefined) throw new Error("Invalid native prototype blob stream");
    const length = Number(header[2]), start = end + 1;
    if (!Number.isSafeInteger(length) || length < 0 || start + length >= bytes.length) throw new Error("Truncated native prototype blob stream");
    offset = start + length + 1;
    return { path: row[1], content: bytes.subarray(start, start + length).toString("utf8") };
  });
}

export async function createPrototype(store: ReturnType<typeof createRefStore>, ports: ReturnType<typeof createDefaultRefStorePorts>,
  role: BaseRole, extras: number, name = `prototype-${role}-${extras}`): Promise<Prototype> {
  const reference = RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name } });
  const placement: WritePlacement = role === "archive" ? { kind: "completed", quarter: ArchiveQuarterSchema.parse(prototypeQuarter) }
    : role === "backlog" ? { kind: "backlog", commitment: "planned" } : { kind: "active" };
  const meta = makeMetaFixture(name, { state: role === "archive" ? "Shipped" : role === "backlog" ? "Planning" : TIMING_ACTIVE_STATE,
    owner: "andrew", workClass: "Light", priority: "P1", currentWorkflow: role === "active" ? "process-task-loop" : null });
  const writes: Mutation[] = [{ action: "put", expected: null, reference,
    content: role === "active" ? setMetaBranch(meta, `feat/${name}`)
      : role === "archive" ? meta + "\nArchive context.\n" + "Stored archive context. ".repeat(1500) + "\n" : meta, placement }];
  if (role !== "archive") writes.push({ action: "put", expected: null,
    reference: RecordReferenceSchema.parse({ kind: "work-item/notes", owner: reference.owner }), content: "Opening.\nStored notes.\nClosing.\n" });
  for (let i = 0; i < extras; i++) writes.push({ action: "put", expected: null,
    reference: RecordReferenceSchema.parse({ kind: "work-item/companion", owner: reference.owner, key: `extra-${String(i).padStart(4, "0")}` }),
    content: `Archived companion ${i}.\n` });
  const result = success(await store.batch({ writes, provenance })), owner = result.writes[0]?.reference.owner;
  if (owner?.type !== "work-item" || owner.uid === undefined) throw new Error("Native projection prototype has no generation");
  return { name: owner.name, uid: owner.uid, commits: [{ action: "seed", batchId: result.batchId,
    files: await readNativeTree(ports, `refs/arc/${role === "archive" ? "history/work" : "work"}/${owner.uid}`) }] };
}

async function registryEntries(ports: PrototypePorts, uid: string): Promise<RegistryEntries> {
  const tree = await readNativeTree(ports, registryRef);
  const control = tree.find(file => file.path === registryMetadataPath);
  if (control === undefined) throw new Error("Native timing registry has no metadata");
  const { formats, lineage, lineageFormerSlugs } = timingRegistryMetadataSchema.parse(JSON.parse(control.content));
  return { files: tree.filter(file => file.path.includes(uid)),
    metadata: {
      formats: Object.fromEntries(Object.entries(formats).filter(([key]) => key.includes(uid))),
      ...(lineage?.[uid] === undefined ? {} : { lineage: { [uid]: lineage[uid] } }),
      ...(lineageFormerSlugs?.[uid] === undefined ? {} : { lineageFormerSlugs: { [uid]: lineageFormerSlugs[uid] } }),
    } };
}

export async function renamePrototype(store: ReturnType<typeof createRefStore>, ports: PrototypePorts,
  prototype: Prototype, name: Slug): Promise<Prototype> {
  const { uid } = prototype;
  const reference = RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: prototype.name, uid } });
  const record = success(await store.read({ reference }));
  const renamed = recordReferences["work-item/meta"]({ ...reference.owner, name });
  const result = success(await store.batch({ writes: [{ action: "put", expected: record.version, reference: renamed,
    placement: { kind: "backlog", commitment: "planned" },
    content: record.content.replaceAll(prototype.name, name) }],
    provenance: { verb: "fixture", lifecycleAction: "rename" } }));
  const commit: PrototypeCommit = { action: "rename", batchId: result.batchId,
    files: await readNativeTree(ports, `refs/arc/work/${uid}`), registry: await registryEntries(ports, uid) };
  return { ...prototype, name, formerName: prototype.name, commits: [...prototype.commits, commit] };
}

export async function retirePrototype(store: ReturnType<typeof createRefStore>, ports: PrototypePorts,
  prototype: Prototype, successor?: Prototype): Promise<Prototype> {
  const { name, uid } = prototype;
  const reference = RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name, uid } });
  const record = success(await store.read({ reference }));
  const action = successor === undefined ? "abandon" : "decompose";
  const result = success(await store.batch({ writes: [
    { action: "put", expected: null, reference: recordReferences["lineage/transition"](reference.owner),
      content: writeLineageRecord({ schemaVersion: 2, origin: { name, uid }, kind: action, incoming: [],
        ...(successor === undefined ? { successors: [], retiredBranches: [] } :
          { successors: [{ name: successor.name, uid: successor.uid }], outgoing: [] }) }) },
    { action: "remove", expected: record.version, reference },
  ], provenance: { verb: "fixture", lifecycleAction: action } }));
  const commit: PrototypeCommit = { action, batchId: result.batchId,
    files: await readNativeTree(ports, `refs/arc/history/work/${uid}`), registry: await registryEntries(ports, uid) };
  return { ...prototype, successor, commits: [...prototype.commits, commit] };
}
