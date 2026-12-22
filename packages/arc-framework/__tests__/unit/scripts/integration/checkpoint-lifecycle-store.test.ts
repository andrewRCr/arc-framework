/** Integration lifecycle reads derive current authority from stored metadata. */
import { handleIntegrationCheckpoint } from "../../../../src/handlers/integration.js";
import { checkpointIntegration } from "../../../../src/scripts/integration/checkpoint.js";
import { checkpointDependencies } from "../../../helpers/integration-checkpoint.js";
import { StoreRefusalSchema } from "../../../../src/lib/store/refusal.js";
import { storeRepairCases } from "../../../fixtures/store-repair-remedies.js";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { createIntegrationCheckpointDependencies } from "../../../../src/scripts/integration/checkpoint-composition.js";
import { readStoredLifecycleSummary } from "../../../../src/scripts/integration/lifecycle-record.js";
import { createReviewHarness } from "../../../helpers/store/review-harness.js";
import { lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";
import { makeMetaFixture } from "../../../helpers/meta-fixture.js";
import { createIntegrationMergeDependencies } from "../../../../src/scripts/integration/merge-composition.js";
import { integrationCheckpointLocation, readIntegrationCheckpointComposition } from "../../../../src/scripts/integration/checkpoint-store.js";
import { composeCanonicalSettlementPlan } from "../../../../src/scripts/integration/settlement-plan.js";
import { ArchiveQuarterSchema, SlugSchema, canonicalDigest } from "../../../../src/lib/kernel/index.js";
import { isExcludedProjectionPath } from "../../../../src/lib/store/projection/discovery-exclusions.js";
import { RecordReferenceSchema, recordReferences } from "../../../../src/lib/store/identity.js";
import { scriptGitExec } from "../../../helpers/git-exec-fake.js";
import { candidateFixture } from "../../../helpers/store/tracked-write-fixture.js";
import { TransientIdentityRecordSchema } from "../../../../src/lib/errand/identity-record.js";
import { recordPut } from "../../../../src/lib/store/lifecycle-write.js";

async function fixture() {
  const h = createReviewHarness(), cwd = await mkdtemp(join(tmpdir(), "arc-native-lifecycle-"));
  onTestFinished(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, ".arc/active"), { recursive: true });
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"), "archive.cadence: manual\n");
  await writeFile(join(cwd, ".arc/active/meta-example.md"), makeMetaFixture("example", { state: "Active" }));
  const fs = { readFile: (path: string) => readFile(path, "utf8"), readdir: (path: string) => readdir(path, { withFileTypes: true }) };
  const primary = await h.seedMeta("example", { state: "Integrating", currentWorkflow: "integrate-work-unit" });
  lifecycleSuccess(await h.store.write({ ...recordPut(primary, { content: `${primary.content}\n## Completion Notes\n\nDelivered the feature.\n` }),
    provenance: { verb: "seed-lifecycle", lifecycleAction: "edit" } }));
  return { ...h, cwd, fs, primary };
}

async function readSummary(h: Awaited<ReturnType<typeof fixture>>, workUnit = "example") {
  return (await readStoredLifecycleSummary({ cwd: "/project", store: h.store, workUnit, archiveCadence: "manual", storageVersion: "whole-state-v1" })).summary;
}

it("uses stored position and artifact facts while retaining the whole lifecycle snapshot version", async () => {
  const h = await fixture();
  expect(await readSummary(h)).toMatchObject({
    storageVersion: "whole-state-v1", state: "integrating", position: { phase: "Integrating", location: "active" },
    artifactFacts: [], complete: true,
  });
});

it("takes an Integrating or an already archived work unit to merge under the default cadence, and only the first under manual", async () => {
  const h = await fixture();
  const complete = async (archiveCadence: "manual" | "with-integration") => (await readStoredLifecycleSummary({ cwd: "/project",
    store: h.store, workUnit: "example", archiveCadence, storageVersion: "whole-state-v1" })).summary.complete;
  expect([await complete("with-integration"), await complete("manual")]).toEqual([true, true]);
  const current = lifecycleSuccess(await h.store.read({ reference: h.primary.reference }));
  lifecycleSuccess(await h.store.write({ ...recordPut(current, { content: `${makeMetaFixture("example", { state: "Shipped",
    currentWorkflow: null })}\n## Completion Notes\n\nDelivered the feature.\n`,
  placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }),
  provenance: { verb: "archive", lifecycleAction: "archive" } }));
  expect([await complete("with-integration"), await complete("manual")]).toEqual([true, false]);
});

