import { expect, it, onTestFinished } from "vitest";
import { createHash } from "node:crypto";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { handleReviewChunkingResolve } from "../../src/handlers/review.js";
import { handleReviewLaunch } from "../../src/handlers/review-launch.js";
import { handleReviewAdversarialRecord } from "../../src/handlers/review-adversarial.js";
import { writeMetaDesign } from "../../src/lib/store/kinds/meta/writers.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { createReviewLaunch, listReviewLaunches, readReviewLaunch } from "../../src/lib/store/kinds/review/launch/access.js";
import { ReviewLaunchEnvelopeSchema } from "../../src/scripts/review-gate/core/review-launch-command-schema.js";
import { ReviewAdversarialRecordEnvelopeSchema } from "../../src/scripts/review-gate/core/adversarial-record-schema.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import type { ReviewLaunchMark } from "../../src/lib/store/kinds/review/launch/criteria.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";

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
  await git("switch", "-c", branch);
  await git("commit", "--allow-empty", "-m", "Implement example");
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
  async function size() {
    const headSha = await git("rev-parse", "HEAD");
    const output: string[] = [];
    await handleReviewChunkingResolve("-", {
      resolveRoot: () => cwd,
      readText: async () => JSON.stringify({ schemaVersion: 1, forLaunch: true,
        target: { kind: "change-set", baseRef: "main", diffBaseSha: base, headSha } }),
      write: value => output.push(value), setExitCode: () => {},
    }, undefined, { store: h.reference.store });
    return JSON.parse(output.join("")) as unknown;
  }
  async function launch(sizing: unknown, purpose = "criteria-walk", suppliedMarks = marks, postPublicationFixes?: unknown,
    criteriaFixesOf?: number) {
    const output: string[] = [];
    await handleReviewLaunch("-", {
      resolveRoot: () => cwd, readText: async () => JSON.stringify({
        schemaVersion: 1, sizing, purpose, marks: suppliedMarks, postPublicationFixes, criteriaFixesOf,
      }),
      write: value => output.push(value), setExitCode: () => {},
    }, undefined, h.native);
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
}, 30_000);

it.each([["criteria-walk", /re-mark/iu], ["follow-up", /size|changeset resolve/iu]])(
  "refuses moved-head %s sizing with the matching remedy", async (purpose, remedy) => {
    const f = await launchCheckout();
    const sizing = await f.size();
    await f.git("commit", "--allow-empty", "-m", "Advance the change");
    const result = await f.launch(sizing, purpose);
    expect(JSON.stringify(result)).toMatch(/head.*(moved|changed)/iu);
    expect(JSON.stringify(result)).toMatch(remedy);
    if (purpose === "follow-up") expect(JSON.stringify(result)).not.toMatch(/re-mark/iu);
  }, 30_000);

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
}, 30_000);

it("binds both declared parts of a layered design in one launch", async () => {
  const f = await launchCheckout({ layered: true });
  expect(await f.launch(await f.size())).toMatchObject({
    state: "recorded",
    payload: { launch: { artifacts: { design: [
      { part: "prd", version: f.spec.version }, { part: "rfc", version: f.rfc?.version },
    ], taskList: f.taskList.version } } },
  });
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

it("finds the archived design-unit generation by its branch link when launching", async () => {
  const f = await launchCheckout({ archived: true });
  const result = await f.launch(await f.size(), "follow-up");
  expect(result).toMatchObject({ state: "recorded", payload: { reference: { kind: "review/launch", owner: f.owner } } });
  expect(await listReviewLaunches(f.h.reference.store, f.owner)).toHaveLength(1);
}, 30_000);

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

it("records the criteria pass at its launched head after another commit", async () => {
  const f = await launchCheckout();
  const { payload: { launch } } = ReviewLaunchEnvelopeSchema.parse(await f.launch(await f.size()));
  const launchedHead = await f.git("rev-parse", "HEAD");
  await f.git("commit", "--allow-empty", "-m", "Advance past the reviewed head");
  expect(await readCriteria(f, await recordCriteria(f, launch.id))).toMatchObject({ codeHead: launchedHead });
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);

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
}, 30_000);
