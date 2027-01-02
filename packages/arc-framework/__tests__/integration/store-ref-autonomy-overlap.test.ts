/** a run beside other work in flight in its clone: what stops it, how often, and what it is told where not all of that work can be read */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { readyMerge, readyPush } from "../fixtures/autonomy-boundary.js";
import { ENTRIES } from "../fixtures/autonomy-log.js";
import { readGitStarts } from "../helpers/store/measure-cli.js";
import { recordLook } from "../helpers/store/review-run.js";
import { BOUNDARIES_MS, runErrand } from "../helpers/store/run-errand.js";
import { commitFiles, edit, workBeside } from "../helpers/store/work-beside-run.js";
import { answerOnRun } from "../../src/lib/autonomy/answer.js";
import { askBoundary, type Boundary, type BoundaryAnswered } from "../../src/lib/autonomy/boundary.js";
import { AutonomyBoundaryRequestSchema } from "../../src/lib/autonomy/boundary-request.js";
import { noteOnRun } from "../../src/lib/autonomy/note.js";
import { AutonomyBreakOutRequestSchema } from "../../src/lib/autonomy/note-request.js";
import type { GitExec } from "../../src/lib/git/exec.js";

const GAP = "ARC could not read all of the other work in flight here";
type Paths = Record<string, readonly string[]>;

/** a run whose commits and pushes nothing holds, in a clone with work beside it. nothing is changed on it yet */
async function runBeside({ given = true }: { given?: boolean } = {}) {
  const errand = await runErrand(), { h: { a } } = errand, beside = await workBeside(a);
  await a.exec("git", ["config", "arc.commitInterlock", "on-task-approval"]);
  await a.exec("git", ["config", "arc.pushInterlock", "on-workflow"]);
  if (given) await errand.give(a);
  const ask = async (boundary: Boundary = "commit", request: object = {}, exec: GitExec = a.exec): Promise<BoundaryAnswered> => {
    const answer = await askBoundary(errand.input(a, { exec }), boundary, AutonomyBoundaryRequestSchema.parse({ schemaVersion: 1, ...request }));
    if (answer.outcome !== "answered") throw new Error(JSON.stringify(answer));
    return answer;
  };
  const say = async ({ stop }: BoundaryAnswered, choice: string): Promise<void> => {
    expect(await answerOnRun(errand.input(a), { entry: stop?.entry ?? "", choice, words: "Yes.", changedDirection: false, surprise: null, completePass: null })).toMatchObject({ outcome: "answered" });
  };
  /** the stop has to be a break-out, and its entry has to name these paths and no others */
  const brokeOut = async (answer: BoundaryAnswered, ...named: Paths[]): Promise<void> => {
    expect(answer).toMatchObject({ state: "break-out", stop: { kind: "break-out" }, next: { command: null, generation: null } });
    const entry = (await errand.entriesOf(a)).find(({ id }) => id === answer.stop?.entry);
    expect(entry?.type === "stop" && entry.kind === "break-out" ? entry.overlap?.map(({ workItem, paths }) => ({ [workItem]: paths })) : entry).toEqual(named);
  };
  return { ...beside, run: errand, a, ask, say, brokeOut };
}

