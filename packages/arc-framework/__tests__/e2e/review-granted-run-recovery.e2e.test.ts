/** a granted run's reviews after an interruption: nothing is launched or spent twice, and the run comes along to another clone */
import { describe, expect, it } from "vitest";
import { after, grantedErrand, handOver, resumeRun, runLog, runReads, takeToAnotherClone } from "../helpers/granted-errand.js";
import { commitsErrandFix, errandStandardReview } from "../helpers/landing-errand.js";
import { follow } from "../helpers/landing-reads.js";
import { hostedCheckout, interruptedExit, requestResult } from "../helpers/hosted-admission-e2e.js";

// the cases took 10 to 40 s on a Linux machine; hosted Windows runs landings like these about six times slower
const testTimeout = 240_000;
const PREPARE = ["review", "local", "prepare", "-"], RESPOND = ["review", "respond", "-"], REQUEST = ["review", "hosted", "request", "-"];

describe("a look at the last allowed pass", () => {
  it("is logged again where its interrupted read is prepared again, and counts once", async () => {
    const { f, d, log, generation } = await grantedErrand({ ceiling: 1 }), values = runReads(d, []), lane = await d.lane();
    const { launch, ...request } = { ...lane.continuation?.stdin as object, ...await values(lane) } as Record<string, unknown>;
    const prepared = await d.enter(PREPARE, { ...request, launch }), [stored] = await f.launches(), id = stored?.id;
    // the session was lost after the launch, and another takes up the same read by its launch
    const next = f.session(), again = await next.enter(PREPARE, { ...request, launchId: id });
    expect(again.payload).toMatchObject({ operationId: (prepared.payload as { operationId: string }).operationId });
    expect(await follow(next, again, { values: runReads(next, ["clean"]) })).toMatchObject({ state: "advisory-complete" });
    expect((await f.launches()).map(launched => launched.id)).toEqual([id]);
    expect(await log.reviews()).toEqual([{ launch: id, generation }, { launch: id, generation }]);
    expect(await next.act("push", after(1))).toMatchObject({ state: "act-ready" });
    expect(await next.lane(after(1), {}, null)).toMatchObject({ passBudget: { completePasses: 1, ceiling: 1 } });
  }, testTimeout);

  it("is logged again where its read was made and is prepared again before it was counted", async () => {
    const { f, d, log, generation } = await grantedErrand({ ceiling: 1 }), values = runReads(d, ["clean"]), lane = await d.lane();
    const { launch, ...request } = { ...lane.continuation?.stdin as object, ...await values(lane) } as Record<string, unknown>;
    const prepared = await d.enter(PREPARE, { ...request, launch }), [stored] = await f.launches(), id = stored?.id;
    expect(await d.next(prepared, await values(prepared))).toMatchObject({ state: "attested-current" });
    const next = f.session(), again = await next.enter(PREPARE, { ...request, launchId: id });
    expect(again).toMatchObject({ state: "review-complete", nextAction: "reduce" });
    expect(await log.reviews()).toEqual([{ launch: id, generation }, { launch: id, generation }]);
    // the same read is found where no launch is named
    expect(await next.enter(PREPARE, request)).toMatchObject({ state: "review-complete", nextAction: "reduce" });
    expect(await log.reviews()).toHaveLength(3);
    expect(await follow(next, again, { values: runReads(next, []) })).toMatchObject({ state: "advisory-complete" });
    expect(await next.lane(after(1), {}, null)).toMatchObject({ passBudget: { completePasses: 1, ceiling: 1 } });
  }, testTimeout);

  it.each(["reservation", "pending"] as const)("is requested once of a pull request's reviewer where the %s write was interrupted", async stage => {
    const fixture = await hostedCheckout(undefined, 1), cli = (args: string[]) => fixture.run(args), generation = await handOver({ cli });
    const log = runLog({ cwd: fixture.cwd, owner: fixture.workItem }), launch = await fixture.launchInput();
    expect((await fixture.request({ launch, autonomyGeneration: generation }, stage)).exitCode).toBe(interruptedExit);
    const [saved] = await fixture.launches(), id = saved?.value.id;
    const entry = { launch: id, generation };
    // the launch was stored before the command was interrupted, and its entry with it
    expect(await fixture.dispatches()).toBe("");
    expect(await log.reviews()).toEqual([entry]);
    requestResult(await fixture.request({ launchId: id, autonomyGeneration: generation }));
    expect(await log.reviews()).toEqual([entry, entry]);
    // found once more, as it stands, with no second request
    requestResult(await fixture.request({ launchId: id, autonomyGeneration: generation }));
    expect(await fixture.dispatches()).toBe("request");
    expect(await fixture.launches()).toHaveLength(1);
    expect(await log.reviews()).toEqual([entry, entry, entry]);
    expect(await log.stops()).toEqual([]);
  }, testTimeout);
});

