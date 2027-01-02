/** what a granted run does where its merge is not ready: it waits, corrects, halts or stops, each by the answer's own type */
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { approval, merge, reviewedPath, scenarioTimeout, type Fixture } from "../helpers/errand-review-closure-e2e.js";
import { answer, runLog, stopOf } from "../helpers/granted-errand.js";
import { askMerge, grantedMerge, mergeAsk, publishedErrand, run, type GrantedMerge } from "../helpers/granted-merge.js";
import type { MergeHold } from "../helpers/github-branch-rules.js";
import type { Continuation } from "../helpers/review-continuation-walk.js";
import { landOnBase, readResult } from "../helpers/review-closure-e2e.js";
import { MergeRequestSchema } from "../../src/lib/store/kinds/autonomy-log/index.js";

/** what the log says since the run was given, by type and kind */
const logged = async ({ log }: GrantedMerge) => (await log.entries()).slice(1);
const stalls = async (granted: GrantedMerge) => (await logged(granted)).map(entry => entry.type === "deviation" && "text" in entry ? [entry.kind, entry.text] : [entry.type]);
const brief = (printed: Continuation): Continuation => ({ ...printed, argv: [...printed.argv, "--timeout-ms", "1500", "--poll-interval-ms", "500"] });
const short = (commit: string) => commit.slice(0, 12);
/** have every call to the host fail, or work again */
const hostFile = (f: Fixture) => join(f.primary, ".git", "scenario-host", "hold.json");

describe("a merge that only waits", () => {
  it("halts at the end of a wait for checks with its command kept, logs that once, and owes no answer", async () => {
    const granted = await grantedMerge(), { f, generation } = granted;
    await f.host.reportRuns([{ status: "in_progress", conclusion: null }]);
    const waiting = await askMerge(f, f.head);
    expect(waiting).toMatchObject({ state: "merge-not-ready", reason: "checks-pending", autonomyGeneration: generation });
    expect(await stalls(granted)).toEqual([]);
    for (const times of ["the first time", "again"]) {
      const ended = await run(f, brief(waiting.continuation));
      expect(ended, times).toMatchObject({ state: "pending", nextAction: "await", continuation: { argv: waiting.continuation.argv.concat("--timeout-ms", "1500", "--poll-interval-ms", "500") } });
      expect(await stalls(granted)).toEqual([["stall", `The wait for the checks on ${short(f.head)} ended with them still running: CI.`]]);
    }
    await f.host.reportRuns([{ conclusion: "success" }]);
    expect(await run(f, waiting.continuation)).toMatchObject({ state: "settled" });
    expect(await askMerge(f, f.head)).toMatchObject({ state: "act-ready", autonomyGeneration: generation });
    expect(await stalls(granted)).toHaveLength(1);
  }, scenarioTimeout);

  it("halts in the same way where the host can't be read, from each command that reads it", async () => {
    const granted = await grantedMerge(), { f } = granted;
    await landOnBase(f, [reviewedPath]);
    const owed = await askMerge(f, f.head), { mergeMethod } = await approval(f);
    await writeFile(hostFile(f), "no answer");
    const held = await run(f, owed.continuation, { "request.mergeMethod": mergeMethod }, 1);
    expect(held, JSON.stringify(held)).toMatchObject({ mode: "base-merge", state: "blocked", continuation: { remedy: { argv: owed.continuation.argv } } });
    expect(held).not.toHaveProperty("breakOut");
    expect(await stalls(granted)).toEqual([["stall", expect.stringMatching(/^The base could not be merged in\. /u)]]);
    expect(await f.git("rev-parse", "HEAD")).toBe(f.head);
    await rm(hostFile(f));
    await f.host.hold({ pull: { mergeable_state: "unknown" } });
    expect(await run(f, owed.continuation, { "request.mergeMethod": mergeMethod })).toMatchObject({ state: "merged" });
    await f.git("push", "origin", "HEAD");
    const head = await f.git("rev-parse", "HEAD"), pending = await askMerge(f, head);
    expect(pending).toMatchObject({ state: "merge-not-ready", reason: "host-pending", continuation: { stdin: { errandAct: "merge" } } });
    expect((await logged(granted)).slice(-1)).toMatchObject([{ type: "deviation", kind: "stall", text: expect.stringContaining(pending.detail) }]);
    expect((await logged(granted)).some(({ type }) => type === "stop")).toBe(false);
  }, scenarioTimeout);
});

describe("a check that failed", () => {
  it("is the run's to put right, and the run goes on under the same grant with nothing logged by the command", async () => {
    const granted = await grantedMerge(), { f, generation } = granted;
    await f.host.reportRuns([{ conclusion: "failure" }]);
    const failed = await askMerge(f, f.head);
    expect(failed).toMatchObject({ state: "merge-not-ready", reason: "checks-failed", autonomyGeneration: generation });
    expect(failed).not.toHaveProperty("breakOut");
    await f.host.reportRuns([{ conclusion: "success", run_attempt: 2 }]);
    expect(await run(f, failed.continuation)).toMatchObject({ state: "act-ready", autonomyGeneration: generation });
    expect(await logged(granted)).toEqual([]);
  }, scenarioTimeout);
});

