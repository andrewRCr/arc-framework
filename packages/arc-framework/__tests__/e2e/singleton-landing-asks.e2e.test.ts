/** the publication ask and the merge ask read what they show of the reads from their records */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";

import { criteriaFinding } from "../fixtures/review-report-input.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { readWorkUnitTaskList } from "../../src/lib/store/lifecycle-write.js";
import { listAdversarialPasses } from "../../src/scripts/review-gate/runtime/adversarial-record-command.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { readSingletonLandingClosure } from "../../src/scripts/review-gate/runtime/review-closure.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { evaluatorDisclosure } from "../fixtures/evaluator-disclosure.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { makeGitExec } from "../helpers/integration.js";
import { launchSizing, localPrepareRequest } from "../helpers/review-protocol.js";
import { attestRead, installReviewScenarioHost, prepareRead, readResult } from "../helpers/review-closure-e2e.js";
import { readStoreRecord, seedProjectIdentity, seedStore } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { cleanupTempDir, createTempRepo, git, runArc, runArcWithStdin } from "./helpers.js";
import { withResultJson } from "../helpers/review-result-reading.js";
import { timeLimit } from "../helpers/time-limit.js";

const slug = "landed-unit";
const branch = `feat/${slug}`;
const repository = "owner/repo";
const pull = 42;
// hosted Windows runs these about six times slower than Linux, whose slowest case takes about 20 s
const testTimeout = timeLimit("derived332526ms");
const changedPath = "src/landed.ts";
const marks = [{ locus: "Success Criteria > 1", state: "[x]", evidence: changedPath, deviation: null }];

async function singleton(options: { sources?: string; verification?: " " | "x" } = {}) {
  const cwd = await createTempRepo("arc-landing-asks-");
  onTestFinished(() => cleanupTempDir(cwd));
  const runGit = (...args: string[]) => git(cwd, args);
  const origin = join(cwd, ".git", "fixture-origin.git");
  await mkdir(join(cwd, ".arc", "system"), { recursive: true });
  await writeFile(join(cwd, ".arc", "system", "arc-config.yml"), "branch.base: main\narchive.cadence: manual\n"
    + `storage.track_design_docs: none\nreview.standard_sources: [${options.sources ?? "delegated-agent"}]\n`);
  await writeFile(join(cwd, ".arc", "system", "arc-checks.yml"), JSON.stringify({
    checks: { verification: { command: [process.execPath, "-e", "process.exit(0)"], inputs: ["src/**"], gate: "merge" } },
  }));
  await mkdir(join(cwd, ".arc", "user"));
  await writeFile(join(cwd, ".arc", "user", ".npmignore"), "*\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/user/*\n!.arc/user/.npmignore\n.arc/system/.internal/\n");
  await runGit("add", "-A");
  await runGit("commit", "-m", "Configure review and checks");
  await runGit("init", "--bare", "--initial-branch=main", origin);
  await runGit("remote", "add", "origin", `https://github.com/${repository}.git`);
  await runGit("config", `url.${origin}.insteadOf`, `https://github.com/${repository}.git`);
  await runGit("push", "origin", "main");
  await runGit("switch", "-c", branch);
  await seedProjectIdentity(cwd, SlugSchema.parse("test-user"));
  const { meta: { reference: { owner } } } = await seedWorkUnit(cwd, slug, {
    identity: "test-user", branch, bind: cwd,
    content: `${makeMetaFixture(slug, { owner: "test-user", branch, workClass: "Light", priority: "P2",
      design: [`spec-${slug}.md`], taskList: `tasks-${slug}.md`, lastCompleted: "verification",
      nextAction: "verification complete" })}\n## Completion Notes\n\nAdded the landed content.\n`,
    taskList: verificationTaskList(options.verification ?? "x")
      .replace("## **Phase", "## Success Criteria\n\n- [x] Land the content.\n\n## **Phase"),
    records: [{ kind: "work-item/spec", content: "# Landed unit\n" }],
  });
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, changedPath), "export const landed = true;\n");
  await runGit("add", changedPath);
  await runGit("commit", "-m", "Add the landed content");
  const host = await installReviewScenarioHost({ directory: join(cwd, ".git", "scenario-host"), origin, branch, repository, pull });
  const routing = { ...localPrepareRequest().routingFacts, reviewRisk: "sensitive" };
  const changeSet = join(cwd, ".git", "change-set.json");
  const lanes = join(cwd, ".git", "lanes.json");
  await writeFile(changeSet, JSON.stringify({ changeSetState: "known", ...routing }));
  await writeFile(lanes, JSON.stringify({ standard: { scopeMode: "whole-target" } }));
  const cli = (args: string[], env?: NodeJS.ProcessEnv) => runArc(args, cwd, { env: { ...host.env, ...env } });
  const withInput = (args: string[], input: unknown) => runArcWithStdin(args, cwd, `${JSON.stringify(input)}\n`, { env: host.env });
  const review = (args: string[], input: unknown) => withInput(["review", ...withResultJson(args), "-"], input);
  const exec = makeGitExec(cwd);
  const { store, projectId } = createReviewCompositionContext({ cwd, exec, workItem: owner });
  return { cwd, git: runGit, cli, withInput, review, host, store, owner, projectId, changeSet, lanes, routing,
    open: async () => { await runGit("push", "-u", "origin", branch); await host.open(); },
    launches: async () => (await listReviewLaunches(store, owner)).map(({ value }) => value),
    criteriaPasses: () => listAdversarialPasses(store, owner, "criteria"),
    verificationTask: async () => {
      const read = await readWorkUnitTaskList(store, owner);
      if (read.status !== "ok") throw new Error(read.refusal.condition);
      return read.result.content.includes("`[x]` **1.1") ? "closed" : "open";
    },
  };
}

