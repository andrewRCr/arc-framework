/** Store-backed view targets preserve exact work-unit identity and lifecycle placement. */
import { boundWorkUnitSubject } from "../../helpers/store/bound-checkout.js";
import { mkdtemp, readFile, rm, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { createViewDependencies } from "../../../src/handlers/view.js";
import { OwnerIdentitySchema, recordReferences, RecordReferenceSchema } from "../../../src/lib/store/identity.js";
import { writeWorktreeOwnershipMarker, writeWorktreeMarker, resolveWorktreeMarkerPath } from "../../../src/lib/git/worktree-marker.js";
import { resolveViewArtifact } from "../../../src/lib/view-artifact.js";
import { runView } from "../../../src/commands/view.js";
import { WorkUnitReadPlacementSchema } from "../../../src/lib/store/placement.js";
import { workItemArtifactPath } from "../../../src/lib/store/lifecycle-storage.js";
import { TransientIdentityRecordV3Schema, serializeTransientIdentityRecord } from "../../../src/lib/errand/identity-record.js";
import { recordPut } from "../../../src/lib/store/lifecycle-write.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../../src/lib/kernel/index.js";
import { createLifecycleHarness, lifecycleSuccess } from "../../helpers/store/lifecycle-harness.js";
import { scriptGitExec } from "../../helpers/git-exec-fake.js";
import { recordKey } from "../../helpers/store/model.js";
import { createClashDouble } from "../../helpers/store/clash-double.js";
import type { StoreRecord } from "../../../src/lib/store/read.js";

const folders: string[] = [];
afterEach(async () => { await Promise.all(folders.splice(0).map(path => rm(path, { recursive: true, force: true }))); });
async function fixture() {
  const cwd = await mkdtemp(join(tmpdir(), "arc-view-store-")); folders.push(cwd);
  const h = createLifecycleHarness();
  const { exec } = scriptGitExec([{ match: { predicate: () => true }, responses: [{ failure: { exitCode: 128, stderr: "fatal: not a git repository" } }] }]);
  const deps = createViewDependencies(cwd, path => readFile(path, "utf8"), exec, "alice", h.store);
  return { ...h, cwd, exec, deps };
}

function uidOf(record: StoreRecord): string {
  const { owner } = record.reference;
  if (owner.type === "person" || owner.uid === undefined) throw new Error("Expected a stored UID");
  return owner.uid;
}

const viewMeta = (cwd: string, deps: ReturnType<typeof createViewDependencies>, forSlug: string, path = false) =>
  runView({ cwd, project: false, identity: "alice", kind: "meta", forSlug, path }, {
    resolveArtifact: input => resolveViewArtifact(input, deps), readFile: deps.readFile });

it("names unbound recovery exits for an ambient view and resolves after binding", async () => {
  const f = await fixture(), meta = await f.seedMeta("demo", { owner: "alice" });
  await writeWorktreeOwnershipMarker(f.cwd, { createdByArc: true, createdFor: { kind: "work-unit", name: "demo" }, spawningIdentity: "alice", now: 0 });
  const result = await f.deps.resolveAmbientTarget({ cwd: f.cwd, identity: "alice" });
  expect(result).toMatchObject({ status: "unavailable", message: expect.stringContaining("arc materialize demo --here") });
  expect(result).toMatchObject({ message: expect.stringContaining("arc locus release") });
  await writeWorktreeOwnershipMarker(f.cwd, { createdByArc: true, createdFor: boundWorkUnitSubject(meta), spawningIdentity: "alice", now: 0 });
  expect(await f.deps.resolveAmbientTarget({ cwd: f.cwd, identity: "alice" })).toMatchObject({ status: "resolved", slug: "demo" });
});

it.each(["former", "reused"] as const)("resolves a %s slug to the selected live store identity", async scenario => {
  const f = await fixture(), original = await f.seedMeta("original");
  let expected: typeof original;
  if (scenario === "former") {
    const reference = RecordReferenceSchema.parse({ ...original.reference, owner: { ...original.reference.owner, name: "renamed" } });
    lifecycleSuccess(await f.store.write({ ...recordPut(original, { content: original.content.replaceAll("original", "renamed") }), reference,
      provenance: { verb: "rename", lifecycleAction: "rename" } }));
    expected = lifecycleSuccess(await f.store.read({ reference }));
  } else {
    lifecycleSuccess(await f.store.write({ ...recordPut(original, { placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }), provenance: { verb: "archive", lifecycleAction: "archive" } }));
    expected = await f.seedMeta("original");
  }
  const result = await f.deps.resolveExplicitTarget({ cwd: f.cwd, slug: "original" });
  expect(result).toMatchObject({ status: "resolved", slug: expected.reference.owner.name, location: "active",
    placement: { kind: "active", scope: { kind: "project" } }, artifactSource: { kind: "store", reference: expected.reference } });
  if (result.status === "resolved") expect(result.metaPath).toBe(join(f.cwd, `.arc/active/meta-${expected.reference.owner.name}.md`));
});


it("selects the exact unit a UID names when a live unit has taken its slug, and reports one that names nothing", async () => {
  const f = await fixture(), first = await f.seedMeta("reused");
  lifecycleSuccess(await f.store.write({ ...recordPut(first, { placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }),
    provenance: { verb: "archive", lifecycleAction: "archive" } }));
  await f.seedMeta("reused");
  expect(await f.deps.resolveExplicitTarget({ cwd: f.cwd, slug: uidOf(first) })).toMatchObject({ status: "resolved", slug: "reused",
    location: "completed", artifactSource: { kind: "store", reference: first.reference } });
  const missing = "11111111-2222-4333-8444-555555555555";
  expect(await f.deps.resolveExplicitTarget({ cwd: f.cwd, slug: missing })).toEqual({ status: "unavailable", slug: missing });
});

type ViewFixture = Pick<Awaited<ReturnType<typeof fixture>>, "cwd" | "deps">;

const archive = async (f: Awaited<ReturnType<typeof fixture>>, unit: StoreRecord): Promise<void> => {
  lifecycleSuccess(await f.store.write({ ...recordPut(unit, { placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }),
    provenance: { verb: "archive", lifecycleAction: "archive" } }));
};

async function resolvedTarget(f: ViewFixture, forSlug: string) {
  const target = await f.deps.resolveExplicitTarget({ cwd: f.cwd, slug: forSlug });
  if (target.status !== "resolved") throw new Error("Expected a resolved unit");
  return target;
}

/** lay a file with unsaved edits where this checkout keeps the selected unit's meta */
async function layMeta(f: ViewFixture, forSlug: string): Promise<string> {
  const { metaPath } = await resolvedTarget(f, forSlug);
  await mkdir(dirname(metaPath), { recursive: true }); await writeFile(metaPath, "Unsaved edit\n");
  return metaPath;
}

/** expect a UID to show the stored record and to give a path or editor consumer the command that shows it */
async function expectStoredOnly(f: ViewFixture, unit: StoreRecord, content: string, kind = "meta"): Promise<void> {
  const uid = uidOf(unit), launchEditor = vi.fn(async () => {});
  const view = (destination: { path?: boolean; editor?: boolean; editorAllowed?: boolean }) =>
    runView({ cwd: f.cwd, project: false, identity: "alice", kind, forSlug: uid, ...destination }, {
      resolveArtifact: input => resolveViewArtifact(input, f.deps), readFile: f.deps.readFile, launchEditor });
  const shown = await view({});
  expect(shown).toMatchObject({ exitCode: 0, stdout: expect.stringContaining(content) });
  expect(shown.stdout).not.toContain("Unsaved edit");
  const refused = { exitCode: 1, stdout: "",
    stderr: expect.stringContaining(`was selected by UID, which opens no file. Read it by rendering: arc view ${kind} --for ${uid}.`) };
  expect(await view({ path: true })).toMatchObject(refused);
  expect(await view({ editor: true, editorAllowed: true })).toMatchObject(refused);
  expect(launchEditor).not.toHaveBeenCalled();
}

it.each(["active", "planned", "archived"] as const)("shows only the stored record for the UID of a unit that is %s, and opens its file by slug", async state => {
  const f = await fixture(), unit = state === "planned"
    ? await f.seedMeta("alpha", { owner: "alice", state: "Planning", currentWorkflow: null }, { kind: "backlog", commitment: "planned" })
    : await f.seedMeta("alpha", { owner: "alice" });
  if (state === "archived") await archive(f, unit);
  const path = await layMeta(f, "alpha");
  await expectStoredOnly(f, unit, "alice");
  expect(await viewMeta(f.cwd, f.deps, "alpha")).toMatchObject({ exitCode: 0, stdout: expect.stringContaining("Unsaved edit") });
  expect(await viewMeta(f.cwd, f.deps, "alpha", true)).toEqual({ stdout: `${path}\n`, stderr: "", exitCode: 0 });
});

it("shows each unit's own stored record by UID after an archived unit's slug is reused", async () => {
  const f = await fixture(), first = await f.seedMeta("alpha", { owner: "alice" });
  await archive(f, first);
  const renewed = await f.seedMeta("alpha", { owner: "bob" });
  for (const unit of [first, renewed]) await layMeta(f, uidOf(unit));
  await expectStoredOnly(f, first, "alice");
  await expectStoredOnly(f, renewed, "bob");
});

it("shows each unit's own stored record by UID while two live units share a slug", async () => {
  const f = await fixture(), mine = await f.seedMeta("alpha", { owner: "alice" }), other = await f.seedMeta("beta", { owner: "bob" });
  const store = createClashDouble(f.store, { slug: "alpha", holders: [mine.reference, other.reference] });
  const clashed = { cwd: f.cwd, deps: createViewDependencies(f.cwd, file => readFile(file, "utf8"), f.exec, "alice", store) };
  for (const unit of [mine, other]) await layMeta(clashed, uidOf(unit));
  await expectStoredOnly(clashed, mine, "alice");
  await expectStoredOnly(clashed, other, "bob");
});

it("shows only the stored cohort document for a member's UID", async () => {
  const f = await fixture();
  await f.seed(recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "group" })), "# Cohort: group\n\n**Purpose:** Deliver the group.\n");
  const member = await f.seedMeta("alpha", { cohort: "group" }), options = { cwd: f.cwd, project: false, identity: "alice", kind: "cohort", forSlug: "alpha", path: true };
  const held = await f.deps.readStoreArtifact?.({ kind: "cohort", project: false, identity: "alice", target: await resolvedTarget(f, "alpha") });
  if (held?.status !== "found") throw new Error("Expected the cohort document's path");
  await mkdir(dirname(held.path), { recursive: true }); await writeFile(held.path, "Unsaved edit\n");
  await expectStoredOnly(f, member, "Deliver the group.", "cohort");
  expect(await runView(options, { resolveArtifact: input => resolveViewArtifact(input, f.deps), readFile: f.deps.readFile }))
    .toEqual({ stdout: `${held.path}\n`, stderr: "", exitCode: 0 });
});

