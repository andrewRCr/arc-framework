import { randomUUID } from "node:crypto";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
/** Registered promotion preserves exact Store/Git generations through refusal and interrupted recovery. */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { repairCliFixture, repairCli } from "../helpers/repair-cli.js";
import { success, seed } from "../helpers/store/suite-tools.js";
import { SlugSchema, ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { recordReferences, OwnerIdentitySchema } from "../../src/lib/store/identity.js";
import { ParsedMetaRecordSchema } from "../../src/lib/active/meta-schema.js";
import { readWorktreeMarker, readWorktreeMarkerGeneration, removeWorktreeMarkerGeneration,
  writeWorktreeMarker, ensureWorktreeMarkerIgnored, nodeWorktreeMarkerIgnoreFs } from "../../src/lib/git/worktree-marker.js";
import { ErrandPromotionResultSchema } from "../../src/lib/errand/promotion-result.js";
import { makeGitExec } from "../helpers/integration.js";
import { readWorktreeLock } from "../helpers/worktree-lock.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { createReviewOutcomePort } from "../../src/lib/store/kinds/review/outcome/access.js";
import { createReviewLaunch, readReviewLaunch } from "../../src/lib/store/kinds/review/launch/access.js";
import { readLatestReviewStartingPoint } from "../../src/lib/store/kinds/review/launch/starting-point.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { deriveReviewReadinessBinding, readSingletonReadinessFacts } from "../../src/lib/store/kinds/review/integration-boundary/readiness.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { readReviewClosure } from "../../src/scripts/review-gate/runtime/review-closure.js";
import { reviewOutcomeLaunchRequestId } from "../../src/lib/store/kinds/review/launch/request-id.js";
import { recordLocalResultConfirmation } from "../../src/lib/store/kinds/review/launch/local-confirmation.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { HostedRequestOwnerIndex } from "../../src/scripts/review-gate/hosts/local/hosted-request-owner-index.js";
import { allocateFreshReviewPass } from "../../src/scripts/review-gate/core/review-pass-allocation.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { seedLocalReviewLaunch } from "../helpers/store/review-launch.js";
import { PROJECTION_LOCK_REASON } from "../../src/lib/git/worktree-removal.js";
import { timeLimit } from "../helpers/time-limit.js";

async function openedFixture(slug: string, isolate = false) {
  let f = await repairCliFixture();
  const path = join(f.cwd, ".arc-checkouts", slug);
  if (isolate) {
    const configPath = join(f.cwd, ".arc/system/arc-config.yml");
    await writeFile(configPath, (await readFile(configPath, "utf8")).replace(/^worktree.location_template:.*$/mu,
      `worktree.location_template: ${path}`));
    await f.exec("git", ["add", ".arc/system/arc-config.yml"]);
    await f.exec("git", ["commit", "-m", "Configure isolated checkout"]);
  }
  const opened = await repairCli(f, ["errand", "open", slug, "--intent", "Keep the useful Errand work", "--json", ...(isolate ? ["--isolate"] : [])]);
  expect(opened).toMatchObject({ result: { outcome: "applied" } });
  if (isolate) f = { ...f, cwd: path, exec: makeGitExec(path) };
  await writeFile(join(f.cwd, "errand-work.txt"), "Useful Errand work\n");
  await f.exec("git", ["add", "errand-work.txt"]);
  await f.exec("git", ["commit", "-m", "Useful Errand work"]);
  const cut = (await f.exec("git", ["rev-parse", "HEAD"])).stdout.trim();
  const store = f.h.context.store;
  const reference = success(await store.lookup({ kind: "slug", slug: SlugSchema.parse(slug) })).reference;
  const primary = success(await store.read({ reference }));
  if (primary.reference.owner.type !== "work-item" || primary.reference.owner.uid === undefined) throw new Error("Expected the Errand owner's UID");
  const description = success(await store.read({ reference: recordReferences["work-item/description"](reference.owner) }));
  const uid = primary.reference.owner.uid;
  return { ...f, store, cut, primary, description, marker: await readWorktreeMarker(f.cwd), slug, uid, branch: `chore/${slug}-${uid.slice(0, 8)}` };
}
function promoteArgs(slug: string, name: string, floor = "derivation") {
  return ["errand", "promote", slug, "--name", name, "--type", "feat", "--floor", floor, "--class", "Light", "--json"];
}

it.each([false, true])("promotion binds the promoted owner in its marker, isolated=%s", async isolate => {
  const f = await openedFixture("marker-promotion", isolate), name = "bound-promotion";
  const result = await repairCli(f, promoteArgs(f.slug, name));
  expect(result).toMatchObject({ result: { outcome: "applied", checkoutPath: f.cwd, metaPath: `.arc/active/current/meta-${name}.md` } });
  expect(await readWorktreeMarker(f.cwd)).toMatchObject({ kind: "present",
    marker: { spawnedByArc: isolate, createdFor: { kind: "work-unit", name, uid: f.uid } } });
  expect(await repairCli(f, promoteArgs(f.slug, name))).toMatchObject({ result: {
    outcome: "idempotent", metaPath: `.arc/active/current/meta-${name}.md`,
  } });
}, timeLimit("derived43790ms"));

it("keeps an isolated Errand's projection lock on its checkout through promotion to a work unit", async () => {
  const f = await openedFixture("lock-promotion", true);
  expect(await readWorktreeLock(f.exec, f.cwd)).toBe(PROJECTION_LOCK_REASON);
  const result = await repairCli(f, promoteArgs(f.slug, "locked-promotion"));
  expect(result).toMatchObject({ result: { outcome: "applied", checkoutPath: f.cwd } });
  expect(await readWorktreeLock(f.exec, f.cwd)).toBe(PROJECTION_LOCK_REASON);
}, timeLimit("derived43790ms"));

it("refuses registered promotion by a foreign owner without changing state and lets the source owner retry", async () => {
  const f = await openedFixture("cli-owner"), name = "grown-owner", before = success(await f.store.version());
  await f.exec("git", ["config", "arc.identity", "another-user"]);
  expect(await repairCli(f, promoteArgs(f.slug, name))).toMatchObject({ exitCode: 1,
    result: { outcome: "refused", reason: "identity-conflict", recommendedPromptText: expect.stringContaining("owned by test-user") } });
  expect(success(await f.store.version())).toBe(before);
  expect(success(await f.store.read({ reference: f.primary.reference }))).toEqual(f.primary);
  expect(success(await f.store.read({ reference: f.description.reference }))).toEqual(f.description);
  expect(await readWorktreeMarker(f.cwd)).toEqual(f.marker);
  expect((await f.exec("git", ["branch", "--show-current"])).stdout.trim()).toBe(f.branch);
  expect((await f.exec("git", ["rev-parse", "HEAD"])).stdout.trim()).toBe(f.cut);
  expect((await f.exec("git", ["branch", "--list", `feat/${name}`])).stdout.trim()).toBe("");
  await f.exec("git", ["config", "arc.identity", "test-user"]);
  expect(await repairCli(f, promoteArgs(f.slug, name))).toMatchObject({ result: { outcome: "applied", checkoutPath: f.cwd } });
}, timeLimit("derived43790ms"));

async function foreignCaller(f: Awaited<ReturnType<typeof openedFixture>>) {
  const cwd = join(f.cwd, ".arc-checkouts", "foreign-caller");
  await f.exec("git", ["worktree", "add", "--detach", cwd, "main"]);
  await ensureWorktreeMarkerIgnored(cwd, f.exec, nodeWorktreeMarkerIgnoreFs);
  return { ...f, cwd };
}
async function releaseMarker(cwd: string) {
  const generation = await readWorktreeMarkerGeneration(cwd);
  if (generation.kind !== "present") throw new Error("Missing target marker");
  expect(await removeWorktreeMarkerGeneration(cwd, generation.bytes)).toEqual({ kind: "removed" });
}
it("checks confirmed foreign promotion against the selected checkout before mutation and retries after releasing a competing claim", async () => {
  const f = await openedFixture("cli-foreign"), name = "grown-foreign", caller = await foreignCaller(f);
  const confirmation = ErrandPromotionResultSchema.parse((await repairCli(caller, promoteArgs(f.slug, name))).result);
  expect(confirmation).toMatchObject({ outcome: "confirmation-required", checkoutPath: f.cwd });
  if (confirmation.outcome !== "confirmation-required") throw new Error("Missing exact foreign confirmation");
  await writeWorktreeMarker(caller.cwd, { spawnedByArc: false, spawningIdentity: "test-user", createdAt: "2026-10-16T00:00:00Z",
    createdFor: { kind: "work-unit", name, uid: f.uid } });
  const held = await readWorktreeMarker(caller.cwd), before = success(await f.store.version());
  const argv = [...promoteArgs(f.slug, name), "--confirm-foreign-generation", confirmation.generation];
  expect(await repairCli(caller, argv)).toMatchObject({ exitCode: 1, result: { outcome: "refused", recommendedPromptText: expect.stringContaining(caller.cwd) } });
  expect(success(await f.store.version())).toBe(before);
  expect(success(await f.store.read({ reference: f.primary.reference }))).toEqual(f.primary);
  expect(success(await f.store.read({ reference: f.description.reference }))).toEqual(f.description);
  expect(await readWorktreeMarker(f.cwd)).toEqual(f.marker);
  expect(await readWorktreeMarker(caller.cwd)).toEqual(held);
  expect((await f.exec("git", ["branch", "--show-current"])).stdout.trim()).toBe(f.branch);
  expect((await f.exec("git", ["branch", "--list", `feat/${name}`])).stdout.trim()).toBe("");
  await releaseMarker(caller.cwd);
  expect(await repairCli(caller, argv)).toMatchObject({ result: { outcome: "applied", checkoutPath: f.cwd, branch: `feat/${name}` } });
  expect((await f.exec("git", ["rev-parse", "HEAD"])).stdout.trim()).toBe(f.cut);
}, timeLimit("derived43790ms"));
it("recovers from another checkout with its own converted holder and refuses duplicate holders until repair", async () => {
  const f = await openedFixture("cli-foreign-recovery"), name = "grown-foreign-recovery", caller = await foreignCaller(f);
  expect(await repairCli(f, promoteArgs(f.slug, name))).toMatchObject({ result: { outcome: "applied" } });
  const before = success(await f.store.version()), converted = await readWorktreeMarker(f.cwd);
  expect(await repairCli(caller, promoteArgs(f.slug, name))).toMatchObject({ result: { outcome: "idempotent", checkoutPath: f.cwd } });
  await writeWorktreeMarker(caller.cwd, { spawnedByArc: false, spawningIdentity: "test-user", createdAt: "2026-10-16T00:00:00Z",
    createdFor: { kind: "work-unit", name, uid: f.uid } });
  expect(await repairCli(caller, promoteArgs(f.slug, name))).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "duplicate-locus" } });
  expect(success(await f.store.version())).toBe(before);
  expect(await readWorktreeMarker(f.cwd)).toEqual(converted);
  expect((await f.exec("git", ["branch", "--show-current"])).stdout.trim()).toBe(`feat/${name}`);
  expect((await f.exec("git", ["rev-parse", "HEAD"])).stdout.trim()).toBe(f.cut);
  await releaseMarker(caller.cwd);
  expect(await repairCli(caller, promoteArgs(f.slug, name))).toMatchObject({ result: { outcome: "idempotent", checkoutPath: f.cwd } });
  expect(success(await f.store.version())).toBe(before);
  expect(await readWorktreeMarker(f.cwd)).toEqual(converted);
}, timeLimit("derived43790ms"));

