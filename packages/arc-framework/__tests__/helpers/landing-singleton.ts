/**
 * a design unit on its own branch, set up to land end to end, and the landing's steps a case composes from its results.
 *
 * @module
 */
import { mkdir, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { expect, onTestFinished } from "vitest";

import { SlugSchema } from "../../src/lib/kernel/index.js";
import { readStoredSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { listAdversarialPasses } from "../../src/scripts/review-gate/runtime/adversarial-record-command.js";
import { resolveWorkUnitSpecExportPath } from "../../src/lib/layout/index.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import { cleanupTempDir, createTempRepo, git } from "../e2e/helpers.js";
import { cleanCriteriaValues, landingDriver, namedCommand, type LandingDriver, type LandingInterlocks, type Printed } from "./landing-driver.js";
import { makeMetaFixture } from "./meta-fixture.js";
import { installReviewScenarioHost } from "./review-closure-e2e.js";
import { installOpeningHost } from "./review-continuation-walk.js";
import { installHostedReviewer } from "./landing-hosted.js";
import { follow, installPassReviewer, suppliedValues, type ReadScript } from "./landing-reads.js";
import { makeGitExec } from "./integration.js";
import { localPrepareRequest } from "./review-protocol.js";
import { seedProjectIdentity } from "./store/seed-store.js";
import { seedWorkUnit } from "./store/seed-work-unit.js";

export const slug = "landed-unit";
export const branch = `feat/${slug}`;
const repository = "owner/repo";
const pull = 42;
export const changedPath = "src/landed.ts";
export const exportPath = resolveWorkUnitSpecExportPath(slug);
export const marks = [{ locus: "Success Criteria > 1", state: "[x]", evidence: changedPath, deviation: null }];
export const approval = { "approval.approvedBy": "test-user", "approval.approvedAt": "2026-12-23T16:00:00Z" };

/**
 * a design unit on its own branch whose change is committed and whose verification changed no tracked file.
 *
 * @param options - A committed spec copy, the design-doc tracking, the release interlocks set in the checkout's Git
 *   configuration, and the review sources, one local source unless the case names others; a hosted source gets a
 *   pull-request reviewer on the host; the complete-pass ceiling is the default unless set, the change is of sensitive
 *   risk unless the case says routine, and a layered design holds a PRD and an RFC in place of one spec.
 */
export async function singleton(options: { reviewCopy?: boolean; trackDesignDocs?: "none" | "specs";
  interlocks?: LandingInterlocks; sources?: readonly string[]; maxPasses?: number; reviewRisk?: "routine" | "sensitive"; layered?: boolean;
  registerCleanup?(cleanup: () => Promise<void>): void } = {}) {
  const cwd = await createTempRepo("arc-landing-cases-");
  (options.registerCleanup ?? onTestFinished)(() => cleanupTempDir(cwd));
  const run = (...args: string[]) => git(cwd, args);
  const origin = join(cwd, ".git", "fixture-origin.git");
  await mkdir(join(cwd, ".arc", "system"), { recursive: true });
  await writeFile(join(cwd, ".arc", "system", "arc-config.yml"), "branch.base: main\narchive.cadence: manual\n"
    + `storage.track_design_docs: ${options.trackDesignDocs ?? "none"}\n`
    + `review.standard_sources: [${(options.sources ?? ["delegated-agent"]).join(", ")}]\n`
    + (options.maxPasses === undefined ? "" : `review.standard_max_passes: ${String(options.maxPasses)}\n`));
  await writeFile(join(cwd, ".arc", "system", "arc-checks.yml"), JSON.stringify({
    checks: { verification: { command: [process.execPath, "-e", "process.exit(0)"], inputs: ["src/**"], gate: "merge" } },
  }));
  await mkdir(join(cwd, ".arc", "user"));
  await writeFile(join(cwd, ".arc", "user", ".npmignore"), "*\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/user/*\n!.arc/user/.npmignore\n.arc/system/.internal/\n");
  await run("add", "-A");
  await run("commit", "-m", "Configure review and checks");
  await run("init", "--bare", "--initial-branch=main", origin);
  await run("remote", "add", "origin", `https://github.com/${repository}.git`);
  await run("config", `url.${origin}.insteadOf`, `https://github.com/${repository}.git`);
  await run("push", "origin", "main");
  await run("switch", "-c", branch);
  if (options.interlocks !== undefined) {
    await run("config", "arc.commitInterlock", options.interlocks.commit);
    await run("config", "arc.pushInterlock", options.interlocks.push);
  }
  await seedProjectIdentity(cwd, SlugSchema.parse("test-user"));
  const design = options.layered ? [`spec-${slug}-prd.md`, `spec-${slug}-rfc.md`] : [`spec-${slug}.md`];
  const { meta: { reference: { owner } } } = await seedWorkUnit(cwd, slug, { identity: "test-user", branch, bind: cwd,
    content: `${makeMetaFixture(slug, { owner: "test-user", branch, workClass: "Light", priority: "P2",
      design, taskList: `tasks-${slug}.md`, lastCompleted: "verification",
      nextAction: "verification complete" })}\n## Completion Notes\n\nAdded the landed content.\n`,
    taskList: verificationTaskList(" ").replace("## **Phase", "## Success Criteria\n\n- [x] Land the content.\n\n## **Phase"),
    records: options.layered ? [{ kind: "work-item/companion", key: "spec-prd", content: "# Landed unit PRD\n" },
      { kind: "work-item/companion", key: "spec-rfc", content: "# Landed unit RFC\n" }]
      : [{ kind: "work-item/spec", content: "# Landed unit\n" }],
  });
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, changedPath), "export const landed = true;\n");
  if (options.reviewCopy) {
    await mkdir(join(cwd, exportPath, ".."), { recursive: true });
    await writeFile(join(cwd, exportPath), "# Landed unit\n");
  }
  await run("add", "-A");
  await run("commit", "-m", "Add the landed content");
  const scenario = join(cwd, ".git", "scenario-host");
  const host = await installReviewScenarioHost({ directory: scenario, origin, branch, repository, pull });
  const opening = await installOpeningHost(join(cwd, ".git", "opening-host"),
    { directory: scenario, pullUrl: `https://github.com/${repository}/pull/${pull}`, env: host.env });
  const routingFacts = { ...localPrepareRequest().routingFacts, reviewRisk: options.reviewRisk ?? "sensitive" };
  const changeSet = join(cwd, ".git", "change-set.json");
  const lanes = join(cwd, ".git", "lanes.json");
  const files = { title: join(cwd, ".git", "title.txt"), body: join(cwd, ".git", "body.txt") };
  await writeFile(changeSet, JSON.stringify({ changeSetState: "known", ...routingFacts }));
  await writeFile(lanes, JSON.stringify({ standard: { scopeMode: "whole-target" } }));
  await writeFile(files.title, "Land the landed unit\n");
  await writeFile(files.body, "Adds the landed content.\n");
  const reviewer = await installHostedReviewer(join(cwd, ".git", "hosted-reviewer"),
    { directory: join(cwd, ".git", "opening-host"), env: opening }, { repository, pull });
  const env = { ...host.env, ...reviewer.env };
  const session = () => landingDriver({ cwd, env, files, git: args => git(cwd, args),
    ...(options.interlocks === undefined ? {} : { interlocks: options.interlocks }) });
  const { store } = createReviewCompositionContext({ cwd, exec: makeGitExec(cwd), workItem: owner });
  return { cwd, origin, host, reviewer, routingFacts, session, store, owner,
    criteriaPasses: () => listAdversarialPasses(store, owner, "criteria"), git: run, head: () => run("rev-parse", "HEAD"),
    /** the author's entry to the first workflow, with the self-review, change-set and lane judgments */
    prePublication: ["review", "pre-publication", slug, "--self-review", "settled", "--change-set", changeSet, "--lanes", lanes],
  };
}

