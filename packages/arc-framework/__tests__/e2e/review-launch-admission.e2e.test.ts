/** exercise launch admission and its remedies through the packaged CLI */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { InboxResultSchema } from "../../src/lib/inbox/types.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { seedStore } from "../helpers/store/seed-store.js";
import { identity, invoke, refSnapshot, repository } from "../helpers/store-locus-inbox-fixture.js";
import { git } from "./helpers.js";
import { launchSizing } from "../helpers/review-protocol.js";

const slug = "example";
const branch = "feat/example";
const taskList = "# Task List: Example\n\n## Success Criteria\n\n- [x] The report is stable.\n";
const mark = { locus: "Success Criteria > 1", state: "[x]", evidence: "source:report", deviation: null };
const digest = (text: string) => `sha256:${createHash("sha256").update(text).digest("hex")}`;
const markedCriterion = { ...mark, digest: digest("The report is stable.") };
const launchRequest = { schemaVersion: 1, purpose: "criteria-walk", marks: [markedCriterion], criteriaReaderUnavailable: true };
const admissionTimeout = 180_000;

async function checkout() {
  const root = await repository();
  const base = await git(root, ["rev-parse", "HEAD"]);
  await git(root, ["update-ref", "refs/remotes/origin/main", base]);
  await git(root, ["switch", "-c", branch]);
  await git(root, ["commit", "--allow-empty", "-m", "Implement the report"]);
  const seeded = await seedWorkUnit(root, slug, { identity, branch, bind: root, meta: {
    owner: identity, design: ["spec-example.md"], taskList: "tasks-example.md",
  }, taskList, records: [{ kind: "work-item/spec", content: "# Specification\n\nThe report is stable.\n" }] });
  const launch = (input: unknown, exitCode = 0) => invoke(root, ["review", "launch", "-", "--json"], exitCode, { stdin: JSON.stringify(input) });
  const size = async () => JSON.parse((await invoke(root, ["review", "changeset", "resolve", "-"], 0, { stdin: JSON.stringify({
    schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: base, headSha: await git(root, ["rev-parse", "HEAD"]) },
  }) })).stdout) as unknown;
  return { root, seeded, launch, size };
}

async function routePending(root: string, list: string, target?: string) {
  const listed = await invoke(root, ["inbox", list, ...(target === undefined ? [] : ["--target", target]), "--json"]);
  const result = InboxResultSchema.parse(JSON.parse(listed.stdout));
  if (result.state === "refused" || result.entries[0] === undefined) throw new Error(listed.stdout);
  const { id, version } = result.entries[0];
  await invoke(root, ["route", id, "--from", list, "--expected-version", version, "--to", "project"]);
}

it("refuses a held personal capture naming the unit and launches after it is routed", async () => {
  const { root, launch } = await checkout();
  await invoke(root, ["route", "--to", "personal", "--section", "Work Unit"], 0, {
    stdin: `### **Review the report excerpt**\n\n- WU_Target: ${slug}\n- Hold: true\n\nThe excerpt is still pending.\n`,
  });
  const before = await refSnapshot(root);
  const refused = await launch(launchRequest, 1);
  expect(refused.stdout).toMatch(/Review the report excerpt.*arc route/isu);
  expect(await refSnapshot(root)).toEqual(before);
  await routePending(root, "personal", slug);
  expect(JSON.parse((await launch(launchRequest)).stdout)).toMatchObject({ state: "recorded" });
}, admissionTimeout);

it("refuses pending inbound work and launches after it is routed", async () => {
  const { root, launch } = await checkout();
  await invoke(root, ["route", "--to", slug], 0, {
    stdin: "### **Review the duplicate report**\n\nThe duplicate is still pending.\n",
  });
  const before = await refSnapshot(root);
  const refused = await launch(launchRequest, 1);
  expect(refused.stdout).toMatch(/inbound.*Review the duplicate report.*arc route/isu);
  expect(await refSnapshot(root)).toEqual(before);
  await routePending(root, slug);
  expect(JSON.parse((await launch(launchRequest)).stdout)).toMatchObject({ state: "recorded" });
}, admissionTimeout);

