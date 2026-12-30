/** Full projection and recovery over real linked worktrees and the reference backend. */
import { createErrandAdoptionFixture } from "../../../helpers/store/projection/adoption-fixture.js";
import { cohortDoc } from "../../../helpers/store/cohort-rule-input.js";
import { makeMetaFixture } from "../../../helpers/meta-fixture.js";
import { createKindRegistry } from "../../../../src/lib/store/registry.js";
import { PRODUCTION_REGISTRATIONS } from "../../../../src/lib/store/kinds/registrations.js";
import { Command } from "commander";
import { registerProjectionHooks } from "../../../../src/lib/store/projection/command-hooks.js";
import { bindSpawnMaterialization, materializeSpawnedProjection } from "../../../../src/lib/store/projection/spawn-materialization.js";
import { ProjectionPartitionMismatch, projectionIndexGroup, stringifyProjectionJson } from "../../../../src/lib/store/projection/index-memory.js";
import { acquireAdvisoryLock, releaseAdvisoryLockConfirmed, type AdvisoryLockHandle } from "../../../../src/lib/advisory-lock.js";
import { ADVISORY_LEASE_DURATION_MS } from "../../../../src/lib/renewable-lease.js";
import { access, chmod, constants, mkdtemp, mkdir, readdir, readFile, rename, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createEngineFixture, configureEngineCheckout, overrideEngineStore } from "../../../helpers/store/projection/engine-fixture.js";
import { createTempRepoCore, removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { createReferenceFixture } from "../../../helpers/store/reference-fixture.js";
import { seed, success, update } from "../../../helpers/store/suite-tools.js";
import { boundWorkUnitSubject } from "../../../helpers/store/bound-checkout.js";
import { OwnerIdentitySchema, RecordReferenceSchema, recordReferences } from "../../../../src/lib/store/identity.js";
import { resolveWorktreeMarkerPath, writeWorktreeMarker } from "../../../../src/lib/git/worktree-marker.js";
import { createProjectionEnginePorts } from "../../../../src/lib/store/projection/engine-ports.js";
import { readProjectionConfiguration } from "../../../../src/lib/store/projection/configuration.js";
import { locateProjection } from "../../../../src/lib/store/projection/location.js";
import { bindProjectionRoot } from "../../../../src/lib/store/projection/engine-binding.js";
import { beginProjectionCommand, projectionProcessState } from "../../../../src/lib/store/projection/process-state.js";
import { createHistoryMemo } from "../../../../src/lib/store/projection/base-recovery.js";
import { PROJECTION_LOCK_FILE, withProjectionLock } from "../../../../src/lib/store/projection/lock.js";
import { startProjection } from "../../../../src/lib/store/projection/engine.js";
import { writeBackProjectionFiles } from "../../../../src/lib/store/projection/engine-files.js";
import { materializeProjectionRoot } from "../../../../src/lib/store/projection/materialization.js";
import { restoreSyncProjection } from "../../../../src/lib/store/projection/sync-materialization.js";
import { parseStampedFile, renderStampedFile } from "../../../../src/lib/store/projection/stamp.js";
import type { ProjectionIndex } from "../../../../src/lib/store/projection/index-schema.js";
import type { ProjectionSource } from "../../../../src/lib/store/projection/record-source.js";
import { PERSONAL_NPM_IGNORE_CONTENT } from "../../../../src/lib/personal-npm-ignore.js";
import { PROJECTION_INDEX_FILE, readProjectionIndex, type ProjectionIndexHeader } from "../../../../src/lib/store/projection/index-file.js";
import { nameAsideFile, createStagedFile } from "../../../../src/lib/store/projection/aside.js";
import { commitProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import { projectionSelectionResult } from "../../../../src/lib/store/projection/selection.js";
import { readProjectionStatus } from "../../../../src/lib/store/projection/status.js";
import { saveProjectionChanges } from "../../../../src/lib/store/projection/save-changed.js";
import { endProjection } from "../../../../src/lib/store/projection/engine.js";
import { gitBlobId } from "../../../../src/lib/store/projection/blob-id.js";
import { evidenceHeldProjectionMark, projectionEntryForRecord, withheldProjectionMark } from "../../../../src/lib/store/projection/materialization-file.js";
import { readStat } from "../../../../src/lib/store/projection/change-detection.js";
import { StoreRefusalSchema } from "../../../../src/lib/store/refusal.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../../../src/lib/kernel/index.js";
import { timeLimit } from "../../../helpers/time-limit.js";

const directories: string[] = [];
afterEach(async () => { await removeGitBackedDirs(directories.splice(0)); });

async function fixture() {
  beginProjectionCommand();
  const h = await createEngineFixture(directories, { kind: "work-item/notes", path: ".arc/active/current/notes-work-item-one.md",
    registryOverrides: { "cohort/document": { parser: createKindRegistry(PRODUCTION_REGISTRATIONS)["cohort/document"].parser } } });
  const primary = success(await h.store.read({ reference: recordReferences["work-item/meta"](h.record.reference.owner) }));
  await rm(resolveWorktreeMarkerPath(h.checkout));
  await h.exec("git", ["commit", "--allow-empty", "-m", "initial"], { cwd: h.checkout });
  const parent = await mkdtemp(join(tmpdir(), "arc-materialization-")); directories.push(parent);
  const checkout = join(parent, "target");
  await h.exec("git", ["worktree", "add", "-b", "materialized-target", checkout], { cwd: h.checkout });
  await configureEngineCheckout(checkout);
  await writeWorktreeMarker(checkout, { spawnedByArc: true, spawningIdentity: "andrew", createdAt: new Date(0).toISOString(),
    createdFor: boundWorkUnitSubject(primary) });
  const ports = createProjectionEnginePorts(checkout);
  const location = await locateProjection(checkout, ports);
  const configuration = await readProjectionConfiguration(ports.exec, checkout);
  return { h, primary, checkout, ports, location, configuration };
}

async function materialize(target: Awaited<ReturnType<typeof fixture>>, options: { source?: ProjectionSource } = {}) {
  const source = options.source ?? target.h.store;
  const version = success(await source.version());
  return withProjectionLock(target.location, async session => {
    const root = await bindProjectionRoot({ ...target, store: target.h.store, actor: "andrew@fixture", history: createHistoryMemo(target.h.store), session, register: true });
    try { return await materializeProjectionRoot({ root, source, configuration: target.configuration, version, index: null }); }
    finally { root.checkpoint = null; }
  });
}

it("keeps an incomplete rebuild retryable while installing unrelated records", async () => {
  const target = await fixture();
  const command = { checkout: target.checkout, store: target.h.store };
  expect(await materialize(target)).toMatchObject({ status: "done", value: { kind: "materialized" } });
  const personal = await seed(target.h, RecordReferenceSchema.parse({ kind: "personal/document",
    owner: { type: "person", name: "andrew" }, key: "scratch/independent.md" }), "Independent arrival.\n");
  const revised = target.h.record.content + "\nUpdated stored notes.\n";
  success(await target.h.store.write(update(target.h, target.h.record, revised)));
  const refusal = StoreRefusalSchema.parse({ code: "namespace-corrupt", class: "terminal", namespace: "refs/arc/project/work-items",
    condition: "Work-item inventory unavailable.", remedy: { text: "Repair the inventory and retry." } });
  const source = overrideEngineStore(target.h.store, { list: input => input.family === "work-item"
    ? Promise.resolve({ status: "refused", refusal }) : target.h.store.list(input) });
  await rm(join(target.location.stateDir, "index"));
  expect(await startProjection({ ...command, store: source })).toMatchObject({ kind: "ready" });
  await endProjection({ ...command, store: source });
  expect((await settledIndex(target)).state).toBeNull();
  const notes = join(target.checkout, ".arc/active/current/notes-work-item-one.md");
  expect(parseStampedFile(await readFile(notes, "utf8")).content).toBe(target.h.record.content);
  expect(parseStampedFile(await readFile(join(target.checkout, ".arc/user/andrew/scratch/independent.md"), "utf8")).content).toBe(personal.content);
  const version = success(await target.h.store.version());
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  await endProjection(command);
  expect((await settledIndex(target)).state).toBe(version);
  expect(parseStampedFile(await readFile(notes, "utf8")).content).toBe(revised);
  expect(success(await target.h.store.version())).toBe(version);
}, timeLimit("derived65685ms"));

it("materializes a fresh linked worktree's stamped own files and scratch folder without changed marks", async () => {
  const target = await fixture();
  const version = success(await target.h.store.version());
  const reported = projectionProcessState().diagnostics.length;
  const result = await materialize(target);
  expect(projectionProcessState().roots.get(target.checkout)?.ready).toBe(true);
  expect(projectionProcessState().diagnostics.slice(reported).map(each => each.mark.reason))
    .not.toContainEqual(expect.stringContaining("rebuilt with none usable"));
  expect(result).toMatchObject({ status: "done", value: { kind: "materialized", index: {
    state: version, projectedUnder: { identity: "andrew", claim: "work-item-one", layoutActive: "nested" },
    ignoreGuard: expect.any(Object), ignoreFiles: expect.any(Array),
  } } });
  if (result.status !== "done") throw new Error("Materialization did not run");
  for (const [path, record] of [[".arc/active/current/meta-work-item-one.md", target.primary],
    [".arc/active/current/notes-work-item-one.md", target.h.record]] as const) {
    expect(parseStampedFile(await readFile(join(target.checkout, path), "utf8"))).toMatchObject({ content: record.content,
      stamp: gitBlobId(record.content, "sha1") });
    expect(result.value.index.entries[path]).toMatchObject({ kind: "record", reference: record.reference, changed: false, pending: false });
  }
  expect((await stat(join(target.checkout, ".arc/user/andrew/scratch/work-unit/work-item-one"))).isDirectory()).toBe(true);
});

it("creates no work-unit scratch folder for a checkout an Errand claims", async () => {
  const target = await fixture();
  await writeWorktreeMarker(target.checkout, { spawnedByArc: false, spawningIdentity: "andrew", createdAt: new Date(0).toISOString(),
    createdFor: { kind: "errand", slug: "errand-one", claimId: "a".repeat(32) }, provisioning: "ready" });
  expect(await materialize(target)).toMatchObject({ status: "done", value: { kind: "materialized" } });
  await expect(stat(join(target.checkout, ".arc/user/andrew/scratch/work-unit"))).rejects.toMatchObject({ code: "ENOENT" });
});

it("reports a scratch folder it cannot create, still publishes the materialization, and names the folder to create by hand", async () => {
  const target = await fixture();
  const scratch = ".arc/user/andrew/scratch/work-unit/work-item-one";
  const occupying = join(target.checkout, ".arc/user/andrew/scratch");
  await mkdir(join(target.checkout, ".arc/user/andrew"), { recursive: true });
  await writeFile(occupying, "A file where the scratch folder belongs.\n");
  const version = success(await target.h.store.version());
  expect(await materialize(target)).toMatchObject({ status: "done", value: { kind: "materialized", index: { state: version } } });
  const reported = projectionProcessState().diagnostics.find(diagnostic => diagnostic.path === scratch);
  expect(reported?.mark.reason).toContain("scratch folder");
  const disk = await readProjectionIndex(target.location, true);
  expect(disk).toMatchObject({ kind: "index", index: { state: version } });
  const folder = /then create the folder (.+) by hand\.$/.exec(reported?.mark.remedy.text ?? "")?.[1];
  expect(folder).toBe(join(target.checkout, scratch));
  await rm(occupying);
  await mkdir(folder!, { recursive: true });
  expect((await stat(join(target.checkout, scratch))).isDirectory()).toBe(true);
});

it("never creates the scratch folder through a linked ancestor", async () => {
  const target = await fixture();
  const outside = await mkdtemp(join(tmpdir(), "arc-scratch-outside-")); directories.push(outside);
  await mkdir(join(target.checkout, ".arc/user/andrew"), { recursive: true });
  await symlink(outside, join(target.checkout, ".arc/user/andrew/scratch"));
  expect(await materialize(target)).toMatchObject({ status: "done", value: { kind: "materialized" } });
  expect(await readdir(outside)).toEqual([]);
});


it.each([
  ["personal/inbox", ".arc/user/andrew/INBOX.USER.md", null],
  ["personal/working-memory", ".arc/user/andrew/WORKING-MEMORY.md", null],
  ["personal/document", ".arc/user/andrew/scratch/materialized.md", "scratch/materialized.md"],
  ["personal/session-context", ".arc/user/andrew/work-item-one/SESSION-NOTES.md", "work-item-one"],
] as const)("materializes %s through its canonical personal address", async (kind, path, key) => {
  const target = await fixture();
  const reference = RecordReferenceSchema.parse({ ...target.h.reference(kind), ...(key === null ? {} : { key }) });
  const record = await seed(target.h, reference);
  expect(await materialize(target)).toMatchObject({ status: "done", value: { kind: "materialized" } });
  expect(parseStampedFile(await readFile(join(target.checkout, path), "utf8"))).toMatchObject({ content: record.content,
    stamp: gitBlobId(record.content, "sha1") });
});


it("leaves an unmaterialized worktree retryable when its npm policy is missing and names committing that policy", async () => {
  const target = await fixture();
  const policy = join(target.checkout, ".arc/user/.npmignore");
  await rm(policy);
  const refused = await materialize(target);
  expect(refused).toMatchObject({ status: "done", value: { kind: "refused", mark: { remedy: { text: expect.stringContaining("commit") } } } });
  expect(await readProjectionIndex(target.location, true)).toMatchObject({ kind: "unusable", cause: "missing" });
  await writeFile(policy, PERSONAL_NPM_IGNORE_CONTENT);
  expect(await materialize(target)).toMatchObject({ status: "done", value: { kind: "materialized" } });
  expect(parseStampedFile(await readFile(join(target.checkout, ".arc/active/current/meta-work-item-one.md"), "utf8")).content).toBe(target.primary.content);
});

it("leaves an unmaterialized worktree retryable when Git's exclude file cannot be updated and names its repair", async () => {
  const target = await fixture();
  const resolved = await target.h.exec("git", ["rev-parse", "--path-format=absolute", "--git-path", "info/exclude"],
    { cwd: target.checkout });
  const exclude = resolved.stdout.trim();
  const content = await readFile(exclude, "utf8");
  await rm(exclude);
  await mkdir(exclude);
  const refused = await materialize(target);
  expect(refused).toMatchObject({ status: "done", value: { kind: "refused", mark: {
    reason: expect.stringContaining(exclude), remedy: { text: expect.stringContaining(exclude) } } } });
  if (refused.status !== "done" || refused.value.kind !== "refused") throw new Error("Expected an exclude refusal");
  expect(refused.value.mark.reason).toMatch(/EISDIR|directory/i);
  expect(refused.value.mark.remedy.text).toMatch(/regular file/i);
  expect(await readProjectionIndex(target.location, true)).toMatchObject({ kind: "unusable", cause: "missing" });
  await rm(exclude, { recursive: true });
  await writeFile(exclude, content);
  expect(await materialize(target)).toMatchObject({ status: "done", value: { kind: "materialized" } });
  expect(parseStampedFile(await readFile(join(target.checkout, ".arc/active/current/meta-work-item-one.md"), "utf8")).content).toBe(target.primary.content);
});

it.skipIf(process.platform === "win32" || process.getuid?.() === 0)("names the repair when Git's info directory denies lock creation", async () => {
  const target = await fixture();
  const resolved = await target.h.exec("git", ["rev-parse", "--path-format=absolute", "--git-path", "info/exclude"],
    { cwd: target.checkout });
  const exclude = resolved.stdout.trim();
  const info = dirname(exclude);
  const mode = (await stat(info)).mode & 0o7777;
  await chmod(info, 0o555);
  try {
    expect((await stat(exclude)).isFile()).toBe(true);
    await access(exclude, constants.R_OK | constants.W_OK);
    const refused = await materialize(target);
    if (refused.status !== "done" || refused.value.kind !== "refused") throw new Error("Expected an exclude refusal");
    const { reason, remedy } = refused.value.mark;
    expect(reason).toMatch(/EACCES|permission denied/i);
    expect(reason).toContain("exclude.arc.lock");
    expect.soft(remedy.text).toMatch(/writ|permission|chmod/i);
    expect.soft(remedy.text, "The repair must identify the directory where the lock is created")
      .toMatch(/directory|folder/i);
    expect.soft(remedy.text).toContain(info);
  } finally {
    await chmod(info, mode);
  }
  expect(await materialize(target)).toMatchObject({ status: "done", value: { kind: "materialized" } });
});


it("leaves paths under a folder a regular file occupies unlaid and pending, then lays them once it moves", async () => {
  const target = await fixture();
  const occupied = join(target.checkout, ".arc/active/current");
  await mkdir(join(target.checkout, ".arc/active"), { recursive: true });
  await writeFile(occupied, "A file where a folder belongs.\n");
  const first = await materialize(target);
  if (first.status !== "done") throw new Error("Materialization did not run");
  expect(first.value).toMatchObject({ kind: "materialized", index: { state: null } });
  expect(first.value.index.entries[HELD.notes]).toMatchObject({ kind: "record", pending: true });
  expect(projectionProcessState().diagnostics).toContainEqual(expect.objectContaining({ path: HELD.notes,
    mark: expect.objectContaining({ remedy: { text: `Move or delete ${occupied}, then run any arc command from ${target.checkout}; it lays ${HELD.notes}.` } }) }));
  await rm(occupied);
  expect(await startProjection({ checkout: target.checkout, store: target.h.store })).toMatchObject({ kind: "ready" });
  expect(parseStampedFile(await readFile(join(target.checkout, HELD.notes), "utf8")).content).toBe(target.h.record.content);
  expect((await settledIndex(target)).state).toBe(success(await target.h.store.version()));
}, timeLimit("derived65685ms"));

it("holds a first start's state while a link sits at a laid path, records no stray link, and reports each link once", async () => {
  const target = await fixture();
  const outside = await mkdtemp(join(tmpdir(), "arc-link-outside-")); directories.push(outside);
  await writeFile(join(outside, "elsewhere.md"), "Outside the projection.\n");
  const stray = ".arc/active/current/stray-link.md";
  await mkdir(join(target.checkout, ".arc/active/current"), { recursive: true });
  for (const path of [HELD.notes, stray]) await symlink(join(outside, "elsewhere.md"), join(target.checkout, path), "file");
  const command = { checkout: target.checkout, store: target.h.store };
  beginProjectionCommand();
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  for (const path of [HELD.notes, stray]) {
    expect(projectionProcessState().diagnostics.filter(each => each.path === path)).toEqual([expect.objectContaining({
      mark: expect.objectContaining({ reason: "not-a-file" }) })]);
  }
  await endProjection(command);
  const held = await settledIndex(target);
  // Evidence is whole, so only the unlaid arrival behind the link holds the state.
  expect(held.state).toBeNull();
  expect(held.entries[HELD.notes]).toMatchObject({ kind: "record", pending: true });
  expect(held.entries[stray]).toBeUndefined();
  for (const path of [HELD.notes, stray]) await rm(join(target.checkout, path));
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  await endProjection(command);
  expect(parseStampedFile(await readFile(join(target.checkout, HELD.notes), "utf8")).content).toBe(target.h.record.content);
  expect((await settledIndex(target)).state).toBe(success(await target.h.store.version()));
}, timeLimit("derived65685ms"));

it("rebuilds an unedited file but withholds hand edits and unknown files until their deletion", async () => {
  const target = await fixture();
  expect(await materialize(target)).toMatchObject({ status: "done", value: { kind: "materialized" } });
  const notes = ".arc/active/current/notes-work-item-one.md";
  const unknown = ".arc/active/current/unclaimed.md";
  const edited = renderStampedFile({ content: target.h.record.content + "\nHand correction.\n", stamp: gitBlobId(target.h.record.content, "sha1") });
  await writeFile(join(target.checkout, notes), edited);
  await writeFile(join(target.checkout, unknown), "Unclaimed hand-written prose.\n");
  const revised = target.primary.content + "\nStore-side correction.\n";
  success(await target.h.store.write(update(target.h, target.primary, revised)));
  const version = success(await target.h.store.version());
  await rm(join(target.location.stateDir, "index"));
  const rebuilt = await materialize(target);
  // A file withheld on its record's basis at a path the rebuild lays is bound there, so whole evidence publishes the state.
  expect(rebuilt).toMatchObject({ status: "done", value: { kind: "materialized", index: { state: version, entries: {
    [notes]: { kind: "record", withheld: true, changed: true }, [unknown]: { kind: "ownerless", withheld: true },
  } } } });
  expect(await readFile(join(target.checkout, notes), "utf8")).toBe(edited);
  expect(await readFile(join(target.checkout, unknown), "utf8")).toBe("Unclaimed hand-written prose.\n");
  expect(parseStampedFile(await readFile(join(target.checkout, ".arc/active/current/meta-work-item-one.md"), "utf8")).content).toBe(revised);
  expect(success(await target.h.store.version())).toBe(version);
  await rm(join(target.checkout, notes));
  await rm(join(target.checkout, unknown));
  const command = { checkout: target.checkout, store: target.h.store };
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  await endProjection(command);
  const released = await settledIndex(target);
  expect(released.entries[notes]).toMatchObject({ withheld: false });
  expect(released.entries[unknown]).toBeUndefined();
  expect(parseStampedFile(await readFile(join(target.checkout, notes), "utf8")).content).toBe(target.h.record.content);
});


const HELD = { notes: ".arc/active/current/notes-work-item-one.md", meta: ".arc/active/current/meta-work-item-one.md",
  unknown: ".arc/active/current/unclaimed.md", scratch: ".arc/user/andrew/scratch", arriving: ".arc/user/andrew/scratch/arriving.md" };

/** Rebuild a materialized worktree with no index while one family's listing is refused, after an optional preparation. */
async function heldRebuild(target: Awaited<ReturnType<typeof fixture>>,
  options: { prepare?: () => Promise<void>; family?: "work-item" | "personal" } = {}) {
  const family = options.family ?? "work-item";
  expect(await materialize(target)).toMatchObject({ status: "done", value: { kind: "materialized" } });
  await writeFile(join(target.checkout, HELD.unknown), "Unclaimed hand-written prose.\n");
  await options.prepare?.();
  const personal = await seed(target.h, RecordReferenceSchema.parse({ kind: "personal/document",
    owner: { type: "person", name: "andrew" }, key: "scratch/arriving.md" }), "Arriving personal note.\n");
  const version = success(await target.h.store.version());
  const refusal = StoreRefusalSchema.parse({ code: "namespace-corrupt", class: "terminal",
    namespace: family === "work-item" ? "refs/arc/project/work-items" : "refs/arc/user/andrew/personal",
    condition: "The inventory is unavailable.", remedy: { text: "Repair the inventory and retry." } });
  const source = overrideEngineStore(target.h.store, { list: input => input.family === family
    ? Promise.resolve({ status: "refused", refusal }) : target.h.store.list(input) });
  const published: (string | null)[] = [];
  const hooks = { afterRecheck: async () => {
    const disk = await readProjectionIndex(target.location, true, { groups: "all" });
    if (disk.kind === "index") published.push(disk.index.state);
  } };
  await rm(join(target.location.stateDir, "index"));
  const held = await materialize({ ...target, ports: { ...target.ports, hooks } }, { source });
  if (held.status !== "done") throw new Error("Held rebuild did not run");
  return { index: held.value.index, version, personal, published, source };
}

async function settledIndex(target: Pick<Awaited<ReturnType<typeof fixture>>, "location">): Promise<ProjectionIndex> {
  const disk = await readProjectionIndex(target.location, true, { groups: "all" });
  if (disk.kind !== "index") throw new Error("Index disappeared");
  return disk.index;
}

const inboxIdentity = SlugSchema.parse("andrew");
const personalInbox = { oldPath: ".arc/user/andrew/USER-INBOX.md", newPath: ".arc/user/andrew/INBOX.USER.md",
  reference: recordReferences["personal/inbox"](OwnerIdentitySchema.parse({ type: "person", name: inboxIdentity })),
  content: "# User Inbox\n\nSaved personal entry.\n" };
const projectInbox = { oldPath: ".arc/backlog/ATOMIC-INBOX.md", newPath: ".arc/backlog/INBOX.PROJECT.md",
  reference: recordReferences["project-inbox/inbox"](OwnerIdentitySchema.parse({ type: "project", name: "project" })),
  content: "# Project Inbox\n\nSaved project entry.\n" };

async function priorInboxProjection(inboxes: readonly (typeof personalInbox | typeof projectInbox)[], options: {
  edited?: boolean; unsettled?: boolean;
} = {}) {
  const checkout = await createTempRepoCore({ prefix: "arc-inbox-projection-", objectFormat: "sha1" });
  directories.push(checkout);
  await configureEngineCheckout(checkout);
  const fixture = createReferenceFixture();
  fixture.identity(inboxIdentity);
  const { store } = fixture;
  const location = await locateProjection(checkout, createProjectionEnginePorts(checkout));
  await mkdir(location.stateDir, { recursive: true });
  const groups: ProjectionIndexHeader["groups"] = {};
  const files = [];
  for (const inbox of inboxes) {
    const record = await seed(fixture, inbox.reference, inbox.content);
    const path = join(checkout, inbox.oldPath);
    const entry = projectionEntryForRecord(record, inbox.oldPath, "sha1");
    const stamp = entry.base.blob;
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, renderStampedFile({ content: record.content, stamp }));
    const stat = await readStat(path);
    const bytes = stringifyProjectionJson({ [inbox.oldPath]: { ...entry, stat, pending: false } });
    const name = `index-${gitBlobId(bytes, "sha1")}`;
    await writeFile(join(location.stateDir, name), bytes);
    groups[projectionIndexGroup(inbox.oldPath)] = { name, unsettled: false };
    if (options.edited) {
      await writeFile(path, renderStampedFile({ content: `${record.content}\nUnsaved checkout edit.\n`, stamp }));
    }
    files.push({ ...inbox, record, bytes: await readFile(path, "utf8") });
  }
  const header = { format: 3, state: options.unsettled ? null : success(await store.version()),
    projectedUnder: { identity: inboxIdentity, claim: null, view: { mode: "mine", pins: [] }, layoutActive: "nested" },
    groups, withheldCopies: [], tripwires: {}, ignoreFiles: null, ignoreGuard: null,
  } satisfies Omit<ProjectionIndexHeader, "format"> & { format: 3 };
  await writeFile(join(location.stateDir, PROJECTION_INDEX_FILE), stringifyProjectionJson(header));
  return { checkout, store, location, files };
}

async function laidInboxContent(checkout: string, path: string): Promise<string | null> {
  try { return parseStampedFile(await readFile(join(checkout, path), "utf8")).content; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

it("lays stored inboxes at their new names and withholds both old files, including local edits", async () => {
  for (const edited of [false, true]) {
    const h = await priorInboxProjection([personalInbox, projectInbox], { edited });
    expect(await startProjection(h)).toMatchObject({ kind: "ready" });
    await endProjection(h);
    const index = await settledIndex(h);
    for (const file of h.files) {
      const scenario = edited ? "edited" : "unedited";
      expect.soft(await laidInboxContent(h.checkout, file.newPath), `${file.newPath} (${scenario})`).toBe(file.record.content);
      expect.soft(index.entries[file.oldPath], `${file.oldPath} (${scenario})`).toMatchObject({
        kind: "ownerless", withheld: true, refused: { reason: expect.stringMatching(/^withheld:/u) },
      });
      expect.soft(await laidInboxContent(h.checkout, file.oldPath)).toBe(parseStampedFile(file.bytes).content);
    }
  }
  const h = await priorInboxProjection([personalInbox]);
  expect(await startProjection(h)).toMatchObject({ kind: "ready" });
  await endProjection(h);
  await expect(access(join(h.checkout, projectInbox.newPath))).rejects.toMatchObject({ code: "ENOENT" });
});

it("holds the old personal inbox for evidence until its listing recovers and the new inbox is laid", async () => {
  const h = await priorInboxProjection([personalInbox], { edited: true, unsettled: true });
  const edit = `${personalInbox.content}\nUnsaved checkout edit.\n`;
  const refusal = StoreRefusalSchema.parse({ code: "namespace-corrupt", class: "terminal", namespace: "refs/arc/user/andrew/personal",
    condition: "The personal inbox inventory is unavailable.", remedy: { text: "Repair the personal inventory and retry." } });
  const blocked = { ...h, store: overrideEngineStore(h.store, { list: input => input.family === "personal"
    ? Promise.resolve({ status: "refused", refusal }) : h.store.list(input) }) };
  expect(await startProjection(blocked)).toMatchObject({ kind: "ready" });
  await endProjection(blocked);
  expect(projectionProcessState().diagnostics).toContainEqual(expect.objectContaining({
    mark: expect.objectContaining({ reason: expect.stringContaining(refusal.condition) }),
  }));
  const held = await settledIndex(h);
  expect.soft(held.entries[personalInbox.oldPath]).toMatchObject({
    kind: "ownerless", withheld: true, refused: evidenceHeldProjectionMark(personalInbox.oldPath),
  });
  expect.soft(await laidInboxContent(h.checkout, personalInbox.oldPath)).toBe(edit);
  await expect(access(join(h.checkout, personalInbox.newPath))).rejects.toMatchObject({ code: "ENOENT" });

  expect(await startProjection(h)).toMatchObject({ kind: "ready" });
  await endProjection(h);
  expect.soft(await laidInboxContent(h.checkout, personalInbox.newPath)).toBe(personalInbox.content);
  expect.soft(await laidInboxContent(h.checkout, personalInbox.oldPath)).toBe(edit);
  const settled = await settledIndex(h);
  expect(settled.entries[personalInbox.oldPath]).toMatchObject({
    kind: "ownerless", withheld: true, refused: { reason: expect.stringMatching(/^withheld:/u), remedy: { text:
      "Copy out anything wanted, then delete the withheld file. If it held an edit to a record, reapply the edit in that record's file once it is projected." } },
  });
});

it("holds files a no-index rebuild cannot place and settles them after a read-only repair", async () => {
  const target = await fixture();
  const { index, version, personal, published } = await heldRebuild(target);
  expect(published.length).toBeGreaterThan(0);
  expect(published.every(state => state === null)).toBe(true);
  expect(index.state).toBeNull();
  for (const path of [HELD.notes, HELD.meta, HELD.unknown]) {
    expect(index.entries[path]).toMatchObject({ kind: "ownerless", withheld: true, refused: evidenceHeldProjectionMark(path) });
  }
  expect(parseStampedFile(await readFile(join(target.checkout, HELD.arriving), "utf8")).content).toBe(personal.content);
  expect(await startProjection({ checkout: target.checkout, store: target.h.store })).toMatchObject({ kind: "ready" });
  // The settled files take the rebuild's changed mark at this start, so this start reports them.
  expect(projectionProcessState().diagnostics.map(each => each.mark.reason)).toContainEqual(
    expect.stringMatching(/^The projection index was rebuilt with none usable, so 2 Markdown files are marked changed/u));
  const settled = await settledIndex(target);
  expect(settled.state).toBe(version);
  expect(settled.entries[HELD.notes]).toMatchObject({ kind: "record", withheld: false });
  expect(settled.entries[HELD.meta]).toMatchObject({ kind: "record", withheld: false });
  expect(settled.entries[HELD.unknown]).toMatchObject({ kind: "ownerless", withheld: true, refused: withheldProjectionMark(HELD.unknown) });
  expect(parseStampedFile(await readFile(join(target.checkout, HELD.notes), "utf8")).content).toBe(target.h.record.content);
  expect(success(await target.h.store.version())).toBe(version);
}, timeLimit("derived65685ms"));

it("keeps the held mark through a sync restoration over the held index and settles the file at the next start", async () => {
  const target = await fixture();
  const { source } = await heldRebuild(target);
  expect(await startProjection({ checkout: target.checkout, store: source })).toMatchObject({ kind: "ready" });
  await restoreSyncProjection(target.h.store, target.checkout, {});
  const restored = await settledIndex(target);
  expect(restored.entries[HELD.notes]).toMatchObject({ kind: "ownerless", withheld: true, refused: evidenceHeldProjectionMark(HELD.notes) });
  expect(restored.state).toBeNull();
  await endProjection({ checkout: target.checkout, store: source });
  expect(await startProjection({ checkout: target.checkout, store: target.h.store })).toMatchObject({ kind: "ready" });
  expect((await settledIndex(target)).entries[HELD.notes]).toMatchObject({ kind: "record", withheld: false });
  expect(parseStampedFile(await readFile(join(target.checkout, HELD.notes), "utf8")).content).toBe(target.h.record.content);
}, timeLimit("derived65685ms"));

it("reports a link once though the command's start and its sync restoration both walk it", async () => {
  const target = await fixture();
  const command = { checkout: target.checkout, store: target.h.store };
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  await endProjection(command);
  const outside = await mkdtemp(join(tmpdir(), "arc-link-outside-")); directories.push(outside);
  await writeFile(join(outside, "elsewhere.md"), "Outside the projection.\n");
  const stray = ".arc/active/current/stray-link.md";
  await mkdir(join(target.checkout, ".arc/active/current"), { recursive: true });
  await symlink(join(outside, "elsewhere.md"), join(target.checkout, stray), "file");
  beginProjectionCommand();
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  await restoreSyncProjection(target.h.store, target.checkout, {});
  expect(projectionProcessState().diagnostics.filter(each => each.path === stray)).toEqual([expect.objectContaining({
    mark: expect.objectContaining({ reason: "not-a-file" }) })]);
  await endProjection(command);
}, timeLimit("derived65685ms"));

it("gives held files at unplaced paths the ordinary mark once evidence is whole, though a link blocks a laid path", async () => {
  const target = await fixture();
  const outside = await mkdtemp(join(tmpdir(), "arc-scratch-outside-")); directories.push(outside);
  const { index } = await heldRebuild(target, { prepare: async () => {
    await rm(join(target.checkout, HELD.scratch), { recursive: true, force: true });
    await symlink(outside, join(target.checkout, HELD.scratch));
  } });
  // The path behind the link waits, unmarked, for the link's own report and remedy.
  expect(index.entries[HELD.arriving]).toMatchObject({ kind: "record", pending: true, withheld: false, refused: null });
  expect(projectionProcessState().diagnostics.filter(each => each.path === HELD.arriving)).toEqual([]);
  expect(projectionProcessState().diagnostics).toContainEqual(expect.objectContaining({
    mark: expect.objectContaining({ remedy: expect.objectContaining({ text: expect.stringContaining("Replace the symbolic link") }) }) }));
  expect(await startProjection({ checkout: target.checkout, store: target.h.store })).toMatchObject({ kind: "ready" });
  const settled = await settledIndex(target);
  expect(settled.entries[HELD.notes]).toMatchObject({ kind: "record", withheld: false });
  expect(settled.entries[HELD.unknown]).toMatchObject({ kind: "ownerless", withheld: true, refused: withheldProjectionMark(HELD.unknown) });
  expect(settled.state).toBeNull();
  expect(await readdir(outside)).toEqual([]);
}, timeLimit("derived65685ms"));

it("gives a held file the ordinary mark when the next start's rebuild finds evidence whole", async () => {
  const target = await fixture();
  const { index, personal } = await heldRebuild(target, { family: "personal" });
  expect(index.entries[HELD.unknown]).toMatchObject({ kind: "ownerless", withheld: true, refused: evidenceHeldProjectionMark(HELD.unknown) });
  const command = { checkout: target.checkout, store: target.h.store };
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  await endProjection(command);
  const settled = await settledIndex(target);
  expect(settled.entries[HELD.unknown]).toMatchObject({ kind: "ownerless", withheld: true, refused: withheldProjectionMark(HELD.unknown) });
  expect(settled.state).toBe(success(await target.h.store.version()));
  expect(parseStampedFile(await readFile(join(target.checkout, HELD.arriving), "utf8")).content).toBe(personal.content);
}, timeLimit("derived65685ms"));

it("leaves an ordinarily withheld file untouched when a later rebuild lays a record at its path", async () => {
  const target = await fixture();
  await mkdir(join(target.checkout, HELD.scratch), { recursive: true });
  await writeFile(join(target.checkout, HELD.arriving), "Arriving personal note.\n");
  const first = await materialize(target);
  if (first.status !== "done") throw new Error("Materialization did not run");
  expect(first.value.index.entries[HELD.arriving]).toMatchObject({ kind: "ownerless", withheld: true, refused: withheldProjectionMark(HELD.arriving) });
  await seed(target.h, RecordReferenceSchema.parse({ kind: "personal/document",
    owner: { type: "person", name: "andrew" }, key: "scratch/arriving.md" }), "Arriving personal note.\n");
  await withProjectionLock(target.location, async session => {
    await commitProjectionIndex({ location: target.location, checkout: target.checkout, checkpoint: session.step,
      index: { ...first.value.index, state: null } });
  });
  expect(await startProjection({ checkout: target.checkout, store: target.h.store })).toMatchObject({ kind: "ready" });
  expect(await readFile(join(target.checkout, HELD.arriving), "utf8")).toBe("Arriving personal note.\n");
  expect((await settledIndex(target)).entries[HELD.arriving]).toMatchObject({ kind: "ownerless", withheld: true,
    refused: withheldProjectionMark(HELD.arriving) });
}, timeLimit("derived65685ms"));

it("keeps an ownerless withheld file unsent at subsequent command starts and releases it after deletion", async () => {
  const target = await fixture();
  const path = ".arc/active/current/unclaimed.md";
  await mkdir(join(target.checkout, ".arc/active/current"), { recursive: true });
  await writeFile(join(target.checkout, path), "Unclaimed hand-written prose.\n");
  await materialize(target);
  const version = success(await target.h.store.version());
  expect(await startProjection({ checkout: target.checkout, store: target.h.store })).toMatchObject({ kind: "ready" });
  expect(success(await target.h.store.version())).toBe(version);
  const held = await readProjectionIndex(target.location, true, { groups: "all" });
  expect(held).toMatchObject({ kind: "index", index: { entries: { [path]: { kind: "ownerless", withheld: true } } } });
  await rm(join(target.checkout, path));
  await startProjection({ checkout: target.checkout, store: target.h.store });
  const released = await readProjectionIndex(target.location, true, { groups: "all" });
  if (released.kind !== "index") throw new Error("Index disappeared");
  expect(released.index.entries[path]).toBeUndefined();
});

it("lays a record arriving at an ordinarily withheld file's path once that file is deleted", async () => {
  const target = await fixture();
  const path = ".arc/user/andrew/scratch/arriving.md";
  await mkdir(join(target.checkout, ".arc/user/andrew/scratch"), { recursive: true });
  await writeFile(join(target.checkout, path), "Hand-written scratch note.\n");
  const first = await materialize(target);
  if (first.status !== "done") throw new Error("Materialization did not run");
  expect(first.value.index.entries[path]).toMatchObject({ kind: "ownerless", withheld: true, refused: withheldProjectionMark(path) });
  const personal = await seed(target.h, RecordReferenceSchema.parse({ kind: "personal/document",
    owner: { type: "person", name: "andrew" }, key: "scratch/arriving.md" }), "Arriving personal note.\n");
  const version = success(await target.h.store.version());
  expect(await startProjection({ checkout: target.checkout, store: target.h.store })).toMatchObject({ kind: "ready" });
  expect(await readFile(join(target.checkout, path), "utf8")).toBe("Hand-written scratch note.\n");
  const kept = await readProjectionIndex(target.location, true, { groups: "all" });
  if (kept.kind !== "index") throw new Error("Index disappeared");
  expect(kept.index.entries[path]).toMatchObject({ kind: "ownerless", withheld: true });
  expect(kept.index.state).not.toBe(version);
  await rm(join(target.checkout, path));
  expect(await startProjection({ checkout: target.checkout, store: target.h.store })).toMatchObject({ kind: "ready" });
  expect(parseStampedFile(await readFile(join(target.checkout, path), "utf8")).content).toBe(personal.content);
  const laid = await readProjectionIndex(target.location, true, { groups: "all" });
  if (laid.kind !== "index") throw new Error("Index disappeared");
  expect(laid.index.entries[path]).toMatchObject({ kind: "record", withheld: false });
  expect(laid.index.state).toBe(version);
}, timeLimit("derived65685ms"));

it("marks a deleted bound withheld file pending when write-back observes its absence", async () => {
  const target = await fixture();
  const path = ".arc/active/current/notes-work-item-one.md";
  await mkdir(join(target.checkout, ".arc/active/current"), { recursive: true });
  await writeFile(join(target.checkout, path), "Hand correction with no trustworthy stamp.\n");
  const held = await materialize(target);
  if (held.status !== "done") throw new Error("Materialization did not run");
  expect(held.value.index.entries[path]).toMatchObject({ withheld: true });
  await rm(join(target.checkout, path));
  const result = await withProjectionLock(target.location, async session => {
    const root = await bindProjectionRoot({ ...target, store: target.h.store, actor: "andrew@fixture", history: createHistoryMemo(target.h.store), session, register: false });
    root.writable = () => true;
    try { return await writeBackProjectionFiles(root, held.value.index, []); }
    finally { root.checkpoint = null; }
  });
  expect(result).toMatchObject({ status: "done", value: { entries: { [path]: { withheld: false, pending: true, stat: null } } } });
});


it("materializes work-item companions, paired specs, inbound prose, and the project inbox at semantic paths", async () => {
  const target = await fixture();
  const owner = target.primary.reference.owner;
  const cases = [
    [recordReferences["work-item/task-list"](owner), ".arc/active/current/tasks-work-item-one.md"],
    [recordReferences["work-item/draft"](owner), ".arc/active/current/draft-work-item-one.md"],
    [recordReferences["work-item/spec"](owner), ".arc/active/current/spec-work-item-one.md"],
    [RecordReferenceSchema.parse({ kind: "work-item/companion", owner, key: "analysis" }), ".arc/active/current/analysis-work-item-one.md"],
    [RecordReferenceSchema.parse({ kind: "work-item/companion", owner, key: "spec-prd" }), ".arc/active/current/spec-work-item-one-prd.md"],
    [RecordReferenceSchema.parse({ kind: "work-item/companion", owner, key: "spec-rfc" }), ".arc/active/current/spec-work-item-one-rfc.md"],
    [recordReferences["work-item/inbound"](owner), ".arc/active/current/inbound-work-item-one.md"],
    [target.h.reference("project-inbox/inbox"), ".arc/backlog/INBOX.PROJECT.md"],
  ] as const;
  const records = await Promise.all(cases.map(async ([reference, path]) => ({ record: await seed(target.h, reference), path })));
  await materialize(target);
  for (const { record, path } of records) expect(parseStampedFile(await readFile(join(target.checkout, path), "utf8")))
    .toMatchObject({ content: record.content, stamp: gitBlobId(record.content, "sha1") });
});


it.each(["claimed-missing", "unclaimed-unusable"] as const)("materializes %s at its first command", async scenario => {
  const target = await fixture();
  if (scenario === "unclaimed-unusable") {
    await rm(resolveWorktreeMarkerPath(target.checkout));
    await mkdir(target.location.stateDir, { recursive: true });
    await writeFile(join(target.location.stateDir, "index"), "broken index");
  }
  expect(await startProjection({ checkout: target.checkout, store: target.h.store })).toMatchObject({ kind: "ready" });
  const path = scenario === "claimed-missing" ? ".arc/active/current/meta-work-item-one.md"
    : ".arc/active/in-flight/design-units/work-item-one/meta-work-item-one.md";
  expect(parseStampedFile(await readFile(join(target.checkout, path), "utf8")).content).toBe(target.primary.content);
  expect(await readProjectionIndex(target.location, true)).toMatchObject({ kind: "index" });
});


it.each(["retained", "linked-back", "header-retained"] as const)("rebuilds with an aside copy %s without taking its bytes in", async scenario => {
  const target = await fixture();
  const first = await materialize(target);
  if (first.status !== "done") throw new Error("Materialization did not run");
  const path = ".arc/active/current/notes-work-item-one.md";
  const writer = { ...await target.ports.writer(), processInstance: "stopped-writer" };
  const copy = nameAsideFile({ path, base: gitBlobId(target.h.record.content, "sha1"), role: "aside", writer });
  const bytes = scenario === "header-retained" ? target.h.record.content : "Unsent copy holding a hand edit.\n";
  await createStagedFile(target.checkout, copy, bytes);
  if (scenario === "header-retained") {
    await withProjectionLock(target.location, async session => {
      await commitProjectionIndex({ location: target.location, checkout: target.checkout, checkpoint: session.step,
        index: { ...first.value.index, withheldCopies: [copy] } });
    });
    const header = JSON.parse(await readFile(join(target.location.stateDir, "index"), "utf8")) as { groups: Record<string, { name: string }> };
    const partition = Object.values(header.groups)[0];
    if (partition === undefined) throw new Error("Missing partition");
    await rm(join(target.location.stateDir, partition.name));
  } else await rm(join(target.location.stateDir, "index"));
  if (scenario === "linked-back") await rm(join(target.checkout, path));
  const version = success(await target.h.store.version());
  expect(await startProjection({ checkout: target.checkout, store: target.h.store })).toMatchObject({ kind: "ready" });
  expect(success(await target.h.store.version())).toBe(version);
  const rebuilt = await readProjectionIndex(target.location, true, { groups: "all" });
  if (rebuilt.kind !== "index") throw new Error("Missing rebuilt index");
  if (scenario === "linked-back") {
    expect(await readFile(join(target.checkout, path), "utf8")).toBe(bytes);
    expect(rebuilt.index.entries[path]).toMatchObject({ withheld: true, changed: true });
  } else {
    expect(await readFile(join(target.checkout, copy), "utf8")).toBe(bytes);
    expect(rebuilt.index.withheldCopies).toContain(copy);
    expect(projectionProcessState().diagnostics.some(each => each.copy === copy)).toBe(true);
  }
});


it.each(["a usable index", "a retained header only"] as const)("releases a withheld aside copy once it is deleted, over %s", async mode => {
  const target = await fixture();
  const first = await materialize(target);
  if (first.status !== "done") throw new Error("Materialization did not run");
  const writer = { ...await target.ports.writer(), processInstance: "stopped-writer" };
  const copy = nameAsideFile({ path: HELD.notes, base: gitBlobId(target.h.record.content, "sha1"), role: "aside", writer });
  await createStagedFile(target.checkout, copy, "Unsent copy holding a hand edit.\n");
  await rm(join(target.location.stateDir, "index"));
  const command = { checkout: target.checkout, store: target.h.store };
  const status = () => readProjectionStatus({ store: target.h.store, checkout: target.checkout, location: target.location });
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  await endProjection(command);
  expect(await status()).toMatchObject({ kind: "ready", copies: [expect.objectContaining({ copy, withheld: true })] });
  await rm(join(target.checkout, copy));
  if (mode === "a retained header only") {
    const header = JSON.parse(await readFile(join(target.location.stateDir, "index"), "utf8")) as { groups: Record<string, { name: string }> };
    for (const partition of Object.values(header.groups)) await rm(join(target.location.stateDir, partition.name));
  }
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  await endProjection(command);
  expect((await settledIndex(target)).withheldCopies).toEqual([]);
  expect(await status()).toMatchObject({ kind: "ready", copies: [] });
});

it.each(["same-identity", "missing-policy", "another-identity", "no-identity"] as const)("materializes a spawn under its own configuration: %s", async scenario => {
  const target = await fixture();
  const personal = recordReferences["personal/inbox"](OwnerIdentitySchema.parse({ type: "person", name: "bob" }));
  if (scenario === "missing-policy") await rm(join(target.checkout, ".arc/user/.npmignore"));
  if (scenario === "no-identity") {
    await target.h.exec("git", ["config", "extensions.worktreeConfig", "true"], { cwd: target.checkout });
    await target.h.exec("git", ["config", "--worktree", "arc.identity", "BAD ID"], { cwd: target.checkout });
  }
  if (scenario === "another-identity") {
    await target.h.exec("git", ["config", "extensions.worktreeConfig", "true"], { cwd: target.checkout });
    await target.h.exec("git", ["config", "--worktree", "arc.identity", "bob"], { cwd: target.checkout });
    target.h.identity("bob");
    await seed(target.h, personal);
    target.h.identity("andrew");
  }
  const output: string[] = [];
  const program = new Command("arc").exitOverride();
  program.command("spawn-probe").action(async () => { await materializeSpawnedProjection(target.checkout); output.push("spawn completed"); });
  registerProjectionHooks(program, { input: () => ({ store: target.h.store, checkout: target.h.checkout }), writeError: text => { output.push(text); } });
  await program.parseAsync(["spawn-probe"], { from: "user" });
  expect(output).toContain("spawn completed");
  const disk = await readProjectionIndex(target.location, true);
  if (scenario === "same-identity") {
    expect(disk).toMatchObject({ kind: "index", index: { ignoreGuard: expect.any(Object), ignoreFiles: expect.any(Array) } });
    expect(projectionProcessState().roots.get(target.checkout)).toMatchObject({ spawned: true, ready: true });
  } else {
    expect(disk).toMatchObject({ kind: "unusable", cause: "missing" });
    if (scenario === "missing-policy") {
      expect(output.join("\n")).toContain("commit");
      await writeFile(join(target.checkout, ".arc/user/.npmignore"), PERSONAL_NPM_IGNORE_CONTENT);
    } else if (scenario === "another-identity") target.h.identity("bob");
    else {
      expect(output).toEqual(["spawn completed"]);
      expect(await startProjection({ checkout: target.checkout, store: target.h.store })).toMatchObject({ kind: "skipped", skip: { reason: "no-identity" } });
      await target.h.exec("git", ["config", "--worktree", "arc.identity", "andrew"], { cwd: target.checkout });
    }
    expect(await startProjection({ checkout: target.checkout, store: target.h.store })).toMatchObject({ kind: "ready" });
    if (scenario === "another-identity") expect(parseStampedFile(await readFile(join(target.checkout, ".arc/user/bob/INBOX.USER.md"), "utf8")).stamp).not.toBeNull();
  }
});


it.each([false, true])("materializes a real backend Errand description with completed=%s", async completed => {
  const target = await createErrandAdoptionFixture({ completed });
  directories.push(target.f.root);
  await rm(join(target.projected.location.stateDir, "index"));
  const path = target.path;
  await rm(join(target.f.root, path));
  expect(await startProjection({ checkout: target.f.root, store: target.f.store })).toMatchObject({ kind: "ready" });
  expect(parseStampedFile(await readFile(join(target.f.root, path), "utf8"))).toMatchObject({ content: target.description.content,
    stamp: gitBlobId(target.description.content, "sha1") });
});

it("materializes cohort canonical documents and both copies named by its own metadata", async () => {
  const target = await fixture();
  success(await target.h.store.write(update(target.h, target.primary, makeMetaFixture("work-item-one", {
    owner: "andrew", state: "Active", workClass: "Light", priority: "P1", currentWorkflow: "process-task-loop", cohort: "parent/child" }))));
  const parent = await seed(target.h, recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "parent" })), cohortDoc("parent").content);
  const child = await seed(target.h, recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "child" })), cohortDoc("child", "parent").content);
  await materialize(target);
  for (const [path, record] of [
    [".arc/backlog/planned/parent/cohort-parent.md", parent],
    [".arc/backlog/planned/parent/child/cohort-child.md", child],
    [".arc/active/current/cohort-parent.md", parent],
    [".arc/active/current/cohort-child.md", child],
  ] as const) expect(parseStampedFile(await readFile(join(target.checkout, path), "utf8")).content).toBe(record.content);
});

