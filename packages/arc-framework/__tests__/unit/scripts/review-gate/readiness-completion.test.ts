/** completion notes are owed only where a stored singleton's landing differs from its plan, at both readiness callers */
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { canonicalDigest, canonicalize } from "../../../../src/lib/kernel/index.js";
import { RecordVersionSchema, recordReferences, type OwnerIdentity } from "../../../../src/lib/store/identity.js";
import { createProjectIdentityReader } from "../../../../src/lib/store/project-identity.js";
import { createReviewLaunch } from "../../../../src/lib/store/kinds/review/launch/access.js";
import type { ReviewFixRoundApproval } from "../../../../src/lib/store/kinds/review/launch/schema.js";
import type { ReviewLaunchCriterion } from "../../../../src/lib/store/kinds/review/launch/criteria.js";
import { createReviewDecisionPort } from "../../../../src/lib/store/kinds/review/decision/access.js";
import { ReviewDecisionSchema } from "../../../../src/lib/store/kinds/review/decision/schema.js";
import { SingletonPublicationBoundarySchema } from "../../../../src/lib/store/kinds/review/integration-boundary/singleton.js";
import { IntegrationBoundaryLocusV2Schema } from "../../../../src/scripts/review-gate/policy/integration-boundary-locus-v2.js";
import { evaluateReviewReadiness, ReviewReadinessRequestSchema, type ReviewReadinessFs } from "../../../../src/scripts/review-gate/readiness.js";
import { createIntegrationMergeDependencies } from "../../../../src/scripts/integration/merge-composition.js";
import { again, approvedUnit, noNewApproval, target as mergeTarget } from "../../../helpers/approved-merge.js";
import { createIntegrationCheckpointDependencies } from "../../../../src/scripts/integration/checkpoint-composition.js";
import { ReviewLaunchBasisSchema } from "../../../../src/scripts/review-gate/core/review-launch-basis.js";
import { bindReviewFixRound } from "../../../../src/scripts/review-gate/core/review-fix-round.js";
import { createReviewTarget } from "../../../../src/scripts/review-gate/core/gate-contract-v2.js";
import { carryFixRound, requireUnlaunchedAnswers } from "../../../../src/scripts/review-gate/runtime/review-launch-fix-round.js";
import { readQualifyingLandingFixes } from "../../../../src/scripts/review-gate/readiness-completion.js";
import { readSingletonPublicationReadiness } from "../../../../src/scripts/review-gate/runtime/readiness-binding.js";
import { recordPut } from "../../../../src/lib/store/lifecycle-write.js";
import { createReviewHarness } from "../../../helpers/store/review-harness.js";
import { lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";
import { scriptGitExec } from "../../../helpers/git-exec-fake.js";
import { boundaryV2Fixture } from "../../../fixtures/review-boundary.js";

const projectId = "123e4567-e89b-42d3-a456-426614174099";
const head = "a".repeat(40), base = "b".repeat(40), root = resolve("/tree"), branch = "topic/opaque";
const fs: ReviewReadinessFs = {
  stat: async path => {
    if (path !== root) throw new Error("Projected lifecycle state must not be inspected");
    return { isFile: () => false, isDirectory: () => true };
  },
  readFile: async () => { throw new Error("Projected lifecycle state must not be read"); },
  readdir: async () => { throw new Error("Projected lifecycle state must not be listed"); },
};
const request = ReviewReadinessRequestSchema.parse({ schemaVersion: 1, treeRoot: root,
  target: { repository: "owner/repo", pullRequest: 42, headSha: head },
  pullRequest: { repository: "owner/repo", number: 42, state: "open", headBranch: branch, headSha: head },
  vehicle: { kind: "work-unit", slug: "example", archiveCadence: "manual" } });

type Mark = Pick<ReviewLaunchCriterion, "state" | "deviation">;
type Answer = { fixId: string; shippedOutcomeChanged: boolean; addsDeferral: boolean };
const asPlanned: Mark = { state: "[x]", deviation: null };

function generation(owner: OwnerIdentity) {
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a design-unit generation");
  return { name: owner.name, uid: owner.uid };
}

function criteria(marks: readonly Mark[]): ReviewLaunchCriterion[] {
  return marks.map((mark, index) => ({ ...mark, locus: `Success Criteria > ${index + 1}`, headingPath: ["Success Criteria"],
    ordinal: index + 1, digest: canonicalDigest({ criterion: index + 1 }), evidence: `test:criterion-${index + 1}` }));
}

function singletonBoundary(owner: OwnerIdentity, locus: "review-pending" | "publication-claimed", readinessBinding: string | null) {
  const { name, uid } = generation(owner);
  const common = { schemaVersion: 3, mode: "integration-boundary", workUnit: name, ownerUid: uid, headSha: head };
  return SingletonPublicationBoundarySchema.parse(locus === "review-pending"
    ? { ...common, locus, readinessBinding: null, reservation: null,
        nextAction: { kind: "continue-review", command: `arc review pre-publication ${name}`, interactionText: "Continue review." } }
    : { ...common, locus, readinessBinding, reservation: null,
        nextAction: { kind: "continue-publication", command: `git push -u origin ${branch}`, interactionText: "Continue integration." } });
}

async function fixture(options: { boundary?: "singleton" | "delivery" | "none"; content?: string } = {}) {
  const h = createReviewHarness(), cwd = await mkdtemp(join(tmpdir(), "arc-readiness-completion-"));
  onTestFinished(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"), "archive.cadence: manual\n");
  await h.seedProject(projectId);
  const primary = await h.seedMeta("example", { state: "Integrating", currentWorkflow: "integrate-work-unit", branch: null },
    { kind: "active" }, { branches: [{ repository: projectId, ref: branch, linkedAs: "adopted", excluded: [] }] });
  if (options.content !== undefined) lifecycleSuccess(await h.store.write({ ...recordPut(primary, {
    content: `${primary.content}${options.content}` }), provenance: { verb: "seed-lifecycle", lifecycleAction: "edit" } }));
  const owner = primary.reference.owner;
  const boundary = recordReferences["review/integration-boundary"](owner);
  const writeBoundary = async (locus: "review-pending" | "publication-claimed") => {
    const [current, readiness] = await Promise.all([h.store.read({ reference: boundary }),
      readSingletonPublicationReadiness({ store: h.store, workItem: owner, repositoryId: projectId,
        inFlight: { readOperationSnapshot: async () => ({ status: "complete", records: [] }) } })]);
    if (readiness.status !== "complete") throw new Error(readiness.condition);
    lifecycleSuccess(await h.store.write({ action: "put", reference: boundary,
      expected: current.status === "ok" ? current.result.version : null,
      content: canonicalize(singletonBoundary(owner, locus, locus === "review-pending" ? null : readiness.digest)),
      provenance: { verb: "write-submission-boundary", lifecycleAction: "edit" } }));
  };
  if ((options.boundary ?? "singleton") === "singleton") await writeBoundary("publication-claimed");
  if (options.boundary === "delivery") {
    await h.seedBoundary(owner, IntegrationBoundaryLocusV2Schema.parse(boundaryV2Fixture("delivery-status-required")));
  }
  const fsView = { readFile: (path: string) => readFile(path, "utf8"), readdir: (path: string) => readdir(path, { withFileTypes: true }) };
  const lifecycleStorage = { readSnapshot: async () => ({ version: "whole-state-v1", fs: fsView, metaVersion: () => null }) };
  let clock = Date.parse("2026-12-20T12:00:00Z");
  const launch = async (marks: readonly Mark[], answers?: readonly Answer[], id = randomUUID(),
    approval?: ReviewFixRoundApproval) => {
    const { name, uid } = generation(owner);
    const version = RecordVersionSchema.parse("fixture-review-artifact");
    clock += 60_000;
    return createReviewLaunch(h.store, owner, { schemaVersion: 1, id, repositoryId: projectId,
      recordedAt: new Date(clock).toISOString(), binding: { kind: "singleton", singleton: { workUnit: name, uid, headSha: head } },
      artifacts: { design: [{ part: "spec", version }], taskList: version }, criteria: criteria(marks),
      ...(answers === undefined ? {} : { postPublicationFixes: [...answers] }),
      ...(approval === undefined ? {} : { fixRoundApproval: approval }) }, []);
  };
  const stop = async (answers: readonly Answer[], pass = 1, unaskedFixes?: readonly string[]) => {
    clock += 60_000;
    const pair = { headSha: head, diffBaseSha: base };
    return createReviewDecisionPort(h.store, owner).create(ReviewDecisionSchema.parse({ schemaVersion: 1,
      subject: { lineage: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: "example", headSha: head },
        headSha: head, subjectDigest: null },
      lane: "standard", decidedBy: "test-user", decidedAt: new Date(clock).toISOString(), basis: { passCount: 1 },
      choice: { kind: "accepted-stop", pair, covers: "The fixes' reads.", reason: "Accept the remaining review risk.",
        postPublicationFixes: [...answers], offer: { ...(unaskedFixes === undefined
          ? { fixes: [{ kind: "criteria", pass, findingIds: answers.map(({ fixId }) => fixId) }] } : { fixes: [], unaskedFixes: [...unaskedFixes] }),
          withdrawals: [], repositoryId: projectId, owner, vehicle: "singleton", branch, baseRef: "main", baseTipSha: base, pair,
          passCount: 1 } } }));
  };
  // each read composes fresh bindings over the stored records, as a resumed session does
  const read = async () => {
    const review = await evaluateReviewReadiness(request, { fs, store: h.store, projectId: createProjectIdentityReader(h.store) });
    const checkpoint = await createIntegrationCheckpointDependencies({ cwd, exec: scriptGitExec([]).exec, store: h.store,
      workItem: owner, lifecycleStorage }).readLifecycle("example");
    return { review: review.diagnostics, checkpoint: checkpoint.artifactFacts };
  };
  const readTwice = async () => {
    const first = await read();
    expect(await read()).toEqual(first);
    return first;
  };
  const compose = async () => {
    const current = lifecycleSuccess(await h.store.read({ reference: primary.reference }));
    lifecycleSuccess(await h.store.write({ ...recordPut(current, { content: `${current.content}\n## Completion Notes\n\nComposed.\n` }),
      provenance: { verb: "save", lifecycleAction: "edit" } }));
  };
  return { ...h, cwd, owner, primary, lifecycleStorage, launch, stop, writeBoundary, read, readTwice, compose };
}

function owed(message: string | RegExp) {
  const fact = expect.objectContaining({ code: "missing-completion-notes",
    message: typeof message === "string" ? expect.stringContaining(message) : expect.stringMatching(message) });
  return { review: [fact], checkpoint: [fact] };
}

it("owes no completion notes for a walk met as planned, on resume too", async () => {
  const h = await fixture();
  await h.launch([asPlanned, asPlanned]);
  expect(await h.readTwice()).toEqual({ review: [], checkpoint: [] });
});

it.each([
  ["a named deviation", { state: "[x]", deviation: "Met through an alternate preservation." }],
  ["a supersession or a deferral", { state: "[~]", deviation: "Deferred to a follow-up unit." }],
] as const)("owes completion notes for a walk naming %s, naming its criterion, on resume too", async (_case, mark) => {
  const h = await fixture();
  await h.launch([asPlanned, mark]);
  expect(await h.readTwice()).toEqual(owed("criteria marks record a deviation, a supersession or a deferral at Success Criteria > 2."
    + " Compose the Completion Notes."));
  await h.compose();
  expect(await h.readTwice()).toEqual({ review: [], checkpoint: [] });
});

it("reads the marks of the last of two launches at one head", async () => {
  const h = await fixture();
  await h.launch([{ state: "[x]", deviation: "Met another way." }], undefined, "20000000-0000-4000-8000-000000000001");
  await h.launch([asPlanned], undefined, "10000000-0000-4000-8000-000000000001");
  expect(await h.readTwice()).toEqual({ review: [], checkpoint: [] });
  await h.launch([{ state: "[~]", deviation: "Superseded by an amendment." }]);
  expect(await h.readTwice()).toEqual(owed("at Success Criteria > 1."));
});

const alignment = "Run the alignment check, refresh the Release Notes Entry and the pull request's description, then compose the"
  + " Completion Notes.";

it("owes completion notes, naming the fix, for a fix after publication with every criterion met as planned", async () => {
  const h = await fixture();
  expect(h.primary.fields).toMatchObject({ state: "Integrating" });
  expect(h.primary.placement).toEqual({ kind: "active" });
  await h.launch([asPlanned, asPlanned], [{ fixId: "F1", shippedOutcomeChanged: true, addsDeferral: false },
    { fixId: "F2", shippedOutcomeChanged: false, addsDeferral: false }]);
  const expected = owed("Fixes made after publication change a shipped outcome or add a deferral: F1 changes a shipped outcome. "
    + alignment);
  const read = await h.readTwice();
  expect(read).toEqual(expected);
  expect(read.checkpoint[0]?.message).not.toContain("F2");
});

it("owes no completion notes for fixes after publication that change no shipped outcome and add no deferral", async () => {
  const h = await fixture();
  await h.launch([asPlanned], [{ fixId: "F1", shippedOutcomeChanged: false, addsDeferral: false }]);
  expect(await h.readTwice()).toEqual({ review: [], checkpoint: [] });
});

it("keeps an earlier launch's positive answer after a later clean launch", async () => {
  const h = await fixture();
  await h.launch([asPlanned], [{ fixId: "F1", shippedOutcomeChanged: false, addsDeferral: true }]);
  await h.launch([asPlanned]);
  expect(await h.readTwice()).toEqual(owed(`F1 adds a deferral. ${alignment}`));
});

it.each([true, false])("keeps separate criteria approvals with the same finding label and resolves their exact retries (legacy: %s)",
  async legacy => {
    const h = await fixture();
    const findingId = "coverage:F1";
    const first = { fixId: findingId, shippedOutcomeChanged: true, addsDeferral: false };
    const second = { fixId: findingId, shippedOutcomeChanged: false, addsDeferral: true };
    const approval = (pass: number) => ({ criteria: { pass, findingIds: [findingId] } });
    const round = (pass: number) => bindReviewFixRound({ owner: h.owner, repositoryId: projectId, ...approval(pass), answers: [first] });
    const prior = await h.launch([asPlanned], [first], randomUUID(), legacy ? undefined : approval(1));
    const input = { store: h.store, cwd: h.cwd, exec: scriptGitExec([]).exec, projectId: async () => projectId };
    const basis = ReviewLaunchBasisSchema.parse({ kind: "singleton", owner: h.owner, branch, artifacts: {
      design: [{ part: "spec", version: h.primary.version }], taskList: h.primary.version,
    } });
    const target = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set",
      baseRef: "main", repositoryId: projectId, headSha: head, headTree: head, diffBaseSha: base, diffBaseTree: base });
    const carry = (pass: number, at = target) => carryFixRound({ schemaVersion: 1, purpose: "follow-up", marks: [],
      fixRound: round(pass) }, input, basis, at);
    expect((await carry(1)).recorded?.value.id).toBe(prior.value.id);
    expect((await carry(2)).recorded?.value.id).toBe(legacy ? prior.value.id : undefined);
    const later = { ...target, headSha: "d".repeat(40) };
    await expect(carry(1, later)).rejects.toThrow("The fix round has ended");
    const stop = () => requireUnlaunchedAnswers(h.store, h.owner, [first], round(2));
    if (legacy) {
      await expect(carry(2, later)).rejects.toThrow("The fix round has ended");
      await expect(stop()).rejects.toThrow("The fix round has ended");
      return;
    }
    expect((await carry(2, later)).request.postPublicationFixes).toEqual([first]);
    await expect(stop()).resolves.toBeUndefined();
    await expect(requireUnlaunchedAnswers(h.store, h.owner, [first], round(1))).rejects.toThrow("The fix round has ended");
    await h.launch([asPlanned], [second], randomUUID(), approval(2));
    const fixes = await readQualifyingLandingFixes({ store: h.store, owner: h.owner, repositoryId: projectId });
    expect(fixes).toEqual([first, second]);
    expect(await h.readTwice()).toEqual(owed(`${findingId} changes a shipped outcome; ${findingId} adds a deferral.`));
  });