it("makes no new launch at a head where review won't resume a hosted one, and stops once the session says so", async () => {
  const fixture = await hostedCheckout(), cli = (args: string[], stdin?: unknown) => stdin === undefined ? fixture.run(args) : fixture.review(args, stdin);
  const generation = await handOver({ cli }), log = runLog({ cwd: fixture.cwd, owner: fixture.workItem });
  await fixture.deliverReceipt({ ambiguousRequest: true });
  const request = { launch: await fixture.launchInput(), autonomyGeneration: generation };
  expect(JSON.parse((await fixture.request(request)).stdout)).toMatchObject({ state: "ambiguous-delivery", nextAction: "stop", autonomyGeneration: generation });
  const [saved] = await fixture.launches();
  for (const again of [{ launchId: saved?.value.id, autonomyGeneration: generation }, request]) await fixture.request(again);
  expect(await fixture.launches()).toEqual([saved]);
  expect(await fixture.dispatches()).toBe("request");

  const stop = await log.add({ type: "stop", kind: "break-out", boundary: null, reason: "Review won't resume the request.", level: "merge-ready", head: fixture.headSha,
    imposedBy: "person", decision: true, recommendation: "Ask the reviewer by hand." });
  expect(JSON.parse((await fixture.request({ launchId: saved?.value.id, autonomyGeneration: generation })).stdout))
    .toMatchObject({ diagnostics: [{ code: "autonomy-stop-unanswered", message: expect.stringContaining(stop) }] });
  expect(await fixture.launches()).toEqual([saved]);
}, testTimeout);

it("repeats an approved response after a resume has changed the generation", async () => {
  const { f, d, log, generation } = await grantedErrand({ ceiling: 3 }), values = runReads(d, ["findings"]);
  let approval: Record<string, unknown> = {};
  /** the approved reply under a generation, which the session has also left inside the policy request it holds */
  const under = (given: string) => setAt(setAt(approval, ["autonomyGeneration"], given), ["reply", "policyRequest", "autonomyGeneration"], given);
  const first = await follow(d, await d.lane(), { values, before: async result => {
    if (result.state === "ready-to-fix") return "stop";
    if (result.state === "awaiting-approval") {
      const { stdin } = result.continuation ?? {}, supplied = await values(result);
      approval = Object.entries(supplied).reduce<Record<string, unknown>>((request, [path, value]) => setAt(request, path.split("."), value), stdin as Record<string, unknown>);
      expect(approval).toMatchObject({ autonomyGeneration: generation });
      expect(approval).toHaveProperty("reply.policyRequest");
      return d.enter(RESPOND, under(generation));
    }
    return undefined;
  } });
  expect(first).toMatchObject({ state: "ready-to-fix", autonomyGeneration: generation });

  await log.add({ type: "change", kind: "suspended", grant: await grantId(log), verb: "arc autonomy set", reason: "The base branch changed.", coordinates: ["publication"] });
  const resumed = await resumeRun(d);
  expect(resumed).not.toBe(generation);
  const next = f.session(), again = await next.enter(RESPOND, under(resumed));
  for (const repeated of [again, await next.enter(RESPOND, under(generation))]) {
    expect(repeated).toMatchObject({ state: "ready-to-fix", autonomyGeneration: resumed });
    expect(repeated.payload).toEqual(first.payload);
  }
  // the repeated response goes on to the fix's read under the new generation
  expect(await follow(d, again, { values: runReads(d, ["clean"]), before: commitsErrandFix(f, d) })).toMatchObject({ state: "advisory-complete" });
  expect((await log.reviews()).map(entry => entry.generation)).toEqual([generation, resumed]);
}, testTimeout);

