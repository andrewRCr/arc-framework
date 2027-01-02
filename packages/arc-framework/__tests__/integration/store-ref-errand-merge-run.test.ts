/** an approved Errand's merge command on the run it is part of, in a real store and at a host that merges whatever it is sent: what lets it through, what stops it with nothing done, and what the log keeps */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CLAIM, readyMerge } from "../fixtures/autonomy-boundary.js";
import { answerTo, commit, ENTRIES, strangeEntry } from "../fixtures/autonomy-log.js";
import { approvedErrand, mergeAfterLock, printed } from "../helpers/approved-errand.js";
import { allowed, BASE, digest } from "../helpers/approved-merge.js";
import { checkReading } from "../helpers/integration-checkpoint.js";
import { GIVEN, runErrand, watchBatches, type Client, type RunErrand } from "../helpers/store/run-errand.js";
import { MERGE_ASK_MS, recordLook } from "../helpers/store/review-run.js";
import { configure, newerBuild, newerGrant, put } from "../helpers/store/shared-errand.js";
import { answerOnRun } from "../../src/lib/autonomy/answer.js";
import { askBoundary, type Boundary, type BoundaryAnswer, type BoundaryAnswered } from "../../src/lib/autonomy/boundary.js";
import { AutonomyBoundaryRequestSchema } from "../../src/lib/autonomy/boundary-request.js";
import { writeAutonomyGrant } from "../../src/lib/store/kinds/autonomy/index.js";
import type { AutonomyEntry } from "../../src/lib/store/kinds/autonomy-log/index.js";
import { createErrandMergeRun } from "../../src/scripts/integration/errand-merge-run.js";
import { settleErrandMerge } from "../../src/scripts/integration/errand-run.js";
import { ErrandMergeRequestSchema, mergeErrand, type ErrandMergeDependencies, type ErrandMergeRequest, type ErrandMergeResult } from "../../src/scripts/integration/errand-merge.js";

const [ASK, SAID, DECISION, NEXT] = ["aaaaaaa1", "aaaaaaa2", "ddddddd1", "9f8e7d6c"] as const;
const as = ["-c", "user.name=a", "-c", "user.email=a@example.com"];
const headOf = async ({ exec }: Client): Promise<string> => (await exec("git", ["rev-parse", "HEAD"])).stdout.trim();
async function commitFile(client: Client, name: string): Promise<string> {
  await writeFile(join(client.root, name), `${name}\n`);
  await client.exec("git", ["add", name]);
  await client.exec("git", [...as, "commit", "-q", "-m", `fix: write ${name}`]);
  return headOf(client);
}

/** the request that the command takes for a merge of one head */
const requestAt = (headSha: string, { pullRequest = 42, method = "merge" }: { pullRequest?: number; method?: string } = {}): ErrandMergeRequest => ErrandMergeRequestSchema.parse({ schemaVersion: 1, lane: "reviewed",
  identity: { slug: "tidy-imports", claimId: CLAIM, branch: "chore/tidy-imports", generation: `errand-v1/tidy-imports/${CLAIM}` }, mergeMethod: { method, policyFingerprint: digest("d") },
  approvedTarget: { repository: "example/project", pullRequest, baseRef: "main", headRef: "chore/tidy-imports", headSha } });
/** the same merge as a stop's request has it */
const askedFor = ({ approvedTarget: { repository, pullRequest, baseRef, headSha }, mergeMethod: { method } }: ErrandMergeRequest) => ({ repository, pullRequest, base: baseRef, head: headSha, method });

