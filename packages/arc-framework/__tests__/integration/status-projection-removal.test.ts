/** Native status compositions keep projected edits out of automatic cleanup recommendations. */
import { afterEach, expect, it } from "vitest";
import { SessionInitRecoveryValueSchema } from "../../src/lib/session-init/branch-gone-cascade.js";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fixture, registersCheckout, retirementFixtureRoots as roots } from "../helpers/store/projection-retirement.js";
import { cleanupTempDir, makeGitExec, makeGitExecInput } from "../helpers/integration.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { seedProjection } from "../helpers/store/projection/seeded-projection.js";
import { writeWorktreeMarker, readWorktreeMarker, ensureWorktreeMarkerIgnored, nodeWorktreeMarkerIgnoreFs } from "../../src/lib/git/worktree-marker.js";
import { createRawGitExec, readGitBlobBytes } from "../../src/lib/io-context.js";
import { createSessionStatusContext } from "../../src/handlers/status/session-context.js";
import { composeSessionInitStatus } from "../../src/handlers/status.js";

import { runStaleWorktreeSweep } from "../../src/lib/session-init/stale-worktree-sweep.js";
import { compileCleanupOrientation } from "../../src/commands/agenda/cleanup.js";
import { createAgendaFixtureInput } from "../helpers/agenda-fixtures.js";
import { StaleWorktreeSweepResultSchema } from "../../src/lib/session-init/stale-worktree-sweep-schema.js";
import { readStoreRetirementEvidence } from "../../src/lib/work-unit/store-retirement-evidence.js";
import { runTeardownForOperand } from "../../src/handlers/teardown-operand.js";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { makeHuskStamp } from "../helpers/worktree-husk-fixture.js";
import { PROJECTION_LOCK_REASON } from "../../src/lib/git/worktree-removal.js";
import { runDerivedLocusStateProbe } from "../../src/handlers/derived-locus-state-probe.js";
import { createProjectionRemovalSlots } from "../../src/lib/store/projection/removal-slots.js";
import { createProjectIdentityReader } from "../../src/lib/store/project-identity.js";
import { nodeUserSurfaceMigrationFs } from "../../src/lib/user-surface-migration.js";

import { runBranchGoneRecovery } from "../../src/lib/session-init/branch-gone-recovery.js";

import { createSessionRemoteContextReader } from "../../src/handlers/status-remote-context.js";
import { sessionCleanupBaseEvidence } from "../../src/handlers/status/session-evidence.js";
import { timeLimit } from "../helpers/time-limit.js";

afterEach(async () => { for (const root of roots.splice(0)) await cleanupTempDir(root); });

async function target() {
  const h = await fixture({ end: "archive", projected: true });
  await h.exec("git", ["switch", "main"]);
  await h.exec("git", ["merge", "--ff-only", h.workOid]);
  await mkdir(join(h.root, ".arc/system"), { recursive: true });
  await writeFile(join(h.root, ".arc/system/arc-config.yml"), "branch.base: main\nbranch.protection: full\nsession.remote_sync: enabled\n");
  await h.exec("git", ["add", ".arc/system/arc-config.yml"]); await h.exec("git", ["commit", "-m", "Configure status fixture"]);
  await h.exec("git", ["push", "origin", "main"]);
  const projectId = "34567890-1234-4234-8234-123456789abc";
  await h.seed(recordReferences["project-registry/identity"](OwnerIdentitySchema.parse({ type: "project", name: "project", uid: projectId })),
    JSON.stringify({ projectId }));
  const checkout = join(h.root, "checkout-archived");
  await h.exec("git", ["worktree", "add", checkout, "feat/demo"]);
  await ensureWorktreeMarkerIgnored(checkout, h.exec, nodeWorktreeMarkerIgnoreFs);
  await writeWorktreeMarker(checkout, { ...h.marker, spawnedByArc: true });
  const record = await h.seed(recordReferences["personal/document"](OwnerIdentitySchema.parse({ type: "person", name: "test-user" }), "scratch/status.md"),
    "Preserve the status target's prose.\n");
  const path = ".arc/user/test-user/scratch/status.md";
  await seedProjection({ checkout, store: h.store, identity: SlugSchema.parse("test-user"), files: [{ path, reference: record.reference }] });
  const held = join(checkout, ".arc/user/blair/scratch/held.md");
  await mkdir(join(checkout, ".arc/user/blair/scratch"), { recursive: true });
  await writeFile(held, "A saved edit that cleanup must retain.\n");
  return { ...h, checkout, held };
}

