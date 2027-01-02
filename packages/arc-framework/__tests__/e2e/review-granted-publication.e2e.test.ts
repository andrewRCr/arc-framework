/** a granted run opens its change request with no ask, holds it to its own branch and its own request, and stops where a person has to say more */
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ENTRIES } from "../fixtures/autonomy-log.js";
import { answer, askBoundary, handOver, resumeRun, runLog, stopOf, storedGrant } from "../helpers/granted-errand.js";
import type { Printed } from "../helpers/landing-driver.js";
import { errandRepository as repository, fullErrand } from "../helpers/landing-errand.js";
import { installPullRequestHost, type HostedPull } from "../helpers/pull-request-host.js";

// the cases took 5 to 20 s on a Linux machine; hosted Windows runs landings like these about six times slower
const testTimeout = 240_000;
/** what the push's answer says in a run, whose boundary reads the command from it */
const BOUNDARY_FIRST: unknown = expect.stringMatching(/give this whole result to `arc autonomy boundary publish` first.*The boundary names the command to run/u);
const ASK_PUBLISH = { argv: ["arc", "autonomy", "boundary", "publish"] };
const RELEASED = { commit: "on-task-approval", push: "on-workflow" }, HELD = { commit: "on-task-approval", push: "manual" };

/** an Errand whose change is committed and reads its review on the pull request, at a host that keeps any number of requests */
async function readyErrand({ granted = true, pushed = false, interlocks = RELEASED, sources = ["codex-pr"] }: { granted?: boolean; pushed?: boolean; interlocks?: typeof RELEASED; sources?: readonly string[] } = {}) {
  const f = await fullErrand({ interlocks, sources }), host = await installPullRequestHost(join(f.cwd, ".git", "pull-host"), { origin: f.origin, repository });
  const d = f.session(f.cwd, { ...process.env, ...host.env }), head = await d.approveChange("fix: land the fix");
  const generation = granted ? await handOver(d) : "";
  if (pushed) await f.git("push", "origin", `HEAD:${f.branch}`);
  const pull = (number: number, changes: Partial<HostedPull> = {}): HostedPull => ({ number, url: `https://github.com/${repository}/pull/${String(number)}`, state: "OPEN", baseRefName: "main",
    headRefName: f.branch, headRefOid: head, isDraft: false, isCrossRepository: false, title: "Another request", body: "From elsewhere.", ...changes });
  return { f, d, host, head, generation, pull, log: runLog(f), grant: storedGrant(f), opened: async () => (await host.pulls()).map(({ number, state }) => ({ number, state })) };
}
type ReadyErrand = Awaited<ReturnType<typeof readyErrand>>;

/** the command that the result of the push names, run as it is printed or with its request changed */
async function open({ d }: ReadyErrand, ready: Printed, changes: object = {}, exit: number | null = 0): Promise<Printed> {
  const { argv, stdin } = ready.continuation as { argv: string[]; stdin: object };
  return await d.take({ argv, stdin: { ...stdin, ...changes } }, {}, exit) ?? {};
}
/** everything that could show that something was published or logged */
const marks = async ({ host, log, grant }: ReadyErrand) => ({ pulls: await host.pulls(), log: await log.read(), grant: await grant.read() });

