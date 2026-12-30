/** exercise fixed-head criteria rereads across separate packaged CLI invocations */
import { expect, it, onTestFinished } from "vitest";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { criteriaFinding } from "../fixtures/review-report-input.js";
import { cleanupTempDir, createTempRepo, git, runArc, runArcWithStdin } from "./helpers.js";
import { launchSizing, invoke } from "../helpers/review-protocol.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { seedStore } from "../helpers/store/seed-store.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { RecordedReviewLaunchEnvelopeSchema } from "../../src/scripts/review-gate/core/review-launch-command-schema.js";
import { ReviewAdversarialRecordEnvelopeSchema } from "../../src/scripts/review-gate/core/adversarial-record-schema.js";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { readSingletonLandingClosure } from "../../src/scripts/review-gate/runtime/review-closure.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { makeGitExec } from "../helpers/integration.js";
import { timeLimit } from "../helpers/time-limit.js";

const identity = SlugSchema.parse("test-user");
const criteria = "# Task List: Example\n\n## Success Criteria\n\n- [x] The report is stable.\n";
const design = "# Specification\n\nThe report is stable.\n";
const firstMark = { locus: "Success Criteria > 1", state: "[x]", evidence: "source:report", deviation: null };
const nextMark = { ...firstMark, locus: "Success Criteria > 2", evidence: "source:receipt" };

async function checkout(sources = "[codex-pr]") {
  const root = await createTempRepo("arc-amended-review-");
  onTestFinished(() => cleanupTempDir(root));
  await git(root, ["config", "arc.identity", identity]);
  const initialized = await runArc(["init", "--yes", "--name", "amended-review"], root);
  expect(initialized.exitCode, initialized.stderr || initialized.stdout).toBe(0);
  await git(root, ["add", ".arc", ".gitignore", ".ignore"]);
  await git(root, ["commit", "-m", "Install ARC"]);
  const base = await git(root, ["rev-parse", "HEAD"]);
  await git(root, ["remote", "add", "origin", "."]);
  await git(root, ["fetch", "origin", "main"]);
  const branch = "feat/example";
  await git(root, ["switch", "-c", branch]);
  const config = ".arc/system/arc-config.yml";
  await writeFile(join(root, config), (await readFile(join(root, config), "utf8"))
    .replace(/^review\.standard_sources:.*$/mu, `review.standard_sources: ${sources}`));
  await writeFile(join(root, "report.txt"), "The report is stable.\n");
  await git(root, ["add", config, "report.txt"]);
  await git(root, ["commit", "-m", "Implement report"]);
  const headSha = await git(root, ["rev-parse", "HEAD"]);
  const seeded = await seedWorkUnit(root, "example", { identity, branch, bind: root, meta: {
    owner: identity, design: ["spec-example.md"], taskList: "tasks-example.md",
  }, taskList: criteria, records: [{ kind: "work-item/spec", content: design }] });
  const spec = seeded.records[0];
  if (spec === undefined || seeded.taskList === undefined) throw new Error("Expected the design and task-list records");
  return { root, spec, taskList: seeded.taskList, target: { kind: "change-set", baseRef: "main", diffBaseSha: base, headSha } };
}

