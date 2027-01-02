/** a granted run gets every look its review owes with no ask, stops where a look needs a person, and then makes the pass they chose */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ENTRIES } from "../fixtures/autonomy-log.js";
import { after, answer, grantedErrand, handOver, runLog, runReads, stopOf } from "../helpers/granted-errand.js";
import type { Printed } from "../helpers/landing-driver.js";
import { commitsErrandFix, errandPath, fullErrand, type ErrandFixture, type ErrandSession, type LaneProgress } from "../helpers/landing-errand.js";
import { follow } from "../helpers/landing-reads.js";

// the cases took 5 to 30 s on a Linux machine; hosted Windows runs landings like these about six times slower
const testTimeout = 240_000;
const PREPARE = ["review", "local", "prepare", "-"], PREPARE_ARGV = ["arc", ...PREPARE];

const launchIds = async (f: ErrandFixture) => (await f.launches()).map(({ id }) => id);
const codeReads = async (f: ErrandFixture) => (await f.launches()).flatMap(({ codeRead }) => codeRead === undefined ? [] : [codeRead]);
/** a request as the session sends it: the printed one with the values it asks for */
const filled = async (step: Printed, values: (result: Printed) => Promise<Record<string, unknown>>) =>
  ({ ...step.continuation?.stdin as Record<string, unknown>, ...await values(step) });

async function commitMore(f: ErrandFixture, d: ErrandSession, line: string): Promise<string> {
  await writeFile(join(f.cwd, errandPath), `export const landed = true;\n${line}\n`);
  await f.git("add", errandPath);
  return d.commit("fix: add the follow-up");
}

// the change is published in the run, which a push setting that nobody chose holds
const PUSH_RELEASED = { commit: "manual", push: "on-workflow" };
describe("the first review of a run", () => {
  it.each(["released", "held"] as const)("is launched with no ask after a %s commit, and logged by the launch it stored", async how => {
    const f = await fullErrand(), d = f.session(), generation = await handOver(d), log = runLog(f), parent = await f.head();
    const stop = how === "held" ? await log.add({ ...ENTRIES.progress, head: parent }) : undefined;
    const values = runReads(d, ["clean"]);
    if (stop === undefined) await log.add({ ...ENTRIES.commit, target: { parent }, generation });
    await d.approveChange("fix: land the fix");
    const lane = await d.lane(), request = await filled(lane, values);
    expect(lane).toMatchObject({ state: "ready", autonomyGeneration: generation, continuation: { argv: PREPARE_ARGV, stdin: { autonomyGeneration: generation } } });
    if (stop !== undefined) {
      // nothing is launched until the commit's own stop has its answer
      expect(await d.enter(PREPARE, request, null)).toMatchObject({ diagnostics: [{ code: "autonomy-stop-unanswered", message: expect.stringContaining(stop) }],
        remedy: { argv: ["arc", "autonomy", "boundary", "publish"] } });
      expect(await launchIds(f)).toEqual([]);
      await answer(d, stop, "approve");
    }
    const prepared = await d.enter(PREPARE, request);
    expect(prepared).toMatchObject({ state: "ready", autonomyGeneration: generation, continuation: { stdin: { autonomyGeneration: generation } } });
    expect(await follow(d, prepared, { values })).toMatchObject({ state: "advisory-complete", autonomyGeneration: generation });
    const [launch] = await launchIds(f);
    expect(await log.reviews()).toEqual([{ launch, generation }]);
    expect((await log.stops()).map(({ id }) => id)).toEqual(stop === undefined ? [] : [stop]);
  }, testTimeout);

  it("is refused without the generation, or with another than the one in force, and launches nothing", async () => {
    const { f, d, log, generation } = await grantedErrand(), lane = await d.lane(), request = await filled(lane, runReads(d, []));
    const { autonomyGeneration, ...bare } = request;
    expect(autonomyGeneration).toBe(generation);
    for (const [given, reason] of [[bare, "generation-missing"], [{ ...bare, autonomyGeneration: "ffffffff" }, "generation-not-in-force"]] as const) {
      const refused = await d.enter(PREPARE, given, null);
      expect(refused).toMatchObject({ mode: "review-local-prepare", error: { code: "invalid-input" }, diagnostics: [{ code: `autonomy-${reason}` }],
        remedy: { argv: ["arc", "autonomy", "boundary", "publish"] } });
      expect(refused).not.toHaveProperty("breakOut");
    }
    expect([await launchIds(f), await log.reviews()]).toEqual([[], []]);
    expect(await d.enter(PREPARE, request)).toMatchObject({ state: "ready" });
  }, testTimeout);
});