type Fixture = Awaited<ReturnType<typeof singleton>>;
const readiness = (f: Fixture) => f.cli(["review", "pre-publication", slug, "--self-review", "settled",
  "--change-set", f.changeSet, "--lanes", f.lanes, "--json"]);
const publish = (f: Fixture) => f.cli(["publish", slug, "--action", "open the PR", "--json"]);
const { artifacts: _artifacts, codeHead: _codeHead, ...criteriaPass } = adversarialPassFixture("criteria");
void _artifacts; void _codeHead;
const cleanCriteria = { ...criteriaPass, dispositions: [], report: "Every criterion is met at the launched head." };

async function sizeLaunch(f: Fixture) {
  return launchSizing(readResult(await f.review(["changeset", "resolve"], {
    schemaVersion: 1, forLaunch: true, target: { kind: "change-set", baseRef: "main",
      diffBaseSha: await f.git("merge-base", "HEAD", "origin/main"), headSha: await f.git("rev-parse", "HEAD") },
  }), 0));
}

/** launch both reads at the head and return the clean code read's attestation */
async function launchBothReads(f: Fixture, runId = "clean-code-read") {
  const launch = { schemaVersion: 1, ...await sizeLaunch(f), purpose: "criteria-walk", marks };
  const prepared = await prepareRead(f.review, { ...localPrepareRequest(), routingFacts: f.routing, launch }, "complete");
  // a reviewer that found an earlier report by itself is recorded with a disclosure line and does not stop
  const attested = await attestRead(f.review, prepared, runId, [],
    evaluatorDisclosure({ otherReviews: [{ name: "earlier-review.md", origins: ["found"] }] }));
  const launched = (await f.launches()).at(-1);
  if (launched === undefined || !("criteriaRead" in launched) || launched.criteriaRead === undefined) {
    throw new Error("Expected the launch to admit the criteria read");
  }
  return { launchId: launched.id, producerId: prepared.operationId, headSha: prepared.target.headSha,
    disclosureLine: (attested.payload as { disclosureLine: string }).disclosureLine };
}

function expectNoDisclosure(stdout: string, line: string) {
  expect(line.length).toBeGreaterThan(0);
  expect(stdout).not.toContain(line);
  expect(stdout).not.toMatch(/"disclosure(?:Line)?"/u);
}

