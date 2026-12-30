/** Already-landed native integration repairs durable traceability through the ordinary handler. */
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { expect, it, onTestFinished, type TestContext, vi } from "vitest";
import { handleIntegrationMerge } from "../../src/handlers/integration.js";
import { IntegrationMergeResultSchema } from "../../src/scripts/integration/merge.js";
import { integrationCheckpointLocation, persistIntegrationCheckpointComposition,
  type IntegrationCheckpointCompositionInput } from "../../src/scripts/integration/checkpoint-store.js";
import { CanonicalSettlementPlanSchema, composeCanonicalSettlementPlan } from "../../src/scripts/integration/settlement-plan.js";
import { frontlineSettlementCheckpoint } from "../fixtures/stored-frontline/checkpoints.js";
import { SlugSchema, canonicalDigest } from "../../src/lib/kernel/index.js";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import type { Store } from "../../src/lib/store/index.js";
import { RecordReferenceSchema, sameOwner } from "../../src/lib/store/identity.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import { writeFakeProgram } from "../helpers/fake-program.js";
import { lackingEndedHistory } from "../helpers/store/ended-history.js";
import { makeTempRoot, trackTestDirs } from "../helpers/temp-repo.js";
import { selectStore } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-ports.js";
import { IN_REPO_STORE_OVERRIDE } from "../../src/lib/store/selection.js";
import { runInProcessAt } from "../helpers/handler.js";
import { timeLimit } from "../helpers/time-limit.js";
import { seedPrivateDeliveryPlan } from "../helpers/store/private-delivery-plan.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { RepositoryDeliveryPlanStore } from "../../src/lib/delivery/local-stores.js";
import { DeliveryPlanV1Codec } from "../../src/lib/delivery/plan.js";

const basePath = process.env.PATH ?? "";
const baseCwd = process.cwd();
const refEnv = { [IN_REPO_STORE_OVERRIDE]: "" };

/** Place a record that carries no work-item binding in that work item's folder, as no checkpoint writes one. */
async function placeUnbound(cwd: string, uid: string, composition: IntegrationCheckpointCompositionInput): Promise<string> {
  const root = join(cwd, "unbound-checkpoint"), handle = await persistIntegrationCheckpointComposition(
    { kind: "workspace", root, workUnit: composition.workUnit }, composition);
  const file = `${handle.slice(handle.lastIndexOf(":") + 1)}.json`;
  const folder = join(cwd, ".arc", "user", "test-user", ".internal", "integration-checkpoints", uid);
  await mkdir(folder, { recursive: true });
  await rename(join(root, ".internal", "integration-checkpoints", file), join(folder, basename(file)));
  return handle;
}

interface LandingOptions {
  archived?: boolean;
  binding?: boolean | "workspace";
  checkpointWorktree?: "primary" | "linked";
  settlementPlan?: IntegrationCheckpointCompositionInput["settlementPlan"];
  env?: Readonly<Record<string, string>>;
}