/** the host whose change request is the one named, which lifts its draft lock and merges unless a case puts something in the way */
function hostOf({ approvedTarget: { repository, pullRequest, baseRef, headSha }, mergeMethod: { method } }: ErrandMergeRequest, arranged: Parameters<typeof approvedErrand>[0] = {}) {
  const at = approvedErrand({ method, ...arranged });
  Object.assign(at.host, { repository, pullRequest, baseRef, head: headSha });
  const { resolveMergeMethod } = at.dependencies;
  return { host: at.host, dependencies: { ...at.dependencies, resolveMergeMethod: async (...asked: Parameters<typeof resolveMergeMethod>) => ({ ...await resolveMergeMethod(...asked), repository }) } as ErrandMergeDependencies };
}
interface Sent { generation?: string | null; at?: ReturnType<typeof hostOf>; closes?: string[] }
/** run the merge command once, with the run's own steps in it and around it */
async function send(errand: RunErrand, client: Client, request: ErrandMergeRequest, { generation = GIVEN, at = hostOf(request), closes = [] }: Sent = {}) {
  const run = createErrandMergeRun(errand.input(client), generation ?? undefined);
  const result = await settleErrandMerge(await mergeErrand(request, { ...at.dependencies, run, readCurrentIdentity: async () => Promise.resolve(request.identity),
    closeGeneration: async (identity) => { closes.push(identity.generation); return Promise.resolve({ outcome: "applied" as const }); } }), { cwd: client.root, exec: client.exec, store: client.store });
  return { result, host: at.host };
}
const held = (reason: string, condition: unknown = expect.any(String)) => ({ state: "operation-failed", nextAction: "stop", reason: "autonomy-refused", detail: condition, diagnostics: [{ code: `autonomy-${reason}`, message: condition }],
  continuation: { kind: "remedy", remedy: { argv: ["arc", "autonomy", "boundary", "merge"] } } });
/** run the command, see it refused with the host and both records as they were, and give what it said */
async function seeHeld(errand: RunErrand, client: Client, request: ErrandMergeRequest, reason: string, { condition, ...sent }: Sent & { condition?: unknown } = {}): Promise<ErrandMergeResult> {
  const before = await errand.stored(client), { result, host } = await send(errand, client, request, sent);
  expect(result).toMatchObject(held(reason, condition));
  expect(host).toMatchObject({ lifts: 0, merges: 0, merged: false });
  expect(await errand.stored(client)).toEqual(before);
  return result;
}

const ask = async (errand: RunErrand, client: Client, result: object | undefined, boundary: Boundary = "merge"): Promise<BoundaryAnswer> =>
  askBoundary(errand.input(client), boundary, AutonomyBoundaryRequestSchema.parse({ schemaVersion: 1, ...result === undefined ? {} : { result } }));
function told(answer: BoundaryAnswer): BoundaryAnswered {
  if (answer.outcome !== "answered") throw new Error(`The boundary gave no answer: ${JSON.stringify(answer)}`);
  return answer;
}
const say = async (errand: RunErrand, client: Client, entry: string | null | undefined, choice: string, words = "Yes.") => {
  const said = await answerOnRun(errand.input(client), { entry: entry ?? "", choice, words, changedDirection: false, surprise: null, completePass: null });
  if (said.outcome !== "answered") throw new Error(JSON.stringify(said));
  return said;
};

type Changes = Parameters<RunErrand["give"]>[1];
/** a run with one commit, whose merge its person has approved unless a case says that nobody has */
async function runToMerge({ approved = true, changes }: { approved?: boolean; changes?: Changes } = {}) {
  const errand = await runErrand(), { h: { a } } = errand, grant = await errand.give(a, changes), head = await commitFile(a, "one.txt"), request = requestAt(head);
  if (approved) await approve(errand, a, request);
  return { errand, a, grant, head, request };
}
async function approve(errand: RunErrand, client: Client, request: ErrandMergeRequest, [stop, answer]: readonly [string, string] = [ASK, SAID]): Promise<void> {
  const about = askedFor(request);
  await errand.add(client, stop, { ...ENTRIES.mergeAsk, head: about.head, request: about } as AutonomyEntry);
  await errand.add(client, answer, answerTo(stop, "approve", "Merge it."));
}