it("lists a fix no finding asked for once where a code round's launch and a later stop both hold its answers", async () => {
  const h = await fixture();
  const found = { fixId: "pass-1-F1", shippedOutcomeChanged: true, addsDeferral: false }, unasked = { ...found, fixId: "longer-limit" };
  await h.launch([asPlanned], [found, unasked], randomUUID(), { codeDispositionSetId: canonicalDigest({ set: 1 }) });
  await h.stop([unasked], 1, [unasked.fixId]);
  expect(await readQualifyingLandingFixes({ store: h.store, owner: h.owner, repositoryId: projectId })).toEqual([found, unasked]);
});

it.each([
  ["a refresh of readiness without a withdrawal", ["publication-claimed"]],
  ["a withdrawal and a republication", ["review-pending", "publication-claimed"]],
] as const)("keeps an answer recorded under the first publication across %s", async (_case, loci) => {
  const h = await fixture();
  await h.launch([asPlanned], [{ fixId: "F1", shippedOutcomeChanged: true, addsDeferral: true }]);
  for (const locus of loci) await h.writeBoundary(locus);
  await h.launch([asPlanned]);
  expect(await h.readTwice()).toEqual(owed(`F1 changes a shipped outcome and adds a deferral. ${alignment}`));
});

it("owes completion notes for a fix given with a stop that leaves no launch, from every stop and not the newest alone", async () => {
  const h = await fixture();
  await h.launch([asPlanned]);
  await h.stop([{ fixId: "F1", shippedOutcomeChanged: false, addsDeferral: true }]);
  await h.stop([{ fixId: "F2", shippedOutcomeChanged: false, addsDeferral: false }]);
  expect(await h.readTwice()).toEqual(owed(`Fixes made after publication change a shipped outcome or add a deferral: F1 adds a deferral. ${alignment}`));
});