it("recovers the exact bounded criteria scope from stored launch versions in a fresh CLI process", async () => {
  const { root, spec, taskList, target } = await checkout();
  const launch = async (marks: object[]) => {
    const sizing = await invoke(root, ["review", "changeset", "resolve", "-"], { schemaVersion: 1, forLaunch: true, target });
    return RecordedReviewLaunchEnvelopeSchema.parse(await invoke(root, ["review", "launch", "-", "--json"],
      { schemaVersion: 1, ...launchSizing(sizing), purpose: "criteria-walk", marks })).payload;
  };
  const { artifacts, codeHead, ...header } = adversarialPassFixture("criteria");
  void artifacts; void codeHead;
  const record = (launchId: string) => invoke(root, ["review", "adversarial", "record", "-", "--json"], { ...header, workUnit: "example", launchId });
  const initial = await launch([firstMark]);
  const original = ReviewAdversarialRecordEnvelopeSchema.parse(await record(initial.launch.id));
  const [amended] = await seedStore(root, identity, [
    { ...spec, expected: spec.version, content: design + "\nA receipt is retained.\n" },
    { ...taskList, expected: taskList.version, content: criteria + "- [x] A receipt is retained.\n" },
  ].map(({ reference, expected, content }) => ({ reference, expected, content })));
  if (amended === undefined) throw new Error("Expected the amended spec");
  const bounded = await launch([nextMark]);
  expect(bounded).toMatchObject({
    launch: { binding: initial.launch.binding, criteria: [firstMark, nextMark] },
    criteriaAmendment: {
      affected: [expect.objectContaining({ locus: nextMark.locus })],
      carriedResults: [{ launchId: initial.launch.id, pass: original.payload.key.number, loci: [firstMark.locus] }],
    },
  });
  expect(bounded.launch.id).not.toBe(initial.launch.id);
  const { rubric, pass, report } = header;
  const ask = await invoke(root, ["review", "respond", "-", "--json"], {
    schemaVersion: 1, source: { kind: "criteria", launchId: bounded.launch.id,
      findings: [criteriaFinding("receipt", "Retain the receipt.")],
      record: { rubric, pass, report, stopReason: null } },
  });
  expect(ask).toMatchObject({ state: "awaiting-approval", payload: {
    codeRead: { kind: "owed", sources: ["codex-pr"] },
    dispositionReportText: expect.stringContaining("owed on the pull request by codex-pr"),
    criteriaFixRead: { code: null },
  } });
  expect(ask).not.toHaveProperty("payload.stopPreview");
  expect(ask).not.toHaveProperty("payload.stopOffer");
  expect(ask).not.toHaveProperty("payload.stopUnavailable");
  await seedStore(root, identity, [{ reference: amended.reference, expected: amended.version, content: "# Later design\n" }]);
  expect(await record(bounded.launch.id)).toMatchObject({
    state: "recorded", payload: { criteriaReadScope: bounded.criteriaAmendment?.affected },
  });
  expect(await git(root, ["rev-parse", "HEAD"])).toBe(target.headSha);
}, timeLimit("derived65685ms"));

it("renews all marks owed at the amendment head and bounds the read to the change", async () => {
  const { root, spec, taskList, target } = await checkout("[]");
  const size = async (headSha: string) => launchSizing(await invoke(root, ["review", "changeset", "resolve", "-"],
    { schemaVersion: 1, forLaunch: true, target: { ...target, headSha } }));
  const argv = ["review", "launch", "-", "--json"];
  expect(await invoke(root, argv, { schemaVersion: 1, ...await size(target.headSha),
    purpose: "criteria-walk", marks: [firstMark], criteriaReaderUnavailable: true })).toMatchObject({ state: "recorded" });
  await git(root, ["commit", "--allow-empty", "-m", "Move after the first walk"]);
  const headSha = await git(root, ["rev-parse", "HEAD"]);
  const followUp = { schemaVersion: 1, ...await size(headSha), purpose: "follow-up" };
  expect(await invoke(root, argv, { ...followUp, marks: [], criteriaReaderUnavailable: true }))
    .toMatchObject({ payload: { criteriaMarks: "re-mark-required" } });
  await seedStore(root, identity, [
    { reference: spec.reference, expected: spec.version, content: design + "\nA receipt is retained.\n" },
    { reference: taskList.reference, expected: taskList.version, content: criteria + "- [x] A receipt is retained.\n" },
  ]);
  const amended = { ...followUp, ...await size(headSha) };
  const missing = await runArcWithStdin(argv, root, JSON.stringify({ ...amended, marks: [nextMark] }));
  expect(missing.exitCode, missing.stdout + missing.stderr).toBe(1);
  expect(JSON.parse(missing.stdout)).toMatchObject({ error: { message: expect.stringContaining("every criterion") } });
  const renewed = { ...firstMark, evidence: "source:verified-at-moved-head" };
  expect(await invoke(root, argv, { ...amended, marks: [renewed, nextMark] })).toMatchObject({ state: "recorded", payload: {
    launch: { criteria: [renewed, nextMark], criteriaRead: {} },
    criteriaAmendment: { affected: [expect.objectContaining({ locus: nextMark.locus })] },
  } });
}, timeLimit("derived65685ms"));