it("brings the criteria marks and both reads' results into the publication ask from their records", async () => {
  const f = await singleton();
  const read = await launchBothReads(f);
  expect(readResult(await f.review(["adversarial", "record"], { ...cleanCriteria, workUnit: slug, launchId: read.launchId }), 0))
    .toMatchObject({ state: "recorded", payload: { key: { number: 1 } } });
  const ask = await readiness(f);
  expect(readResult(ask, 0)).toMatchObject({ state: "act-ready", nextAction: "publish", landingReads: {
    launchId: read.launchId, headSha: read.headSha, marks,
    criteria: { state: "recorded", launchId: read.launchId, pass: 1, findings: 0 },
    code: { state: "clean", launchId: read.launchId, producerId: read.producerId, headSha: read.headSha, findings: 0 },
  } });
  expectNoDisclosure(ask.stdout, read.disclosureLine);
}, testTimeout);

it("brings the criteria result and the code pass still owed on the pull request into the publication ask", async () => {
  const f = await singleton({ sources: "codex-pr" });
  const sizing = readResult(await f.review(["changeset", "resolve"], {
    schemaVersion: 1, forLaunch: true, target: { kind: "change-set", baseRef: "main",
      diffBaseSha: await f.git("merge-base", "HEAD", "origin/main"), headSha: await f.git("rev-parse", "HEAD") },
  }), 0);
  const launched = readResult(await f.review(["launch"], { schemaVersion: 1, ...launchSizing(sizing), purpose: "criteria-walk", marks }), 0);
  const launchId = (launched.payload.launch as { id: string }).id;
  expect(readResult(await f.review(["adversarial", "record"], { ...cleanCriteria, workUnit: slug, launchId }), 0))
    .toMatchObject({ state: "recorded" });
  expect(readResult(await readiness(f), 0)).toMatchObject({ state: "act-ready", nextAction: "publish", landingReads: {
    launchId, marks, criteria: { state: "recorded", launchId, pass: 1, findings: 0 },
    code: { state: "owed-on-pull-request", sources: ["codex-pr"] },
  } });
}, testTimeout);

const checkpoint = (f: Fixture) => f.cli(["integrate", "checkpoint", slug, "--json"]);

it.each([
  { sources: "delegated-agent", local: true },
  { sources: "codex-pr, delegated-agent", local: false },
  { sources: "", local: false },
])("still requires the first criteria read after re-marking with sources [$sources]", async ({ sources, local }) => {
  const f = await singleton({ sources });
  const stale = { schemaVersion: 1, ...await sizeLaunch(f), purpose: "criteria-walk", marks };
  await f.git("commit", "--allow-empty", "-m", "Advance during the first walk");
  expect((await f.review(["launch"], stale)).stdout).toMatch(/marks-only.*previousSizing/u);
  const sized = await sizeLaunch(f);
  const recovery = { schemaVersion: 1, ...sized, purpose: "marks-only", previousSizing: stale.sizedAt, marks };
  const recovered = readResult(await f.review(["launch"], recovery), 0);
  expect(recovered).toMatchObject({ state: "recorded", payload: { criteriaMarks: "re-marked" } });
  expect(readResult(await f.review(["launch"], recovery), 0)).toEqual(recovered);

  const exec = makeGitExec(f.cwd);
  const closureAt = async (act: "publish" | "merge") => readSingletonLandingClosure({
    cwd: f.cwd, exec, store: f.store, owner: f.owner, repositoryId: await f.projectId(), workUnit: slug, act,
  });
  for (const closure of await Promise.all([closureAt("publish"), closureAt("merge")])) {
    expect.soft(closure.blockers).toMatchObject([{ kind: "criteria-launch-required",
      remedy: expect.stringContaining("criteria") }]);
  }

  const pending = readResult(await readiness(f), 0);
  const argv = local ? ["review", "local", "prepare", "-"] : ["review", "launch", "-"];
  const member = { purpose: "criteria-walk" };
  expect(pending).toMatchObject({ state: "closure-open", continuation: {
    argv: ["arc", ...argv], stdin: local ? { launch: member } : member,
  } });
  const step = pending.continuation;
  const run = (request: object) => f.withInput(withResultJson(step.argv.slice(1)), request);
  if (local) {
    const request = { ...localPrepareRequest(), ...step.stdin, launch: { ...step.stdin.launch, ...sized, marks } };
    const prepared = await prepareRead(f.review, request, "complete", await run(request));
    await attestRead(f.review, prepared, "first-code-read");
  } else {
    expect(readResult(await run({ ...step.stdin, ...sized, marks }), 0)).toMatchObject({ state: "recorded" });
  }
  const launched = (await f.launches()).at(-1);
  expect(launched).toMatchObject({ criteriaRead: expect.any(Object) });
  expect(readResult(await f.review(["adversarial", "record"], { ...cleanCriteria, workUnit: slug, launchId: launched?.id }), 0))
    .toMatchObject({ state: "recorded" });
  expect(readResult(await readiness(f), 0)).toMatchObject({ state: "act-ready" });
}, testTimeout);