it.each(["derivation", "scale"] as const)("promotes through registered %s options after preserving a conflicting branch", async floor => {
  const f = await openedFixture(`cli-promote-${floor}`), name = `grown-${floor}`;
  const version = success(await f.store.version());
  await f.exec("git", ["branch", `feat/${name}`, "main"]);
  const refused = await repairCli(f, promoteArgs(f.slug, name, floor));
  expect(refused).toMatchObject({ exitCode: 1, result: { outcome: "refused", recommendedPromptText: expect.stringContaining(`target branch feat/${name} already exists`) } });
  expect(success(await f.store.version())).toBe(version);
  expect(success(await f.store.read({ reference: f.primary.reference }))).toEqual(f.primary);
  expect(success(await f.store.read({ reference: f.description.reference }))).toEqual(f.description);
  expect(await readWorktreeMarker(f.cwd)).toEqual(f.marker);
  expect((await f.exec("git", ["branch", "--show-current"])).stdout.trim()).toBe(f.branch);
  expect((await f.exec("git", ["rev-parse", "HEAD"])).stdout.trim()).toBe(f.cut);
  await f.exec("git", ["branch", "-m", `feat/${name}`, `preserved-${name}`]);

  const promoted = await repairCli(f, promoteArgs(f.slug, name, floor));
  expect(promoted).toMatchObject({ result: { outcome: "applied", branch: `feat/${name}`, checkoutPath: f.cwd, allocation: "primary", settlement: { state: "settled", originEntry: null } } });
  const target = success(await f.store.lookup({ kind: "slug", slug: SlugSchema.parse(name) })).reference;
  const meta = success(await f.store.read({ reference: target }));
  expect(target).toMatchObject({ kind: "work-item/meta", owner: { ...f.primary.reference.owner, name } });
  expect(ParsedMetaRecordSchema.parse(meta.fields)).toMatchObject({ state: floor === "derivation" ? "Planning" : "Active", owner: "test-user", workClass: "Light", promotionReceipt: expect.stringContaining(`errand-v1/${f.slug}/`) });
  expect(meta.links?.branches).toEqual(expect.arrayContaining([
    expect.objectContaining({ repository: f.primary.links?.branches?.[0]?.repository, ref: f.branch, linkedAs: "created" }),
    expect.objectContaining({ repository: f.primary.links?.branches?.[0]?.repository, ref: `feat/${name}`, linkedAs: "created", excluded: [] }),
  ]));
  expect(success(await f.store.lookup({ kind: "slug", slug: SlugSchema.parse(f.slug) })).reference).toEqual(target);
  expect(success(await f.store.read({ reference: f.description.reference }))).toEqual({ ...f.description, reference: recordReferences["work-item/description"](target.owner) });
  expect((await f.exec("git", ["branch", "--show-current"])).stdout.trim()).toBe(`feat/${name}`);
  expect((await f.exec("git", ["rev-parse", "HEAD"])).stdout.trim()).toBe(f.cut);
  expect((await f.exec("git", ["rev-parse", `refs/heads/${f.branch}`])).stdout.trim()).toBe(f.cut);
  expect((await f.exec("git", ["rev-parse", `refs/heads/preserved-${name}`])).stdout.trim()).toBe(f.head.trim());
  expect(await readWorktreeMarker(f.cwd)).toMatchObject({ kind: "present", marker: { spawnedByArc: false, createdFor: { kind: "work-unit", name, uid: f.uid } } });
  const inFlight = await repairCli(f, ["active", "in-flight", "--json"]);
  expect(inFlight).toMatchObject({ result: { entries: [expect.objectContaining({ kind: "work-unit", name, branch: `feat/${name}`, worktreePath: f.cwd })] } });
  const result = inFlight.result as { warnings: { branch?: string }[] };
  expect(result.warnings.filter(warning => [f.primary.links?.branches?.[0]?.ref, `feat/${name}`].includes(warning.branch))).toEqual([]);
}, timeLimit("derived43790ms"));