it.each(["mine", "cohort", "all"])("isolates a spawned worktree's current files and exact %s in-flight view", async mode => {
  const target = await fixture();
  success(await target.h.store.write(update(target.h, target.primary, makeMetaFixture("work-item-one", {
    owner: "andrew", state: "Active", workClass: "Light", priority: "P1", currentWorkflow: "process-task-loop", cohort: "parent/child" }))));
  const cohorts = await Promise.all([
    seed(target.h, recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "parent" })), cohortDoc("parent").content),
    seed(target.h, recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "child" })), cohortDoc("child", "parent").content),
  ]);
  const ownFiles = [
    ["work-item/task-list", "tasks-work-item-one.md"],
    ["work-item/draft", "draft-work-item-one.md"],
    ["work-item/spec", "spec-work-item-one.md"],
    ["work-item/inbound", "inbound-work-item-one.md"],
  ] as const;
  await Promise.all(ownFiles.map(([kind]) => seed(target.h, recordReferences[kind](target.primary.reference.owner))));
  for (const [name, owner, cohort] of [
    ["owned-peer", "andrew", null], ["cohort-peer", "jane", "parent/child"],
    ["pinned-peer", "jane", null], ["outside-peer", "jane", null],
  ] as const) {
    const identity = OwnerIdentitySchema.parse({ type: "work-item", name });
    await seed(target.h, recordReferences["work-item/meta"](identity), makeMetaFixture(name, {
      owner, state: "Active", workClass: "Light", priority: "P1", currentWorkflow: "process-task-loop", cohort }));
    await seed(target.h, recordReferences["work-item/notes"](identity), `Notes for ${name}.\n`);
  }
  await target.h.exec("git", ["config", "arc.inflightView", mode], { cwd: target.checkout });
  await target.h.exec("git", ["config", "--add", "arc.inflightPin", "pinned-peer"], { cwd: target.checkout });
  const configuration = await readProjectionConfiguration(target.ports.exec, target.checkout);
  expect(await materialize({ ...target, configuration })).toMatchObject({ status: "done", value: { kind: "materialized" } });

  const active = join(target.checkout, ".arc/active"), current = join(active, "current"), inFlight = join(active, "in-flight");
  expect((await readdir(active)).sort()).toEqual(["current", "in-flight"]);
  expect((await readdir(current)).sort()).toEqual([
    "meta-work-item-one.md", "notes-work-item-one.md", "cohort-parent.md", "cohort-child.md", ...ownFiles.map(([, name]) => name),
  ].sort());
  expect(parseStampedFile(await readFile(join(current, "notes-work-item-one.md"), "utf8")).content).toBe(target.h.record.content);
  for (const record of cohorts) expect(parseStampedFile(await readFile(join(current, `cohort-${record.reference.owner.name}.md`), "utf8")).content)
    .toBe(record.content);
  const selected = mode === "all" ? ["owned-peer", "cohort-peer", "pinned-peer", "outside-peer"]
    : [mode === "mine" ? "owned-peer" : "cohort-peer", "pinned-peer"];
  expect(await readdir(inFlight)).toEqual(["design-units"]);
  const units = join(inFlight, "design-units");
  expect((await readdir(units)).sort()).toEqual(selected.sort());
  for (const name of selected) expect((await readdir(join(units, name))).sort()).toEqual([`meta-${name}.md`, `notes-${name}.md`]);
});