it("keeps the answers from a stop and a launch for separate criteria approvals of the same finding label", async () => {
  const h = await fixture();
  const fixId = "coverage:F1";
  const first = { fixId, shippedOutcomeChanged: true, addsDeferral: false };
  const second = { fixId, shippedOutcomeChanged: false, addsDeferral: true };
  await h.stop([first], 1);
  await h.stop([second], 2);
  await h.launch([asPlanned], [second], randomUUID(), { criteria: { pass: 2, findingIds: [fixId] } });
  const fixes = await readQualifyingLandingFixes({ store: h.store, owner: h.owner, repositoryId: projectId });
  expect(fixes).toEqual([second, first]);
});

it.each(["composed", "launched"] as const)("owes completion notes where no launch records the criteria marks, and none once they are %s",
  async remedy => {
    const h = await fixture();
    expect(await h.readTwice()).toEqual(owed("No launch records the criteria marks, so the landing is not shown to match its plan."
      + " Compose the Completion Notes."));
    if (remedy === "composed") await h.compose();
    else await h.launch([asPlanned]);
    expect(await h.readTwice()).toEqual({ review: [], checkpoint: [] });
  });

it.each(["delivery", "none"] as const)("keeps today's rule for a unit with a %s boundary, whatever its launches record", async boundary => {
  const h = await fixture({ boundary });
  await h.launch([asPlanned]);
  const fact = { code: "missing-completion-notes", path: expect.any(String), message: "Completion Notes are required." };
  expect(await h.readTwice()).toEqual({ review: [fact], checkpoint: [fact] });
});

