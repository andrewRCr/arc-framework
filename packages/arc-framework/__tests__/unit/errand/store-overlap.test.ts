/** State targets use store identity while code targets retain Git probes and marker self-exclusion. */
import { PROJECTION_INDEX_FORMAT } from "../../../src/lib/store/projection/index-schema.js";
import { boundWorkUnitSubject } from "../../helpers/store/bound-checkout.js";
import { workUnitHoldersFixture } from "../../helpers/store/work-unit-holders.js";
import { claimFrame } from "../../helpers/store/claim-frame.js";
import { expect, it, onTestFinished } from "vitest";
import { runStoreErrandOverlap } from "../../../src/lib/errand/store-overlap.js";
import { deriveStoreInFlight } from "../../../src/lib/git/in-flight-store.js";
import { createLifecycleHarness } from "../../helpers/store/lifecycle-harness.js";
import { DerivedLocusFrameSchema } from "../../../src/lib/locus/derived-schema.js";
import { scriptGitExec } from "../../helpers/git-exec-fake.js";
import { OwnerIdentitySchema, recordReferences } from "../../../src/lib/store/identity.js";
import { ArchiveQuarterSchema } from "../../../src/lib/kernel/index.js";
import type { StoreRecord } from "../../../src/lib/store/read.js";
import { ProjectionIndexSchema } from "../../../src/lib/store/projection/index-schema.js";
import { gitBlobId } from "../../../src/lib/store/projection/blob-id.js";
import { renderStampedFile } from "../../../src/lib/store/projection/stamp.js";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { writeProjectionIndex } from "../../../src/lib/store/projection/index-file.js";
import { PROJECTION_STATE_FOLDER } from "../../../src/lib/store/projection/location.js";

function indexedRecord(path: string, record: StoreRecord) {
  const blob = gitBlobId(record.content, "sha1");
  return ProjectionIndexSchema.parse({ format: PROJECTION_INDEX_FORMAT, state: null, withheldCopies: [], tripwires: {}, ignoreFiles: null, ignoreGuard: null,
    projectedUnder: { view: { mode: "mine", pins: [] }, identity: "alice", claim: null, layoutActive: "nested" },
    entries: { [path]: { kind: "record", reference: record.reference, stat: null,
      written: gitBlobId(renderStampedFile({ content: record.content, stamp: blob }), "sha1"),
      base: { blob, version: record.version }, markers: null, notices: [], unshown: [], protected: false,
      changed: false, pending: false, withheld: false, refused: null, persisted: null, inProgress: null, copies: [] } },
  });
}
function frame(subject: { kind: "work-unit"; key: string; uid: string } | { kind: "errand"; key: string; claimId: string }, cwd = "/caller") {
  const row = { kind: subject.kind === "work-unit" ? "work-unit" : "transient", subject, checkout: { path: cwd, head: "a".repeat(40), branch: "main", detached: false, primary: true, folderPresent: true },
    markerGeneration: "marker", parentCheckoutPath: null, origin: null, identity: null, context: null, lifecycleLocation: "active", diagnostics: [] };
  return DerivedLocusFrameSchema.parse({ roster: [row], entering: { kind: "selected", row }, primaryAvailability: { kind: "occupied", checkoutPath: cwd, subject: row.subject },
    identityDiscovery: { kind: "complete", identities: [], diagnostics: [] }, active: null });
}
it("reports another owner's planning work in team mode and suppresses entry-list targets", async () => {
  const h = createLifecycleHarness(); const caller = await h.seedMeta("caller", { owner: "alice" });
  await h.seedMeta("other", { state: "Planning", owner: "bob", currentWorkflow: "draft-design" });
  const fake = scriptGitExec([{ match: { prefix: ["for-each-ref"] }, responses: [{ stdout: "" }] }]);
  const callerFrame = frame({ kind: "work-unit", key: "caller", uid: boundWorkUnitSubject(caller).uid });
  const options = { store: h.store, exec: fake.exec, cwd: "/caller", identity: "alice", projectId: async () => "project" };
  const mine = await deriveStoreInFlight({ ...options, teamMode: true, roster: callerFrame.roster });
  expect(mine.entries).toMatchObject([{ kind: "work-unit", name: "caller" }]);
  const result = await runStoreErrandOverlap({ ...options, baseBranch: "main", readFrame: async () => callerFrame,
    targetPaths: [".arc/active/meta-other.md", ".arc/user/alice/INBOX.USER.md", ".arc/backlog/INBOX.PROJECT.md", ".arc/user/alice/WORKING-MEMORY.md"] });
  expect(result.result).toEqual({ overlaps: [{ workItem: "other", owner: "bob", remoteOnly: false, matchedPaths: [".arc/active/meta-other.md"] }] });
});
it("reports the initiating design unit's state and code when checking a new Errand", async () => {
  const h = createLifecycleHarness(); const caller = await h.seedMeta("caller");
  const statePath = ".arc/active/meta-caller.md";
  const codePath = "src/caller.ts";
  const fake = scriptGitExec([
    { match: { prefix: ["for-each-ref"] }, responses: [{ stdout: "" }] },
    { match: ["rev-parse", "--verify", "origin/main"], responses: [{ stdout: "a".repeat(40) }] },
    { match: ["rev-parse", "--verify", "HEAD"], responses: [{ stdout: "b".repeat(40) }] },
    { match: ["rev-parse", "--verify", "--quiet", "MERGE_HEAD"], responses: [{ failure: { exitCode: 1 } }] },
    { match: ["status", "--porcelain", "-z", "--no-renames", "--", codePath],
      responses: [{ stdout: ` M ${codePath}\0` }] },
  ]);
  expect((await runStoreErrandOverlap({ store: h.store, exec: fake.exec, cwd: "/caller", identity: "alice", baseBranch: "main", projectId: async () => "project",
    readFrame: async () => frame({ kind: "work-unit", key: "caller", uid: boundWorkUnitSubject(caller).uid }), targetPaths: [statePath, codePath] })).result).toEqual({
    overlaps: [{ workItem: "caller", owner: "test-user", worktreePath: "/caller", remoteOnly: false, matchedPaths: [codePath, statePath] }],
  });
});