it("reports diagnostic-only records while materializing the healthy records returned beside them", async () => {
  const target = await fixture();
  const healthy = await seed(target.h, RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "healthy" } }),
    makeMetaFixture("healthy", { owner: "andrew", state: "Active", workClass: "Light", priority: "P1", currentWorkflow: "process-task-loop" }));
  target.h.plant(target.h.record.reference, "unknown-format-version");
  const listing = success(await target.h.store.list({ family: "work-item" }));
  if (listing.status !== "complete" || listing.diagnostics[0] === undefined) throw new Error("Missing listing diagnostic");
  const source = overrideEngineStore(target.h.store, { list: input => target.h.store.list({ ...input, asOf: undefined }) });
  await materialize(target, { source });
  expect(projectionProcessState().diagnostics.some(each => each.mark.reason === listing.diagnostics[0]?.condition)).toBe(true);
  await expect(readFile(join(target.checkout, ".arc/active/current/notes-work-item-one.md"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(parseStampedFile(await readFile(join(target.checkout, ".arc/active/in-flight/design-units/healthy/meta-healthy.md"), "utf8")).content).toBe(healthy.content);
  expect(parseStampedFile(await readFile(join(target.checkout, ".arc/active/current/meta-work-item-one.md"), "utf8")).content).toBe(target.primary.content);
});

it("shares one holder roster while rendering several work units entirely from its inventory", async () => {
  const target = await fixture();
  for (const name of ["second", "third"]) {
    const reference = RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name } });
    const primary = await seed(target.h, reference, makeMetaFixture(name, { owner: "andrew", state: "Active", workClass: "Light", priority: "P1", currentWorkflow: "process-task-loop" }));
    await seed(target.h, recordReferences["work-item/task-list"](primary.reference.owner));
    const holder = join(target.checkout, "..", name);
    await target.h.exec("git", ["worktree", "add", "-b", `feat/${name}`, holder], { cwd: target.h.checkout });
    await writeWorktreeMarker(holder, { spawnedByArc: true, spawningIdentity: "andrew", createdAt: new Date(0).toISOString(), createdFor: boundWorkUnitSubject(primary) });
  }
  const native = target.h.store;
  let metaReads = 0, rosters = 0;
  target.h.store = overrideEngineStore(native, { read: async input => {
    if (input.reference.kind === "work-item/meta") metaReads++;
    return native.read(input);
  } });
  const exec = target.ports.exec;
  target.ports = { ...target.ports, exec: async (command, args, options) => {
    if (args[0] === "worktree" && args[1] === "list") rosters++;
    return exec(command, args, options);
  } };
  await materialize(target);
  for (const name of ["second", "third"]) expect(await readFile(join(target.checkout, `.arc/active/in-flight/design-units/${name}/meta-${name}.md`), "utf8")).toContain("DO NOT EDIT");
  expect({ metaReads, rosters }).toEqual({ metaReads: 0, rosters: 1 });
});