it("recovers a registered promotion's recorded cut after a real ref lock and repaired branch conflict", async () => {
  const f = await openedFixture("cli-promote-recovery"), name = "grown-recovery";
  const lock = join(f.cwd, ".git", "refs", "heads", "feat", `${name}.lock`);
  await mkdir(join(f.cwd, ".git", "refs", "heads", "feat"), { recursive: true });
  await writeFile(lock, "External ref lock\n");
  const interrupted = await repairCli(f, promoteArgs(f.slug, name));
  expect(interrupted).toMatchObject({ exitCode: 1, result: { outcome: "error", error: { message: expect.stringContaining(`${name}.lock`) } } });
  const target = success(await f.store.lookup({ kind: "slug", slug: SlugSchema.parse(name) })).reference;
  const landed = success(await f.store.read({ reference: target }));
  expect(target).toMatchObject({ kind: "work-item/meta", owner: { ...f.primary.reference.owner, name } });
  expect(await readWorktreeMarker(f.cwd)).toEqual(f.marker);
  expect((await f.exec("git", ["branch", "--show-current"])).stdout.trim()).toBe(f.branch);
  expect((await f.exec("git", ["rev-parse", "HEAD"])).stdout.trim()).toBe(f.cut);
  expect((await f.exec("git", ["branch", "--list", `feat/${name}`])).stdout.trim()).toBe("");
  await rm(lock);
  const foreignVersion = success(await f.store.version());
  await f.exec("git", ["config", "arc.identity", "another-user"]);
  expect(await repairCli(f, promoteArgs(f.slug, name))).toMatchObject({ exitCode: 1,
    result: { outcome: "refused", reason: "identity-conflict", recommendedPromptText: expect.stringContaining("owned by test-user") } });
  expect(success(await f.store.version())).toBe(foreignVersion);
  expect(success(await f.store.read({ reference: target }))).toEqual(landed);
  expect(success(await f.store.read({ reference: f.description.reference }))).toEqual({ ...f.description, reference: recordReferences["work-item/description"](target.owner) });
  expect(await readWorktreeMarker(f.cwd)).toEqual(f.marker);
  expect((await f.exec("git", ["branch", "--show-current"])).stdout.trim()).toBe(f.branch);
  expect((await f.exec("git", ["rev-parse", "HEAD"])).stdout.trim()).toBe(f.cut);
  expect((await f.exec("git", ["branch", "--list", `feat/${name}`])).stdout.trim()).toBe("");
  await f.exec("git", ["config", "arc.identity", "test-user"]);
  await writeFile(join(f.cwd, "errand-work.txt"), "Useful Errand work\nLater source work\n");
  await f.exec("git", ["add", "errand-work.txt"]); await f.exec("git", ["commit", "-m", "Later source work"]);
  const moved = (await f.exec("git", ["rev-parse", "HEAD"])).stdout.trim();
  await f.exec("git", ["branch", `feat/${name}`, "main"]);
  const version = success(await f.store.version());
  const refused = await repairCli(f, promoteArgs(f.slug, name));
  expect(refused).toMatchObject({ exitCode: 1, result: { outcome: "refused", recommendedPromptText: expect.stringMatching(/branch conflict.*recorded.*repair.*retry/isu) } });
  expect(success(await f.store.version())).toBe(version);
  expect(success(await f.store.read({ reference: target }))).toEqual(landed);
  expect(await readWorktreeMarker(f.cwd)).toEqual(f.marker);
  await f.exec("git", ["branch", "-m", `feat/${name}`, "preserved-recovery-conflict"]);

  const recovered = await repairCli(f, promoteArgs(f.slug, name));
  expect(recovered).toMatchObject({ result: { outcome: "applied", branch: `feat/${name}`, checkoutPath: f.cwd, settlement: { state: "settled", identity: "retired", originEntry: null } } });
  expect(success(await f.store.read({ reference: target }))).toEqual(landed);
  expect(success(await f.store.read({ reference: f.description.reference }))).toEqual({ ...f.description, reference: recordReferences["work-item/description"](target.owner) });
  expect((await f.exec("git", ["branch", "--show-current"])).stdout.trim()).toBe(`feat/${name}`);
  expect((await f.exec("git", ["rev-parse", "HEAD"])).stdout.trim()).toBe(f.cut);
  expect((await f.exec("git", ["rev-parse", `refs/heads/${f.branch}`])).stdout.trim()).toBe(moved);
  expect((await f.exec("git", ["rev-parse", "refs/heads/preserved-recovery-conflict"])).stdout.trim()).toBe(f.head.trim());
  expect(await readWorktreeMarker(f.cwd)).toMatchObject({ kind: "present", marker: { spawnedByArc: false, createdFor: { kind: "work-unit", name, uid: f.uid } } });
}, timeLimit("derived43790ms"));