async function compose(h: Awaited<ReturnType<typeof target>>, cwd = h.root) {
  const exec = makeGitExec(cwd), raw = createRawGitExec(cwd);
  return (await composeSessionInitStatus(await createSessionStatusContext(cwd, exec, raw, raw, undefined, { store: h.store }))).result;
}

it("blocks a completed checkout's cleanup recommendation until its refused projected edit is repaired", async () => {
  const h = await target(), marker = await readWorktreeMarker(h.checkout);
  const held = await compose(h);
  expect(held.sweep, JSON.stringify(held)).toMatchObject({ ok: true, value: { worktrees: expect.arrayContaining([
    expect.objectContaining({ worktreePath: h.checkout, decision: { action: "blocked", reason: "uncommitted" } }),
  ]) } });
  expect(await readFile(h.held, "utf8")).toBe("A saved edit that cleanup must retain.\n");
  expect(await readWorktreeMarker(h.checkout)).toEqual(marker);
  await rm(h.held);
  const repaired = await compose(h);
  expect(repaired.sweep, JSON.stringify(repaired)).toMatchObject({ ok: true, value: { worktrees: expect.arrayContaining([
    expect.objectContaining({ worktreePath: h.checkout, decision: { action: "removable" } }),
  ]) } });
  expect(await readWorktreeMarker(h.checkout)).toEqual(marker);
  expect(await registersCheckout(h.exec, h.checkout)).toBe(true);
}, timeLimit("derived65685ms"));

it("keeps a held projection out of branch-gone recovery's removable recommendations", async () => {
  const h = await target(), marker = await readWorktreeMarker(h.checkout);
  const gone = await goneCheckout(h);
  const held = await compose(h, gone);
  expect(held.worktree).toMatchObject({ ok: true, value: { state: "branch-gone" } });
  expect(recoveryCandidates(held.recovery)).toContainEqual({ branch: "feat/demo", worktreePath: h.checkout, proposedAction: "switch" });
  expect(await readWorktreeMarker(h.checkout)).toEqual(marker);
  await rm(h.held);
  const repaired = await compose(h, gone);
  expect(recoveryCandidates(repaired.recovery)).toContainEqual(expect.objectContaining({
    branch: "feat/demo", worktreePath: h.checkout, proposedAction: "removable",
  }));
  expect(await readWorktreeMarker(h.checkout)).toEqual(marker);
  expect(await registersCheckout(h.exec, h.checkout)).toBe(true);
}, timeLimit("derived65685ms"));

function recoveryCandidates(slot: unknown) {
  const envelope = slot as { ok: boolean; value?: unknown };
  expect(envelope.ok).toBe(true);
  const value = SessionInitRecoveryValueSchema.parse(envelope.value);
  return value.kind === "resolved" ? [value.candidate] : "candidates" in value ? value.candidates : [];
}

it("does not consult legacy user-surface safety when the Store owns cleanup", async () => {
  const h = await target(); await rm(h.held);
  const status = await compose(h);
  if (!status.roster?.ok) throw new Error("Expected the native roster");
  const frame = await runDerivedLocusStateProbe({ cwd: h.root, exec: h.exec, store: h.store, identity: "test-user", baseBranch: "main" });
  const result = await runStaleWorktreeSweep({ store: h.store, projectId: createProjectIdentityReader(h.store),
    exec: h.exec, identity: "test-user", baseBranch: "main", worktreeIdentity: { kind: "primary" },
    baseEvidence: await cleanupEvidence(h.root),
    roster: status.roster.value, derivedRoster: frame.roster,
    projectionRemovalSlots: createProjectionRemovalSlots({ store: h.store, identity: "test-user" }),
    readBlob: (ref, path) => readGitBlobBytes(h.root, ref, path),
    userSurfaceFs: { ...nodeUserSurfaceMigrationFs, readDir: async () => { throw new Error("Legacy user-surface reads are unavailable."); } },
  });
  expect(result.worktrees).toContainEqual(expect.objectContaining({ worktreePath: h.checkout, decision: { action: "removable" } }));
  expect(await readWorktreeMarker(h.checkout)).toMatchObject({ kind: "present" });
}, timeLimit("derived65685ms"));

