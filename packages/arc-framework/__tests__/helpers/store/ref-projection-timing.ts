/** Prepared native projection datasets cloned from producer-created state trees and creation receipts. */
import { timeStoreSetup } from "./profile-timing.js";
import { createHash, randomUUID } from "node:crypto";
import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { ArchiveQuarterSchema, SlugSchema, type Slug } from "../../../src/lib/kernel/index.js";
import { canonicalize } from "../../../src/lib/kernel/canonical/canonical-json.js";
import { createDefaultRefStorePorts, createRefStore, RecordReferenceSchema, CreatedOwnerSchema, BatchCreationReceiptSchema,
  compareCreatedOwners, type RecordReference } from "../../../src/lib/store/index.js";
import { renderStoreCommitMessage } from "../../../src/lib/store/commit-provenance.js";
import { appendStoreCreationReceipt } from "../../../src/lib/store/commit-creation-receipt.js";
import { prepareRepositoryTemplate, copyPreparedRepository, type PreparedRepositoryTemplate } from "../prepared-repository.js";
import { createRefTestRepository } from "./ref-plant.js";
import { success } from "./suite-tools.js";
import { configureEngineCheckout } from "./projection/engine-fixture.js";
import { createPrototype, projectReference, prototypeQuarter, provenance, readNativeTree, registryMetadataPath, registryRef,
  renamePrototype, retirePrototype, timingRegistryMetadataSchema, type BaseRole, type Prototype, type PrototypeCommit, type TreeFile } from "./ref-projection-timing-prototypes.js";
import { produceTimingWorkload, type TimingWorkloadCommit } from "./ref-projection-timing-workload.js";
import { createTimingCheckoutRepository, prepareTimingCheckouts, settleTimingCheckouts } from "./ref-projection-timing-checkouts.js";
import { seedTimingHandoffWindow } from "./ref-projection-timing-windows.js";
import { removeGitBackedDir } from "../temp-repo.js";

type Role = BaseRole | "renamed-backlog" | "abandoned" | "renamed-abandoned" | "decomposed" | "renamed-decomposed";
type WorkItemReference = RecordReference & { owner: { type: "work-item"; name: Slug; uid: string } };
type PrototypeStore = Parameters<typeof createPrototype>[0];
type PrototypePorts = Parameters<typeof createPrototype>[1];

interface EndedCounts {
  abandoned: number;
  decomposed: number;
  renamedAbandoned?: number;
  renamedDecomposed?: number;
}
/** stable coordinates for each generated owner */
export interface ProjectionTimingOwner {
  readonly role: Role;
  readonly reference: WorkItemReference;
  readonly quarter: string | null;
  readonly formerName?: Slug;
}

/** the optional lifecycle counts replace the baseline archive with ended units and share both stores' live counts */
export interface ProjectionTimingCounts {
  backlog: number;
  active: number;
  archived: number;
  quarters: number;
  archiveExtra: number;
  lifecycle?: { renamedBacklog: number; small: EndedCounts; large: EndedCounts };
  workload?: { slugWords: number };
  linkedCheckouts?: number;
  /** number of writes after the saved state, including the handoff itself */
  windowWrites?: number;
}

/** the pair used for latency measurements. renamed backlog units are included in the backlog total. */
export const projectionLatencyCounts: ProjectionTimingCounts = {
  backlog: 130, active: 20, archived: 1500, quarters: 8, archiveExtra: 0,
  lifecycle: {
    renamedBacklog: 60,
    small: { abandoned: 25, decomposed: 25, renamedDecomposed: 1 },
    large: { abandoned: 175, decomposed: 175, renamedAbandoned: 60, renamedDecomposed: 1 },
  },
  workload: { slugWords: 800 },
  linkedCheckouts: 20,
  windowWrites: 250,
};

class ImportStream {
  private readonly chunks: string[] = ["feature done\n"];
  private readonly blobs = new Map<string, number>();
  private mark = 0;
  blob(content: string): number {
    const previous = this.blobs.get(content);
    if (previous !== undefined) return previous;
    const mark = ++this.mark;
    this.chunks.push(`blob\nmark :${mark}\ndata ${Buffer.byteLength(content)}\n${content}\n`);
    this.blobs.set(content, mark);
    return mark;
  }
  commit(ref: string, files: readonly { path: string; mark: number }[], message: string, parent?: string): void {
    this.chunks.push(`commit ${ref}\ncommitter Projection Fixture <projection@example.test> 1767225600 +0000\ndata ${Buffer.byteLength(message)}\n${message}\n`);
    if (parent !== undefined) this.chunks.push(`from ${parent}\n`);
    this.chunks.push("deleteall\n");
    for (const file of files) this.chunks.push(`M 100644 :${file.mark} ${file.path}\n`);
    this.chunks.push("\n");
  }
  finish(): Buffer { return Buffer.from(this.chunks.join("") + "done\n"); }
}

