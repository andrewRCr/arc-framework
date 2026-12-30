/** the vehicle matrix's named landings, each run from its results with the Owner's asks and release stops counted */
import { execFile } from "node:child_process";
import { readdir, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { promisify } from "node:util";
import { expect, it, onTestFinished } from "vitest";

import { recordReferences } from "../../src/lib/store/identity.js";
import { initializedRepository } from "../helpers/initialized-repository.js";
import { cleanCriteriaValues, landingDriver } from "../helpers/landing-driver.js";
import { approval, exportPath, landFrom, marks, mergeAtCheckpoint, openThrough, publicationAsk, publish, publishApproved, reads, readsAt,
  singleton, slug, type Fixture } from "../helpers/landing-singleton.js";
import { launchSizing } from "../helpers/review-protocol.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { cleanupTempDir, git, runArc } from "./helpers.js";
import { timeLimit } from "../helpers/time-limit.js";

const execFileAsync = promisify(execFile);
// the cases took 2 to 14 s on Linux runners; hosted Windows runs these about six times slower, and the limit still
// leaves twice that
const testTimeout = timeLimit("derived332526ms");

/** reword one criterion of the unit's task list in the store, as an edit after its walk */
async function rewordCriterion(f: Fixture, from: string, to: string): Promise<void> {
  const reference = recordReferences["work-item/task-list"](f.owner);
  const current = lifecycleSuccess(await f.store.read({ reference }));
  lifecycleSuccess(await f.store.write({ action: "put", reference, expected: current.version,
    content: current.content.replace(from, to), provenance: { verb: "save", lifecycleAction: "edit" } }));
}

/** every file under a directory, by its path relative to it */
async function filesUnder(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  return entries.filter(entry => entry.isFile()).map(entry => relative(directory, join(entry.parentPath, entry.name)));
}

it("lands a partial Errand by pushing and closing, with no review step and no review state written", async () => {
  const cwd = await initializedRepository("initialized-and-committed");
  const remote = `${cwd}-remote.git`;
  onTestFinished(() => Promise.all([cleanupTempDir(cwd), cleanupTempDir(remote)]).then(() => undefined));
  await git(cwd, ["add", "-A"]);
  await git(cwd, ["commit", "--allow-empty", "-m", "test: initialized partial project"]);
  await execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]);
  await git(cwd, ["remote", "add", "origin", remote]);
  await execFileAsync("git", ["push", "-u", "origin", "main"], { cwd });
  expect((await runArc(["store", "remote", "origin", "push"], cwd)).exitCode).toBe(0);
  const d = landingDriver({ cwd, env: {}, files: { title: "", body: "" }, git: args => git(cwd, args), anchored: true });

  expect(await d.enter(["errand", "open", "direct-fix", "--intent", "Apply the direct fix", "--json"]))
    .toMatchObject({ outcome: "applied", operation: "errand-open", allocation: { kind: "primary" } });
  await writeFile(join(cwd, "direct-fix.txt"), "the atomic change\n");
  await git(cwd, ["add", "direct-fix.txt"]);
  const head = await d.commit("fix: direct change");
  await d.push("main");
  expect(await d.enter(["errand", "close", "direct-fix", "--json"])).toMatchObject({ outcome: "applied",
    operation: "errand-close", subject: { kind: "partial-errand", slug: "direct-fix" } });

  expect((await execFileAsync("git", ["--git-dir", remote, "rev-parse", "refs/heads/main"])).stdout.trim()).toBe(head);
  expect(d.asks).toEqual([]);
  expect(d.stops()).toEqual(["commit", "push"]);
  expect(d.steps.map(step => step.command)).toEqual(["errand open", "git commit -m \"fix: direct change\"",
    "git push origin HEAD:main", "errand close"]);
  // review dispatch writes its in-flight state under the common directory, and nothing reached it
  const common = join(cwd, await git(cwd, ["rev-parse", "--git-common-dir"]));
  expect((await filesUnder(common)).filter(path => path.includes("review"))).toEqual([]);
}, testTimeout);