async function goneCheckout(h: Awaited<ReturnType<typeof target>>) {
  const gone = join(h.root, "checkout-gone");
  await h.exec("git", ["worktree", "add", "-b", "feat/gone", gone, "main"]);
  await h.exec("git", ["push", "-u", "origin", "feat/gone"], { cwd: gone });
  await h.exec("git", ["push", "origin", "--delete", "feat/gone"]);
  return gone;
}

it("does not consult legacy user-surface safety during Store-backed branch-gone recovery", async () => {
  const h = await target(); await rm(h.held);
  const gone = await goneCheckout(h), exec = makeGitExec(gone);
  const status = await compose(h, gone);
  expect(status.worktree).toMatchObject({ ok: true, value: { state: "branch-gone" } });
  if (!status.roster?.ok) throw new Error("Expected the native roster");
  const frame = await runDerivedLocusStateProbe({ cwd: gone, exec, store: h.store, identity: "test-user", baseBranch: "main" });
  const result = await runBranchGoneRecovery({ store: h.store, exec, baseBranch: "main", currentBranch: "feat/gone", recentBranches: [],
    baseEvidence: await cleanupEvidence(gone),
    roster: status.roster.value, derivedRoster: frame.roster,
    projectionRemovalSlots: createProjectionRemovalSlots({ store: h.store, identity: "test-user" }),
    userSurfaceFs: { ...nodeUserSurfaceMigrationFs, readDir: async () => { throw new Error("Legacy user-surface reads are unavailable."); } },
  });
  const candidates = result.kind === "resolved" ? [result.candidate] : "candidates" in result ? result.candidates : [];
  expect(candidates).toContainEqual(expect.objectContaining({ worktreePath: h.checkout, proposedAction: "removable" }));
  expect(await readWorktreeMarker(h.checkout)).toMatchObject({ kind: "present" });
}, timeLimit("derived65685ms"));

async function cleanupEvidence(cwd: string) {
  return sessionCleanupBaseEvidence(await createSessionRemoteContextReader({ cwd, exec: makeGitExec(cwd),
    execInput: makeGitExecInput(cwd), remoteSyncEnabled: async () => true })());
}

/** a teardown that stopped before its projection release: stamped, detached and still locked, with its index in place */
async function unreleasedHusk() {
  const h = await target(); await rm(h.held);
  await writeFile(join(h.root, ".arc/system/arc-config.yml"), "branch.base: main\nbranch.protection: full\nsession.remote_sync: disabled\n");
  await h.exec("git", ["commit", "-am", "Turn remote sync off"]);
  const terminal = await readStoreRetirementEvidence(h.store, h.meta.reference);
  if (terminal.evidence.kind !== "shipped") throw new Error("Expected a shipped retirement");
  await h.exec("git", ["switch", "--detach", h.workOid], { cwd: h.checkout });
  const subject = boundWorkUnitSubject(h.meta);
  await writeWorktreeMarker(h.checkout, { ...h.marker, spawnedByArc: true, husk: { sha: h.workOid, at: "2026-10-14T00:00:00Z", subject,
    branch: "feat/demo", authorization: "merged-preserved", remoteRef: null, evidence: { ...terminal.evidence, baseProofOid: h.baseOid } } });
  await h.exec("git", ["worktree", "lock", "--reason", PROJECTION_LOCK_REASON, h.checkout]);
  h.ctx.readMarker = readWorktreeMarker;
  return { ...h, uid: subject.uid, slots: createProjectionRemovalSlots({ store: h.store, identity: "test-user" }) };
}

async function sweptHusk(h: Awaited<ReturnType<typeof target>>, path = h.checkout) {
  const slot = (await compose(h)).sweep;
  if (!slot?.ok) throw new Error(`Expected the sweep: ${JSON.stringify(slot)}`);
  return StaleWorktreeSweepResultSchema.parse(slot.value).worktrees.find(report => report.worktreePath === path);
}

