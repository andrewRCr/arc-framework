import { launchSizing } from "../helpers/review-protocol.js";
import { reviewDecisionKey } from "../../src/lib/store/kinds/review/decision/key.js";
import { ReviewStopEnvelopeSchema } from "../../src/scripts/review-gate/core/review-stop-command-schema.js";
import { expect, it, onTestFinished } from "vitest";
import { readReviewCopyInDiff } from "../../src/scripts/review-gate/runtime/review-launch-earlier-code.js";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import type { Store } from "../../src/lib/store/contract.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { responsePolicyRequestFixture } from "../fixtures/review-response-policy.js";
import { handleReviewChunkingResolve, handleReviewResolve } from "../../src/handlers/review.js";
import { handleReviewLaunch } from "../../src/handlers/review-launch.js";
import { handleReviewStop } from "../../src/handlers/review-stop.js";
import { handleReviewAdversarialRecord } from "../../src/handlers/review-adversarial.js";
import { writeMetaDesign } from "../../src/lib/store/kinds/meta/writers.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { createReviewLaunch, listReviewLaunches, readReviewLaunch } from "../../src/lib/store/kinds/review/launch/access.js";
import { readLatestReviewStartingPoint } from "../../src/lib/store/kinds/review/launch/starting-point.js";
import { RecordedReviewLaunchEnvelopeSchema as ReviewLaunchEnvelopeSchema, ReviewLaunchRequestSchema } from "../../src/scripts/review-gate/core/review-launch-command-schema.js";
import { ReviewAdversarialRecordEnvelopeSchema } from "../../src/scripts/review-gate/core/adversarial-record-schema.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import type { ReviewLaunchMark } from "../../src/lib/store/kinds/review/launch/criteria.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { createHostedHandleFixture } from "../fixtures/hosted-review.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { ReviewChunkingResolveEnvelopeSchema } from "../../src/scripts/review-gate/core/review-command-envelope.js";
import { recordHostedRequestAdmission, recordHostedRequestConclusion } from "../../src/scripts/review-gate/lane-progress.js";
import { prepareReviewLaunch, recordReviewLaunch } from "../../src/scripts/review-gate/runtime/review-launch-command.js";
import { readFixHeadMarks } from "../../src/scripts/review-gate/runtime/review-launch-marks.js";
import { reviewLaunchRequestId, reviewOutcomeLaunchRequestId } from "../../src/lib/store/kinds/review/launch/request-id.js";
import { TransientIdentityRecordSchema } from "../../src/lib/errand/identity-record.js";
import { createReviewOutcomePort } from "../../src/lib/store/kinds/review/outcome/access.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { hostedOutcome, localOutcome } from "../fixtures/review-outcome.js";
import { resolveWorkUnitSpecExportPath } from "../../src/lib/layout/index.js";
import { recordLocalResultConfirmation } from "../../src/lib/store/kinds/review/launch/local-confirmation.js";
import { timeLimit } from "../helpers/time-limit.js";

const project = "123e4567-e89b-42d3-a456-426614174099";
const branch = "topic/linked";
const criteria = "## Success Criteria\n\n- [x] The change has an exact reviewed head.\n";
const marks: ReviewLaunchMark[] = [{ locus: "Success Criteria > 1", state: "[x]", evidence: "source:example", deviation: null }];

async function launchCheckout(options: { layered?: boolean; criteria?: string; archived?: boolean } = {}) {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd, exec } = h.native;
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const base = await git("rev-parse", "HEAD");
  await git("update-ref", "refs/remotes/origin/main", base);
  await git("switch", "-c", branch);
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n");
  await git("add", ".gitignore");
  await git("commit", "-m", "Implement example");
  await h.reference.seedProject(project);
  const design = options.layered ? ["spec-example-prd.md", "spec-example-rfc.md"] : ["spec-example.md"];
  const meta = await h.reference.seedMeta("example", { branch: null, design: options.layered ? [] : design,
    taskList: "tasks-example.md", ...(options.archived ? { state: "Shipped", currentWorkflow: null } : {}) },
  options.archived ? { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } : { kind: "active" }, {
    branches: [{ repository: project, ref: branch, linkedAs: "adopted", excluded: [] }],
  });
  const { owner } = meta.reference;
  const spec = await h.reference.seed(options.layered
    ? recordReferences["work-item/companion"](owner, "spec-prd") : recordReferences["work-item/spec"](owner), "# Design\n");
  const rfc = options.layered
    ? await h.reference.seed(recordReferences["work-item/companion"](owner, "spec-rfc"), "# Design RFC\n") : null;
  if (options.layered) lifecycleSuccess(await h.reference.store.write({
    action: "put", reference: meta.reference, expected: meta.version, content: writeMetaDesign(meta.content, design),
    placement: { kind: "active" }, links: meta.links, provenance: { verb: "save", lifecycleAction: "edit" },
  }));
  const taskList = await h.reference.seed(recordReferences["work-item/task-list"](owner),
    `# Task List\n\n- **Design:** ${design.join(", ")}\n\n${options.criteria ?? criteria}`);
  async function size(scopeMode?: "whole-target" | "chunked") {
    const headSha = await git("rev-parse", "HEAD");
    const output: string[] = [];
    const target = { kind: "change-set", baseRef: "main", diffBaseSha: base, headSha };
    await handleReviewChunkingResolve("-", {
      resolveRoot: () => cwd,
      readText: async () => JSON.stringify({ schemaVersion: 1, forLaunch: true,
        target, ...(scopeMode === undefined ? {} : { scopeSelection: { mode: scopeMode, target } }) }),
      write: value => output.push(value), setExitCode: () => {},
    }, undefined, { store: h.reference.store });
    return JSON.parse(output.join("")) as unknown;
  }
  async function launch(sizing: unknown, purpose = "criteria-walk", suppliedMarks = marks, postPublicationFixes?: unknown,
    criteriaFixesOf?: number, options: { criteriaFixWitness?: unknown; criteriaReaderUnavailable?: true; previousSizing?: unknown;
      localCodeReaderUnavailable?: true; codeSource?: "codex-pr"; store?: Store } = {}) {
    const output: string[] = [];
    const { store = h.reference.store, previousSizing, ...routing } = options;
    await handleReviewLaunch("-", {
      resolveRoot: () => cwd, readText: async () => JSON.stringify({
        schemaVersion: 1, ...launchSizing(sizing),
        ...(previousSizing === undefined ? {} : { previousSizing: launchSizing(previousSizing).sizedAt }), purpose, marks: suppliedMarks, postPublicationFixes, criteriaFixesOf, ...routing,
      }),
      write: value => output.push(value), setExitCode: () => {},
    }, undefined, { ...h.native, store });
    return JSON.parse(output.join("")) as unknown;
  }
  return { h, owner, meta, spec, rfc, taskList, git, size, launch };
}

it("returns the committed head and exact artifact versions for the criteria walk", async () => {
  const f = await launchCheckout();
  expect(await f.size()).toMatchObject({
    mode: "review-chunking-resolve",
    payload: {
      target: { repositoryId: project, headSha: await f.git("rev-parse", "HEAD") },
      launchBasis: { branch, owner: f.owner, artifacts: {
        design: [{ part: "spec", version: f.spec.version }], taskList: f.taskList.version,
      } },
    },
  });
}, timeLimit("derived43790ms"));

it.each([["criteria-walk", /re-mark.*marks-only/iu], ["follow-up", /size|changeset resolve/iu]])(
  "refuses moved-head %s sizing with the matching remedy", async (purpose, remedy) => {
    const f = await launchCheckout();
    const sizing = await f.size();
    await f.git("commit", "--allow-empty", "-m", "Advance the change");
    const result = await f.launch(sizing, purpose);
    expect(JSON.stringify(result)).toMatch(/head.*(moved|changed)/iu);
    expect(JSON.stringify(result)).toMatch(remedy);
    if (purpose === "follow-up") expect(JSON.stringify(result)).not.toMatch(/re-mark/iu);
    expect(await listReviewLaunches(f.h.reference.store, f.owner)).toHaveLength(0);
    if (purpose === "criteria-walk") {
      const current = await f.size();
      const renewed = [{ ...marks[0]!, evidence: "test:current-head" }];
      const witness = await f.launch(current, "marks-only", renewed, undefined, undefined, { previousSizing: sizing });
      expect(witness).toMatchObject({ state: "recorded", payload: { criteriaMarks: "re-marked", launch: { criteria: renewed } } });
      expect(await f.launch(current, "criteria-walk", [])).toMatchObject({
        state: "recorded", payload: { launch: { criteria: renewed, criteriaRead: expect.any(Object) } },
      });
    }
  }, timeLimit("derived43790ms"));

it("records a launch under the linked design unit with the sized head and artifact versions", async () => {
  const f = await launchCheckout();
  expect(await f.launch(await f.size())).toMatchObject({
    state: "recorded", payload: { reference: { owner: f.owner, kind: "review/launch" } },
  });
  const listed = await f.h.reference.store.list({ family: "review", kind: "review/launch", owner: f.owner });
  if (listed.status !== "ok" || listed.result.status !== "complete") throw new Error("Expected the stored launch");
  expect(listed.result.records).toHaveLength(1);
  expect(JSON.parse(listed.result.records[0]!.content)).toMatchObject({
    schemaVersion: 1, repositoryId: project, binding: { kind: "singleton", singleton: {
      workUnit: f.owner.name, headSha: await f.git("rev-parse", "HEAD"),
    } },
    artifacts: { design: [{ part: "spec", version: f.spec.version }], taskList: f.taskList.version },
  });
}, timeLimit("derived43790ms"));

it("binds both declared parts of a layered design in one launch", async () => {
  const f = await launchCheckout({ layered: true });
  expect(await f.launch(await f.size())).toMatchObject({
    state: "recorded",
    payload: { launch: { artifacts: { design: [
      { part: "prd", version: f.spec.version }, { part: "rfc", version: f.rfc?.version },
    ], taskList: f.taskList.version } } },
  });
}, timeLimit("derived43790ms"));

it("pins the observed base tip and merge base for a criteria read with code review off", async () => {
  const f = await launchCheckout();
  const root = f.h.native.cwd;
  await mkdir(join(root, ".arc/system"), { recursive: true });
  await writeFile(join(root, ".arc/system/arc-config.yml"), "review.standard_sources: []\n");
  const base = await f.git("rev-parse", "HEAD^");
  const tree = await f.git("rev-parse", base + "^{tree}");
  const tip = await f.git("commit-tree", tree, "-p", base, "-m", "Advance the remote base");
  await f.git("update-ref", "refs/remotes/origin/main", tip);
  expect(await f.launch(await f.size())).toMatchObject({
    state: "recorded",
    payload: { launch: { criteriaRead: { baseTipSha: tip, diffBaseSha: base } } },
  });
}, timeLimit("derived43790ms"));

it("digests criterion text separately from layout and retains distinct heading and ordinal loci", async () => {
  const f = await launchCheckout({ criteria: [
    "## Success Criteria", "", "### Review", "", "- `[ ]` The change has an",
    "  **exact reviewed head**.", "- [x] The change has an exact reviewed head.", "",
    "### Landing", "", "- [~] The change has an exact reviewed head.", "",
  ].join("\n") });
  const supplied = ["Success Criteria > Review > 1", "Success Criteria > Review > 2", "Success Criteria > Landing > 1"]
    .map(locus => ({ ...marks[0]!, locus }));
  const digest = `sha256:${createHash("sha256").update("The change has an exact reviewed head.").digest("hex")}`;
  expect(await f.launch(await f.size(), "criteria-walk", supplied)).toMatchObject({ state: "recorded", payload: {
    launch: { criteria: [
      { locus: supplied[0]?.locus, headingPath: ["Success Criteria", "Review"], ordinal: 1, digest },
      { locus: supplied[1]?.locus, headingPath: ["Success Criteria", "Review"], ordinal: 2, digest },
      { locus: supplied[2]?.locus, headingPath: ["Success Criteria", "Landing"], ordinal: 1, digest },
    ] },
  } });
}, timeLimit("derived43790ms"));

it("records the exact evidence pointer and named deviation or none with every criterion mark", async () => {
  const f = await launchCheckout({ criteria: `${criteria}- \`[~]\` The old escape is superseded.\n- [ ] Preserve the exact result.\n` });
  const supplied: ReviewLaunchMark[] = [
    { locus: "Success Criteria > 1", state: "[x]", evidence: "test:planned-PASS", deviation: null },
    { locus: "Success Criteria > 2", state: "[~]", evidence: "design:amendment", deviation: "Retired escape" },
    { locus: "Success Criteria > 3", state: "[x]", evidence: "test:actual-PASS", deviation: "Alternate preservation" },
  ];
  expect(await f.launch(await f.size(), "criteria-walk", supplied)).toMatchObject({ state: "recorded", payload: {
    launch: { criteria: supplied },
  } });
}, timeLimit("derived43790ms"));