it.each([
  ["integration boundary", "review/integration-boundary"],
  ["review launches", "review/launch"],
  ["accepted stops", "review/decision"],
] as const)("refuses with its remedy where the %s cannot be read, and owes nothing once they read again", async (label, kind) => {
  const h = await fixture();
  await h.launch([asPlanned]);
  const { exec } = scriptGitExec([
    { match: ["rev-parse", "--abbrev-ref", "HEAD"], responses: [{ stdout: mergeTarget.headRef, stderr: "" }] },
    { match: ["rev-parse", "HEAD"], responses: [{ stdout: mergeTarget.headSha, stderr: "" }] },
  ]);
  const { dependencies, host, merge } = approvedUnit();
  const checkpoint = dependencies.readCheckpoint;
  dependencies.readCheckpoint = async (...args) => {
    const saved = await checkpoint(...args);
    return saved === null ? null : { ...saved, lifecycleVersion: h.primary.version };
  };
  dependencies.readStatus = createIntegrationMergeDependencies({ cwd: h.cwd, exec, workUnit: "example", store: h.store,
    workItem: h.owner, lifecycleStorage: h.lifecycleStorage,
    changeRequestPort: { resolveRepository: async () => mergeTarget.repository,
      readHeadRef: async () => ({ local: null, remote: mergeTarget.headSha }), searchByHeadSha: async () => [],
      isAncestor: async () => false,
      listByHead: async () => [{ number: mergeTarget.pullRequest, url: "https://example.test/owner/repo/pull/42",
        state: "OPEN", baseRefName: mergeTarget.baseRef, headRefName: mergeTarget.headRef, headRefOid: mergeTarget.headSha }] } }).readStatus;
  await expect(dependencies.readStatus("example")).resolves.toMatchObject({ lifecycleComplete: true, lifecycleVersion: h.primary.version });
  const { list, read } = h.store;
  const remedy = { text: "Fetch the review records, then retry." };
  if (kind === "review/integration-boundary") h.store.read = async input => input.reference.kind !== kind ? read.call(h.store, input)
    : { status: "refused", refusal: { code: "namespace-corrupt", class: "terminal", namespace: "review",
      condition: "The review namespace is unreadable.", remedy } };
  else h.store.list = async input => input.kind !== kind ? list.call(h.store, input)
    : { status: "ok", result: { status: "unreadable", condition: "The review listing is unreadable.", remedy } };
  const message = `Whether Completion Notes are owed is undecided: the ${label} could not be read.`;
  const refused = expect.objectContaining({ code: kind === "review/integration-boundary" ? "unreadable-artifact" : "malformed-artifact",
    path: `${kind}:example`, message: expect.stringMatching(new RegExp(`^${message} .+ ${remedy.text}$`, "u")) });
  expect(await h.readTwice()).toEqual({ review: [refused], checkpoint: [refused] });
  await expect(merge()).resolves.toMatchObject({ state: "blocked", nextAction: "retry", reason: "operation-failed",
    detail: expect.stringContaining(message), remedy: { argv: again }, approvalAskedAgain: noNewApproval });
  expect(host).toMatchObject({ locked: true, lifts: 0, merges: 0 });
  h.store.list = list;
  h.store.read = read;
  expect(await h.readTwice()).toEqual({ review: [], checkpoint: [] });
  await expect(merge()).resolves.toMatchObject({ state: "merged", approvalAskedAgain: noNewApproval });
});