it("promotion recovery selects its own converted checkout beside an archived namesake", async () => {
  const f = await openedFixture("owner-recovery"), name = "grown-owner-recovery", caller = await foreignCaller(f);
  expect(await repairCli(f, promoteArgs(f.slug, name))).toMatchObject({ result: { outcome: "applied" } });
  const archived = await seed(f.h.fixture, recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name, uid: randomUUID() })),
    makeMetaFixture(name, { state: "Shipped", owner: "test-user" }), { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
  const oldPath = join(caller.cwd, ".arc-checkouts", "archived-owner");
  await f.exec("git", ["worktree", "add", "--detach", oldPath, "main"]);
  await ensureWorktreeMarkerIgnored(oldPath, f.exec, nodeWorktreeMarkerIgnoreFs);
  await writeWorktreeMarker(oldPath, { spawnedByArc: false, createdFor: boundWorkUnitSubject(archived),
    spawningIdentity: "test-user", createdAt: "2026-10-24T00:00:00Z" });
  const oldMarker = await readWorktreeMarker(oldPath), ownMarker = await readWorktreeMarker(f.cwd);
  const before = success(await f.store.version());
  expect(await repairCli(caller, promoteArgs(f.slug, name))).toMatchObject({
    result: { outcome: "idempotent", checkoutPath: f.cwd, branch: `feat/${name}` },
  });
  expect(success(await f.store.version())).toBe(before);
  expect(success(await f.store.read({ reference: archived.reference }))).toEqual(archived);
  expect(await readWorktreeMarker(oldPath)).toEqual(oldMarker);
  expect(await readWorktreeMarker(f.cwd)).toEqual(ownMarker);
}, timeLimit("derived43790ms"));