export type Fixture = Awaited<ReturnType<typeof singleton>>;

/** run the local read an open pre-publication names, with the author's marks, to its clean end */
export async function readPending(f: Fixture, d: LandingDriver, pending: Printed, coverage: "complete" | "incremental" = "complete",
  runId = "clean-read") {
  expect(namedCommand(pending)?.argv, JSON.stringify(pending)).toEqual(["arc", "review", "local", "prepare", "-"]);
  return d.finishRead(await d.next(pending, await reads(f, d, [])(pending)) ?? {}, coverage, runId);
}

/** read the code clean from the pending boundary, whose printed read carries the author's criteria marks in its launch */
export async function readsAt(f: Fixture, d: LandingDriver) {
  const pending = await d.enter(f.prePublication);
  expect(pending, JSON.stringify(pending)).toMatchObject({ state: "closure-open", nextAction: "finish-review",
    closure: { blockers: [{ kind: "code-read-owed" }, { kind: "criteria-launch-required" }] },
    policy: { state: "ready", nextAction: "local-prepare" } });
  const read = await readPending(f, d, pending);
  return { pending, read, headSha: read.target.headSha };
}

/** re-enter after the reads, where the criteria read is unfinished, and return its clean result to the publication ask */
export async function publicationAsk(f: Fixture, d: LandingDriver, pending: Printed) {
  const unfinished = await d.again(pending, {}, 1) ?? {};
  const blockers = (unfinished.closure as { blockers: { kind: string }[] } | undefined)?.blockers ?? [];
  expect(blockers, JSON.stringify(unfinished)).toEqual([expect.objectContaining({ kind: "criteria-read-unfinished" })]);
  const ask = await d.next(unfinished, cleanCriteriaValues()) ?? {};
  expect(ask, JSON.stringify(ask)).toMatchObject({ state: "act-ready", nextAction: "publish",
    continuation: { supply: [{ path: ["approval", "approvedBy"] }, { path: ["approval", "approvedAt"] }] } });
  return ask;
}

