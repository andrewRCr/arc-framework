/** Store-first reads preserve identity independently of local state artifacts. */
import { worktreePorcelainZ } from "../../helpers/worktree-porcelain.js";
import { boundWorkUnitSubject } from "../../helpers/store/bound-checkout.js";
import { afterEach, expect, it, vi, onTestFinished } from "vitest";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { writeWorktreeOwnershipMarker } from "../../../src/lib/git/worktree-marker.js";
import { createLifecycleHarness, lifecycleSuccess } from "../../helpers/store/lifecycle-harness.js";
import { resolveVerbTargetOrReport } from "../../../src/handlers/lifecycle.js";
import { makeWorktreeOccupancyGuard } from "../../../src/lib/work-unit/lifecycle-guards.js";
import { buildLifecycleIndexFromRecords } from "../../../src/lib/work-unit/lifecycle-index.js";
import { createTestStatusContext } from "../../helpers/status-context.js";
import { handleLifecycleStatus } from "../../../src/handlers/status/lifecycle.js";
import type { StoreLifecycleStatusPorts } from "../../../src/handlers/status/store-locus.js";
import { inRepoStore, testStorePorts } from "../../helpers/store/in-repo-ports.js";
import { makeMetaFixture } from "../../helpers/meta-fixture.js";
import { OwnerIdentitySchema } from "../../../src/lib/store/identity.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../../src/lib/kernel/index.js";
import { recordPut } from "../../../src/lib/store/lifecycle-write.js";
import type { StoreRecord } from "../../../src/lib/store/read.js";
import { recordReferences } from "../../../src/lib/store/identity.js";
import { resolveBacklogStub } from "../../../src/lib/work-unit/backlog-stub.js";
import { createDefaultLocusPorts } from "../../../src/lib/work-unit/locus-ports.js";
import { buildExecutorContext } from "../../../src/lib/work-unit/executor-context.js";
import { createUserIOContext } from "../../../src/lib/io-context.js";
import { runGraduate } from "../../../src/commands/start.js";
import { writeMetaCohort } from "../../../src/lib/store/kinds/meta/writers.js";

const ABSENT_ROOT = resolve("/absent");

const quietLocusPorts: StoreLifecycleStatusPorts = {
  findHoldingCheckout: async () => ({ kind: "none" as const }),
};

function uidOf(record: StoreRecord): string {
  const { owner } = record.reference;
  if (owner.type === "person" || owner.uid === undefined) throw new Error("Expected a stored UID");
  return owner.uid;
}

async function checkoutClaim(name: string, uid?: string) {
  const cwd = await mkdtemp(join(tmpdir(), "arc-consumer-claim-"));
  onTestFinished(() => rm(cwd, { recursive: true, force: true }));
  await writeWorktreeOwnershipMarker(cwd, { createdByArc: true, createdFor: { kind: "work-unit", name, ...(uid === undefined ? {} : { uid }) }, spawningIdentity: "test-user", now: 0 });
  return cwd;
}

afterEach(() => { vi.restoreAllMocks(); process.exitCode = undefined; });
it("context-defaulting resolves a held store identity without a local meta", async () => {
  const h = createLifecycleHarness(); const record = await h.seedMeta("demo");
  expect(await resolveVerbTargetOrReport("deactivate", undefined, await checkoutClaim("demo", boundWorkUnitSubject(record).uid), false, h.store)).toBe("demo");
});
it("explicit former slug resolves to the selected work-unit identity", async () => {
  const h = createLifecycleHarness(); const old = await h.seedMeta("former");
  lifecycleSuccess(await h.store.write({ action: "put", reference: { ...old.reference, owner: { ...old.reference.owner, name: SlugSchema.parse("demo") } }, expected: old.version, content: old.content.replaceAll("former", "demo"), placement: { kind: "active" }, provenance: { verb: "rename", lifecycleAction: "rename" } }));
  expect(await resolveVerbTargetOrReport("deactivate", "former", ABSENT_ROOT, false, h.store)).toBe("demo");
});
it("occupancy rejects a foreign held store unit without consulting the legacy reader", async () => {
  const h = createLifecycleHarness(); const record = await h.seedMeta("other");
  const reader = vi.fn(async () => ({ layout: "full" as const, candidates: [], warnings: [] }));
  const guard = makeWorktreeOccupancyGuard({ cwd: await checkoutClaim("other", boundWorkUnitSubject(record).uid), store: h.store, readActiveMetaCandidates: reader });
  expect(await guard({ slug: "demo", index: buildLifecycleIndexFromRecords([]), position: null, inputs: {} })).toMatchObject({ ok: false, message: expect.stringContaining("other") });
  expect(reader).not.toHaveBeenCalled();
});
it("status reads lifecycle details from the same store with bound local-locus evidence", async () => {
  const h = createLifecycleHarness(); const meta = await h.seedMeta("demo", { owner: "alice", design: ["spec-demo.md"] });
  await h.seed(recordReferences["work-item/spec"](meta.reference.owner), "# Specification: demo\n\n**Purpose:** Make store reads work. More detail.\n");
  const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  const exec = vi.fn(async () => { throw new Error("Record projection must use the supplied locus observations"); });
  await handleLifecycleStatus(await createTestStatusContext({ cwd: ABSENT_ROOT, store: h.store, exec }), "demo", { json: true }, quietLocusPorts);
  expect(JSON.parse(String(output.mock.calls[0]?.[0]))).toMatchObject({ slug: "demo", state: "active", owner: "alice", purpose: "Make store reads work.", integrationBoundary: null });
  expect(exec).not.toHaveBeenCalled();
});
it("backlog stub lookup projects store-selected placement without reading local directories", async () => {
  const h = createLifecycleHarness();
  await h.seed(recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "core" })), "# Cohort: core\n\n**Purpose:** Group work.\n\n**Parent:** [none]\n");
  const meta = await h.seedMeta("demo", { state: "Planning", cohort: "core" }, { kind: "backlog", commitment: "planned" });
  await h.seed(recordReferences["work-item/draft"](meta.reference.owner), "# Draft: demo\n");
  const stubDir = join(ABSENT_ROOT, ".arc/backlog/planned/core/demo");
  expect(await resolveBacklogStub(ABSENT_ROOT, "demo", h.store)).toEqual({ slug: "demo", stateDir: "planned",
    dir: stubDir, metaPath: join(stubDir, "meta-demo.md"), draftPath: join(stubDir, "draft-demo.md") });
  expect(await resolveBacklogStub(ABSENT_ROOT, "ghost", h.store)).toBeNull();
});