function landed(context: TestContext, {
  archived = false, binding = true, checkpointWorktree = "primary",
  settlementPlan = composeCanonicalSettlementPlan([]), env = refEnv,
}: LandingOptions = {}) {
  const { signal } = context;
  const trackDir = trackTestDirs(context);
  let cleanup: (() => Promise<void>) | undefined;
  context.onTestFinished(() => cleanup?.());
  return runInProcessAt(baseCwd, async () => {
    const h = await createReviewRepositoryHarness();
    cleanup = h.cleanup;
    const { cwd, exec } = h.native;
    const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
    const projectId = "123e4567-e89b-42d3-a456-426614174099", branch = "topic/opaque";
    await h.reference.seedProject(projectId);
    await git("config", "arc.identity", "test-user");
    await git("switch", "-c", branch);
    await writeFile(join(cwd, "feature.ts"), "export const value = 1;\n");
    await git("add", "feature.ts");
    await git("commit", "-m", "Implement the feature");
    const head = await git("rev-parse", "HEAD");
    await git("push", "origin", branch);
    await git("switch", "main");
    await git("merge", "--no-ff", branch, "-m", "Land the feature");
    const mergeCommit = await git("rev-parse", "HEAD");
    await git("push", "origin", "main");
    const checkpointCwd = checkpointWorktree === "linked" ? join(cwd, "linked") : cwd;
    if (checkpointWorktree === "linked") await git("worktree", "add", checkpointCwd, branch);
    else await git("switch", branch);
    await git("remote", "set-url", "origin", "git@github.com:owner/repo.git");
    await git("config", `url.${h.origin}.insteadOf`, "git@github.com:owner/repo.git");
    const links = { branches: [{ repository: projectId, ref: branch, linkedAs: "adopted" as const, excluded: [] }],
      changeRequest: { repository: projectId, number: 42 } };
    const meta = await h.reference.seedMeta("example", archived ? { state: "Shipped", branch: null, currentWorkflow: null }
      : { state: "Integrating", branch: null, currentWorkflow: "integrate-work-unit" },
    archived ? { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } : { kind: "active" }, links);
    const uid = meta.reference.owner.type === "work-item" ? meta.reference.owner.uid : undefined;
    if (uid === undefined) throw new Error("Expected native work-item UID");
    const composition: IntegrationCheckpointCompositionInput = {
      workUnit: "example", approvedHead: head, lifecycleVersion: meta.version,
      ...(binding === true ? { nativeOwnership: { projectId, workItemUid: uid } } : {}),
      target: { repository: "owner/repo", pullRequest: 42, baseRef: "main", headRef: branch, headSha: head },
      settlementPlan, mergeMethod: { schemaVersion: 1, mode: "review-merge-method-resolve",
        repository: "owner/repo", stackPosition: "non-delivery", state: "validated", nextAction: "use-method",
        method: "merge", allowedMethods: ["merge"], policyFingerprint: canonicalDigest({ policy: 1 }) },
    };
    const checkpointStore = binding === "workspace" ? selectStore(createDefaultStorePorts({ checkoutRoot: cwd, exec }), env) : h.reference.store;
    const checkpoint = binding !== false ? await persistIntegrationCheckpointComposition(await integrationCheckpointLocation({ cwd: checkpointCwd,
      identity: SlugSchema.parse("test-user"), workUnit: "example", store: checkpointStore, exec }), composition)
      : await placeUnbound(cwd, uid, composition);
    if (checkpointWorktree === "linked") await git("worktree", "remove", "--force", checkpointCwd);
    const bin = trackDir(await makeTempRoot("arc-landing-host-bin-"));
    const host = (identity: string | null, confirmedHead = head) => {
      const candidate = { number: 42, url: "https://github.com/owner/repo/pull/42", state: "MERGED",
        baseRefName: "main", headRefName: branch, headRefOid: head };
      const confirmation = { number: 42, merged: true, merge_commit_sha: identity,
        base: { ref: "main" }, head: { ref: branch, sha: confirmedHead } };
      const body = ['case "$1:$2" in',
        `pr:list) printf '%s\\n' '${JSON.stringify([candidate])}' ;;`,
        `api:repos/owner/repo/pulls/42) printf '%s\\n' '${JSON.stringify(confirmation)}' ;;`,
        '*) echo "unexpected host invocation: $*" >&2; exit 1 ;;', "esac", ""].join("\n");
      return runInProcessAt(cwd, () => writeFakeProgram(bin, "gh", { runtime: "shell", basePath, body }), { signal, env });
    };
    const run = async (PATH: string, store: Store = checkpointStore, readProjectId = h.reference.projectId,
      bindOwner = binding !== "workspace", name = "example") => {
      let output = "";
      const exits: number[] = [];
      await runInProcessAt(cwd, () => handleIntegrationMerge(name, { checkpoint }, undefined, {
        resolveRoot: () => cwd, write: value => { output += value; }, setExitCode: value => exits.push(value),
      }, { store, projectId: readProjectId, ...(bindOwner ? { workItem: meta.reference.owner } : {}) }),
      { signal, env: { ...env, PATH } });
      expect(exits, output).toEqual([]);
      return IntegrationMergeResultSchema.parse(JSON.parse(output));
    };
    return { h, projectId, head, mergeCommit, links, meta, checkpoint, host, run, uid,
      git: (...args: string[]) => runInProcessAt(cwd, () => git(...args), { signal, env }) };
  }, { signal, env });
}

