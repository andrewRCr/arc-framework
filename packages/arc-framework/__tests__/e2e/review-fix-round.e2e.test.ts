/** carry a published singleton's fix round from its approval to the next look by the one reference its results name */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { parseReviewFixRound } from "../../src/scripts/review-gate/core/review-fix-round.js";
import { responsePolicyRequest } from "../fixtures/review-response-policy.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { withClosedVerificationPhase } from "../fixtures/verification-task.js";
import { makeGitExec } from "../helpers/integration.js";
import { interruptedReviewWrite } from "../helpers/interrupted-review-write.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { attestRead, installReviewScenarioHost, prepareRead, readResult } from "../helpers/review-closure-e2e.js";
import { continuation, launchSizing, localPrepareRequest, type ReductionFindingsPayload } from "../helpers/review-protocol.js";
import { seedProjectIdentity } from "../helpers/store/seed-store.js";
import { seedIntegratingSingleton } from "../helpers/store/integrating-work-unit.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { cleanupTempDir, createTempRepo, git, runArcNoTty, runArcWithStdin } from "./helpers.js";
import { withResultJson } from "../helpers/review-result-reading.js";
import { timeLimit } from "../helpers/time-limit.js";

const slug = "fix-round";
const branch = `feat/${slug}`;
const repository = "owner/repo";
const identity = SlugSchema.parse("test-user");
const reviewed = "src/report.ts";
const respondArgv = ["arc", "review", "respond", "-"];
// each case took about 25 seconds on Linux; Windows runs these at about six times that
const caseLimitMs = timeLimit("derived748183ms");
const marks = [{ locus: "Success Criteria > 1", state: "[x]", evidence: reviewed, deviation: null }];
const routingFacts = { ...localPrepareRequest().routingFacts, reviewRisk: "sensitive" };
const fixed = { findingId: "report:F1", severity: "minor" as const, locus: `${reviewed}:1`, evidenceUrlOrId: "review:report:F1" };
const rejected = { findingId: "report:F2", severity: "minor" as const, locus: `${reviewed}:1`, evidenceUrlOrId: "review:report:F2" };
const later = { findingId: "report:F3", severity: "minor" as const, locus: `${reviewed}:1`, evidenceUrlOrId: "review:report:F3" };
const answers = [{ read: "code", findingId: fixed.findingId, shippedOutcomeChanged: true, addsDeferral: false }];
const storedAnswers = [{ fixId: fixed.findingId, shippedOutcomeChanged: true, addsDeferral: false }];

