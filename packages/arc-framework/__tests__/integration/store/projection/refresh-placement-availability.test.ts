/** Partial placement evidence cannot erase current cohort copies or visible owners. */
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createAdoptionFixture } from "../../../helpers/store/projection/adoption-fixture.js";
import { overrideEngineStore } from "../../../helpers/store/projection/engine-fixture.js";
import { cohortDoc } from "../../../helpers/store/cohort-rule-input.js";
import { makeMetaFixture } from "../../../helpers/meta-fixture.js";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { seed, success, testProvenance, update } from "../../../helpers/store/suite-tools.js";
import { ConflictRecordSchema } from "../../../../src/lib/store/index.js";
import { canonicalize } from "../../../../src/lib/kernel/canonical/canonical-json.js";
import { OwnerIdentitySchema, recordReferences, RecordReferenceSchema } from "../../../../src/lib/store/identity.js";
import { StoreRefusalSchema } from "../../../../src/lib/store/refusal.js";
import { startProjection, endProjection } from "../../../../src/lib/store/projection/engine.js";
import { readProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import { parseStampedFile } from "../../../../src/lib/store/projection/stamp.js";
import { projectionProcessState } from "../../../../src/lib/store/projection/process-state.js";
import type { Store } from "../../../../src/lib/store/contract.js";
import { createExecaGitExec } from "../../../../src/lib/git/process-executor.js";
import { timeLimit } from "../../../helpers/time-limit.js";

const directories: string[] = [];
const AVAILABILITY_TIMEOUT_MS = timeLimit("derived147790ms");
const copy = ".arc/active/current/cohort-group.md";
const peerPath = ".arc/active/in-flight/design-units/beta/meta-beta.md";
const personalPath = ".arc/user/andrew/scratch/independent.md";
afterEach(async () => { await removeGitBackedDirs(directories.splice(0)); });

async function fixture(ownLayout: "nested" | "flat" = "nested") {
  const h = await createAdoptionFixture({ placement: { kind: "active" }, ownLayout });
  directories.push(h.f.root);
  const cohort = await seed(h.f, recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "group" })), cohortDoc().content);
  success(await h.f.store.write(update(h.f, h.primary, makeMetaFixture("alpha", { state: "Active", owner: "andrew",
    workClass: "Light", priority: "P1", currentWorkflow: "process-task-loop", cohort: "group" }))));
  const primary = success(await h.f.store.read({ reference: h.primary.reference }));
  const peer = await seed(h.f, recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name: "beta" })),
    makeMetaFixture("beta", { state: "Active", owner: "andrew", workClass: "Light", priority: "P1",
      currentWorkflow: "process-task-loop", nextAction: "Initial peer action" }), { kind: "active" });
  const personal = await seed(h.f, RecordReferenceSchema.parse({ kind: "personal/document",
    owner: { type: "person", name: "andrew" }, key: "scratch/independent.md" }), "Independent base.\n");
  const exec = createExecaGitExec();
  await exec("git", ["config", "arc.inflightView", "all"], { cwd: h.f.root });
  await rm(join(h.projected.location.stateDir, "index"));
  const cycle = async (store: Store = h.f.store) => {
    const command = { checkout: h.f.root, store };
    expect(await startProjection(command)).toMatchObject({ kind: "ready" });
    await endProjection(command);
  };
  await cycle();
  const disk = async () => {
    const read = await readProjectionIndex(h.projected.location, true, { groups: "all" });
    if (read.kind !== "index") throw new Error("The fixture lost its projection index");
    return read.index;
  };
  return { ...h, primary, peer, personal, cohort, cycle, disk, exec };
}

