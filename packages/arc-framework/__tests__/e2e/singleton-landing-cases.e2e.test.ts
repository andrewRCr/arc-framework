/** a singleton lands end to end from each result's printed command, with the Owner's asks and release stops counted */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";

import { SlugSchema } from "../../src/lib/kernel/index.js";
import { resolveWorkUnitSpecExportPath } from "../../src/lib/layout/index.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import { cleanCriteriaResult, landingDriver, type LandingDriver, type Printed } from "../helpers/landing-driver.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { installReviewScenarioHost, moveReviewBase } from "../helpers/review-closure-e2e.js";
import { installOpeningHost } from "../helpers/review-continuation-walk.js";
import { localPrepareRequest } from "../helpers/review-protocol.js";
import { seedProjectIdentity } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { cleanupTempDir, createTempRepo, git } from "./helpers.js";

const slug = "landed-unit";
const branch = `feat/${slug}`;
const repository = "owner/repo";
const pull = 42;
const changedPath = "src/landed.ts";
const exportPath = resolveWorkUnitSpecExportPath(slug);
const marks = [{ locus: "Success Criteria > 1", state: "[x]", evidence: changedPath, deviation: null }];
const approval = { "approval.approvedBy": "test-user", "approval.approvedAt": "2026-12-23T16:00:00Z" };
// each case took 8 to 16 s on Linux runners, and up to 19 s beside another suite; hosted Windows runs these about six
// times slower, and the limit still leaves twice that
const testTimeout = 240_000;

