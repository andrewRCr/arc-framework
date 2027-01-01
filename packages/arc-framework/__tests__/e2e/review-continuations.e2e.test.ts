/** run every continuation an Errand's and a singleton's landing names, each in a fresh CLI process */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import type { z } from "zod";
import { BaseMergePrintedResultSchema } from "../../src/scripts/base/merge-continuation.js";
import { IntegrationCheckpointPrintedResultSchema } from "../../src/scripts/integration/checkpoint-continuation.js";
import { ChangeRequestOpenResultSchema } from "../../src/scripts/review-gate/change-request-open.js";
import { ChangeRequestResolvePrintedResultSchema, ChecksAwaitPrintedResultSchema }
  from "../../src/scripts/review-gate/change-request-continuations.js";
import {
  LocalAttestCommandEnvelopeSchema, LocalCancelCommandEnvelopeSchema, LocalPrepareCommandEnvelopeSchema, LocalResumeCommandEnvelopeSchema,
  ReduceCommandEnvelopeSchema,
} from "../../src/scripts/review-gate/core/review-local-continuations.js";
import { ReviewStopCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-stop-continuation.js";
import { HostedAwaitPrintedResultSchema, HostedRequestCommandResultSchema, HostedSettleCommandResultSchema }
  from "../../src/scripts/review-gate/hosted/hosted-continuations.js";
import { SingletonPrePublicationResultSchema } from "../../src/scripts/review-gate/policy/singleton-pre-publication-result.js";
import { ReviewResolvePrintedEnvelopeSchema } from "../../src/scripts/review-gate/review-resolve-continuations.js";
import { ReviewRespondPrintedEnvelopeSchema } from "../../src/scripts/review-gate/review-respond-continuations.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { evaluatorDisclosure } from "../fixtures/evaluator-disclosure.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import { branch as errandBranch, identity, seedHostedErrand, slug as errandSlug } from "../helpers/hosted-admission-e2e.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { setupWorktreeSiblings } from "../helpers/multi-clone.js";
import { cleanCriteriaValues } from "../helpers/landing-driver.js";
import { installReviewScenarioHost, readResult } from "../helpers/review-closure-e2e.js";
import { continuationWalk, continuedArmKeys, installOpeningHost, type Continuation } from "../helpers/review-continuation-walk.js";
import { launchSizing, localPrepareRequest, type LocalPreparePayload } from "../helpers/review-protocol.js";
import { seedProjectIdentity } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { git, runArcNoTty, runArcWithStdin } from "./helpers.js";

const repository = "owner/repo";
const pullRequest = 42;
const singletonSlug = "continued-unit";
// each walk took about 12 seconds on a shared runner; the limits allow more than twenty times that
const walkLimit = process.platform === "win32" ? 600_000 : 300_000;
const cliLimit = process.platform === "win32" ? 120_000 : 40_000;
const standardReview = { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
  rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest };
const routingFacts = { ...localPrepareRequest().routingFacts, reviewRisk: "sensitive" };
const reduced = expect.stringMatching(/^review reduce (settled|advisory-complete) \/ none$/u);

/** what each verb the walks reach prints */
const PRINTED: Record<string, z.ZodType> = {
  "review local prepare": LocalPrepareCommandEnvelopeSchema, "review local attest": LocalAttestCommandEnvelopeSchema,
  "review local resume": LocalResumeCommandEnvelopeSchema, "review local cancel": LocalCancelCommandEnvelopeSchema,
  "review reduce": ReduceCommandEnvelopeSchema, "review respond": ReviewRespondPrintedEnvelopeSchema,
  "review stop": ReviewStopCommandEnvelopeSchema, "review hosted request": HostedRequestCommandResultSchema,
  "review hosted await": HostedAwaitPrintedResultSchema, "review hosted settle": HostedSettleCommandResultSchema,
  "review resolve": ReviewResolvePrintedEnvelopeSchema, "review pre-publication": SingletonPrePublicationResultSchema,
  "review change-request open": ChangeRequestOpenResultSchema, "review change-request resolve": ChangeRequestResolvePrintedResultSchema,
  "review checks await": ChecksAwaitPrintedResultSchema, "integrate checkpoint": IntegrationCheckpointPrintedResultSchema,
  "base merge": BaseMergePrintedResultSchema,
};

/** the arms of verbs whose printed result this test enumerates */
const printedArms = (arms: readonly string[]) => arms.filter(arm => Object.keys(PRINTED).some(verb => arm.startsWith(`${verb} `)));

const ERRAND_WALKED = [
  "review resolve closure-open / finish-review", "review resolve ready / local-prepare", "review local prepare ready / launch-review",
  "review local attest attested-current / reduce", "review resolve act-ready / push", "review change-request open push-required / push",
  "review change-request open open / review", "review resolve act-ready / request-approval",
];
const SINGLETON_WALKED = [
  "review pre-publication closure-open / finish-review", "review local prepare ready / launch-review",
  "review local attest attested-current / reduce", "review pre-publication act-ready / publish", "review pre-publication act-ready / push",
  "review change-request open push-required / push", "review change-request open open / review",
  "integrate checkpoint ready / request-approval",
];

/** the continued arms a clean landing does not reach, by what it would take to reach them */
const NOT_WALKED: Record<string, string[]> = {
  "an approval given ahead, which the Errand's merge act walks in its own suite": ["review resolve act-ready / merge-given"],
  "a read that reports findings, and the response, approval and fix that follow": [
    "review local resume respond-to-findings / respond", "review reduce findings / respond",
    "review respond awaiting-approval / obtain-approval", "review respond ready-to-fix / apply-fix", "review respond settled / reduce",
    "review respond already-settled / reduce", "review respond fix-not-performed / complete-verified-fix",
    "review respond local-result-accepted / reduce", "review respond singleton-advanced / continue-review",
    "review respond singleton-current / continue-review", "review respond errand-advanced / continue-review",
    "review respond errand-current / continue-review",
  ],
  "a hosted source, whose provider the walks' host does not run": [
    "review hosted request requested / await", "review hosted await completion-not-observed / await", "review hosted await pending / await",
    "review hosted await pending / inspect-or-extend", "review hosted await clean / review-again", "review hosted await findings / triage",
    "review hosted settle fix-not-performed / complete-verified-fix", "review resolve ready / hosted-request",
    "review resolve awaiting-change-request / open-change-request",
  ],
  "a head that moves under the read or the landing": [
    "review local prepare stale-target / prepare-current-target", "review local attest stale-target / prepare-current-target",
    "review local resume stale-target / prepare-current-target", "review reduce stale-target / prepare-current-target",
    "review respond stale-target / prepare-current-target", "review resolve stale-target / select-scope",
    "base merge base-moved / rerun-checkpoint", "base merge head-moved / rerun-checkpoint",
    "base merge head-contained-by-base / rerun-checkpoint", "integrate checkpoint reconciled / run-quality-gates",
  ],
  "a reader that is unavailable, suspended, expired, cancelled or refused": [
    "review local prepare unavailable / operator-repair", "review local attest expired / rerun-review",
    "review local attest terminal-operation / rerun-review", "review local attest not-attestable / rerun-review",
    "review local attest disclosure-missing / complete-disclosure", "review local attest author-run / rerun-review",
    "review local resume suspended / wait", "review local resume expired / rerun-review",
    "review local resume terminal-operation / rerun-review", "review local cancel cancelled / rerun-review",
    "review local cancel cancelled / finish-cancel", "review local cancel terminal-operation / resume-review",
    "review reduce retryable / retry",
  ],
  "an Owner's decision on separation, a stop or one more pass": [
    "review local attest separation-failure / accept-or-rerun", "review respond separation-failure / accept-or-rerun",
    "review respond rerun-local-review / prepare-local-review", "review stop offered / obtain-owner-acceptance",
    "review resolve approval-required / obtain-ceiling-override",
  ],
  "a read whose coverage or chunks are chosen, or that is already attested": [
    "review local prepare coverage-required / select-coverage", "review local prepare review-complete / reduce",
    "review local resume review-complete / reduce", "review resolve chunk-pending / continue-chunks",
    "review resolve coverage-required / select-coverage",
  ],
  "a change request resolved before it is opened, or checks still running": [
    "review change-request resolve none / create-change-request", "review change-request resolve open / reuse-change-request",
    "review change-request resolve closed-unmerged / reopen-change-request", "review checks await pending / await",
    "review checks await unavailable / retry",
  ],
  "a merge its command would not send yet": [
    "review resolve merge-not-ready / await", "review resolve merge-not-ready / stop", "review resolve merge-not-ready / retry",
    "review resolve merge-not-ready / reconcile-base", "review resolve merge-not-ready / reconcile-regenerable",
  ],
  "a landing that must commit its boundary, settle a Candidate's applicability, or stop": [
    "integrate checkpoint candidate-publication-commit-required / commit-boundary",
    "integrate checkpoint candidate-applicability / request-authority", "integrate checkpoint candidate-applicability / rerun-checkpoint",
    "integrate checkpoint candidate-applicability / stop", "integrate checkpoint candidate-applicability / upgrade",
    "base merge merged / run-quality-gates", "base merge conflict / stop", "base merge blocked / stop",
  ],
};

async function checkout(kind: "singleton" | "errand") {
  const slug = kind === "errand" ? errandSlug : singletonSlug;
  const branch = kind === "errand" ? errandBranch : `feat/${slug}`;
  const { sibling: cwd, primary, origin, cleanup } = await setupWorktreeSiblings({ siblingBranch: branch });
  onTestFinished(cleanup);
  const runGit = (...args: string[]) => git(cwd, args);
  const url = `https://github.com/${repository}.git`;
  const system = join(cwd, ".arc", "system");
  await mkdir(system, { recursive: true });
  await mkdir(join(cwd, ".arc", "user"));
  await writeFile(join(cwd, ".arc", "user", ".npmignore"), "*\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/*\n!.arc/user/.npmignore\n");
  await writeFile(join(system, "arc-config.yml"), "branch.base: main\narchive.cadence: manual\nbranch.protection: full\n"
    + "storage.track_design_docs: none\nreview.standard_sources: [delegated-agent]\nreview.standard_max_passes: 8\n");
  await writeFile(join(system, "arc-checks.yml"), JSON.stringify({
    checks: { verification: { command: [process.execPath, "-e", "process.exit(0)"], inputs: ["src/**"], gate: "merge" } },
  }));
  await runGit("config", "arc.identity", identity);
  await runGit("config", `url.${origin}.insteadOf`, url);
  await runGit("remote", "set-url", "origin", url);
  await runGit("add", ".");
  await runGit("commit", "-m", "Configure the review");
  await runGit("push", "origin", "HEAD:main");
  await runGit("fetch", "origin", "main");
  const base = await runGit("rev-parse", "origin/main");
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, "src", "change.ts"), "export const reviewed = true;\n");
  await runGit("add", "src/change.ts");
  await runGit("commit", "-m", "Add the reviewed contribution");
  const head = await runGit("rev-parse", "HEAD");
  const location = join(primary, ".git", "scenario-host");
  const host = await installReviewScenarioHost({ directory: location, origin, branch, repository, pull: pullRequest });
  const opening = await installOpeningHost(join(primary, ".git", "opening-host"),
    { directory: location, pullUrl: `https://github.com/${repository}/pull/${pullRequest}`, env: host.env });
  const env = { ...host.env, ...opening };
  const cli = (args: string[], input?: unknown) => {
    const options = { timeout: cliLimit, env };
    // projection leases have their own live read and write protocol
    const argv = ["--skip-projection", ...args];
    return input === undefined ? runArcNoTty(argv, cwd, options) : runArcWithStdin(argv, cwd, JSON.stringify(input), options);
  };
  const files = { title: join(location, "title.txt"), body: join(location, "body.txt") };
  await writeFile(files.title, "Land the reviewed contribution\n");
  await writeFile(files.body, "Adds the reviewed contribution.\n");
  const walk = continuationWalk({ cli, git: args => git(cwd, args), files });
  const saveProjection = () => runArcNoTty(["save", "--json"], cwd, { timeout: cliLimit, env });
  return { cwd, branch, slug, base, head, cli, walk, location, saveProjection, mergeAttempts: host.attempts };
}