it("records both kinds of post-publication fix answer even when no review or re-mark is requested", async () => {
  const f = await launchCheckout();
  const fixes = [
    { fixId: "fix-one", shippedOutcomeChanged: true, addsDeferral: false },
    { fixId: "fix-two", shippedOutcomeChanged: false, addsDeferral: true },
    { fixId: "fix-three", shippedOutcomeChanged: false, addsDeferral: false },
  ];
  expect(await f.launch(await f.size(), "follow-up", marks, fixes)).toMatchObject({
    state: "recorded",
    payload: { launch: { postPublicationFixes: fixes, criteria: marks } },
  });
}, timeLimit("derived43790ms"));

it("reads launches in recorded-time order and breaks equal-time ties by record key", async () => {
  const f = await launchCheckout();
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size()));
  const store = f.h.reference.store;
  const older = "40000000-0000-4000-8000-000000000001";
  const first = "20000000-0000-4000-8000-000000000001";
  const second = "30000000-0000-4000-8000-000000000001";
  for (const [id, recordedAt] of [[second, "2026-12-16T11:00:00Z"], [older, "2026-12-16T10:00:00Z"],
    [first, "2026-12-16T05:00:00-06:00"]] as const) {
    await createReviewLaunch(store, f.owner, { ...launch, id, recordedAt }, []);
  }
  expect((await listReviewLaunches(store, f.owner)).map(record => record.reference.key)).toEqual([older, first, second, launch.id]);
  expect((await readReviewLaunch(store, f.owner, older))?.value.recordedAt).toBe("2026-12-16T10:00:00Z");
}, timeLimit("derived43790ms"));

it.each(["same", "new"] as const)("writes another launch for unchanged marks at the %s head", async head => {
  const f = await launchCheckout();
  const sizing = await f.size();
  const first = ReviewLaunchEnvelopeSchema.parse(await f.launch(sizing)).payload.launch;
  if (head === "new") await f.git("commit", "--allow-empty", "-m", "Preserve the criteria at a new head");
  const second = ReviewLaunchEnvelopeSchema.parse(await f.launch(head === "same" ? sizing : await f.size(),
    head === "same" ? "criteria-walk" : "follow-up")).payload.launch;
  expect(second.id).not.toBe(first.id);
  expect(second).toHaveProperty("criteria", "criteria" in first ? first.criteria : undefined);
  expect(second.binding).toMatchObject({ singleton: { headSha: await f.git("rev-parse", "HEAD") } });
  expect(await listReviewLaunches(f.h.reference.store, f.owner)).toHaveLength(2);
}, timeLimit("derived43790ms"));

it("carries the recorded marks without opening another read when the landing tree carries to a new head", async () => {
  const f = await launchCheckout();
  await configureLaunchReaders(f, "[delegated-agent]");
  const original = await launchWithConcludedCodeRead(f);
  expect(await recordCriteria(f, original.id)).toMatchObject({ state: "recorded" });
  await f.git("commit", "--allow-empty", "-m", "Keep the reviewed tree");
  const result = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size(), "follow-up", []));
  expect(result.payload).toMatchObject({ criteriaMarks: "carried", launch: {
    criteriaMarking: "carried", criteria: "criteria" in original ? original.criteria : undefined,
    binding: { singleton: { headSha: await f.git("rev-parse", "HEAD") } },
  } });
  expect(result.payload.launch).not.toHaveProperty("criteriaRead");
  expect(result.payload.launch).not.toHaveProperty("codeRead");
}, timeLimit("derived43790ms"));

async function configureLaunchReaders(f: Awaited<ReturnType<typeof launchCheckout>>, sources: string) {
  const directory = join(f.h.native.cwd, ".arc/system");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "arc-config.yml"), `branch.base: main\nreview.standard_sources: ${sources}\n`);
}

async function launchWithConcludedCodeRead(f: Awaited<ReturnType<typeof launchCheckout>>, supplied = marks) {
  const { store } = f.h.reference;
  const sizing = ReviewChunkingResolveEnvelopeSchema.parse(await f.size());
  const { target } = sizing.payload;
  const outcome = ReviewOutcomeSchema.parse(localOutcome({ target }));
  const requestId = reviewOutcomeLaunchRequestId(outcome);
  if (requestId === null) throw new Error("Expected a local code request");
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(await recordReviewLaunch({
    schemaVersion: 1, ...launchSizing(sizing), purpose: "criteria-walk", marks: supplied,
  }, f.h.native, { target, codeRead: { kind: "local", orderedRead: null, requestId,
    logicalPass: outcome.logicalPass, retryGeneration: 0, baseTipSha: target.diffBaseSha } }));
  await createReviewOutcomePort(store, f.owner).create(outcome);
  await recordLocalResultConfirmation(store, f.owner, outcome, outcome.endedAt);
  return launch;
}

it("keeps the bounded criteria fix read when code carries and calls for re-marking every criterion", async () => {
  const f = await launchCheckout({ criteria: `${criteria}- [x] Retain the separate report.\n` });
  await configureLaunchReaders(f, "[delegated-agent]");
  const unrelated = { ...marks[0]!, locus: "Success Criteria > 2", evidence: "test:report" };
  const original = await launchWithConcludedCodeRead(f, [...marks, unrelated]);
  const { payload: { key: { number: pass } } } = ReviewAdversarialRecordEnvelopeSchema.parse(await recordCriteria(f, original.id, {
    dispositions: [{ findingId: "F1", action: "fix", account: "Correct the default." }],
  }));
  await f.git("switch", "main");
  await writeFile(join(f.h.native.cwd, "fix.txt"), "correction\n");
  await f.git("add", "fix.txt");
  await f.git("commit", "-m", "Base supplies the correction");
  const baseTip = await f.git("rev-parse", "HEAD");
  await f.git("update-ref", "refs/remotes/origin/main", baseTip);
  await f.git("switch", branch);
  await f.git("cherry-pick", baseTip);
  // what a recorded fix's next step asks of the marks follows each launch the head takes
  const fixMarks = async () => readFixHeadMarks({ ...f.h.native, store: f.h.reference.store }, await f.git("rev-parse", "HEAD"));
  expect(await fixMarks()).toBe("kept");
  const result = await f.launch(await f.size(), "follow-up", [], undefined, pass, {
    criteriaFixWitness: { pass, findingIds: ["F1"] },
  });
  expect(await fixMarks()).toBe("awaited");
  expect(result).toMatchObject({ state: "recorded", payload: {
    criteriaMarks: "re-mark-after-read",
    launch: { criteria: [...marks, unrelated], criteriaRead: { fixesOf: pass, baseTipSha: baseTip } },
  } });
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(result);
  expect(launch).not.toHaveProperty("codeRead");
  const fresh = [{ ...marks[0]!, evidence: "test:default" }, { ...unrelated, evidence: "test:unrelated-confirmed", deviation: "Alternate report" }];
  expect(await f.launch(await f.size(), "marks-only", fresh)).toMatchObject({
    error: { message: expect.stringMatching(/record.*criteria.*pass/iu) },
  });
  expect(await recordCriteria(f, launch.id)).toMatchObject({ state: "recorded" });
  expect(await f.launch(await f.size(), "marks-only", fresh.slice(0, 1))).toMatchObject({
    error: { message: expect.stringMatching(/every criterion exactly once/iu) },
  });
  const witnessed = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size(), "marks-only", fresh));
  expect(witnessed.payload).toMatchObject({ criteriaMarks: "re-marked", launch: { criteria: fresh } });
  expect(witnessed.payload.launch.id).not.toBe(launch.id);
  expect(await f.launch(await f.size(), "marks-only", fresh)).toEqual(witnessed);
  expect(await fixMarks()).toBe("kept");
  await writeFile(join(f.h.native.cwd, "later.txt"), "later\n");
  await f.git("add", "later.txt");
  await f.git("commit", "-m", "Change what the marks were made on");
  expect(await fixMarks()).toBe("made-again");
}, timeLimit("derived43790ms"));

it("preserves the earlier marks while a local difference read is admitted at the moved head", async () => {
  const f = await launchCheckout();
  await configureLaunchReaders(f, "[delegated-agent]");
  const original = await launchWithConcludedCodeRead(f);
  await recordCriteria(f, original.id);
  await writeFile(join(f.h.native.cwd, "correction.txt"), "A changed landing tree.\n");
  await f.git("add", "correction.txt");
  await f.git("commit", "-m", "Make a reviewable change");
  const sizing = ReviewChunkingResolveEnvelopeSchema.parse(await f.size());
  const { target, reviewDifference } = sizing.payload;
  if (reviewDifference === undefined) throw new Error("Expected a difference between landing trees");
  const outcome = ReviewOutcomeSchema.parse(localOutcome({ target, logicalPass: 2 }));
  const requestId = reviewOutcomeLaunchRequestId(outcome);
  if (requestId === null) throw new Error("Expected a local code request");
  const result = await recordReviewLaunch({ schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", marks: [] }, f.h.native, {
    target, codeRead: { kind: "local", requestId, logicalPass: 2, retryGeneration: 0, baseTipSha: target.diffBaseSha,
      orderedRead: { startingPoint: { diffBaseSha: target.diffBaseSha, headSha: reviewDifference.commits[0] },
        input: { wholeChange: [target.diffBaseSha, target.headSha], difference: reviewDifference } } },
  });
  expect(result).toMatchObject({ state: "recorded", payload: {
    criteriaMarks: "re-mark-after-read", launch: {
      criteria: "criteria" in original ? original.criteria : undefined, codeRead: { kind: "local" },
    },
  } });
  if (result.state !== "recorded") throw new Error("Expected a recorded launch");
  expect(result.payload.launch).not.toHaveProperty("criteriaRead");
}, timeLimit("derived43790ms"));

it.each([["[]", "review-off"], ["[delegated-agent]", "no-reader"]])(
  "calls for every mark at the moved head when neither reader runs (%s)", async (sources, codeSkip) => {
    const f = await launchCheckout();
    await configureLaunchReaders(f, sources);
    const original = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size(), "criteria-walk", marks,
      undefined, undefined, { criteriaReaderUnavailable: true, localCodeReaderUnavailable: true })).payload.launch;
    await f.git("commit", "--allow-empty", "-m", "Move the head with no readers");
    const result = await f.launch(await f.size(), "follow-up", [], undefined, undefined, {
      criteriaReaderUnavailable: true, localCodeReaderUnavailable: true,
    });
    expect(result).toMatchObject({ state: "recorded", payload: {
      criteriaMarks: "re-mark-required",
      launch: {
        criteriaMarking: "re-mark-required", criteria: "criteria" in original ? original.criteria : undefined,
        binding: { singleton: { headSha: await f.git("rev-parse", "HEAD") } },
        skippedReads: [{ read: "criteria", reason: "no-reader" }, { read: "code", reason: codeSkip }],
      },
    } });
    const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(result);
    expect(launch).not.toHaveProperty("criteriaRead");
    expect(launch).not.toHaveProperty("codeRead");
  }, timeLimit("derived43790ms"));

it("finds the archived design-unit generation by its branch link when launching", async () => {
  const f = await launchCheckout({ archived: true });
  const result = await f.launch(await f.size(), "follow-up");
  expect(result).toMatchObject({ state: "recorded", payload: { reference: { kind: "review/launch", owner: f.owner } } });
  expect(await listReviewLaunches(f.h.reference.store, f.owner)).toHaveLength(1);
}, timeLimit("derived43790ms"));

async function recordCriteria(f: Awaited<ReturnType<typeof launchCheckout>>, id: string,
  overrides: Record<string, unknown> = {}): Promise<unknown> {
  await writeWorktreeMarker(f.h.native.cwd, { spawnedByArc: false, spawningIdentity: "test-user",
    createdAt: "2026-12-16T18:00:00Z", createdFor: boundWorkUnitSubject(f.meta) });
  const { artifacts, codeHead, ...header } = adversarialPassFixture("criteria");
  void artifacts; void codeHead;
  const output: string[] = [];
  await handleReviewAdversarialRecord("-", {
    resolveRoot: () => f.h.native.cwd,
    readText: async () => JSON.stringify({ ...header, workUnit: f.owner.name, launchId: id, ...overrides }),
    write: value => output.push(value), setExitCode: () => {},
  }, undefined, { store: f.h.reference.store, exec: f.h.native.exec });
  return JSON.parse(output.join(""));
}