for (const previous of ["nested", "flat"] as const) {
  it(`preserves an unreadable cohort copy while changing from ${previous} layout and retries after repair`, async () => {
    const h = await fixture(previous), target = previous === "nested" ? "flat" : "nested";
    const oldFolder = previous === "nested" ? ".arc/active/current" : ".arc/active";
    const targetFolder = target === "nested" ? ".arc/active/current" : ".arc/active";
    const oldPath = join(h.f.root, oldFolder, "cohort-group.md"), targetPath = join(h.f.root, targetFolder, "cohort-group.md");
    const original = await readFile(oldPath, "utf8"), before = await h.disk();
    const version = success(await h.f.store.version());
    await writeFile(join(h.f.root, ".arc/system/arc-config.yml"), `layout.active: ${target}\n`);
    let failed = true;
    const refusal = StoreRefusalSchema.parse({ code: "namespace-corrupt", class: "terminal", namespace: "refs/arc/project/cohorts",
      condition: "Named cohort lookup unavailable.", remedy: { text: "Repair the cohort read and refresh again." } });
    const store = overrideEngineStore(h.f.store, { read: input => failed && input.reference.kind === "cohort/document" && input.reference.owner.type === "cohort"
      && input.reference.owner.uid === undefined ? Promise.resolve({ status: "refused", refusal }) : h.f.store.read(input) });
    await h.cycle(store);
    expect(projectionProcessState().diagnostics.some(each => each.mark.reason === refusal.condition)).toBe(true);
    expect(await h.disk()).toMatchObject({ reprojectionPending: true, projectedUnder: before.projectedUnder });
    expect(await readFile(oldPath, "utf8")).toBe(original);
    await expect(readFile(targetPath)).rejects.toMatchObject({ code: "ENOENT" });
    expect(parseStampedFile(await readFile(join(h.f.root, targetFolder, "meta-alpha.md"), "utf8")).content).toBe(h.primary.content);
    failed = false;
    await h.cycle(store);
    expect(parseStampedFile(await readFile(targetPath, "utf8")).content).toBe(h.cohort.content);
    await expect(readFile(oldPath)).rejects.toMatchObject({ code: "ENOENT" });
    const current = await h.disk();
    expect(current.projectedUnder.layoutActive).toBe(target);
    expect(current.reprojectionPending).toBeUndefined();
    expect(current.state).toBe(version);
    expect(success(await h.f.store.version())).toBe(version);
  }, AVAILABILITY_TIMEOUT_MS);
}

for (const fault of ["own-primary", "cohort", "rebuild"] as const) {
  it(`keeps uncertain placement during ${fault} failure and converges after read repair alone`, async () => {
    const h = await fixture(), heldPath = copy;
    const original = await readFile(join(h.f.root, heldPath), "utf8"), before = await h.disk();
    if (fault === "own-primary") success(await h.f.store.write(update(h.f, h.cohort, h.cohort.content + "\nA cohort update.\n")));
    if (fault === "cohort") success(await h.f.store.write(update(h.f, h.primary, h.primary.content + "\nAn independent metadata update.\n")));
    success(await h.f.store.write(update(h.f, h.personal, "Independent update.\n")));
    const version = success(await h.f.store.version());
    let failed = true;
    const refusal = StoreRefusalSchema.parse({ code: "namespace-corrupt", class: "terminal", namespace: "refs/arc/project/work-items",
      condition: `Placement evidence unavailable: ${fault}`, remedy: { text: "Repair the placement read and retry." } });
    const expired = StoreRefusalSchema.parse({ code: "state-unresolvable", class: "recoverable", historyRefs: [],
      condition: "The saved projection anchor expired.", remedy: { text: "Rebuild from current state." } });
    const store = overrideEngineStore(h.f.store, {
      read: input => failed && input.asOf === undefined && (fault === "own-primary" && input.reference.kind === "work-item/meta"
        && input.reference.owner.name === "alpha" || fault === "cohort" && input.reference.kind === "cohort/document")
        ? Promise.resolve({ status: "refused", refusal }) : h.f.store.read(input),
      list: input => failed && input.family === "work-item" && input.owner === undefined && fault === "rebuild"
        ? Promise.resolve({ status: "refused", refusal }) : h.f.store.list(input),
      changes: input => fault === "rebuild" ? Promise.resolve({ status: "refused", refusal: expired }) : h.f.store.changes(input),
    });
    await h.cycle(store);
    expect(await readFile(join(h.f.root, heldPath), "utf8")).toBe(original);
    expect(parseStampedFile(await readFile(join(h.f.root, personalPath), "utf8")).content).toBe("Independent update.\n");
    const held = await h.disk();
    expect(held.state).toBe(before.state);
    expect(projectionProcessState().diagnostics.some(each => each.mark.reason === refusal.condition)).toBe(true);
    failed = false;
    await h.cycle(store);
    const content = parseStampedFile(await readFile(join(h.f.root, heldPath), "utf8")).content;
    expect(content).toBe(fault === "own-primary" ? h.cohort.content + "\nA cohort update.\n" : h.cohort.content);
    const current = await h.disk();
    expect(current.state).toBe(version);
    expect(current.reprojectionPending).toBeUndefined();
    expect(success(await h.f.store.version())).toBe(version);
  }, AVAILABILITY_TIMEOUT_MS);
}