describe("a pass past the cap", () => {
  it("stops the run with the whole ask, refuses until it is answered, and then goes ahead and counts", async () => {
    const { f, d, log, generation } = await grantedErrand({ sources: ["codex-pr"], ceiling: 1, interlocks: PUSH_RELEASED }), values = runReads(d, []), commit = commitsErrandFix(f, d);
    const opened = await follow(d, await d.act("push"), { values, before: async result => result.state === "open" ? "stop" : undefined });
    const recorded = await follow(d, opened, { values, before: async result => {
      if (result.state === "requested") await f.reviewer.deliver(await f.head(), errandPath);
      return result.state === "errand-advanced" ? "stop" : commit(result);
    } });
    const head = await f.head(), { entry, ask } = stopOf(recorded);
    expect(ask).toContain(`The next complete review pass, at ${head}, is past this run's cap. It may spend 1 complete pass.`);
    expect(ask).toContain("with ceilingOverride in the request");
    await d.push(f.branch);
    const waiting = { diagnostics: [{ code: "autonomy-stop-unanswered", message: expect.stringContaining(entry) }] };
    expect(await d.lane(after(1), {}, null, 42)).toMatchObject(waiting);
    expect((await log.stops()).map(({ id }) => id)).toEqual([entry]);

    await answer(d, entry, "go-on");
    const { stdin } = recorded.continuation ?? {};
    const ready = await d.enter(["review", "resolve", "-"], { ...stdin as object, ceilingOverride: {
      target: { repository: "owner/repo", pullRequest: 42, headSha: head }, lane: "standard", exhaustedPassCount: 1, nextPass: 2 } });
    expect(ready).toMatchObject({ state: "ready", nextAction: "hosted-request", action: { autonomyGeneration: generation }, continuation: { stdin: { autonomyGeneration: generation } } });
    // a read of the fix that only a hosted source can make takes a complete pass
    expect(await follow(d, ready, { values, before: async result => {
      if (result.state === "requested") await f.reviewer.deliver(head);
      return undefined;
    } })).toMatchObject({ state: "clean" });
    expect((await codeReads(f)).map(({ logicalPass }) => logicalPass)).toEqual([1, 2]);
    expect((await log.reviews()).map(({ launch }) => launch)).toEqual(await launchIds(f));
    expect(await d.lane(after(2), {}, null, 42)).toMatchObject({ passBudget: { completePasses: 2, ceiling: 1 } });
  }, testTimeout);

  it("goes by the cap the grant was given with where the project's ceiling has been raised since", async () => {
    const { f, d } = await grantedErrand({ ceiling: 1 }), config = join(f.cwd, ".arc", "system", "arc-config.yml"), values = runReads(d, ["clean"]);
    await follow(d, await d.lane(), { values });
    await f.git("update-index", "--assume-unchanged", ".arc/system/arc-config.yml");
    await writeFile(config, (await f.git("show", "HEAD:.arc/system/arc-config.yml")).replace("review.standard_max_passes: 1", "review.standard_max_passes: 5").concat("\n"));
    expect(await d.lane(after(1), {}, null)).toMatchObject({ state: "approval-required", passBudget: { completePasses: 1, ceiling: 1 }, breakOut: {} });
  }, testTimeout);
});