async function readCriteria(f: Awaited<ReturnType<typeof launchCheckout>>, result: unknown): Promise<unknown> {
  expect(result).toMatchObject({ state: "recorded" });
  const envelope = ReviewAdversarialRecordEnvelopeSchema.parse(result);
  const saved = lifecycleSuccess(await f.h.reference.store.read({
    reference: recordReferences["review/adversarial-pass"](f.owner, envelope.payload.key),
  }));
  return JSON.parse(saved.content);
}

async function editArtifact(f: Awaited<ReturnType<typeof launchCheckout>>, artifact: typeof f.taskList, content: string) {
  const store = f.h.reference.store;
  const written = lifecycleSuccess(await store.write({
    action: "put", reference: artifact.reference, expected: artifact.version, content,
    provenance: { verb: "save", lifecycleAction: "edit" },
  }));
  return lifecycleSuccess(await store.read({ reference: written.reference }));
}

async function launchAndRecordCriteria(f: Awaited<ReturnType<typeof launchCheckout>>, supplied = marks) {
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size(), "criteria-walk", supplied));
  const { payload: { key } } = ReviewAdversarialRecordEnvelopeSchema.parse(await recordCriteria(f, launch.id));
  return { launch, pass: key.number };
}

function supersessionLog(reference: string) {
  return ["", "## Amendments", "",
    "- **A1** — 2026-12-16 — design: retire the original requirement.",
    `  _Supersedes:_ ${reference}. _Trigger:_ door. _Work:_ none. _Revalidated:_ pending → verify-design-unit.`, ""].join("\n");
}

async function resolveLaunchClosure(f: Awaited<ReturnType<typeof launchCheckout>>, overrides = {}) {
  const { cwd } = f.h.native;
  const headSha = await f.git("rev-parse", "HEAD");
  const request = { ...responsePolicyRequestFixture({ headSha }), completedPasses: 0, attempts: [], ...overrides };
  const output: string[] = [];
  await handleReviewResolve("-", { resolveRoot: () => cwd, readText: async () => JSON.stringify(request),
    write: value => output.push(value), setExitCode: () => {} }, undefined, f.h.native);
  return JSON.parse(output.join("")) as unknown;
}

async function runStop(f: Pick<Awaited<ReturnType<typeof launchCheckout>>, "h">, request: unknown) {
  const { cwd } = f.h.native;
  const output: string[] = [];
  await handleReviewStop("-", { resolveRoot: () => cwd, readText: async () => JSON.stringify(request),
    write: value => output.push(value), setExitCode: () => {} }, undefined, f.h.native);
  return JSON.parse(output.join("")) as { state?: string; payload: { offer: unknown; offerReference: string }; error?: unknown;
    remedy?: { argv: string[]; stdin?: unknown } };
}

it("keeps both after-publication fix answers in the stop without another launch", async () => {
  const f = await launchCheckout();
  await f.git("config", "arc.identity", "test-user");
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size()));
  const approval = ReviewAdversarialRecordEnvelopeSchema.parse(await recordCriteria(f, launch.id, {
    dispositions: [{ findingId: "F1", action: "fix", account: "Correct the source." }],
  }));
  const offered = await runStop(f, { schemaVersion: 1, action: "offer", terms: {
    fixes: [{ kind: "criteria", pass: approval.payload.key.number, findingIds: ["F1"] }], withdrawals: [],
  } });
  expect(offered).toMatchObject({ state: "offered", continuation: { awaits: "owner-decision",
    reference: { value: offered.payload.offerReference } } });
  const answers = [{ fixId: "F1", shippedOutcomeChanged: false, addsDeferral: true }];
  const accept = { schemaVersion: 1, action: "accept", offerReference: offered.payload.offerReference, judgment: {
    mode: "owner-accepted", reason: "Accept the deferred follow-up.", covers: "F1's read.", postPublicationFixes: answers,
  } };
  const recorded = await runStop(f, accept);
  expect(recorded).toMatchObject({ state: "owner-accepted", payload: { decision: { choice: { postPublicationFixes: answers } } } });
  expect(await runStop(f, accept)).toEqual(recorded);
  expect(await listReviewLaunches(f.h.reference.store, f.owner)).toHaveLength(1);
}, timeLimit("derived43790ms"));

it("offers a stop without a pull request only when the observed base merges cleanly", async () => {
  const f = await launchCheckout();
  await f.git("config", "arc.identity", "test-user");
  const originalBase = await f.git("rev-parse", "refs/remotes/origin/main");
  await writeFile(join(f.h.native.cwd, "overlap.txt"), "topic addition\n");
  await f.git("add", "overlap.txt");
  await f.git("commit", "-m", "Add topic content");
  const headSha = await f.git("rev-parse", "HEAD");
  const request = { schemaVersion: 1, action: "offer" };
  expect(await runStop(f, request)).toMatchObject({ state: "offered", payload: {
    offer: { baseTipSha: originalBase, pair: { headSha, diffBaseSha: originalBase }, passCount: 0 },
  } });
  await f.git("switch", "main");
  await writeFile(join(f.h.native.cwd, "overlap.txt"), "base addition\n");
  await f.git("add", "overlap.txt");
  await f.git("commit", "-m", "Add conflicting base content");
  const tip = await f.git("rev-parse", "HEAD");
  await f.git("push", "origin", "main");
  await f.git("switch", branch);
  expect(await runStop(f, request)).toMatchObject({ error: { message: expect.stringContaining(`git merge ${tip}`) } });
  expect(await createReviewDecisionPort(f.h.reference.store, f.owner).list()).toMatchObject({ records: [] });
  await f.git("merge", "--strategy=ours", "--no-edit", tip);
  expect(await runStop(f, request)).toMatchObject({ state: "offered", payload: {
    offer: { baseTipSha: tip, pair: { headSha: await f.git("rev-parse", "HEAD"), diffBaseSha: tip } },
  } });
}, timeLimit("derived43790ms"));

it("refuses a stop when its offered head moves and accepts the offer its remedy runs", async () => {
  const f = await launchCheckout();
  await f.git("config", "arc.identity", "test-user");
  const offered = await runStop(f, { schemaVersion: 1, action: "offer" });
  expect(offered.state).toBe("offered");
  const judgment = { mode: "owner-accepted", covers: "First pass", reason: "Proceed with current evidence." };
  expect(await runStop(f, { schemaVersion: 1, action: "accept", offer: offered.payload.offer, judgment }))
    .toMatchObject({ error: { code: "invalid-input" } });
  await f.git("commit", "--allow-empty", "-m", "Update topic");
  const refused = await runStop(f, { schemaVersion: 1, action: "accept", offerReference: offered.payload.offerReference, judgment });
  expect(refused).toMatchObject({ error: { code: "invalid-input" }, remedy: { argv: ["arc", "review", "stop", "-"],
    stdin: { schemaVersion: 1, action: "offer", terms: { fixes: [], withdrawals: [] } } } });
  expect(await createReviewDecisionPort(f.h.reference.store, f.owner).list()).toMatchObject({ records: [] });
  const fresh = await runStop(f, refused.remedy?.stdin);
  expect(fresh.payload.offerReference).not.toBe(offered.payload.offerReference);
  expect(await runStop(f, { schemaVersion: 1, action: "accept", offerReference: fresh.payload.offerReference, judgment }))
    .toMatchObject({ state: "owner-accepted" });
}, timeLimit("derived43790ms"));

it("refuses to offer a stop while a Git replacement ref is active", async () => {
  const f = await launchCheckout();
  await f.git("config", "arc.identity", "test-user");
  const head = await f.git("rev-parse", "HEAD");
  await f.git("replace", head, await f.git("rev-parse", "main"));
  const request = { schemaVersion: 1, action: "offer" };
  expect(await runStop(f, request)).toMatchObject({ error: { message: expect.stringMatching(/replac/i) } });
  await f.git("replace", "-d", head);
  expect(await runStop(f, request)).toMatchObject({ state: "offered" });
}, timeLimit("derived43790ms"));

it("preserves the Owner's exact withdrawals and held-pass reference in the recorded stop", async () => {
  const f = await launchCheckout();
  await f.git("config", "arc.identity", "test-user");
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size()));
  const approved = ReviewAdversarialRecordEnvelopeSchema.parse(await recordCriteria(f, launch.id, {
    dispositions: [{ findingId: "F1", action: "fix", account: "Correct the source." }],
  }));
  const headSha = await f.git("rev-parse", "HEAD");
  const port = createReviewDecisionPort(f.h.reference.store, f.owner);
  const firstOffer = await runStop(f, { schemaVersion: 1, action: "offer" });
  const first = ReviewStopEnvelopeSchema.parse(await runStop(f, { schemaVersion: 1, action: "accept", offerReference: firstOffer.payload.offerReference,
    judgment: { mode: "owner-accepted", covers: "The first look.", reason: "Accept this risk." } }));
  if (first.state !== "owner-accepted") throw new Error("Expected the first accepted stop");
  if (f.owner.type !== "work-item" || f.owner.uid === undefined) throw new Error("Expected a design-unit generation");
  const hold = await port.create({ schemaVersion: 1, lane: "standard", decidedBy: "test-user", decidedAt: new Date().toISOString(), basis: null,
    subject: { headSha, subjectDigest: null,
      lineage: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: f.owner.uid, headSha } },
    choice: { kind: "held-additional-pass", owner: f.owner, repositoryId: launch.repositoryId, vehicle: "singleton",
      generation: 1, completedPasses: 0, basis: { kind: "accepted-stop", decisionKey: reviewDecisionKey(first.payload.decision) } } });
  const terms = { fixes: [], withdrawals: [{ kind: "criteria", pass: approved.payload.key.number, findingIds: ["F1"] }],
    heldPass: hold.reference.key };
  const offer = await runStop(f, { schemaVersion: 1, action: "offer", terms });
  expect(offer).toMatchObject({ state: "offered", payload: { offer: terms } });
  const judgment = { mode: "owner-accepted", covers: "  First look and the follow-up.  ", reason: "Accept the risk as stated.\n" };
  const accept = { schemaVersion: 1, action: "accept", offerReference: offer.payload.offerReference, judgment };
  const recorded = await runStop(f, accept);
  expect(recorded).toMatchObject({ state: "owner-accepted", payload: { decision: { choice: {
    offer: terms, covers: judgment.covers, reason: judgment.reason,
  } } } });
  expect(await runStop(f, accept)).toEqual(recorded);
}, timeLimit("derived43790ms"));

it("does not record a stop naming an unapproved fix", async () => {
  const f = await launchCheckout();
  await f.git("config", "arc.identity", "test-user");
  const offer = await runStop(f, { schemaVersion: 1, action: "offer", terms: {
    fixes: [{ kind: "criteria", pass: 1, findingIds: ["unknown-fix"] }], withdrawals: [],
  } });
  expect(offer).toMatchObject({ state: "offered" });
  const result = await runStop(f, { schemaVersion: 1, action: "accept", offerReference: offer.payload.offerReference, judgment: {
    mode: "owner-accepted", reason: "Proceed with the fix.", covers: "The approved fix's read.",
  } });
  expect(result).toMatchObject({ error: { code: "invalid-input", message: expect.stringMatching(/approved.*fix|fix.*approved/iu) } });
  expect(await createReviewDecisionPort(f.h.reference.store, f.owner).list()).toMatchObject({ records: [] });
}, timeLimit("derived43790ms"));

it("requires a single merge base for the stop offer and recovers after reconciling it", async () => {
  const f = await launchCheckout();
  await f.git("config", "arc.identity", "test-user");
  const headSha = await f.git("rev-parse", "HEAD");
  const root = await f.git("rev-parse", "refs/remotes/origin/main");
  const tree = await f.git("rev-parse", "HEAD^{tree}");
  const second = await f.git("commit-tree", tree, "-p", root, "-m", "Independent parent");
  const crossed = await f.git("commit-tree", tree, "-p", second, "-p", headSha, "-m", "Merge on base");
  const topic = await f.git("commit-tree", tree, "-p", headSha, "-p", second, "-m", "Merge on topic");
  await f.git("reset", "--hard", topic);
  await f.git("push", "origin", `${crossed}:main`);
  const request = { schemaVersion: 1, action: "offer" };
  expect(await runStop(f, request)).toMatchObject({ error: { message: expect.stringContaining(`git merge ${crossed}`) } });
  await f.git("merge", "--no-edit", crossed);
  expect(await runStop(f, request)).toMatchObject({ state: "offered", payload: { offer: { pair: { diffBaseSha: crossed } } } });
}, timeLimit("derived43790ms"));