it.each([
  ["a malformed Release Notes Entry beside no Completion Notes", "\n## Release Notes Entry\n\nNo categories.\n", "malformed-release-notes"],
  ["empty Completion Notes", "\n## Completion Notes\n\n[none]\n", "malformed-completion-notes"],
] as const)("still refuses %s on a landing met as planned", async (_case, content, code) => {
  const h = await fixture({ content });
  await h.launch([asPlanned]);
  const fact = expect.objectContaining({ code });
  expect(await h.readTwice()).toEqual({ review: [fact], checkpoint: [fact] });
});

it("refuses with its remedy where the boundary names another generation, and owes nothing once it is restored", async () => {
  const h = await fixture();
  await h.launch([asPlanned]);
  const { read } = h.store;
  h.store.read = async input => {
    const result = await read.call(h.store, input);
    if (input.reference.kind !== "review/integration-boundary" || result.status !== "ok") return result;
    const content = JSON.stringify({ ...JSON.parse(result.result.content), ownerUid: "00000000-0000-4000-8000-000000000000" });
    return { ...result, result: { ...result.result, content } };
  };
  const refused = expect.objectContaining({ code: "malformed-artifact", path: "review/integration-boundary:example",
    message: "Whether Completion Notes are owed is undecided: the integration boundary could not be read. The publication boundary"
      + " names a different design-unit generation. Select the named design unit's exact generation and restore its boundary,"
      + " then retry." });
  expect(await h.readTwice()).toEqual({ review: [refused], checkpoint: [refused] });
  h.store.read = read;
  expect(await h.readTwice()).toEqual({ review: [], checkpoint: [] });
});