it("requires new marks after accepting a stop at a head the author did not mark", async () => {
  const f = await singleton({ sources: "codex-pr" });
  const launched = readResult(await f.review(["launch"], {
    schemaVersion: 1, ...await sizeLaunch(f), purpose: "criteria-walk", marks,
  }), 0);
  const { id: launchId } = launched.payload.launch as { id: string };
  expect(readResult(await f.review(["adversarial", "record"], { ...cleanCriteria, workUnit: slug, launchId }), 0))
    .toMatchObject({ state: "recorded" });
  await writeFile(join(f.cwd, changedPath), "export const landed = false;\n");
  await f.git("commit", "-am", "Correct the landed content");
  const offered = readResult(await f.review(["stop"], { schemaVersion: 1, action: "offer" }), 0);
  expect(readResult(await f.review(["stop"], { schemaVersion: 1, action: "accept",
    offerReference: offered.payload.offerReference,
    judgment: { mode: "owner-accepted", covers: "The code pass.", reason: "Proceed without the hosted review." } }), 0))
    .toMatchObject({ state: "owner-accepted" });
  expect(readResult(await readiness(f), 0)).toMatchObject({ state: "act-ready",
    landingReads: { criteriaMarksOwed: true, criteria: { state: "recorded", launchId } } });
  expect(readResult(await publish(f), 0)).toMatchObject({ status: "published" });
  await f.open();
  const blocked = readResult(await checkpoint(f), 0);
  expect(blocked).toMatchObject({ reason: "review-closure-open", payload: { closure: {
    blockers: [{ kind: "criteria-marks-owed" }], acceptedStop: { kind: "holds" },
  } } });
  expect(blocked.detail).toContain("Run arc review launch - as a marks-only launch");
  const fresh = [{ ...marks[0]!, evidence: changedPath + ":1" }];
  const witness = readResult(await f.review(["launch"], {
    schemaVersion: 1, purpose: "marks-only", ...await sizeLaunch(f), marks: fresh,
  }), 0);
  expect(witness).toMatchObject({ state: "recorded", payload: { criteriaMarks: "re-marked", launch: { criteria: fresh } } });
  expect(witness.payload.launch).not.toHaveProperty("criteriaRead");
  expect(witness.payload.launch).not.toHaveProperty("codeRead");
  expect(readResult(await checkpoint(f), 0)).toMatchObject({ state: "ready",
    payload: { landingReads: { marks: fresh, criteria: { state: "recorded", launchId } } } });
}, testTimeout);

/** publish a clean landing whose criteria pass was recorded before the ask, and open its pull request */
async function publishClean(f: Fixture) {
  const read = await launchBothReads(f);
  expect(readResult(await f.review(["adversarial", "record"], { ...cleanCriteria, workUnit: slug, launchId: read.launchId }), 0))
    .toMatchObject({ state: "recorded" });
  expect(readResult(await readiness(f), 0)).toMatchObject({ locus: "publication-ready" });
  expect(readResult(await publish(f), 0)).toMatchObject({ status: "published" });
  await f.open();
  return read;
}

