/** a granted run brings its base in with no stop where a merge result says to, and only with the generation its grant is in force with */
import { describe, expect, it } from "vitest";
import { approval, reviewedPath, scenarioTimeout } from "../helpers/errand-review-closure-e2e.js";
import { after, grantedErrand, handOver, runLog, runReads, stopOf } from "../helpers/granted-errand.js";
import { askMerge, commitMerge, conflictOnBase, grantedMerge, publishedErrand, resolveByHand, run, startBaseMerge } from "../helpers/granted-merge.js";
import { createCrisscross } from "../helpers/hosted-admission-e2e.js";
import { commitsErrandFix, errandPath } from "../helpers/landing-errand.js";
import { follow, validatedMergeMethod } from "../helpers/landing-reads.js";
import { landOnBase, moveReviewBase } from "../helpers/review-closure-e2e.js";

const PREPARE = ["arc", "review", "local", "prepare", "-"];
const actsAndStops = async (log: ReturnType<typeof runLog>) => (await log.entries()).filter(({ type }) => type === "act" || type === "stop");

describe("a base merge that a merge result names", () => {
  it.each(["held", "released"] as const)("goes ahead under the grant with no stop, where commits are %s, and is logged with the overlap it met", async commits => {
    const { f, generation, log } = await grantedMerge();
    if (commits === "released") await f.git("config", "arc.commitInterlock", "on-task-approval");
    await landOnBase(f, [reviewedPath]);
    const { owed, started } = await startBaseMerge(f);
    expect(owed, JSON.stringify(owed)).toMatchObject({ state: "merge-not-ready", nextAction: "reconcile-base", autonomyGeneration: generation,
      continuation: { stdin: { autonomyGeneration: generation } } });
    expect(started, JSON.stringify(started)).toMatchObject({ state: "merged", expectedHead: f.head });
    expect(await f.git("rev-parse", "HEAD^1", "HEAD^2")).toBe(`${f.head}\n${owed.baseTipSha}`);
    expect(await actsAndStops(log)).toEqual([expect.objectContaining({ type: "act", kind: "base-merge",
      target: { baseCommit: owed.baseTipSha, head: f.head }, movement: "overlapping", generation, namedBy: "arc review resolve" })]);
  }, scenarioTimeout);

  it("leads on to the read it leaves owed, under the same grant and with no stop", async () => {
    const { f, generation, log } = await grantedMerge();
    // with two merge bases nothing can say what the base changed of the reviewed file before its merge is in
    const tip = await createCrisscross(f.git, f.base, f.head), head = await f.git("rev-parse", "HEAD");
    await f.git("push", "origin", "HEAD");
    await moveReviewBase(f, tip, reviewedPath);
    const { owed: first, started } = await startBaseMerge(f, head);
    expect(first).toMatchObject({ nextAction: "reconcile-base", closure: { comparison: { kind: "could-not-run", reason: "ambiguous-merge-base" } } });
    expect(started, JSON.stringify(started)).toMatchObject({ state: "merged" });
    await f.git("push", "origin", "HEAD");
    const owed = await askMerge(f, started.actualHead);
    expect(owed, JSON.stringify(owed)).toMatchObject({ state: "closure-open", autonomyGeneration: generation, closure: { comparison: { kind: "difference" }, blockers: [{ kind: "code-read-owed" }] } });
    expect(await actsAndStops(log)).toMatchObject([{ kind: "base-merge", movement: "unknown" }]);
  }, scenarioTimeout);

  it("is refused without the generation, or with another than the one in force, and merges and logs nothing", async () => {
    const { f, generation, log } = await grantedMerge();
    await landOnBase(f, [reviewedPath]);
    const owed = await askMerge(f, f.head), { mergeMethod } = await approval(f), { autonomyGeneration, ...bare } = owed.continuation.stdin;
    expect(autonomyGeneration).toBe(generation);
    for (const [stdin, said] of [[bare, "came without its generation"], [{ ...bare, autonomyGeneration: "ffffffff" }, "ffffffff is not the one in force"]] as const) {
      const refused = await run(f, { ...owed.continuation, stdin }, { "request.mergeMethod": mergeMethod }, 1);
      expect(refused).toMatchObject({ mode: "base-merge", state: "blocked", detail: expect.stringContaining(said), continuation: { remedy: { argv: ["arc", "autonomy", "boundary", "merge"] } } });
    }
    expect(await f.git("rev-parse", "HEAD")).toBe(f.head);
    expect(await actsAndStops(log)).toEqual([]);
  }, scenarioTimeout);

  it("waits until an approved fix has been read, and then goes ahead", async () => {
    const { f, d, log, generation } = await grantedErrand({ sources: ["codex-pr"], ceiling: 3, interlocks: { commit: "on-workflow", push: "on-workflow" } }), values = runReads(d, []), commit = commitsErrandFix(f, d);
    const opened = await follow(d, await d.act("push"), { values, before: async result => result.state === "open" ? "stop" : undefined });
    const recorded = await follow(d, opened, { values, before: async result => {
      if (result.state === "requested") await f.reviewer.deliver(await f.head(), errandPath);
      return result.state === "errand-advanced" ? "stop" : commit(result);
    } });
    expect(recorded.state).toBe("errand-advanced");
    const fixed = await f.head();
    await moveReviewBase(f, "origin/main");
    await d.push(f.branch);
    await f.host.hold({ pull: { mergeable_state: "behind" } });
    const open = await d.act("merge", after(1));
    expect(open, JSON.stringify(open)).toMatchObject({ state: "closure-open", closure: { blockers: expect.arrayContaining([expect.objectContaining({ kind: "code-fix-read-owed" })]) } });
    expect(await f.head()).toBe(fixed);
    expect(await follow(d, recorded, { values, before: async result => {
      if (result.state === "requested") await f.reviewer.deliver(await f.head());
      return undefined;
    } })).toMatchObject({ state: "clean" });
    const owed = await d.act("merge", after(2));
    expect(owed, JSON.stringify(owed)).toMatchObject({ state: "merge-not-ready", nextAction: "reconcile-base" });
    expect(await d.next(owed, { "request.mergeMethod": await validatedMergeMethod(d) })).toMatchObject({ state: "merged", expectedHead: fixed });
    expect((await actsAndStops(log)).slice(-1)).toMatchObject([{ kind: "base-merge", movement: "disjoint", target: { head: fixed }, generation }]);
    expect(await log.stops()).toEqual([]);
  }, scenarioTimeout);
});