it("counts both review copy commits and pushes as release stops apart from the two review asks", async () => {
  const f = await singleton({ trackDesignDocs: "specs", interlocks: { commit: "manual", push: "manual" } });
  const d = f.session();
  const { pending, headSha } = await readsAt(f, d);
  const ask = await publicationAsk(f, d, pending);
  const settled = await openThrough(d, await publish(d, ask)) ?? {};
  expect(settled, JSON.stringify(settled)).toMatchObject({ state: "settled", nextAction: "continue-reconcile" });
  const publishedHead = await f.head();
  expect(await f.git("rev-parse", `${publishedHead}^`)).toBe(headSha);
  expect(await f.git("diff", "--name-status", headSha, publishedHead)).toBe(`A\t${exportPath}`);

  const removed = await d.removeAndCommit(exportPath, `chore(arc): remove the review copy of spec-${slug}\n\n`
    + `Context: meta-${slug}.md (integration)`);
  const publication = await d.enter(f.prePublication);
  expect(publication, JSON.stringify(publication)).toMatchObject({ state: "act-ready", nextAction: "push", headSha: removed });
  const merged = await mergeAtCheckpoint(f, d, await openThrough(d, publication) ?? {});

  expect(merged).toBe(removed);
  expect(await f.git("--git-dir", f.origin, "ls-tree", "--name-only", "refs/heads/main", "--", exportPath)).toBe("");
  expect(await f.git("rev-parse", `${merged}^`)).toBe(publishedHead);
  expect(await f.git("diff", "--name-status", publishedHead, merged)).toBe(`D\t${exportPath}`);
  expect(await f.git("status", "--porcelain")).toBe("");
  expect(d.asks).toEqual([{ kind: "publication", headSha }, { kind: "merge", headSha: merged }]);
  expect(d.stops()).toEqual(["commit", "push", "commit", "push"]);
  expect(d.steps.find(entry => entry.how === "release")?.command).toMatch(new RegExp(`^git commit .* -- ${exportPath}$`, "u"));
}, testTimeout);

it("stages publication's design copy and waits for a separate commit under task-only approval", async () => {
  const f = await singleton({ trackDesignDocs: "specs", interlocks: { commit: "on-task-approval", push: "manual" } });
  const d = f.session();
  const { pending, headSha } = await readsAt(f, d);
  const stopped = await d.next(await publicationAsk(f, d, pending), approval) ?? {};
  expect(stopped, JSON.stringify(stopped)).toMatchObject({ status: "commit-required",
    continuation: { argv: expect.arrayContaining(["git", "commit", "--", exportPath]) } });
  expect(await f.head()).toBe(headSha);
  expect(await f.git("diff", "--cached", "--name-only")).toBe(exportPath);

  const published = await d.next(stopped) ?? {};
  expect(published, JSON.stringify(published)).toMatchObject({ status: "published" });
  expect(await f.git("rev-parse", "HEAD^")).toBe(headSha);
  expect(await f.git("diff", "--name-only", headSha, "HEAD")).toBe(exportPath);
}, testTimeout);

it("commits publication's design copy itself under workflow approval, stopping only at the push", async () => {
  const f = await singleton({ trackDesignDocs: "specs", interlocks: { commit: "on-workflow", push: "manual" } });
  const d = f.session();
  const { pending, headSha } = await readsAt(f, d);
  const merged = await landFrom(f, d, await publicationAsk(f, d, pending));
  expect(await f.git("rev-parse", `${merged}^`)).toBe(headSha);
  expect(await f.git("diff", "--name-only", headSha, merged)).toBe(exportPath);
  expect(d.asks.map(entry => entry.kind)).toEqual(["publication", "merge"]);
  expect(d.releases).toEqual([{ kind: "push", stop: true }]);
}, testTimeout);