it("records a published repair through its findings question and shows the bounded read at merge", async () => {
  const f = await singleton();
  await publishClean(f);
  // a criteria read after publication finds a gap; the Owner approves its fix at that look's ask
  const sizing = async () => launchSizing(readResult(await f.review(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: await f.git("merge-base", "HEAD", "origin/main"),
      headSha: await f.git("rev-parse", "HEAD") } }), 0));
  const relaunched = readResult(await f.review(["launch"], { schemaVersion: 1, ...await sizing(), purpose: "criteria-walk", marks }), 0);
  const gapLaunch = (relaunched.payload.launch as { id: string }).id;
  const approval = { approvedBy: "test-user", approvedAt: "2026-12-23T15:00:00Z" };
  const findingId = "empty-case";
  const { rubric, pass, stopReason, dispositions } = cleanCriteria;
  const record = { rubric, pass, stopReason, report: "The empty case is missing." };
  const repairs = [{ findingId, action: "fix", account: "Land the empty case." }];
  const refused = readResult(await f.review(["adversarial", "record"], { schemaVersion: 1, activity: "criteria", ...record,
    ...approval, workUnit: slug, launchId: gapLaunch, dispositions: repairs }), 1);
  expect(refused).toMatchObject({ error: { code: "invalid-input" }, remedy: {
    text: expect.stringContaining("arc review respond"),
  } });
  expect(await f.criteriaPasses()).toHaveLength(1);
  const proposal = { schemaVersion: 1, source: { kind: "criteria", launchId: gapLaunch, record, findings: [criteriaFinding(findingId, "Land the empty case.")] } };
  const question = readResult(await f.review(["respond"], proposal), 0);
  expect(question.payload.postPublicationFixQuestions).toEqual([{ read: "criteria", findingId }]);
  const { reference, revision } = question.payload.ask;
  const release = readResult(await f.review(["respond"], { ...proposal, reply: {
    action: "approve", reference, revision, groupIds: ["criteria"], approval,
    postPublicationFixAnswers: [{ read: "criteria", findingId, shippedOutcomeChanged: true, addsDeferral: false }],
  } }), 0);
  expect(release).toMatchObject({ state: "ready-to-fix", payload: { criteriaRecord: { key: { number: 2 } } } });
  await writeFile(join(f.cwd, changedPath), "export const landed = true;\nexport const empty = false;\n");
  await f.git("commit", "-am", "Land the empty case");
  const bounded = { schemaVersion: 1, ...await sizing(), purpose: "follow-up", marks, fixRound: release.payload.fixRound };
  const difference = await prepareRead(f.review, { ...localPrepareRequest(), routingFacts: f.routing, launch: bounded }, "incremental");
  await attestRead(f.review, difference, "fix-difference-read");
  const witnessed = (await f.launches()).at(-1);
  expect(witnessed).toMatchObject({ postPublicationFixes: [{ fixId: findingId, shippedOutcomeChanged: true, addsDeferral: false }] });
  const boundedLaunch = witnessed?.id;

  // until the bounded read's record is written the read is unfinished, and the landing goes no further
  const unfinished = readResult(await readiness(f), 1);
  expect(unfinished, JSON.stringify(unfinished)).toMatchObject({ error: { code: "review-closure-open" },
    closure: { blockers: expect.arrayContaining([expect.objectContaining({ kind: "criteria-read-unfinished", launchId: boundedLaunch })]) },
    remedy: { argv: ["arc", "review", "adversarial", "record", "-"],
      stdin: { schemaVersion: 1, workUnit: slug, activity: "criteria", launchId: boundedLaunch } } });
  // the remedy names the record, and the caller adds the read's result and the Owner's approval of its look
  const { remedy } = unfinished as { remedy: { stdin: object; supply: { path: string[] }[] } };
  expect(remedy.supply.map(entry => entry.path.join("."))).toEqual(["rubric", "pass", "stopReason", "report", "dispositions",
    "approvedBy", "approvedAt"]);
  const recordBounded = () => f.review(["adversarial", "record"], { ...remedy.stdin, rubric, pass, stopReason, dispositions,
    report: "The empty case now meets the criterion.", ...approval });
  expect(readResult(await recordBounded(), 0)).toMatchObject({ state: "recorded", payload: { key: { number: 3 } } });
  expect(readResult(await readiness(f), 0)).toMatchObject({ locus: "publication-claimed",
    landingReads: { criteria: { state: "recorded", launchId: boundedLaunch, pass: 3 } } });
  await f.git("push", "origin", branch);
  const witness = readResult(await f.review(["launch"], { schemaVersion: 1, ...await sizing(), purpose: "marks-only", marks }), 0);
  expect(witness).toMatchObject({ state: "recorded", payload: { criteriaMarks: "re-marked" } });
  const ask = await checkpoint(f);
  expect(readResult(ask, 0)).toMatchObject({ state: "ready", nextAction: "request-approval", payload: { landingReads: {
    launchId: witness.payload.launch.id, criteria: { state: "recorded", launchId: boundedLaunch, pass: 3, findings: 0 },
    code: { state: "clean", producerId: difference.operationId } } } });
  expect(ask.stdout).not.toMatch(/"disclosure(?:Line)?"/u);

  // a replay after the write uses the recorded result and writes nothing twice
  expect(readResult(await recordBounded(), 0)).toMatchObject({ state: "recorded", payload: { key: { number: 3 } } });
  const passes = await f.criteriaPasses();
  expect(passes.map(({ key, pass }) => [key.number, "launchId" in pass ? pass.launchId : null, pass.approvedAt]))
    .toEqual([[1, expect.any(String), cleanCriteria.approvedAt], [2, gapLaunch, approval.approvedAt],
      [3, boundedLaunch, approval.approvedAt]]);
  expect(readResult(await checkpoint(f), 0)).toMatchObject({ state: "ready",
    payload: { landingReads: { criteria: { state: "recorded", pass: 3 } } } });
}, testTimeout);