it.each([".internal/machine.md", "scratch/.DS_Store"])("leaves excluded stored and local bytes alone at %s", async key => {
  const target = await fixture();
  const record = key.includes(".internal") ? null : await seed(target.h, RecordReferenceSchema.parse({ ...target.h.reference("personal/document"), key }));
  const path = `.arc/user/andrew/${key}`;
  await mkdir(join(target.checkout, path, ".."), { recursive: true });
  await writeFile(join(target.checkout, path), "Machine-local content.\n");
  const result = await materialize(target);
  expect(await readFile(join(target.checkout, path), "utf8")).toBe("Machine-local content.\n");
  if (record !== null) expect(success(await target.h.store.read({ reference: record.reference })).content).toBe(record.content);
  if (result.status !== "done") throw new Error("Materialization did not run");
  expect(result.value.index.entries[path]).toBeUndefined();
});

it("refuses a scratch file below .internal during write-back and takes in the corrected path", async () => {
  const target = await fixture();
  expect(await materialize(target)).toMatchObject({ status: "done", value: { kind: "materialized" } });
  const path = ".arc/user/andrew/scratch/.internal/machine.md", file = join(target.checkout, path);
  const content = "Local content.\n", before = success(await target.h.store.version());
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
  const command = { checkout: target.checkout, store: target.h.store };
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  expect((await settledIndex(target)).entries[path]).toMatchObject({ kind: "ownerless", refused: {
    remedy: { text: "Keep private files outside the repository. The identity root's .internal/ is reserved for ARC." } } });
  expect(await readFile(file, "utf8")).toBe(content);
  expect(success(await target.h.store.version())).toBe(before);
  await endProjection(command);

  const key = "scratch/machine.md";
  await rename(file, join(target.checkout, ".arc/user/andrew", key));
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  const reference = RecordReferenceSchema.parse({ ...target.h.reference("personal/document"), key });
  expect(success(await target.h.store.read({ reference })).content).toBe(content);
  expect((await settledIndex(target)).entries[path]).toBeUndefined();
  await endProjection(command);
});