describe("the merge of a run", { timeout: MERGE_ASK_MS }, () => {
  it("is refused while a riding decision is owed, then made on the command its boundary gives once that has its answer, with one entry that says so", async () => {
    const { errand, a, head, grant, request } = await runToMerge({ approved: false });
    await errand.add(a, DECISION, { ...ENTRIES.provisional, commit: head });
    await recordLook(errand, a);
    const result = readyMerge(head), stop = told(await ask(errand, a, result));
    await say(errand, a, stop.stop?.entry, "approve", "Merge it.");
    await seeHeld(errand, a, request, "decision-owed", { condition: expect.stringContaining(DECISION) });
    await say(errand, a, DECISION, "confirm");
    const { state, next } = told(await ask(errand, a, result)), { autonomyGeneration: generation, ...sent } = next.command?.stdin as { autonomyGeneration: string };
    expect({ state, generation }).toEqual({ state: "continue", generation: grant.generation });
    const closes: string[] = [], landed = await send(errand, a, ErrandMergeRequestSchema.parse(sent), { generation, closes });
    expect(landed).toMatchObject({ result: { state: "merged", nextAction: "complete" }, host: { merges: 1 } });
    expect(closes).toEqual([request.identity.generation]);
    expect((await errand.entriesOf(a)).filter(({ type }) => type === "act")).toEqual([{ id: expect.any(String), type: "act", kind: "merge", namedBy: "arc autonomy boundary merge", target: askedFor(request), generation: grant.generation }]);
  });

  it("is not given by a reply that only reverses a decision, which leaves the run free to correct it, and its next ask leads with the correction", async () => {
    const { errand, a, head, request } = await runToMerge({ approved: false });
    await errand.add(a, DECISION, { ...ENTRIES.provisional, commit: head });
    await recordLook(errand, a);
    const stop = told(await ask(errand, a, readyMerge(head)));
    expect(stop.report).toContain("If you reverse it, your answer to the merge is recorded as `go-on`, which gives no merge.");
    expect((await say(errand, a, DECISION, "reverse", "By length.")).next).toContain(`The merge ask ${stop.stop?.entry ?? ""} takes its own answer before the correction can be committed. Record go-on there`);
    await seeHeld(errand, a, request, "stop-unanswered");
    expect((await say(errand, a, stop.stop?.entry, "go-on", "By length.")).next).toMatch(/^This answer gives no merge\. Do what the person said first/u);
    expect(await errand.standing(a)).toMatchObject({ owed: { unansweredStops: [], owedDecisions: [], reversals: [{ of: DECISION, done: [] }] } });
    await seeHeld(errand, a, request, "correction-owed");
    for (const [name, value] of [["commit", "on-task-approval"], ["push", "on-workflow"]] as const) await a.exec("git", ["config", `arc.${name}Interlock`, value]);
    expect(told(await ask(errand, a, undefined, "commit"))).toMatchObject({ state: "continue", next: { generation: GIVEN } });
    const fixed = await commitFile(a, "two.txt");
    await errand.add(a, "c0000001", { ...ENTRIES.reversalMade, reverses: DECISION });
    await recordLook(errand, a, { pass: 2 });
    await seeHeld(errand, a, requestAt(fixed), "merge-not-approved");
    const again = told(await ask(errand, a, readyMerge(fixed)));
    expect(again).toMatchObject({ state: "stop", stop: { kind: "merge" }, written: [{ kind: "merge" }] });
    expect(again.report).toMatch(/^[^\n]+\n\n\*\*Reversed\*\*\n\n- \*\*The order of groups was open\.\*\*[^\n]*The answer: By length\. Done: Ordered groups by length\.\n/u);
    await say(errand, a, again.stop?.entry, "approve");
    expect((await send(errand, a, requestAt(fixed))).result).toMatchObject({ state: "merged" });
  });

  it("is not given by a yes that came with a reversal, at the same head either, where the choice was dropped before it was committed", async () => {
    const { errand, a, head, request } = await runToMerge({ approved: false });
    await errand.add(a, DECISION, ENTRIES.provisionalHeld);
    await recordLook(errand, a);
    const stop = told(await ask(errand, a, readyMerge(head)));
    await say(errand, a, stop.stop?.entry, "approve");
    await say(errand, a, DECISION, "reverse", "Leave it out.");
    await errand.add(a, "c0000001", { ...ENTRIES.reversalMade, text: "Left the order out.", reverses: DECISION });
    // the head, the change request and the method are all as they were approved
    await seeHeld(errand, a, request, "merge-not-approved");
    const again = told(await ask(errand, a, readyMerge(head)));
    expect(again.stop?.entry).not.toBe(stop.stop?.entry);
    expect(again.report).toMatch(/^[^\n]+\n\n\*\*Reversed\*\*[\s\S]*The answer: Leave it out\. Done: Left the order out\./u);
    await say(errand, a, again.stop?.entry, "approve");
    expect((await send(errand, a, request)).result).toMatchObject({ state: "merged" });
  });

  it("only closes the Errand once it has landed, with no generation and no answer and whatever the log still owes", async () => {
    const { errand, a, request } = await runToMerge({ approved: false }), at = hostOf(request), closes: string[] = [];
    await errand.add(a, DECISION, ENTRIES.provisional);
    await errand.add(a, ASK, ENTRIES.breakOut);
    at.host.merged = true;
    const before = await errand.stored(a), { result } = await send(errand, a, request, { generation: null, at, closes });
    expect(result).toMatchObject({ state: "merged", close: { state: "closed" } });
    expect({ closes, merges: at.host.merges, lifts: at.host.lifts }).toEqual({ closes: [request.identity.generation], merges: 0, lifts: 0 });
    expect(await errand.stored(a)).toEqual(before);
  });

  it("is refused the same way once the grant has ended, and is made on its answer then with nothing written", async () => {
    const { errand, a, grant, head, request } = await runToMerge({ approved: false });
    await errand.add(a, "e0000001", { ...ENTRIES.ended, grant: grant.id });
    await errand.add(a, DECISION, { ...ENTRIES.provisional, commit: head });
    for (const generation of [null, GIVEN]) await seeHeld(errand, a, request, "decision-owed", { generation });
    await errand.add(a, "c0000001", answerTo(DECISION, "confirm"));
    await seeHeld(errand, a, request, "merge-not-approved", { generation: null });
    await approve(errand, a, request);
    await seeHeld(errand, a, request, "no-grant");
    const before = await errand.stored(a);
    expect((await send(errand, a, request, { generation: null })).result).toMatchObject({ state: "merged" });
    expect(await errand.stored(a)).toEqual(before);
  });

  it("is refused with no merge ask, and on an answer for another change request, base branch, head or method", async () => {
    const { errand, a, head, request } = await runToMerge({ approved: false }), about = askedFor(request);
    await seeHeld(errand, a, request, "merge-not-approved", { condition: expect.stringContaining(head) });
    const others = [{ pullRequest: 41 }, { base: "next" }, { head: commit("f") }, { method: "squash" }, { repository: "example/other" }];
    for (const [index, other] of others.entries()) {
      const stop = `b000000${index}`;
      await errand.add(a, stop, { ...ENTRIES.mergeAsk, request: { ...about, ...other } } as AutonomyEntry);
      await errand.add(a, `b100000${index}`, answerTo(stop, "approve"));
      await seeHeld(errand, a, request, "merge-not-approved");
    }
    await approve(errand, a, request);
    expect((await send(errand, a, request)).result).toMatchObject({ state: "merged" });
  });

  it("is not given by an answer that asks for something else first, and is asked for again at the same head", async () => {
    const { errand, a, head, request } = await runToMerge({ approved: false });
    await recordLook(errand, a);
    const stop = told(await ask(errand, a, readyMerge(head)));
    expect(stop.next).toMatchObject({ text: expect.stringContaining("record go-on, which gives no merge"), waiting: [{ answers: [{ choice: "approve" }, { choice: "go-on" }, { choice: "end" }] }] });
    await say(errand, a, stop.stop?.entry, "go-on", "Only lift the draft lock for now.");
    await seeHeld(errand, a, request, "merge-not-approved");
    const again = told(await ask(errand, a, readyMerge(head)));
    expect(again.stop?.entry).not.toBe(stop.stop?.entry);
    await say(errand, a, again.stop?.entry, "approve");
    expect((await send(errand, a, request)).result).toMatchObject({ state: "merged" });
  });

  it("is asked for again at the head that a base merge made, where the base moved after the answer", async () => {
    const { errand, a, request } = await runToMerge(), at = hostOf(request), { readFinalPlan } = at.dependencies;
    const behind: typeof readFinalPlan = async asked => ({ ...await readFinalPlan(asked), ...{ plan: { state: "reconcile", nextAction: "reconcile-base", rule: "overlapping" } } }) as Awaited<ReturnType<typeof readFinalPlan>>;
    const { result, host } = await send(errand, a, request, { at: { ...at, dependencies: { ...at.dependencies, readFinalPlan: behind } } });
    expect(result).toMatchObject({ state: "reconcile-base", continuation: { remedy: { stdin: { kind: "reconcile-base", expectedBase: BASE } } } });
    expect(host).toMatchObject({ lifts: 0, merges: 0 });
    expect((await errand.entriesOf(a)).filter(({ type }) => type === "act")).toEqual([]);
    const merged = await commitFile(a, "from-the-base.txt");
    await seeHeld(errand, a, requestAt(merged), "merge-not-approved");
    await recordLook(errand, a);
    expect(told(await ask(errand, a, readyMerge(merged)))).toMatchObject({ state: "stop", stop: { kind: "merge" }, written: [{ kind: "merge" }] });
  });
});