describe("a pass the policy does not owe", () => {
  it.each(["at the cap", "within the cap"] as const)("stops the run %s, and once chosen is the next look of a session that did not hear the answer", async where => {
    const { f, d, log } = await grantedErrand({ ceiling: where === "at the cap" ? 1 : 3 }), values = runReads(d, ["clean"]);
    const lane = await d.lane(), first = await filled(lane, values);
    await follow(d, lane, { values });
    const [producer] = values.reads, head = await f.head();
    // a complete lane names no other pass, so the session asks for one: of the lane at the cap, and of the read itself within it
    const stopped = where === "at the cap" ? await d.lane(after(1), {}, null) : await d.enter(PREPARE, first, null);
    const { entry, ask } = stopOf(stopped);
    expect(ask).toContain("arc review resolve with additionalPassAuthorization in the request");
    expect(await launchIds(f)).toHaveLength(1);
    await answer(d, entry, "go-on", "Read it once more.");

    const basis = { kind: "producer", producerId: producer?.operationId };
    if (where === "at the cap") expect(stopped.continuation?.supply).toEqual([{ path: ["additionalPassAuthorization"], detail: expect.stringContaining(JSON.stringify(basis)) }]);
    const stored = await d.lane(after(1), { additionalPassAuthorization: { target: { repository: "owner/repo", pullRequest: null, headSha: head },
      lane: "standard", completedPasses: 1, nextPass: 2, basis } });
    expect(stored).toMatchObject({ state: "ready", nextAction: "local-prepare" });

    const next = f.session(), held = await next.act("push", after(1)), fresh = runReads(next, ["clean", "clean"]);
    expect(held).toMatchObject({ state: "closure-open", closure: { blockers: [{ kind: "additional-pass-owed", headSha: head }] }, continuation: { argv: PREPARE_ARGV } });
    expect(await follow(next, held, { values: fresh })).toMatchObject({ state: "advisory-complete" });
    const key = (await f.decisions()).find(({ choice }) => choice.kind === "held-additional-pass")?.key;
    expect(await codeReads(f)).toMatchObject([{ logicalPass: 1 }, { logicalPass: 2, heldPass: key }]);

    // the choice is used up, so a fix after it takes its usual read, which is no complete pass
    await commitMore(f, next, "export const more = 1;");
    const usual = await next.lane(after(2));
    expect(usual).toMatchObject({ state: "ready", payload: { coverage: "incremental" }, passBudget: { completePasses: 2 } });
    expect(await follow(next, usual, { values: fresh })).toMatchObject({ state: "advisory-complete" });
    expect(await next.act("push", after(2))).toMatchObject({ state: "act-ready" });
    expect((await log.reviews()).map(({ launch }) => launch)).toEqual(await launchIds(f));
    expect((await log.stops()).map(({ id }) => id)).toEqual([entry]);
  }, testTimeout);

  it("is the next look where the person took it with the fixes of a findings ask, inside the cap", async () => {
    const { f, d, log } = await grantedErrand({ ceiling: 3 }), values = runReads(d, ["findings"], { severity: "major", takesPassPastCeiling: true }), commit = commitsErrandFix(f, d);
    const recorded = await follow(d, await d.lane(), { values, before: async result => result.state === "errand-advanced" ? "stop" : commit(result) });
    expect(recorded).not.toHaveProperty("breakOut");
    const next = f.session(), held = await next.act("push", after(1)), fresh = runReads(next, ["clean", "clean"]);
    expect(held).toMatchObject({ state: "closure-open", closure: { blockers: expect.arrayContaining([expect.objectContaining({ kind: "additional-pass-owed" })]) } });
    expect(await follow(next, held, { values: fresh })).toMatchObject({ state: "advisory-complete" });
    expect(await codeReads(f)).toMatchObject([{ logicalPass: 1 }, { logicalPass: 2, heldPass: expect.any(String) }]);
    await commitMore(f, next, "export const more = 1;");
    expect(await next.lane(after(2))).toMatchObject({ state: "ready", payload: { coverage: "incremental" } });
    expect(await log.stops()).toEqual([]);
  }, testTimeout);
});

it("reads a fix and a moved base at the cap with no ask, and leaves the count as it was", async () => {
  const { f, d, log } = await grantedErrand({ ceiling: 1 }), values = runReads(d, ["findings", "clean", "clean"]);
  expect(await follow(d, await d.lane(), { values, before: commitsErrandFix(f, d) })).toMatchObject({ state: "advisory-complete" });
  expect(await d.act("push", after(1))).toMatchObject({ state: "act-ready" });
  // the base changes the same file, so its merge brings what no look has read
  const branch = f.branch, main = await f.git("rev-parse", "origin/main");
  await f.git("switch", "--detach", main);
  await mkdir(join(f.cwd, "src"), { recursive: true });
  await writeFile(join(f.cwd, errandPath), "export const landed = null;\n");
  await f.git("add", "-A");
  await f.git("commit", "-m", "Add the same file on the base");
  await f.git("push", "origin", "HEAD:main");
  await f.git("fetch", "origin", "main");
  await f.git("switch", branch);
  await f.git("merge", "--no-commit", "origin/main").catch(() => undefined);
  await writeFile(join(f.cwd, errandPath), "export const landed = [false, null];\n");
  await f.git("add", "-A");
  await d.commit("Merge the base");
  const moved = await d.lane(after(1));
  expect(moved).toMatchObject({ state: "ready", nextAction: "local-prepare", passBudget: { completePasses: 1, ceiling: 1 } });
  expect(await follow(d, moved, { values })).toMatchObject({ state: "advisory-complete" });
  expect(await d.act("push", after(1))).toMatchObject({ state: "act-ready" });
  expect(await codeReads(f)).toHaveLength(3);
  expect((await log.reviews()).map(({ launch }) => launch)).toEqual(await launchIds(f));
  expect(await log.stops()).toEqual([]);
}, testTimeout);