function setAt(request: Record<string, unknown>, [name = "", ...rest]: readonly string[], value: unknown): Record<string, unknown> {
  if (value === undefined) return request;
  return { ...request, [name]: rest.length === 0 ? value : setAt((request[name] ?? {}) as Record<string, unknown>, rest, value) };
}

async function grantId(log: ReturnType<typeof runLog>): Promise<string> {
  const given = (await log.entries()).find(entry => entry.type === "change" && entry.kind === "given");
  if (given?.type !== "change") throw new Error("The log holds no grant");
  return given.grant;
}

describe("a run left with a review pending, and resumed in another clone", () => {
  it("goes on there with the same local launch, under the generation it has there", async () => {
    const { f, d, generation } = await grantedErrand({ ceiling: 1 }), lane = await d.lane();
    const { launch, ...request } = { ...lane.continuation?.stdin as object, ...await runReads(d, [])(lane) } as Record<string, unknown>;
    expect(await d.enter(PREPARE, { ...request, launch })).toMatchObject({ state: "ready" });
    const [stored] = await f.launches(), id = stored?.id, there = await takeToAnotherClone(f, d), log = runLog({ cwd: there.cwd, owner: f.owner });
    const found = await there.lane(), moved = found.autonomyGeneration as string;
    expect(found).toMatchObject({ state: "closure-open", closure: { blockers: [{ kind: "code-read-pending", launchId: id }] } });
    expect(moved).not.toBe(generation);

    // the generation the first clone was given is no longer in force
    expect(await there.enter(PREPARE, { ...request, launchId: id }, null)).toMatchObject({ diagnostics: [{ code: "autonomy-generation-not-in-force" }] });
    const resumed = await there.enter(PREPARE, { ...request, launchId: id, autonomyGeneration: moved });
    expect(await follow(there, resumed, { values: runReads(there, ["clean"]) })).toMatchObject({ state: "advisory-complete", autonomyGeneration: moved });
    expect(await log.reviews()).toEqual([{ launch: id, generation }, { launch: id, generation: moved }]);
    expect(await there.lane(after(1), {}, null)).toMatchObject({ passBudget: { completePasses: 1, ceiling: 1 } });
  }, testTimeout);

  it("goes on there with the same hosted launch, under the generation it has there", async () => {
    const { f, d, generation } = await grantedErrand({ sources: ["codex-pr"], ceiling: 1, interlocks: { commit: "manual", push: "on-workflow" } });
    await follow(d, await d.act("push"), { values: runReads(d, []), before: async result => result.state === "requested" ? "stop" : undefined });
    const [stored] = await f.launches(), id = stored?.id, there = await takeToAnotherClone(f, d), log = runLog({ cwd: there.cwd, owner: f.owner });
    const found = await there.lane(undefined, {}, null, 42), moved = found.autonomyGeneration as string;
    expect(found).toMatchObject({ state: "closure-open", closure: { blockers: [{ kind: "code-read-pending", launchId: id }] } });
    const head = await f.git("rev-parse", f.branch), target = { repository: "owner/repo", pullRequest: 42, headSha: head };
    const request = { schemaVersion: 1, target, provider: "codex-pr", coverage: "complete", vehicle: { kind: "errand", standardReview: errandStandardReview }, launchId: id };
    expect(await there.enter(REQUEST, { ...request, autonomyGeneration: generation }, null)).toMatchObject({ diagnostics: [{ code: "autonomy-generation-not-in-force" }] });
    const resumed = await there.enter(REQUEST, { ...request, autonomyGeneration: moved });
    expect(resumed).toMatchObject({ state: "requested", handle: { admission: { logicalPass: 1 } }, autonomyGeneration: moved });
    await f.reviewer.deliver(head);
    expect(await follow(there, resumed, { values: runReads(there, []) })).toMatchObject({ state: "clean", autonomyGeneration: moved });
    expect(await log.reviews()).toEqual([{ launch: id, generation }, { launch: id, generation: moved }]);
    expect(await there.lane(after(1), {}, null, 42)).toMatchObject({ passBudget: { completePasses: 1, ceiling: 1 } });
  }, testTimeout);
});