it("promotion refuses a live target with a creation remedy and succeeds under a different name", async () => {
  const f = await openedFixture("target-admission"), name = "occupied-target";
  const held = await seed(f.h.fixture, recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name })),
    makeMetaFixture(name, { state: "Planning", owner: "test-user" }), { kind: "active" });
  const before = success(await f.store.version());
  const result = await repairCli(f, promoteArgs(f.slug, name));
  expect(result).toMatchObject({ exitCode: 1, result: { outcome: "refused", recommendedPromptText: expect.stringMatching(/choose another name/iu) } });
  if (held.reference.owner.type === "person" || held.reference.owner.uid === undefined) throw new Error("Expected holder UUID");
  expect(JSON.stringify(result.result)).toContain(held.reference.owner.uid);
  expect(JSON.stringify(result.result)).not.toMatch(/rename/iu);
  expect(success(await f.store.version())).toBe(before);
  expect(success(await f.store.read({ reference: f.primary.reference }))).toEqual(f.primary);
  expect(success(await f.store.read({ reference: held.reference }))).toEqual(held);
  expect(await readWorktreeMarker(f.cwd)).toEqual(f.marker);
  expect((await f.exec("git", ["branch", "--show-current"])).stdout.trim()).toBe(f.branch);
  expect((await f.exec("git", ["branch", "--list", `feat/${name}`])).stdout.trim()).toBe("");
  expect(await repairCli(f, promoteArgs(f.slug, "free-target"))).toMatchObject({ result: { outcome: "applied", branch: "feat/free-target" } });
}, timeLimit("derived43790ms"));

