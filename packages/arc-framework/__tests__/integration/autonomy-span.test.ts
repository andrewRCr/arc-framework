/** the span a person is asked about, read from real repositories: where it starts, what it holds and what stays apart */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { readAutonomySpan, type AutonomySpan, type AutonomySpanInput } from "../../src/lib/autonomy/span.js";
import { composeStopReport } from "../../src/lib/autonomy/stop-report.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import type { AutonomyEntry } from "../../src/lib/store/kinds/autonomy-log/index.js";
import { answerTo, commit as digits, ENTRIES, logOf } from "../fixtures/autonomy-log.js";
import { addBareRemote, commitAll, makeGitExec } from "../helpers/integration.js";
import { setupMultiClone } from "../helpers/multi-clone.js";
import { history } from "../helpers/review-history.js";

const stoppedAt = (head: string): AutonomyEntry => ({ ...ENTRIES.breakOut, head });

/** a log of answered stops, each at a head, in the order given */
function answeredAt(...heads: readonly string[]): string {
  return logOf(...heads.flatMap((head, index): (readonly [string, AutonomyEntry])[] => [[`1111111${index}`, stoppedAt(head)], [`2222222${index}`, answerTo(`1111111${index}`)]]));
}

/** read a span through an executor bound to no checkout, and say which Git commands it took */
async function readSpan(checkoutRoot: string, input: Partial<AutonomySpanInput> = {}): Promise<AutonomySpan & { readonly calls: readonly string[] }> {
  const calls: string[] = [], real = makeGitExec(tmpdir());
  const exec: GitExec = (command, args, options) => { calls.push(args.join(" ")); return real(command, args, options); };
  const span = await readAutonomySpan({ exec, checkoutRoot, log: null, spanStart: null, baseBranch: "main", ...input });
  return { ...span, calls };
}

/** a branch in a repository whose base is on a remote */
async function published() {
  const repo = await history();
  await addBareRemote(repo.cwd);
  await repo.git("push", "origin", "main");
  return repo;
}

/** land a commit on the base from somewhere else, so that only the remote has it */
async function landElsewhere(origin: string, name: string): Promise<string> {
  const exec = makeGitExec(origin), { stdout: tree } = await exec("git", ["rev-parse", "main^{tree}"]);
  const identity = ["-c", "user.name=Else", "-c", "user.email=else@example.com"];
  const { stdout: landed } = await exec("git", [...identity, "commit-tree", tree, "-p", "main", "-m", `base: ${name}`]);
  await exec("git", ["update-ref", "refs/heads/main", landed]);
  return landed;
}

describe("the work of a span", () => {
  it("is its commits in order with their subjects, from the commit the grant names to the head", async () => {
    const { cwd, commit, initialBase } = await history();
    const first = await commit("feat: one", { one: "1\n" }), second = await commit("fix: two\n\nA body.", { two: "2\n" });
    await expect(readSpan(cwd, { spanStart: initialBase })).resolves.toMatchObject({ to: second, range: { start: { by: "grant" }, from: initialBase,
      commits: [{ commit: first, subject: "feat: one" }, { commit: second, subject: "fix: two" }], merged: null } });
  });
  it("keeps what is not committed apart, with the name of each new file", async () => {
    const { cwd, commit, git } = await history({ "src/old.ts": "1\n", "src/gone.ts": "1\n", "src/moved.ts": "a line that stays\n" });
    const head = await commit("feat: one", { one: "1\n" });
    await git("config", "status.showUntrackedFiles", "no");
    await mkdir(join(cwd, "src/new folder"), { recursive: true });
    for (const name of ["src/old.ts", "src/staged.ts", "src/new folder/a b.ts", "src/é.ts"]) await writeFile(join(cwd, name), "2\n");
    await rm(join(cwd, "src/gone.ts"));
    await git("add", "src/staged.ts");
    await git("mv", "src/moved.ts", "src/renamed.ts");
    const { uncommitted, range } = await readSpan(cwd, { spanStart: head });
    expect({ changed: [...uncommitted.changed].sort(), added: [...uncommitted.added].sort() }).toEqual({
      changed: ["src/gone.ts", "src/moved.ts", "src/old.ts", "src/renamed.ts", "src/staged.ts"], added: ["src/new folder/a b.ts", "src/é.ts"] });
    expect(range).toMatchObject({ from: head, commits: [] });
  });
  it("says that a merge is in progress, a clean one and one in conflict, with no other Git process, and not once it is committed", async () => {
    const { cwd, commit, git, initialBase } = await history(), plain = (await readSpan(cwd, { spanStart: initialBase })).calls.length;
    await git("switch", "-q", "-c", "feat/work");
    await commit("feat: one", { one: "1\n" });
    await git("switch", "-q", "main");
    await commit("base: two", { two: "2\n" });
    await git("switch", "-q", "feat/work");
    await git("merge", "--no-commit", "--no-ff", "main");
    const clean = await readSpan(cwd, { spanStart: initialBase });
    expect(clean.uncommitted).toEqual({ changed: ["two"], added: [], merging: true });
    expect(clean.calls).toHaveLength(plain);
    await git("commit", "-q", "-m", "Merge the base");
    expect((await readSpan(cwd, { spanStart: initialBase })).uncommitted).toEqual({ changed: [], added: [] });
    await git("switch", "-q", "main");
    await commit("base: three", { one: "3\n" });
    await git("switch", "-q", "feat/work");
    await expect(git("merge", "main")).rejects.toThrow();
    expect((await readSpan(cwd, { spanStart: initialBase })).uncommitted).toEqual({ changed: ["one"], added: [], merging: true });
  });
  it("holds the person's own command for showing a range", async () => {
    const { cwd, git, initialBase } = await history();
    await expect(readSpan(cwd, { spanStart: initialBase })).resolves.toMatchObject({ range: { diffCommand: null } });
    await git("config", "arc.diffCommand", "difft --range {from}..{to}");
    await expect(readSpan(cwd, { spanStart: initialBase })).resolves.toMatchObject({ range: { diffCommand: "difft --range {from}..{to}" } });
  });
});