it("lays a peer's update from its own primary while the active inventory listing fails", async () => {
  const h = await fixture();
  const updated = h.peer.content.replace("Initial peer action", "Updated peer action");
  success(await h.f.store.write(update(h.f, h.peer, updated)));
  const version = success(await h.f.store.version());
  const refusal = StoreRefusalSchema.parse({ code: "namespace-corrupt", class: "terminal", namespace: "refs/arc/project/work-items",
    condition: "Placement evidence unavailable: view", remedy: { text: "Repair the placement read and retry." } });
  const inventoryReads: unknown[] = [];
  const store = overrideEngineStore(h.f.store, {
    list: input => {
      if (input.family !== "work-item" || input.owner !== undefined) return h.f.store.list(input);
      inventoryReads.push(input);
      return Promise.resolve({ status: "refused", refusal });
    },
  });
  await h.cycle(store);
  expect(parseStampedFile(await readFile(join(h.f.root, peerPath), "utf8")).content).toBe(updated);
  expect(inventoryReads).toEqual([]);
  expect((await h.disk()).state).toBe(version);
}, AVAILABILITY_TIMEOUT_MS);

type PeerPlacement = "active" | "backlog" | "cohort-view";

async function laidPeerNotes(h: Awaited<ReturnType<typeof fixture>>, placement: PeerPlacement = "active") {
  if (placement === "cohort-view") await h.exec("git", ["config", "arc.inflightView", "cohort"], { cwd: h.f.root });
  const name = { active: "beta", backlog: "delta", "cohort-view": "epsilon" }[placement];
  const peer = placement === "active" ? h.peer : await seed(h.f, recordReferences["work-item/meta"](OwnerIdentitySchema.parse({
    type: "work-item", name })), makeMetaFixture(name, { owner: "andrew", workClass: "Light", priority: "P1", nextAction: "Initial peer action",
    ...placement === "backlog" ? { state: "Planning", currentWorkflow: "draft-design" }
      : { state: "Active", currentWorkflow: "process-task-loop", cohort: "group" } }),
  placement === "backlog" ? { kind: "backlog", commitment: "planned" } : { kind: "active" });
  const notes = await seed(h.f, recordReferences["work-item/notes"](peer.reference.owner), "Peer notes.\n");
  await h.cycle();
  const path = placement === "backlog" ? `.arc/backlog/planned/${name}/notes-${name}.md` : `.arc/active/in-flight/design-units/${name}/notes-${name}.md`;
  expect(parseStampedFile(await readFile(join(h.f.root, path), "utf8")).content).toBe("Peer notes.\n");
  return { peer, notes, path };
}

for (const placement of ["active", "backlog", "cohort-view"] as const) {
  it(`holds a peer's changed ${placement} notes while its owner listing omits its unreadable metadata`, async () => {
    const h = await fixture();
    const { peer, notes, path } = await laidPeerNotes(h, placement);
    const before = await h.disk();
    success(await h.f.store.write(update(h.f, peer, peer.content.replace("Initial peer action", "Updated peer action"))));
    success(await h.f.store.write(update(h.f, notes, "Updated peer notes.\n")));
    const version = success(await h.f.store.version());
    let failed = true;
    const store = overrideEngineStore(h.f.store, {
      list: async input => {
        const listing = await h.f.store.list(input);
        if (!failed || input.owner?.name !== peer.reference.owner.name || listing.status !== "ok"
          || listing.result.status !== "complete") return listing;
        return { status: "ok", result: { ...listing.result, missed: true,
          records: listing.result.records.filter(record => record.reference.kind !== "work-item/meta"),
          diagnostics: [{ kind: "unreadable", key: "meta", condition: "Peer metadata unreadable.", remedy: { text: "Repair it." } }] } };
      },
    });
    await h.cycle(store);
    expect(parseStampedFile(await readFile(join(h.f.root, path), "utf8")).content).toBe("Peer notes.\n");
    expect((await h.disk()).state).toBe(before.state);
    failed = false;
    await h.cycle(store);
    expect(parseStampedFile(await readFile(join(h.f.root, path), "utf8")).content).toBe("Updated peer notes.\n");
    expect((await h.disk()).state).toBe(version);
  }, AVAILABILITY_TIMEOUT_MS);
}