it.each(["slug", "UID"] as const)("names the %s it was given in the design retry", async selector => {
  const f = await fixture(), meta = await f.seedMeta("alpha", { design: ["spec-alpha.md"] }), list = f.store.list.bind(f.store);
  f.store.list = async query => {
    const listed = await list(query);
    return query.owner === undefined || listed.status !== "ok" || listed.result.status !== "complete" ? listed : { status: "ok", result: {
      ...listed.result, missed: true, diagnostics: [{ kind: "malformed", key: "design", condition: "The design is damaged.",
        remedy: { text: "Repair it." } }] } };
  };
  const given = selector === "UID" ? uidOf(meta) : "alpha";
  const artifact = await resolveViewArtifact({ cwd: f.cwd, project: false, identity: "alice", forSlug: given, kind: "design" }, f.deps);
  expect(artifact).toMatchObject({ status: "error", message: expect.stringContaining(`retry arc view design --for ${given}.`) });
});

it("opens a completed work unit's projected meta by default", async () => {
  const f = await fixture(), meta = await f.seedMeta("archived", { state: "Shipped", currentWorkflow: null });
  lifecycleSuccess(await f.store.write({ ...recordPut(meta, { placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }), provenance: { verb: "archive", lifecycleAction: "archive" } }));
  const archived = lifecycleSuccess(await f.store.read({ reference: meta.reference }));
  const placement = WorkUnitReadPlacementSchema.parse(archived.placement);
  if (placement.kind !== "completed") throw new Error("Expected completed fixture");
  const path = join(f.cwd, await workItemArtifactPath(f.cwd, { name: "archived" }, "meta", placement, null));
  await mkdir(dirname(path), { recursive: true }); await writeFile(path, archived.content);
  const result = await runView({ cwd: f.cwd, project: false, identity: "alice", forSlug: "archived", path: true }, {
    resolveArtifact: input => resolveViewArtifact(input, f.deps), readFile: f.deps.readFile });
  expect(result).toEqual({ stdout: `${path}\n`, stderr: "", exitCode: 0 });
});