it("records the landing link for a host-merged checkpoint with saved frontline actions", async (context) => {
  const plan = CanonicalSettlementPlanSchema.parse(frontlineSettlementCheckpoint.expected.settlementPlan);
  const { h, mergeCommit, meta, links, projectId, host, run } = await landed(context, { settlementPlan: plan });
  const path = await host(mergeCommit);
  expect(await run(path)).toMatchObject({ state: "merged",
    payload: { providerMergeId: mergeCommit, landingLink: { state: "written" } } });
  expect(lifecycleSuccess(await h.reference.store.read({ reference: meta.reference })).links).toEqual({ ...links,
    landingCommit: { repository: projectId, sha: mergeCommit } });
}, timeLimit("derived43790ms"));

it("reports a completed landing without a link writer on exact checkpoint replay", async (context) => {
  const env = { [IN_REPO_STORE_OVERRIDE]: "1" };
  const { head, mergeCommit, host, run } = await landed(context, { archived: true, binding: "workspace", env });
  const path = await host(mergeCommit);
  expect(await run(path)).toMatchObject({ state: "merged", nextAction: "complete",
    payload: { approvedHead: head, target: { pullRequest: 42, headSha: head }, landingLink: { state: "not-applicable" } } });
}, timeLimit("derived43790ms"));

it("retains a landed merge through missing host identity and a failed link write, then saves the host commit on retry", async (context) => {
  const { h, git, projectId, head, mergeCommit, links, meta, checkpoint, host, run } = await landed(context);
  let path = await host(null);
  expect(await run(path)).toMatchObject({ state: "merged", payload: { landingLink: { state: "not-written",
    remedy: { argv: ["arc", "integrate", "merge", "example", "--checkpoint", checkpoint] } } } });
  expect(lifecycleSuccess(await h.reference.store.read({ reference: meta.reference }))).toEqual(meta);
  path = await host(mergeCommit);
  const write = h.reference.store.write.bind(h.reference.store);
  h.reference.store.write = async input => input.action === "put" && input.links?.landingCommit !== undefined
    ? { status: "refused", refusal: { code: "version-conflict", class: "recoverable", records: [meta.reference],
        condition: "Metadata moved before its link write.", remedy: { text: "Reread metadata and retry." } } }
    : write(input);
  expect(await run(path)).toMatchObject({ state: "merged", payload: { providerMergeId: mergeCommit,
    landingLink: { state: "not-written", detail: expect.stringContaining("Metadata moved") } } });
  h.reference.store.write = write;
  expect(await run(path)).toMatchObject({ state: "merged", payload: { providerMergeId: mergeCommit, landingLink: { state: "written" } } });
  expect(lifecycleSuccess(await h.reference.store.read({ reference: meta.reference })).links).toEqual({ ...links,
    landingCommit: { repository: projectId, sha: mergeCommit } });
  expect(await git("rev-parse", "HEAD")).toBe(head);
  expect(await git("diff", "--cached", "--name-only")).toBe("");
  expect(await git("rev-parse", "origin/main")).toBe(mergeCommit);
}, timeLimit("derived43790ms"));

it("repairs a landed merge from primary after removing the linked worktree where it was checkpointed", async (context) => {
  const { host, mergeCommit, run } = await landed(context, { checkpointWorktree: "linked" });
  const path = await host(mergeCommit);
  // the default cadence archives the landed unit next, at the request the host reported
  expect(await run(path)).toMatchObject({ workUnit: "example", state: "merged", nextAction: "archive",
    payload: { providerMergeId: mergeCommit, landingLink: { state: "written" }, closeout: { state: "closed-out" } },
    continuation: { argv: ["arc", "archive", "example", "--pr-url", "https://github.com/owner/repo/pull/42"] } });
}, timeLimit("derived43790ms"));

it("reports why exact confirmation named no merge commit for a landed merge's link, and saves it once confirmed", async (context) => {
  const { h, mergeCommit, meta, host, run } = await landed(context);
  let path = await host(mergeCommit, "f".repeat(40));
  expect(await run(path)).toMatchObject({ state: "merged", payload: { providerMergeId: null, landingLink: { state: "not-written",
    detail: "The change-request head moved before exact merge confirmation." } } });
  expect(lifecycleSuccess(await h.reference.store.read({ reference: meta.reference }))).toEqual(meta);
  path = await host(mergeCommit);
  expect(await run(path)).toMatchObject({ state: "merged", payload: { providerMergeId: mergeCommit, landingLink: { state: "written" } } });
}, timeLimit("derived43790ms"));