describe("with no grant", () => {
  it("each command prints what it printed before, and nothing is logged", async () => {
    const f = await publishedErrand(), log = runLog(f);
    await landOnBase(f, [reviewedPath]);
    const { owed, started } = await startBaseMerge(f);
    for (const result of [owed, started]) for (const member of ["autonomyGeneration", "breakOut"]) expect(JSON.stringify(result)).not.toContain(member);
    expect(started).toMatchObject({ state: "merged", expectedHead: f.head });
    expect(await log.read()).toBeNull();
  }, scenarioTimeout);

  it("a conflict goes on from the person's own word, and one met before a run is given stops that run", async () => {
    const f = await publishedErrand(), log = runLog(f);
    await conflictOnBase(f);
    const { started } = await startBaseMerge(f);
    expect(started).toMatchObject({ state: "conflict" });
    expect(JSON.stringify(started)).not.toMatch(/breakOut|arc autonomy/u);
    await resolveByHand(f);
    await commitMerge(f);
    expect(await run(f, started.continuation.remedy)).toMatchObject({ state: "merged", review: { kind: "local-read" } });
    expect(await log.read()).toBeNull();

    await handOver(f);
    const held = await run(f, started.continuation.remedy, {}, 1), { entry, ask } = stopOf(held);
    expect(ask).toContain("before its run was given");
    expect((await run(f, started.continuation.remedy, {}, 1)).detail).toContain(entry);
    expect(await log.stops()).toHaveLength(1);
    const said = await f.cli(["autonomy", "answer", entry, "go-on", "--words", "It is the one I saw.", "--json"]);
    expect(said.exitCode, said.stdout + said.stderr).toBe(0);
    expect(await run(f, started.continuation.remedy)).toMatchObject({ state: "merged", review: { continuation: { argv: PREPARE, stdin: { autonomyGeneration: expect.any(String) } } } });
  }, scenarioTimeout);
});