it("promotion reuses a completed name beside its archived bound checkout", async () => {
  const f = await openedFixture("reuse-promotion"), name = "reused-promotion";
  const archived = await seed(f.h.fixture, recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name })),
    makeMetaFixture(name, { state: "Shipped", owner: "test-user" }), { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
  const path = join(f.cwd, ".arc-checkouts", "old-promotion");
  await f.exec("git", ["worktree", "add", "--detach", path, "main"]);
  await ensureWorktreeMarkerIgnored(path, f.exec, nodeWorktreeMarkerIgnoreFs);
  await writeWorktreeMarker(path, { spawnedByArc: false, createdFor: boundWorkUnitSubject(archived),
    spawningIdentity: "test-user", createdAt: "2026-10-24T00:00:00Z" });
  const oldMarker = await readWorktreeMarker(path);
  expect(await repairCli(f, promoteArgs(f.slug, name))).toMatchObject({ result: { outcome: "applied", branch: `feat/${name}` } });
  const promoted = success(await f.store.read({ reference: f.primary.reference }));
  expect(promoted).toMatchObject({ reference: { kind: "work-item/meta", owner: { name, uid: f.uid } }, fields: { state: "Planning" } });
  expect(success(await f.store.read({ reference: archived.reference }))).toEqual(archived);
  expect(await readWorktreeMarker(path)).toEqual(oldMarker);
  expect(await readWorktreeMarker(f.cwd)).toMatchObject({ kind: "present", marker: { createdFor: { kind: "work-unit", name, uid: f.uid } } });
  expect((await f.exec("git", ["rev-parse", "HEAD"])).stdout.trim()).toBe(f.cut);
}, timeLimit("derived43790ms"));

it("default-named promotion admits the source Errand's own owner", async () => {
  const f = await openedFixture("default-admission");
  const result = await repairCli(f, ["errand", "promote", f.slug, "--floor", "derivation", "--class", "Light", "--json"]);
  expect(result).toMatchObject({ result: { outcome: "applied", branch: `feat/${f.slug}` } });
  expect(success(await f.store.read({ reference: f.primary.reference }))).toMatchObject({
    reference: { kind: "work-item/meta", owner: { name: f.slug, uid: f.uid } }, fields: { state: "Planning", workClass: "Light" } });
  expect(await readWorktreeMarker(f.cwd)).toMatchObject({ kind: "present", marker: { createdFor: { kind: "work-unit", name: f.slug, uid: f.uid } } });
}, timeLimit("derived43790ms"));

it("keeps final-path failure in promotion's recoverable occupancy step and succeeds after repair", async () => {
  const f = await openedFixture("layout-promotion"), name = "grown-layout";
  const { promoteOrdinaryErrandAtRuntime } = await import("../../src/lib/errand/promote-runtime.js");
  const { createLocusPorts } = await import("../../src/lib/locus/lifecycle-ports.js");
  const { runDerivedLocusStateProbe } = await import("../../src/handlers/derived-locus-state-probe.js");
  const { createExecaGitExec, createExecaGitExecInput } = await import("../../src/lib/git/process-executor.js");
  const baseExec = createExecaGitExec(), baseInput = createExecaGitExecInput();
  const exec: typeof f.exec = (command, args, controls) => baseExec(command, args, { cwd: f.cwd, ...controls });
  const config = join(f.cwd, ".arc", "system", "arc-config.yml"), original = await readFile(config, "utf8");
  const native = createLocusPorts({ cwd: f.cwd, exec, store: f.store });
  const writeMarker = native.writeAnchoredMarker.bind(native);
  let breakLayout = true;
  const options = { store: f.store, slug: f.slug, name, type: "feat", floor: "derivation" as const,
    owner: "test-user", identity: "test-user", class: "Light", protection: "full" as const, base: "main",
    exec, execInput: (...args: Parameters<typeof baseInput>) => baseInput(args[0], args[1], { cwd: f.cwd, ...args[2] }),
    readFrame: () => runDerivedLocusStateProbe({ cwd: f.cwd, store: f.store, exec, identity: "test-user", baseBranch: "main" }),
    settleInbox: async () => ({ kind: "idempotent" as const }),
    locusPorts: { ...native, writeAnchoredMarker: async (...args: Parameters<typeof writeMarker>) => {
      const result = await writeMarker(...args);
      if (breakLayout && (result.kind === "created" || result.kind === "replaced")) {
        await writeFile(config, "branch.protection: invalid\n");
      }
      return result;
    } },
  };
  expect(await promoteOrdinaryErrandAtRuntime(options)).toMatchObject({ outcome: "error",
    error: { code: "locus.errand-promote.occupancy", message: expect.stringContaining("configuration") } });
  expect(await readWorktreeMarker(f.cwd)).toMatchObject({ kind: "present", marker: { createdFor: { kind: "work-unit", name } } });
  const promoted = success(await f.store.read({ reference: f.primary.reference }));
  expect(promoted.reference.kind).toBe("work-item/meta");
  breakLayout = false;
  await writeFile(config, original);
  expect(await promoteOrdinaryErrandAtRuntime(options)).toMatchObject({ outcome: "idempotent", metaPath: `.arc/active/current/meta-${name}.md` });
  expect(success(await f.store.read({ reference: f.primary.reference }))).toEqual(promoted);
}, timeLimit("derived43790ms"));