it("legacy reads use the bound store and preserve foreign occupancy", async () => {
  const cwd = await checkoutClaim("unused");
  await mkdir(join(cwd, ".arc/active"), { recursive: true });
  await writeFile(join(cwd, ".arc/active/meta-demo.md"), makeMetaFixture("demo"));
  const forbiddenGit = async () => { throw new Error("Read must not invoke Git"); };
  const store = inRepoStore(testStorePorts(cwd, forbiddenGit, forbiddenGit));
  expect(await resolveVerbTargetOrReport("deactivate", undefined, cwd, false, store)).toBe("demo");
  const reader = vi.fn(async () => ({ layout: "full" as const, candidates: [], warnings: [] }));
  const guard = makeWorktreeOccupancyGuard({ cwd, store, readActiveMetaCandidates: reader });
  expect(await guard({ slug: "other", index: buildLifecycleIndexFromRecords([]), position: null, inputs: {} })).toMatchObject({ ok: false, message: expect.stringContaining("demo") });
  expect(reader).not.toHaveBeenCalled();
});
it("status selects the exact unit a UID names when a live unit has taken its slug", async () => {
  const h = createLifecycleHarness(); await h.seedMeta("base-unit");
  const first = await h.seedMeta("demo", { dependsOn: ["base-unit"] });
  lifecycleSuccess(await h.store.write({ ...recordPut(first, { placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }),
    provenance: { verb: "archive", lifecycleAction: "archive" } }));
  await h.seedMeta("demo");
  const output = vi.spyOn(process.stdout, "write").mockReturnValue(true), list = vi.spyOn(h.store, "list");
  const context = await createTestStatusContext({ cwd: ABSENT_ROOT, store: h.store });
  await handleLifecycleStatus(context, "demo", { json: true }, quietLocusPorts);
  const listed = list.mock.calls.length;
  await handleLifecycleStatus(context, uidOf(first), { json: true }, quietLocusPorts);
  expect(list.mock.calls.length - listed, "a UID adds no store listing").toBe(listed);
  expect(output.mock.calls.map(call => JSON.parse(String(call[0])))).toMatchObject([
    { slug: "demo", position: { location: "active" }, dependsOn: [] },
    { slug: "demo", position: { location: "completed" }, dependsOn: [{ slug: "base-unit", landed: false }] },
  ]);
});
it.each([
  ["matches nothing", "does not select a design unit.", "check UID"],
  ["names a unit whose meta is malformed", "work-item/meta broken is malformed", "Repair the malformed entry"],
  ["meets an unreadable inventory", "does not select a design unit ARC can read", ""],
] as const)("status refuses a UID that %s instead of calling it nonexistent", async (scenario, condition, remedy) => {
  const h = createLifecycleHarness(), broken = await h.seedMeta("broken");
  const stored = [...h.store.state.records.values()].find(record => record.reference.owner.name === "broken");
  if (stored === undefined) throw new Error("Missing seeded corruption basis");
  if (scenario === "names a unit whose meta is malformed") stored.content = "invalid metadata bytes";
  if (scenario === "meets an unreadable inventory") h.store.state.unreadable.add("work-item");
  const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  await handleLifecycleStatus(await createTestStatusContext({ cwd: ABSENT_ROOT, store: h.store }),
    scenario === "matches nothing" ? "11111111-2222-4333-8444-555555555555" : uidOf(broken), { json: true }, quietLocusPorts);
  expect(JSON.parse(String(output.mock.calls[0]?.[0]))).toMatchObject({ status: "refused", refusal: { code: "not-found",
    condition: expect.stringContaining(condition), remedy: { text: expect.stringContaining(remedy) } } });
  expect(process.exitCode).toBe(1);
});
it("status still answers a valid subject when an unrelated stored meta is malformed", async () => {
  const h = createLifecycleHarness(); await h.seedMeta("demo"); await h.seedMeta("broken");
  const broken = [...h.store.state.records.values()].find((record) => record.reference.owner.name === "broken");
  if (broken === undefined) throw new Error("Missing seeded corruption basis");
  broken.content = "invalid metadata bytes";
  const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  const exec = vi.fn(async () => { throw new Error("Use the supplied locus observations"); });
  await handleLifecycleStatus(await createTestStatusContext({ cwd: ABSENT_ROOT, store: h.store, exec }), "demo", { json: true }, quietLocusPorts);
  expect(JSON.parse(String(output.mock.calls[0]?.[0]))).toMatchObject({ slug: "demo", state: "active", warnings: [expect.stringContaining("broken")] });
  expect(exec).not.toHaveBeenCalled();
});