it.each(["file", "primary"])("retains ownership established by the indexed %s despite another work item's name in its physical path", async evidence => {
  const h = createLifecycleHarness(), caller = await h.seedMeta("caller"), alpha = await h.seedMeta("alpha");
  await h.seedMeta("beta");
  const companion = await h.seed(recordReferences["work-item/companion"](alpha.reference.owner, "beta/meta-beta.md"), "literal companion bytes\n");
  const path = ".arc/backlog/planned/alpha/beta/meta-beta.md";
  const cwd = await mkdtemp(join(tmpdir(), "arc-overlap-index-"));
  onTestFinished(async () => { await rm(cwd, { recursive: true, force: true }); });
  const gitDir = join(cwd, ".git"), stateDir = join(gitDir, PROJECTION_STATE_FOLDER);
  await mkdir(stateDir, { recursive: true });
  await writeProjectionIndex({ gitDir, commonDir: gitDir, stateDir, primary: true }, evidence === "file" ? indexedRecord(path, companion)
    : indexedRecord(".arc/backlog/planned/alpha/meta-alpha.md", alpha));
  const fake = scriptGitExec([{ match: { prefix: ["for-each-ref"] }, responses: [{ stdout: "" }] }]);
  const result = await runStoreErrandOverlap({ store: h.store, exec: fake.exec, cwd, identity: "alice",
    baseBranch: "main", projectId: async () => "project",
    readFrame: async () => frame({ kind: "work-unit", key: "caller", uid: boundWorkUnitSubject(caller).uid }, cwd), targetPaths: [path] });
  expect(result.result).toEqual({ overlaps: [{ workItem: "alpha", owner: "test-user", remoteOnly: false, matchedPaths: [path] }] });
});

it("reports an unusable index instead of guessing an indexed path's owner, then resumes after index repair", async () => {
  const h = createLifecycleHarness(), caller = await h.seedMeta("caller"), alpha = await h.seedMeta("alpha");
  await h.seedMeta("beta");
  const companion = await h.seed(recordReferences["work-item/companion"](alpha.reference.owner, "beta/meta-beta.md"), "literal companion bytes\n");
  const path = ".arc/backlog/planned/alpha/beta/meta-beta.md";
  const fake = scriptGitExec([{ match: { prefix: ["for-each-ref"] }, responses: [{ stdout: "" }, { stdout: "" }] }]);
  const options = { store: h.store, exec: fake.exec, cwd: "/caller", identity: "alice",
    baseBranch: "main", projectId: async () => "project",
    readFrame: async () => frame({ kind: "work-unit", key: "caller", uid: boundWorkUnitSubject(caller).uid }), targetPaths: [path] };
  const refused = await runStoreErrandOverlap({ ...options, readIndex: async () => ({ kind: "unusable", cause: "unreadable" }) });
  expect(refused.result).toMatchObject({ overlaps: [], notes: [expect.stringMatching(/index.*unreadable/iu)] });
  expect(refused.result.notes?.join("\n")).toMatch(/repair.*retry/iu);
  const repaired = await runStoreErrandOverlap({ ...options, readIndex: async () => ({ kind: "index", index: indexedRecord(path, companion) }) });
  expect(repaired.result).toEqual({ overlaps: [{ workItem: "alpha", owner: "test-user", remoteOnly: false, matchedPaths: [path] }] });
});