describe("a clean run", () => {
  it("opens its change request with no ask, logs it and keeps it as the grant's, and finds the same one when run again", async () => {
    const errand = await readyErrand(), { f, d, head, generation, log } = errand, given = await errand.grant.read();
    const ready = await d.act("push"), released = await askBoundary(d, "publish", ready);
    expect(ready.continuation).toMatchObject({ text: BOUNDARY_FIRST, argv: expect.arrayContaining(["change-request", "open"]), stdin: { errandAct: "push" } });
    expect(released).toMatchObject({ state: "continue", report: "", continuation: { grantGeneration: generation } });
    const { command, stdin } = released.continuation as { command: string[]; stdin: object };
    const owed = await d.take({ argv: command, stdin }) ?? {};
    expect(owed).toMatchObject({ state: "push-required", autonomyGeneration: generation, continuation: { argv: ["git", "push", "origin", `${head}:refs/heads/${f.branch}`] },
      retry: { stdin: { autonomyGeneration: generation } } });
    expect(JSON.stringify(owed)).not.toContain("approval before pushing");
    expect(await log.publications()).toEqual([]);

    const opened = await d.next(owed) ?? {}, target = { repository, base: "main", head };
    expect(opened).toMatchObject({ state: "open", effect: "created", candidate: { number: 42 }, autonomyGeneration: generation,
      continuation: { argv: ["arc", "review", "resolve", "-"], stdin: { autonomyGeneration: generation, invocation: { mode: "force", sourceId: "codex-pr" }, target: { pullRequest: 42 } } } });
    // a reviewer was left for the pull request, so its look is next and the merge comes after it
    expect(opened.continuation?.stdin).not.toHaveProperty("errandAct");
    expect(await log.publications()).toEqual([{ target, generation }]);
    // the request is the run's own, so the grant takes it and is no other grant for it
    const named = { ...given, coordinates: { ...given.coordinates, publication: { ...given.coordinates.publication, changeRequest: 42 } } };
    expect(await errand.grant.read()).toEqual(named);

    expect(await d.again(owed)).toMatchObject({ state: "open", effect: "reused", candidate: { number: 42 }, autonomyGeneration: generation });
    expect(await errand.opened()).toEqual([{ number: 42, state: "OPEN" }]);
    expect(await log.publications()).toEqual([{ target, generation }, { target, generation }]);
    expect(await errand.grant.read()).toEqual(named);
    expect(await log.stops()).toEqual([]);
  }, testTimeout);

  it("reopens its branch's closed request, and takes an open one that the grant does not name yet", async () => {
    const errand = await readyErrand({ pushed: true }), { d, host, pull, generation, head } = errand, ready = await d.act("push");
    await host.show([pull(41, { state: "CLOSED" })]);
    expect(await open(errand, ready)).toMatchObject({ state: "open", effect: "reopened", candidate: { number: 41 } });
    expect((await errand.grant.read()).coordinates.publication.changeRequest).toBe(41);
    const named = await errand.grant.read();
    await errand.grant.put({ ...named, coordinates: { ...named.coordinates, publication: { ...named.coordinates.publication, changeRequest: null } } });
    expect(await open(errand, ready)).toMatchObject({ state: "open", effect: "reused", candidate: { number: 41 } });
    expect(await errand.grant.read()).toEqual(named);
    expect(await errand.log.publications()).toEqual(Array.from({ length: 2 }, () => ({ target: { repository, base: "main", head }, generation })));
  }, testTimeout);

  it("is logged before the host is asked, so a host that fails after it opened the request leaves one that the next call finds", async () => {
    const errand = await readyErrand({ pushed: true }), { d, host, generation, head } = errand, ready = await d.act("push"), entry = { target: { repository, base: "main", head }, generation };
    await host.fault(["down-after-create"]);
    const lost = await open(errand, ready, {}, 1);
    expect(lost).toMatchObject({ state: "blocked", reason: "unconfirmed", autonomyGeneration: generation, remedy: { stdin: { autonomyGeneration: generation } } });
    expect(await errand.opened()).toEqual([{ number: 42, state: "OPEN" }]);
    expect([await errand.log.publications(), (await errand.grant.read()).coordinates.publication.changeRequest]).toEqual([[entry], null]);
    await host.fault([]);
    expect(await d.next(lost)).toMatchObject({ state: "open", effect: "reused", candidate: { number: 42 } });
    expect(await errand.opened()).toEqual([{ number: 42, state: "OPEN" }]);
    expect([await errand.log.publications(), (await errand.grant.read()).coordinates.publication.changeRequest]).toEqual([[entry, entry], 42]);
  }, testTimeout);
});