/** a design unit whose pull request is open, so a fix after publication asks its two answers */
async function publishedCheckout() {
  const cwd = await createTempRepo("arc-fix-round-");
  onTestFinished(() => cleanupTempDir(cwd));
  const runGit = (...args: string[]) => git(cwd, args);
  const system = join(cwd, ".arc", "system");
  await mkdir(system, { recursive: true });
  await mkdir(join(cwd, ".arc", "user"));
  await writeFile(join(cwd, ".arc", "user", ".npmignore"), "*\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/*\n!.arc/user/.npmignore\n");
  await writeFile(join(system, "arc-config.yml"), "branch.base: main\nbranch.protection: full\narchive.cadence: manual\n"
    + "storage.track_design_docs: none\nreview.standard_sources: [delegated-agent]\nreview.standard_max_passes: 4\n");
  await writeFile(join(system, "arc-checks.yml"), JSON.stringify({
    checks: { verification: { command: [process.execPath, "-e", "process.exit(0)"], inputs: ["src/**"], gate: "merge" } },
  }));
  const origin = join(cwd, ".git", "fixture-origin.git");
  const url = `https://github.com/${repository}.git`;
  await runGit("config", "arc.identity", identity);
  await runGit("init", "--bare", "--initial-branch=main", origin);
  await runGit("remote", "add", "origin", url);
  await runGit("config", `url.${origin}.insteadOf`, url);
  await runGit("add", ".");
  await runGit("commit", "-m", "Configure review and checks");
  await runGit("push", "origin", "main");
  const diffBaseSha = await runGit("rev-parse", "origin/main");
  await runGit("switch", "-c", branch);
  await seedProjectIdentity(cwd, identity);
  const { meta } = await seedWorkUnit(cwd, slug, { identity, branch, bind: cwd, content: `${makeMetaFixture(slug, {
    owner: identity, branch, design: [`spec-${slug}.md`], taskList: `tasks-${slug}.md`,
    workClass: "Light", priority: "P2", lastCompleted: "verification", nextAction: "verification complete",
  })}\n## Completion Notes\n\nAdded the report.\n`,
  taskList: withClosedVerificationPhase("# Tasks\n\n## Success Criteria\n\n- [x] Keep the report stable.", 1),
  records: [{ kind: "work-item/spec", content: "# Report\n\nThe report stays stable.\n" }] });
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, reviewed), "export const report = true;\n");
  await runGit("add", reviewed);
  await runGit("commit", "-m", "Implement the report");
  const headSha = await runGit("rev-parse", "HEAD");
  const host = await installReviewScenarioHost({ directory: join(cwd, ".git", "scenario-host"), origin, branch, repository, pull: 42 });
  await runGit("push", "-u", "origin", branch);
  await host.open();
  const cliIn = (checkout: string, args: string[], request?: unknown, env?: NodeJS.ProcessEnv) => {
    const argv = ["--skip-projection", ...withResultJson(args)];
    const options = { env: { ...host.env, ...env } };
    return request === undefined ? runArcNoTty(argv, checkout, options)
      : runArcWithStdin(argv, checkout, JSON.stringify(request), options);
  };
  const cli = (args: string[], request?: unknown, env?: NodeJS.ProcessEnv) => cliIn(cwd, args, request, env);
  const review = (args: string[], request: unknown, env?: NodeJS.ProcessEnv) => cli(["review", ...withResultJson(args), "-"], request, env);
  const owner = meta.reference.owner;
  const { family, store } = createReviewCompositionContext({ cwd, exec: makeGitExec(cwd), workItem: owner });
  if (family.mode !== "stored") throw new Error("Expected native review state");
  const launches = async () => (await listReviewLaunches(store, owner)).map(({ value }) => value);
  return { cwd, git: runGit, cli, cliIn, review, owner, ports: family.ports, launches, diffBaseSha, headSha, host };
}

type Fixture = Awaited<ReturnType<typeof publishedCheckout>>;
type Finding = typeof fixed;
type Continuation = { argv: string[]; stdin?: Record<string, unknown>; supply?: { path: string[] }[] };

async function sizedAt(f: Fixture, headSha: string, checkout = f.cwd) {
  return launchSizing(readResult(await f.cliIn(checkout, ["review", "changeset", "resolve", "-"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: f.diffBaseSha, headSha } }), 0)).sizedAt;
}

/** a second design unit's linked checkout at the same head, whose launches belong to that unit */
async function otherUnitCheckout(f: Fixture) {
  const other = `${f.cwd}-other`;
  const otherSlug = "other-unit";
  const otherBranch = `feat/${otherSlug}`;
  onTestFinished(() => cleanupTempDir(other));
  await f.git("worktree", "add", "-b", otherBranch, other);
  await seedWorkUnit(other, otherSlug, { identity, branch: otherBranch, bind: other, meta: {
    owner: identity, branch: otherBranch, design: [`spec-${otherSlug}.md`], taskList: `tasks-${otherSlug}.md`,
    workClass: "Light", priority: "P2", lastCompleted: "verification", nextAction: "verification complete",
  }, taskList: "# Tasks\n\n## Success Criteria\n\n- [x] Keep the report stable.\n",
  records: [{ kind: "work-item/spec", content: "# Report\n\nThe report stays stable.\n" }] });
  return other;
}