it("reports a target partition whose bytes no longer match as an unreadable index, then finds the overlap once restored", async () => {
  const h = createLifecycleHarness(), caller = await h.seedMeta("caller"), alpha = await h.seedMeta("alpha");
  await h.seedMeta("beta");
  const companion = await h.seed(recordReferences["work-item/companion"](alpha.reference.owner, "beta/meta-beta.md"), "literal companion bytes\n");
  const path = ".arc/backlog/planned/alpha/beta/meta-beta.md";
  const cwd = await mkdtemp(join(tmpdir(), "arc-overlap-partition-"));
  onTestFinished(async () => { await rm(cwd, { recursive: true, force: true }); });
  const gitDir = join(cwd, ".git"), stateDir = join(gitDir, PROJECTION_STATE_FOLDER);
  await mkdir(stateDir, { recursive: true });
  await writeProjectionIndex({ gitDir, commonDir: gitDir, stateDir, primary: true }, indexedRecord(path, companion));
  const partition = join(stateDir, (await readdir(stateDir)).find(name => /^index-[a-f0-9]{40}$/u.test(name)) ?? "");
  const bytes = await readFile(partition);
  // The name stays, so only loading the target path's partition finds the mismatch.
  await writeFile(partition, "{}");
  const fake = scriptGitExec([{ match: { prefix: ["for-each-ref"] }, responses: [{ stdout: "" }, { stdout: "" }] }]);
  const run = () => runStoreErrandOverlap({ store: h.store, exec: fake.exec, cwd, identity: "alice",
    baseBranch: "main", projectId: async () => "project",
    readFrame: async () => frame({ kind: "work-unit", key: "caller", uid: boundWorkUnitSubject(caller).uid }, cwd), targetPaths: [path] });
  const refused = await run();
  expect(refused.result).toMatchObject({ overlaps: [], notes: [expect.stringMatching(/index.*unreadable/iu)] });
  expect(refused.result.notes?.join("\n")).toMatch(/repair.*retry/iu);
  await writeFile(partition, bytes);
  expect((await run()).result).toEqual({ overlaps: [{ workItem: "alpha", owner: "test-user", remoteOnly: false, matchedPaths: [path] }] });
});

it("reports missing backlog ownership with a stub remedy instead of probing it as code", async () => {
  const h = createLifecycleHarness(), caller = await h.seedMeta("caller");
  const path = ".arc/backlog/planned/missing/scratch/file.txt";
  const fake = scriptGitExec([{ match: { prefix: ["for-each-ref"] }, responses: [{ stdout: "" }] }]);
  const result = await runStoreErrandOverlap({ store: h.store, exec: fake.exec, cwd: "/caller", identity: "alice",
    baseBranch: "main", projectId: async () => "project",
    readFrame: async () => frame({ kind: "work-unit", key: "caller", uid: boundWorkUnitSubject(caller).uid }),
    readIndex: async () => ({ kind: "no-projection" }), targetPaths: [path] });
  expect(result.result).toMatchObject({ overlaps: [], notes: [expect.stringContaining("No work-item container is established")] });
  expect(result.result.notes?.join("\n")).toContain("arc stub missing --commitment planned --priority <priority> --class <class>");
});

it("excludes an Errand caller by its exact marker claim instead of the checkout's branch", async () => {
  const h = createLifecycleHarness();
  const claimId = "c".repeat(32);
  await h.seed(recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: "fix-it" })), JSON.stringify({ version: 3, slug: "fix-it", claimId,
    createdAt: "2026-10-15T00:00:00Z", updatedAt: "2026-10-15T00:00:00Z", kind: "errand", purpose: "errand", intent: "Fix", branch: "chore/fix-it", owner: "alice",
    origin: "description", originEntry: null, state: "open", savedHead: null, changeRequest: null }), { kind: "active" });
  const own = frame({ kind: "errand", key: "fix-it", claimId });
  const fake = scriptGitExec([{ match: { prefix: ["for-each-ref"] }, responses: [{ stdout: "" }] }]);
  expect((await runStoreErrandOverlap({ store: h.store, exec: fake.exec, cwd: "/caller", identity: "alice", baseBranch: "main", projectId: async () => "project",
    readFrame: async () => own, targetPaths: [".arc/active/meta-fix-it.md"] })).result).toEqual({ overlaps: [] });
});