const actArgv = ["publish", slug, "--json", "--criteria-result", "-"];
const ownerApproval = { approvedBy: "test-user", approvedAt: "2026-12-23T16:00:00Z" };

/** return a clean criteria read's result to the publication ask and read the ask */
async function returnToAsk(f: Fixture, launchId: string, number = cleanCriteria.pass.number) {
  const { rubric, pass, stopReason, report } = cleanCriteria;
  const file = join(f.cwd, ".git", "criteria-result.json");
  await writeFile(file, JSON.stringify({ schemaVersion: 1, launchId, rubric, pass: { ...pass, number }, stopReason, report }));
  const printed = await f.cli(["review", "pre-publication", slug, "--self-review", "settled", "--change-set", f.changeSet,
    "--lanes", f.lanes, "--criteria-result", file, "--json"]);
  return { printed, ask: readResult(printed, 0) as { continuation: { argv: string[]; stdin: object } } };
}

it("shows the standing code review's earlier design at publication and at merge", async () => {
  const f = await singleton();
  const read = await launchBothReads(f);
  const record = (launchId: string) => f.review(["adversarial", "record"], { ...cleanCriteria, workUnit: slug, launchId });
  expect(readResult(await record(read.launchId), 0)).toMatchObject({ state: "recorded" });
  const identity = SlugSchema.parse("test-user");
  const [spec, taskList] = await Promise.all([
    readStoreRecord(f.cwd, identity, recordReferences["work-item/spec"](f.owner)),
    readStoreRecord(f.cwd, identity, recordReferences["work-item/task-list"](f.owner)),
  ]);
  await seedStore(f.cwd, identity, [
    { reference: spec.reference, expected: spec.version, content: spec.content + "\nRetain the receipt.\n" },
    { reference: taskList.reference, expected: taskList.version,
      content: taskList.content.replace("- [x] Land the content.", "- [x] Land the content.\n- [x] Retain the receipt.") },
  ]);
  const amended = readResult(await f.review(["launch"], { schemaVersion: 1, ...await sizeLaunch(f), purpose: "criteria-walk",
    marks: [{ ...marks[0]!, locus: "Success Criteria > 2" }] }), 0);
  const { id } = amended.payload.launch as { id: string };
  const { ask } = await returnToAsk(f, id, 2);
  const earlierDesign = { kind: "local", launchId: read.launchId, attemptId: read.producerId,
    design: [{ part: "spec", version: spec.version }] };
  expect(readResult(await record(id), 0)).toMatchObject({ payload: { earlierCodePasses: [earlierDesign] } });
  expect(ask).toMatchObject({ state: "act-ready", landingReads: {
    criteria: { state: "returned", launchId: id }, code: { state: "clean", headSha: read.headSha, earlierDesign },
  } });
  expect(readResult(await readiness(f), 0)).toMatchObject({ landingReads: {
    criteria: { state: "recorded", launchId: id }, code: { earlierDesign },
  } });
  expect(readResult(await publish(f), 0)).toMatchObject({ status: "published" });
  await f.open();
  expect(readResult(await checkpoint(f), 0)).toMatchObject({ state: "ready", payload: { landingReads: {
    criteria: { state: "recorded", launchId: id }, code: { state: "clean", earlierDesign },
  } } });
}, testTimeout);