it("shows the exact retry for an unfinished projection release without remote evidence, and the retry removes the husk", async () => {
  const h = await unreleasedHusk();
  const husk = await sweptHusk(h);
  expect(husk).toMatchObject({ kind: "husk", decision: { action: "blocked", reason: "evidence-unavailable" }, unfinishedRelease: true,
    actions: [{ argv: ["arc", "teardown", h.uid, "--husk", h.checkout] }] });
  const [, , name, , huskPath] = husk?.actions?.[0]?.argv ?? [];
  if (name === undefined) throw new Error("Expected the retry's subject");
  expect(await runTeardownForOperand(h.ctx, { name, base: "main", huskPath })).toMatchObject({ status: "torn-down", worktreeRemoved: h.checkout });
  expect(await registersCheckout(h.exec, h.checkout)).toBe(false);
}, timeLimit("derived65685ms"));

it("offers no retry without remote evidence for a husk whose projection release finished", async () => {
  const h = await unreleasedHusk();
  expect(await h.slots.release(h.checkout, false)).toEqual({ kind: "released" });
  const husk = await sweptHusk(h);
  expect(husk).toMatchObject({ kind: "husk", decision: { action: "blocked", reason: "evidence-unavailable" } });
  expect(husk).not.toHaveProperty("unfinishedRelease");
  expect(husk?.actions).toBeUndefined();
}, timeLimit("derived65685ms"));

/** the switch session start prints for a moved husk, split into the arguments a shell would pass Git */
async function printedSwitch(h: Awaited<ReturnType<typeof target>>, path: string): Promise<string[]> {
  const surfaces = compileCleanupOrientation(createAgendaFixtureInput(await compose(h), { signals: { next: true } }));
  const text = surfaces.flatMap(surface => surface.steps).map(step => step.type === "render" ? step.text : "").join("\n");
  const command = text.split("`").find(part => part.startsWith("git -C ") && part.includes(" switch ") && part.includes(path));
  if (command === undefined) throw new Error(`Expected the printed switch: ${text}`);
  return [...command.matchAll(/'([^']*)'|(\S+)/gu)].map(match => match[1] ?? match[2] ?? "").slice(1);
}

it("returns a manual husk's moved HEAD through the printed switch, which refuses to overwrite an ignored file", async () => {
  const h = await target(), path = join(h.root, "checkout-pre-store"), local = join(path, "work");
  await h.exec("git", ["worktree", "add", "--detach", path, h.workOid]);
  await ensureWorktreeMarkerIgnored(path, h.exec, nodeWorktreeMarkerIgnoreFs);
  const subject = { kind: "work-unit" as const, name: "before-the-store" };
  await writeWorktreeMarker(path, { spawnedByArc: true, wuName: subject.name, createdFor: subject,
    spawningIdentity: "test-user", createdAt: "2026-10-14T00:00:00Z",
    husk: makeHuskStamp({ sha: h.workOid, at: "2026-10-14T00:00:00Z", subject, branch: "feat/before-the-store" }) });
  await h.exec("git", ["rm", "--cached", "work"], { cwd: path });
  await writeFile(join(path, ".gitignore"), "/work\n", { flag: "a" });
  await h.exec("git", ["commit", "-am", "Only this checkout holds me"], { cwd: path });
  await writeFile(local, "My local notes.\n");
  const current = (await h.exec("git", ["rev-parse", "HEAD"], { cwd: path })).stdout;
  expect(await sweptHusk(h, path)).toMatchObject({ kind: "husk", stamp: { kind: "manual-only", reason: "pre-store-husk" },
    movedHead: { stamped: h.workOid, current } });
  await h.exec("git", ["branch", "kept", current], { cwd: path });

  const args = await printedSwitch(h, path);
  await expect(h.exec("git", args)).rejects.toThrow();
  expect(await readFile(local, "utf8")).toBe("My local notes.\n");
  await rm(local);
  await h.exec("git", args);
  const returned = await sweptHusk(h, path);
  expect(returned).toMatchObject({ kind: "husk" });
  expect(returned).not.toHaveProperty("movedHead");
}, timeLimit("derived65685ms"));