async function sameSlugErrands(order: "alice first" | "alice last", branches: readonly [string, string]) {
  const h = createLifecycleHarness();
  const caller = { uid: "abcdef01-2345-4678-9abc-def012345678", claimId: "a".repeat(32), branch: branches[0], owner: "alice", path: "/caller" };
  const other = { uid: "abcdef02-2345-4678-9abc-def012345678", claimId: "b".repeat(32), branch: branches[1], owner: "bob", path: "/other" };
  const slug = "shared";
  const seed = (harness: typeof h, entry: typeof caller) => {
    const owner = OwnerIdentitySchema.parse({ type: "work-item", name: slug, uid: entry.uid });
    return harness.seed(recordReferences["work-item/record"](owner), JSON.stringify({
      version: 3, slug, claimId: entry.claimId, createdAt: "2026-10-15T00:00:00Z", updatedAt: "2026-10-15T00:00:00Z",
      kind: "errand", purpose: "errand", intent: "Fix", branch: entry.branch, owner: entry.owner,
      origin: "description", originEntry: null, state: "open", savedHead: null, changeRequest: null,
    }), { kind: "active" }, { branches: [{ repository: "project", ref: entry.branch, linkedAs: "created", excluded: [] }] });
  };
  // independent writers can each create the slug before either sees the other generation
  const ownRecord = await seed(h, caller);
  const otherRecord = await seed(createLifecycleHarness(), other);
  const list = h.store.list.bind(h.store);
  h.store.list = async input => {
    const result = await list(input);
    if (input.kind === "work-item/record" && result.status === "ok" && result.result.status === "complete") {
      const records = order === "alice first" ? [ownRecord, otherRecord] : [otherRecord, ownRecord];
      return { ...result, result: { ...result.result, records } };
    }
    return result;
  };
  return { ...h, slug, caller, other };
}

it.each(["alice first", "alice last"] as const)("reports the other same-slug Errand with %s in the inventory", async order => {
  const { store, slug, caller, other } = await sameSlugErrands(order, ["chore/shared-abcdef01", "chore/shared-abcdef02"]);
  const own = frame({ kind: "errand", key: slug, claimId: caller.claimId }, caller.path);
  const foreign = frame({ kind: "errand", key: slug, claimId: other.claimId }, other.path);
  const path = "src/shared.ts";
  const fake = scriptGitExec([
    { match: { prefix: ["for-each-ref"] }, responses: [{ stdout: "" }] },
    { match: ["rev-parse", "--verify", "--quiet", "MERGE_HEAD"], responses: [{ failure: { exitCode: 1 } }] },
    { match: { prefix: ["rev-parse", "--verify"] }, responses: [{ stdout: "a".repeat(40) }] },
    { match: { prefix: ["diff"] }, responses: [{ stdout: "" }] },
    { match: ["status", "--porcelain", "-z", "--no-renames", "--", path],
      responses: [call => ({ stdout: call.options?.cwd === other.path ? ` M ${path}\0` : "" })] },
  ]);
  const result = await runStoreErrandOverlap({
    store, exec: fake.exec, cwd: caller.path, identity: caller.owner, baseBranch: "main", projectId: async () => "project",
    readFrame: async () => ({ ...own, roster: [...own.roster, ...foreign.roster] }), targetPaths: [path],
  });
  expect(result.result.overlaps).toMatchObject([
    { workItem: slug, owner: other.owner, branch: other.branch, worktreePath: other.path, matchedPaths: [path] },
  ]);
});

it.each(["alice first", "alice last"] as const)("reports both owners of a shared branch without a checkout with %s in the inventory", async order => {
  const branch = "chore/shared";
  const h = await sameSlugErrands(order, [branch, branch]);
  const caller = await h.seedMeta("caller", { owner: "alice" });
  const path = "src/shared.ts";
  const fake = scriptGitExec([
    { match: { prefix: ["for-each-ref"] }, responses: [{ stdout: "" }] },
    { match: { prefix: ["rev-parse", "--verify"] }, responses: [{ stdout: "a".repeat(40) }] },
    { match: { prefix: ["diff"] }, responses: [{ stdout: `${path}\0` }] },
  ]);
  const result = await runStoreErrandOverlap({
    store: h.store, exec: fake.exec, cwd: "/caller", identity: "alice", baseBranch: "main", projectId: async () => "project",
    readFrame: async () => frame({ kind: "work-unit", key: "caller", uid: boundWorkUnitSubject(caller).uid }), targetPaths: [path],
  });
  expect(result.result.overlaps.map(({ owner }) => owner).sort()).toEqual(["alice", "bob"]);
  for (const overlap of result.result.overlaps) {
    expect(overlap).toMatchObject({ workItem: h.slug, branch: `origin/${branch}`, matchedPaths: [path] });
    expect(overlap).not.toHaveProperty("worktreePath");
  }
});