it("selects every editable rebuilt Markdown file as changed until save accepts its anchor", async () => {
  const target = await fixture();
  await materialize(target);
  await rm(join(target.location.stateDir, "index"));
  await startProjection({ checkout: target.checkout, store: target.h.store });
  expect(projectionProcessState().diagnostics).toContainEqual({ path: target.checkout, copy: null, mark: {
    reason: expect.stringMatching(/^The projection index was rebuilt with none usable, so 2 Markdown files are marked changed until the next arc save:/u),
    remedy: { text: expect.stringContaining("Run arc save before the next increment check") } } });
  const selected = await projectionSelectionResult(target.h.store, target.checkout, { changed: true });
  expect(selected).toEqual({ status: "ok", result: { paths: [".arc/active/current/meta-work-item-one.md", ".arc/active/current/notes-work-item-one.md"] } });
  await endProjection({ checkout: target.checkout, store: target.h.store });
  expect(await saveProjectionChanges(target.h.store)).toMatchObject({ status: "ok" });
  expect(await projectionSelectionResult(target.h.store, target.checkout, { changed: true })).toEqual({ status: "ok", result: { paths: [] } });
});


it.each(["unbound", "before-flip"] as const)("leaves a spawn dark when its materialize port is %s", async scenario => {
  const target = await fixture();
  if (scenario === "unbound") await materializeSpawnedProjection(target.checkout);
  else {
    const store = overrideEngineStore(target.h.store, { capabilities: { ...target.h.store.capabilities, stateOffBranch: false } });
    const program = new Command("arc").exitOverride();
    program.command("spawn-probe").action(() => materializeSpawnedProjection(target.checkout));
    registerProjectionHooks(program, { input: () => ({ store, checkout: target.h.checkout }), writeError: () => undefined });
    await program.parseAsync(["spawn-probe"], { from: "user" });
  }
  expect(await readProjectionIndex(target.location, true)).toMatchObject({ kind: "unusable", cause: "missing" });
  expect(projectionProcessState().diagnostics).toEqual([]);
  expect(projectionProcessState().roots.size).toBe(0);
});