describe("a path that other work in flight changes too", { timeout: BOUNDARIES_MS }, () => {
  it.each<Boundary>(["commit", "publish", "merge"])("stops the run once at %s, before the act and before the result it takes is looked at", async boundary => {
    const { run, a, errand, ask, say, brokeOut } = await runBeside();
    await errand("sort-exports", { files: ["order.ts", "other.ts"] });
    const head = await commitFiles(a, a.root, "order.ts"), stop = await ask(boundary);
    await brokeOut(stop, { "sort-exports": ["order.ts"] });
    expect((await run.entriesOf(a)).slice(1)).toEqual([expect.objectContaining({ id: stop.stop?.entry, type: "stop", kind: "break-out", boundary, head, level: "merge-ready", imposedBy: "arc", decision: true })]);
    expect(stop.report).toContain("**What stopped the run:** Other work in flight changes a path that this change touches too.\n\n**Overlap:** the work item `sort-exports` touches `order.ts` too.");
    expect(stop.report).toMatch(/\*\*Question:\*\* Shall the work go on\? On a yes the run goes on under the same grant, to the merge ask\. The run does not stop again for a path listed under Overlap in that same work\./u);
    expect(stop.next.waiting).toMatchObject([{ entry: stop.stop?.entry, answers: [{ choice: "go-on" }, { choice: "end" }] }]);
    expect(stop.next.text).not.toContain(GAP);
    // until it has its answer it is the same stop, and then the next boundary goes to its own act
    expect(await ask(boundary)).toMatchObject({ stop: stop.stop, report: stop.report, written: [] });
    await say(stop, "go-on");
    if (boundary === "commit") expect(await ask("publish", { result: readyPush(head) })).toMatchObject({ state: "continue" });
    else if (boundary === "publish") {
      await recordLook(run, a);
      expect(await ask("merge", { result: readyMerge(head) })).toMatchObject({ state: "stop", stop: { kind: "merge" } });
    }
    else expect(await ask("commit")).toMatchObject({ state: "continue" });
  });
  it("is asked about no more under a later run, where the person ended the first over it", async () => {
    const { run, a, errand, ask, say } = await runBeside();
    await errand("sort-exports", { files: ["order.ts"] });
    await edit(a.root, "order.ts");
    await say(await ask(), "end");
    await run.give(a, { generation: "0000000a", id: "0000000b" });
    expect(await ask()).toMatchObject({ state: "continue" });
  });
  it("stops the run again at a new path, and for other work at the same one", async () => {
    const { a, errand, ask, say, brokeOut } = await runBeside(), sort = await errand("sort-exports", { files: ["order.ts"] }), held = await sort.hold();
    await edit(a.root, "order.ts", "names.ts");
    await say(await ask(), "go-on");
    await edit(held, "names.ts");
    const second = await ask();
    await brokeOut(second, { "sort-exports": ["names.ts"] });
    await say(second, "go-on");
    await errand("name-groups", { files: ["order.ts"] });
    await brokeOut(await ask(), { "name-groups": ["order.ts"] });
  });
  it("stops the run for other work that took the name of work that has finished", async () => {
    const { a, errand, ask, say, brokeOut } = await runBeside(), sort = await errand("sort-exports", { files: ["order.ts"] });
    await edit(a.root, "order.ts");
    await say(await ask(), "go-on");
    await sort.finish();
    expect(await ask()).toMatchObject({ state: "continue" });
    await errand("sort-exports", { files: ["order.ts"] });
    await brokeOut(await ask(), { "sort-exports": ["order.ts"] });
  });
  it("is one stop for all that is found at once", async () => {
    const { a, errand, ask, say, brokeOut } = await runBeside();
    // the store lists them in no order of its own, so a few more than two leave little to luck
    for (const [name, files] of [["name-groups", ["a.ts"]], ["split-groups", ["a.ts"]], ["sort-exports", ["b.ts", "a.ts"]], ["add-groups", ["b.ts"]], ["move-groups", ["c.ts"]]] as const) await errand(name, { files });
    await edit(a.root, "a.ts", "b.ts", "c.ts");
    const stop = await ask();
    await brokeOut(stop, { "add-groups": ["b.ts"] }, { "move-groups": ["c.ts"] }, { "name-groups": ["a.ts"] }, { "sort-exports": ["a.ts", "b.ts"] }, { "split-groups": ["a.ts"] });
    expect(stop.report).toContain("- The work item `name-groups` touches `a.ts` too.\n- The work item `sort-exports` touches `a.ts`, `b.ts` too.\n");
    await say(stop, "go-on");
    expect(await ask()).toMatchObject({ state: "continue" });
  });
  it("stops the run again for what one entry had no room to name", async () => {
    const { a, errand, ask, say } = await runBeside(), files = Array.from({ length: 30 }, (_, index) => `generated/${"group-".repeat(12)}${String(index).padStart(2, "0")}.ts`);
    await errand("sort-exports", { files });
    await edit(a.root, ...files);
    const first = await ask();
    expect(first.report).toMatch(/Of these 30 overlaps, \d+ are listed here\. The other \d+ stop the run next, once this has its answer\./u);
    await say(first, "go-on");
    const second = await ask();
    expect(second).toMatchObject({ state: "break-out" });
    for (const file of files) expect([first, second].filter(({ report }) => report.slice(report.indexOf("**Overlap:**"), report.indexOf("**Range:**")).includes(file))).toHaveLength(1);
    await say(second, "go-on");
    expect(await ask()).toMatchObject({ state: "continue" });
  });
  it.each<[what: string, mine: "committed" | "uncommitted", theirs: "committed" | "uncommitted"]>([
    ["both not committed yet", "uncommitted", "uncommitted"], ["this one committed since the base", "committed", "uncommitted"], ["the other one committed", "uncommitted", "committed"],
  ])("is found wherever either side holds it: %s", async (_what, mine, theirs) => {
    const { a, errand, ask, brokeOut } = await runBeside(), held = await (await errand("sort-exports", { files: [] })).hold();
    for (const [folder, how] of [[a.root, mine], [held, theirs]] as const) { if (how === "committed") await commitFiles(a, folder, "order.ts"); else await edit(folder, "order.ts"); }
    // work in the other checkout that this change does not touch is none of its business
    await edit(held, "theirs.ts");
    await edit(a.root, "mine.ts");
    await brokeOut(await ask(), { "sort-exports": ["order.ts"] });
  });
  it("comes before a commit that a setting holds, and each is asked about on its own", async () => {
    const { a, errand, ask, say, brokeOut } = await runBeside();
    await a.exec("git", ["config", "arc.commitInterlock", "manual"]);
    await errand("sort-exports", { files: ["order.ts"] });
    await edit(a.root, "order.ts");
    const stop = await ask();
    await brokeOut(stop, { "sort-exports": ["order.ts"] });
    await say(stop, "go-on");
    const held = await ask();
    expect(held).toMatchObject({ state: "stop", stop: { kind: "progress" } });
    await say(held, "approve");
    expect(await ask()).toMatchObject({ state: "continue" });
  });
  it("is settled by a break-out that a session raised, for the paths and the work it named", async () => {
    const { run, a, errand, ask, say, brokeOut } = await runBeside(), { reference: { owner } } = await errand("sort-exports", { files: ["order.ts", "names.ts"] });
    const noted = await noteOnRun(run.input(a), AutonomyBreakOutRequestSchema.parse({ schemaVersion: 1, found: "They meet.", recommendation: "Go on.", overlap: [{ workItem: "sort-exports", paths: ["order.ts"] }] }));
    if (noted.outcome !== "noted") throw new Error(JSON.stringify(noted));
    expect((await run.entriesOf(a)).at(-1)).toMatchObject({ overlap: [{ workItem: "sort-exports", uid: "uid" in owner ? owner.uid : "", paths: ["order.ts"] }] });
    await edit(a.root, "order.ts");
    await say(await ask(), "go-on");
    expect(await ask()).toMatchObject({ state: "continue" });
    await edit(a.root, "names.ts");
    await brokeOut(await ask(), { "sort-exports": ["names.ts"] });
  });
});

