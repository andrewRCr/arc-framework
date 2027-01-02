/** a granted run stops before the commit of a base merge made by hand, and goes on from it once a person has answered */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { ENTRIES } from "../fixtures/autonomy-log.js";
import { reviewedPath, reviewRequest, scenarioTimeout } from "../helpers/errand-review-closure-e2e.js";
import { after, answer, askBoundary, grantedErrand, resumeRun, runReads, stopOf } from "../helpers/granted-errand.js";
import { createCrisscross } from "../helpers/hosted-admission-e2e.js";
import { errandPath, type ErrandFixture, type ErrandSession } from "../helpers/landing-errand.js";
import { follow } from "../helpers/landing-reads.js";
import { landOnBase } from "../helpers/review-closure-e2e.js";
import { askMerge, commitMerge, conflictOnBase, grantedMerge, noteStop, resolveByHand, run, startBaseMerge, type GrantedMerge } from "../helpers/granted-merge.js";

const short = (commit: string) => commit.slice(0, 12);
const MERGING = "A merge is in progress, so these hold the base's changes as well as this work's own";
const BY_HAND = { found: "This base merge was made by hand, since the two sides need the same import.", recommendation: "Commit the merge as shown below. Set aside: waiting for the other change." };
const acts = async ({ log }: GrantedMerge) => (await log.entries()).filter(({ type }) => type === "act");
/** suspend the run and have it go on again, which gives its grant another generation */
async function suspendAndResume({ f, log }: GrantedMerge): Promise<string> {
  const given = (await log.entries()).find(entry => entry.type === "change");
  await log.add({ ...ENTRIES.suspended, grant: given?.grant ?? "" });
  return resumeRun(f);
}