it("leaves a later spawn dark after its command's materialize port expires", async () => {
  const target = await fixture();
  const program = new Command("arc").exitOverride();
  program.command("probe").action(() => undefined);
  registerProjectionHooks(program, { input: () => ({ store: target.h.store, checkout: target.h.checkout }), writeError: () => undefined });
  await program.parseAsync(["probe"], { from: "user" });
  await materializeSpawnedProjection(target.checkout);
  expect(await readProjectionIndex(target.location, true)).toMatchObject({ kind: "unusable", cause: "missing" });
  expect(projectionProcessState().roots.has(target.checkout)).toBe(false);
});


it("advances a materialized index's state when the next start lays a newer inventory", async () => {
  const target = await fixture();
  expect(await materialize(target)).toMatchObject({ status: "done", value: { kind: "materialized" } });
  const changed = target.h.record.content + "\nNew stored note.\n";
  success(await target.h.store.write(update(target.h, target.h.record, changed)));
  const version = success(await target.h.store.version());
  const command = { checkout: target.checkout, store: target.h.store };
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  await endProjection(command);
  expect((await settledIndex(target)).state).toBe(version);
  expect(parseStampedFile(await readFile(join(target.checkout, ".arc/active/current/notes-work-item-one.md"), "utf8")).content).toBe(changed);
});