/** a design unit on its own branch whose change is committed and whose verification changed no tracked file */
async function singleton(options: { reviewCopy?: boolean } = {}) {
  const cwd = await createTempRepo("arc-landing-cases-");
  onTestFinished(() => cleanupTempDir(cwd));
  const run = (...args: string[]) => git(cwd, args);
  const origin = join(cwd, ".git", "fixture-origin.git");
  await mkdir(join(cwd, ".arc", "system"), { recursive: true });
  await writeFile(join(cwd, ".arc", "system", "arc-config.yml"), "branch.base: main\narchive.cadence: manual\n"
    + "storage.track_design_docs: none\nreview.standard_sources: [delegated-agent]\n");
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
  await seedProjectIdentity(cwd, SlugSchema.parse("test-user"));
  await seedWorkUnit(cwd, slug, { identity: "test-user", branch, bind: cwd,
    content: `${makeMetaFixture(slug, { owner: "test-user", branch, workClass: "Light", priority: "P2",
      design: [`spec-${slug}.md`], taskList: `tasks-${slug}.md`, lastCompleted: "verification",
      nextAction: "verification complete" })}\n## Completion Notes\n\nAdded the landed content.\n`,
    taskList: verificationTaskList(" ").replace("## **Phase", "## Success Criteria\n\n- [x] Land the content.\n\n## **Phase"),
    records: [{ kind: "work-item/spec", content: "# Landed unit\n" }],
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
  const routingFacts = { ...localPrepareRequest().routingFacts, reviewRisk: "sensitive" };
  const changeSet = join(cwd, ".git", "change-set.json");
  const lanes = join(cwd, ".git", "lanes.json");
  const files = { title: join(cwd, ".git", "title.txt"), body: join(cwd, ".git", "body.txt") };
  await writeFile(changeSet, JSON.stringify({ changeSetState: "known", ...routingFacts }));
  await writeFile(lanes, JSON.stringify({ standard: { scopeMode: "whole-target" } }));
  await writeFile(files.title, "Land the landed unit\n");
  await writeFile(files.body, "Adds the landed content.\n");
  const env = { ...host.env, ...opening };
  const session = () => landingDriver({ cwd, env, files, git: args => git(cwd, args) });
  return { cwd, origin, host, routingFacts, session, git: run, head: () => run("rev-parse", "HEAD"),
    /** the author's entry to the first workflow, with the self-review, change-set and lane judgments */
    prePublication: ["review", "pre-publication", slug, "--self-review", "settled", "--change-set", changeSet, "--lanes", lanes],
  };
}

type Fixture = Awaited<ReturnType<typeof singleton>>;

/** launch at the head with the author's criteria marks, and read the code clean, from the pending boundary */
async function readsAt(f: Fixture, d: LandingDriver) {
  const pending = await d.enter(f.prePublication);
  expect(pending, JSON.stringify(pending)).toMatchObject({ state: "closure-open", nextAction: "finish-review",
    closure: { blockers: [{ kind: "code-read-owed" }] }, policy: { state: "ready", nextAction: "local-prepare" } });
  const launch = await d.launch(marks, { purpose: "criteria-walk" });
  const read = await d.readClean({ routingFacts: f.routingFacts, launch });
  return { pending, read, headSha: read.target.headSha };
}

/** re-enter after the reads, where the criteria read is unfinished, and return its clean result to the publication ask */
async function publicationAsk(f: Fixture, d: LandingDriver, pending: Printed) {
  const unfinished = await d.next(pending, {}, 1) ?? {};
  const blockers = (unfinished.closure as { blockers: { kind: string; launchId: string }[] } | undefined)?.blockers ?? [];
  expect(blockers, JSON.stringify(unfinished)).toEqual([expect.objectContaining({ kind: "criteria-read-unfinished" })]);
  const result = await cleanCriteriaResult(join(f.cwd, ".git"), blockers[0]?.launchId ?? "");
  const ask = await d.enter([...f.prePublication, "--criteria-result", result]);
  expect(ask, JSON.stringify(ask)).toMatchObject({ state: "act-ready", nextAction: "publish",
    continuation: { supply: [{ path: ["approval", "approvedBy"] }, { path: ["approval", "approvedAt"] }] } });
  return ask;
}

/** the Owner approves publication: publish, open the pull request through the push it asks for, and read the review */
async function publish(d: LandingDriver, ask: Printed) {
  const published = await d.next(ask, approval) ?? {};
  expect(published, JSON.stringify(published)).toMatchObject({ status: "published" });
  return published;
}

async function openThrough(d: LandingDriver, published: Printed) {
  const owed = await d.next(published) ?? {};
  expect(owed, JSON.stringify(owed)).toMatchObject({ state: "push-required", nextAction: "push" });
  const opened = await d.next(owed) ?? {};
  expect(opened, JSON.stringify(opened)).toMatchObject({ state: "open", nextAction: "review", candidate: { number: pull } });
  return d.next(opened);
}

/** the second workflow's checkpoint, and the merge the Owner approves at its ask */
async function mergeAtCheckpoint(f: Fixture, d: LandingDriver) {
  const ready = await d.enter(["integrate", "checkpoint", slug]);
  expect(ready, JSON.stringify(ready)).toMatchObject({ state: "ready", nextAction: "request-approval" });
  const merged = await d.next(ready) ?? {};
  expect(merged, JSON.stringify(merged)).toMatchObject({ state: "merged" });
  const [merge] = await f.host.merges();
  return git(f.cwd, ["--git-dir", f.origin, "rev-parse", `${merge ?? ""}^2`]);
}

/** run the second workflow from the publication ask to the merge */
async function landFrom(f: Fixture, d: LandingDriver, ask: Printed) {
  await openThrough(d, await publish(d, ask));
  return mergeAtCheckpoint(f, d);
}

const ENTRIES = ["review pre-publication", "review changeset resolve", "review local prepare", "review pre-publication",
  "integrate checkpoint"];

it("lands a settled singleton with two asks, publication and then one approval of the exact head", async () => {
  const f = await singleton();
  const d = f.session();
  const { pending, headSha } = await readsAt(f, d);
  const merged = await landFrom(f, d, await publicationAsk(f, d, pending));
  expect(merged).toBe(headSha);
  expect(d.asks).toEqual([{ kind: "publication", headSha }, { kind: "merge", headSha }]);
  expect(d.stops()).toEqual(["push"]);
  expect(d.entries()).toEqual(ENTRIES);
}, testTimeout);

it("carries completion content changed on a tracked path after the reads by its path treatment, asking nothing more", async () => {
  const f = await singleton({ reviewCopy: true });
  const d = f.session();
  const { pending, headSha } = await readsAt(f, d);
  await f.git("rm", "--quiet", "--", exportPath);
  const completed = await d.commit("Remove the review copy");
  expect(await f.git("diff", "--name-only", headSha, completed)).toBe(exportPath);
  const ask = await publicationAsk(f, d, pending);
  expect(ask, JSON.stringify(ask)).toMatchObject({ headSha: completed, closure: { comparison: { kind: "carries" }, blockers: [] } });
  expect(await landFrom(f, d, ask)).toBe(completed);
  expect(d.asks).toEqual([{ kind: "publication", headSha: completed }, { kind: "merge", headSha: completed }]);
  expect(d.stops()).toEqual(["commit", "push"]);
  expect(d.entries()).toEqual(ENTRIES);
}, testTimeout);

it("asks nothing for a stored record written after the reads, which leaves the head where the reads left it", async () => {
  const f = await singleton();
  const d = f.session();
  const { pending, headSha } = await readsAt(f, d);
  expect(await d.enter(["handoff", "write", "-"], { schemaVersion: 1, sessionContext: "Both reads are clean.",
    nextAction: "Return the criteria read to the publication ask." })).toMatchObject({ status: "written" });
  expect(await f.head()).toBe(headSha);
  const ask = await publicationAsk(f, d, pending);
  expect(ask, JSON.stringify(ask)).toMatchObject({ headSha, closure: { blockers: [] } });
  expect(await landFrom(f, d, ask)).toBe(headSha);
  expect(d.asks).toEqual([{ kind: "publication", headSha }, { kind: "merge", headSha }]);
  expect(d.stops()).toEqual(["push"]);
  expect(d.entries()).toEqual([...ENTRIES.slice(0, 3), "handoff write", ...ENTRIES.slice(3)]);
}, testTimeout);

it("carries a base advance that touches nothing the change touches, asking nothing more", async () => {
  const f = await singleton();
  const d = f.session();
  const { pending, headSha } = await readsAt(f, d);
  const tip = await moveReviewBase({ cwd: f.cwd, git: f.git, branch }, await f.git("rev-parse", "origin/main"));
  const ask = await publicationAsk(f, d, pending);
  expect(ask, JSON.stringify(ask)).toMatchObject({ headSha, closure: { comparison: { kind: "carries" }, blockers: [] } });
  expect(await landFrom(f, d, ask)).toBe(headSha);
  const [merge] = await f.host.merges();
  expect(await git(f.cwd, ["--git-dir", f.origin, "rev-parse", `${merge ?? ""}^1`])).toBe(tip);
  expect(d.asks).toEqual([{ kind: "publication", headSha }, { kind: "merge", headSha }]);
  expect(d.stops()).toEqual(["push"]);
  expect(d.entries()).toEqual(ENTRIES);
}, testTimeout);

it("reads the difference when something reviewable changes after the reads, and asks nothing more for a clean read", async () => {
  const f = await singleton();
  const d = f.session();
  const { pending, headSha } = await readsAt(f, d);
  await writeFile(join(f.cwd, changedPath), "export const landed = true;\nexport const later = 1;\n");
  await f.git("add", changedPath);
  const changed = await d.commit("Change the landed content after the reads");
  const owed = await d.next(pending, {}, null) ?? {};
  expect(owed, JSON.stringify(owed)).toMatchObject({ closure: { comparison: { kind: "difference", startingHeadSha: headSha,
    currentHeadSha: changed }, blockers: expect.arrayContaining([expect.objectContaining({ kind: "code-read-owed" })]) } });
  // the head moved past the marks, so every criterion is marked again at the new head for the read of the difference
  const relaunch = await d.launch(marks, { purpose: "follow-up" });
  const read = await d.readClean({ routingFacts: f.routingFacts, launch: relaunch }, "incremental", "difference-read");
  const trees = read.reviewerPayload.readInput?.trees ?? [];
  expect(await f.git("diff", "--name-only", ...trees)).toBe(changedPath);
  expect(trees[1]).toBe(await f.git("merge-tree", "--write-tree", "origin/main", changed));
  const ask = await publicationAsk(f, d, pending);
  expect(ask, JSON.stringify(ask)).toMatchObject({ headSha: changed, closure: { blockers: [] } });
  expect(await landFrom(f, d, ask)).toBe(changed);
  expect(d.asks).toEqual([{ kind: "publication", headSha: changed }, { kind: "merge", headSha: changed }]);
  expect(d.stops()).toEqual(["commit", "push"]);
  expect(d.entries()).toEqual([...ENTRIES.slice(0, 3), "review changeset resolve", "review local prepare", ...ENTRIES.slice(3)]);
}, testTimeout);

/** a fresh session's start in the checkout, which selects the second workflow once publication is approved */
async function startSession(d: LandingDriver) {
  const started = await d.enter(["status", "--session-init", "--json"]);
  expect(started.active, JSON.stringify(started.active)).toMatchObject({ ok: true, value: { sessionType: "integration",
    currentWorkflow: "integrate-work-unit", integrationBoundary: { locus: "publication-claimed" } } });
}

/** what the interrupted session leaves the next one: its last printed result, as the transcript holds it */
const handedOver = (result: Printed): Printed => JSON.parse(JSON.stringify(result)) as Printed;

it("continues in a new session from the printed command after an interruption between the publication approval and the push",
  async () => {
    const f = await singleton();
    const first = f.session();
    const { pending, headSha } = await readsAt(f, first);
    const published = await publish(first, await publicationAsk(f, first, pending));
    const next = f.session();
    await startSession(next);
    await openThrough(next, handedOver(published));
    expect(await mergeAtCheckpoint(f, next)).toBe(headSha);
    expect([...first.asks, ...next.asks]).toEqual([{ kind: "publication", headSha }, { kind: "merge", headSha }]);
    expect([first.stops(), next.stops()]).toEqual([[], ["push"]]);
    expect(next.entries()).toEqual(["status", "integrate checkpoint"]);
  }, testTimeout);

it("continues in a new session from the printed merge after an interruption between the merge ask and the merge", async () => {
  const f = await singleton();
  const first = f.session();
  const { pending, headSha } = await readsAt(f, first);
  await openThrough(first, await publish(first, await publicationAsk(f, first, pending)));
  const ready = await first.enter(["integrate", "checkpoint", slug]);
  expect(ready, JSON.stringify(ready)).toMatchObject({ state: "ready", nextAction: "request-approval" });
  const next = f.session();
  await startSession(next);
  expect(await next.next(handedOver(ready))).toMatchObject({ state: "merged" });
  const [merge] = await f.host.merges();
  expect(await git(f.cwd, ["--git-dir", f.origin, "rev-parse", `${merge ?? ""}^2`])).toBe(headSha);
  expect([...first.asks, ...next.asks]).toEqual([{ kind: "publication", headSha }, { kind: "merge", headSha }]);
  expect([first.stops(), next.stops()]).toEqual([["push"], []]);
  expect(next.entries()).toEqual(["status"]);
}, testTimeout);