/** put one thing wrong, then right. what is right again can have another generation, which the retry then passes */
type Step = (errand: RunErrand, client: Client) => Promise<unknown>;
const regive = async (errand: RunErrand, client: Client): Promise<string> => { await put(client.store, errand.grant, writeAutonomyGrant(errand.grantOf({ id: "7a7a7a7a", generation: NEXT }))); return NEXT; };
const STATES: readonly (readonly [reason: string, what: string, broken: Step, repaired: Step, given: string | null])[] = [
  ["stop-unanswered", "a stop has no answer", ({ add }, client) => add(client, "50000001", ENTRIES.breakOut), ({ add }, client) => add(client, "50000002", answerTo("50000001")), GIVEN],
  ["generation-missing", "no generation came with it", async () => Promise.resolve(), async () => Promise.resolve(GIVEN), null],
  ["generation-not-in-force", "its generation is of a grant since replaced", regive, async () => Promise.resolve(NEXT), GIVEN],
  ["grant-suspended", "a setting suspends the grant", (_errand, { root }) => configure(root, { "branch.protection": "partial" }), (_errand, { root }) => configure(root), GIVEN],
  ["grant-suspended", "nobody has answered a suspension", async ({ add, grantOf }, client) => add(client, "50000001", { ...ENTRIES.suspended, grant: grantOf().id }), async ({ add, grantOf, ...errand }, client) => {
    await add(client, NEXT, { ...ENTRIES.resumed, grant: grantOf().id, answers: "50000001" });
    await put(client.store, errand.grant, writeAutonomyGrant(grantOf({ generation: NEXT })));
    return NEXT;
  }, GIVEN],
  ["grant-unreadable", "a newer build gave the grant", ({ h, grant }) => put(newerBuild(h.a), grant, newerGrant(3)), regive, GIVEN],
  ["log-unreadable", "the log holds an entry this build does not know", async ({ log, text }, client) => put(client.store, log, `${await text(client) ?? ""}\n${strangeEntry("50000001", "{\"type\":\"pause\"}")}`),
    async ({ log, text }, client) => { await put(client.store, log, (await text(client) ?? "").replace(/\n### \*\*Something else\*\*[\s\S]*$/u, "")); }, GIVEN],
  ["no-grant", "the grant has ended and its generation came all the same", async ({ add, grantOf }, client) => add(client, "50000001", { ...ENTRIES.ended, grant: grantOf().id }), regive, GIVEN],
];

describe("a merge that the person has approved", { timeout: MERGE_ASK_MS }, () => {
  it.each(STATES)("is refused as %s where %s, with nothing done, and the same one goes through once that is put right", async (reason, _what, broken, repaired, given) => {
    const { errand, a, request } = await runToMerge();
    await broken(errand, a);
    await seeHeld(errand, a, request, reason, { generation: given });
    const fresh = await repaired(errand, a), generation = typeof fresh === "string" ? fresh : GIVEN;
    expect((await send(errand, a, request, { generation })).result, reason).toMatchObject({ state: "merged" });
    expect((await errand.entriesOf(a)).filter(({ type }) => type === "act")).toMatchObject([{ kind: "merge", generation }]);
  });

  it("is refused in another clone than the grant names, and goes through in that one", async () => {
    const { errand, a, request } = await runToMerge(), { h: { b } } = errand;
    await errand.sync();
    await seeHeld(errand, b, request, "other-clone");
    expect((await send(errand, a, request)).result).toMatchObject({ state: "merged" });
  });

  it("is refused where a stop came while the host was asked, also where no grant stands whose record would show it", async () => {
    for (const ended of [false, true]) {
      const { errand, a, grant, request } = await runToMerge(), at = hostOf(request), { observeChecks } = at.dependencies;
      if (ended) await errand.add(a, "e0000001", { ...ENTRIES.ended, grant: grant.id });
      const dependencies = { ...at.dependencies, observeChecks: async (...asked: Parameters<typeof observeChecks>) => { await errand.add(a, "50000001", ENTRIES.breakOut); return observeChecks(...asked); } };
      const { result, host } = await send(errand, a, request, { generation: ended ? null : GIVEN, at: { ...at, dependencies } });
      expect(result).toMatchObject(held("stop-unanswered"));
      expect(host).toMatchObject({ lifts: 0, merges: 0 });
      expect((await errand.entriesOf(a)).some(({ type }) => type === "act")).toBe(false);
    }
  });

  it("hands the generation in force on where the host has no answer yet, and the same request goes through once it has", async () => {
    const { errand, a, request } = await runToMerge(), at = hostOf(request, { checks: () => checkReading("pending") }), { result } = await send(errand, a, request, { at });
    expect(result).toMatchObject({ state: "host-pending", nextAction: "retry" });
    const { autonomyGeneration, ...again } = printed(result).stdin as { autonomyGeneration: string };
    expect({ autonomyGeneration, again }).toEqual({ autonomyGeneration: GIVEN, again: request });
    expect((await errand.entriesOf(a)).some(({ type }) => type === "act")).toBe(false);
    expect((await send(errand, a, ErrandMergeRequestSchema.parse(again), { generation: autonomyGeneration })).result).toMatchObject({ state: "merged" });
  });

  it("names the same merge with its generation after the lock's own command, where the draft lock could not be put back", async () => {
    const { errand, a, request } = await runToMerge(), at = hostOf(request, { verdict: ({ locked }) => locked ? allowed : { ...allowed, verdict: "pending", detail: "GitHub is still computing." } });
    const dependencies = { ...at.dependencies, holdLock: async () => Promise.reject(new Error("The lock call timed out.")) };
    const { result } = await send(errand, a, request, { at: { ...at, dependencies } });
    expect(result).toMatchObject({ state: "operation-failed", reason: "lock-operation-failed" });
    expect(mergeAfterLock(printed(result).text).stdin).toEqual({ ...request, autonomyGeneration: GIVEN });
  });
});

describe("a merge of another change request than the grant names", { timeout: MERGE_ASK_MS }, () => {
  const named = (errand: RunErrand, changeRequest: number) => { const { coordinates } = errand.grantOf(); return { coordinates: { ...coordinates, publication: { ...coordinates.publication, changeRequest } } }; };
  async function otherRequest() {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a, named(errand, 41));
    const head = await commitFile(a, "one.txt"), request = requestAt(head);
    return { errand, a, head, request };
  }
  const suspended = (verb: string) => ({ type: "change", kind: "suspended", verb, coordinates: ["publication"], reason: "The grant names pull request #41 in example/project, and this merge is of #42 in example/project." });
  it("suspends the grant at the command, once, though a person approved that merge", async () => {
    const { errand, a, request } = await otherRequest();
    await approve(errand, a, request);
    const { result, host } = await send(errand, a, request);
    expect(result).toMatchObject(held("grant-suspended", expect.stringContaining("#41")));
    expect(host).toMatchObject({ lifts: 0, merges: 0 });
    expect((await errand.entriesOf(a)).at(-1)).toMatchObject(suspended("arc errand merge"));
    expect(await errand.standing(a)).toMatchObject({ state: "suspended", release: null });
    await seeHeld(errand, a, request, "grant-suspended");
  });
  it("suspends it at the boundary, which then asks what becomes of the run", async () => {
    const { errand, a, head } = await otherRequest(), stop = told(await ask(errand, a, readyMerge(head)));
    expect(stop).toMatchObject({ state: "stop", stop: { kind: "suspension" }, next: { command: null }, written: [{ type: "change", kind: "suspended" }, { type: "stop", kind: "suspension" }] });
    expect((await errand.entriesOf(a)).slice(-2)).toMatchObject([suspended("arc autonomy boundary merge"), { type: "stop", kind: "suspension" }]);
  });
  it("goes ahead where it is the one the grant names", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    await errand.give(a, named(errand, 42));
    const request = requestAt(await commitFile(a, "one.txt"));
    await approve(errand, a, request);
    expect((await send(errand, a, request)).result).toMatchObject({ state: "merged" });
  });
});

describe("the merge of an Errand that never had a grant", () => {
  it("goes ahead as it does today, with no write and nothing of a run in its result", async () => {
    const errand = await runErrand(), { h: { a } } = errand, request = requestAt(await commitFile(a, "one.txt")), wrote = watchBatches(a.store);
    const { result } = await send(errand, a, request, { generation: null, at: hostOf(request, { checks: () => checkReading("pending") }) });
    expect(printed(result).stdin).toEqual(request);
    expect((await send(errand, a, request, { generation: null })).result).toMatchObject({ state: "merged" });
    expect(wrote()).toEqual([]);
    await seeHeld(errand, a, request, "no-grant");
  });
});