it("reads a fix on the pull request with no ask where the cap has a pass left, and that read adds to the count", async () => {
  const { f, d, log } = await grantedErrand({ sources: ["codex-pr"], ceiling: 2, interlocks: PUSH_RELEASED }), values = runReads(d, []), commit = commitsErrandFix(f, d);
  let delivered = 0;
  const opened = await follow(d, await d.act("push"), { values, before: async result => result.state === "open" ? "stop" : undefined });
  const recorded = await follow(d, opened, { values, before: async result => {
    if (result.state === "requested") await f.reviewer.deliver(await f.head(), ...delivered++ === 0 ? [errandPath] : []);
    return result.state === "errand-advanced" ? "stop" : commit(result);
  } });
  expect(recorded).not.toHaveProperty("breakOut");
  await d.push(f.branch);
  expect(await follow(d, await d.next(recorded, {}) ?? {}, { values, before: async result => {
    if (result.state === "requested") await f.reviewer.deliver(await f.head());
    return undefined;
  } })).toMatchObject({ state: "clean" });
  expect((await log.reviews()).map(({ launch }) => launch)).toEqual(await launchIds(f));
  expect(await launchIds(f)).toHaveLength(2);
  expect(await log.stops()).toEqual([]);
  // both passes are spent and nothing more is owed, so the act is ready and only another look at the lane would stop the run
  expect(await d.act("merge", after(2), {}, null, 42)).not.toHaveProperty("breakOut");
  const more = await d.lane(after(2), {}, null, 42);
  expect(more).toMatchObject({ passBudget: { completePasses: 2, ceiling: 2 } });
  expect(stopOf(more).ask).toContain("The review policy owes no other complete pass");
}, testTimeout);

describe("a review source that can't be used", () => {
  it.each(["lane", "push"] as const)("stops the run where no other source can make the review, asked of the %s", async asked => {
    const { f, d, generation } = await grantedErrand(), unavailable = { localCodeReaderUnavailable: true };
    const stopped = asked === "lane" ? await d.lane(undefined, unavailable, null) : await d.act("push", undefined, unavailable, null);
    const { entry, ask } = stopOf(stopped);
    expect(ask).toContain(`No review source can make the review owed at ${await f.head()}.`);
    expect(stopped.continuation).toMatchObject({ argv: ["arc", "review", "stop", "-"] });
    // what the stop's own command prints carries the run too, like every other step review prints
    const { continuation } = stopped as { continuation: { argv: string[]; stdin: object } };
    expect(await d.enter(continuation.argv.slice(1), continuation.stdin, null)).toMatchObject({ autonomyGeneration: generation });
    await answer(d, entry, "go-on", "The reader is back.");
    expect(await follow(d, await d.lane(), { values: runReads(d, ["clean"]) })).toMatchObject({ state: "advisory-complete" });
  }, testTimeout);

  it.each(["lane", "push"] as const)("stops the run before the change is published unreviewed, asked of the %s, and goes ahead once the reviewer is named", async asked => {
    const { f, d, log } = await grantedErrand({ sources: ["delegated-agent", "codex-pr"] }), unavailable = { localCodeReaderUnavailable: true };
    const ask = (extra: object) => asked === "lane" ? d.lane(undefined, extra, null) : d.act("push", undefined, extra, null);
    const stopped = await ask(unavailable), stop = stopOf(stopped);
    expect(stop.ask).toContain("So the change would be published before that review.");
    expect(await ask(unavailable)).toMatchObject({ diagnostics: [{ code: "autonomy-stop-unanswered" }] });
    await answer(d, stop.entry, "go-on", "Publish it first.");
    const named = await ask({ ...unavailable, invocation: { mode: "force", sourceId: "codex-pr" } });
    expect(named).toMatchObject(asked === "lane" ? { state: "awaiting-change-request" } : { state: "act-ready", nextAction: "push" });
    expect(named).not.toHaveProperty("breakOut");
    expect(await log.stops()).toHaveLength(1);
    expect(await f.launches()).toEqual([]);
  }, testTimeout);

  it("stops the run where nobody knows what became of a review, and asks no other source for one", async () => {
    const { f, d, log } = await grantedErrand({ sources: ["delegated-agent", "codex-pr"] });
    const lost: LaneProgress = { completedPasses: 0, attempts: [{ sourceId: "delegated-agent", outcome: "ambiguous-delivery" }] };
    const stopped = await d.lane(lost, {}, null), stop = stopOf(stopped);
    expect(stopped).toMatchObject({ state: "blocked" });
    expect(stop.ask).toContain(`A review source gave no result that review can go by at ${await f.head()}.`);
    expect(await d.lane(lost, {}, null)).toMatchObject({ diagnostics: [{ code: "autonomy-stop-unanswered" }] });
    expect(await log.stops()).toHaveLength(1);
    expect(await f.launches()).toEqual([]);
    await answer(d, stop.entry, "go-on", "That one never started. Ask again.");
    expect(await follow(d, await d.lane(), { values: runReads(d, ["clean"]) })).toMatchObject({ state: "advisory-complete" });
  }, testTimeout);

  it.each(["codex-pr", "codex-pr, delegated-agent"])("goes on where the pull request is the configured place for the first review: %s", async sources => {
    const { d, log } = await grantedErrand({ sources: sources.split(", ") });
    expect(await d.act("push")).toMatchObject({ state: "act-ready", nextAction: "push", deferredSources: ["codex-pr"] });
    expect(await log.stops()).toEqual([]);
  }, testTimeout);
});