it("links an archived work unit's landing after pulling the history this clone lacks", async (context) => {
  const { h, projectId, mergeCommit, links, meta, host, run } = await landed(context, { archived: true });
  const path = await host(mergeCommit);
  expect(await run(path, lackingEndedHistory(h.reference.store, meta.reference.owner))).toMatchObject({ state: "merged",
    payload: { providerMergeId: mergeCommit, landingLink: { state: "written" } } });
  expect(lifecycleSuccess(await h.reference.store.read({ reference: meta.reference })).links).toEqual({ ...links,
    landingCommit: { repository: projectId, sha: mergeCommit } });
}, timeLimit("derived43790ms"));

it("writes the retained completed generation after its slug is reused, including missing-history retry", async (context) => {
  const { h, projectId, mergeCommit, links, meta, host, run } = await landed(context, { archived: true });
  const newer = await h.reference.seedMeta("example", { state: "Integrating", branch: null, currentWorkflow: "integrate-work-unit" },
    { kind: "active" }, links);
  expect(sameOwner(newer.reference.owner, meta.reference.owner)).toBe(false);
  const { cwd, exec } = h.native;
  const plan = await seedPrivateDeliveryPlan(cwd, exec, "example");
  const plans = new RepositoryDeliveryPlanStore(new RepositoryGitCommonStatePublisher(exec, cwd), DeliveryPlanV1Codec);
  const before = await plans.readCurrent(plan.planId);
  const enumerate = vi.spyOn(RepositoryDeliveryPlanStore.prototype, "enumerateCurrent");
  const remove = vi.spyOn(RepositoryDeliveryPlanStore.prototype, "removeCurrent");
  onTestFinished(() => { enumerate.mockRestore(); remove.mockRestore(); });
  const path = await host(mergeCommit);
  expect(await run(path, lackingEndedHistory(h.reference.store, meta.reference.owner), h.reference.projectId, false)).toMatchObject({
    workUnit: "example", state: "merged", nextAction: "complete",
    payload: { landingLink: { state: "written" } } });
  expect(lifecycleSuccess(await h.reference.store.read({ reference: meta.reference })).links).toEqual({ ...links,
    landingCommit: { repository: projectId, sha: mergeCommit } });
  expect(lifecycleSuccess(await h.reference.store.read({ reference: newer.reference }))).toEqual(newer);
  expect(await plans.readCurrent(plan.planId)).toEqual(before);
  expect(enumerate).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
}, timeLimit("derived43790ms"));

it("refuses an unrelated work unit's checkpoint even when its PR has landed", async (context) => {
  const { h, projectId, mergeCommit, meta, host, run } = await landed(context, { archived: true });
  const beta = await h.reference.seedMeta("beta", { state: "Integrating", branch: null, currentWorkflow: "integrate-work-unit" },
    { kind: "active" }, { changeRequest: { repository: projectId, number: 43 } });
  const path = await host(mergeCommit);
  expect(await run(path, h.reference.store, h.reference.projectId, false, "beta")).toMatchObject({
    workUnit: "beta", state: "blocked", reason: "operation-failed",
    detail: expect.stringContaining("generation differs from the checkpoint"),
    remedy: { argv: ["arc", "integrate", "checkpoint", "beta"] },
  });
  expect(lifecycleSuccess(await h.reference.store.read({ reference: meta.reference }))).toEqual(meta);
  expect(lifecycleSuccess(await h.reference.store.read({ reference: beta.reference }))).toEqual(beta);
  expect(await run(path, h.reference.store, h.reference.projectId, false)).toMatchObject({
    workUnit: "example", state: "merged", nextAction: "complete", payload: { landingLink: { state: "written" } },
  });
}, timeLimit("derived43790ms"));

it("refuses a landed checkpoint whose recorded work-unit name was changed", async (context) => {
  const { h, checkpoint, mergeCommit, meta, host, run, uid } = await landed(context, { archived: true });
  const beta = await h.reference.seedMeta("beta", { branch: null }, { kind: "active" });
  const file = join(h.native.cwd, ".arc", "user", "test-user", ".internal", "integration-checkpoints", uid,
    `${checkpoint.slice(checkpoint.lastIndexOf(":") + 1)}.json`);
  const original = await readFile(file, "utf8");
  await writeFile(file, original.replace('"workUnit":"example"', '"workUnit":"beta"'));
  const path = await host(mergeCommit);
  expect(await run(path, h.reference.store, h.reference.projectId, false, "beta")).toMatchObject({
    workUnit: "beta", state: "blocked", reason: "operation-failed",
    detail: expect.stringContaining("does not match its handle"),
    remedy: { argv: ["arc", "integrate", "checkpoint", "beta"] },
  });
  expect(lifecycleSuccess(await h.reference.store.read({ reference: meta.reference }))).toEqual(meta);
  expect(lifecycleSuccess(await h.reference.store.read({ reference: beta.reference }))).toEqual(beta);
  await writeFile(file, original);
  expect(await run(path)).toMatchObject({ workUnit: "example", state: "merged", nextAction: "complete",
    payload: { landingLink: { state: "written" } } });
}, timeLimit("derived43790ms"));