it("writes a clean criteria read's record at the publication ask it returns to", async () => {
  const f = await singleton({ verification: " " });
  const read = await launchBothReads(f);
  const { printed, ask } = await returnToAsk(f, read.launchId);
  expect(ask, JSON.stringify(ask)).toMatchObject({ state: "act-ready", nextAction: "publish", landingReads: { marks,
    criteria: { state: "returned", launchId: read.launchId }, code: { state: "clean", producerId: read.producerId } },
    verificationTask: { state: "open", projectedState: "closed" },
    continuation: { argv: ["arc", ...actArgv], stdin: { launchId: read.launchId, report: cleanCriteria.report },
      supply: [{ path: ["approval", "approvedBy"] }, { path: ["approval", "approvedAt"] }] } });
  expectNoDisclosure(printed.stdout, read.disclosureLine);
  expect(await f.criteriaPasses()).toEqual([]);

  // an act without the Owner's approval is refused and writes nothing
  const unapproved = readResult(await f.withInput(actArgv, ask.continuation.stdin), 1);
  expect(unapproved, JSON.stringify(unapproved)).toMatchObject({ status: "rejected",
    reason: expect.stringContaining("criteria result is malformed"), remedy: { argv: ["arc", ...actArgv] } });
  expect(await f.criteriaPasses()).toEqual([]);
  expect(await f.verificationTask()).toBe("open");

  // the Owner's approval of the ask writes the record, closes verification and publishes
  const act = { ...ask.continuation.stdin, approval: ownerApproval };
  expect(readResult(await f.withInput(actArgv, act), 0)).toMatchObject({ status: "published",
    verificationTask: { state: "closed" } });
  const recorded = () => f.criteriaPasses().then(passes => passes.map(({ key, pass }) =>
    [key.number, "launchId" in pass ? pass.launchId : null, pass.approvedBy, pass.approvedAt, pass.dispositions]));
  expect(await recorded()).toEqual([[1, read.launchId, ownerApproval.approvedBy, ownerApproval.approvedAt, []]]);
  expect(await f.verificationTask()).toBe("closed");

  // a replay after the write uses the recorded result and writes nothing twice
  expect(readResult(await f.withInput(actArgv, act), 0)).toMatchObject({ status: "unchanged" });
  expect(await recorded()).toEqual([[1, read.launchId, ownerApproval.approvedBy, ownerApproval.approvedAt, []]]);
  expect(readResult(await readiness(f), 0)).toMatchObject({ locus: "publication-claimed",
    landingReads: { criteria: { state: "recorded", launchId: read.launchId, pass: 1, findings: 0 } } });
}, testTimeout);