it("refuses an unmet criterion and launches after the author fixes and re-marks it", async () => {
  const { root, launch, size } = await checkout();
  const beforeMark = launchSizing(await size());
  const before = await refSnapshot(root);
  const refused = await launch({ ...launchRequest, ...beforeMark, marks: [{ ...mark, state: "[ ]", evidence: "test:report-retention-failed" }] }, 1);
  expect(refused.stdout).toMatch(/Success Criteria > 1 is unmet.*Fix.*re-mark/isu);
  expect(await refSnapshot(root)).toEqual(before);
  await writeFile(join(root, "report.txt"), "The finalized report is retained.\n");
  await git(root, ["add", "report.txt"]);
  await git(root, ["commit", "-m", "Fix report retention"]);
  const headSha = await git(root, ["rev-parse", "HEAD"]);
  const afterFix = launchSizing(await size());
  expect(afterFix.sizedAt.headSha).toBe(headSha);
  expect(afterFix.sizedAt.headSha).not.toBe(beforeMark.sizedAt.headSha);
  const renewed = { ...mark, evidence: "report.txt" };
  expect(JSON.parse((await launch({ ...launchRequest, ...afterFix, marks: [renewed] })).stdout)).toMatchObject({
    state: "recorded", payload: { launch: { binding: { singleton: { headSha } }, criteria: [renewed] } },
  });
}, admissionTimeout);


it("refuses a criterion that changed at the marked locus and launches after re-marking", async () => {
  const { root, seeded, launch } = await checkout();
  const saved = seeded.taskList;
  if (saved === undefined) throw new Error("Expected the task list");
  const changedText = "The report remains stable after restart.";
  await seedStore(root, identity, [{ reference: saved.reference, expected: saved.version,
    content: taskList.replace("The report is stable.", changedText) }]);
  const before = await refSnapshot(root);
  const refused = await launch({ ...launchRequest, marks: [markedCriterion] }, 1);
  expect(refused.stdout).toMatch(/Success Criteria > 1 changed since it was marked.*Re-mark/isu);
  expect(await refSnapshot(root)).toEqual(before);
  const renewedMark = { ...mark, evidence: "test:restart", digest: digest(changedText) };
  expect(JSON.parse((await launch({ ...launchRequest, marks: [renewedMark] })).stdout))
    .toMatchObject({ state: "recorded", payload: { launch: { criteria: [renewedMark] } } });
}, admissionTimeout);


it("sizes the checkout on its first launch and binds the submitted mark to the committed head", async () => {
  const { root, launch } = await checkout();
  const config = ".arc/system/arc-config.yml";
  const settings = await readFile(join(root, config), "utf8");
  await writeFile(join(root, config), settings
    .replace(/^changeset\.advisory_threshold_lines:.*$/mu, "changeset.advisory_threshold_lines: 1")
    .replace(/^review\.standard_sources:.*$/mu, "review.standard_sources: [codex-pr]"));
  await writeFile(join(root, "report.txt"), "The finalized report is retained.\n");
  await git(root, ["add", config, "report.txt"]);
  await git(root, ["commit", "-m", "Configure the review and retain the report"]);
  const headSha = await git(root, ["rev-parse", "HEAD"]);
  const result = await launch(launchRequest);
  expect(JSON.parse(result.stdout)).toMatchObject({
    state: "recorded", payload: {
      chunkedCodeRead: { hostedSources: ["codex-pr"] },
      launch: { binding: { singleton: { headSha } }, criteria: [markedCriterion] },
    },
  });
}, admissionTimeout);

it("requires an unsized mark to carry the criterion digest and launches with that digest", async () => {
  const { root, launch } = await checkout();
  const before = await refSnapshot(root);
  const result = await launch({ ...launchRequest, marks: [mark] }, 1);
  expect(result.stdout).toMatch(/without a criterion digest or a sizedAt binding.*Re-mark/isu);
  expect(await refSnapshot(root)).toEqual(before);
  expect(JSON.parse((await launch(launchRequest)).stdout)).toMatchObject({ state: "recorded" });
}, admissionTimeout);