describe("a span after an answered stop", () => {
  it("starts at the answered stop nearest the head, wherever its entry stands and whatever the grant names", async () => {
    const { cwd, commit, initialBase } = await history();
    const first = await commit("feat: one"), second = await commit("feat: two"), last = await commit("feat: three");
    for (const [log, stop] of [[answeredAt(first, second), "11111111"], [answeredAt(second, first), "11111110"]] as const)
      await expect(readSpan(cwd, { log, spanStart: initialBase })).resolves.toMatchObject({
        range: { start: { by: "stop", stop }, from: second, commits: [{ commit: last, subject: "feat: three" }] } });
  });
  it("names the later entry of two stops at one head", async () => {
    const { cwd, head } = await history(), at = await head();
    await expect(readSpan(cwd, { log: answeredAt(at, at) })).resolves.toMatchObject({ range: { start: { by: "stop", stop: "11111111" }, from: at } });
  });
  it("takes no stop that still waits for its answer, and no answer to a decision", async () => {
    const { cwd, commit, initialBase } = await history(), first = await commit("feat: one"), second = await commit("feat: two");
    const log = logOf(["11111111", stoppedAt(first)], ["22222222", answerTo("11111111")], ["33333333", stoppedAt(second)],
      ["44444444", ENTRIES.provisional], ["55555555", answerTo("44444444", "confirm")]);
    await expect(readSpan(cwd, { log, spanStart: initialBase })).resolves.toMatchObject({ range: { start: { by: "stop", stop: "11111111" }, from: first } });
  });
  it("shows the fix a findings ask approved, and then the commit a later stop held", async () => {
    const { cwd, commit, initialBase } = await history(), reviewed = await commit("feat: one", { one: "1\n" });
    const fix = await commit("fix: what the review found", { one: "2\n" });
    await expect(readSpan(cwd, { log: answeredAt(reviewed), spanStart: initialBase })).resolves.toMatchObject({
      range: { from: reviewed, commits: [{ commit: fix, subject: "fix: what the review found" }] } });
    const held = await commit("feat: held here until its answer", { two: "2\n" });
    await expect(readSpan(cwd, { log: answeredAt(reviewed, fix), spanStart: initialBase })).resolves.toMatchObject({
      range: { from: fix, commits: [{ commit: held, subject: "feat: held here until its answer" }] } });
  });
  it("passes over a head from before a rebase, one that shares later history, and one this clone does not have", async () => {
    const { cwd, commit, git, initialBase } = await history(), shown = await commit("feat: one", { one: "1\n" });
    await commit("feat: two", { two: "2\n" });
    const dropped = await commit("feat: dropped", { three: "3\n" });
    await git("reset", "--hard", "HEAD~1");
    const last = await commit("feat: three", { three: "4\n" });
    await expect(readSpan(cwd, { log: answeredAt(digits("f"), shown, dropped) })).resolves.toMatchObject({
      to: last, range: { start: { by: "stop", stop: "11111111" }, from: shown, commits: [{ subject: "feat: two" }, { commit: last }] } });
    await expect(readSpan(cwd, { log: answeredAt(digits("f"), dropped), spanStart: initialBase })).resolves.toMatchObject({
      range: { start: { by: "grant" }, from: initialBase } });
  });
  it("takes the same number of Git processes after one stop as after nine, and none of them fetches", async () => {
    const { cwd, commit, git, initialBase } = await history(), heads = [initialBase];
    await git("remote", "add", "origin", join(cwd, "no-such-remote"));
    for (let made = 1; made < 10; made++) heads.push(await commit(`feat: ${made}`));
    const one = await readSpan(cwd, { log: answeredAt(heads[8] ?? ""), spanStart: initialBase });
    const nine = await readSpan(cwd, { log: answeredAt(...heads.slice(0, 9)), spanStart: initialBase });
    expect(nine.range).toEqual({ ...one.range, start: { by: "stop", stop: "11111118" } });
    expect([one.calls.length, nine.calls.length]).toEqual([7, 7]);
    expect(nine.calls.filter(call => call.startsWith("fetch"))).toEqual([]);
  });
});

