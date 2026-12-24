/** exercise fixed-head criteria rereads across separate packaged CLI invocations */
import { expect, it, onTestFinished } from "vitest";
import { cleanupTempDir, createTempRepo, git, runArc } from "./helpers.js";
import { launchSizing, invoke } from "../helpers/review-protocol.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { seedStore } from "../helpers/store/seed-store.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { RecordedReviewLaunchEnvelopeSchema } from "../../src/scripts/review-gate/core/review-launch-command-schema.js";
import { ReviewAdversarialRecordEnvelopeSchema } from "../../src/scripts/review-gate/core/adversarial-record-schema.js";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";

const identity = SlugSchema.parse("test-user");
const criteria = "# Task List: Example\n\n## Success Criteria\n\n- [x] The report is stable.\n";
const design = "# Specification\n\nThe report is stable.\n";
const firstMark = { locus: "Success Criteria > 1", state: "[x]", evidence: "source:report", deviation: null };
const nextMark = { ...firstMark, locus: "Success Criteria > 2", evidence: "source:receipt" };

async function checkout() {
  const root = await createTempRepo("arc-amended-review-");
  onTestFinished(() => cleanupTempDir(root));
  const initialized = await runArc(["init", "--yes", "--name", "amended-review"], root);
  expect(initialized.exitCode, initialized.stderr || initialized.stdout).toBe(0);
  await git(root, ["add", ".arc", ".gitignore", ".ignore"]);
  await git(root, ["commit", "-m", "Install ARC"]);
  const base = await git(root, ["rev-parse", "HEAD"]);
  await git(root, ["update-ref", "refs/remotes/origin/main", base]);
  const branch = "feat/example";
  await git(root, ["switch", "-c", branch]);
  await git(root, ["commit", "--allow-empty", "-m", "Implement report"]);
  const headSha = await git(root, ["rev-parse", "HEAD"]);
  const seeded = await seedWorkUnit(root, "example", { identity, branch, bind: root, meta: {
    design: ["spec-example.md"], taskList: "tasks-example.md",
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
  await seedStore(root, identity, [{ reference: amended.reference, expected: amended.version, content: "# Later design\n" }]);
  expect(await record(bounded.launch.id)).toMatchObject({
    state: "recorded", payload: { criteriaReadScope: bounded.criteriaAmendment?.affected },
  });
  expect(await git(root, ["rev-parse", "HEAD"])).toBe(target.headSha);
}, 60_000);