it("preserves ambiguous completed lookup evidence and the projected-file route", async () => {
  const f = await fixture();
  await f.seedMeta("archived", { state: "Shipped", currentWorkflow: null }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
  await f.seed(recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "archived" })),
    "# Cohort: archived\n\n**Purpose:** Coordinate members.\n", { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
  const lookup = await f.store.lookup({ kind: "slug", slug: SlugSchema.parse("archived") });
  expect(lookup.status).toBe("refused");
  if (lookup.status !== "refused") throw new Error("Expected ambiguous fixture");
  const artifact = await resolveViewArtifact({ cwd: f.cwd, project: false, identity: "alice", forSlug: "archived", kind: "meta" }, f.deps);
  expect(artifact.status).toBe("error");
  if (artifact.status !== "error") throw new Error("Expected ambiguous target refusal");
  expect(artifact.message).toContain(lookup.refusal.condition);
  expect(artifact.message).toContain(lookup.refusal.remedy.text);
  expect(artifact.message).toContain("completed/");
});

it("views the later completed work unit when its slug has been reused", async () => {
  const f = await fixture();
  await f.seedMeta("archived", { state: "Shipped", currentWorkflow: null }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
  const latest = await f.seedMeta("archived", { state: "Shipped", currentWorkflow: null }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
  const target = await f.deps.resolveExplicitTarget({ cwd: f.cwd, slug: "archived" });
  expect(target).toMatchObject({ status: "resolved", artifactSource: { kind: "store", reference: latest.reference } });
});


it.each(["missing", "errand"] as const)("keeps a %s subject on the ordinary unknown-work-unit refusal", async scenario => {
  const f = await fixture();
  await f.seedMeta("existing-work");
  if (scenario === "errand") {
    const record = TransientIdentityRecordV3Schema.parse({ version: 3, kind: "errand", purpose: "errand", slug: "fix-it", owner: "alice", intent: "Fix it",
      claimId: "a".repeat(32), branch: "chore/fix-it", origin: "description", originEntry: null, state: "open", savedHead: null,
      changeRequest: null, createdAt: "2026-10-18T00:00:00Z", updatedAt: "2026-10-18T00:00:00Z" });
    await f.seed(recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: "fix-it" })), serializeTransientIdentityRecord(record), { kind: "active" });
  }
  const result = await runView({ cwd: f.cwd, project: false, identity: "alice", kind: "meta", forSlug: "fix-it" }, {
    resolveArtifact: input => resolveViewArtifact(input, f.deps), readFile: f.deps.readFile });
  expect(result).toEqual({ stdout: "", stderr: 'Design unit "fix-it" is unavailable in this checkout.\n', exitCode: 1 });
});