/** a complete local look at the head that reports the given findings, reduced to its response source */
async function findingsLook(f: Fixture, findings: Finding[]) {
  const prepared = await prepareRead(f.review, { ...localPrepareRequest(), routingFacts,
    launch: { schemaVersion: 1, sizedAt: await sizedAt(f, f.headSha), purpose: "follow-up", criteriaReaderUnavailable: true, marks } },
  "complete");
  await attestRead(f.review, prepared, "first-look", findings);
  return reduceToSource(f, prepared);
}

async function reduceToSource(f: Fixture, prepared: Parameters<typeof continuation>[0]) {
  const reduced = readResult(await f.review(["reduce"], { schemaVersion: 1, ...continuation(prepared) }), 0) as {
    payload: ReductionFindingsPayload;
  };
  return reduced.payload.responseSource;
}

function proposal(source: ReductionFindingsPayload["responseSource"], findings: { finding: Finding; disposition: string }[]) {
  return withReviewReport({ schemaVersion: 1, source, proposal: { severityGatingPolicy: { minorGating: "record-only" },
    findings: findings.map(({ finding, disposition }) => ({ findingId: finding.findingId, sourceVerification: "verified",
      verifiedSeverity: finding.severity, disposition, title: disposition === "fix" ? "Correct the report" : "Keep the report name",
      issue: "The default is wrong.", rationale: "The source confirms the wrong default.", recommendation: "Correct the default.",
      verificationRefs: [finding.locus], openQuestions: [] })) } }) as Record<string, unknown>;
}

/** run a continuation in a fresh process, adding the members it asks the caller to supply */
function follow(f: Fixture, next: Continuation, values: Record<string, unknown> = {}, env?: NodeJS.ProcessEnv) {
  const stdin = structuredClone(next.stdin ?? {});
  for (const { path } of next.supply ?? []) {
    const key = path.join(".");
    expect(values, `the caller supplies ${key}`).toHaveProperty([key]);
    let parent: Record<string, unknown> = stdin;
    for (const segment of path.slice(0, -1)) parent = (parent[segment] ??= {}) as Record<string, unknown>;
    parent[path.at(-1) ?? ""] = values[key];
  }
  return f.cli(withResultJson(next.argv.slice(1)), stdin, env);
}

async function approvedRelease(f: Fixture, restart = false) {
  const source = await findingsLook(f, [fixed, rejected]);
  const request = proposal(source, [{ finding: fixed, disposition: "fix" }, { finding: rejected, disposition: "reject" }]);
  const offer = readResult(await f.review(["respond"], request), 0);
  expect(offer, JSON.stringify(offer)).toMatchObject({ state: "awaiting-approval",
    payload: { postPublicationFixQuestions: [{ read: "code", findingId: fixed.findingId }] } });
  expect(offer.payload).not.toHaveProperty("earlierRejections");
  const { reference, revision, groups } = offer.payload.ask;
  const reply = { ...request, reply: { action: "approve", reference, revision,
    groupIds: groups.map((group: { groupId: string }) => group.groupId),
    approval: { approvedBy: identity, approvedAt: "2026-11-01T18:00:00Z" },
    policyRequest: await responsePolicyRequest(f.cwd, source), postPublicationFixAnswers: answers } };
  if (restart) {
    // the reply's answers live only in what the release prints, so the reply sent again after its write prints them
    const stopped = await f.review(["respond"], reply, await interruptedReviewWrite(f.cwd, "review/evidence"));
    expect(stopped.stdout + stopped.stderr).toContain("Interrupted after review/evidence");
  }
  const release = readResult(await f.review(["respond"], reply), 0);
  const fixRound: unknown = release.payload.fixRound;
  expect(release, JSON.stringify(release)).toMatchObject({ state: "ready-to-fix", payload: { fixRound: expect.any(String),
    commitMessage: expect.stringMatching(/^fix: correct the report\n\nReview disposition set: .*\nContext: tasks-fix-round\.md \(code review\)$/su) },
    continuation: { argv: respondArgv, stdin: { schemaVersion: 1, fixRound }, supply: [{ path: ["verifiedFix", "checkResult"] }],
      reference: { value: fixRound, lifetime: expect.stringContaining("It ends once") } } });
  const longApproval = withReviewReport({ schemaVersion: 1, source, dispositions: release.payload.dispositions,
    policyRequest: reply.reply.policyRequest });
  return { ...release as { payload: { fixRound: string; commitMessage: string }; continuation: Continuation }, reply, longApproval };
}