it("reruns a criteria read whose result was lost before the publication ask's write", async () => {
  const f = await singleton({ verification: " " });
  const read = await launchBothReads(f);
  await returnToAsk(f, read.launchId);
  // the session lost the result before the approval: the act cannot count the read as clean
  const lost = readResult(await publish(f), 1);
  expect(lost, JSON.stringify(lost)).toMatchObject({ status: "rejected", reason: "Review closure remains open.",
    closure: { blockers: [{ kind: "criteria-read-unfinished", launchId: read.launchId }] } });
  expect(await f.criteriaPasses()).toEqual([]);
  expect(await f.verificationTask()).toBe("open");
  // the remedy: rerun the read, return its result to the ask, and act on the Owner's approval
  const { ask } = await returnToAsk(f, read.launchId);
  expect(readResult(await f.withInput(actArgv, { ...ask.continuation.stdin, approval: ownerApproval }), 0))
    .toMatchObject({ status: "published" });
  expect(await f.criteriaPasses()).toHaveLength(1);
}, testTimeout);

it.each(["the criteria pass", "the criteria pass and the verification close"] as const)(
  "completes the publication act once each after a retry following %s", async (done) => {
    const f = await singleton({ verification: " " });
    const read = await launchBothReads(f);
    const { ask } = await returnToAsk(f, read.launchId);
    const act = { ...ask.continuation.stdin, approval: ownerApproval } as Record<string, unknown> & { approval: object };
    const { approval, ...result } = act;
    // the interrupted act left these effects behind, as it writes them
    expect(readResult(await f.review(["adversarial", "record"], { ...result, ...approval, activity: "criteria", workUnit: slug,
      dispositions: [] }), 0)).toMatchObject({ state: "recorded", payload: { key: { number: 1 } } });
    if (done !== "the criteria pass") {
      expect((await f.cli(["task", "close", "1.1", "--state-only"])).exitCode).toBe(0);
    }
    // a retry under another approval would record a different pass for the launch
    const other = readResult(await f.withInput(actArgv, { ...act, approval: { ...ownerApproval, approvedAt: "2026-12-23T17:00:00Z" } }), 1);
    expect(other, JSON.stringify(other)).toMatchObject({ status: "rejected",
      reason: "A different criteria pass was already recorded for this launch.", remedy: { argv: ["arc", ...actArgv] } });
    const retried = readResult(await f.withInput(actArgv, act), 0);
    expect(retried, JSON.stringify(retried)).toMatchObject({ status: "published", verificationTask: { state: "closed" } });
    expect(await f.criteriaPasses()).toHaveLength(1);
    expect(readResult(await f.withInput(actArgv, act), 0)).toMatchObject({ status: "unchanged" });
    expect(await f.criteriaPasses()).toHaveLength(1);
  }, testTimeout);

it("refuses a returned criteria result that names no unfinished criteria read", async () => {
  const f = await singleton({ verification: " " });
  const read = await launchBothReads(f);
  const { rubric, pass, stopReason, report } = cleanCriteria;
  const file = join(f.cwd, ".git", "other-result.json");
  const stray = "00000000-0000-4000-8000-000000000000";
  await writeFile(file, JSON.stringify({ schemaVersion: 1, launchId: stray, rubric, pass, stopReason, report }));
  const refused = readResult(await f.cli(["review", "pre-publication", slug, "--self-review", "settled", "--change-set", f.changeSet,
    "--lanes", f.lanes, "--criteria-result", file, "--json"]), 1);
  expect(refused, JSON.stringify(refused)).toMatchObject({ error: { code: "invalid-input", message: expect.stringContaining(stray) },
    remedy: { argv: ["arc", "review", "pre-publication", slug] } });
  // the remedy: return the result of the launch whose criteria read is unfinished
  expect((await returnToAsk(f, read.launchId)).ask).toMatchObject({ state: "act-ready",
    landingReads: { criteria: { state: "returned", launchId: read.launchId } } });
}, testTimeout);