type Checkout = Awaited<ReturnType<typeof checkout>>;

/** the clean result an evaluator returns for a prepared read */
function cleanRead(prepared: LocalPreparePayload, runId: string) {
  const { target, reviewerPayload } = prepared;
  return { status: "complete", result: "clean", findings: [], applicabilityId: null, disclosure: evaluatorDisclosure(),
    reviewRunId: runId, targetId: target.targetId, headSha: target.headSha, headTree: target.headTree,
    rubricVersion: reviewerPayload.guidance.rubricVersion, rubricDigest: reviewerPayload.guidance.rubricDigest,
    sourceDigest: reviewerPayload.sourceDigest, guidanceDigest: reviewerPayload.guidanceDigest,
    evaluatorIdentity: prepared.request.evaluatorIdentity };
}

/** the launch an author composes over the sizing run at the head, with the criteria marks a design unit carries */
async function launchAtHead(f: Checkout, marks: unknown[] = []) {
  const sizing = readResult(await f.cli(["review", "changeset", "resolve", "-"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: f.base, headSha: f.head } }), 0);
  return { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", criteriaReaderUnavailable: true, marks };
}

/** follow a prepared read through its attestation and reduction, supplying the coverage and the evaluator's result */
async function readThrough(f: Checkout, continuation: Continuation, runId: string, marks: unknown[] = []) {
  const launch = await launchAtHead(f, marks);
  let prepared = await f.walk.follow(continuation, { evaluatorIdentity: "reviewer-1", routingFacts, launch,
    "launch.sizedAt": launch.sizedAt, "launch.marks": launch.marks });
  if (prepared?.state === "coverage-required") {
    const { choices } = (prepared.payload as { coverageSelectionAction: { choices: { requestedCoverage: string }[] } })
      .coverageSelectionAction;
    prepared = await f.walk.follow(requireContinuation(prepared),
      { coverageAdmission: choices.find(choice => choice.requestedCoverage === "complete") });
  }
  expect(prepared, JSON.stringify(prepared)).toMatchObject({ state: "ready", nextAction: "launch-review" });
  const ready = prepared as { payload: LocalPreparePayload };
  const attested = await f.walk.follow(requireContinuation(prepared), { result: cleanRead(ready.payload, runId) });
  expect(attested, JSON.stringify(attested)).toMatchObject({ state: "attested-current" });
  // a clean read reduces to its end, which the vehicle's own entry follows
  const reduce = requireContinuation(attested);
  const reduced = await f.walk.follow(reduce);
  expect(reduced).toMatchObject({ nextAction: "none" });
  // the reduction replays, so its terminal result reads again without the flag
  await f.walk.reread(reduce.argv.slice(1), reduce.stdin, reduced ?? {});
}