it("advances its state past a stored record whose path names an excluded side file it never lays", async () => {
  const target = await fixture();
  const side = await seed(target.h, RecordReferenceSchema.parse({ kind: "personal/document",
    owner: { type: "person", name: "andrew" }, key: "scratch/notes.md~" }), "An editor backup stored as a record.\n");
  const version = success(await target.h.store.version());
  expect(await materialize(target)).toMatchObject({ status: "done", value: { index: { state: version } } });
  await expect(access(join(target.checkout, ".arc/user/andrew/scratch/notes.md~"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(success(await target.h.store.read({ reference: side.reference })).content).toBe(side.content);
});

it("settles copies from both materializations when a spawn binds its root twice", async () => {
  const target = await fixture();
  const path = ".arc/active/current/notes-work-item-one.md";
  await mkdir(join(target.checkout, path, ".."), { recursive: true });
  await writeFile(join(target.checkout, path), renderStampedFile({ content: target.h.record.content, stamp: gitBlobId(target.h.record.content, "sha1") }));
  let firstCopy: string | undefined;
  const program = new Command("arc").exitOverride();
  program.command("spawn-probe").action(async () => {
    await materializeSpawnedProjection(target.checkout);
    firstCopy = projectionProcessState().roots.get(target.checkout)?.copies[0]?.copy;
    expect(firstCopy).toBeDefined();
    await materializeSpawnedProjection(target.checkout);
  });
  registerProjectionHooks(program, { input: () => ({ store: target.h.store, checkout: target.h.checkout }), writeError: () => undefined });
  await program.parseAsync(["spawn-probe"], { from: "user" });
  if (firstCopy === undefined) throw new Error("Missing first replacement copy");
  await expect(readFile(join(target.checkout, firstCopy))).rejects.toMatchObject({ code: "ENOENT" });
});

it("keeps a mismatched partition in a spawned checkout that is not the command's own and reports the mismatch", async () => {
  const target = await fixture();
  const first = await materialize(target);
  if (first.status !== "done") throw new Error("Materialization did not run");
  const header = JSON.parse(await readFile(join(target.location.stateDir, "index"), "utf8")) as { groups: Record<string, { name: string }> };
  const partition = Object.values(header.groups)[0]!.name;
  const bytes = await readFile(join(target.location.stateDir, partition), "utf8");
  const store = overrideEngineStore(target.h.store, { version: () => Promise.reject(new ProjectionPartitionMismatch(partition, target.location)) });
  beginProjectionCommand();
  bindSpawnMaterialization({ store, checkout: target.h.checkout });
  await materializeSpawnedProjection(target.checkout);
  expect(await readFile(join(target.location.stateDir, partition), "utf8")).toBe(bytes);
  expect(projectionProcessState().diagnostics).toContainEqual(expect.objectContaining({ path: target.checkout,
    mark: expect.objectContaining({ reason: expect.stringContaining(`mismatched index partition: Projection partition ${partition}`) }) }));
});

it("reports a spawn's lost lease as lost, with the lock's report", async () => {
  const target = await fixture();
  let now = Date.now(), replacement: AdvisoryLockHandle | undefined;
  const store = overrideEngineStore(target.h.store, { version: async () => {
    now = Date.now() + ADVISORY_LEASE_DURATION_MS + 1000;
    replacement = await acquireAdvisoryLock(join(target.location.stateDir, PROJECTION_LOCK_FILE), {
      pid: process.pid, processInstance: "replacement", processScope: "replacement-scope", now: () => now,
      leaseDurationMs: ADVISORY_LEASE_DURATION_MS, maxWaitMs: 200 });
    return target.h.store.version();
  } });
  beginProjectionCommand();
  bindSpawnMaterialization({ store, checkout: target.h.checkout, ports: () => ({ ...createProjectionEnginePorts(target.checkout),
    lock: { now: () => now, resolveProcessScope: () => Promise.resolve("original-scope"), scheduleEvery: () => () => undefined } }) });
  try { await materializeSpawnedProjection(target.checkout); }
  finally { if (replacement !== undefined) await releaseAdvisoryLockConfirmed(replacement); }
  expect(replacement).toBeDefined();
  expect(projectionProcessState().diagnostics).toContainEqual(expect.objectContaining({ path: target.checkout,
    mark: expect.objectContaining({ reason: expect.stringContaining("Projection materialization lost its lease") }) }));
});

/** This command's sync restoration reports for the checkout, read before the command ends. */
function restorationReports(checkout: string): unknown[] {
  return projectionProcessState().diagnostics.filter(each => each.path === checkout && each.mark.reason.startsWith("Projection restoration"));
}

it("reports a sync restoration held by another command's lease with its holder, and restores once the lease is free", async () => {
  const target = await fixture();
  expect(await materialize(target)).toMatchObject({ status: "done" });
  let denied = false;
  const lock = { readFile: (path: string) => denied ? Promise.reject(Object.assign(new Error("denied"), { code: "EACCES" })) : readFile(path, "utf8") };
  const command = { checkout: target.checkout, store: target.h.store, ports: () => ({ ...createProjectionEnginePorts(target.checkout), maxWaitMs: 200, lock }) };
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  const other = await acquireAdvisoryLock(join(target.location.stateDir, PROJECTION_LOCK_FILE), {
    pid: process.pid, processInstance: "another-command", processScope: "another-scope", now: () => Date.now(),
    leaseDurationMs: ADVISORY_LEASE_DURATION_MS, maxWaitMs: 200 });
  try {
    await restoreSyncProjection(target.h.store, target.checkout, {});
    denied = true;
    await restoreSyncProjection(target.h.store, target.checkout, {});
  } finally {
    denied = false;
    await releaseAdvisoryLockConfirmed(other);
  }
  const remedy = { text: "Retry arc sync once that command finishes." };
  expect(restorationReports(target.checkout)).toEqual([
    { path: target.checkout, copy: null, mark: { reason: expect.stringContaining("another-command"), remedy } },
    { path: target.checkout, copy: null, mark: { reason: "Projection restoration waited on a lease. Another command holds the projection lock.", remedy } },
  ]);
  await rm(join(target.checkout, HELD.notes));
  await restoreSyncProjection(target.h.store, target.checkout, {});
  expect(restorationReports(target.checkout)).toHaveLength(2);
  expect(parseStampedFile(await readFile(join(target.checkout, HELD.notes), "utf8")).content).toBe(target.h.record.content);
  await endProjection(command);
});

it("reports a sync restoration that lost its lease with the lock's report, and restores on retry", async () => {
  const target = await fixture();
  expect(await materialize(target)).toMatchObject({ status: "done" });
  let now = Date.now(), replacement: AdvisoryLockHandle | undefined;
  const lock = { now: () => now, resolveProcessScope: () => Promise.resolve("original-scope"), scheduleEvery: () => () => undefined };
  const command = { checkout: target.checkout, store: target.h.store, ports: () => ({ ...createProjectionEnginePorts(target.checkout), lock }) };
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  const stealing = overrideEngineStore(target.h.store, { version: async () => {
    now = Date.now() + ADVISORY_LEASE_DURATION_MS + 1000;
    replacement = await acquireAdvisoryLock(join(target.location.stateDir, PROJECTION_LOCK_FILE), {
      pid: process.pid, processInstance: "replacement", processScope: "replacement-scope", now: () => now,
      leaseDurationMs: ADVISORY_LEASE_DURATION_MS, maxWaitMs: 200 });
    return target.h.store.version();
  } });
  try { await restoreSyncProjection(stealing, target.checkout, {}); }
  finally { if (replacement !== undefined) await releaseAdvisoryLockConfirmed(replacement); }
  expect(replacement).toBeDefined();
  expect(restorationReports(target.checkout)).toEqual([{ path: target.checkout, copy: null, mark: {
    reason: expect.stringContaining("Projection restoration lost its lease: "), remedy: { text: "Retry arc sync." } } }]);
  now = Date.now();
  await rm(join(target.checkout, HELD.notes));
  await restoreSyncProjection(target.h.store, target.checkout, {});
  expect(restorationReports(target.checkout)).toHaveLength(1);
  expect(parseStampedFile(await readFile(join(target.checkout, HELD.notes), "utf8")).content).toBe(target.h.record.content);
  await endProjection(command);
});

async function seedWorkUnit(target: Awaited<ReturnType<typeof fixture>>, name: string) {
  const reference = RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name } });
  const primary = await seed(target.h, reference, makeMetaFixture(name, { owner: "andrew", state: "Active", workClass: "Light", priority: "P1", currentWorkflow: "process-task-loop" }));
  await seed(target.h, recordReferences["work-item/task-list"](primary.reference.owner));
  return primary;
}

