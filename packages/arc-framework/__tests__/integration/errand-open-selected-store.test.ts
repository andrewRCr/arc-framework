/** Explicit Store injection governs parent allocation as well as Errand records. */
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { expect, it, onTestFinished } from "vitest";
import { createTempRepo, cleanupTempDir, makeGitExec } from "../helpers/integration.js";
import { createLifecycleHarness, lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { readWorktreeLock } from "../helpers/worktree-lock.js";
import { openOrdinaryErrandAtRuntime } from "../../src/lib/errand/open-runtime.js";
import { readStoreErrand, transformStoreErrand } from "../../src/lib/errand/store-runtime.js";
import { prepareErrandAdoption } from "../../src/lib/inbox/errand-adoption.js";
import { listInbox } from "../../src/lib/inbox/listing.js";
import { createExecaGitExecInput } from "../../src/lib/git/process-executor.js";
import { ensureWorktreeMarkerIgnored, nodeWorktreeMarkerIgnoreFs, writeWorktreeMarker, readWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { PROJECTION_LOCK_REASON } from "../../src/lib/git/worktree-removal.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";

async function fixture() {
  const cwd = await createTempRepo(), exec = makeGitExec(cwd), h = createLifecycleHarness(), project = randomUUID();
  onTestFinished(() => cleanupTempDir(cwd));
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"), "branch.base: main\narchive.cadence: manual\n");
  await writeFile(join(cwd, ".gitignore"), ".arc-checkouts/\n");
  await exec("git", ["add", "."]); await exec("git", ["commit", "-m", "Initialize parent fixture"]);
  const meta = await h.seedMeta("parent", { state: "Planning", owner: "alice", currentWorkflow: "draft-design" });
  await h.seed(recordReferences["project-registry/identity"](OwnerIdentitySchema.parse({ type: "project", name: "parent-project", uid: project })), "{}");
  await ensureWorktreeMarkerIgnored(cwd, exec, nodeWorktreeMarkerIgnoreFs);
  await writeWorktreeMarker(cwd, { spawnedByArc: false, createdFor: boundWorkUnitSubject(meta), spawningIdentity: "alice", createdAt: "2026-10-19T00:00:00Z" });
  const open = (extra: Partial<Parameters<typeof openOrdinaryErrandAtRuntime>[0]> = {}) => openOrdinaryErrandAtRuntime({ cwd, store: h.store, projectId: async () => project, slug: "child", intent: "Child concern", inbox: null, protection: "full", base: "main", syncBase: false,
    createdAt: "2026-10-19T00:00:00Z", identity: "alice", locationTemplate: join(cwd, ".arc-checkouts/{name}"), repo: "repo", isolation: "require-isolation",
    postCreateScript: "", registeredHarnessDirs: "", identityGlobalUserDir: join(cwd, ".arc/user/alice"), exec, execInput: createExecaGitExecInput(), ...extra });
  return { ...h, cwd, exec, meta, open };
}

it("opens from a Store-only parent without changing the default Store factory", async () => {
  const h = await fixture();
  const result = await h.open();
  expect(result, JSON.stringify(result)).toMatchObject({ outcome: "applied" });
  expect(await readWorktreeMarker(h.cwd)).toMatchObject({ kind: "present", marker: { createdFor: { name: "parent" } } });
  expect(await h.store.lookup({ kind: "claim", claim: { kind: "work-unit", slug: SlugSchema.parse("parent"), uid: boundWorkUnitSubject(h.meta).uid } })).toMatchObject({ status: "ok" });
});

it("names the Errand's branch from its stored owner when no description is planned, and cuts that branch", async () => {
  const h = await fixture();
  const result = await h.open();
  if (result.outcome !== "applied" || result.identity === null) throw new Error(JSON.stringify(result));
  const { reference: { owner } } = lifecycleSuccess(await h.store.lookup({ kind: "slug", slug: SlugSchema.parse("child") }));
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected the Errand owner's UID");
  expect(result.identity.branch).toBe(`chore/child-${owner.uid.slice(0, 8)}`);
  await expect(h.exec("git", ["show-ref", "--verify", `refs/heads/${result.identity.branch}`])).resolves.toBeDefined();
});

it("locks the checkout an isolated Errand spawns with the projection's reason", async () => {
  const h = await fixture();
  const result = await h.open();
  if (result.outcome !== "applied" || result.allocation?.kind !== "spawned") throw new Error(JSON.stringify(result));
  expect(await readWorktreeLock(h.exec, result.allocation.checkoutPath)).toBe(PROJECTION_LOCK_REASON);
});

it("refuses a new Errand in place of the one its plan meant to resume, and opens on a fresh plan", async () => {
  const h = await fixture();
  expect(await h.open()).toMatchObject({ outcome: "applied" });
  const live = await readStoreErrand({ store: h.store, identity: "alice" }, "child");
  if (live.kind !== "ready" || live.record === null || live.record.kind !== "errand" || live.record.purpose !== "errand") throw new Error(JSON.stringify(live));
  const context = { store: h.store, identity: "alice", now: () => new Date("2026-10-19T00:00:00Z") };
  const stale = await prepareErrandAdoption({ slug: "child", intent: "Child concern" }, context);
  if (stale.status !== "ok" || stale.result.resumes === undefined) throw new Error(JSON.stringify(stale));
  // Another session closes the Errand between the plan and the open's read.
  expect(await transformStoreErrand({ store: h.store, identity: "alice" }, live.record,
    () => ({ kind: "applied", records: new Map(), value: null }), true)).toMatchObject({ kind: "applied" });
  const version = lifecycleSuccess(await h.store.version());
  const refused = await h.open({ companionWrites: stale.result.writes, plannedResume: stale.result.resumes });
  expect(refused, JSON.stringify(refused)).toMatchObject({ outcome: "refused" });
  expect(JSON.stringify(refused)).toContain("run arc errand open again");
  expect(lifecycleSuccess(await h.store.version())).toBe(version);
  const replanned = await prepareErrandAdoption({ slug: "child", intent: "Child concern" }, context);
  if (replanned.status !== "ok") throw new Error(replanned.refusal.condition);
  expect(replanned.result.resumes).toBeUndefined();
  expect(await h.open({ companionWrites: replanned.result.writes })).toMatchObject({ outcome: "applied" });
  expect(await listInbox({ list: "child" }, context)).toMatchObject({ entries: [{ section: "Description" }] });
});