async function promotionReview(f: Awaited<ReturnType<typeof openedFixture>>, logicalPass: number) {
  const owner = f.primary.reference.owner;
  const repositoryId = f.primary.links?.branches?.[0]?.repository;
  const marker = f.marker.kind === "present" ? f.marker.marker.createdFor : undefined;
  if (repositoryId === undefined || marker?.kind !== "errand") throw new Error("Expected the exact Errand");
  await f.exec("git", ["update-ref", "refs/remotes/origin/main", "refs/heads/main"]);
  const target = await deriveLocalReviewTarget({ cwd: f.cwd, exec: f.exec, baseRef: "main", repositoryId });
  const lineage = { kind: "head-bound" as const, vehicleKind: "errand", vehicleIdentity: marker.claimId, headSha: f.cut };
  const prior = ReviewOutcomeSchema.parse(localOutcome({ target, logicalPass, lineage,
    vehicle: { kind: "errand", identity: f.slug, claimId: marker.claimId },
  }));
  const outcomes = createReviewOutcomePort(f.store, owner);
  return { owner, repositoryId, target, prior, outcomes, lineage, cwd: f.cwd, exec: f.exec, store: f.store };
}

async function addPromotionStop(f: Awaited<ReturnType<typeof openedFixture>>, review: Awaited<ReturnType<typeof promotionReview>>) {
  await f.exec("git", ["remote", "add", "origin", f.cwd]);
  const result = await repairCli(f, ["review", "stop", "-", "--json"], { stdin: JSON.stringify({
    schemaVersion: 1, action: "offer", terms: { fixes: [], withdrawals: [] },
  }) });
  const offer = result.result as { payload?: { offerReference?: string } };
  expect(offer.payload?.offerReference).toBeDefined();
  const stopped = await repairCli(f, ["review", "stop", "-", "--json"], { stdin: JSON.stringify({
    schemaVersion: 1, action: "accept", offerReference: offer.payload?.offerReference,
    judgment: { mode: "owner-accepted", reason: "The work is small enough.", covers: "The code pass." },
  }) });
  expect(stopped).toMatchObject({ result: { state: "owner-accepted" } });
  expect(await readLatestReviewStartingPoint({ ...review, includeAcceptedStop: true }))
    .toMatchObject({ startingPoint: { headSha: f.cut } });
}