async function spawnInto(target: Awaited<ReturnType<typeof fixture>>): Promise<ProjectionIndex> {
  const program = new Command("arc").exitOverride();
  program.command("spawn-probe").action(() => materializeSpawnedProjection(target.checkout));
  registerProjectionHooks(program, { input: () => ({ store: target.h.store, checkout: target.h.checkout }), writeError: () => undefined });
  await program.parseAsync(["spawn-probe"], { from: "user" });
  const disk = await readProjectionIndex(target.location, true, { groups: "all" });
  if (disk.kind !== "index") throw new Error("Missing index");
  return disk.index;
}

function pathsOf(index: ProjectionIndex, name: string): string[] {
  return Object.entries(index.entries).flatMap(([path, entry]) => entry.kind === "record" && entry.reference.owner.name === name ? [path] : []).sort();
}

it("refreshes a spawned checkout's usable index past a record that left the store since its state", async () => {
  const target = await fixture();
  const first = await materialize(target);
  if (first.status !== "done") throw new Error("Materialization did not run");
  const path = ".arc/active/current/notes-work-item-one.md";
  await access(join(target.checkout, path));
  success(await target.h.store.write({ action: "remove", reference: target.h.record.reference, expected: target.h.record.version,
    provenance: { verb: "merge", lifecycleAction: "remove" } }));
  const version = success(await target.h.store.version());
  const index = await spawnInto(target);
  expect(index.state).toBe(version);
  expect(pathsOf(index, "work-item-one")).toEqual([".arc/active/current/meta-work-item-one.md"]);
  await expect(access(join(target.checkout, path))).rejects.toMatchObject({ code: "ENOENT" });
});

it("moves a spawned checkout's files for a work unit archived since its index's state", async () => {
  const target = await fixture();
  const second = await seedWorkUnit(target, "second");
  const first = await materialize(target);
  if (first.status !== "done") throw new Error("Materialization did not run");
  const laid = pathsOf(first.value.index, "second");
  expect(laid).toEqual([".arc/active/in-flight/design-units/second/meta-second.md", ".arc/active/in-flight/design-units/second/tasks-second.md"]);
  success(await target.h.store.write({ action: "put", reference: second.reference, expected: second.version, content: second.content,
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") }, provenance: { verb: "archive", lifecycleAction: "archive" } }));
  const version = success(await target.h.store.version());
  const index = await spawnInto(target);
  expect(index.state).toBe(version);
  const moved = pathsOf(index, "second");
  expect(moved).toHaveLength(2);
  expect(moved.every(path => path.startsWith(".arc/completed/2026-q4/"))).toBe(true);
  for (const path of moved) await access(join(target.checkout, path));
  for (const path of laid) await expect(access(join(target.checkout, path))).rejects.toMatchObject({ code: "ENOENT" });
});

it("reprojects a spawned checkout's usable index when its claim changed since its state", async () => {
  const target = await fixture();
  const second = await seedWorkUnit(target, "second");
  const first = await materialize(target);
  if (first.status !== "done") throw new Error("Materialization did not run");
  expect(pathsOf(first.value.index, "work-item-one")).toContain(".arc/active/current/notes-work-item-one.md");
  await writeWorktreeMarker(target.checkout, { spawnedByArc: true, spawningIdentity: "andrew", createdAt: new Date(0).toISOString(),
    createdFor: boundWorkUnitSubject(second) });
  const index = await spawnInto(target);
  expect(index.projectedUnder).toMatchObject({ claim: "second" });
  expect(pathsOf(index, "second")).toEqual([".arc/active/current/meta-second.md", ".arc/active/current/tasks-second.md"]);
  const former = pathsOf(index, "work-item-one");
  expect(former).toContain(".arc/active/in-flight/design-units/work-item-one/meta-work-item-one.md");
  expect(former.every(path => path.startsWith(".arc/active/in-flight/design-units/work-item-one/"))).toBe(true);
  await expect(access(join(target.checkout, ".arc/active/current/notes-work-item-one.md"))).rejects.toMatchObject({ code: "ENOENT" });
  await access(join(target.checkout, ".arc/active/current/meta-second.md"));
});