it.each(["not-found", "record-malformed"] as const)("represents a stored %s refusal and recovers after repair", async code => {
  const h = await fixture(), lookup = h.store.lookup.bind(h.store);
  h.store.lookup = async () => ({ status: "refused", refusal: code === "not-found"
    ? { code, class: "recoverable", lookup: { kind: "slug", slug: h.primary.reference.owner.name },
        condition: "Metadata is absent.", remedy: { text: "Restore the record." } }
    : { code, class: "recoverable", reference: h.primary.reference, rule: "meta.shape",
        condition: "Metadata is malformed.", remedy: { text: "Repair the record." } } });
  const summary = await readSummary(h);
  expect(summary).toMatchObject({ state: "nonexistent", position: null, complete: false });
  expect(summary.artifactFacts).toEqual(code === "not-found" ? [] : [expect.objectContaining({
    code: "malformed-artifact", message: expect.stringContaining("Metadata is malformed."),
  })]);
  h.store.lookup = lookup;
  expect(await readSummary(h)).toHaveProperty("complete", true);
});

async function compositionFixture() {
  const h = await fixture(), head = "a".repeat(40);
  const exec = scriptGitExec([
    { match: ["rev-parse", "--abbrev-ref", "HEAD"], responses: [{ stdout: "topic/opaque\n", stderr: "" }] },
    { match: ["rev-parse", "HEAD"], responses: [{ stdout: head, stderr: "" }] },
    { match: ["config", "--null", "--get", "arc.identity"], responses: [{ stdout: "test-user\0", stderr: "" }] },
  ]).exec;
  const lifecycleStorage = { readSnapshot: async () => ({ version: "whole-state-v1", fs: h.fs,
    metaVersion: () => "stale-projection-version" }) };
  const options = { cwd: h.cwd, exec, store: h.store, workItem: h.primary.reference.owner, lifecycleStorage };
  return { ...h, head, options };
}

async function createCheckpoint(h: Awaited<ReturnType<typeof compositionFixture>>): Promise<string> {
  await h.seedProject("123e4567-e89b-42d3-a456-426614174099");
  await h.seedCandidate(h.primary.reference.owner, candidateFixture());
  const dependencies = createIntegrationCheckpointDependencies(h.options);
  const lifecycle = await dependencies.readLifecycle("example");
  expect(lifecycle).toMatchObject({ complete: true, storageVersion: "whole-state-v1" });
  const result = await dependencies.createHandle({ workUnit: "example", approvedHead: h.head,
    candidateTailDiff: { fromRevision: h.head, throughRevision: h.head, reference: `${h.head}..${h.head}` },
    requirementSummary: { conclusion: "satisfied", requirements: [] },
    statusSummary: { lifecycle, changeRequest: { repository: "owner/repo", pullRequest: 42,
      baseRef: "main", headRef: "topic/opaque", headSha: h.head, state: "open" }, requiredChecks: "green" },
    settlementPlan: composeCanonicalSettlementPlan([]), mergeMethod: { schemaVersion: 1,
      mode: "review-merge-method-resolve", repository: "owner/repo", stackPosition: "non-delivery", state: "validated",
      nextAction: "use-method", method: "merge", allowedMethods: ["merge"], policyFingerprint: canonicalDigest({ policy: 1 }) } });
  if (result.status !== "created") throw new Error("Expected the checkpoint handle");
  return result.handle;
}

function primaryUid(h: Awaited<ReturnType<typeof compositionFixture>>): string {
  const owner = h.primary.reference.owner;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected the primary's work-item UID");
  return owner.uid;
}

it("persists the exact stored meta version the checkpoint observed", async () => {
  const h = await compositionFixture(), handle = await createCheckpoint(h);
  const location = await integrationCheckpointLocation({ cwd: h.cwd, identity: SlugSchema.parse("test-user"),
    workUnit: "example", store: h.store, exec: h.options.exec });
  const saved = await readIntegrationCheckpointComposition(location, handle);
  expect(saved?.nativeOwnership).toEqual({ projectId: "123e4567-e89b-42d3-a456-426614174099", workItemUid: primaryUid(h) });
  expect(saved?.lifecycleVersion).toBe(lifecycleSuccess(await h.store.read({ reference: h.primary.reference })).version);
});