it("holds a reassigned peer's files in place while a malformed entry leaves its listing incomplete", async () => {
  const h = await fixture();
  await h.exec("git", ["config", "arc.inflightView", "mine"], { cwd: h.f.root });
  const { notes, path } = await laidPeerNotes(h);
  const before = await h.disk();
  success(await h.f.store.write(update(h.f, h.peer, makeMetaFixture("beta", { state: "Active", owner: "bob", workClass: "Light",
    priority: "P1", currentWorkflow: "process-task-loop", nextAction: "Initial peer action" }))));
  success(await h.f.store.write(update(h.f, notes, "Updated peer notes.\n")));
  const version = success(await h.f.store.version());
  let failed = true;
  // A malformed entry under beta shows in every work-item listing that walks beta's records.
  const store = overrideEngineStore(h.f.store, {
    list: async input => {
      const listing = await h.f.store.list(input);
      if (!failed || input.family !== "work-item" || input.owner !== undefined && input.owner.name !== "beta"
        || listing.status !== "ok" || listing.result.status !== "complete") return listing;
      return { status: "ok", result: { ...listing.result, missed: true, diagnostics: [...listing.result.diagnostics,
        { kind: "malformed", key: "bad-entry", condition: "Unrecognized stored entry.", remedy: { text: "Repair it." } }] } };
    },
  });
  await h.cycle(store);
  expect(parseStampedFile(await readFile(join(h.f.root, peerPath), "utf8")).content).toBe(h.peer.content);
  expect(parseStampedFile(await readFile(join(h.f.root, path), "utf8")).content).toBe("Peer notes.\n");
  expect((await h.disk()).state).toBe(before.state);
  failed = false;
  await h.cycle(store);
  for (const each of [peerPath, path]) await expect(readFile(join(h.f.root, each))).rejects.toMatchObject({ code: "ENOENT" });
  expect((await h.disk()).state).toBe(version);
}, AVAILABILITY_TIMEOUT_MS);

it("lays a visible peer's notes while another re-planned peer's metadata holds a stored conflict", async () => {
  const h = await fixture();
  const { notes, path } = await laidPeerNotes(h);
  const gamma = await seed(h.f, recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name: "gamma" })),
    makeMetaFixture("gamma", { state: "Active", owner: "andrew", workClass: "Light", priority: "P1",
      currentWorkflow: "process-task-loop" }), { kind: "active" });
  await h.cycle();
  const value = { reference: gamma.reference, content: gamma.content, version: gamma.version, formatVersion: gamma.formatVersion,
    ...(gamma.placement ? { placement: gamma.placement } : {}) };
  const label = { actor: "external-writer", time: "2026-01-01T00:00:00.000Z" };
  success(await h.f.store.write({ action: "put", expected: null, provenance: testProvenance,
    reference: RecordReferenceSchema.parse({ owner: gamma.reference.owner, kind: "work-item/conflict-record", key: "external-conflict" }),
    content: canonicalize(ConflictRecordSchema.parse({ record: gamma.reference, location: { kind: "record" }, base: value,
      current: { value, label }, incoming: { value: null, label } })) }));
  success(await h.f.store.write(update(h.f, notes, "Updated peer notes.\n")));
  await h.cycle();
  expect(parseStampedFile(await readFile(join(h.f.root, path), "utf8")).content).toBe("Updated peer notes.\n");
}, AVAILABILITY_TIMEOUT_MS);