function launchOperations(cwd: string, target: { kind: string; baseRef: string; diffBaseSha: string; headSha: string },
  owner: Awaited<ReturnType<typeof checkout>>["spec"]["reference"]["owner"]) {
  const exec = makeGitExec(cwd);
  const { store } = createReviewCompositionContext({ cwd, exec, workItem: owner });
  const size = async (headSha: string) => launchSizing(await invoke(cwd, ["review", "changeset", "resolve", "-"],
    { schemaVersion: 1, forLaunch: true, target: { ...target, headSha } }));
  const launch = async (marks: object[], options: object = {}) => {
    const headSha = await git(cwd, ["rev-parse", "HEAD"]);
    return RecordedReviewLaunchEnvelopeSchema.parse(await invoke(cwd, ["review", "launch", "-", "--json"],
      { schemaVersion: 1, ...await size(headSha), purpose: "follow-up", marks, ...options })).payload;
  };
  const { artifacts, codeHead, ...header } = adversarialPassFixture("criteria");
  void artifacts; void codeHead;
  const record = (launchId: string) => invoke(cwd, ["review", "adversarial", "record", "-", "--json"],
    { ...header, workUnit: owner.name, launchId });
  const closure = (repositoryId: string, act: "publish" | "merge") => readSingletonLandingClosure({
    cwd, exec, store, owner, repositoryId, workUnit: owner.name, act,
  });
  return { size, launch, record, closure };
}

it.each(["new criterion", "design prose"])("admits the full first read after marks and a change to %s", async change => {
  const { root, spec, taskList, target } = await checkout("[]");
  const { size, launch, record, closure } = launchOperations(root, target, spec.reference.owner);
  const { sizedAt: previousSizing } = await size(target.headSha);
  await git(root, ["commit", "--allow-empty", "-m", "Advance before reviewing"]);
  const prior = await launch([firstMark], { purpose: "marks-only", previousSizing });
  expect(prior).toMatchObject({ criteriaMarks: "re-marked", launch: { criteria: [firstMark] } });
  expect(prior.launch).not.toHaveProperty("criteriaRead");
  const added = change === "new criterion";
  const artifact = added ? taskList : spec;
  await seedStore(root, identity, [{ reference: artifact.reference, expected: artifact.version,
    content: added ? criteria + "- [x] A receipt is retained.\n" : design + "\nThe report has an introduction.\n" }]);
  const marks = added ? [firstMark, nextMark] : [firstMark];
  const current = await launch(marks);
  expect(current.launch).toMatchObject({ criteria: marks, criteriaRead: {} });
  expect((await closure(current.launch.repositoryId, "publish")).blockers)
    .toMatchObject([{ kind: "criteria-read-unfinished", launchId: current.launch.id }]);
  const recorded = await record(current.launch.id);
  expect(recorded).toMatchObject({ state: "recorded" });
  expect(recorded).not.toHaveProperty("payload.criteriaReadScope");
  expect(current).not.toHaveProperty("criteriaAmendment");
  expect((await closure(current.launch.repositoryId, "publish")).blockers).toEqual([]);
  if (added) {
    await seedStore(root, identity, [{ reference: spec.reference, expected: spec.version, content: design + "\nClarify the introduction.\n" }]);
    const later = await launch([]);
    expect(later.criteriaAmendment?.carriedResults).toEqual([{
      launchId: current.launch.id, pass: ReviewAdversarialRecordEnvelopeSchema.parse(recorded).payload.key.number,
      loci: marks.map(mark => mark.locus),
    }]);
    expect(await record(current.launch.id)).toEqual(recorded);
  }
}, timeLimit("derived65685ms"));

it("keeps publication and merge waiting for the first read after a bounded result", async () => {
  const { root, spec, taskList, target } = await checkout("[]");
  const { launch, record, closure } = launchOperations(root, target, spec.reference.owner);
  const first = await launch([firstMark]);
  await git(root, ["commit", "--allow-empty", "-m", "Advance before editing the design"]);
  await launch([firstMark], { purpose: "marks-only" });
  await seedStore(root, identity, [
    { reference: spec.reference, expected: spec.version, content: design + "\nA receipt is retained.\n" },
    { reference: taskList.reference, expected: taskList.version, content: criteria + "- [x] A receipt is retained.\n" },
  ]);
  const bounded = await launch([nextMark]);
  expect(await record(bounded.launch.id)).toMatchObject({ state: "recorded", payload: {
    criteriaReadScope: [expect.objectContaining({ locus: nextMark.locus })],
  } });
  for (const act of ["publish", "merge"] as const) {
    expect((await closure(first.launch.repositoryId, act)).blockers)
      .toMatchObject([{ kind: "criteria-read-unfinished", launchId: first.launch.id }]);
  }
  expect(await record(first.launch.id)).toMatchObject({ state: "recorded" });
  for (const act of ["publish", "merge"] as const) {
    expect((await closure(first.launch.repositoryId, act)).blockers).toEqual([]);
  }
}, timeLimit("derived65685ms"));