type Drained = (Record<string, unknown> & { continuation?: Continuation; error?: unknown; remedy?: Continuation }) | undefined;

/** follow a result's continuations, and a refusal's remedy, until one ends, supplying a clean local read's judgments */
async function drain(f: Checkout, result: Drained) {
  let current = result;
  for (let step = 0; ; step += 1) {
    const next = current?.continuation ?? (current?.error === undefined ? undefined : current.remedy);
    if (current === undefined || next === undefined) return current;
    expect(step, JSON.stringify(f.walk.arms)).toBeLessThan(6);
    const prepared = current.state === "ready" && current.nextAction === "launch-review"
      ? { result: cleanRead(current.payload as LocalPreparePayload, `drained-${String(step)}`) } : {};
    current = await f.walk.follow(next, { evaluatorIdentity: "reviewer-1", routingFacts, launch: await launchAtHead(f), ...prepared },
      null);
  }
}

function requireContinuation(result: { continuation?: Continuation } | undefined): Continuation {
  expect(result, JSON.stringify(result)).toHaveProperty("continuation");
  return (result as { continuation: Continuation }).continuation;
}

/** open the pull request through the continuation the act names, pushing the head it asks for */
async function openThrough(f: Checkout, act: { continuation?: Continuation } | undefined) {
  const owed = await f.walk.follow(requireContinuation(act));
  expect(owed, JSON.stringify(owed)).toMatchObject({ state: "push-required", nextAction: "push" });
  await f.walk.follow(requireContinuation(owed));
  const opened = await f.walk.follow((owed as unknown as { retry: Continuation }).retry);
  expect(opened, JSON.stringify(opened)).toMatchObject({ state: "open", nextAction: "review", candidate: { number: pullRequest } });
  return opened;
}