async function stopWithApprovedCriteriaFix() {
  const f = await launchCheckout({ criteria: criteria + "- [~] The unrelated option keeps its named deviation.\n"
    + "\n## Tasks\n\n- [ ] Close the unrelated task.\n" });
  await f.git("config", "arc.identity", "test-user");
  const earlierMarks: ReviewLaunchMark[] = [...marks, {
    locus: "Success Criteria > 2", state: "[~]", evidence: "source:other", deviation: "The older option stays available.",
  }];
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size(), "criteria-walk", earlierMarks));
  const approval = ReviewAdversarialRecordEnvelopeSchema.parse(await recordCriteria(f, launch.id, {
    dispositions: [{ findingId: "F1", action: "fix", account: "Correct the source." }],
  }));
  const criteriaFixWitness = { pass: approval.payload.key.number, findingIds: ["F1"] };
  const offer = await runStop(f, { schemaVersion: 1, action: "offer", terms: {
    fixes: [{ kind: "criteria", ...criteriaFixWitness }], withdrawals: [],
  } });
  expect(offer).toMatchObject({ state: "offered" });
  const accept = { schemaVersion: 1, action: "accept", offerReference: offer.payload.offerReference, judgment: {
    mode: "owner-accepted", reason: "The criteria change is understood.", covers: "The unconfirmed criteria.",
  } };
  const recorded = await runStop(f, accept);
  expect(recorded).toMatchObject({ state: "owner-accepted" });
  return { ...f, accept, recorded, criteriaFixWitness };
}

it("takes a criteria fix's head only from its witnessing launch and retains the offered diff base", async () => {
  const f = await stopWithApprovedCriteriaFix();
  const diffBaseSha = await f.git("rev-parse", "refs/remotes/origin/main");
  const headSha = await f.git("rev-parse", "HEAD");
  const { store } = f.h.reference;
  const startingPoint = () => readLatestReviewStartingPoint({ ...f.h.native, store, owner: f.owner,
    repositoryId: project, outcomes: createReviewOutcomePort(store, f.owner), includeAcceptedStop: true });
  expect(await startingPoint()).toMatchObject({ startingPoint: { diffBaseSha, headSha } });
  await writeFile(join(f.h.native.cwd, "fix.txt"), "criteria correction\n");
  await f.git("add", "fix.txt");
  await f.git("commit", "-m", "Make the criteria fix");
  await f.git("update-ref", "refs/remotes/origin/main", headSha);
  const fixedHead = await f.git("rev-parse", "HEAD");
  expect(await startingPoint()).toMatchObject({ startingPoint: { diffBaseSha, headSha } });
  expect(await f.launch(await f.size(), "follow-up", marks, undefined, undefined, {
    criteriaReaderUnavailable: true, criteriaFixWitness: f.criteriaFixWitness,
  })).toMatchObject({ state: "recorded" });
  await f.git("commit", "--allow-empty", "-m", "Unrelated change after the witness");
  expect(await startingPoint()).toMatchObject({ startingPoint: { diffBaseSha, headSha: fixedHead } });
  expect(await runStop(f, f.accept)).toMatchObject({ payload: { startingPoint: { diffBaseSha, headSha: fixedHead } } });
}, timeLimit("derived43790ms"));

it("ends the stop by comparison when a witnessed fix rewrites the accepted head", async () => {
  const f = await stopWithApprovedCriteriaFix();
  const acceptedHead = await f.git("rev-parse", "HEAD");
  const diffBaseSha = await f.git("rev-parse", "refs/remotes/origin/main");
  await writeFile(join(f.h.native.cwd, "fix.txt"), "criteria correction\n");
  await f.git("add", "fix.txt");
  await f.git("commit", "--amend", "--no-edit");
  expect(await f.launch(await f.size(), "follow-up", [], undefined, undefined, {
    criteriaFixWitness: f.criteriaFixWitness,
  })).toMatchObject({ state: "recorded" });
  expect(await runStop(f, f.accept)).toMatchObject({ state: "owner-accepted", payload: {
    startingPoint: { headSha: acceptedHead, diffBaseSha },
  } });
  expect(await resolveLaunchClosure(f)).toMatchObject({ closure: {
    acceptedStop: { kind: "ended" }, comparison: { kind: "difference" },
  } });
}, timeLimit("derived43790ms"));

it("withdraws a criteria fix by finding while the other fix still needs its witness", async () => {
  const f = await launchCheckout();
  await f.git("config", "arc.identity", "test-user");
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size()));
  const approved = ReviewAdversarialRecordEnvelopeSchema.parse(await recordCriteria(f, launch.id, {
    dispositions: [
      { findingId: "F1", action: "fix", account: "Correct the default." },
      { findingId: "F2", action: "fix", account: "Correct the fallback." },
    ],
  }));
  const { number: pass } = approved.payload.key;
  const witness = { pass, findingIds: ["F1"] };
  const offer = await runStop(f, { schemaVersion: 1, action: "offer", terms: {
    fixes: [{ kind: "criteria", ...witness }], withdrawals: [{ kind: "criteria", pass, findingIds: ["F2"] }],
  } });
  const accepted = await runStop(f, { schemaVersion: 1, action: "accept", offerReference: offer.payload.offerReference, judgment: {
    mode: "owner-accepted", reason: "Defer the fallback.", covers: "The default correction without a fresh read.",
  } });
  expect(accepted).toMatchObject({ state: "owner-accepted" });
  expect.soft(await resolveLaunchClosure(f)).toMatchObject({ state: "closure-open",
    closure: { blockers: [{ kind: "criteria-fix-unperformed", ...witness }] } });
  await writeFile(join(f.h.native.cwd, "fix.txt"), "corrected default\n");
  await f.git("add", "fix.txt");
  await f.git("commit", "-m", "Correct the default");
  expect.soft(await f.launch(await f.size(), "follow-up", marks, undefined, undefined, {
    criteriaFixWitness: { pass, findingIds: ["F1", "F2"] },
  })).toMatchObject({ error: { message: expect.stringMatching(/withdrawn/iu) } });
  expect(await f.launch(await f.size(), "follow-up", [], undefined, undefined, { criteriaFixWitness: witness }))
    .toMatchObject({ state: "recorded" });
  expect(await resolveLaunchClosure(f)).toMatchObject({ state: "owner-accepted", closure: { blockers: [] } });
}, timeLimit("derived43790ms"));

it("keeps the code pair when a later criteria pass concludes at the same head", async () => {
  const f = await launchCheckout();
  const { store } = f.h.reference;
  const outcomes = createReviewOutcomePort(store, f.owner);
  const { payload: { target } } = ReviewChunkingResolveEnvelopeSchema.parse(await f.size());
  const outcome = ReviewOutcomeSchema.parse(localOutcome({ target }));
  await outcomes.create(outcome);
  const requestId = reviewOutcomeLaunchRequestId(outcome);
  if (requestId === null || f.owner.type !== "work-item" || f.owner.uid === undefined) throw new Error("Expected a code launch");
  await createReviewLaunch(store, f.owner, {
    schemaVersion: 1, id: randomUUID(), repositoryId: project, recordedAt: outcome.endedAt,
    binding: { kind: "singleton", singleton: { workUnit: f.owner.name, uid: f.owner.uid, headSha: target.headSha } },
    artifacts: { design: [{ part: "spec", version: f.spec.version }], taskList: f.taskList.version }, criteria: [],
    codeRead: { kind: "local", orderedRead: null, requestId, logicalPass: outcome.logicalPass, retryGeneration: 0, baseTipSha: target.diffBaseSha },
  }, []);
  await recordLocalResultConfirmation(store, f.owner, outcome, outcome.endedAt);
  const deletion = await f.git("commit-tree", target.diffBaseTree, "-p", target.headSha, "-m", "Remove the reviewed change");
  await f.git("update-ref", "refs/remotes/origin/main", deletion);
  const launched = await f.launch(await f.size());
  expect(launched, JSON.stringify(launched)).toMatchObject({ state: "recorded" });
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(launched);
  expect(launch).toMatchObject({ criteriaRead: { baseTipSha: deletion, diffBaseSha: target.headSha } });
  expect(await recordCriteria(f, launch.id)).toMatchObject({ state: "recorded" });
  expect(await readLatestReviewStartingPoint({ ...f.h.native, store, owner: f.owner, repositoryId: project, outcomes }))
    .toEqual({ kind: "read", startingPoint: { diffBaseSha: target.diffBaseSha, headSha: target.headSha } });
}, timeLimit("derived43790ms"));

it("resumes a committed criteria-only fix under a stop with the earlier marks unconfirmed", async () => {
  const f = await stopWithApprovedCriteriaFix();
  await editArtifact(f, f.taskList, f.taskList.content.replace("- [ ] Close the unrelated task.", "- [x] Close the unrelated task."));
  const directory = join(f.h.native.cwd, ".arc/system");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "arc-config.yml"), "branch.base: main\nreview.standard_sources: []\n");
  const [record] = await listReviewLaunches(f.h.reference.store, f.owner);
  if (record === undefined) throw new Error("Expected the criteria launch");
  const { value: original } = record;
  await writeFile(join(f.h.native.cwd, "criteria-fix.txt"), "criteria correction\n");
  await f.git("add", "criteria-fix.txt");
  await f.git("commit", "-m", "Apply the approved criteria fix");
  const headSha = await f.git("rev-parse", "HEAD");
  expect(await resolveLaunchClosure(f)).toMatchObject({ state: "closure-open", closure: {
    blockers: [{ kind: "criteria-fix-unperformed", ...f.criteriaFixWitness }],
  } });
  const result = await f.launch(await f.size(), "follow-up", [], undefined, undefined, {
    criteriaFixWitness: f.criteriaFixWitness,
  });
  expect(result).toMatchObject({ state: "recorded", payload: { criteriaMarks: "accepted-unconfirmed", launch: {
    binding: { singleton: { headSha } }, criteria: "criteria" in original ? original.criteria : undefined,
    criteriaMarking: "accepted-unconfirmed",
    skippedReads: expect.arrayContaining([{ read: "criteria", reason: "owner-accepted" }]),
  } } });
  expect(ReviewLaunchEnvelopeSchema.parse(result).payload.launch).not.toHaveProperty("criteriaRead");
  expect(await resolveLaunchClosure(f)).toMatchObject({ state: "owner-accepted", closure: {
    acceptedStop: { kind: "holds", risk: { criteriaMarks: "accepted-unconfirmed" } },
    comparison: { kind: "carries" }, blockers: [], retired: [],
  } });
  if (!("criteria" in original)) throw new Error("Expected a singleton criteria launch");
  const unconfirmedCriteria = original.criteria.map(({ locus, headingPath, ordinal, digest }) => ({ locus, headingPath, ordinal, digest }));
  expect(f.recorded).toMatchObject({ payload: { acceptedRisk: { criteriaMarks: "accepted-unconfirmed" },
    decision: { choice: { unconfirmedCriteria } } } });
  expect(await runStop(f, f.accept)).toMatchObject({ payload: { decision: { choice: { unconfirmedCriteria } } } });
}, timeLimit("derived43790ms"));

it("keeps a moved criteria read open until its pass is recorded at the launched head", async () => {
  const f = await launchCheckout();
  const directory = join(f.h.native.cwd, ".arc/system");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "arc-config.yml"), "branch.base: main\nreview.standard_sources: []\n");
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size()));
  const launchedHead = await f.git("rev-parse", "HEAD");
  await f.git("commit", "--allow-empty", "-m", "Advance past the reviewed head");
  expect(await resolveLaunchClosure(f)).toMatchObject({
    state: "closure-open",
    closure: { blockers: [{ kind: "criteria-read-unfinished", launchId: launch.id, headSha: launchedHead }], retired: [] },
  });
  expect(await readCriteria(f, await recordCriteria(f, launch.id))).toMatchObject({ codeHead: launchedHead });
  expect(await resolveLaunchClosure(f)).toMatchObject({ state: "no-op", closure: { blockers: [], retired: [] } });
}, timeLimit("derived43790ms"));

it("finishes an interrupted criteria read by rerunning its scope at the new head", async () => {
  const f = await launchCheckout();
  const directory = join(f.h.native.cwd, ".arc/system");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "arc-config.yml"), "branch.base: main\nreview.standard_sources: []\n");
  const original = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size())).payload.launch;
  await f.git("commit", "--allow-empty", "-m", "Advance before restarting the criteria reader");
  const restarted = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size(), "follow-up")).payload.launch;
  expect(restarted.id).not.toBe(original.id);
  expect(await resolveLaunchClosure(f)).toMatchObject({ state: "closure-open",
    closure: { blockers: [{ kind: "criteria-read-unfinished", launchId: restarted.id }], retired: [] } });
  await readCriteria(f, await recordCriteria(f, restarted.id));
  expect(await resolveLaunchClosure(f)).toMatchObject({ state: "no-op", closure: { blockers: [], retired: [] } });
}, timeLimit("derived43790ms"));