describe("the first span of a grant that names no starting commit", () => {
  /** a branch cut from a base that moved on after this clone last fetched it */
  async function startedOnNewerBase() {
    const clones = await setupMultiClone();
    onTestFinished(clones.cleanup);
    const a = makeGitExec(clones.cloneA), b = makeGitExec(clones.cloneB);
    const landed = await landElsewhere(clones.origin, "landed during the start");
    await a("git", ["fetch", "origin"]);
    await a("git", ["switch", "-c", "topic", "origin/main"]);
    await writeFile(join(clones.cloneA, "own.ts"), "1\n");
    await commitAll(clones.cloneA, "feat: own");
    await a("git", ["push", "origin", "topic"]);
    // this clone takes the branch alone, so its copy of the base stays behind
    await b("git", ["fetch", "origin", "refs/heads/topic:refs/heads/topic"]);
    const { stdout: behind } = await b("git", ["rev-parse", "origin/main"]);
    await b("git", ["switch", "topic"]);
    await b("git", ["update-ref", "refs/remotes/origin/main", behind]);
    return { ...clones, a, b, landed, behind };
  }
  it("starts where review does and shows none of the base's commits, also in a clone whose base is behind", async () => {
    const { cloneA, cloneB, landed, behind } = await startedOnNewerBase();
    expect(behind).not.toBe(landed);
    for (const clone of [cloneA, cloneB]) await expect(readSpan(clone)).resolves.toMatchObject({
      range: { start: { by: "review", baseBranch: "main", fetched: true }, from: landed, commits: [{ subject: "feat: own" }], merged: null } });
  });
  it("starts from the base this clone last fetched where it can't be fetched, and says so", async () => {
    const { cloneB, b, behind } = await startedOnNewerBase();
    await b("git", ["remote", "set-url", "origin", join(cloneB, "no-such-remote")]);
    await expect(readSpan(cloneB)).resolves.toMatchObject({ range: { start: { by: "review", baseBranch: "main", fetched: false }, from: behind,
      commits: [{ subject: "base: landed during the start" }, { subject: "feat: own" }] } });
  });
  it("takes eleven Git processes, the fetch and review's own reads among them", async () => {
    const { cloneA } = await startedOnNewerBase(), { calls } = await readSpan(cloneA);
    expect([calls.length, calls.filter(call => call.startsWith("fetch")).length]).toEqual([11, 1]);
  });
  it("starts there too where a rebase left the commit the grant names behind", async () => {
    const { cwd, commit, git } = await published();
    await commit("feat: one", { one: "1\n" });
    const given = await commit("feat: two", { two: "2\n" });
    await git("switch", "main");
    const base = await commit("base: moved", { base: "1\n" });
    await git("push", "origin", "main");
    await git("switch", "topic");
    await git("rebase", "main");
    await expect(readSpan(cwd, { spanStart: given })).resolves.toMatchObject({
      range: { start: { by: "review", fetched: true }, from: base, commits: [{ subject: "feat: one" }, { subject: "feat: two" }] } });
  });
  it("gives the rest and says why where no start can be read", async () => {
    const { cwd, commit } = await history(), head = await commit("feat: one");
    await writeFile(join(cwd, "new.ts"), "1\n");
    const { range, to, uncommitted } = await readSpan(cwd);
    expect({ range, to, uncommitted }).toEqual({ to: head, uncommitted: { changed: [], added: ["new.ts"] },
      range: { start: null, condition: expect.stringContaining("Could not read refs/remotes/origin/main as a local commit.") } });
  });
});