/** commit the approved fix with the message the release printed, after the project's own check of that message */
async function commitFix(f: Fixture, message: string) {
  await writeFile(join(f.cwd, reviewed), "export const report = false;\n");
  const file = join(f.cwd, ".git", "FIX_MESSAGE");
  await writeFile(file, `${message}\n`);
  const checked = await f.cli(["check", "commit-msg", file]);
  expect(checked.exitCode, checked.stdout + checked.stderr).toBe(0);
  await f.git("add", reviewed);
  await f.git("commit", "-F", file);
  await f.git("push", "origin", branch);
  return f.git("rev-parse", "HEAD");
}

/** submit the verified fix by the round's reference, restarting after each of its writes */
async function verifiedFix(f: Fixture, release: Awaited<ReturnType<typeof approvedRelease>>, fixedHead: string) {
  const unchecked = readResult(await follow(f, { argv: respondArgv, stdin: release.continuation.stdin }), 1);
  expect(unchecked, JSON.stringify(unchecked)).toMatchObject({
    error: { code: "invalid-input", message: expect.stringContaining(`moved from ${f.headSha} to ${fixedHead}`) },
    remedy: { argv: respondArgv, stdin: release.continuation.stdin },
  });
  expect(unchecked.remedy.text).toContain(`arc check new-head --from ${f.headSha} --json`);
  const checkResult = readResult(await f.cli(["check", "new-head", "--from", f.headSha, "--json"]), 0);
  // each restart stops right after the next write lands, until a run finds every write in place
  let restarts = 0;
  for (let run = await follow(f, release.continuation, { "verifiedFix.checkResult": checkResult },
    await interruptedReviewWrite(f.cwd, "review/evidence")); run.exitCode !== 0; restarts += 1) {
    expect(run.stdout + run.stderr).toContain("Interrupted after review/evidence");
    expect(restarts).toBeLessThan(4);
    run = await follow(f, release.continuation, { "verifiedFix.checkResult": checkResult },
      await interruptedReviewWrite(f.cwd, "review/evidence"));
  }
  expect(restarts).toBeGreaterThan(0);
  const performed = readResult(await follow(f, release.continuation, { "verifiedFix.checkResult": checkResult }), 0);
  const { fixRound } = release.payload;
  expect(performed, JSON.stringify(performed)).toMatchObject({ state: expect.stringMatching(/^singleton-(advanced|current)$/u),
    payload: { fixRound, fixHeadSha: fixedHead }, continuation: { reference: { value: fixRound } } });
  expect(await f.ports.evidence.list()).toMatchObject({ status: "complete", records: [{ value: { performance: {
    originatingHeadSha: f.headSha, producedHeadSha: fixedHead,
  } } }] });
  return { performed: performed as { continuation: Continuation }, checkResult };
}