export function timingId(kind: string, coordinate: string): string {
  const hex = createHash("sha256").update(`arc-projection-latency:${kind}:${coordinate}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function coordinates(counts: ProjectionTimingCounts, large: boolean): ProjectionTimingOwner[] {
  const { lifecycle } = counts;
  const ended = large ? lifecycle?.large : lifecycle?.small;
  const roles = [
    ["backlog", counts.backlog, lifecycle?.renamedBacklog ?? 0], ["active", counts.active, 0],
    ["archive", large || !lifecycle ? counts.archived : 0, 0],
    ["abandoned", ended?.abandoned ?? 0, ended?.renamedAbandoned ?? 0],
    ["decomposed", ended?.decomposed ?? 0, ended?.renamedDecomposed ?? 0],
  ] as const;
  return roles.flatMap(([role, count, renamedCount]) => Array.from({ length: count }, (_, i) => {
    const suffix = `${role}-${String(i).padStart(4, "0")}`;
    const name = SlugSchema.parse(`timing-${suffix}`);
    const uid = lifecycle ? timingId("owner", suffix) : randomUUID();
    const renamed = i < renamedCount && (role === "backlog" || role === "abandoned" || role === "decomposed");
    const quarter = role === "archive" ? ArchiveQuarterSchema.parse(`${2024 + Math.floor((i % counts.quarters) / 4)}-q${i % counts.quarters % 4 + 1}`) : null;
    return { role: renamed ? `renamed-${role}` : role, reference: workItemReference(name, uid), quarter,
      ...(renamed ? { formerName: SlugSchema.parse(`timing-former-${suffix}`) } : {}) };
  }));
}

function workItemReference(name: Slug, uid: string): WorkItemReference {
  return RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name, uid } }) as WorkItemReference;
}

async function createPrototypes(store: PrototypeStore, ports: PrototypePorts, counts: ProjectionTimingCounts) {
  const backlog = await createPrototype(store, ports, "backlog", 0);
  const active = await createPrototype(store, ports, "active", 0);
  const archive = await createPrototype(store, ports, "archive", 0);
  const prototypes = new Map<Role, Prototype>([["backlog", backlog], ["active", active], ["archive", archive]]);
  const expanded = counts.archiveExtra === 0 && counts.lifecycle ? archive : await createPrototype(store, ports, "archive", counts.archiveExtra);
  if (counts.lifecycle) {
    const createBacklog = (name: string) => createPrototype(store, ports, "backlog", 0, `prototype-${name}`);
    const createRenamed = async (role: string) => renamePrototype(store, ports,
      await createBacklog(`former-${role}`), SlugSchema.parse(`prototype-renamed-${role}`));
    prototypes.set("renamed-backlog", await createRenamed("backlog"));
    prototypes.set("abandoned", await retirePrototype(store, ports, await createBacklog("abandoned")));
    prototypes.set("renamed-abandoned", await retirePrototype(store, ports, await createRenamed("abandoned")));
    prototypes.set("decomposed", await retirePrototype(store, ports, await createBacklog("decomposed"), active));
    prototypes.set("renamed-decomposed", await retirePrototype(store, ports, await createRenamed("decomposed"), active));
  }
  return { prototypes, expanded };
}

function replaceCoordinates(prototype: Prototype, member: ProjectionTimingOwner, batches: ReadonlyMap<string, string>,
  successor?: ProjectionTimingOwner): (value: string) => string {
  const { name, uid } = member.reference.owner;
  const replacements = new Map([[prototype.uid, uid], [prototype.name, name], ...batches]);
  if (prototype.formerName && member.formerName) replacements.set(prototype.formerName, member.formerName);
  if (prototype.successor) {
    if (!successor) throw new Error("A decomposition needs a live successor in the fixture");
    replacements.set(prototype.successor.uid, successor.reference.owner.uid);
    replacements.set(prototype.successor.name, successor.reference.owner.name);
  }
  if (member.quarter) replacements.set(prototypeQuarter, member.quarter);
  return value => {
    for (const [source, destination] of replacements) value = value.replaceAll(source, destination);
    return value;
  };
}

class RegistryTree {
  private readonly files: Map<string, string>;
  private readonly metadata;

  constructor(files: readonly TreeFile[]) {
    this.files = new Map(files.map(({ path, content }) => [path, content]));
    const control = this.files.get(registryMetadataPath);
    if (control === undefined) throw new Error("Missing timing registry metadata");
    this.metadata = timingRegistryMetadataSchema.parse(JSON.parse(control));
  }

  add(entries: NonNullable<PrototypeCommit["registry"]>, clone: (value: string) => string): void {
    for (const { path, content } of entries.files) this.files.set(clone(path), clone(content));
    const metadata = timingRegistryMetadataSchema.parse(JSON.parse(clone(JSON.stringify(entries.metadata))));
    Object.assign(this.metadata.formats, metadata.formats);
    if (metadata.lineage) Object.assign(this.metadata.lineage ??= {}, metadata.lineage);
    if (metadata.lineageFormerSlugs) Object.assign(this.metadata.lineageFormerSlugs ??= {}, metadata.lineageFormerSlugs);
  }

  commit(stream: ImportStream, message: string): void {
    this.files.set(registryMetadataPath, canonicalize(this.metadata));
    stream.commit(registryRef, [...this.files].map(([path, content]) => ({ path, mark: stream.blob(content) })), message);
  }
}

function importStream(owners: readonly ProjectionTimingOwner[], prototypes: ReadonlyMap<Role, Prototype>, registry: readonly TreeFile[],
  registryMessage: string, deterministic: boolean): Buffer {
  const stream = new ImportStream();
  const registryTree = new RegistryTree(registry);
  registryTree.commit(stream, registryMessage);
  const groups = new Map<string, ProjectionTimingOwner[]>();
  for (const owner of owners) {
    const key = owner.quarter ?? owner.role;
    const group = groups.get(key);
    if (group) group.push(owner);
    else groups.set(key, [owner]);
  }
  const live = owners.filter(owner => ["backlog", "renamed-backlog", "active"].includes(owner.role));
  const decomposed = owners.filter(owner => owner.role === "decomposed" || owner.role === "renamed-decomposed");
  const successors = new Map(decomposed.map((owner, i) => [owner, live[i % live.length]]));
  for (const [key, members] of groups) {
    const first = members[0];
    const prototype = first && prototypes.get(first.role);
    if (first === undefined || prototype === undefined) throw new Error(`Missing timing group prototype for ${key}`);
    importGroup(stream, registryTree, members, prototype, successors, deterministic ? key : undefined);
  }
  return stream.finish();
}

function importGroup(stream: ImportStream, registry: RegistryTree, members: readonly ProjectionTimingOwner[], prototype: Prototype,
  successors: ReadonlyMap<ProjectionTimingOwner, ProjectionTimingOwner | undefined>, groupKey?: string): void {
  const batches = new Map(prototype.commits.map(commit => [commit.batchId,
    groupKey === undefined ? randomUUID() : timingId("batch", `${groupKey}:${members.length}:${commit.action}`)]));
  const first = members[0];
  if (first === undefined) throw new Error("Empty timing group");
  const clones = members.map(member => replaceCoordinates(prototype, member, batches, successors.get(member)));
  const ended = first.quarter !== null || prototype.commits.some(stage => stage.action === "abandon" || stage.action === "decompose");
  for (const commit of prototype.commits) {
    const batchId = batches.get(commit.batchId);
    if (batchId === undefined) throw new Error("Missing timing batch");
    const reference = ({ reference, formerName }: ProjectionTimingOwner) => commit.action === "seed" && formerName
      ? workItemReference(formerName, reference.owner.uid) : reference;
    const receipt = BatchCreationReceiptSchema.parse({ schemaVersion: 1, batchId,
      createdOwners: commit.action === "seed" ? members.map(member => CreatedOwnerSchema.parse(reference(member))).sort(compareCreatedOwners) : [] });
    const message = (subject: RecordReference) => appendStoreCreationReceipt(
      renderStoreCommitMessage({ ...provenance, lifecycleAction: commit.action }, subject, batchId), receipt);
    const archived: { path: string; mark: number }[] = [];
    for (const [i, member] of members.entries()) {
      const clone = clones[i];
      if (clone === undefined) throw new Error("Missing timing clone coordinates");
      const files = commit.files.map(file => ({ path: clone(file.path), mark: stream.blob(clone(file.content)) }));
      // write every stage on the same history ref for ended owners, so fast-import links their commits
      stream.commit(`refs/arc/${ended ? "history/work" : "work"}/${member.reference.owner.uid}`, files, message(reference(member)));
      if (member.quarter !== null) archived.push(...files.map(file => ({ ...file,
        path: `${String(i + 1).padStart(2, "0")}_${member.reference.owner.name}/${file.path}` })));
      if (commit.registry) registry.add(commit.registry, clone);
    }
    if (first.quarter !== null) stream.commit(`refs/arc/archive/${first.quarter}`, archived, message(reference(first)));
    if (commit.registry) registry.commit(stream, message(reference(first)));
  }
}

function workloadStream(commits: readonly TimingWorkloadCommit[]): Buffer {
  const stream = new ImportStream();
  for (const { ref, files, message, parent } of commits) {
    stream.commit(ref, files.map(file => ({ path: file.path, mark: stream.blob(file.content) })), message, parent);
  }
  return stream.finish();
}

async function prepareTimingWorkload(input: Buffer, small: readonly ProjectionTimingOwner[], slugWords: number): Promise<Buffer> {
  const staging = await createRefTestRepository("files", "sha1");
  try {
    await staging.exec("git", ["config", "arc.identity", "andrew"]);
    const ports = createDefaultRefStorePorts({ checkoutRoot: staging.root, backingRepository: async () => null });
    await ports.rawExec(["fast-import", "--quiet"], { input });
    return workloadStream(await produceTimingWorkload(ports, small, slugWords, timingId));
  } finally {
    await staging.cleanup();
  }
}

const TIMING_DOMAIN_RULES = [
  ["DEV-RULES.ARC.md", new URL("../../../arc/system/rules/DEV-RULES.ARC.md", import.meta.url)],
  ["DEV-RULES.PROJECT.md", new URL("../../../arc/system/rules/DEV-RULES.PROJECT.md", import.meta.url)],
] as const;

async function installTimingDomainRules(root: string): Promise<string> {
  const directory = ".arc/system/rules";
  await mkdir(join(root, directory), { recursive: true });
  for (const [file, source] of TIMING_DOMAIN_RULES) await copyFile(source, join(root, directory, file));
  return directory;
}

interface ProjectionTimingTemplate {
  baseline: PreparedRepositoryTemplate;
  owners: ProjectionTimingOwner[];
  counts: ProjectionTimingCounts;
  buildMs: { shared: number; baseline: number; archive?: number };
  cleanup: () => Promise<void>;
}

/** build paired templates from native state. with lifecycle counts, owners describes the larger store. */
export async function createProjectionTimingTemplates(overrides: Partial<ProjectionTimingCounts> = {}): Promise<
  ProjectionTimingTemplate & { archive: PreparedRepositoryTemplate }
> {
  return timeStoreSetup(async () => {
    const { archive, ...small } = await buildProjectionTimingTemplates(overrides, true);
    if (archive === undefined) throw new Error("The larger timing template was not built");
    return { ...small, archive };
  });
}

/** build only the smaller template, for a suite that measures that size alone. owners still describes the larger store. */
export async function createSmallProjectionTimingTemplate(overrides: Partial<ProjectionTimingCounts> = {}): Promise<ProjectionTimingTemplate> {
  const { baseline, owners, counts, buildMs, cleanup } = await buildProjectionTimingTemplates(overrides, false);
  return { baseline, owners, counts, buildMs, cleanup };
}

async function buildProjectionTimingTemplates(overrides: Partial<ProjectionTimingCounts>, withLarge: boolean): Promise<
  ProjectionTimingTemplate & { archive?: PreparedRepositoryTemplate }
> {
  const counts: ProjectionTimingCounts = { backlog: 140, active: 20, archived: 480, quarters: 4,
    archiveExtra: overrides.lifecycle ? 0 : 124, ...overrides };
  if (counts.windowWrites !== undefined && (counts.workload === undefined || !counts.linkedCheckouts)) {
    throw new Error("The timing windows need the live workload and linked checkouts");
  }
  const startedAt = performance.now();
  const producer = await createRefTestRepository("files", "sha1");
  const repositories: { cleanup: () => Promise<void> }[] = [];
  const cleanup = async () => { for (const repository of repositories.reverse()) await repository.cleanup(); };
  try {
    await producer.exec("git", ["config", "arc.identity", "andrew"]);
    const deterministic = counts.lifecycle !== undefined;
    const ports = createDefaultRefStorePorts({ checkoutRoot: producer.root, backingRepository: async () => null });
    // the init message carries the actor, which normally contains a random per-repository machine ID
    const store = createRefStore(deterministic ? { ...ports, actor: async identity => `${identity}@projection-fixture` } : ports);
    const init = { verb: "init", lifecycleAction: "create" };
    const projectId = deterministic ? timingId("project", "identity") : randomUUID();
    const created = success(await store.batch({ writes: [{ action: "put", expected: null,
      reference: projectReference, content: JSON.stringify({ projectId }) }], provenance: init }));
    const registry = await readNativeTree(ports, registryRef);
    const sourceMessage = new TextDecoder().decode((await ports.rawExec(["show", "-s", "--format=%B", registryRef])).stdout);
    const registryMessage = deterministic ? sourceMessage.replaceAll(created.batchId, timingId("batch", "registry:init")) : sourceMessage;
    const { prototypes, expanded } = await createPrototypes(store, ports, counts);
    const owners = coordinates(counts, true);
    const small = deterministic ? coordinates(counts, false) : owners;
    const live = small.filter(member => member.role === "backlog" || member.role === "renamed-backlog" || member.role === "active");
    const workload = counts.workload === undefined ? undefined : await prepareTimingWorkload(
      importStream(live, prototypes, registry, registryMessage, deterministic), small, counts.workload.slugWords,
    );
    const build = async (large: boolean): Promise<PreparedRepositoryTemplate> => {
      const key = `projection-${large ? "large" : "baseline"}-${JSON.stringify(counts)}`;
      return prepareRepositoryTemplate({ kind: counts.linkedCheckouts === undefined ? "plain" : "multi-clone", key }, async () => {
        const repository = counts.linkedCheckouts === undefined ? await createRefTestRepository("files", "sha1")
          : await createTimingCheckoutRepository();
        repositories.push(repository);
        await configureEngineCheckout(repository.root);
        const tracked = [".gitignore", ".arc/user/.npmignore"];
        if (counts.linkedCheckouts !== undefined) tracked.push(await installTimingDomainRules(repository.root));
        await repository.exec("git", ["add", ...tracked]);
        await repository.exec("git", ["commit", "-m", "Seed projection policy"]);
        const target = createDefaultRefStorePorts({ checkoutRoot: repository.root, backingRepository: async () => null });
        const roles = large ? new Map(prototypes).set("archive", expanded) : prototypes;
        const members = large ? owners : small;
        await target.rawExec(["fast-import", "--quiet"], { input: importStream(members, roles, registry, registryMessage, deterministic) });
        if (workload !== undefined) await target.rawExec(["fast-import", "--quiet"], { input: workload });
        if (counts.linkedCheckouts !== undefined) {
          const windowWrites = counts.windowWrites;
          await prepareTimingCheckouts(repository, createRefStore(target), members, counts.linkedCheckouts,
            windowWrites === undefined ? undefined : checkout =>
              seedTimingHandoffWindow(target, repository.exec, checkout, members, windowWrites, timingId));
        }
        return repository.root;
      });
    };
    const baselineStart = performance.now();
    const baseline = await build(false);
    const baselineEnd = performance.now();
    const buildMs: ProjectionTimingTemplate["buildMs"] = { shared: baselineStart - startedAt, baseline: baselineEnd - baselineStart };
    if (!withLarge) return { baseline, owners, counts, buildMs, cleanup };
    const archive = await build(true);
    buildMs.archive = performance.now() - baselineEnd;
    return { baseline, archive, owners, counts, buildMs, cleanup };
  } catch (error) { await cleanup(); throw error; }
  finally { await producer.cleanup(); }
}

/** copy and relocate the fixture, optionally leaving the current unit's projection at its handoff state */
export async function copyProjectionTimingRepository(template: PreparedRepositoryTemplate, options: { longIdle?: boolean } = {}): Promise<string> {
  return timeStoreSetup(async () => {
    if (template.shape.kind !== "plain" && template.shape.kind !== "multi-clone") {
      throw new Error("Unexpected prepared projection timing repository shape");
    }
    if (options.longIdle && template.shape.kind !== "multi-clone") throw new Error("A long-idle copy needs linked checkouts");
    const root = await copyPreparedRepository(template, template.shape);
    try {
      if (template.shape.kind === "multi-clone") await settleTimingCheckouts(root, options.longIdle);
      return root;
    } catch (error) {
      await removeGitBackedDir(root);
      throw error;
    }
  });
}