describe("a span with a merge inside", () => {
  /** a branch with its own work on both sides of a merge of the moved base */
  async function withBaseMerge() {
    const repo = await published(), { commit, git } = repo, before = await commit("feat: before", { one: "1\n" });
    await git("switch", "main");
    for (const name of ["base: one", "base: two"]) await commit(name, { [name]: "1\n" });
    await git("push", "origin", "main");
    await git("switch", "topic");
    await git("merge", "--no-edit", "main");
    await commit("feat: after", { two: "2\n" });
    return { ...repo, before, base: await git("rev-parse", "main") };
  }
  it("lists the branch's own commits with the merge, and counts the base's", async () => {
    const { cwd, before, base } = await withBaseMerge();
    await writeFile(join(cwd, "new.ts"), "1\n");
    await expect(readSpan(cwd, { spanStart: before })).resolves.toMatchObject({ uncommitted: { added: ["new.ts"] },
      range: { from: before, commits: [{ subject: "Merge branch 'main' into topic" }, { subject: "feat: after" }], merged: { base, baseCommits: 2 } } });
  });
  it("is shown by the printed command as the commits it lists, with none of the base's changes", async () => {
    const { cwd, git, before } = await withBaseMerge(), held = { state: "chosen", value: "manual" } as const;
    for (const [spanStart, lists] of [[before, ["Merge branch 'main' into topic", "feat: after"]], [null, []]] as const) {
      const span = await readSpan(cwd, { spanStart });
      const text = composeStopReport({ level: { level: "task", ceiling: { state: "level", level: "task" }, commitInterlock: held, pushInterlock: held }, log: null, span });
      const [, ...args] = /```\n(git .*)\n```/u.exec(text)?.[1]?.split(" ") ?? [], shown = await git(...args);
      expect(shown).not.toContain("base: one");
      expect(shown).toContain("+++ b/two");
      expect(shown.match(/^ {4}\S.*$/gmu)?.map(line => line.trim()) ?? []).toEqual(lists);
    }
  });
  it("takes three more Git processes to tell the base's commits apart, whatever it merged", async () => {
    const { cwd, before, git, commit } = await withBaseMerge();
    await expect(readSpan(cwd, { spanStart: before })).resolves.toMatchObject({ calls: { length: 10 } });
    await git("switch", "main");
    for (const name of ["base: three", "base: four", "base: five"]) await commit(name);
    await git("push", "origin", "main");
    await git("switch", "topic");
    await git("merge", "--no-edit", "main");
    await expect(readSpan(cwd, { spanStart: before })).resolves.toMatchObject({ calls: { length: 10 }, range: { merged: { baseCommits: 5 } } });
  });
  it("is one range where it starts at the base it merged", async () => {
    const { cwd, base } = await withBaseMerge();
    await expect(readSpan(cwd)).resolves.toMatchObject({ range: { start: { by: "review" }, from: base, merged: null,
      commits: [{ subject: "feat: before" }, { subject: "Merge branch 'main' into topic" }, { subject: "feat: after" }] } });
  });
  it("lists what a merge brought in from anywhere but the base", async () => {
    const { cwd, commit, git, initialBase } = await published();
    await git("switch", "-c", "copy");
    await commit("feat: made in another clone", { copy: "1\n" });
    await git("switch", "topic");
    await commit("feat: made here", { here: "1\n" });
    await git("merge", "--no-edit", "copy");
    const { range } = await readSpan(cwd, { spanStart: initialBase });
    expect(range).toMatchObject({ merged: { baseCommits: 0 } });
    expect("commits" in range && range.commits.map(({ subject }) => subject).sort())
      .toEqual(["Merge branch 'copy' into topic", "feat: made here", "feat: made in another clone"]);
  });
  it("lists everything where this clone has no base to tell them by", async () => {
    const { cwd, before, git } = await withBaseMerge();
    await git("update-ref", "-d", "refs/remotes/origin/main");
    const { range } = await readSpan(cwd, { spanStart: before });
    expect(range).toMatchObject({ merged: { base: null, baseCommits: 0 } });
    expect("commits" in range && range.commits).toHaveLength(4);
  });
});