it("reaches an Errand's merge by running each continuation its review and landing name", async () => {
  const f = await checkout("errand");
  await seedHostedErrand(f.cwd);
  const entry = (errandAct: string, pull: number | null) => ({ schemaVersion: 1, errandAct, lane: "standard",
    frontlineActive: false, standardReview, completedPasses: 0, attempts: [], target: { repository, pullRequest: pull, headSha: f.head } });

  const owedPush = await f.walk.enter(["review", "resolve", "-"], entry("push", null));
  expect(owedPush, JSON.stringify(owedPush)).toMatchObject({ state: "closure-open", nextAction: "finish-review" });
  await f.walk.reread(["review", "resolve", "-"], entry("push", null), owedPush);
  const { errandAct: _act, ...laneEntry } = entry("push", null);
  void _act;
  const owedRead = await f.walk.enter(["review", "resolve", "-"], laneEntry);
  expect(owedRead, JSON.stringify(owedRead)).toMatchObject({ state: "ready", nextAction: "local-prepare" });
  await readThrough(f, requireContinuation(owedRead), "clean-errand");

  const push = await f.walk.follow(requireContinuation(owedPush));
  expect(push, JSON.stringify({ push, arms: f.walk.arms })).toMatchObject({ state: "act-ready", nextAction: "push" });
  const opened = await openThrough(f, push);
  expect(await drain(f, opened), JSON.stringify(f.walk.arms)).toHaveProperty("state");

  const ask = await f.walk.enter(["review", "resolve", "-"], entry("merge", pullRequest));
  expect(ask).toMatchObject({ state: "act-ready", nextAction: "request-approval" });
  await f.walk.reread(["review", "resolve", "-"], entry("merge", pullRequest), ask);
  const continuation = requireContinuation(ask);
  const hint = continuation.supply?.find(({ path }) => path[0] === "mergeMethod")?.detail;
  const command = hint?.match(/`(arc [^`]+)`/u)?.[1]?.split(" ") ?? [];
  expect(command).toEqual(["arc", "review", "merge-method", "resolve", "--base", "main"]);
  const { method, policyFingerprint } = readResult(await f.cli(command.slice(1)), 0);
  const landed = await f.walk.follow(continuation, { mergeMethod: { method, policyFingerprint } });
  expect(landed, JSON.stringify(landed)).toMatchObject({ state: "merged", nextAction: "retry",
    close: { state: "blocked", detail: expect.stringContaining("projection index") } });
  expect(readResult(await f.saveProjection(), 0)).toMatchObject({ status: "ok" });
  const closed = await f.walk.follow(requireContinuation(landed));
  expect(closed, JSON.stringify(closed)).toMatchObject({ operation: "errand-close", outcome: "applied" });
  expect(await f.mergeAttempts()).toHaveLength(1);

  expect(f.walk.unfollowed()).toEqual([]);
  expect(f.walk.arms).toEqual([
    "review resolve closure-open / finish-review", "review resolve ready / local-prepare", "review local prepare ready / launch-review",
    "review local attest attested-current / reduce", reduced,
    "review resolve act-ready / push", "review change-request open push-required / push",
    // the push continuation carries the entry's lane facts as composed before the read, so the lane's next look is
    // refused with the remedy that re-resolves at the recorded pass
    "review change-request open open / review", "review resolve ready / local-prepare", "review local prepare refused invalid-input",
    "review resolve pass-complete / none", "review resolve act-ready / request-approval",
    "errand merge merged / retry", "errand close applied",
  ]);
  expect(new Set(printedArms(f.walk.continued))).toEqual(new Set(ERRAND_WALKED));
}, walkLimit);

async function configureSingleton(f: Checkout) {
  await seedProjectIdentity(f.cwd, identity);
  await seedWorkUnit(f.cwd, f.slug, { identity, branch: f.branch, bind: f.cwd,
    content: `${makeMetaFixture(f.slug, { owner: identity, branch: f.branch, workClass: "Light", priority: "P2",
      design: [`spec-${f.slug}.md`], taskList: `tasks-${f.slug}.md`, lastCompleted: "verification",
      nextAction: "verification complete" })}\n## Completion Notes\n\nAdded reviewed content.\n`,
    taskList: verificationTaskList("x").replace("## **Phase", "## Success Criteria\n\n- [x] Add the contribution.\n\n## **Phase"),
    records: [{ kind: "work-item/spec", content: "# Continued design unit\n" }],
  });
  const changeSet = join(f.location, "change-set.json");
  const lanes = join(f.location, "lanes.json");
  await writeFile(changeSet, JSON.stringify({ changeSetState: "known", ...routingFacts }));
  await writeFile(lanes, JSON.stringify({ standard: { scopeMode: "whole-target" } }));
  await git(f.cwd, ["config", "user.name", identity]);
  await git(f.cwd, ["config", "--unset", "arc.identity"]);
  return ["review", "pre-publication", f.slug, "--self-review", "settled", "--change-set", changeSet, "--lanes", lanes];
}

