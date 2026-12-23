/** Store-linked orphan classification with actual local Git history and tracking refs. */
import { expect, it, onTestFinished, vi } from "vitest";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createTempRepo, cleanupTempDir, makeGitExec } from "../helpers/integration.js";
import { createLifecycleHarness, lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { seedStore } from "../helpers/store/seed-store.js";
import { createDefaultRefStorePorts, createRefStore } from "../../src/lib/store/index.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { renderMetaFile } from "../../src/lib/store/kinds/meta/writers.js";
import { projectIdentityRecord } from "../../src/lib/store/project-identity.js";
import { runStoreRename } from "../../src/lib/work-unit/verbs/rename-store.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../src/lib/kernel/index.js";
import { acquireStoreClaims } from "../../src/lib/errand/store-discovery.js";
import { analyzeOrphanBranchesSnapshot, runOrphanBranchSweep, OrphanBranchSweepResultSchema } from "../../src/lib/session-init/orphan-branch-sweep.js";
import type { OrphanStoreOptions } from "../../src/lib/session-init/orphan-store-candidates.js";
const repository = "11111111-1111-4111-8111-111111111111";
it.each([false, true])("a reused branch has no teardown offer and retains its merge guard (unmerged=%s)", async unmerged => {
  const h = await fixture(), name = "topic/reused";
  await h.branch(name, unmerged);
  const links = { branches: [{ repository, ref: name, linkedAs: "created" as const, excluded: [] }] };
  await h.seedMeta("reused", { state: "Shipped" }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") }, links);
  await h.seedMeta("reused", {}, { kind: "active" }, links);
  const result = await h.sweep("snapshot", [name]);
  expect(result.warnings ?? []).toEqual([]);
  expect(result.orphans).toMatchObject([{ branch: name, merged: !unmerged, shippedWorkUnit: null }]);
  const orphan = result.orphans[0];
  if (orphan === undefined || orphan.merged === null) throw new Error("Expected complete branch evidence");
  const actions = orphan.actions ?? [];
  expect(actions.some(action => action.argv?.includes("teardown"))).toBe(false);
  expect(actions.some(action => action.argv?.[0] === "git")).toBe(!unmerged);
});
async function fixture(prepare?: (exec: ReturnType<typeof makeGitExec>, cwd: string) => Promise<void>) {
  const cwd = await createTempRepo();
  onTestFinished(() => cleanupTempDir(cwd));
  const exec = makeGitExec(cwd);
  await exec("git", ["commit", "--allow-empty", "-m", "Initial"]);
  await exec("git", ["branch", "-M", "main"]);
  await prepare?.(exec, cwd);
  await exec("git", ["remote", "add", "origin", cwd]);
  const head = (await exec("git", ["rev-parse", "HEAD"])).stdout.trim();
  await exec("git", ["update-ref", "refs/remotes/origin/main", head]);
  const h = createLifecycleHarness();
  await h.seed(recordReferences["project-registry/identity"](OwnerIdentitySchema.parse({ type: "project", name: "example", uid: repository })), "{}");
  h.store.environment.identity = "test-user";
  await h.seed(recordReferences["claims/housekeep"](OwnerIdentitySchema.parse({ type: "person", name: "test-user" }), "routing"), JSON.stringify({ version: 3, slug: "routing", claimId: "b".repeat(32), createdAt: "2026-10-14T00:00:00Z", updatedAt: "2026-10-14T00:00:00Z", kind: "errand", purpose: "housekeep-routing", branch: "chore/routing", state: "open", savedHead: null, changeRequest: null }));
  const claims = await acquireStoreClaims(h.store, "test-user");
  expect(claims.kind).toBe("complete");
  const branch = async (name: string, unmerged = false) => {
    await exec("git", ["branch", name]);
    await exec("git", ["config", `branch.${name}.remote`, "origin"]);
    await exec("git", ["config", `branch.${name}.merge`, `refs/heads/${name}`]);
    if (unmerged) {
      await exec("git", ["checkout", name]);
      await writeFile(join(cwd, "unique.txt"), name);
      await exec("git", ["add", "unique.txt"]);
      await exec("git", ["commit", "-m", "Unique work"]);
      await exec("git", ["checkout", "main"]);
    }
  };
  const evidence = { remoteSyncEnabled: true, snapshot: { kind: "available" as const, scope: "all-heads" as const, tips: { main: head } }, objectAvailability: { kind: "complete" as const, commits: { [head]: true } }, history: { kind: "complete" as const } };
  const common = { store: h.store, exec, baseBranch: "main", claims };
  const sweep = (path: "snapshot" | "run", branches: readonly string[], override: OrphanStoreOptions = {}) => path === "snapshot"
    ? analyzeOrphanBranchesSnapshot({ ...common, ...evidence, branches, ...override })
    : runOrphanBranchSweep({ ...common, worktreeIdentity: { kind: "primary" }, errandBranches: null, derivedRoster: [], ...override });
  return { ...h, cwd, exec, head, branch, sweep };
}
it.each(["snapshot", "run"] as const)("%s scans an arbitrary created link using its owning work unit and default project identity", async path => {
  const h = await fixture();
  await h.branch("arbitrary-branch");
  await h.seedMeta("shipped-widget", { state: "Shipped" }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") }, { branches: [{ repository, ref: "arbitrary-branch", linkedAs: "created", excluded: [] }] });
  const result = await h.sweep(path, ["arbitrary-branch"], { claims: undefined, identity: "test-user" });
  expect(result.orphans, JSON.stringify(result)).toEqual([{ branch: "arbitrary-branch", merged: true, shippedWorkUnit: "shipped-widget", teardown: { text: "arc teardown shipped-widget", argv: ["arc", "teardown", "shipped-widget"] }, actions: [{ text: "arc teardown shipped-widget", argv: ["arc", "teardown", "shipped-widget"] }] }]);
  expect((await h.exec("git", ["rev-parse", "arbitrary-branch"])).stdout.trim()).toBe(h.head);
});
it.each([
  ["snapshot", false], ["run", false], ["snapshot", true], ["run", true],
] as const)("%s offers the Shipped holder's teardown for a full local ref (nested=%s)", async (path, nested) => {
  const h = await fixture();
  const ordinaryBranch = "topic/widget";
  const branch = nested ? `refs/heads/${ordinaryBranch}` : ordinaryBranch;
  const ref = `refs/heads/${branch}`;
  await h.branch(branch, nested);
  if (nested) await h.exec("git", ["branch", ordinaryBranch]);
  const identity = SlugSchema.parse("test-user");
  await seedStore(h.cwd, identity, [projectIdentityRecord(repository), {
    reference: recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name: "widget" })),
    content: renderMetaFile("widget", { state: "Shipped", owner: identity, workClass: "Light", currentWorkflow: null }),
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") },
    links: { branches: [{ repository, ref, linkedAs: "created", excluded: [] }] },
  }]);
  const store = createRefStore({ ...createDefaultRefStorePorts({ checkoutRoot: h.cwd, backingRepository: async () => null }), identity: async () => identity });
  expect(lifecycleSuccess(await store.lookup({ kind: "ref", repository, ref })).reference.owner.name).toBe("widget");
  const result = await h.sweep(path, [branch], { store, identity, claims: undefined });
  expect(result.warnings ?? []).toEqual([]);
  const teardown = { text: "arc teardown widget", argv: ["arc", "teardown", "widget"] };
  expect(result.orphans).toEqual([{ branch, merged: !nested, shippedWorkUnit: "widget", teardown, actions: [teardown] }]);
});
it.each(["snapshot", "run"] as const)("%s omits an unlinked branch whose name starts with refs/heads/", async path => {
  const h = await fixture();
  const linkedBranch = "topic/widget";
  const branch = `refs/heads/${linkedBranch}`;
  await h.branch(branch);
  const { stdout } = await h.exec("git", ["for-each-ref", "--format=%(refname:short) %(upstream:track,nobracket)", "refs/heads/"]);
  expect(stdout.trim().split("\n").map(line => line.trim())).toEqual(["main", `${branch} gone`]);

  const identity = SlugSchema.parse("test-user");
  await seedStore(h.cwd, identity, [projectIdentityRecord(repository), {
    reference: recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name: "widget" })),
    content: renderMetaFile("widget", { state: "Shipped", owner: identity, workClass: "Light", currentWorkflow: null }),
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") },
    links: { branches: [{ repository, ref: linkedBranch, linkedAs: "created", excluded: [] }] },
  }]);
  const store = createRefStore({ ...createDefaultRefStorePorts({ checkoutRoot: h.cwd, backingRepository: async () => null }), identity: async () => identity });
  const result = await h.sweep(path, [branch], { store, identity, claims: undefined });
  expect(result.warnings ?? []).toEqual([]);
  expect(result.orphans).toEqual([]);
});
it.each(["snapshot", "run"] as const)("%s keeps adopted cleanup with its owner, whether merged or not", async path => {
  const h = await fixture();
  for (const [branch, unmerged] of [["adopted-landed", false], ["adopted-unique", true]] as const) {
    await h.branch(branch, unmerged);
    await h.seedMeta(branch, { state: "Shipped" }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") }, { branches: [{ repository, ref: branch, linkedAs: "adopted", excluded: [] }] });
  }
  const result = await h.sweep(path, ["adopted-landed", "adopted-unique"]);
  expect(result.orphans).toEqual([
    { branch: "adopted-landed", merged: true, shippedWorkUnit: null, actions: [{ text: "git branch -D adopted-landed", argv: ["git", "branch", "-D", "adopted-landed"] }] },
    { branch: "adopted-unique", merged: false, shippedWorkUnit: null, actions: [{ text: expect.stringMatching(/its owner.*git branch -D adopted-unique/u) }] },
  ]);
});
it.each([
  { path: "snapshot", linkedAs: "created" }, { path: "snapshot", linkedAs: "adopted" },
  { path: "run", linkedAs: "created" }, { path: "run", linkedAs: "adopted" },
] as const)("$path declines duplicate canonical authority before repairing to a $linkedAs link", async ({ path, linkedAs }) => {
  const h = await fixture(), branch = "topic/ambiguous";
  await h.branch(branch);
  const link = { repository, ref: branch, linkedAs, excluded: [] };
  const primary = await h.seedMeta("shipped-widget", { state: "Shipped" }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") }, {
    branches: [link, { ...link, ref: `refs/heads/${branch}`, linkedAs: linkedAs === "created" ? "adopted" : "created" }],
  });
  expect(await h.sweep(path, [branch])).toMatchObject({ orphans: [], warnings: [expect.stringMatching(/ambiguous.*repair.*retry/iu)] });
  lifecycleSuccess(await h.store.write({ action: "put", reference: primary.reference, expected: primary.version, content: primary.content,
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") }, links: { branches: [link] }, provenance: { verb: "repair-links", lifecycleAction: "repair-links" } }));
  expect((await h.sweep(path, [branch])).orphans).toEqual([{ branch, merged: true, shippedWorkUnit: linkedAs === "created" ? "shipped-widget" : null,
    ...(linkedAs === "created" ? { teardown: { text: "arc teardown shipped-widget", argv: ["arc", "teardown", "shipped-widget"] } } : {}),
    actions: linkedAs === "created" ? [{ text: "arc teardown shipped-widget", argv: ["arc", "teardown", "shipped-widget"] }]
      : [{ text: `git branch -D ${branch}`, argv: ["git", "branch", "-D", branch] }],
  }]);
  expect((await h.exec("git", ["rev-parse", branch])).stdout.trim()).toBe(h.head);
});
it.each(["snapshot", "run"] as const)("%s excludes active Errands and live grooming claims while ended Errands offer only Git deletion", async path => {
  const h = await fixture();
  const branches = ["chore/open-errand", "chore/ended-errand", "chore/groom-widget"];
  for (const branch of branches) await h.branch(branch);
  for (const [slug, placement] of [["open-errand", { kind: "active" }], ["ended-errand", { kind: "completed", quarter: "2026-q1" }]] as const) {
    await h.seed(recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: slug })), JSON.stringify({ version: 3, slug, claimId: "a".repeat(32), createdAt: "2026-10-14T00:00:00Z", updatedAt: "2026-10-14T00:00:00Z", kind: "errand", purpose: "errand", intent: "Fix", owner: "test-user", branch: `chore/${slug}`, state: "open", savedHead: null, changeRequest: null, origin: "description", originEntry: null }), placement as never, { branches: [{ repository, ref: `chore/${slug}`, linkedAs: "created", excluded: [] }] });
  }
  await h.seed(recordReferences["claims/groom"](OwnerIdentitySchema.parse({ type: "person", name: "test-user" }), "groom-widget"), JSON.stringify({ version: 3, slug: "groom-widget", claimId: "c".repeat(32), createdAt: "2026-10-14T00:00:00Z", updatedAt: "2026-10-14T00:00:00Z", kind: "groom", protection: "full", anchorStub: "widget", members: ["widget"], openedBaseHead: h.head, branch: "chore/groom-widget", state: "open", changeRequest: null }));
  const claims = await acquireStoreClaims(h.store, "test-user");
  expect(claims).toMatchObject({ kind: "complete", diagnostics: [] });
  const result = await h.sweep(path, branches, { claims });
  expect(result.orphans).toEqual([{ branch: "chore/ended-errand", merged: true, shippedWorkUnit: null, actions: [{ text: "git branch -D chore/ended-errand", argv: ["git", "branch", "-D", "chore/ended-errand"] }] }]);
});
it.each(["snapshot", "run"] as const)("%s keeps the teardown for a linked branch between two unlinked branches", async path => {
  const h = await fixture();
  await h.branch("first-unlinked-branch");
  await h.branch("linked-branch");
  await h.branch("unlinked-branch");
  await h.seedMeta("widget", { state: "Shipped" }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") }, { branches: [{ repository, ref: "linked-branch", linkedAs: "created", excluded: [] }] });
  const result = await h.sweep(path, ["first-unlinked-branch", "linked-branch", "unlinked-branch"]);
  expect(result.warnings ?? []).toEqual([]);
  const teardown = { text: "arc teardown widget", argv: ["arc", "teardown", "widget"] };
  expect(result.orphans).toEqual([{ branch: "linked-branch", merged: true, shippedWorkUnit: "widget", teardown, actions: [teardown] }]);
});
it.each(["snapshot", "run"] as const)("%s still declines the whole sweep on a branch lookup refused for another reason", async path => {
  const h = await fixture();
  await h.branch("linked-branch");
  await h.branch("unreadable-branch");
  await h.seedMeta("widget", { state: "Shipped" }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") }, { branches: [{ repository, ref: "linked-branch", linkedAs: "created", excluded: [] }] });
  const lookup = h.store.lookup.bind(h.store);
  vi.spyOn(h.store, "lookup").mockImplementation(input => input.kind === "ref" && input.ref === "refs/heads/unreadable-branch"
    ? Promise.resolve({ status: "refused", refusal: { code: "refused", class: "terminal", message: "State unreadable", condition: "State unreadable.", remedy: { text: "Repair the state, then retry." } } })
    : lookup(input));
  expect(await h.sweep(path, ["linked-branch", "unreadable-branch"])).toMatchObject({ orphans: [], warnings: [expect.stringContaining("Repair the state, then retry.")] });
});
it.each(["snapshot", "run"] as const)("%s withholds all offers when a linked record disappears after lookup", async path => {
  const h = await fixture();
  const branches = ["eligible-branch", "vanished-branch"];
  const quarter = ArchiveQuarterSchema.parse("2026-q1");
  for (const branch of branches) {
    await h.branch(branch);
    await h.seedMeta(branch, { state: "Shipped" }, { kind: "completed", quarter },
      { branches: [{ repository, ref: branch, linkedAs: "created", excluded: [] }] });
  }
  const ready = await h.sweep(path, branches);
  expect(ready.warnings ?? []).toEqual([]);
  expect(ready.orphans).toMatchObject(branches.map(branch => ({
    branch, teardown: { argv: ["arc", "teardown", branch] },
  })));

  const read = h.store.read.bind(h.store);
  const condition = "The linked record is missing.";
  const remedy = "Restore the vanished record and retry the sweep.";
  const readSpy = vi.spyOn(h.store, "read").mockImplementation(input => {
    const { reference } = input;
    if (reference.kind !== "work-item/meta" || reference.owner.name !== "vanished-branch") return read(input);
    return Promise.resolve({ status: "refused", refusal: { code: "not-found", class: "recoverable", reference,
      condition, remedy: { text: remedy } } });
  });
  expect(await h.sweep(path, branches)).toMatchObject({ orphans: [], warnings: [expect.stringContaining(`${condition} ${remedy}`)] });
  readSpy.mockRestore();
  expect(await h.sweep(path, branches)).toEqual(ready);
});
it.each(["snapshot", "run"] as const)("%s declines incomplete claims independently of branch lookup", async path => {
  const h = await fixture();
  await h.branch("linked-branch");
  await h.seedMeta("widget", {}, { kind: "active" }, { branches: [{ repository, ref: "linked-branch", linkedAs: "created", excluded: [] }] });
  const list = h.store.list.bind(h.store);
  vi.spyOn(h.store, "list").mockImplementation(input => input.family === "claims" ? Promise.resolve({ status: "ok", result: { status: "unreadable", condition: "Claims unavailable", remedy: { text: "Restore claims" } } }) : list(input));
  const claims = await acquireStoreClaims(h.store, "test-user");
  expect(claims.kind).toBe("error");
  expect(await h.sweep(path, ["linked-branch"], { claims })).toMatchObject({ orphans: [], warnings: [expect.stringContaining("Restore claims")] });
});

it.each(["snapshot", "run"] as const)("%s admits the branch retained by the production rename transition writer", async path => {
  const h = await fixture();
  await h.branch("kept-arbitrary-name");
  await h.seedMeta("former-widget", { state: "Shipped" }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") }, { branches: [{ repository, ref: "kept-arbitrary-name", linkedAs: "created", excluded: [] }] });
  expect(await runStoreRename({ store: h.store, cwd: h.cwd, exec: h.exec, baseBranch: "main", projectId: async () => repository }, { operand: "former-widget", targetSlug: "renamed-widget" })).toMatchObject({ status: "renamed" });
  const result = await h.sweep(path, ["kept-arbitrary-name"]);
  expect(result.orphans).toEqual([{ branch: "kept-arbitrary-name", merged: true, shippedWorkUnit: "renamed-widget", teardown: { text: "arc teardown renamed-widget", argv: ["arc", "teardown", "renamed-widget"] }, actions: [{ text: "arc teardown renamed-widget", argv: ["arc", "teardown", "renamed-widget"] }] }]);
});

it.each(["snapshot", "run"] as const)("%s reads an absent claims acquisition as an empty inventory", async path => {
  const h = await fixture();
  await h.branch("linked-branch");
  await h.seedMeta("widget", { state: "Shipped" }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") }, { branches: [{ repository, ref: "linked-branch", linkedAs: "created", excluded: [] }] });
  const existing = await acquireStoreClaims(h.store, "test-user");
  if (existing.kind !== "complete") throw new Error("Fixture claims must be complete");
  for (const record of existing.records) lifecycleSuccess(await h.store.write({ action: "remove", reference: record.reference, expected: record.version, provenance: { verb: "fixture", lifecycleAction: "remove-claim" } }));
  const claims = await acquireStoreClaims(h.store, "test-user");
  expect(claims.kind).toBe("absent");
  const result = await h.sweep(path, ["linked-branch"], { claims });
  expect(result.warnings ?? []).toEqual([]);
  const teardown = { text: "arc teardown widget", argv: ["arc", "teardown", "widget"] };
  expect(result.orphans).toEqual([{ branch: "linked-branch", merged: true, shippedWorkUnit: "widget", teardown, actions: [teardown] }]);
});

it.each(["snapshot", "run"] as const)("%s still declines claims that missed entries or carry diagnostics, and a missing identity", async path => {
  const h = await fixture();
  await h.branch("linked-branch");
  await h.seedMeta("widget", { state: "Shipped" }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") }, { branches: [{ repository, ref: "linked-branch", linkedAs: "created", excluded: [] }] });
  const diagnostic = { kind: "malformed" as const, key: "claims/housekeep/broken", condition: "Claim broken is malformed.", remedy: { text: "Repair claim broken." } };
  for (const [claims, warning] of [
    [{ kind: "complete", identities: [], diagnostics: [], missed: true }, "not complete"],
    [{ kind: "complete", identities: [], diagnostics: [diagnostic], missed: false }, "Repair claim broken."],
    [undefined, "not complete"],
  ] as const) {
    expect(await h.sweep(path, ["linked-branch"], { claims })).toMatchObject({ orphans: [], warnings: [expect.stringContaining(warning)] });
  }
});

it.each(["snapshot", "run"] as const)("%s offers the archived branch holder's UID beside live work", async path => {
  const h = await fixture(), branch = "topic/archived";
  await h.branch(branch);
  const archived = await h.seedMeta("reused", { state: "Shipped", currentWorkflow: null },
    { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") },
    { branches: [{ repository, ref: branch, linkedAs: "created", excluded: [] }] });
  const live = await h.seedMeta("reused"), before = lifecycleSuccess(await h.store.version());
  const uid = archived.reference.owner.type === "work-item" ? archived.reference.owner.uid : undefined;
  const teardown = { argv: ["arc", "teardown", uid], text: `arc teardown ${uid}` };
  const result = await h.sweep(path, [branch]);
  expect(result.orphans).toEqual([{ branch, merged: true, shippedWorkUnit: "reused", teardown, actions: [teardown] }]);
  expect(OrphanBranchSweepResultSchema.safeParse(result).success).toBe(true);
  expect(lifecycleSuccess(await h.store.read({ reference: live.reference }))).toEqual(live);
  expect(lifecycleSuccess(await h.store.version())).toBe(before);
  expect((await h.exec("git", ["rev-parse", branch])).stdout.trim()).toBe(h.head);
});

it.each(["snapshot", "run"] as const)("%s withholds catch-up for a branch not naming a holder's former slug", async path => {
  const h = await fixture(), name = "topic/shared";
  await h.branch(name);
  const links = { branches: [{ repository, ref: name, linkedAs: "created" as const, excluded: [] }] };
  const first = await h.seedMeta("one", {}, { kind: "active" }, links);
  const second = await h.seedMeta("two", {}, { kind: "active" }, links);
  const result = await h.sweep(path, [name]);
  for (const record of [first, second]) {
    expect(result.warnings?.join(" ")).toContain(
      `No direct rename repair for \`${record.reference.owner.name}\` (UID ${record.reference.owner.type === "work-item" ? record.reference.owner.uid : ""})`);
  }
  expect(result.warnings?.join(" ")).not.toContain("arc rename");
});

it.each([
  ["snapshot", true], ["run", true], ["snapshot", false], ["run", false],
] as const)("%s reads a squash of two commits as landed only from its recorded landing (recorded=%s)", async (path, recorded) => {
  const branch = "topic/squashed";
  const h = await fixture(async (exec, cwd) => {
    await exec("git", ["checkout", "-b", branch]);
    for (const file of ["one.txt", "two.txt"]) {
      await writeFile(join(cwd, file), file);
      await exec("git", ["add", file]);
      await exec("git", ["commit", "-m", `Add ${file}`]);
    }
    await exec("git", ["checkout", "main"]);
    await exec("git", ["merge", "--squash", branch]);
    await exec("git", ["commit", "-m", "Land both"]);
    await exec("git", ["config", `branch.${branch}.remote`, "origin"]);
    await exec("git", ["config", `branch.${branch}.merge`, `refs/heads/${branch}`]);
  });
  await h.seedMeta("squashed", { state: "Shipped" }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") }, {
    branches: [{ repository, ref: branch, linkedAs: "created", excluded: [] }],
    ...(recorded ? { landingCommit: { repository, sha: h.head } } : {}) });
  const result = await h.sweep(path, [branch]);
  expect(result.warnings ?? []).toEqual([]);
  expect(result.orphans).toMatchObject([{ branch, merged: recorded }]);
});