describe("an Errand with no grant", () => {
  it("gets the same local results at each step, with nothing of a run on them and no log", async () => {
    const f = await fullErrand({ ceiling: 1 }), d = f.session(), values = runReads(d, ["clean"]);
    await d.approveChange("fix: land the fix");
    const lane = await d.lane(), request = await filled(lane, values), seen = [lane];
    expect(await d.enter(PREPARE, { ...request, autonomyGeneration: "2b3c4d5e" }, null)).toMatchObject({ diagnostics: [{ code: "autonomy-no-grant" }] });
    expect(await f.launches()).toEqual([]);
    seen.push(await follow(d, lane, { values, before: async result => { seen.push(result); return undefined; } }));
    const past = await d.lane(after(1), {}, null), refused = await d.enter(PREPARE, request, null);
    expect(past).toMatchObject({ state: "approval-required", nextAction: "obtain-ceiling-override", continuation: { supply: [{ path: ["ceilingOverride"] }] } });
    expect(refused).toMatchObject({ error: { message: expect.stringContaining("pass-complete") } });
    expect(JSON.stringify([...seen, past, refused])).not.toMatch(/autonomyGeneration|breakOut/u);
    expect(seen.length).toBeGreaterThanOrEqual(4);
    expect(await runLog(f).read()).toBeNull();
  }, testTimeout);

  it("gets the same hosted results at each step, with nothing of a run on them and no log", async () => {
    const f = await fullErrand({ sources: ["codex-pr"], ceiling: 1 }), d = f.session(), seen: Printed[] = [];
    await d.approveChange("fix: land the fix");
    const verdict = await follow(d, await d.act("push"), { values: runReads(d, []), before: async result => {
      seen.push(result);
      if (result.state === "ready") {
        expect(await d.enter(["review", "hosted", "request", "-"], { ...result.continuation?.stdin as object, autonomyGeneration: "2b3c4d5e" }, null))
          .toMatchObject({ diagnostics: [{ code: "autonomy-no-grant" }] });
        expect(await f.launches()).toEqual([]);
      }
      if (result.state === "requested") await f.reviewer.deliver(await f.head());
      return undefined;
    } });
    expect(verdict).toMatchObject({ state: "clean" });
    expect(seen.map(({ state }) => state)).toEqual(expect.arrayContaining(["act-ready", "open", "ready", "requested"]));
    expect(JSON.stringify([...seen, verdict])).not.toMatch(/autonomyGeneration|breakOut/u);
    expect(await runLog(f).read()).toBeNull();
  }, testTimeout);
});