it("retains malformed metadata's repair evidence and resolves after repair", async () => {
  const f = await fixture(), meta = await f.seedMeta("damaged"), read = f.store.read.bind(f.store);
  f.store.read = async () => ({ status: "refused", refusal: { code: "record-malformed", class: "recoverable", reference: meta.reference,
    rule: "lifecycle.meta-fields", condition: "Metadata fields are damaged.", remedy: { text: "Repair metadata fields and retry." } } });
  const artifact = await resolveViewArtifact({ cwd: f.cwd, project: false, identity: "alice", forSlug: "damaged", kind: "meta" }, f.deps);
  expect(artifact).toMatchObject({ status: "error", message: expect.stringContaining("Metadata fields are damaged. Repair metadata fields and retry.") });
  f.store.read = read;
  expect(await f.deps.resolveExplicitTarget({ cwd: f.cwd, slug: "damaged" })).toMatchObject({ status: "resolved", artifactSource: { kind: "store", reference: meta.reference } });
});


it.each(["none", "errand"] as const)("names the explicit target remedy for a %s checkout claim", async claim => {
  const f = await fixture();
  if (claim === "errand") await writeWorktreeMarker(f.cwd, { spawnedByArc: true, spawningIdentity: "alice", createdAt: new Date(0).toISOString(),
    createdFor: { kind: "errand", slug: "fix-it", claimId: "a".repeat(32) }, provisioning: "ready" });
  const result = await runView({ cwd: f.cwd, project: false, identity: "alice", kind: "meta" }, {
    resolveArtifact: input => resolveViewArtifact(input, f.deps), readFile: f.deps.readFile });
  expect(result.exitCode).toBe(1);
  expect(result.stderr).toContain("No design-unit claim resolved for this checkout.");
  expect(result.stderr).toContain("arc view <kind> --for <slug>");
});