/** the Owner approves publication: publish, open the pull request through the push it asks for, and read the review */
export async function publish(d: LandingDriver, ask: Printed) {
  const first = await d.next(ask, approval) ?? {};
  // under a manual commit interlock publication stops for the design copy's commit, then runs again once it is made
  const published = first.status === "commit-required" ? await d.next(first) ?? {} : first;
  expect(published, JSON.stringify(published)).toMatchObject({ status: "published" });
  return published;
}

/**
 * the Owner approves a plain publication: the ask projects the verification task's closure, which the approval
 * authorizes, so the session runs that closure once before the printed publish. A publish on the criteria result's
 * route closes the task itself.
 */
export async function publishApproved(d: LandingDriver, ask: Printed) {
  expect(ask, JSON.stringify(ask)).toMatchObject({ state: "act-ready", nextAction: "publish" });
  const close = (ask.verificationTask as { closeArgv?: string[] } | undefined)?.closeArgv;
  if (close !== undefined && namedCommand(ask)?.argv.includes("--criteria-result") !== true) {
    // the closure prints its own presentation and no JSON result, so its step is recorded beside the run
    const closed = await d.cli(close.slice(1));
    expect(closed.exitCode, closed.stdout + closed.stderr).toBe(0);
    d.steps.push({ how: "printed", command: "task close" });
  }
  const published = await d.next(ask) ?? {};
  expect(published, JSON.stringify(published)).toMatchObject({ status: "published" });
  return published;
}

export async function openThrough(d: LandingDriver, published: Printed) {
  const owed = await d.next(published) ?? {};
  expect(owed, JSON.stringify(owed)).toMatchObject({ state: "push-required", nextAction: "push" });
  const opened = await d.next(owed) ?? {};
  expect(opened, JSON.stringify(opened)).toMatchObject({ state: "open", nextAction: "review", candidate: { number: pull } });
  return d.next(opened);
}

/** the checkpoint the settled review names, and the merge the Owner approves at its ask */
export async function mergeAtCheckpoint(f: Fixture, d: LandingDriver, settled: Printed) {
  expect(settled, JSON.stringify(settled)).toMatchObject({ state: "settled", nextAction: "continue-reconcile" });
  const ready = await d.next(settled) ?? {};
  expect(ready, JSON.stringify(ready)).toMatchObject({ state: "ready", nextAction: "request-approval" });
  const merged = await d.next(ready) ?? {};
  expect(merged, JSON.stringify(merged)).toMatchObject({ state: "merged" });
  const [merge] = await f.host.merges();
  return git(f.cwd, ["--git-dir", f.origin, "rev-parse", `${merge ?? ""}^2`]);
}