it("records the launched PRD, RFC and task versions after the artifacts change", async () => {
  const f = await launchCheckout({ layered: true });
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size()));
  for (const artifact of [f.spec, f.rfc, f.taskList]) {
    if (artifact === null) throw new Error("Expected all layered artifacts");
    lifecycleSuccess(await f.h.reference.store.write({
      action: "put", reference: artifact.reference, expected: artifact.version,
      content: artifact.content + "\nAdded after the review.\n", provenance: { verb: "save", lifecycleAction: "edit" },
    }));
  }
  expect(await readCriteria(f, await recordCriteria(f, launch.id))).toMatchObject({
    artifacts: { design: [
      { part: "prd", version: f.spec.version }, { part: "rfc", version: f.rfc?.version },
    ], taskList: f.taskList.version },
  });
}, timeLimit("derived43790ms"));

it("records different launch identities for two criteria passes at one head", async () => {
  const f = await launchCheckout();
  const sizing = await f.size();
  const first = ReviewLaunchEnvelopeSchema.parse(await f.launch(sizing)).payload.launch;
  const second = ReviewLaunchEnvelopeSchema.parse(await f.launch(sizing)).payload.launch;
  const firstPass = ReviewAdversarialRecordEnvelopeSchema.parse(await recordCriteria(f, first.id));
  const secondPass = ReviewAdversarialRecordEnvelopeSchema.parse(await recordCriteria(f, second.id));
  expect(firstPass.payload.key).not.toEqual(secondPass.payload.key);
  expect(await readCriteria(f, firstPass)).toMatchObject({ launchId: first.id });
  expect(await readCriteria(f, secondPass)).toMatchObject({ launchId: second.id });
}, timeLimit("derived43790ms"));

it("voids only the new criterion at the same head and carries the earlier mark and criteria result", async () => {
  const f = await launchCheckout();
  const { launch: first, pass } = await launchAndRecordCriteria(f);
  await editArtifact(f, f.spec, f.spec.content + "\nAlso retain the review report.\n");
  await editArtifact(f, f.taskList, f.taskList.content + "- [ ] The review report is retained.\n");
  const added = { ...marks[0]!, locus: "Success Criteria > 2", evidence: "source:report" };
  const result = await f.launch(await f.size(), "follow-up", [added]);
  expect(result).toMatchObject({
    state: "recorded",
    payload: {
      launch: { binding: first.binding, criteria: [marks[0], added] },
      criteriaAmendment: {
        previousLaunchId: first.id, voided: [], affected: [expect.objectContaining({ locus: added.locus })],
        carriedResults: [{ launchId: first.id, pass, loci: [marks[0]?.locus] }],
      },
    },
  });
}, timeLimit("derived43790ms"));

it("refuses a prepared amendment when another launch has already witnessed its marks", async () => {
  const f = await launchCheckout();
  const first = await launchAndRecordCriteria(f);
  await editArtifact(f, f.spec, f.spec.content + "\nRequire a retained report.\n");
  await editArtifact(f, f.taskList, f.taskList.content + "- [x] The review report is retained.\n");
  const fresh = { ...marks[0]!, locus: "Success Criteria > 2" };
  const sizing = ReviewChunkingResolveEnvelopeSchema.parse(await f.size());
  const delayed = await prepareReviewLaunch({ schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", marks: [fresh] }, f.h.native);
  const completed = ReviewLaunchEnvelopeSchema.parse(await f.launch(sizing, "follow-up", [fresh]));
  await expect(delayed()).rejects.toThrow("The preceding criteria launch changed");
  expect((await listReviewLaunches(f.h.reference.store, f.owner)).map(entry => entry.value.id))
    .toEqual([first.launch.id, completed.payload.launch.id]);
  expect(await recordCriteria(f, completed.payload.launch.id)).toMatchObject({
    state: "recorded", payload: { criteriaReadScope: [expect.objectContaining({ locus: fresh.locus })] },
  });
}, timeLimit("derived43790ms"));

it("voids the old result at an unchanged locus when its criterion text changes", async () => {
  const stable = { ...marks[0]!, locus: "Success Criteria > 2" };
  const fresh = { ...marks[0]!, evidence: "source:updated-result" };
  const f = await launchCheckout({ criteria: criteria + "- [x] Keep the recorded findings.\n" });
  const { launch, pass } = await launchAndRecordCriteria(f, [...marks, stable]);
  await editArtifact(f, f.spec, f.spec.content + "\nRequire the current exact head.\n");
  await editArtifact(f, f.taskList, f.taskList.content.replace("an exact reviewed head", "the current exact head"));
  expect(await f.launch(await f.size(), "follow-up", [fresh])).toMatchObject({
    state: "recorded", payload: {
      launch: { criteria: [fresh, stable] },
      criteriaAmendment: {
        voided: [expect.objectContaining({ locus: fresh.locus })],
        affected: [expect.objectContaining({ locus: fresh.locus })],
        carriedResults: [{ launchId: launch.id, pass, loci: [stable.locus] }],
        voidedResults: [{ launchId: launch.id, pass, loci: [fresh.locus] }],
      },
    },
  });
}, timeLimit("derived43790ms"));

it("voids moved and renumbered criteria while carrying the duplicate text at its original locus", async () => {
  const numbered = { ...marks[0]!, locus: "Success Criteria > 2", evidence: "source:report" };
  const duplicate = { ...marks[0]!, locus: "Success Criteria > Existing copy > 1", evidence: "source:kept-copy" };
  const moved = { ...marks[0]!, locus: "Success Criteria > Moved > 1", evidence: "source:moved" };
  const renumbered = { ...numbered, locus: marks[0]!.locus, evidence: "source:renumbered" };
  const firstText = "- [x] The change has an exact reviewed head.\n";
  const secondText = "- [x] The review report is retained.\n";
  const existing = "\n### Existing copy\n\n" + firstText;
  const f = await launchCheckout({ criteria: criteria + secondText + existing });
  const { launch, pass } = await launchAndRecordCriteria(f, [...marks, numbered, duplicate]);
  await editArtifact(f, f.spec, f.spec.content + "\nGroup the amended obligations.\n");
  await editArtifact(f, f.taskList, f.taskList.content.replace(criteria + secondText + existing,
    "## Success Criteria\n\n" + secondText + existing + "\n### Moved\n\n" + firstText));
  expect(await f.launch(await f.size(), "follow-up", [renumbered, moved])).toMatchObject({
    state: "recorded", payload: {
      launch: { criteria: [renumbered, duplicate, moved] },
      criteriaAmendment: {
        voided: [expect.objectContaining({ locus: marks[0]?.locus }), expect.objectContaining({ locus: numbered.locus })],
        affected: [expect.objectContaining({ locus: renumbered.locus }), expect.objectContaining({ locus: moved.locus })],
        carriedResults: [{ launchId: launch.id, pass, loci: [duplicate.locus] }],
        voidedResults: [{ launchId: launch.id, pass, loci: [marks[0]?.locus, numbered.locus] }],
      },
    },
  });
}, timeLimit("derived43790ms"));

it.each(["spec", "prd", "rfc"] as const)("voids unchanged superseded text identified by a %s amendment", async part => {
  const duplicate = { ...marks[0]!, locus: "Success Criteria > 2", evidence: "source:separate-obligation" };
  const f = await launchCheckout({ layered: part !== "spec", criteria: criteria + "- [x] The change has an exact reviewed head.\n" });
  const { launch, pass } = await launchAndRecordCriteria(f, [...marks, duplicate]);
  const artifact = part === "rfc" ? f.rfc : f.spec;
  if (artifact === null) throw new Error("Expected the RFC");
  const amended = await editArtifact(f, artifact, artifact.content + supersessionLog("\u00a7 Success Criteria ¶1"));
  const superseded = { ...marks[0]!, state: "[~]" as const, evidence: "Amendment A1", deviation: "Requirement retired" };
  expect(await f.launch(await f.size(), "follow-up", [superseded])).toMatchObject({
    state: "recorded", payload: {
      launch: {
        artifacts: { design: expect.arrayContaining([{ part, version: amended.version }]), taskList: f.taskList.version },
        criteria: [superseded, duplicate],
      },
      criteriaAmendment: {
        voided: [expect.objectContaining({ locus: superseded.locus, digest: "criteria" in launch ? launch.criteria[0]?.digest : undefined })],
        affected: [expect.objectContaining({ locus: superseded.locus, digest: "criteria" in launch ? launch.criteria[0]?.digest : undefined })],
        carriedResults: [{ launchId: launch.id, pass, loci: [duplicate.locus] }],
        voidedResults: [{ launchId: launch.id, pass, loci: [superseded.locus] }],
      },
    },
  });
}, timeLimit("derived43790ms"));

it("refuses to carry evidence across an unavailable bound design version and retries after restoration", async () => {
  const f = await launchCheckout();
  const { launch } = await launchAndRecordCriteria(f);
  await editArtifact(f, f.spec, f.spec.content + "\nChange the design introduction.\n");
  const store = f.h.reference.store;
  const missing = Object.create(store) as Store;
  missing.history = async input => {
    const history = await store.history(input);
    if (input.reference.kind !== "work-item/spec" || history.status !== "ok") return history;
    return { status: "ok", result: history.result.filter(entry => entry.version !== f.spec.version) };
  };
  const sizing = await f.size();
  expect(await f.launch(sizing, "follow-up", [], undefined, undefined, { store: missing })).toMatchObject({
    error: { code: "corrupt-state", message: expect.stringContaining(f.spec.version) },
    remedy: { text: expect.stringContaining("Restore the exact artifact version") },
  });
  expect((await listReviewLaunches(store, f.owner)).map(entry => entry.value.id)).toEqual([launch.id]);
  expect(await f.launch(sizing, "follow-up", [])).toMatchObject({ state: "recorded" });
}, timeLimit("derived43790ms"));

it("refuses an ambiguous supersession reference without changing the prior launch or pass and retries after repair", async () => {
  const second = { ...marks[0]!, locus: "Success Criteria > 2" };
  const f = await launchCheckout({ criteria: criteria + "- [x] Keep the recorded findings.\n" });
  const { launch, pass } = await launchAndRecordCriteria(f, [...marks, second]);
  const amended = await editArtifact(f, f.spec, f.spec.content
    + supersessionLog("\u00a7 Success Criteria ¶1 or \u00a7 Success Criteria ¶2"));
  const superseded = { ...marks[0]!, state: "[~]" as const, evidence: "Amendment A1", deviation: "Requirement retired" };
  expect(await f.launch(await f.size(), "follow-up", [superseded])).toMatchObject({
    error: { code: "invalid-input", message: expect.stringContaining("does not identify one prior criterion") },
    remedy: { text: expect.stringContaining("exact earlier Success Criteria") },
  });
  expect((await listReviewLaunches(f.h.reference.store, f.owner)).map(entry => entry.value.id)).toEqual([launch.id]);
  await editArtifact(f, amended, f.spec.content + supersessionLog("\u00a7 Success Criteria ¶1"));
  expect(await f.launch(await f.size(), "follow-up", [superseded])).toMatchObject({
    state: "recorded", payload: { criteriaAmendment: { voidedResults: [{ launchId: launch.id, pass, loci: [superseded.locus] }] } },
  });
}, timeLimit("derived43790ms"));

it("requires the task-list locus when the amendment's section reference can point into the specification", async () => {
  const f = await launchCheckout();
  const initialSpec = await editArtifact(f, f.spec, f.spec.content + "\n## Success Criteria\n\nThe overall report is useful.\n");
  const { launch, pass } = await launchAndRecordCriteria(f);
  const ambiguous = await editArtifact(f, initialSpec, initialSpec.content + supersessionLog("\u00a7 Success Criteria ¶1"));
  const superseded = { ...marks[0]!, state: "[~]" as const, evidence: "Amendment A1", deviation: "Requirement retired" };
  expect(await f.launch(await f.size(), "follow-up", [superseded])).toMatchObject({
    error: { code: "invalid-input", message: expect.stringContaining("could also refer to the design") },
  });
  expect((await listReviewLaunches(f.h.reference.store, f.owner)).map(entry => entry.value.id)).toEqual([launch.id]);
  await editArtifact(f, ambiguous, initialSpec.content + supersessionLog(superseded.locus));
  expect(await f.launch(await f.size(), "follow-up", [superseded])).toMatchObject({
    state: "recorded", payload: { criteriaAmendment: { voidedResults: [{ launchId: launch.id, pass, loci: [superseded.locus] }] } },
  });
}, timeLimit("derived43790ms"));

it("carries every criterion through unrelated design prose without opening another criteria read", async () => {
  const f = await launchCheckout();
  const { launch, pass } = await launchAndRecordCriteria(f);
  await editArtifact(f, f.spec, f.spec.content + "\nReword the introduction.\n");
  const updated = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size(), "follow-up", []));
  expect(updated.payload).toMatchObject({
    launch: { criteria: marks },
    criteriaAmendment: {
      previousLaunchId: launch.id, affected: [], voided: [], voidedResults: [],
      carriedResults: [{ launchId: launch.id, pass, loci: [marks[0]?.locus] }],
    },
  });
  expect(updated.payload.launch).not.toHaveProperty("criteriaRead");
}, timeLimit("derived43790ms"));