it("reaches a singleton's merge by running each continuation its review and landing name", async () => {
  const f = await checkout("singleton");
  const prePublication = await configureSingleton(f);
  const pending = await f.walk.enter(prePublication);
  expect(pending, JSON.stringify(pending)).toMatchObject({ locus: "review-pending", state: "closure-open", nextAction: "finish-review" });

  // the pending boundary names the read, whose launch carries the author's criteria marks, and keeps its re-entry beside it
  await readThrough(f, requireContinuation(pending), "clean-singleton",
    [{ locus: "Success Criteria > 1", state: "[x]", evidence: "src/change.ts", deviation: null }]);
  const unfinished = await f.walk.follow((pending as unknown as { retry: Continuation }).retry, {}, 1);
  expect(unfinished, JSON.stringify(unfinished)).toMatchObject({ closure: { blockers: [{ kind: "criteria-read-unfinished" }] } });
  const ready = await f.walk.follow((unfinished as unknown as { remedy: Continuation }).remedy, cleanCriteriaValues());
  expect(ready, JSON.stringify(ready)).toMatchObject({ locus: "publication-ready", state: "act-ready", nextAction: "publish" });
  const published = await f.walk.follow(requireContinuation(ready),
    { "approval.approvedBy": identity, "approval.approvedAt": "2026-12-24T10:00:00Z" });
  expect(published).toMatchObject({ status: "published" });
  const claimed = await f.walk.enter(prePublication);
  expect(claimed, JSON.stringify(claimed)).toMatchObject({ locus: "publication-claimed", state: "act-ready", nextAction: "push" });
  await f.walk.reread(prePublication, undefined, claimed);
  const opened = await openThrough(f, published);
  const reused = await f.walk.follow(requireContinuation(claimed));
  expect(reused, JSON.stringify(reused)).toMatchObject({ state: "open", effect: "reused", candidate: { number: pullRequest } });
  const statuses = [];
  for (const request of [opened, reused]) {
    const status = await f.walk.follow(requireContinuation(request));
    expect(status, JSON.stringify(status)).toMatchObject({ target: { headSha: f.head }, state: "settled" });
    statuses.push(status ?? {});
  }

  // the settled review names the checkpoint, the same command from each status read
  const checkpoint = await f.walk.follow(requireContinuation(statuses[0] ?? {})) ?? {};
  expect(checkpoint, JSON.stringify(checkpoint)).toMatchObject({ state: "ready", nextAction: "request-approval" });
  const approval = await f.walk.reread(["integrate", "checkpoint", f.slug], undefined, checkpoint);
  expect(approval.some(line => line.startsWith("Reference checkpoint-v1:")), approval.join("\n")).toBe(true);
  const merge = requireContinuation(checkpoint);
  const merged = await f.walk.follow(merge);
  expect(merged).toMatchObject({ state: "merged" });
  await f.walk.reread(merge.argv.slice(1), undefined, merged ?? {});

  expect(f.walk.unfollowed()).toEqual([]);
  expect(f.walk.arms).toEqual([
    "review pre-publication closure-open / finish-review", "review local prepare ready / launch-review",
    "review local attest attested-current / reduce", reduced, "review pre-publication refused review-closure-open",
    "review pre-publication act-ready / publish", "publish published / -", "review pre-publication act-ready / push",
    "review change-request open push-required / push", "review change-request open open / review",
    "review change-request open open / review", expect.stringMatching(/^review status /u), expect.stringMatching(/^review status /u),
    "integrate checkpoint ready / request-approval", expect.stringMatching(/^integrate merge merged /u),
  ]);
  expect(new Set(printedArms(f.walk.continued))).toEqual(new Set(SINGLETON_WALKED));
}, walkLimit);

it("pins each continued arm the walks do not reach", () => {
  const walked = new Set([...ERRAND_WALKED, ...SINGLETON_WALKED]);
  const pinned = Object.values(NOT_WALKED).flat();
  expect(pinned.filter(key => walked.has(key))).toEqual([]);
  expect(new Set(pinned).size).toBe(pinned.length);
  expect(new Set(continuedArmKeys(PRINTED))).toEqual(new Set([...walked, ...pinned]));
});