describe("a conflict with the base after publication", () => {
  it("stops the run before the merge's commit with the whole ask, and holds both the conflict and any other merge until it is answered", async () => {
    const granted = await grantedMerge(), { f, generation, log } = granted, base = await conflictOnBase(f);
    const { owed, started } = await startBaseMerge(f);
    expect(owed).toMatchObject({ state: "merge-not-ready", reason: "substantive-conflict", continuation: { stdin: { autonomyGeneration: generation } } });
    expect(owed).not.toHaveProperty("breakOut");
    expect(started, JSON.stringify(started)).toMatchObject({ state: "conflict", conflictedPaths: [reviewedPath] });
    const { entry, ask } = stopOf(started);
    for (const said of [`The base at ${short(base)} conflicts with this change at ${short(f.head)} in one file: ${reviewedPath}.`, "commit the merge only as the resolution you approve",
      MERGING, "1 changed file, shown by `git diff HEAD`"]) expect(ask).toContain(said);
    expect(started.continuation.remedy.text).toContain(`log their answer to ${entry}`);
    expect(await f.git("rev-parse", "HEAD", "MERGE_HEAD")).toBe(`${f.head}\n${base}`);
    // the merge made no commit, so the grant released none
    expect([await acts(granted), (await log.stops()).map(({ id }) => id)]).toEqual([[], [entry]]);

    await resolveByHand(f);
    const held = await run(f, started.continuation.remedy, {}, 1);
    expect(held).toMatchObject({ state: "blocked", detail: expect.stringContaining(`no answer to that stop, ${entry}`), continuation: { remedy: { stdin: started.continuation.remedy.stdin } } });
    const again = await run(f, owed.continuation, { "request.mergeMethod": started.continuation.remedy.stdin.request.mergeMethod }, 1);
    expect(again).toMatchObject({ state: "blocked", detail: expect.stringContaining(`${entry} (break-out)`), continuation: { remedy: { argv: ["arc", "autonomy", "boundary", "merge"] } } });
    expect((await log.stops()).map(({ id }) => id)).toEqual([entry]);

    await answer(f, entry, "go-on");
    await commitMerge(f);
    const reviewed = await run(f, started.continuation.remedy);
    expect(reviewed, JSON.stringify(reviewed)).toMatchObject({ state: "merged", nextAction: "run-quality-gates", review: { kind: "local-read", continuation: { stdin: { autonomyGeneration: generation } } } });
    // the read is an act of its own, so the grant releases it only with its generation
    expect(JSON.parse((await f.review(["local", "prepare"], reviewRequest)).stdout)).toMatchObject({ diagnostics: [{ code: "autonomy-generation-missing" }] });
  }, scenarioTimeout);

  it.each(["stands", "was suspended and resumed", "was ended by the answer", "was ended before the answer"] as const)("goes on by its own continuation where the grant %s, and the read it names is still checked", async what => {
    const granted = await grantedMerge(), { f, generation } = granted;
    await conflictOnBase(f);
    const { started } = await startBaseMerge(f), { entry } = stopOf(started);
    await resolveByHand(f);
    if (what === "was ended before the answer") expect((await f.cli(["autonomy", "set", "task", "--json"])).exitCode).toBe(0);
    await answer(f, entry, what === "was ended by the answer" ? "end" : "go-on", "Commit it as you showed it.");
    const now = what === "was suspended and resumed" ? await suspendAndResume(granted) : what === "stands" ? generation : undefined;
    await commitMerge(f);
    const { review } = await run(f, started.continuation.remedy);
    expect(review).toMatchObject({ kind: "local-read" });
    expect(review.continuation.stdin.autonomyGeneration).toBe(now);
  }, scenarioTimeout);

  it("keeps the stop while its merge is in progress, and asks anew where that merge was started over", async () => {
    const { f, log } = await grantedMerge();
    await conflictOnBase(f);
    const { owed, started } = await startBaseMerge(f), { entry } = stopOf(started), restart = () => run(f, owed.continuation, { "request.mergeMethod": started.continuation.remedy.stdin.request.mergeMethod });
    await answer(f, entry, "go-on");
    const same = await restart();
    expect(same).toMatchObject({ state: "conflict", continuation: { remedy: { text: expect.stringContaining(entry) } } });
    expect(same).not.toHaveProperty("breakOut");
    await f.git("merge", "--abort");
    // the answer was to the resolution of the first merge, and this one holds nothing of it
    const over = await restart(), { entry: second } = stopOf(over);
    expect(second).not.toBe(entry);
    await resolveByHand(f);
    await commitMerge(f);
    expect(await run(f, over.continuation.remedy, {}, 1)).toMatchObject({ state: "blocked", detail: expect.stringContaining(`no answer to that stop, ${second}`) });
    expect((await log.stops()).map(({ id }) => id)).toEqual([entry, second]);
  }, scenarioTimeout);

  it("stops the run again where no reader can make the review that the resolution owes", async () => {
    const { f, log } = await grantedMerge({ sources: "delegated-agent, codex-pr" });
    await conflictOnBase(f);
    const { started } = await startBaseMerge(f);
    await resolveByHand(f);
    await answer(f, stopOf(started).entry, "go-on");
    await commitMerge(f);
    const planned = await run(f, started.continuation.remedy, { localCodeReaderUnavailable: true });
    await f.git(...(planned.review.push.argv as string[]).slice(1));
    const asked = await run(f, planned.review.continuation), { ask } = stopOf(asked);
    expect(asked).toMatchObject({ state: "merged", review: { kind: "accepted-stop" } });
    expect(ask).toContain(asked.review.detail);
    expect(await log.stops()).toHaveLength(2);
  }, scenarioTimeout);

  it.each(["stands", "was suspended and resumed", "was ended by the held push's answer"] as const)("goes on to the pull request's reviewer once the resolution is pushed, where the grant %s", async what => {
    const granted = await grantedMerge({ sources: "delegated-agent, codex-pr", reviewed: false }), { f, generation } = granted;
    await conflictOnBase(f);
    const { started } = await startBaseMerge(f);
    await resolveByHand(f);
    await answer(f, stopOf(started).entry, "go-on");
    const head = await commitMerge(f), planned = await run(f, started.continuation.remedy, { localCodeReaderUnavailable: true });
    expect(planned.review, JSON.stringify(planned)).toMatchObject({ kind: "push-for-hosted", push: { requiresApproval: true }, continuation: { stdin: { kind: "after-conflict-push", resolutionHead: head } } });
    expect(JSON.stringify(planned.review)).not.toContain("autonomyGeneration");
    const { entry } = await noteStop(f, { kind: "ask", stop: "progress", reason: "The push of the merged head is held by this machine's setting.", imposedBy: "setting", decision: false });
    await answer(f, entry, what === "was ended by the held push's answer" ? "end" : "go-on", "Push it.");
    const now = what === "was suspended and resumed" ? await suspendAndResume(granted) : what === "stands" ? generation : undefined;
    await f.git(...(planned.review.push.argv as string[]).slice(1));
    const asked = await run(f, planned.review.continuation);
    expect(asked, JSON.stringify(asked)).toMatchObject({ state: "merged", nextAction: "continue-review", review: { kind: "hosted-request" }, continuation: { argv: ["arc", "review", "hosted", "request", "-"] } });
    expect([asked.continuation.stdin.autonomyGeneration, asked.review.continuation.stdin.autonomyGeneration]).toEqual([now, now]);
  }, scenarioTimeout);
});