it("asks twice on a hosted-only singleton where neither read finds anything, its verification changing no file", async () => {
  const f = await singleton({ sources: ["codex-pr"] });
  const d = f.session();
  const pending = await d.enter(f.prePublication);
  expect(pending, JSON.stringify(pending)).toMatchObject({ state: "closure-open", nextAction: "finish-review",
    closure: { blockers: [{ kind: "criteria-launch-required" }] }, policy: { state: "awaiting-change-request", nextAction: "open-change-request" } });
  // the criteria read runs locally first; the launch owes the code read on the pull request
  const launched = await d.next(pending, await reads(f, d, [])(pending)) ?? {};
  expect(launched, JSON.stringify(launched)).toMatchObject({ state: "recorded",
    payload: { launch: { owedCodeRead: { sources: ["codex-pr"] } } } });
  const headSha = await f.head();
  const owed = await d.next(await publish(d, await publicationAsk(f, d, pending))) ?? {};
  const opened = await d.next(owed) ?? {};
  expect(opened, JSON.stringify(opened)).toMatchObject({ state: "open", nextAction: "review" });
  const status = await d.next(opened) ?? {};
  expect(status, JSON.stringify(status)).toMatchObject({ state: "review-required", nextAction: "review-hosted-request",
    action: { provider: "codex-pr", target: { pullRequest: 42, headSha } } });
  // the status names its request only as an action, which the opening's continuation says to submit unchanged
  const requested = await d.enter(["review", "hosted", "request", "-"], status.action);
  expect(requested, JSON.stringify(requested)).toMatchObject({ state: "requested" });
  await f.reviewer.deliver();
  const verdict = await d.next(requested) ?? {};
  expect(verdict, JSON.stringify(verdict)).toMatchObject({ state: "clean", nextAction: "complete" });
  // the verdict ends the hosted read, and the session reads the review status the opening named again
  expect(await mergeAtCheckpoint(f, d, await d.next(opened) ?? {})).toBe(headSha);

  expect(await f.git("status", "--porcelain")).toBe("");
  expect(d.asks).toEqual([{ kind: "publication", headSha }, { kind: "merge", headSha }]);
  expect(d.stops()).toEqual(["push"]);
}, testTimeout);

it("names the re-marking where a criterion changed before the owed hosted read's request, then the criteria read's record "
  + "the checkpoint owes", async () => {
  const f = await singleton({ sources: ["codex-pr"] });
  const d = f.session();
  const pending = await d.enter(f.prePublication);
  await d.next(pending, await reads(f, d, [])(pending));
  const headSha = await f.head();
  const opened = await d.next(await d.next(await publish(d, await publicationAsk(f, d, pending))) ?? {}) ?? {};
  const status = await d.next(opened) ?? {};
  // the criterion is reworded after its walk, so the marks the owing launch carries no longer stand
  await rewordCriterion(f, "Land the content.", "Land the content in full.");
  const refused = await d.enter(["review", "hosted", "request", "-"], status.action, 1);
  expect(refused, JSON.stringify(refused)).toMatchObject({ error: { code: "invalid-input" }, remedy: {
    argv: ["arc", "review", "hosted", "request", "-"], stdin: { target: { headSha }, launch: { purpose: "follow-up" } },
    supply: [expect.objectContaining({ path: ["launch", "sizedAt"] }), expect.objectContaining({ path: ["launch", "marks"] })] } });

  // the session sizes the head and re-marks the changed criterion, and the request then goes ahead as printed
  const { sizedAt } = launchSizing(await d.enter(["review", "changeset", "resolve", "-"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: await f.git("merge-base", "HEAD", "origin/main"), headSha } }));
  const requested = await d.next(refused, { "launch.sizedAt": sizedAt, "launch.marks": marks }) ?? {};
  expect(requested, JSON.stringify(requested)).toMatchObject({ state: "requested" });

  // the re-marked follow-up admits a criteria read beside the hosted one; once the hosted read settles, status names
  // that read's record, and the landing goes on past closure
  await f.reviewer.deliver();
  expect(await d.next(requested) ?? {}).toMatchObject({ state: "clean", nextAction: "complete" });
  const blocked = await d.next(opened) ?? {};
  expect(blocked, JSON.stringify(blocked)).toMatchObject({ state: "blocked", reason: "review-look-open",
    routedObligation: { closureBlocker: { kind: "criteria-read-unfinished" } },
    remedy: { argv: ["arc", "review", "adversarial", "record", "-"], stdin: { workUnit: "landed-unit", activity: "criteria" },
      supply: expect.arrayContaining([expect.objectContaining({ path: ["approvedBy"] }), expect.objectContaining({ path: ["approvedAt"] })]) } });
  expect(await d.next(blocked, { ...cleanCriteriaValues(), dispositions: [], approvedBy: "test-user",
    approvedAt: "2026-12-23T16:40:00Z" }) ?? {}).toMatchObject({ state: "recorded" });
  expect(await mergeAtCheckpoint(f, d, await d.next(opened) ?? {})).toBe(headSha);
  expect(d.asks.map(entry => entry.kind)).toEqual(["publication", "merge"]);
}, testTimeout);