it("carries a published fix round from its approval through the fix to the next look's launch", async () => {
  const f = await publishedCheckout();
  const release = await approvedRelease(f, true);
  const { fixRound } = release.payload;
  expect(parseReviewFixRound(fixRound).answers).toEqual(storedAnswers);
  const approved = await f.ports.evidence.list();

  const longReplay = readResult(await f.review(["respond"], release.longApproval), 1);
  expect(longReplay).toMatchObject({ error: { code: "invalid-input", message: expect.stringContaining("same short approval reply") },
    remedy: { argv: respondArgv } });
  const shortReplay = readResult(await f.review(["respond"], release.reply), 0);
  expect(shortReplay).toMatchObject({ state: "ready-to-fix", payload: { fixRound } });

  const elsewhere = `${f.cwd}-elsewhere`;
  onTestFinished(() => cleanupTempDir(elsewhere));
  await f.git("worktree", "add", "-b", "feat/elsewhere", elsewhere);
  const refused = readResult(await f.cliIn(elsewhere, respondArgv.slice(1), { schemaVersion: 1, fixRound }), 1);
  expect(refused, JSON.stringify(refused)).toMatchObject({
    error: { code: "invalid-input", message: expect.stringMatching(new RegExp(`^The fix round belongs to ${slug} \\(.*this checkout belongs to no work item`, "u")) },
    remedy: { argv: respondArgv, stdin: { schemaVersion: 1, fixRound } },
  });
  // the remedy is the same response in the owner's checkout
  const replayed = readResult(await f.cli(withResultJson(refused.remedy.argv.slice(1)), refused.remedy.stdin), 0);
  expect(replayed).toMatchObject({ state: "ready-to-fix", payload: { fixRound, commitMessage: release.payload.commitMessage } });
  expect(await f.ports.evidence.list()).toEqual(approved);

  const fixedHead = await commitFix(f, release.payload.commitMessage);
  const { performed, checkResult } = await verifiedFix(f, release, fixedHead);
  expect(performed.continuation).toMatchObject({ argv: ["arc", "review", "local", "prepare", "-"],
    stdin: { launch: { schemaVersion: 1, purpose: "follow-up", fixRound } },
    supply: expect.arrayContaining([{ path: ["launch", "marks"], detail: expect.stringContaining("Otherwise an empty list") }]) });

  const values = { evaluatorIdentity: "reviewer-1", routingFacts, "launch.marks": [], "launch.sizedAt": await sizedAt(f, fixedHead) };
  const interrupted = await follow(f, performed.continuation, values, await interruptedReviewWrite(f.cwd, "review/launch"));
  expect(interrupted.exitCode, interrupted.stdout + interrupted.stderr).not.toBe(0);
  let entry = readResult(await follow(f, performed.continuation, values), 0);
  if (entry.state === "coverage-required") {
    const admission = entry.payload.coverageSelectionAction.choices
      .find((choice: { requestedCoverage: string }) => choice.requestedCoverage === "incremental");
    entry = readResult(await follow(f, entry.continuation, { coverageAdmission: admission }), 0);
  }
  expect(entry, JSON.stringify(entry)).toMatchObject({ state: "ready", nextAction: "launch-review" });
  const prepared = entry.payload;
  const atFix = (await f.launches()).filter(launch => launch.binding.kind === "singleton" && launch.binding.singleton.headSha === fixedHead);
  // the fix changed no criterion, so the launch keeps the marks the published head was launched with
  expect(atFix).toMatchObject([{ postPublicationFixes: storedAnswers, criteriaMarking: "re-mark-after-read",
    criteria: marks.map(({ state, evidence }) => ({ state, evidence })) }]);
  // the preparation run again after its launch was written counts from the stored looks, the base unmoved between them
  expect(prepared.baseMergesBetweenFixRounds, JSON.stringify(prepared.baseMergesBetweenFixRounds)).toMatchObject({
    measure: "overlapping-base-merges-between-fix-rounds", producer: "arc review local prepare", status: "observed", value: 0,
    merges: [], launches: { current: atFix[0]?.id } });

  const ended = readResult(await follow(f, release.continuation, { "verifiedFix.checkResult": checkResult }), 1);
  expect(ended, JSON.stringify(ended)).toMatchObject({ error: { message: expect.stringContaining("has ended") },
    remedy: { argv: ["arc", "review", "resolve", "-"] } });
  expect(readResult(await f.cli(ended.remedy.argv.slice(1), ended.remedy.stdin), 0)).toHaveProperty("state");

  await attestRead(f.review, prepared, "fix-read", [later]);
  const laterSource = await reduceToSource(f, prepared);
  const laterOffer = readResult(await f.review(["respond"], proposal(laterSource, [{ finding: later, disposition: "fix" }])), 0);
  expect(laterOffer.payload.earlierRejections).toEqual([{ lane: "standard", producerId: expect.any(String), findingId: rejected.findingId, locus: rejected.locus,
    title: "Keep the report name", reason: "The source confirms the wrong default.", sourceVerification: "verified" }]);
}, caseLimitMs);