it("gives the checkpoint each fix that changes the landing, by ID, whether or not the section exists", async () => {
  const h = await fixture();
  await h.launch([asPlanned], [{ fixId: "fix-outcome", shippedOutcomeChanged: true, addsDeferral: false },
    { fixId: "fix-quiet", shippedOutcomeChanged: false, addsDeferral: false }]);
  await h.stop([{ fixId: "fix-deferral", shippedOutcomeChanged: false, addsDeferral: true }]);
  const lifecycleStorage = { readSnapshot: async () => ({ version: "whole-state-v1",
    fs: { readFile: (path: string) => readFile(path, "utf8"), readdir: (path: string) => readdir(path, { withFileTypes: true }) },
    metaVersion: () => null }) };
  const readFixes = () => createIntegrationCheckpointDependencies({ cwd: h.cwd, exec: scriptGitExec([]).exec, store: h.store,
    workItem: h.owner, lifecycleStorage }).readLandingFixes?.();
  const fixes = [{ fixId: "fix-outcome", shippedOutcomeChanged: true, addsDeferral: false },
    { fixId: "fix-deferral", shippedOutcomeChanged: false, addsDeferral: true }];
  expect(await readFixes()).toEqual(fixes);
  await h.compose();
  expect(await readFixes()).toEqual(fixes);
});