it("rechecks same-head marks at publication, checkpoint and approved merge", async () => {
  const f = await singleton();
  const d = f.session();
  const { pending, headSha } = await readsAt(f, d);
  const unfinished = await d.again(pending, {}, 1) ?? {};
  const { blockers: [{ launchId } = {}] } = unfinished.closure as { blockers: { launchId?: string }[] };
  expect(await d.enter(["review", "adversarial", "record", "-"], { ...cleanCriteriaValues(),
    schemaVersion: 1, workUnit: slug, activity: "criteria", launchId, dispositions: [],
    approvedBy: "test-user", approvedAt: "2026-12-23T16:40:00Z",
  })).toMatchObject({ state: "recorded" });
  const ask = await d.enter(f.prePublication);
  expect(ask).toMatchObject({ state: "act-ready", verificationTask: { closeArgv: expect.any(Array) } });
  const { closeArgv } = ask.verificationTask as { closeArgv: string[] };
  const closed = await d.cli(closeArgv.slice(1));
  expect(closed.exitCode, closed.stdout + closed.stderr).toBe(0);
  const blocker = { kind: "criteria-launch-required", headSha, remedy: expect.stringContaining("arc review launch") };
  await rewordCriterion(f, "Land the content.", "Land the complete content.");
  const blocked = await d.enter(f.prePublication, undefined, 1);
  expect(blocked).toMatchObject({ closure: { blockers: [blocker] },
    remedy: { argv: ["arc", "review", "launch", "-"], stdin: { purpose: "criteria-walk" } } });
  expect(await d.next(ask, approval, 1)).toMatchObject({ status: "rejected", closure: { blockers: [blocker] } });

  await rewordCriterion(f, "Land the complete content.", "Land the content.");
  const restored = await d.enter(f.prePublication);
  const settled = await openThrough(d, await publishApproved(d, restored)) ?? {};
  const checkpoint = await d.next(settled) ?? {};
  expect(checkpoint).toMatchObject({ state: "ready" });

  await rewordCriterion(f, "Land the content.", "Land the complete content.");
  expect(await d.next(settled)).toMatchObject({ state: "blocked", reason: "review-closure-open",
    payload: { closure: { blockers: [blocker] } },
  });
  expect(await d.next(checkpoint)).toMatchObject({ state: "blocked", reason: "review-closure-open" });
  expect(await f.host.merges()).toEqual([]);

  const launch = await d.enter(["review", "launch", "-"], await d.launch(marks, {
    purpose: "criteria-walk", criteriaReaderUnavailable: true,
  }));
  expect(launch).toMatchObject({ state: "recorded" });
  expect(await mergeAtCheckpoint(f, d, settled)).toBe(headSha);
}, testTimeout);