it("writes a published fix's answers into its next launch once, and ends the round at a later head", async () => {
  const f = await publishedCheckout();
  const release = await approvedRelease(f);
  const fixedHead = await commitFix(f, release.payload.commitMessage);
  const { fixRound } = release.payload;
  const launch = { schemaVersion: 1, purpose: "follow-up", fixRound, sizedAt: await sizedAt(f, fixedHead), marks };
  const early = readResult(await f.review(["launch"], launch), 1);
  expect(early, JSON.stringify(early)).toMatchObject({ error: { message: expect.stringContaining("has no recorded verified fix") } });
  expect(early.remedy.text).toContain("Submit the verified fix with arc review respond and the same fixRound");
  await verifiedFix(f, release, fixedHead);

  // three refusals before anything is written; their remedies together are the launch that follows them
  const other = await otherUnitCheckout(f);
  const foreign = readResult(await f.cliIn(other, ["review", "launch", "-", "--json"],
    { ...launch, sizedAt: await sizedAt(f, fixedHead, other) }), 1);
  expect(foreign.error.message, JSON.stringify(foreign)).toContain(`The fix round belongs to ${slug} in project`);
  expect(foreign.remedy.text).toContain(`Run the launch in ${slug}'s checkout.`);
  const doubled = readResult(await f.review(["launch"], { ...launch, postPublicationFixes: storedAnswers }), 1);
  expect(doubled.error.message, JSON.stringify(doubled))
    .toContain(`Fix ${fixed.findingId} is answered both by the fix round and by postPublicationFixes.`);
  expect(doubled.remedy.text).toContain("Leave its answers to the fix round");
  await f.git("reset", "--hard", f.headSha);
  await writeFile(join(f.cwd, reviewed), "export const report = 0;\n");
  await f.git("commit", "-am", "Diverge from the fix");
  const diverged = await f.git("rev-parse", "HEAD");
  const unheld = readResult(await f.review(["launch"], { ...launch, sizedAt: await sizedAt(f, diverged) }), 1);
  expect(unheld.error.message, JSON.stringify(unheld)).toContain(`Head ${diverged} does not hold the round's verified fix at ${fixedHead}.`);
  expect(unheld.remedy.text).toContain("Launch at the fix head");
  await f.git("reset", "--hard", fixedHead);
  expect(await f.launches()).not.toContainEqual(expect.objectContaining({ postPublicationFixes: storedAnswers }));

  const stopped = await f.review(["launch"], launch, await interruptedReviewWrite(f.cwd, "review/launch"));
  expect(stopped.stdout + stopped.stderr).toContain("Interrupted after review/launch");
  const recorded = readResult(await f.review(["launch"], launch), 0);
  expect(recorded, JSON.stringify(recorded)).toMatchObject({ state: "recorded", payload: { launch: {
    postPublicationFixes: storedAnswers, binding: { singleton: { headSha: fixedHead } },
    fixRoundApproval: { codeDispositionSetId: parseReviewFixRound(fixRound).code?.dispositionSetId },
  } } });
  // the launch run again after its write counts the same rounds under the same identity
  expect(recorded.payload.baseMergesBetweenFixRounds, JSON.stringify(recorded.payload)).toMatchObject({
    producer: "arc review launch", status: "observed", value: 0, merges: [],
    launches: { current: recorded.payload.launch.id } });
  expect(readResult(await f.review(["launch"], launch), 0).payload.baseMergesBetweenFixRounds)
    .toEqual(recorded.payload.baseMergesBetweenFixRounds);
  expect((await f.launches()).filter(entry => "postPublicationFixes" in entry)).toHaveLength(1);

  await writeFile(join(f.cwd, reviewed), "export const report = null;\n");
  await f.git("commit", "-am", "Follow the fix");
  const laterHead = await f.git("rev-parse", "HEAD");
  const later = { schemaVersion: 1, purpose: "follow-up", sizedAt: await sizedAt(f, laterHead), marks };
  const ended = readResult(await f.review(["launch"], { ...later, fixRound }), 1);
  expect(ended, JSON.stringify(ended)).toMatchObject({ error: { message: expect.stringContaining(
    `The fix round has ended: launch ${String(recorded.payload.launch.id)} recorded its answers at ${fixedHead}`) } });
  expect(ended.remedy.text).toContain("Launch without the fixRound");
  const remedied = readResult(await f.review(["launch"], later), 0);
  expect(remedied, JSON.stringify(remedied)).toMatchObject({ state: "recorded" });
  expect(remedied.payload.launch).not.toHaveProperty("postPublicationFixes");

  // a stop after the launch that holds the answers records none of its own
  const offered = readResult(await f.review(["stop"], { schemaVersion: 1, action: "offer", terms: { withdrawals: [],
    fixes: [{ kind: "code", dispositionSetId: parseReviewFixRound(fixRound).code?.dispositionSetId, findingIds: [fixed.findingId] }] } }), 0);
  const accept = { schemaVersion: 1, action: "accept", offerReference: offered.payload.offerReference,
    judgment: { mode: "owner-accepted", covers: "The fix read at the later head.", reason: "Accept the remaining risk." } };
  const launchedFirst = readResult(await f.review(["stop"], { ...accept, fixRound }), 1);
  expect(launchedFirst.error.message, JSON.stringify(launchedFirst)).toContain(
    `The fix round has ended: launch ${String(recorded.payload.launch.id)} recorded its answers at ${fixedHead}.`);
  expect(launchedFirst.remedy.text).toContain("Accept the stop without the fixRound");
  const stop = readResult(await f.review(["stop"], accept), 0);
  expect(stop, JSON.stringify(stop)).toMatchObject({ state: "owner-accepted" });
  expect(stop.payload.decision.choice).not.toHaveProperty("postPublicationFixes");
}, caseLimitMs);