it("reports author marks as the only check of affected criteria when no criteria reader is available", async () => {
  const f = await launchCheckout();
  const { launch, pass } = await launchAndRecordCriteria(f);
  const superseded = { ...marks[0]!, state: "[~]" as const, evidence: "Amendment A1", deviation: "Requirement retired" };
  await editArtifact(f, f.spec, f.spec.content + supersessionLog("\u00a7 Success Criteria ¶1"));
  const result = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size(), "follow-up", [superseded], undefined,
    undefined, { criteriaReaderUnavailable: true }));
  expect(result.payload).toMatchObject({
    launch: { criteria: [superseded], skippedReads: expect.arrayContaining([{ read: "criteria", reason: "no-reader" }]) },
    criteriaAmendment: { marksOnly: true, voidedResults: [{ launchId: launch.id, pass, loci: [superseded.locus] }] },
  });
  expect(result.payload.launch).not.toHaveProperty("criteriaRead");
  expect(await recordCriteria(f, result.payload.launch.id)).toMatchObject({
    error: { code: "invalid-input", message: expect.stringContaining("did not admit a criteria read") },
  });
}, timeLimit("derived43790ms"));

it("records the bounded scope after a later edit and carries only that result into a successive amendment", async () => {
  const stable = { ...marks[0]!, locus: "Success Criteria > 2", evidence: "source:reported-findings" };
  const firstNew = { ...marks[0]!, evidence: "source:updated-result" };
  const secondNew = { ...stable, evidence: "source:updated-findings" };
  const f = await launchCheckout({ criteria: criteria + "- [x] Keep the recorded findings.\n" });
  const first = await launchAndRecordCriteria(f, [...marks, stable]);
  const amendedSpec = await editArtifact(f, f.spec, f.spec.content + "\nRequire the current exact head.\n");
  const amendedTasks = await editArtifact(f, f.taskList, f.taskList.content.replace("an exact reviewed head", "the current exact head"));
  const bounded = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size(), "follow-up", [firstNew])).payload;
  expect(bounded.launch.id).not.toBe(first.launch.id);
  expect(bounded).toMatchObject({
    launch: { binding: first.launch.binding, criteriaRead: { diffBaseSha: await f.git("rev-parse", "HEAD^") } },
    criteriaAmendment: { affected: [expect.objectContaining({ locus: firstNew.locus })], marksOnly: false },
  });
  await editArtifact(f, amendedSpec, amendedSpec.content + "\nRequire the complete set of findings.\n");
  await editArtifact(f, amendedTasks, amendedTasks.content.replace("the recorded findings", "all recorded findings"));
  const recorded = await recordCriteria(f, bounded.launch.id);
  expect(recorded).toMatchObject({
    state: "recorded", payload: { criteriaReadScope: bounded.criteriaAmendment?.affected },
  });
  const { payload: { key } } = ReviewAdversarialRecordEnvelopeSchema.parse(recorded);
  expect(await readCriteria(f, recorded)).toMatchObject({
    launchId: bounded.launch.id, artifacts: { taskList: amendedTasks.version },
  });
  expect(await recordCriteria(f, bounded.launch.id)).toEqual(recorded);
  expect(await f.launch(await f.size(), "follow-up", [secondNew])).toMatchObject({
    state: "recorded", payload: {
      launch: { criteria: [firstNew, secondNew] },
      criteriaAmendment: {
        affected: [expect.objectContaining({ locus: secondNew.locus })],
        voidedResults: [{ launchId: first.launch.id, pass: first.pass, loci: [secondNew.locus] }],
        carriedResults: [{ launchId: bounded.launch.id, pass: key.number, loci: [firstNew.locus] }],
      },
    },
  });
}, timeLimit("derived43790ms"));

it("carries no result for a locus whose text changed in an intervening task-list launch", async () => {
  const f = await launchCheckout();
  await launchAndRecordCriteria(f);
  const updated = await editArtifact(f, f.taskList, f.taskList.content.replace("an exact reviewed head", "the current exact head"));
  const revised = { ...marks[0]!, evidence: "source:new-head-check" };
  const intermediate = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size(), "criteria-walk", [revised]));
  await editArtifact(f, f.spec, f.spec.content + "\nRequire the report to be retained.\n");
  await editArtifact(f, updated, updated.content + "- [x] The report is retained.\n");
  const added = { ...marks[0]!, locus: "Success Criteria > 2" };
  expect(await f.launch(await f.size(), "follow-up", [added])).toMatchObject({
    state: "recorded", payload: { criteriaAmendment: {
      previousLaunchId: intermediate.payload.launch.id, affected: [expect.objectContaining({ locus: added.locus })],
      voidedResults: [], carriedResults: [],
    } },
  });
}, timeLimit("derived43790ms"));

it("keeps the completed code pass and reports the design versions supplied to it before the amendment", async () => {
  const f = await launchCheckout();
  const directory = join(f.h.native.cwd, ".arc/system");
  await mkdir(directory, { recursive: true });
  const config = join(directory, "arc-config.yml");
  await writeFile(config, "review.standard_sources: [delegated-agent]\n");
  const sizing = ReviewChunkingResolveEnvelopeSchema.parse(await f.size());
  const outcome = ReviewOutcomeSchema.parse(localOutcome({ target: sizing.payload.target,
    outcome: "findings", findings: [{ findingId: "F1", sourceOrdinal: 1, severity: "major", locus: "source:1", evidenceUrlOrId: "review:F1" }] }));
  const requestId = reviewOutcomeLaunchRequestId(outcome);
  if (requestId === null) throw new Error("Expected a local code request");
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(await recordReviewLaunch({
    schemaVersion: 1, ...launchSizing(sizing), purpose: "criteria-walk", marks,
  }, f.h.native, { target: sizing.payload.target, codeRead: { kind: "local", orderedRead: null, requestId,
    logicalPass: outcome.logicalPass, retryGeneration: 0, baseTipSha: sizing.payload.target.diffBaseSha } }));
  const outcomes = createReviewOutcomePort(f.h.reference.store, f.owner);
  const original = await outcomes.create(outcome);
  await recordCriteria(f, launch.id);
  await editArtifact(f, f.spec, f.spec.content + "\nRequire a retained review report.\n");
  await editArtifact(f, f.taskList, f.taskList.content + "- [x] The report is retained.\n");
  await writeFile(config, "review.standard_sources: [codex-pr]\n");
  const added = { ...marks[0]!, locus: "Success Criteria > 2" };
  const amended = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size(), "follow-up", [added])).payload.launch;
  const recorded = await recordCriteria(f, amended.id);
  expect(recorded).toMatchObject({ state: "recorded", payload: { earlierCodePasses: [{
    launchId: launch.id, attemptId: outcome.attemptId, kind: "local", design: [{ part: "spec", version: f.spec.version }],
  }] } });
  expect(amended).not.toHaveProperty("codeRead");
  expect(amended).not.toHaveProperty("owedCodeRead");
  expect(amended).not.toHaveProperty("supersedes");
  expect(await outcomes.read(outcome.attemptId)).toEqual(original);
}, timeLimit("derived43790ms"));

it.each([false, true])("reports a hosted code pass's committed review copy from its diff (%s)", async hasCopy => {
  const f = await launchCheckout();
  const { cwd } = f.h.native;
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"), "review.standard_sources: [codex-pr]\n");
  if (hasCopy) {
    const path = resolveWorkUnitSpecExportPath(f.owner.name);
    await mkdir(dirname(join(cwd, path)), { recursive: true });
    await writeFile(join(cwd, path), f.spec.content);
    await f.git("add", "--", path);
    await f.git("commit", "-m", "Export the specification");
  }
  const sizing = ReviewChunkingResolveEnvelopeSchema.parse(await f.size());
  const target = sizing.payload.target;
  const outcome = ReviewOutcomeSchema.parse(hostedOutcome({ repositoryId: project, reviewTarget: target, provider: "codex-pr",
    target: { repository: "owner/repository", pullRequest: 42, headSha: target.headSha } }));
  const requestId = reviewOutcomeLaunchRequestId(outcome);
  if (requestId === null) throw new Error("Expected a hosted code request");
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(await recordReviewLaunch({
    schemaVersion: 1, ...launchSizing(sizing), purpose: "criteria-walk", marks,
  }, f.h.native, { target, codeRead: { kind: "hosted", requestId, logicalPass: outcome.logicalPass, retryGeneration: 0,
    admission: { headSha: target.headSha, admittedBase: target.baseRef, earlierStartingPoint: null,
      observation: { baseTipSha: target.diffBaseSha, mergeBaseSha: target.diffBaseSha, pullRequestBase: target.baseRef } } } }));
  await createReviewOutcomePort(f.h.reference.store, f.owner).create(outcome);
  await recordCriteria(f, launch.id);
  await editArtifact(f, f.spec, f.spec.content + "\nRequire a retained review report.\n");
  await editArtifact(f, f.taskList, f.taskList.content + "- [x] The report is retained.\n");
  const amendment = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size(), "follow-up",
    [{ ...marks[0]!, locus: "Success Criteria > 2" }]));
  const recorded = ReviewAdversarialRecordEnvelopeSchema.parse(await recordCriteria(f, amendment.payload.launch.id));
  expect(recorded.payload.earlierCodePasses).toEqual([
    { launchId: launch.id, attemptId: outcome.attemptId, kind: "hosted", reviewCopyInDiff: hasCopy ? "held" : "not-held" },
  ]);
}, timeLimit("derived43790ms"));

it("distinguishes a removed design copy from an unreadable admitted comparison", async () => {
  const f = await launchCheckout();
  const path = resolveWorkUnitSpecExportPath(f.owner.name);
  const file = join(f.h.native.cwd, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, f.spec.content);
  await f.git("add", "--", path);
  await f.git("commit", "-m", "Export the design copy");
  const diffBaseSha = await f.git("rev-parse", "HEAD");
  await f.git("rm", "--", path);
  await f.git("commit", "-m", "Remove the design copy");
  const headSha = await f.git("rev-parse", "HEAD");
  await expect(Promise.all([
    readReviewCopyInDiff(f.h.native, f.owner.name, { diffBaseSha, headSha }),
    readReviewCopyInDiff(f.h.native, f.owner.name, { diffBaseSha: "a".repeat(40), headSha }),
  ])).resolves.toEqual(["not-held", "could-not-read"]);
}, timeLimit("derived43790ms"));

it("replays an approved criteria pass after interruption and refuses a changed replay", async () => {
  const f = await launchCheckout();
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size()));
  const recorded = ReviewAdversarialRecordEnvelopeSchema.parse(await recordCriteria(f, launch.id));
  const storedVersion = await f.h.reference.store.version();
  expect(await recordCriteria(f, launch.id)).toEqual(recorded);
  expect(await recordCriteria(f, launch.id, { report: "A different result." })).toMatchObject({
    error: { code: "invalid-input", message: expect.stringContaining("already recorded") },
  });
  expect(await f.h.reference.store.version()).toEqual(storedVersion);
}, timeLimit("derived43790ms"));

it("still requires over-cap approval for an ordinary criteria read with a base observation", async () => {
  const f = await launchCheckout();
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size()));
  expect(JSON.stringify(await recordCriteria(f, launch.id, { pass: { number: 2, cap: 1 } })))
    .toMatch(/over-cap/iu);
}, timeLimit("derived43790ms"));