it("retains a malformed marker's warning in the no-claim remedy and resolves after repair", async () => {
  const f = await fixture(); const meta = await f.seedMeta("demo");
  const marker = resolveWorktreeMarkerPath(f.cwd);
  await mkdir(dirname(marker), { recursive: true }); await writeFile(marker, "not JSON");
  const options = { cwd: f.cwd, project: false, identity: "alice", kind: "meta" };
  const result = await resolveViewArtifact(options, f.deps);
  expect(result).toMatchObject({ status: "error", message: expect.stringContaining("malformed JSON") });
  if (result.status === "error") expect(result.message).toContain("arc view <kind> --for <slug>");
  await writeWorktreeOwnershipMarker(f.cwd, { createdByArc: true, spawningIdentity: "alice", now: 0,
    createdFor: boundWorkUnitSubject(meta) });
  expect(await f.deps.resolveAmbientTarget({ cwd: f.cwd, identity: "alice" })).toMatchObject({ status: "resolved", slug: "demo" });
});

it("names every candidate when checkout-held work units are ambiguous", async () => {
  const f = await fixture(), first = await f.seedMeta("first"), second = await f.seedMeta("second"), list = f.store.list.bind(f.store);
  f.store.list = async input => input.filter?.heldHere === true
    ? { status: "ok", result: { status: "complete", records: [first, second], diagnostics: [], missed: false } } : list(input);
  const result = await resolveViewArtifact({ cwd: f.cwd, kind: "meta", project: false, identity: "alice" }, f.deps);
  expect(result.status).toBe("error");
  if (result.status !== "error") throw new Error("Expected ambiguous claims to refuse");
  expect(result.message).toContain("first"); expect(result.message).toContain("second");
  expect(result.message).toContain("arc view <kind> --for <slug>");
});

it("opens a work-unit claim through a fresh read of its own placement", async () => {
  const f = await fixture(), meta = await f.seedMeta("claimed", { state: "Planning", currentWorkflow: "draft-design" });
  await writeWorktreeOwnershipMarker(f.cwd, { createdByArc: true, spawningIdentity: "alice", now: 0, createdFor: boundWorkUnitSubject(meta) });
  const planned = join(f.cwd, await workItemArtifactPath(f.cwd, { name: "claimed" }, "meta", { kind: "backlog", commitment: "planned" }, null));
  await mkdir(dirname(planned), { recursive: true }); await writeFile(planned, meta.content);
  const read = f.store.read.bind(f.store); let moved = false;
  f.store.read = async input => {
    const result = await read(input);
    if (!moved && result.status === "ok" && result.result.reference.kind === "work-item/meta") {
      moved = true;
      lifecycleSuccess(await f.store.write({ ...recordPut(result.result, { placement: { kind: "backlog", commitment: "planned" } }), provenance: { verb: "promote", lifecycleAction: "promote" } }));
    }
    return result;
  };
  const output = await runView({ cwd: f.cwd, kind: "meta", project: false, identity: "alice", path: true }, {
    resolveArtifact: input => resolveViewArtifact(input, f.deps), readFile: f.deps.readFile });
  expect(output).toEqual({ stdout: `${planned}\n`, stderr: "", exitCode: 0 });
});