it("asks for the change before it gives the push of a resolution where the run has ended, and then pushes and requests its review on that one answer", async () => {
  const { f, log } = await grantedMerge({ sources: "delegated-agent, codex-pr", reviewed: false });
  // with this setting nothing else would ask before the push
  await f.git("config", "arc.pushInterlock", "on-workflow");
  await conflictOnBase(f);
  const { started } = await startBaseMerge(f), { entry } = stopOf(started), goOn = (exit = 0) => run(f, started.continuation.remedy, { localCodeReaderUnavailable: true }, exit);
  await resolveByHand(f);
  await answer(f, entry, "end", "Commit it as you showed it, and take it from there by hand.");
  const head = await commitMerge(f), before = await log.read(), held = await goOn(1);
  expect(held, JSON.stringify(held)).toMatchObject({ state: "blocked", detail: expect.stringContaining(`no approval covers this publication at ${head}`), continuation: { remedy: { argv: ["arc", "autonomy", "boundary", "publish"] } } });
  expect(JSON.stringify(held)).not.toContain(`"push"`);
  expect(await log.read()).toBe(before);

  const gate = await askBoundary(f, "publish");
  expect(gate).toMatchObject({ state: "stop", stop: { kind: "progress", reason: expect.stringContaining("The run of this Errand has ended") } });
  await answer(f, gate.stop?.entry ?? "", "approve");
  const planned = await goOn();
  expect(planned.review, JSON.stringify(planned)).toMatchObject({ kind: "push-for-hosted", push: { requiresApproval: false, argv: ["git", "push", "origin", expect.stringContaining(head)] } });
  await f.git(...(planned.review.push.argv as string[]).slice(1));
  const asked = await run(f, planned.review.continuation);
  expect(asked, JSON.stringify(asked)).toMatchObject({ review: { kind: "hosted-request" } });
  expect((await log.stops()).map(({ id }) => id)).toEqual([entry, gate.stop?.entry]);
}, scenarioTimeout);

it("stops a clean merge made by hand before its commit, and then asks for the merge as before", async () => {
  const granted = await grantedMerge(), { f, generation, log } = granted;
  await landOnBase(f, [reviewedPath]);
  await f.git("merge", "--no-ff", "--no-commit", "refs/remotes/origin/main");
  const { entry, report } = await noteStop(f, BY_HAND, true);
  expect(report).toContain(MERGING);
  expect(await askMerge(f, f.head)).toMatchObject({ autonomyGeneration: generation });
  expect((await log.stops()).map(({ id }) => id)).toEqual([entry]);
  await answer(f, entry, "go-on");
  const head = await commitMerge(f);
  await f.git("push", "origin", "HEAD");
  expect(await askMerge(f, head)).toMatchObject({ state: "act-ready", autonomyGeneration: generation });
  expect([await acts(granted), (await log.stops()).length]).toEqual([[], 1]);
}, scenarioTimeout);

/** land another version of the change's own file on the base, and come back to the branch */
async function addOnBase(f: ErrandFixture): Promise<void> {
  await f.git("switch", "--detach", "origin/main");
  await mkdir(dirname(join(f.cwd, errandPath)), { recursive: true });
  await writeFile(join(f.cwd, errandPath), "export const landed = null;\n");
  await f.git("add", "-A");
  await f.git("commit", "-m", "Add the same file on the base");
  await f.git("push", "origin", "HEAD:main");
  await f.git("fetch", "origin", "main");
  await f.git("switch", f.branch);
}
/** give a stop again as the boundary does, with the work as it is now */
const giveAgain = async (d: ErrandSession) => JSON.parse((await d.cli(["autonomy", "boundary", "publish", "--json"])).stdout) as Record<string, unknown>;