it("records a bounded criteria fix read above the cap under its own key", async () => {
  const f = await launchCheckout();
  const sizing = await f.size();
  const first = ReviewLaunchEnvelopeSchema.parse(await f.launch(sizing)).payload.launch;
  const approved = ReviewAdversarialRecordEnvelopeSchema.parse(await recordCriteria(f, first.id, {
    pass: { number: 1, cap: 1 },
    dispositions: [{ findingId: "F1", action: "fix", account: "Correct the source." }],
  }));
  const boundedLaunch = await f.launch(sizing, "follow-up", marks, undefined, approved.payload.key.number);
  expect(boundedLaunch).toMatchObject({ state: "recorded" });
  const reread = ReviewLaunchEnvelopeSchema.parse(boundedLaunch);
  expect(reread.payload.launch).toMatchObject({ criteriaRead: { fixesOf: approved.payload.key.number } });
  const boundedPass = await recordCriteria(f, reread.payload.launch.id, {
    pass: { number: 2, cap: 1 }, dispositions: [],
  });
  expect(boundedPass).toMatchObject({ state: "recorded" });
  const result = ReviewAdversarialRecordEnvelopeSchema.parse(boundedPass);
  expect(result.payload.key).not.toEqual(approved.payload.key);
  expect(await readCriteria(f, result)).toMatchObject({
    launchId: reread.payload.launch.id, pass: { number: 2, cap: 1 }, overCapApproval: null,
  });
}, timeLimit("derived43790ms"));

it("keeps the approved criteria fix outstanding with code review off", async () => {
  const f = await launchCheckout();
  const directory = join(f.h.native.cwd, ".arc/system");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "arc-config.yml"), "branch.base: main\nreview.standard_sources: []\n");
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size()));
  const approval = ReviewAdversarialRecordEnvelopeSchema.parse(await recordCriteria(f, launch.id, {
    dispositions: [{ findingId: "F1", action: "fix", account: "Correct the source." }],
  }));
  expect(await resolveLaunchClosure(f)).toMatchObject({
    state: "closure-open",
    closure: { blockers: [{ kind: "criteria-fix-unperformed", launchId: launch.id,
      pass: approval.payload.key.number, findingIds: ["F1"] }] },
  });
}, timeLimit("derived43790ms"));

it("requires the bounded criteria read after the code sources are removed", async () => {
  const f = await launchCheckout();
  const directory = join(f.h.native.cwd, ".arc/system");
  await mkdir(directory, { recursive: true });
  const config = join(directory, "arc-config.yml");
  await writeFile(config, "branch.base: main\nreview.standard_sources: [delegated-agent]\n");
  const first = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size())).payload.launch;
  const approval = ReviewAdversarialRecordEnvelopeSchema.parse(await recordCriteria(f, first.id, {
    dispositions: [{ findingId: "F1", action: "fix", account: "Correct the source." }],
  }));
  const pass = approval.payload.key.number;
  await writeFile(config, "branch.base: main\nreview.standard_sources: []\n");
  await f.git("commit", "--allow-empty", "-m", "Make the criteria fix");
  const fixed = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size(), "follow-up", marks, undefined,
    undefined, { criteriaFixWitness: { pass, findingIds: ["F1"] } })).payload.launch;
  await readCriteria(f, await recordCriteria(f, fixed.id));
  expect(await resolveLaunchClosure(f)).toMatchObject({
    state: "closure-open", closure: { blockers: [{ kind: "criteria-fix-read-owed", pass, findingIds: ["F1"] }] },
  });
  const bounded = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size(), "follow-up", marks, undefined, pass)).payload.launch;
  expect(bounded).toMatchObject({ criteriaRead: { fixesOf: pass } });
  await readCriteria(f, await recordCriteria(f, bounded.id));
  expect(await resolveLaunchClosure(f)).toMatchObject({ state: "no-op", closure: { blockers: [] } });
}, timeLimit("derived43790ms"));

it("witnesses approved criteria fixes against the recorded diff base after base takes the read head", async () => {
  const f = await launchCheckout();
  const readHead = await f.git("rev-parse", "HEAD");
  const diffBaseSha = await f.git("rev-parse", "HEAD^");
  const first = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size())).payload.launch;
  const approved = ReviewAdversarialRecordEnvelopeSchema.parse(await recordCriteria(f, first.id, {
    dispositions: [{ findingId: "F1", action: "fix", account: "Correct the source." }],
  }));
  const pass = approved.payload.key.number;
  await f.git("update-ref", "refs/remotes/origin/main", readHead);
  await f.git("commit", "--allow-empty", "-m", "Perform the approved fix");
  const fixHead = await f.git("rev-parse", "HEAD");
  expect(await f.launch(await f.size(), "follow-up", marks, undefined, pass, { criteriaFixWitness: { pass, findingIds: ["F1"] } }))
    .toMatchObject({ state: "recorded", payload: { launch: {
      binding: { singleton: { headSha: fixHead } },
      criteriaRead: { fixesOf: pass, diffBaseSha: readHead },
      criteriaFixWitness: { pass, findingIds: ["F1"], readHeadSha: readHead, diffBaseSha },
    } } });
}, timeLimit("derived43790ms"));

it("retains the first criteria fix witness after an unrelated commit and a resumed launch", async () => {
  const f = await launchCheckout();
  const directory = join(f.h.native.cwd, ".arc/system");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "arc-config.yml"), "branch.base: main\nreview.standard_sources: []\n");
  const first = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size())).payload.launch;
  const approved = ReviewAdversarialRecordEnvelopeSchema.parse(await recordCriteria(f, first.id, {
    dispositions: [{ findingId: "F1", action: "fix", account: "Correct the source." }],
  }));
  const pass = approved.payload.key.number;
  const witness = { criteriaFixWitness: { pass, findingIds: ["F1"] } };
  await f.git("commit", "--allow-empty", "-m", "Perform the approved fix");
  const fixed = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size(), "follow-up", marks, undefined, pass, witness));
  await f.git("commit", "--allow-empty", "-m", "Add unrelated work");
  const sizing = await f.size();
  expect(JSON.stringify(await f.launch(sizing, "follow-up", marks, undefined, pass, witness)))
    .toContain("already witnessed");
  const rerun = await f.launch(sizing, "follow-up", marks, undefined, pass);
  expect(rerun).toMatchObject({
    state: "recorded", payload: { launch: { criteriaRead: { fixesOf: pass } } },
  });
  const resumed = ReviewLaunchEnvelopeSchema.parse(rerun).payload.launch;
  await readCriteria(f, await recordCriteria(f, resumed.id));
  expect(await resolveLaunchClosure(f)).toMatchObject({ state: "no-op", closure: { blockers: [] } });
  const history = await listReviewLaunches(f.h.reference.store, f.owner);
  expect(history.filter(({ value }) => "criteriaFixWitness" in value && value.criteriaFixWitness !== undefined)
    .map(({ value }) => value.id)).toEqual([fixed.payload.launch.id]);
}, timeLimit("derived43790ms"));

it("keeps the criteria fix witness when its bounded reader cannot run", async () => {
  const f = await launchCheckout();
  const readHeadSha = await f.git("rev-parse", "HEAD");
  const first = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size())).payload.launch;
  const approved = ReviewAdversarialRecordEnvelopeSchema.parse(await recordCriteria(f, first.id, {
    dispositions: [{ findingId: "F1", action: "fix", account: "Correct the source." }],
  }));
  const pass = approved.payload.key.number;
  await f.git("commit", "--allow-empty", "-m", "Perform the approved fix");
  const headSha = await f.git("rev-parse", "HEAD");
  const result = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size(), "follow-up", marks, undefined, pass, {
    criteriaReaderUnavailable: true, criteriaFixWitness: { pass, findingIds: ["F1"] },
  }));
  const history = await listReviewLaunches(f.h.reference.store, f.owner);
  expect(history.find(record => record.value.id === result.payload.launch.id)?.value).toMatchObject({
    binding: { singleton: { headSha } },
    skippedReads: expect.arrayContaining([{ read: "criteria", reason: "no-reader" }]),
    criteriaFixWitness: { pass, findingIds: ["F1"], readHeadSha },
  });
  expect(result.payload.launch).not.toHaveProperty("criteriaRead");
}, timeLimit("derived43790ms"));

it("records why each read was skipped while retaining the head and marks", async () => {
  const f = await launchCheckout();
  const root = f.h.native.cwd;
  await mkdir(join(root, ".arc/system"), { recursive: true });
  await writeFile(join(root, ".arc/system/arc-config.yml"), "review.standard_sources: []\n");
  const result = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size(), "criteria-walk", marks, undefined,
    undefined, { criteriaReaderUnavailable: true }));
  expect(result).toMatchObject({
    diagnostics: [expect.objectContaining({ code: "no-review-reads" })],
    payload: { launch: {
      binding: { singleton: { headSha: await f.git("rev-parse", "HEAD") } }, criteria: marks,
      skippedReads: [{ read: "criteria", reason: "no-reader" }, { read: "code", reason: "review-off" }],
    } },
  });
  expect(result.payload.launch).not.toHaveProperty("criteriaRead");
}, timeLimit("derived43790ms"));

it("keeps the routed pull-request sources in the owed entry after configuration is emptied", async () => {
  const f = await launchCheckout();
  const directory = join(f.h.native.cwd, ".arc/system");
  await mkdir(directory, { recursive: true });
  const config = join(directory, "arc-config.yml");
  const sources = ["codex-pr", "coderabbit-pr", "delegated-agent"];
  await writeFile(config, `review.standard_sources: [${sources.join(", ")}]\n`);
  const result = await f.launch(await f.size());
  expect(result).toMatchObject({ state: "recorded", payload: { launch: { owedCodeRead: { sources } } } });
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(result);
  await writeFile(config, "review.standard_sources: []\n");
  expect((await readReviewLaunch(f.h.reference.store, f.owner, launch.id))?.value)
    .toMatchObject({ owedCodeRead: { sources } });
}, timeLimit("derived43790ms"));

async function retainedHostedReview(sources = ["coderabbit-pr", "codex-pr"]) {
  const f = await launchCheckout();
  const { cwd } = f.h.native;
  const directory = join(cwd, ".arc/system");
  await mkdir(directory, { recursive: true });
  const config = join(directory, "arc-config.yml");
  await writeFile(config, `branch.base: main\nreview.standard_sources: [${sources.join(", ")}]\n`);
  const launch = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size())).payload.launch;
  expect(launch.owedCodeRead).toEqual({ sources });
  await readCriteria(f, await recordCriteria(f, launch.id));
  await writeFile(config, "branch.base: main\nreview.standard_sources: []\n");
  await f.git("add", ".arc/system/arc-config.yml");
  await f.git("commit", "-m", "Turn off new code review routes");
  const headSha = await f.git("rev-parse", "HEAD");
  const request = { ...responsePolicyRequestFixture({ headSha, pullRequest: 42 }), completedPasses: 0, attempts: [] };
  const resolve = async () => {
    const output: string[] = [];
    await handleReviewResolve("-", { resolveRoot: () => cwd, readText: async () => JSON.stringify(request),
      write: value => output.push(value), setExitCode: () => {} }, undefined, f.h.native);
    return JSON.parse(output.join("")) as unknown;
  };
  return { ...f, resolve, launch };
}

it("resolves a pull-request review on its owed source order after sources are turned off", async () => {
  const { resolve, launch } = await retainedHostedReview();
  expect(await resolve()).toMatchObject({ state: "ready", nextAction: "hosted-request",
    payload: { sourceId: "coderabbit-pr", pass: 1 }, closure: { blockers: [],
      owedOnPullRequest: { launchId: launch.id, sources: ["coderabbit-pr", "codex-pr"] } } });
}, timeLimit("derived43790ms"));

it("keeps the pull-request route owed while its launched local fallback is unconfirmed", async () => {
  const sources = ["coderabbit-pr", "delegated-agent"];
  const { h, owner, launch, resolve } = await retainedHostedReview(sources);
  if (!("artifacts" in launch) || launch.binding.kind !== "singleton") throw new Error("Expected a singleton launch");
  const target = await deriveLocalReviewTarget({ ...h.native, repositoryId: project, baseRef: "main" });
  const outcome = ReviewOutcomeSchema.parse(localOutcome({ target }));
  const requestId = reviewOutcomeLaunchRequestId(outcome);
  if (requestId === null) throw new Error("Expected a local request");
  const id = randomUUID();
  const store = h.reference.store;
  await createReviewLaunch(store, owner, { schemaVersion: 1, id, repositoryId: project, criteria: launch.criteria,
    artifacts: launch.artifacts, recordedAt: new Date(Date.parse(launch.recordedAt) + 1).toISOString(),
    binding: { kind: "singleton", singleton: { ...launch.binding.singleton, headSha: target.headSha } },
    codeRead: { kind: "local", orderedRead: null, logicalPass: 1, retryGeneration: 0, requestId, baseTipSha: target.diffBaseSha } }, []);
  await createReviewOutcomePort(store, owner).create(outcome);
  expect(await resolve()).toMatchObject({ state: "closure-open", closure: {
    blockers: [{ kind: "code-read-pending", launchId: id }], owedOnPullRequest: { launchId: launch.id, sources },
  } });
}, timeLimit("derived43790ms"));