it("ends the fix round and lands the unchanged head after the Owner withdraws the approved set", async () => {
  const f = await publishedCheckout();
  const release = await approvedRelease(f);
  const { fixRound } = release.payload;
  const dispositionSetId = parseReviewFixRound(fixRound).code?.dispositionSetId;
  const offered = readResult(await f.review(["stop"], { schemaVersion: 1, action: "offer", terms: { fixes: [],
    withdrawals: [{ kind: "code", dispositionSetId, findingIds: [fixed.findingId] }] } }), 0);
  expect(readResult(await f.review(["stop"], { schemaVersion: 1, action: "accept", offerReference: offered.payload.offerReference,
    judgment: { mode: "owner-accepted", covers: "The withdrawn fix.", reason: "Leave the default as it is." } }), 0))
    .toMatchObject({ state: "owner-accepted" });
  const ended = readResult(await f.review(["respond"], { schemaVersion: 1, fixRound }), 1);
  expect(ended.error.message, JSON.stringify(ended))
    .toContain(`This fix round has ended: the Owner's accepted stop withdrew approved set ${String(dispositionSetId)}`);
  expect(ended.remedy).toMatchObject({ argv: ["arc", "review", "resolve", "-"] });
  expect(readResult(await f.cli(ended.remedy.argv.slice(1), ended.remedy.stdin), 0)).toHaveProperty("state");

  await seedIntegratingSingleton(f.cwd, slug, identity);
  readResult(await f.cli(["check", "new-head", "--from", f.diffBaseSha, "--json"]), 0);
  const checkpoint = readResult(await f.cli(["integrate", "checkpoint", slug]));
  expect(checkpoint, JSON.stringify(checkpoint)).toMatchObject({ state: "ready", payload: { approvedHead: f.headSha,
    interlockSurface: { machineEvidence: { text: expect.not.stringContaining("- Settlement:") } } } });
  expect(readResult(await follow(f, checkpoint.continuation), 0)).toMatchObject({ state: "merged" });
  expect(await f.host.merges()).toHaveLength(1);
  expect(await f.git("rev-parse", "HEAD")).toBe(f.headSha);
}, caseLimitMs);