it("opens the claimed work unit despite a same-name Errand from a namespace clash", async () => {
  const f = await fixture(), meta = await f.seedMeta("claimed");
  const value = TransientIdentityRecordV3Schema.parse({ version: 3, kind: "errand", purpose: "errand", slug: "separate", owner: "alice", intent: "Fix it",
    claimId: "b".repeat(32), branch: "chore/separate", origin: "description", originEntry: null, state: "open", savedHead: null,
    changeRequest: null, createdAt: "2026-10-18T00:00:00Z", updatedAt: "2026-10-18T00:00:00Z" });
  const errand = await f.seed(recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: "separate" })),
    serializeTransientIdentityRecord(value), { kind: "active" });
  // A synchronized name clash can exist below the local write admission guard.
  const clashed = f.store.state.records.get(recordKey(errand.reference));
  if (clashed === undefined) throw new Error("Expected the seeded Errand");
  clashed.reference = RecordReferenceSchema.parse({ ...clashed.reference, owner: { ...clashed.reference.owner, name: "claimed" } });
  clashed.content = serializeTransientIdentityRecord(TransientIdentityRecordV3Schema.parse({ ...value, slug: "claimed", branch: "chore/claimed" }));
  await writeWorktreeOwnershipMarker(f.cwd, { createdByArc: true, spawningIdentity: "alice", now: 0,
    createdFor: boundWorkUnitSubject(meta) });

  expect(await resolveViewArtifact({ cwd: f.cwd, kind: "meta", project: false, identity: null }, f.deps))
    .toMatchObject({ status: "resolved", content: meta.content, ref: meta.version });
  expect(await f.deps.resolveExplicitTarget({ cwd: f.cwd, slug: "claimed" }))
    .toMatchObject({ status: "unavailable", message: expect.stringContaining("more than one record generation") });
});

it("keeps the resolved claim generation when its name is reused before the fresh read", async () => {
  const f = await fixture(), meta = await f.seedMeta("claimed"), read = f.store.read.bind(f.store);
  await writeWorktreeOwnershipMarker(f.cwd, { createdByArc: true, spawningIdentity: "alice", now: 0,
    createdFor: boundWorkUnitSubject(meta) });
  let replaced = false;
  f.store.read = async input => {
    const result = await read(input);
    if (!replaced && result.status === "ok" && result.result.reference.kind === "work-item/meta") {
      replaced = true;
      lifecycleSuccess(await f.store.write({ ...recordPut(result.result, { placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }),
        provenance: { verb: "archive", lifecycleAction: "archive" } }));
      await f.seedMeta("claimed");
    }
    return result;
  };
  expect(await f.deps.resolveAmbientTarget({ cwd: f.cwd, identity: null }))
    .toMatchObject({ status: "resolved", location: "completed", artifactSource: { kind: "store", reference: meta.reference } });
});

it("retains a refused claim refresh's repair route and resolves after repair", async () => {
  const f = await fixture(), meta = await f.seedMeta("claimed"), read = f.store.read.bind(f.store);
  await writeWorktreeOwnershipMarker(f.cwd, { createdByArc: true, spawningIdentity: "alice", now: 0,
    createdFor: boundWorkUnitSubject(meta) });
  let reads = 0, repaired = false;
  f.store.read = async input => {
    if (input.reference.kind === "work-item/meta" && ++reads === 2 && !repaired) return {
      status: "refused", refusal: { code: "namespace-corrupt", class: "terminal", namespace: "work-item",
        condition: "Claimed metadata is unavailable.", remedy: { text: "Restore the claimed metadata from its backup, then retry." } },
    };
    return read(input);
  };
  expect(await f.deps.resolveAmbientTarget({ cwd: f.cwd, identity: null })).toMatchObject({ status: "unavailable",
    message: expect.stringContaining("Claimed metadata is unavailable. Restore the claimed metadata from its backup, then retry.") });
  repaired = true; reads = 0;
  expect(await f.deps.resolveAmbientTarget({ cwd: f.cwd, identity: null }))
    .toMatchObject({ status: "resolved", artifactSource: { kind: "store", reference: meta.reference } });
});

it("distinguishes every same-name claim candidate by its immutable identity", async () => {
  const f = await fixture(), first = await f.seedMeta("first"), second = await f.seedMeta("second"), list = f.store.list.bind(f.store);
  const records = [first, second].map(record => ({ ...record,
    reference: RecordReferenceSchema.parse({ ...record.reference, owner: { ...record.reference.owner, name: "shared" } }),
    content: record.content.replaceAll(record.reference.owner.name, "shared") }));
  f.store.list = async input => input.filter?.heldHere === true
    ? { status: "ok", result: { status: "complete", records, diagnostics: [], missed: false } } : list(input);
  const result = await resolveViewArtifact({ cwd: f.cwd, kind: "meta", project: false, identity: "alice" }, f.deps);
  expect(result.status).toBe("error");
  if (result.status !== "error") throw new Error("Expected clashed claims to refuse");
  for (const record of records) {
    const uid = "uid" in record.reference.owner ? record.reference.owner.uid : undefined;
    if (uid === undefined) throw new Error("The reference store did not mint a work-unit identity");
    expect(result.message).toContain(uid);
  }
});