/** witness the fresh marks owed after the fix or difference has been read */
export async function recordFreshMarks(d: LandingDriver) {
  expect(await d.enter(["review", "launch", "-"], await d.launch(marks, { purpose: "marks-only" })))
    .toMatchObject({ payload: { criteriaMarks: "re-marked" } });
}

/** run the second workflow from the publication ask to the merge */
export async function landFrom(f: Fixture, d: LandingDriver, ask: Printed) {
  return mergeAtCheckpoint(f, d, await openThrough(d, await publish(d, ask)) ?? {});
}

/** a driver whose pull-request reviewer answers each request the session makes */
export async function passReviewed(f: Fixture) {
  const opening = f.reviewer.env.PATH.split(delimiter).slice(1).join(delimiter);
  const reviewer = await installPassReviewer(join(f.cwd, ".git", "pass-reviewer"),
    { directory: join(f.cwd, ".git", "opening-host"), env: { PATH: opening } }, { repository, pull });
  const d = landingDriver({ cwd: f.cwd, env: { ...f.host.env, ...reviewer.env },
    files: { title: join(f.cwd, ".git", "title.txt"), body: join(f.cwd, ".git", "body.txt") }, git: args => git(f.cwd, args) });
  return { d, reviewer };
}

/** the session commits the approved fix where the response authorizes it */
export function commitsFix(f: Pick<Fixture, "cwd" | "git">, d: LandingDriver) {
  return async (result: Printed): Promise<undefined> => {
    if (result.state === "ready-to-fix" && (await f.git("status", "--porcelain")) === "") {
      await writeFile(join(f.cwd, changedPath), "export const landed = false;\n");
      await f.git("add", changedPath);
      await d.commit("fix: correct the default");
    }
    return undefined;
  };
}

/** the claimed publication's head, owner and reserved review terms */
export async function publicationOf(f: Fixture) {
  const boundary = await readStoredSubmissionBoundary(f.cwd, f.owner.name, { store: f.store, owner: f.owner });
  if (boundary?.schemaVersion !== 3 || boundary.locus !== "publication-claimed") throw new Error("Publication is not claimed");
  const { headSha, ownerUid, reservation } = boundary;
  return { headSha, ownerUid, sources: reservation?.sources, terms: reservation?.obligation };
}

/** what a case's Owner and author judge at its reads */
type Judgment = Pick<ReadScript, "localCodeReaderUnavailable" | "severity" | "takesPassPastCeiling">;

/** the read's values: the evaluator returns each local result in turn, and each launch carries the author's marks */
export function reads(f: Pick<Fixture, "routingFacts">, d: LandingDriver, local: ("clean" | "findings")[], judgment: Judgment = {}) {
  return suppliedValues(d, { ...judgment, local, path: changedPath, routingFacts: f.routingFacts,
    launch: () => d.launch(marks, { purpose: "follow-up" }) });
}

/** launch, publish and open the pull request of a unit whose first read is a hosted one, then request the read its status names */
export async function openSingleton(f: Fixture, d: LandingDriver, choice: object, judgment: Judgment = {}) {
  // the session enters with its lane judgment, which names the hosted source where the Owner chose it
  await writeFile(join(f.cwd, ".git", "lanes.json"), JSON.stringify({ standard: { scopeMode: "whole-target", ...choice } }));
  const pending = await d.enter(f.prePublication);
  expect(pending, JSON.stringify(pending)).toMatchObject({ state: "closure-open", nextAction: "finish-review",
    policy: { state: "awaiting-change-request", nextAction: "open-change-request" } });
  const values = reads(f, d, [], judgment);
  const launched = await d.next(pending, await values(pending)) ?? {};
  expect(launched, JSON.stringify(launched)).toMatchObject({ payload: { launch: { owedCodeRead: { sources: expect.arrayContaining(["codex-pr"]) } } } });
  const published = await publish(d, await publicationAsk(f, d, pending));
  const opened = await follow(d, published, { values, before: async result => result.state === "open" ? "stop" : undefined });
  const status = await d.next(opened) ?? {};
  expect(status, JSON.stringify(status)).toMatchObject({ state: "review-required", nextAction: "review-hosted-request",
    action: { provider: "codex-pr" } });
  return { values, opened, requested: await d.enter(["review", "hosted", "request", "-"], status.action) };
}