describe("a change request that is not the grant's", () => {
  it("stops the run where a fork's has the same branch name, and opens the Errand's own once that one is out of the way", async () => {
    const errand = await readyErrand({ pushed: true }), { d, host, pull, log, generation } = errand, ready = await d.act("push");
    await host.show([pull(7, { isCrossRepository: true })]);
    const stopped = await open(errand, ready, {}, 1);
    expect(stopped).toMatchObject({ state: "blocked", reason: "autonomy-refused", detail: expect.stringContaining("#7"), remedy: ASK_PUBLISH });
    expect(stopped).not.toHaveProperty("autonomyGeneration");
    expect(await errand.opened()).toEqual([{ number: 7, state: "OPEN" }]);
    expect((await log.entries()).at(-1)).toMatchObject({ type: "change", kind: "suspended", coordinates: ["publication"], verb: "arc review change-request open", reason: expect.stringContaining("#7") });
    expect(await log.publications()).toEqual([]);
    // the person reads which request it was, which no record of this clone shows
    const asked = await askBoundary(d, "publish", ready);
    expect(asked).toMatchObject({ state: "stop", stop: { kind: "suspension", reason: expect.stringContaining("#7") } });
    expect(asked.report).toContain("#7");
    expect(await open(errand, ready, {}, 1)).toMatchObject({ reason: "autonomy-refused", detail: expect.stringContaining(asked.stop?.entry ?? "no entry") });

    await host.show([pull(7, { isCrossRepository: true, baseRefName: "release" })]);
    const resumed = await resumeRun(d);
    expect(resumed).not.toBe(generation);
    expect(await open(errand, ready, {}, 1)).toMatchObject({ reason: "autonomy-refused", detail: expect.stringContaining(generation) });
    expect(await open(errand, await d.act("push"))).toMatchObject({ state: "open", effect: "created", candidate: { number: 43 }, autonomyGeneration: resumed });
    expect((await errand.grant.read()).coordinates.publication.changeRequest).toBe(43);
  }, testTimeout);

  it("stops the run where the host shows another number than the grant names, or no request at all", async () => {
    const errand = await readyErrand({ pushed: true }), { f, d, host, pull, log } = errand;
    expect(await open(errand, await d.act("push"))).toMatchObject({ state: "open", candidate: { number: 42 } });
    await host.show([pull(50)]);
    expect(await open(errand, await d.act("push"), {}, 1)).toMatchObject({ state: "blocked", reason: "autonomy-refused", detail: expect.stringMatching(/#42.*#50/u), remedy: ASK_PUBLISH });
    await resumeRun(d);
    await host.show([]);
    expect(await open(errand, await d.act("push"), {}, 1)).toMatchObject({ state: "blocked", reason: "autonomy-refused", detail: expect.stringMatching(/#42.*none/u), remedy: ASK_PUBLISH });
    expect(await errand.opened()).toEqual([]);
    expect(await log.publications()).toHaveLength(1);
    expect((await errand.grant.read()).coordinates.publication.changeRequest).toBe(42);
    // a run given anew names no request yet, and takes the one its branch has
    await host.show([pull(50)]);
    await d.cli(["autonomy", "set", "task", "--json"]);
    await handOver(f.session());
    expect(await open(errand, await d.act("push"))).toMatchObject({ state: "open", effect: "reused", candidate: { number: 50 } });
    expect((await errand.grant.read()).coordinates.publication.changeRequest).toBe(50);
  }, testTimeout);
});

describe("a publication that the run does not release", () => {
  it("is held by a chosen push setting with the branch on the remote already, and goes ahead on the person's answer", async () => {
    const errand = await readyErrand({ pushed: true, interlocks: HELD }), { d, host, log } = errand, ready = await d.act("push"), before = await marks(errand), asked = (await host.calls()).length;
    expect(await open(errand, ready, {}, 1)).toMatchObject({ state: "blocked", reason: "autonomy-refused", detail: expect.stringContaining("arc.pushInterlock is manual"), remedy: ASK_PUBLISH });
    expect([await marks(errand), (await host.calls()).length]).toEqual([before, asked]);
    const { stop, report } = await askBoundary(d, "publish", ready);
    expect(report).toContain("Do you approve publishing this change?");
    await answer(d, stop?.entry ?? "", "approve");
    expect(await askBoundary(d, "publish", ready)).toMatchObject({ state: "continue" });
    expect(await open(errand, ready)).toMatchObject({ state: "open", effect: "created", candidate: { number: 42 } });
    expect(await log.publications()).toHaveLength(1);
  }, testTimeout);

  it("asks for no second approval of the push that an answered publication needs first", async () => {
    const errand = await readyErrand({ interlocks: HELD }), { d } = errand, ready = await d.act("push");
    await answer(d, (await askBoundary(d, "publish", ready)).stop?.entry ?? "", "approve");
    const owed = await open(errand, ready);
    expect(owed).toMatchObject({ state: "push-required", continuation: { argv: ["git", "push", "origin", expect.any(String)] } });
    expect(JSON.stringify(owed)).not.toContain("approval before pushing");
    expect(await d.next(owed)).toMatchObject({ state: "open", effect: "created" });
  }, testTimeout);

  it("is refused while a stop has no answer, and goes through after it", async () => {
    const errand = await readyErrand({ pushed: true }), { d, host, log, head } = errand, ready = await d.act("push"), stop = await log.add({ ...ENTRIES.breakOut, head }), before = await marks(errand);
    await host.fault(["down"]);
    expect(await open(errand, ready, {}, 1)).toMatchObject({ state: "blocked", reason: "autonomy-refused", detail: expect.stringContaining(stop), remedy: ASK_PUBLISH });
    await host.fault([]);
    expect(await marks(errand)).toEqual(before);
    await answer(d, stop, "go-on");
    expect(await open(errand, ready)).toMatchObject({ state: "open", effect: "created" });
  }, testTimeout);

  it("is refused without the generation in force, and in a clone the grant does not name", async () => {
    const errand = await readyErrand({ pushed: true }), { d, grant } = errand, ready = await d.act("push"), { autonomyGeneration: given, ...bare } = ready.continuation?.stdin as Record<string, unknown>, before = await marks(errand);
    expect(given).toBe(errand.generation);
    const step = ready.continuation as { argv: string[] };
    expect(await d.take({ ...step, stdin: bare }, {}, 1)).toMatchObject({ state: "blocked", reason: "autonomy-refused", detail: expect.stringContaining("without its generation"), remedy: ASK_PUBLISH });
    expect(await open(errand, ready, { autonomyGeneration: "ffffffff" }, 1)).toMatchObject({ reason: "autonomy-refused", detail: expect.stringContaining("ffffffff") });
    expect(await marks(errand)).toEqual(before);
    const elsewhere = { ...before.grant, clone: "00000000-0000-4000-8000-00000000000b" };
    await grant.put(elsewhere);
    expect(await open(errand, ready, {}, 1)).toMatchObject({ reason: "autonomy-refused", detail: expect.stringContaining(`in the clone ${elsewhere.clone}`), remedy: ASK_PUBLISH });
    expect(await errand.opened()).toEqual([]);
    await grant.put(before.grant);
    expect(await open(errand, ready)).toMatchObject({ state: "open", effect: "created" });
  }, testTimeout);

  it("breaks out where the local reader is lost and the first review would now follow it, and goes ahead once the reviewer is named", async () => {
    const errand = await readyErrand({ sources: ["delegated-agent", "codex-pr"], pushed: true }), { f, d, log } = errand, unavailable = { localCodeReaderUnavailable: true };
    const named = await d.act("push", undefined, { ...unavailable, invocation: { mode: "force", sourceId: "codex-pr" } });
    // a session can hold the command from before the reader was lost, so nothing has asked about this yet
    const { invocation, ...lost } = named.continuation?.stdin as Record<string, unknown>;
    expect(invocation).toBeDefined();
    const stopped = await d.take({ argv: named.continuation?.argv ?? [], stdin: lost }, {}, 1) ?? {};
    const { entry, ask } = stopOf(stopped);
    expect(stopped).toMatchObject({ state: "blocked", reason: "review-after-publication", remedy: { argv: ["arc", "review", "resolve", "-"] } });
    expect(ask).toContain("So the change would be published before that review.");
    expect([await errand.opened(), await log.publications(), (await log.stops()).map(({ id }) => id)]).toEqual([[], [], [entry]]);
    await answer(d, entry, "go-on", "Publish it first.");
    expect(await open(errand, named)).toMatchObject({ state: "open", effect: "created" });
    expect(await f.launches()).toEqual([]);
  }, testTimeout);
});

describe("an Errand whose run has ended", () => {
  it("is not published, and its push is not asked for, until the change gate that the run passed over is answered", async () => {
    const errand = await readyErrand(), { f, d, host, log, head } = errand, held = await d.act("push");
    const ended = await d.cli(["autonomy", "set", "task", "--json"]);
    expect(ended.exitCode, ended.stdout + ended.stderr).toBe(0);
    const ready = await d.act("push"), before = await marks(errand), asked = (await host.calls()).length;
    expect(ready).toMatchObject({ state: "act-ready", continuation: { text: BOUNDARY_FIRST } });
    const refused = await open(errand, ready, {}, 1);
    expect(refused).toMatchObject({ state: "blocked", reason: "autonomy-refused", detail: expect.stringContaining(`The run of this Errand has ended, and no approval covers this publication at ${head}.`), remedy: ASK_PUBLISH });
    expect(refused).not.toHaveProperty("continuation");
    // the command from before the end names a run that is over, and is refused for that
    expect(await open(errand, held, {}, 1)).toMatchObject({ reason: "autonomy-refused", detail: expect.stringContaining("grant has ended"), remedy: ASK_PUBLISH });
    expect([await marks(errand), (await host.calls()).length, await f.git("ls-remote", "--heads", "origin", f.branch)]).toEqual([before, asked, ""]);

    const gate = await askBoundary(d, "publish", ready);
    expect(gate).toMatchObject({ state: "stop", stop: { kind: "progress", reason: expect.stringContaining("The run of this Errand has ended") } });
    await answer(d, gate.stop?.entry ?? "", "approve");
    const released = await askBoundary(d, "publish", ready), owed = await open(errand, ready);
    expect(released).toMatchObject({ state: "continue", continuation: { command: ready.continuation?.argv } });
    expect(owed).toMatchObject({ state: "push-required", continuation: { argv: ["git", "push", "origin", `${head}:refs/heads/${f.branch}`] } });
    expect(await d.next(owed)).toMatchObject({ state: "open", effect: "created", candidate: { number: 42 } });
    // the person's answer released it, so the log holds no act for it
    expect([await log.publications(), (await log.stops()).map(({ id }) => id)]).toEqual([[], [gate.stop?.entry]]);
  }, testTimeout);
});

describe("an Errand with no grant", () => {
  it("gets today's results at each step, with nothing of a run on them and nothing written", async () => {
    const errand = await readyErrand({ granted: false, interlocks: HELD }), { d, log } = errand, ready = await d.act("push");
    expect(await open(errand, ready, { autonomyGeneration: "2b3c4d5e" }, 1)).toMatchObject({ reason: "autonomy-refused", detail: expect.stringContaining("has no grant") });
    const owed = await open(errand, ready), opened = await d.next(owed) ?? {}, again = await d.again(owed);
    expect(owed).toMatchObject({ state: "push-required", continuation: { text: expect.stringContaining("Wait for the Owner's approval before pushing") } });
    expect([opened, again]).toMatchObject([{ state: "open", effect: "created" }, { state: "open", effect: "reused" }]);
    for (const result of [opened, again]) expect(result?.continuation?.stdin).not.toHaveProperty("errandAct");
    expect(ready.continuation?.text).toMatch(/^The push is ready at this head; the verb returns it before opening\. Write the pull request's one-line title file and body file, then open it with the carried stdin request: `arc review change-request open /u);
    expect(JSON.stringify([ready, owed, opened, again])).not.toMatch(/autonomy|breakOut/u);
    expect(await log.read()).toBeNull();
  }, testTimeout);

  it("never takes a fork's request for its own, and says which ones its branch name cannot tell apart", async () => {
    const errand = await readyErrand({ granted: false, pushed: true }), { d, host, pull, log } = errand, ready = await d.act("push");
    await host.show([pull(7, { isCrossRepository: true })]);
    expect(await open(errand, ready, {}, 1)).toMatchObject({ state: "blocked", reason: "ambiguous", candidates: [{ number: 7 }], remedy: { text: expect.stringContaining("Retarget the requests that do not belong to this change") } });
    await host.show([pull(7, { isCrossRepository: true, baseRefName: "release" })]);
    expect(await open(errand, ready)).toMatchObject({ state: "open", effect: "created", candidate: { number: 43 } });
    expect(await log.read()).toBeNull();
  }, testTimeout);
});