describe("a base merge before publication", () => {
  it("stops the run where the review's comparison finds the conflict, and shows the merge as it stands when the stop is given again", async () => {
    const { f, d, log, generation } = await grantedErrand(), values = runReads(d, ["clean", "clean"]);
    await follow(d, await d.lane(), { values });
    await addOnBase(f);
    const owed = await d.act("push", after(1)), { entry, ask } = stopOf(owed);
    expect(owed).toMatchObject({ state: "closure-open", closure: { comparison: { kind: "reconcile-first" }, blockers: [{ kind: "base-reconcile-owed" }] } });
    expect(ask).toContain("The base conflicts with the change at");
    expect(ask).not.toContain("Not committed yet");
    // asked again while it waits, the same conflict makes no other stop
    expect(await d.act("push", after(1))).not.toHaveProperty("breakOut");
    await expect(f.git("merge", "--no-commit", "origin/main")).rejects.toThrow();
    await writeFile(join(f.cwd, errandPath), "export const landed = [true, null];\n");
    await f.git("add", "-A");
    expect(JSON.stringify(await giveAgain(d))).toContain(MERGING);
    await answer(d, entry, "go-on");
    await d.commit("Merge the base");
    expect(await d.act("push", after(1))).toMatchObject({ state: "closure-open", closure: { blockers: [{ kind: "code-read-owed" }] }, continuation: { stdin: { autonomyGeneration: generation } } });
    expect(await follow(d, await d.lane(after(1)), { values })).toMatchObject({ state: "advisory-complete" });
    expect(await d.act("push", after(1))).toMatchObject({ state: "act-ready" });
    expect((await log.stops()).map(({ id }) => id)).toEqual([entry]);
  }, scenarioTimeout);

  it("leaves the stop of a clean merge by hand to the session, and says to make it before that merge's commit", async () => {
    const { f, d, log } = await grantedErrand(), values = runReads(d, ["clean", "clean"]), base = await f.git("rev-parse", "origin/main"), reviewed = await f.head();
    await follow(d, await d.lane(), { values });
    const tip = await createCrisscross(f.git, base, reviewed);
    await f.git("push", "origin", `${tip}:refs/heads/main`);
    await f.git("fetch", "origin", "main");
    const owed = await d.act("push", after(1));
    expect(owed, JSON.stringify(owed)).toMatchObject({ state: "closure-open", closure: { comparison: { reason: "ambiguous-merge-base" } },
      diagnostics: [{ code: "autonomy-base-merge-by-hand", message: expect.stringContaining("make it with --no-commit, raise it with arc autonomy note --break-out") }] });
    expect(owed).not.toHaveProperty("breakOut");
    await f.git("merge", "--no-ff", "--no-commit", "origin/main");
    const { entry, report } = await noteStop(d, BY_HAND, true);
    expect(report).toContain(MERGING);
    await answer(d, entry, "go-on");
    await d.commit("Merge the base");
    expect(await d.act("push", after(1))).not.toMatchObject({ closure: { comparison: { kind: "could-not-run" } } });
    expect((await log.stops()).map(({ id }) => id)).toEqual([entry]);
  }, scenarioTimeout);

  it("stops the run where the command that opens the change request is the one to find it", async () => {
    const { f, d, log } = await grantedErrand({ interlocks: { commit: "on-workflow", push: "on-workflow" } }), values = runReads(d, ["clean"]);
    await follow(d, await d.lane(), { values });
    const ready = await d.act("push", after(1));
    expect(ready).toMatchObject({ state: "act-ready" });
    await addOnBase(f);
    const opened = await d.next(ready, {}, null);
    expect(opened, JSON.stringify(opened)).toMatchObject({ state: "closure-open" });
    const { entry, ask } = stopOf(opened ?? {});
    expect(ask).toContain("The base conflicts with the change at");
    expect(await log.stops()).toMatchObject([{ id: entry, kind: "break-out", reason: expect.stringContaining("The base conflicts with the change at") }]);
    expect(await f.git("ls-remote", "--heads", "origin", f.branch)).toBe("");
  }, scenarioTimeout);
});
