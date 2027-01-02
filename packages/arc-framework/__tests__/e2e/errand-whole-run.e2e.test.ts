/** one granted Errand from its raise to its closed merge, through the built CLI and with a scripted host: each session runs what the result before it names, and the log holds every stop and act of the run, in order and once */
import { readFile, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import type { AutonomyBoundaryResult } from "../../src/lib/autonomy/boundary-result.js";
import type { AutonomySetResult } from "../../src/lib/autonomy/set-result.js";
import type { AutonomyAnswerResult, AutonomyNoteResult, AutonomyShowResult } from "../../src/lib/autonomy/log-result.js";
import { followedRun, type EntryWritten, type FollowedSession } from "../helpers/followed-run.js";
import { after, runReads } from "../helpers/granted-errand.js";
import type { Printed } from "../helpers/landing-driver.js";
import { errandPath, errandPull, errandRepository, errandSlug, fullErrand, type ErrandFixture } from "../helpers/landing-errand.js";
import { follow } from "../helpers/landing-reads.js";

// each run took 10 to 31 s on Linux machines; hosted Windows runs landings like these about six times slower
const testTimeout = 240_000;
// a commit or push that a setting holds would stop the run before its merge
const interlocks = { commit: "on-workflow", push: "on-workflow" };
type Answered = Extract<AutonomyBoundaryResult, { outcome: "answered" }>;
type Waiting = Answered["continuation"]["waiting"];

/** raise the Errand to a run, and confirm the text that the raise shows */
async function raise(s: FollowedSession): Promise<void> {
  const shown = await s.arc(["arc", "autonomy", "set", "merge-ready", "--json"], undefined, 1) as AutonomySetResult;
  expect(shown.outcome).toBe("confirmation-required");
  const confirm = /run: (arc autonomy set \S+ --confirm \S+ --json)/u.exec(shown.recommendedPromptText)?.[1] ?? "";
  expect(await s.arc(confirm.split(" "))).toMatchObject({ outcome: "applied" });
}

/** ask a boundary, with the result that review printed where the act is not a commit */
async function ask(s: FollowedSession, boundary: "commit" | "publish" | "merge", result?: Printed): Promise<Answered> {
  const asked = await s.arc(["arc", "autonomy", "boundary", boundary, ...result === undefined ? [] : ["-"], "--json"],
    result === undefined ? undefined : { schemaVersion: 1, result }) as AutonomyBoundaryResult;
  expect(asked).toMatchObject({ outcome: "answered", boundary });
  return asked as Answered;
}

/** the command and input of an act that a boundary released */
function released(answered: Answered): { command: string[]; stdin: unknown } {
  expect(answered).toMatchObject({ state: "continue", stop: null, report: "" });
  const { command, stdin } = answered.continuation as { command: string[]; stdin?: unknown };
  return { command, stdin };
}

/** commit what is in the checkout, by the command the commit boundary gives */
async function commit(f: ErrandFixture, s: FollowedSession, message: string): Promise<void> {
  const { command } = released(await ask(s, "commit"));
  await f.git("add", "-A");
  await s.git([...command, "-m", message]);
}

/** give the person's words for each of these that waits, with the command printed for the choice */
async function reply(s: FollowedSession, waiting: Waiting, choices: readonly string[], words: string): Promise<void> {
  expect(waiting).toHaveLength(choices.length);
  for (const [index, choice] of choices.entries()) {
    const answer = waiting[index]?.answers.find(offered => offered.choice === choice);
    expect(await s.arc([...answer?.command ?? [], "--json"], words) as AutonomyAnswerResult).toMatchObject({ outcome: "answered" });
  }
}

/** open the change request with the command the boundary released, and the push that it asks for first. then take the step that the opening prints, which gives the merge */
async function publish(f: ErrandFixture, s: FollowedSession, answered: Answered): Promise<Printed> {
  const files: Record<string, string> = { "<title-file>": join(f.cwd, ".git", "title.txt"), "<body-file>": join(f.cwd, ".git", "body.txt") };
  const { command, stdin } = released(answered), asked = [...command.map(word => files[word] ?? word), "--json"];
  const owed = await s.arc(asked, stdin) as Printed & { retry: { argv: string[]; stdin: unknown } };
  expect(owed).toMatchObject({ state: "push-required" });
  await s.git(owed.continuation?.argv ?? []);
  const opened = await s.arc([...owed.retry.argv, "--json"], owed.retry.stdin) as Printed;
  expect(opened).toMatchObject({ state: "open" });
  return await s.d.next(opened) ?? {};
}

/** what review printed for the merge, with the method that its own command gives */
async function withMethod(s: FollowedSession, ready: Printed): Promise<Printed> {
  expect(ready).toMatchObject({ state: "act-ready", verdict: "allowed" });
  const { method, policyFingerprint } = await s.arc(["arc", "review", "merge-method", "resolve", "--base", "main"]) as Record<string, string>;
  const { continuation } = ready;
  return { ...ready, continuation: { ...continuation, stdin: { ...continuation?.stdin as object, mergeMethod: { method, policyFingerprint } } } } as Printed;
}

/** merge with the command the boundary released */
async function merge(s: FollowedSession, answered: Answered): Promise<void> {
  const { command, stdin } = released(answered);
  expect(await s.arc(command, stdin)).toMatchObject({ state: "merged", close: { state: "closed" }, nextAction: "complete" });
}

/** an entry in a few words: the command that wrote it, what it is, and what it says computed it */
function inWords({ by, entry }: EntryWritten): string {
  const said = () => {
    switch (entry.type) {
      case "change": return `${entry.kind}, by ${entry.verb}`;
      case "act": return `${entry.kind}, named by ${entry.namedBy}`;
      case "stop": return `${entry.kind}, imposed by ${entry.imposedBy}`;
      case "answer": return entry.choice;
      case "deviation": return entry.kind;
      case "close": return "landed" in entry ? "landed" : "without a merge";
    }
  };
  return `${by} > ${entry.type} ${said()}`;
}

/** hold the run's end: each act went by the grant as it stood, the grant and the log are over, and the host was asked once for each of its acts */
async function expectEnded(f: ErrandFixture, run: Awaited<ReturnType<typeof followedRun>>, { head, commits, launches }: { head: string; commits: string[]; launches: string[] }): Promise<void> {
  const entries = await run.log.entries(), acts = entries.filter(entry => entry.type === "act");
  const targets = (kind: string) => acts.filter(act => act.kind === kind).map(({ target }) => target);
  let generation = "";
  for (const entry of entries) {
    if (entry.type === "change" && ["given", "resumed"].includes(entry.kind)) generation = entry.id;
    if (entry.type === "act") expect(entry, entry.kind).toMatchObject({ generation });
  }
  expect(targets("commit")).toEqual(commits.map(parent => ({ parent })));
  expect(targets("review")).toEqual(launches.map(launch => ({ launch })));
  expect(targets("publish")).toEqual([{ repository: errandRepository, base: "main", head }]);
  expect(targets("merge")).toEqual([{ repository: errandRepository, pullRequest: errandPull, base: "main", head, method: "merge" }]);

  const shown = await f.session().cli(["autonomy", "show", errandSlug, "--json"]);
  expect(JSON.parse(shown.stdout) as AutonomyShowResult).toMatchObject({ workItem: { finished: true }, grant: { state: "none", because: "ended" }, log: { waiting: [] } });
  expect(await run.hostActs()).toEqual({ opened: 1, merged: 1 });
  expect(await f.host.merges()).toHaveLength(1);
  expect(await f.mergedHead()).toBe(head);
}

/** the head, the parent of each commit since the base and the reads launched, as Git and review have them before the merge */
async function madeSoFar(f: ErrandFixture) {
  return { head: await f.head(), commits: (await f.git("log", "--reverse", "--format=%P", "origin/main..HEAD")).split("\n"), launches: (await f.launches()).map(({ id }) => id) };
}

it("carries a clean run from its raise to its closed merge with one stop, the merge ask", async () => {
  const f = await fullErrand({ interlocks }), run = await followedRun(f), s = run.session();
  await raise(s);
  await commit(f, s, "fix: land the fix");
  expect(await follow(s.d, await s.d.lane(), { values: runReads(s.d, ["clean"]) })).toMatchObject({ state: "advisory-complete" });
  const opened = await publish(f, s, await ask(s, "publish", await s.d.act("push", after(1))));
  const ready = await withMethod(s, opened), asked = await ask(s, "merge", ready), made = await madeSoFar(f);
  expect(asked).toMatchObject({ state: "stop", stop: { kind: "merge" } });
  expect(await run.hostActs()).toEqual({ opened: 1, merged: 0 });
  await reply(s, asked.continuation.waiting, ["approve"], "Merge it.");
  await merge(s, await ask(s, "merge", ready));

  expect((await run.written()).map(inWords)).toEqual([
    "arc autonomy set > change given, by arc autonomy set",
    "arc autonomy boundary commit > act commit, named by arc autonomy boundary commit",
    "arc review local prepare > act review, named by arc review resolve",
    "arc review change-request open > act publish, named by arc review resolve",
    "arc autonomy boundary merge > stop merge, imposed by arc",
    "arc autonomy answer > answer approve",
    "arc errand merge > act merge, named by arc autonomy boundary merge",
    "arc errand merge > change ended, by arc errand merge",
    "arc errand merge > close landed",
  ]);
  await expectEnded(f, run, made);
  expect(run.steps.map(({ command, origin }) => `${origin}: ${command}`)).toEqual([
    "composed: arc autonomy set", "worded: arc autonomy set",
    "composed: arc autonomy boundary commit", "printed: git commit",
    "composed: arc review resolve", "worded: arc review changeset resolve", "printed: arc review local prepare", "printed: arc review local attest", "printed: arc review reduce",
    "composed: arc review resolve", "worded: arc autonomy boundary publish",
    "printed: arc review change-request open", "printed: git push", "printed: arc review change-request open",
    "printed: arc review resolve", "worded: arc review merge-method resolve", "worded: arc autonomy boundary merge",
    "printed: arc autonomy answer", "worded: arc autonomy boundary merge", "printed: arc errand merge",
  ]);
  expect(s.passedOver()).toEqual([]);
}, testTimeout);

it("carries a run through findings, a suspension and a compaction to its closed merge, and asks for what it decided on the way with the merge", async () => {
  const f = await fullErrand({ interlocks, installed: true }), run = await followedRun(f), s = run.session();
  await raise(s);
  await commit(f, s, "fix: land the fix");
  const note = async (request: object) => s.arc(["arc", "autonomy", "note", "-", "--json"], { schemaVersion: 1, ...request }) as Promise<Extract<AutonomyNoteResult, { outcome: "noted" }>>;
  const read = await follow(s.d, await s.d.lane(), { values: runReads(s.d, ["findings", "clean"]), before: async result => {
    if (result.state === "awaiting-approval") {
      const asked = await note({ kind: "ask", stop: "gate", reason: "One finding waits for an answer.", imposedBy: "arc", decision: true, releasesFixes: true });
      await reply(s, asked.continuation?.waiting ?? [], ["approve"], "Fix it.");
    }
    if (result.state === "ready-to-fix") {
      await writeFile(join(f.cwd, errandPath), "export const landed = false;\n");
      await commit(f, s, (result.payload as { commitMessage: string }).commitMessage);
      await note({ kind: "provisional", text: "The default has no comment.", undecided: "Whether the default says why.", chosen: "It says nothing.", setAside: "One line of comment.", commit: await f.head() });
    }
    return undefined;
  } });
  expect(read).toMatchObject({ state: "advisory-complete" });

  const push = await s.d.act("push", after(2)), settings = join(f.cwd, ".arc", "system", "arc-config.yml"), held = await readFile(settings, "utf8");
  await writeFile(settings, `${held}autonomy.ceiling: task\n`);
  const suspended = await ask(s, "publish", push);
  expect(suspended).toMatchObject({ state: "stop", stop: { kind: "suspension" } });
  expect(await run.hostActs()).toEqual({ opened: 0, merged: 0 });
  await writeFile(settings, held);
  // the decision waits as well, and may until the merge
  await reply(s, suspended.continuation.waiting.slice(0, 1), ["resume"], "The ceiling is back. Go on.");
  expect(await publish(f, s, await ask(s, "publish", push))).toMatchObject({ state: "act-ready", errandAct: "merge" });

  const next = await run.compacted(), page = (await next.d.cli(["recover", "audit"])).stdout;
  expect(page).toContain("recover-audit: ready");
  const named = [...page.matchAll(/^\d+\. (.+?)(?:: only the section .*)?$/gmu)].map(([, path = ""]) => path);
  expect(named.some(path => path.endsWith("run-errand.md")), page).toBe(true);
  for (const path of named) expect((await stat(resolve(f.cwd, path))).size, path).toBeGreaterThan(0);
  const shown = (await next.d.cli(["autonomy", "show"])).stdout;
  // no result gives a session that recovered the number of its reads, so it counts them in the log it is shown
  const ready = await withMethod(next, await next.d.act("merge", after(shown.match(/^\*\*Act: review\*\*/gmu)?.length ?? 0)));
  const asked = await ask(next, "merge", ready), made = await madeSoFar(f);
  expect(asked).toMatchObject({ state: "stop", stop: { kind: "merge" } });
  expect(asked.report).toContain("The default has no comment.");
  await reply(next, asked.continuation.waiting, ["approve", "confirm"], "Merge it, and the default stays as it is.");
  await merge(next, await ask(next, "merge", ready));

  expect((await run.written()).map(inWords)).toEqual([
    "arc autonomy set > change given, by arc autonomy set",
    "arc autonomy boundary commit > act commit, named by arc autonomy boundary commit",
    "arc review local prepare > act review, named by arc review resolve",
    "arc autonomy note > stop gate, imposed by arc",
    "arc autonomy answer > answer approve",
    "arc autonomy boundary commit > act commit, named by arc autonomy boundary commit",
    "arc autonomy note > deviation provisional",
    "arc review local prepare > act review, named by arc review resolve",
    "arc autonomy boundary publish > change suspended, by arc autonomy boundary publish",
    "arc autonomy boundary publish > stop suspension, imposed by setting",
    "arc autonomy answer > answer resume",
    "arc autonomy answer > change resumed, by arc autonomy answer",
    "arc review change-request open > act publish, named by arc review resolve",
    "arc autonomy boundary merge > stop merge, imposed by arc",
    "arc autonomy answer > answer approve",
    "arc autonomy answer > answer confirm",
    "arc errand merge > act merge, named by arc autonomy boundary merge",
    "arc errand merge > change ended, by arc errand merge",
    "arc errand merge > close landed",
  ]);
  await expectEnded(f, run, made);
  expect(run.composed()).toEqual([
    "arc autonomy set", "arc autonomy boundary commit", "arc review resolve", "arc autonomy note", "arc autonomy boundary commit", "arc autonomy note",
    "arc review resolve",
    // the session after the compaction
    "arc review resolve",
  ]);
  expect(next.passedOver()).toEqual([]);
}, testTimeout);