it("reports the live namesake's state without attributing an unindexed archive path to it", async () => {
  const h = await workUnitHoldersFixture(), current = await claimFrame(h.store, h.oldPath);
  const live = ".arc/active/meta-demo.md";
  const completed = ".arc/completed/2026-q4/01_demo/meta-demo.md";
  const result = await runStoreErrandOverlap({ store: h.store, exec: h.exec, cwd: h.oldPath,
    identity: "test-user", baseBranch: "main", projectId: async () => "project",
    readFrame: async () => current, readIndex: async () => ({ kind: "no-projection" }), targetPaths: [live, completed] });
  expect(result.result.overlaps).toEqual([{ workItem: "demo", owner: "test-user", remoteOnly: false, matchedPaths: [live] }]);
});

it("does not attribute indexed state to a live Errand with the archived work item's name", async () => {
  const h = createLifecycleHarness();
  const archived = await h.seedMeta("shared", { state: "Shipped", currentWorkflow: null },
    { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
  const caller = await h.seedMeta("caller", { owner: "alice" });
  await h.seed(recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: "shared" })), JSON.stringify({
    version: 3, slug: "shared", claimId: "d".repeat(32), kind: "errand", purpose: "errand", intent: "Fix",
    createdAt: "2026-10-15T00:00:00Z", updatedAt: "2026-10-15T00:00:00Z", branch: "chore/shared", owner: "bob",
    origin: "description", originEntry: null, state: "open", savedHead: null, changeRequest: null,
  }), { kind: "active" });
  const path = ".arc/completed/2026-q4/shared/meta-shared.md";
  const fake = scriptGitExec([{ match: { prefix: ["for-each-ref"] }, responses: [{ stdout: "" }] }]);
  const result = await runStoreErrandOverlap({
    store: h.store, exec: fake.exec, cwd: "/caller", identity: "alice", baseBranch: "main", projectId: async () => "project",
    readFrame: async () => frame({ kind: "work-unit", key: "caller", uid: boundWorkUnitSubject(caller).uid }),
    readIndex: async () => ({ kind: "index", index: indexedRecord(path, archived) }), targetPaths: [path],
  });
  expect(result.result).toEqual({ overlaps: [] });
});

it("classifies the checkout's own companion using its flat layout before checking foreign work", async () => {
  const layout = "flat";
  const { mkdtemp, rm, writeFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const { writeWorktreeOwnershipMarker } = await import("../../../src/lib/git/worktree-marker.js");
  const { createRefStore } = await import("../../../src/lib/store/create.js");
  const { createDefaultRefStorePorts } = await import("../../../src/lib/store/default-ports.js");
  const { beginProjectionCommand } = await import("../../../src/lib/store/projection/process-state.js");
  const cwd = await mkdtemp(join(tmpdir(), "arc-overlap-layout-"));
  onTestFinished(async () => { await rm(cwd, { recursive: true, force: true }); beginProjectionCommand(); });
  const h = createLifecycleHarness(), caller = await h.seedMeta("caller");
  await h.seedMeta("x-caller", { state: "Planning", currentWorkflow: "draft-design" });
  const subject = boundWorkUnitSubject(caller);
  await writeWorktreeOwnershipMarker(cwd, { createdByArc: true,
    createdFor: { kind: "work-unit", name: "caller", uid: subject.uid }, spawningIdentity: "alice" });
  await writeFile(join(cwd, ".arc", "system", "arc-config.yml"), `layout.active: ${layout}\n`);
  createRefStore(createDefaultRefStorePorts({ checkoutRoot: cwd, backingRepository: async () => null }));
  const own = ".arc/active/notes-x-caller.md";
  const other = ".arc/active/in-flight/design-units/x-caller/meta-x-caller.md";
  const fake = scriptGitExec([{ match: { prefix: ["for-each-ref"] }, responses: [{ stdout: "" }] }]);
  const result = await runStoreErrandOverlap({ store: h.store, exec: fake.exec, cwd, identity: "alice",
    baseBranch: "main", projectId: async () => "project", readFrame: async () => frame({ kind: "work-unit", key: "caller", uid: subject.uid }, cwd),
    targetPaths: [own, other] });
  expect(result.result).toEqual({ overlaps: [
    { workItem: "caller", owner: "test-user", worktreePath: cwd, remoteOnly: false, matchedPaths: [own] },
    { workItem: "x-caller", owner: "test-user", remoteOnly: false, matchedPaths: [other] },
  ] });
});