it("keeps the checkpoint record in its work item's machine-local folder, outside the store and the projection", async () => {
  const h = await compositionFixture(), handle = await createCheckpoint(h);
  const key = `.internal/integration-checkpoints/${primaryUid(h)}/${handle.slice(handle.lastIndexOf(":") + 1)}.json`;
  const path = `.arc/user/test-user/${key}`;
  expect(JSON.parse(await readFile(join(h.cwd, path), "utf8"))).toMatchObject({ workUnit: "example",
    nativeOwnership: { workItemUid: primaryUid(h) } });
  expect(isExcludedProjectionPath(path)).toBe(true);
  const reference = RecordReferenceSchema.parse({ kind: "personal/document", key, owner: { type: "person", name: "test-user" } });
  expect(await h.store.write({ action: "put", reference, expected: null, content: "{}\n",
    provenance: { verb: "integrate-checkpoint", lifecycleAction: "edit" } })).toMatchObject({ status: "refused" });
});

it("finds and admits a renamed work unit's checkpoint at its unchanged head", async () => {
  const h = await compositionFixture(), handle = await createCheckpoint(h);
  const candidate = lifecycleSuccess(await h.store.read({ reference: recordReferences["review/candidate"](h.primary.reference.owner) }));
  lifecycleSuccess(await h.store.write({ action: "remove", reference: candidate.reference, expected: candidate.version,
    provenance: { verb: "review-candidate-withdraw", lifecycleAction: "remove" } }));
  const current = lifecycleSuccess(await h.store.read({ reference: h.primary.reference }));
  const reference = RecordReferenceSchema.parse({ ...current.reference, owner: { ...current.reference.owner, name: "renamed" } });
  lifecycleSuccess(await h.store.write({ ...recordPut(current, { content: current.content.replaceAll("example", "renamed") }),
    reference, provenance: { verb: "rename", lifecycleAction: "rename" } }));
  const dependencies = createIntegrationMergeDependencies({ ...h.options, workItem: reference.owner, workUnit: "renamed" });
  const record = await dependencies.readCheckpoint("renamed", handle);
  expect(record).toMatchObject({ workUnit: "example", approvedHead: h.head, nativeOwnership: { workItemUid: primaryUid(h) } });
  if (record === null) throw new Error("Expected the renamed work unit's checkpoint");
  await expect(dependencies.validateCheckpointOwnership?.(record, false)).resolves.toBeUndefined();
});

it("merge observes the current stored meta version and lifecycle rather than the projection", async () => {
  const h = await compositionFixture();
  const dependencies = createIntegrationMergeDependencies({ ...h.options, workUnit: "example", changeRequestPort: {
    resolveRepository: async () => "owner/repo", readHeadRef: async () => ({ local: null, remote: h.head }),
    listByHead: async () => [{ number: 42, url: "https://github.com/owner/repo/pull/42", state: "OPEN",
      baseRefName: "main", headRefName: "topic/opaque", headRefOid: h.head }], searchByHeadSha: async () => [],
    isAncestor: async () => false,
  } });
  expect(await dependencies.readStatus("example")).toMatchObject({ actualHead: h.head, lifecycleComplete: true,
    lifecycleVersion: lifecycleSuccess(await h.store.read({ reference: h.primary.reference })).version });
});

it("reports an Errand slug as malformed work-unit authority", async () => {
  const h = await fixture();
  const errand = TransientIdentityRecordSchema.parse({ version: 3, kind: "errand", purpose: "errand", slug: "repair",
    claimId: "1".repeat(32), intent: "Repair an issue", owner: "test-user", origin: "description", originEntry: null,
    branch: "chore/repair", state: "open", savedHead: null, changeRequest: null,
    createdAt: "2026-10-19T12:00:00Z", updatedAt: "2026-10-19T12:00:00Z" });
  if (errand.kind !== "errand") throw new Error("Expected an Errand");
  await h.seedErrand(errand);
  expect(await readSummary(h, "repair")).toMatchObject({
    complete: false, artifactFacts: [{ code: "malformed-artifact", message: expect.stringContaining("resolves to an Errand") }],
  });
});

it("retains other store refusals with their repair instructions and succeeds after repair", async () => {
  const h = await fixture(), lookup = h.store.lookup.bind(h.store);
  h.store.lookup = async () => ({ status: "refused", refusal: { code: "namespace-corrupt", class: "terminal",
    namespace: "project-state", condition: "Metadata namespace is corrupt.", remedy: { text: "Repair the namespace, then retry." } } });
  await expect(readSummary(h))
    .rejects.toThrow("Metadata namespace is corrupt. Repair the namespace, then retry.");
  h.store.lookup = lookup;
  expect(await readSummary(h)).toHaveProperty("complete", true);
});