describe("other work that can't all be read", { timeout: BOUNDARIES_MS }, () => {
  it("lets the run go on and tells its session, is read again at the next boundary, and stops the run once it shows an overlap", async () => {
    const { a, errand, branch, ask, brokeOut } = await runBeside();
    await errand("sort-exports");
    await edit(a.root, "order.ts");
    for (let call = 0; call < 2; call++) {
      const go = await ask();
      expect(go).toMatchObject({ state: "continue", report: "", next: { text: expect.stringContaining(GAP) } });
      expect(go.next.text).toMatch(/ missing from this answer:\n- The commits of sort-exports at origin\/chore\/sort-exports can't be read here: [^\n]+\nThat stops nothing now, and the next boundary reads it again\.$/u);
    }
    await branch("chore/sort-exports", "order.ts");
    const stop = await ask();
    await brokeOut(stop, { "sort-exports": ["order.ts"] });
    expect(stop.next.text).not.toContain(GAP);
  });
  it("is told beside a break-out and beside a held act too, and never to the person", async () => {
    const { a, errand, ask, say } = await runBeside();
    await a.exec("git", ["config", "arc.commitInterlock", "manual"]);
    for (const name of ["one", "two", "three", "four"]) await errand(name);
    await errand("sort-exports", { files: ["order.ts"] });
    await edit(a.root, "order.ts");
    const stop = await ask();
    expect(stop).toMatchObject({ state: "break-out", next: { text: expect.stringMatching(/(?:\n- The commits of \w+ at [^\n]+){3}\n- And 1 more\.\nThat stops nothing now/u) } });
    await say(stop, "go-on");
    const held = await ask();
    expect(held).toMatchObject({ state: "stop", stop: { kind: "progress" }, next: { text: expect.stringContaining(GAP) } });
    for (const { report } of [stop, held]) expect(report).not.toContain("could not read");
  });
  it("is the change's own commits where its base is gone, and what is not committed is still compared", async () => {
    const { a, errand, ask, say, brokeOut } = await runBeside();
    await errand("sort-exports", { files: ["order.ts", "names.ts"] });
    await commitFiles(a, a.root, "names.ts");
    await a.exec("git", ["update-ref", "-d", "refs/remotes/origin/main"]);
    expect((await ask()).next.text).toContain("ARC can't tell which paths this change has committed.");
    await edit(a.root, "order.ts");
    const stop = await ask();
    await brokeOut(stop, { "sort-exports": ["order.ts"] });
    await say(stop, "go-on");
    expect((await ask()).next.text).toContain("ARC can't tell which paths this change has committed.");
  });
});

describe("other work that is none of the run's business", { timeout: BOUNDARIES_MS }, () => {
  it("is a fetched branch that no record names, parked work, and work that has finished", async () => {
    const { a, errand, branch, parked, ask } = await runBeside(), done = await errand("done", { files: ["order.ts"] });
    await branch("chore/unnamed", "order.ts");
    await a.exec("git", ["update-ref", "refs/remotes/origin/chore/fetched", "chore/unnamed"]);
    await parked("parked", "order.ts");
    await done.finish();
    await edit(a.root, "order.ts");
    const go = await ask();
    expect(go).toMatchObject({ state: "continue" });
    expect(go.next.text).not.toContain(GAP);
  });
  // the merge ask of a run that has ended is apart from this: it reads the other work to say what could not be read of it
  it.each([["never given", "merge"], ["ended", "commit"]] as const)("is anything at all where no grant is in force, which reads none of it: %s, at %s", async (how, boundary) => {
    const { run, a, errand, ask } = await runBeside({ given: how === "ended" }), asked: string[] = [], head = await commitFiles(a, a.root, "order.ts");
    if (how === "ended") {
      const [given] = await run.entriesOf(a);
      await run.add(a, "0000000f", { ...ENTRIES.ended, grant: given?.type === "change" ? given.grant : "" });
    }
    const watched: GitExec = (command, args, options) => { asked.push(args.join(" ")); return a.exec(command, args, options); };
    const request = boundary === "merge" ? { result: readyMerge(head) } : {}, before = await ask(boundary, request, watched), alone = [...asked];
    await errand("sort-exports", { files: ["order.ts"] });
    asked.length = 0;
    const after = await ask(boundary, request, watched);
    expect(after).toMatchObject({ state: "stop", stop: { kind: boundary === "merge" ? "merge" : "progress" } });
    expect(after.report).not.toContain("Overlap");
    expect(after.next.text).toContain(how === "ended" ? "Show the person" : before.next.text);
    expect(asked.some(call => call.startsWith("worktree list"))).toBe(false);
    if (how === "never given") expect(asked).toEqual(alone);
  });
});

// it asks five times, and puts four other work items beside the run between
describe("what the read costs a boundary", { timeout: 2 * BOUNDARIES_MS }, () => {
  it("grows by at most ten Git processes for each item in flight, by none for what has finished, and fetches nothing", async () => {
    const { a, errand, ask } = await runBeside(), trace = join(a.root, "..", "git.jsonl");
    await edit(a.root, "order.ts");
    const count = async (): Promise<number> => {
      const before = (await readFile(trace, "utf8").catch(() => "")) === "" ? 0 : (await readGitStarts(trace)).length;
      vi.stubEnv("GIT_TRACE2_EVENT", trace);
      try { expect(await ask()).toMatchObject({ state: "continue" }); } finally { vi.unstubAllEnvs(); }
      const starts = (await readGitStarts(trace)).slice(before);
      expect(starts.filter(({ argv }) => argv.some(part => ["fetch", "push", "ls-remote", "pull"].includes(part)))).toEqual([]);
      return starts.length;
    };
    await count();
    const alone = await count(), finish = async (name: string): Promise<void> => { await (await errand(name, { files: ["order.ts"] })).finish(); };
    for (const name of ["done-1", "done-2"]) await finish(name);
    const finished = await count(), beside: number[] = [];
    for (const name of ["one", "two"]) { await (await errand(name, { files: ["theirs.ts"] })).hold(); beside.push(await count()); }
    expect(finished).toBe(alone);
    // commits are read together from the second item on, so a later one can cost a little less than the first
    for (const [index, now] of beside.entries()) {
      const more = now - (beside[index - 1] ?? alone);
      expect(more).toBeGreaterThan(0);
      expect(more).toBeLessThanOrEqual(10);
    }
  });
});