it.for(["missing", "project"] as const)(
  "preserves the landed host result without a link for %s checkpoint ownership",
  { timeout: timeLimit("derived43790ms") },
  async (fault, context) => {
    const { h, meta, host, mergeCommit, run } = await landed(context, { binding: fault !== "missing" });
    const path = await host(mergeCommit);
    const projectId = fault === "project" ? async () => "123e4567-e89b-42d3-a456-426614174088" : h.reference.projectId;
    expect(await run(path, h.reference.store, projectId)).toMatchObject({
      state: "merged", payload: { landingLink: { state: "not-written", detail: expect.stringMatching(/project|binding/iu) } },
    });
    expect(lifecycleSuccess(await h.reference.store.read({ reference: meta.reference }))).toEqual(meta);
  },
);

it("cleans up unbound checkpoint staging with the clone", async (context) => {
  const { signal } = context;
  const trackDir = trackTestDirs(context);
  const root = trackDir(await runInProcessAt(baseCwd, () => makeTempRoot("arc-checkpoint-cleanup-"), { signal }));
  const env = { ...refEnv, [process.platform === "win32" ? "TEMP" : "TMPDIR"]: root };

  const { h } = await landed(context, { binding: false, env });
  await runInProcessAt(baseCwd, h.cleanup, { signal, env });
  expect(await readdir(root)).not.toContain("unbound-checkpoint");
}, timeLimit("derived43790ms"));

it("retains the original UID after its work unit is renamed", async (context) => {
  const { h, projectId, mergeCommit, meta, host, run } = await landed(context, { archived: true });
  const reference = RecordReferenceSchema.parse({ ...meta.reference, owner: { ...meta.reference.owner, name: "renamed" } });
  lifecycleSuccess(await h.reference.store.write({ ...recordPut(meta, { content: meta.content.replaceAll("example", "renamed") }),
    reference, provenance: { verb: "rename", lifecycleAction: "rename" } }));
  const path = await host(mergeCommit);
  expect(await run(path, h.reference.store, h.reference.projectId, false, "renamed")).toMatchObject({
    workUnit: "renamed", state: "merged", nextAction: "complete",
    payload: { landingLink: { state: "written" } } });
  expect(lifecycleSuccess(await h.reference.store.read({ reference })).links?.landingCommit)
    .toEqual({ repository: projectId, sha: mergeCommit });
}, timeLimit("derived43790ms"));

it("replays a renamed completed work unit when a live work unit holds the same name", async (context) => {
  const { h, projectId, mergeCommit, meta, host, run } = await landed(context, { archived: true });
  const reference = RecordReferenceSchema.parse({ ...meta.reference, owner: { ...meta.reference.owner, name: "beta" } });
  lifecycleSuccess(await h.reference.store.write({ ...recordPut(meta, { content: meta.content.replaceAll("example", "beta") }),
    reference, provenance: { verb: "rename", lifecycleAction: "rename" } }));
  const live = await h.reference.seedMeta("beta", { branch: null }, { kind: "active" });
  expect(lifecycleSuccess(await h.reference.store.lookup({ kind: "slug", slug: SlugSchema.parse("beta") })).reference)
    .toEqual(live.reference);
  const path = await host(mergeCommit);
  expect(await run(path, h.reference.store, h.reference.projectId, false, "beta")).toMatchObject({
    workUnit: "beta", state: "merged", nextAction: "complete", payload: { landingLink: { state: "written" } },
  });
  expect(lifecycleSuccess(await h.reference.store.read({ reference })).links?.landingCommit)
    .toEqual({ repository: projectId, sha: mergeCommit });
  expect(lifecycleSuccess(await h.reference.store.read({ reference: live.reference }))).toEqual(live);
}, timeLimit("derived43790ms"));