it.each(["namespace-corrupt", "record-malformed"] as const)("preserves supplied repair argv in a lifecycle %s result", async code => {
  const h = await compositionFixture(), read = h.store.read.bind(h.store);
  const remedy = { text: "Fetch metadata and retry.", argv: ["git", "fetch", "origin", "refs/arc/meta/exact"] };
  h.store.read = async input => input.reference.kind !== "work-item/meta" ? read(input) : ({ status: "refused", refusal: code === "namespace-corrupt"
    ? { code, class: "terminal", namespace: "project-state", condition: "Metadata objects are unavailable.", remedy }
    : { code, class: "recoverable", reference: h.primary.reference, rule: "meta.shape",
        condition: "Metadata objects are unavailable.", remedy } });
  const dependencies = createIntegrationCheckpointDependencies(h.options);
  if (code === "namespace-corrupt") await expect(dependencies.readLifecycle("example"))
    .rejects.toThrow("git fetch origin refs/arc/meta/exact");
  else expect(await dependencies.readLifecycle("example")).toMatchObject({ complete: false,
    artifactFacts: [{ code: "malformed-artifact", message: expect.stringContaining("git fetch origin refs/arc/meta/exact") }] });
  h.store.read = read;
  expect(await dependencies.readLifecycle("example")).toHaveProperty("complete", true);
});

it("reports an unpositioned stored meta as an artifact fact and resumes after repair", async () => {
  const h = await fixture();
  const selected = lifecycleSuccess(await h.store.read({ reference: h.primary.reference }));
  const raw = [...h.store.state.records.values()].find(record => record.reference.kind === "work-item/meta");
  if (raw === undefined) throw new Error("Expected the stored meta");
  const original = raw.content;
  raw.content = original.replace("`Integrating`", "[none]");
  expect(await readSummary(h)).toMatchObject({
    complete: false, artifactFacts: [expect.objectContaining({ code: "malformed-artifact", message: expect.stringMatching(/state|placement/iu) })],
  });
  raw.content = selected.content;
  expect(await readSummary(h)).toHaveProperty("complete", true);
});


it.each(["version", "list", "unreadable", "diagnostics"] as const)(
  "retains native default snapshot %s repair commands in the public checkpoint result", async fault => {
    const h = await compositionFixture();
    const production = createIntegrationCheckpointDependencies({ ...h.options, lifecycleStorage: undefined });
    const dependencies = checkpointDependencies(), drift = await dependencies.readDrift("example");
    if (drift.verdict !== "reconcile") throw new Error("Expected the fixture’s observed reconcile drift");
    dependencies.readDrift = async () => ({ ...drift, verdict: "clean", state: "local-ahead", behind: 0,
      movement: "disjoint", overlap: { status: "available", substantivePaths: [], regenerablePaths: [] }, register: null });
    dependencies.readLifecycle = production.readLifecycle;
    const version = h.store.version.bind(h.store), list = h.store.list.bind(h.store), before = await version();
    const repair = storeRepairCases[0]!, remedy = repair.remedy;
    const refusal = StoreRefusalSchema.parse({ code: "namespace-corrupt", class: "terminal", namespace: "work-item",
      condition: "Lifecycle objects are unavailable.", remedy });
    if (fault === "version") h.store.version = async () => ({ status: "refused", refusal });
    else h.store.list = async () => fault === "list" ? { status: "refused", refusal } : { status: "ok", result:
      fault === "unreadable" ? { status: "unreadable", condition: refusal.condition, remedy } : {
        status: "complete", records: [], missed: true, diagnostics: storeRepairCases.map(({ remedy: item }, i) => ({
          kind: "unreadable", key: `entry-${i}`, condition: `Entry ${i} is unavailable.`, remedy: item })) } };
    let output = "", exitCode = 0;
    await handleIntegrationCheckpoint("example", {}, undefined, { resolveRoot: () => h.cwd,
      checkpoint: (_root, workUnit) => checkpointIntegration({ schemaVersion: 1, workUnit }, dependencies),
      write: text => { output += text; }, setExitCode: code => { exitCode = code; } });
    const result = JSON.parse(output) as { state: string; detail: string };
    expect(exitCode).toBe(1);
    expect(result).toMatchObject({ state: "blocked", nextAction: "stop", reason: "composition-unavailable" });
    if (result.state !== "blocked") throw new Error("Expected checkpoint refusal");
    for (const { remedy: item, command } of fault === "diagnostics" ? storeRepairCases : [repair]) {
      expect(result.detail).toContain(item.text); expect(result.detail).toContain(command);
    }
    expect(await version()).toEqual(before);
    h.store.version = version; h.store.list = list;
    expect(await checkpointIntegration({ schemaVersion: 1, workUnit: "example" }, dependencies)).toMatchObject({ state: "ready" });
  });