it.each(["clean", "accepted stop", "held pass", "spent ceiling", "pending", "role-write interruption"] as const)(
  "ends an Errand's %s review at the promoted unit's unchanged head", async state => {
    const f = await openedFixture("reviewed-errand"), name = "promoted-review";
    const review = await promotionReview(f, 1);
    const decisions = createReviewDecisionPort(f.store, review.owner);
    let launch;
    if (state === "accepted stop") await addPromotionStop(f, review);
    else if (state === "pending") {
      const requestId = reviewOutcomeLaunchRequestId(review.prior);
      if (requestId === null) throw new Error("Expected an admitted request");
      launch = await createReviewLaunch(f.store, review.owner, { schemaVersion: 1, id: randomUUID(),
        repositoryId: review.repositoryId, recordedAt: review.prior.endedAt,
        binding: { kind: "errand", headSha: f.cut },
        codeRead: { kind: "local", requestId, baseTipSha: review.target.diffBaseSha,
          logicalPass: 1, retryGeneration: 0, orderedRead: null },
      }, []);
      expect(await readReviewClosure(review)).toMatchObject({ blockers: [expect.objectContaining({ kind: "code-read-pending" })] });
    } else {
      await review.outcomes.create(review.prior);
      launch = await seedLocalReviewLaunch(f.store, review.owner, review.prior);
      expect(await readLatestReviewStartingPoint(review)).toMatchObject({ startingPoint: { headSha: f.cut } });
    }
    if (state === "spent ceiling") {
      for (let logicalPass = 2; logicalPass <= 8; logicalPass += 1) {
        const result = ReviewOutcomeSchema.parse(localOutcome({ target: review.target, logicalPass, lineage: review.lineage,
          vehicle: { kind: "errand", identity: f.slug, claimId: review.lineage.vehicleIdentity },
        }));
        await review.outcomes.create(result);
        await seedLocalReviewLaunch(f.store, review.owner, result);
      }
      const { family } = createReviewCompositionContext({ ...review, workItem: review.owner, projectId: async () => review.repositoryId });
      expect(await family.ports.inFlight.nativeFacts?.readLaunchedPassProgress?.()).toMatchObject({
        completedPasses: 8, completePasses: 8, next: 9,
      });
    }
    const oldGrant = state === "spent ceiling" ? await decisions.create({
      schemaVersion: 1, lane: "standard", basis: null,
      subject: { lineage: review.lineage, headSha: f.cut, subjectDigest: review.target.targetId },
      choice: { kind: "extra-pass", passCount: 8, precondition: { kind: "ceiling", targetBinding: { kind: "call-target" } } },
      decidedBy: "test-user", decidedAt: new Date().toISOString(),
    }) : undefined;
    if (state === "pending") {
      const context = createReviewCompositionContext({ ...review, workItem: review.owner, projectId: async () => review.repositoryId });
      const reservations = new HostedRequestOwnerIndex(context.publisher);
      expect(await reservations.reserve({ repositoryId: review.repositoryId, workItem: review.owner, lineage: review.lineage,
        request: { schemaVersion: 1, target: { repository: "owner/repo", headSha: f.cut, pullRequest: 42 },
          provider: "codex-pr", coverage: "complete" },
        logicalPass: 2, completedPassesAtAdmission: 0, oldAdmissionAbsent: async () => false,
        oldPassCompleted: async () => false })).toBe("reserved");
      expect(await reservations.listForOwner(review.repositoryId, review.owner)).toEqual([
        expect.objectContaining({ logicalPass: 2, phase: "reserved" }),
      ]);
    }
    if (state === "held pass") {
      await decisions.create({ schemaVersion: 1, lane: "standard", basis: null,
        subject: { lineage: { ...review.lineage, vehicleIdentity: f.uid }, headSha: f.cut, subjectDigest: null },
        choice: { kind: "held-additional-pass", owner: review.owner, repositoryId: review.repositoryId,
          vehicle: "errand", generation: 1, completedPasses: 1, basis: { kind: "producer", producerId: review.prior.attemptId } },
        decidedBy: "test-user", decidedAt: new Date().toISOString() });
      expect(await readReviewClosure(review)).toMatchObject({ blockers: [expect.objectContaining({ kind: "additional-pass-owed" })] });
    }

    const args = promoteArgs(f.slug, name);
    if (state === "clean") {
      expect(await repairCli(f, [...args, "--withdraw-fixes", "[]"])).toMatchObject({
        result: { outcome: "refused", outstandingFixes: [], recommendedPromptText: expect.stringContaining("Omit both fix flags") },
      });
    }
    if (state === "role-write interruption") {
      const dir = join(f.cwd, ".git", "refs", "heads", "feat");
      const lock = join(dir, `${name}.lock`);
      await mkdir(dir, { recursive: true });
      await writeFile(lock, "External ref lock\n");
      expect(await repairCli(f, args)).toMatchObject({ result: { outcome: "error" } });
      expect(success(await f.store.read({ reference: f.primary.reference })).reference.kind).toBe("work-item/meta");
      await rm(lock);
    }
    expect(await repairCli(f, args)).toMatchObject({ result: { outcome: "applied" } });
    const meta = success(await f.store.read({ reference: f.primary.reference }));
    const owner = meta.reference.owner;
    expect(meta.reference).toMatchObject({ kind: "work-item/meta", owner: { uid: f.uid, name } });
    expect((await f.exec("git", ["rev-parse", "HEAD"])).stdout.trim()).toBe(f.cut);
    const promoted = { ...review, owner };
    const { family } = createReviewCompositionContext({ ...promoted, workItem: owner, projectId: async () => review.repositoryId });
    if (family.mode !== "stored") throw new Error("Expected a store-backed review");
    expect(await readLatestReviewStartingPoint({ ...promoted, includeAcceptedStop: true }))
      .toEqual({ kind: "read", startingPoint: null });
    expect(await readReviewClosure(promoted)).toEqual({ blockers: [], retired: [] });
    expect(await family.ports.inFlight.nativeFacts?.readLaunchedPassProgress?.()).toBeUndefined();
    expect(allocateFreshReviewPass(await family.ports.inFlight.readReviewPassClaims())).toEqual({ logicalPass: 1, retryGeneration: 0 });
    if (oldGrant !== undefined && typeof oldGrant.reference.key === "string") {
      expect(await family.ports.decisions.read(oldGrant.reference.key)).toBeNull();
      expect(await decisions.read(oldGrant.reference.key)).toMatchObject({ value: oldGrant.value });
    }
    if (launch !== undefined) {
      expect(await readReviewLaunch(f.store, owner, launch.value.id)).toMatchObject({ value: launch.value });
    }
    if (state === "pending") {
      const readiness = async () => deriveReviewReadinessBinding({
        singletonFacts: await readSingletonReadinessFacts(f.store, owner), inFlight: [],
        subjectOwner: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: f.uid },
      });
      const before = await readiness();
      await review.outcomes.create(review.prior);
      await recordLocalResultConfirmation(f.store, owner, review.prior, review.prior.endedAt);
      expect(await review.outcomes.read(review.prior.attemptId)).toMatchObject({ value: { attemptId: review.prior.attemptId, outcome: "clean", target: review.target } });
      expect(await readiness()).toEqual(before);
      expect(await readLatestReviewStartingPoint(promoted)).toEqual({ kind: "read", startingPoint: null });
      expect(await readReviewClosure(promoted)).toEqual({ blockers: [], retired: [] });
    }
  }, timeLimit("derived147790ms"));