it("honors an accepted stop for a retained hosted route after sources are turned off", async () => {
  const f = await retainedHostedReview();
  await recordStopWithoutFixes(f);
  expect(await f.resolve()).toMatchObject({ state: "owner-accepted", nextAction: "none" });
}, timeLimit("derived43790ms"));

async function recordStopWithoutFixes(f: Pick<Awaited<ReturnType<typeof launchCheckout>>, "h" | "git">) {
  await f.git("config", "arc.identity", "test-user");
  const offer = await runStop(f, { schemaVersion: 1, action: "offer" });
  expect(offer).toMatchObject({ state: "offered" });
  expect(await runStop(f, { schemaVersion: 1, action: "accept", offerReference: offer.payload.offerReference, judgment: {
    mode: "owner-accepted", reason: "Proceed without the routed review.", covers: "The code pass.",
  } })).toMatchObject({ state: "owner-accepted" });
}

it("refuses a relayed stop on resolve and directs the caller to the typed stop", async () => {
  const f = await launchCheckout();
  const config = join(f.h.native.cwd, ".arc/system/arc-config.yml");
  await mkdir(dirname(config), { recursive: true });
  await writeFile(config, "branch.base: main\nreview.standard_sources: [delegated-agent]\n");
  await f.git("add", ".arc/system/arc-config.yml");
  await f.git("commit", "-m", "Route standard review");
  const result = await resolveLaunchClosure(f, { terminus: { schemaVersion: 1, semanticsVersion: "review-terminus/v1",
    kind: "owner-accepted", lane: "standard", acceptedBy: "test-user", completedPasses: 0 } });
  expect(result).toMatchObject({ error: { code: "invalid-input" },
    remedy: { argv: ["arc", "review", "stop", "--schema"] } });
  await recordStopWithoutFixes(f);
  expect(await resolveLaunchClosure(f)).toMatchObject({ state: "owner-accepted" });
}, timeLimit("derived43790ms"));

it("holds a routed review with no reader until its exact accepted stop is recorded", async () => {
  const f = await launchCheckout();
  const directory = join(f.h.native.cwd, ".arc/system");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "arc-config.yml"), "branch.base: main\nreview.standard_sources: [delegated-agent]\n");
  await f.git("add", ".arc/system/arc-config.yml");
  await f.git("commit", "-m", "Route code review");
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size(), "follow-up",
    marks, undefined, undefined, { criteriaReaderUnavailable: true, localCodeReaderUnavailable: true }));
  expect(await resolveLaunchClosure(f)).toMatchObject({ state: "closure-open",
    closure: { blockers: [{ kind: "code-reader-unavailable", launchId: launch.id }] } });
  await f.git("commit", "--allow-empty", "-m", "Advance while the routed reviewer is unavailable");
  expect(await resolveLaunchClosure(f)).toMatchObject({ state: "closure-open",
    closure: { blockers: [{ kind: "code-reader-unavailable", launchId: launch.id }], retired: [] } });
  const target = await deriveLocalReviewTarget({ ...f.h.native, repositoryId: project, baseRef: "main" });
  await createReviewDecisionPort(f.h.reference.store, f.owner).create({ schemaVersion: 1,
    subject: { lineage: { kind: "head-bound", vehicleKind: "review-target", vehicleIdentity: target.targetId, headSha: target.headSha },
      headSha: target.headSha, subjectDigest: target.targetId },
    lane: "standard", choice: { kind: "terminus" }, decidedBy: "andrew", decidedAt: new Date().toISOString(),
    basis: { passCount: 0 },
  });
  expect(await resolveLaunchClosure(f)).toMatchObject({ state: "closure-open",
    closure: { blockers: [{ kind: "code-reader-unavailable", launchId: launch.id }] } });
  await recordStopWithoutFixes(f);
  expect(await resolveLaunchClosure(f)).toMatchObject({ state: "owner-accepted", closure: { blockers: [] } });
}, timeLimit("derived43790ms"));

it("owes a hosted read after explicitly choosing whole-target on a change that trips sizing", async () => {
  const f = await launchCheckout();
  const { cwd } = f.h.native;
  const directory = join(cwd, ".arc/system");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "arc-config.yml"),
    "review.standard_sources: [codex-pr, delegated-agent]\nchangeset.advisory_threshold_lines: 1\n");
  await writeFile(join(cwd, "source.ts"), "export const changed = true;\n");
  await f.git("add", "source.ts");
  await f.git("commit", "-m", "Change reviewable source");
  const chunked = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size("chunked"), "criteria-walk",
    marks, undefined, undefined, { localCodeReaderUnavailable: true }));
  expect(chunked).toMatchObject({ state: "recorded", payload: {
    chunkedCodeRead: { hostedSources: ["codex-pr"], recoverLocalReader: true, acceptedStop: true },
    launch: { skippedReads: [{ read: "code", reason: "no-reader" }] },
  } });
  if (chunked.state !== "recorded") throw new Error("Expected the criteria launch");
  expect(chunked.payload.launch).not.toHaveProperty("owedCodeRead");
  const sizing = await f.size("whole-target");
  expect(sizing).toMatchObject({ state: "scope-selected" });
  expect(await f.launch(sizing)).toMatchObject({ state: "recorded", payload: { launch: {
    owedCodeRead: { sources: ["codex-pr", "delegated-agent"] },
  } } });
}, timeLimit("derived43790ms"));

it("owes a whole-target read on the pull request when the local reader is unavailable", async () => {
  const f = await launchCheckout();
  const directory = join(f.h.native.cwd, ".arc/system");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "arc-config.yml"), "review.standard_sources: [delegated-agent, codex-pr, coderabbit-pr]\n");
  expect(await f.launch(await f.size(), "criteria-walk", marks, undefined, undefined, { localCodeReaderUnavailable: true }))
    .toMatchObject({ state: "recorded", payload: { launch: {
      owedCodeRead: { sources: ["codex-pr", "coderabbit-pr"] },
    } } });
}, timeLimit("derived43790ms"));

it("records the ordered source suffix when a hosted source is chosen explicitly", async () => {
  const f = await launchCheckout();
  const directory = join(f.h.native.cwd, ".arc/system");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "arc-config.yml"), "review.standard_sources: [delegated-agent, codex-pr, coderabbit-pr]\n");
  expect(await f.launch(await f.size(), "criteria-walk", marks, undefined, undefined, { codeSource: "codex-pr" }))
    .toMatchObject({ state: "recorded", payload: { launch: {
      owedCodeRead: { sources: ["codex-pr", "coderabbit-pr"] },
    } } });
}, timeLimit("derived43790ms"));

it.each(["[]", "[delegated-agent]"])("reports an Errand with no admitted read without publishing a launch (%s)", async sources => {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd, exec } = h.native;
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const base = await git("rev-parse", "HEAD");
  const errandBranch = "chore/repair";
  const claimId = "1".repeat(32);
  await git("switch", "-c", errandBranch);
  await git("commit", "--allow-empty", "-m", "Implement repair");
  const headSha = await git("rev-parse", "HEAD");
  await h.reference.seedProject(project);
  const errand = TransientIdentityRecordSchema.parse({ version: 3, kind: "errand", purpose: "errand", slug: "repair",
    claimId, intent: "Repair one issue", owner: "andrew", origin: "description", originEntry: null, branch: errandBranch,
    state: "open", savedHead: null, changeRequest: null, createdAt: "2026-12-16T18:00:00Z", updatedAt: "2026-12-16T18:00:00Z" });
  if (errand.kind !== "errand") throw new Error("Expected the Errand");
  const { reference: { owner } } = await h.reference.seedErrand(errand);
  await writeWorktreeMarker(cwd, { spawnedByArc: false, spawningIdentity: "andrew",
    createdAt: errand.createdAt, provisioning: "ready", createdFor: { kind: "errand", slug: errand.slug, claimId } });
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"), `review.standard_sources: ${sources}\n`);
  const invoke = async (handler: typeof handleReviewLaunch | typeof handleReviewChunkingResolve, input: unknown) => {
    const output: string[] = [];
    const boundary = { resolveRoot: () => cwd, readText: async () => JSON.stringify(input),
      write: (value: string) => output.push(value), setExitCode: () => {} };
    await handler("-", boundary, undefined, h.native);
    return JSON.parse(output.join("")) as unknown;
  };
  const sizing = await invoke(handleReviewChunkingResolve, { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: base, headSha } });
  expect(sizing).toMatchObject({ payload: { launchBasis: { kind: "errand", owner } } });
  const launched = await invoke(handleReviewLaunch, { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", marks: [] });
  expect(launched, JSON.stringify(launched))
    .toMatchObject({ state: "no-reads", diagnostics: [expect.objectContaining({ code: "no-review-reads" })] });
  expect(await listReviewLaunches(h.reference.store, owner)).toEqual([]);
}, timeLimit("derived43790ms"));

it("publishes a prepared hosted look only after authority passes and before pending admission", async () => {
  const f = await launchCheckout();
  const directory = join(f.h.native.cwd, ".arc/system");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "arc-config.yml"), "review.standard_sources: [codex-pr]\n");
  const sizing = ReviewChunkingResolveEnvelopeSchema.parse(await f.size());
  const request = ReviewLaunchRequestSchema.parse({ schemaVersion: 1, ...launchSizing(sizing), purpose: "criteria-walk", marks });
  const reviewTarget = sizing.payload.target;
  const { admission: terms } = createHostedHandleFixture({ repositoryId: project, reviewTarget, provider: "codex-pr",
    target: { repository: "owner/repository", pullRequest: 42, headSha: reviewTarget.headSha } });
  const { family } = createReviewCompositionContext({ ...f.h.native, workItem: f.owner });
  if (family.mode !== "stored") throw new Error("Expected the native launch owner");
  const { inFlight, outcomes } = family.ports;
  const prepared = { repositoryId: project, lineage: terms.lineage, reviewTarget, requirement: terms.requirement,
    request: { schemaVersion: 1 as const, target: terms.target, coverage: terms.requestedCoverage, provider: terms.sourceId },
    actorIdentity: terms.actorIdentity, readPassClaims: () => inFlight.readReviewPassClaims(), now: new Date().toISOString(),
    publishLaunch: async (admission: typeof terms) => {
      expect(await inFlight.readReviewPassClaims()).toEqual([]);
      await recordReviewLaunch(request, f.h.native, { target: reviewTarget, codeRead: { kind: "hosted",
        admission: { headSha: reviewTarget.headSha, admittedBase: reviewTarget.baseRef, earlierStartingPoint: null,
          observation: { baseTipSha: reviewTarget.diffBaseSha, mergeBaseSha: reviewTarget.diffBaseSha,
            pullRequestBase: reviewTarget.baseRef } }, logicalPass: admission.logicalPass, retryGeneration: 0,
        requestId: reviewLaunchRequestId({ kind: "hosted", hostedAdmissionId: admission.admissionId,
          logicalPass: admission.logicalPass, retryGeneration: 0 }) } });
    } };
  await expect(recordHostedRequestAdmission(inFlight, { ...prepared,
    authorizeCapacity: async () => { throw new Error("The prepared request was refused"); } }))
    .rejects.toThrow("The prepared request was refused");
  expect(await listReviewLaunches(f.h.reference.store, f.owner)).toEqual([]);
  const admitted = await recordHostedRequestAdmission(inFlight, { ...prepared, authorizeCapacity: async () => {} });
  if (admitted.state !== "admitted") throw new Error("Expected the prepared hosted admission");
  const { admission } = admitted;
  const [launch] = await listReviewLaunches(f.h.reference.store, f.owner);
  expect(launch?.value).toMatchObject({ codeRead: { kind: "hosted", admission: { headSha: reviewTarget.headSha, admittedBase: reviewTarget.baseRef, earlierStartingPoint: null,
          observation: { baseTipSha: reviewTarget.diffBaseSha, mergeBaseSha: reviewTarget.diffBaseSha, pullRequestBase: reviewTarget.baseRef } },
    logicalPass: admission.logicalPass, retryGeneration: 0 } });
  await recordHostedRequestConclusion(inFlight, { admission, now: new Date().toISOString(),
    result: { schemaVersion: 1, mode: "review-hosted-request", provider: admission.sourceId,
      requestedCoverage: admission.requestedCoverage, attemptedProviders: [admission.sourceId],
      state: "terminal-failure", nextAction: "stop", reason: "The provider rejected the request." } });
  const ended = await outcomes.list();
  if (ended.status !== "complete") throw new Error(ended.reason);
  expect(ended.records.map(record => reviewOutcomeLaunchRequestId(record.value)))
    .toEqual([launch?.value.codeRead?.requestId]);
}, timeLimit("derived43790ms"));