it.each(["Not-A-Slug", "parent/child/grandchild", "parent//child"])("diagnoses unprojectable cohort %s and resumes after repair", async (cohort) => {
  const h = createLifecycleHarness();
  const healthy = await h.seedMeta("healthy", { state: "Planning", currentWorkflow: null }, { kind: "backlog", commitment: "planned" });
  await h.seedMeta("broken", { state: "Planning", currentWorkflow: null }, { kind: "backlog", commitment: "planned" });
  const raw = [...h.store.state.records.values()].find((record) => record.reference.owner.name === "broken");
  if (raw === undefined) throw Error("Missing corruption basis");
  const original = raw.content; raw.content = writeMetaCohort(original, cohort);
  const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  await handleLifecycleStatus(await createTestStatusContext({ cwd: ABSENT_ROOT, store: h.store }), "healthy", { json: true }, quietLocusPorts);
  expect(JSON.parse(String(output.mock.calls[0]?.[0]))).toMatchObject({ slug: "healthy", state: "planned",
    warnings: [expect.stringContaining("broken")] });
  const spawnPath = resolve("/spawn");
  const exec = async (_command: string, args: string[]) => {
    if (args[0] === "rev-parse") return { stdout: "a".repeat(40) };
    if (args[0] === "symbolic-ref") return { stdout: "refs/heads/person" };
    if (args[0] === "worktree" && args[1] === "list") return { stdout: worktreePorcelainZ(`worktree ${spawnPath}\nHEAD ${"a".repeat(40)}\ndetached\n`) };
    if (args[0] === "worktree" && args[1] === "lock") return { stdout: "" };
    throw Error(`Unexpected Git operation: ${args.join(" ")}`);
  };
  const ctx = buildExecutorContext({ cwd: ABSENT_ROOT, io: { ...createUserIOContext(), exec }, store: h.store,
    identity: "test-user", teamMode: false, internalTemplateDir: resolve("/templates"), locusPorts: createDefaultLocusPorts() });
  let physical = 0;
  ctx.reconcileWorkUnitWorktree = async () => { physical++; return { mutation: "spawn", branch: null, worktreePath: spawnPath }; };
  const params = { name: "healthy", spawningIdentity: "test-user", baseBranch: "main", locationTemplate: spawnPath, repo: "repo" };
  expect(await runGraduate(ctx, params)).toMatchObject({ status: "rejected", reason: expect.stringContaining("broken") });
  expect(physical).toBe(0);
  expect(lifecycleSuccess(await h.store.read({ reference: healthy.reference }))).toEqual(healthy);
  raw.content = original; output.mockClear();
  await handleLifecycleStatus(await createTestStatusContext({ cwd: ABSENT_ROOT, store: h.store }), "healthy", { json: true }, quietLocusPorts);
  const repaired = JSON.parse(String(output.mock.calls[0]?.[0])) as { slug: string; warnings?: string[] };
  expect(repaired.slug).toBe("healthy"); expect(repaired.warnings ?? []).toEqual([]);
  expect(await runGraduate(ctx, params)).toMatchObject({ status: "graduated" });
  expect(physical).toBe(1);
  expect(lifecycleSuccess(await h.store.read({ reference: healthy.reference })).placement).toEqual({ kind: "active" });
});