const THREAD = "https://github.com/owner/repo/pull/42#discussion_r1";
describe("a merge held by what the grant does not cover", () => {
  it.each<[what: string, hold: MergeHold, reason: string, recommended: string]>([
    ["a draft that no lock explains", { pull: { mergeable_state: "blocked", draft: true } }, "pull-request-draft", "Mark the pull request ready for review"],
    ["an open review thread", { pull: { mergeable_state: "blocked" }, threads: { urls: [THREAD] } }, "host-rules-unmet", "Resolve the open review threads"],
    ["a missing approval", { pull: { mergeable_state: "blocked" }, reviewRequired: true }, "host-rules-unmet", "Get the approving review that the branch asks for"],
    ["a refusal of the host's own", { pull: { mergeable: false, mergeable_state: "dirty" } }, "host-refused", "Clear what the host refuses it for"],
  ])("stops the run once for %s, and goes on after the answer", async (_what, hold, reason, recommended) => {
    const granted = await grantedMerge(), { f, generation, log } = granted;
    await f.host.hold(hold);
    const held = await askMerge(f, f.head), { entry, ask } = stopOf(held);
    expect(held).toMatchObject({ state: "merge-not-ready", reason });
    for (const said of ["**What stopped the run:**", `**Recommended:** ${recommended}`]) expect(ask).toContain(said);
    expect(await askMerge(f, f.head)).not.toHaveProperty("breakOut");
    expect((await log.stops()).map(({ id }) => id)).toEqual([entry]);
    await answer(f, entry, "go-on");
    await f.host.hold({});
    expect(await run(f, held.continuation)).toMatchObject({ state: "act-ready", autonomyGeneration: generation });
  }, scenarioTimeout);
});

/** log the merge ask of a run with a person's yes to it */
async function approveMerge({ f, log }: GrantedMerge, { approvedTarget: { repository, pullRequest, headSha: head }, mergeMethod: { method } }: Awaited<ReturnType<typeof approval>>): Promise<void> {
  const request = MergeRequestSchema.parse({ repository, pullRequest, base: "main", head, method });
  const entry = await log.add({ type: "stop", kind: "merge", boundary: "merge", reason: "The merge waits for a person's approval.", level: "merge-ready", head: request.head, imposedBy: "arc", decision: false, request });
  await answer(f, entry, "approve");
}

it("gives an approved merge that did not land the same steps", async () => {
  const granted = await grantedMerge(), { f, generation, log } = granted, approved = { ...await approval(f), autonomyGeneration: generation };
  await approveMerge(granted, approved);
  await f.host.reportRuns([{ status: "in_progress", conclusion: null }]);
  const waiting = readResult(await merge(f, approved), 0);
  expect(waiting).toMatchObject({ state: "awaiting-checks", continuation: { remedy: { stdin: approved } } });
  expect((await stalls(granted)).slice(2)).toEqual([["stall", expect.stringContaining("The approved merge waits for its checks.")]]);
  await f.host.reportRuns([{ conclusion: "success" }]);
  const refused = readResult(await merge(f, approved, true), 0), { entry, ask } = stopOf(refused);
  expect(refused).toMatchObject({ state: "host-refused", continuation: { remedy: { stdin: approved } } });
  expect(ask).toContain("The approved merge was refused.");
  expect((await log.stops()).slice(1).map(({ id }) => id)).toEqual([entry]);
  // while that waits the merge is refused again, and the refusal is no stop of its own
  expect(readResult(await merge(f, approved), 1)).toMatchObject({ state: "operation-failed", reason: "autonomy-refused" });
  expect(await log.stops()).toHaveLength(2);
  await answer(f, entry, "go-on");
  await landOnBase(f, [reviewedPath]);
  const moved = readResult(await merge(f, approved), 0);
  expect(moved).toMatchObject({ state: "reconcile-base", continuation: { remedy: { stdin: { kind: "reconcile-base", autonomyGeneration: expect.any(String) } } } });
}, scenarioTimeout);

it("stops the run where what was reviewed still can't be compared once the remedy was tried", async () => {
  const granted = await grantedMerge(), { f, log } = granted, kept = join(f.primary, ".git", "reviewed.bundle");
  await f.git("bundle", "create", kept, f.branch);
  // the branch is rewritten and the reviewed commit is gone from this clone
  await f.git("commit", "--amend", "-m", "Keep a separate contribution, reworded");
  await f.git("push", "--force", "origin", "HEAD");
  await f.git("reflog", "expire", "--expire=now", "--all");
  await f.git("gc", "-q", "--prune=now");
  const head = await f.git("rev-parse", "HEAD"), first = await askMerge(f, head);
  expect(first, JSON.stringify(first)).toMatchObject({ state: "closure-open", closure: { comparison: { kind: "could-not-run", reason: "git-failure" } } });
  expect(first).not.toHaveProperty("breakOut");
  expect(await stalls(granted)).toEqual([["signal", expect.stringMatching(/\(git-failure\)\. .* Next: Restore access to the reviewed commits/u)]]);
  const again = await askMerge(f, head), { entry, ask } = stopOf(again);
  expect(ask).toContain("after its remedy was tried");
  expect((await log.stops()).map(({ id }) => id)).toEqual([entry]);
  await f.git("fetch", "-q", kept, f.branch);
  await answer(f, entry, "go-on");
  expect(await askMerge(f, head)).toMatchObject({ state: "act-ready" });
}, scenarioTimeout);

it("logs none of it with no grant", async () => {
  const f = await publishedErrand(), log = runLog(f);
  await f.host.reportRuns([{ status: "in_progress", conclusion: null }]);
  const waiting = await askMerge(f, f.head);
  expect(await run(f, brief(waiting.continuation))).toMatchObject({ state: "pending" });
  await f.host.reportRuns([{ conclusion: "success" }]);
  await f.host.hold({ pull: { mergeable_state: "blocked", draft: true } });
  const held = await askMerge(f, f.head);
  expect(held).toMatchObject({ reason: "pull-request-draft", continuation: { stdin: mergeAsk(f.head) } });
  for (const result of [waiting, held]) for (const member of ["autonomyGeneration", "breakOut"]) expect(JSON.stringify(result)).not.toContain(member);
  expect(await log.read()).toBeNull();
}, scenarioTimeout);
