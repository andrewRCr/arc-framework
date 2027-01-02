/** what one review command reads of a run in a real store, the cap it gives review, and the look it checks first and logs once its launch is stored */
import { describe, expect, it, vi } from "vitest";
import { answerTo, ENTRIES } from "../fixtures/autonomy-log.js";
import { errandToRaise, type Client, type ErrandToRaise } from "../helpers/store/errand-to-raise.js";
import { configure } from "../helpers/store/shared-errand.js";
import type { Store } from "../../src/lib/store/index.js";
import { retryEndedItemHistory } from "../../src/lib/store/history-retry.js";
import type { ConfigSettings } from "../../src/lib/config/schema.js";
import { ReviewClosureSchema } from "../../src/scripts/review-gate/review-closure-schema.js";
import { createReviewAct } from "../../src/scripts/review-gate/runtime/review-act.js";
import { readLanePolicy, readReviewRun } from "../../src/scripts/review-gate/runtime/review-run.js";
import { breakOutOfResolve, breakOutOfResponse } from "../../src/scripts/review-gate/runtime/run-break-out.js";
import { ReviewCommandReads } from "../../src/scripts/review-gate/runtime/command-reads.js";

const LAUNCH = ENTRIES.review.target.launch, STOPPED = "bbbbbbbb";

/** a review command's input in one clone, with what it does to Git and the store counted */
function command({ owner }: ErrandToRaise, { root, exec, store }: Client) {
  const { readMany: read } = store;
  if (read === undefined) throw new Error("The store reads no batch");
  const readMany = vi.fn<NonNullable<Store["readMany"]>>(input => read(input)), batch = vi.fn<Store["batch"]>(input => store.batch(input)), counted = vi.fn(exec);
  return { input: { cwd: root, exec: counted, store: { ...store, readMany, batch }, workItem: owner }, readMany, batch, exec: counted };
}
const lane = (ceiling: number) => ({ lane: "standard", settings: { "review.standard_sources": "[delegated-agent]", "review.standard_max_passes": String(ceiling) } as unknown as ConfigSettings }) as const;
const looks = async (errand: ErrandToRaise, client: Client) => (await errand.entries(client)).filter(entry => entry.type === "act");
const reason = (code: string) => ({ code: "invalid-input", diagnostics: [{ code: `autonomy-${code}`, message: expect.any(String) }], remedy: { argv: ["arc", "autonomy", "boundary", "publish"] } });

describe("an Errand with no grant", () => {
  it("costs a command one read of its grant, no Git process and no write, whatever it asks of the run", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { input, readMany, batch, exec } = command(errand, a), act = createReviewAct(input);
    await act.check(undefined);
    const find = vi.fn(() => Promise.resolve(LAUNCH));
    await act.enter(find);
    expect(readMany.mock.calls.length).toBeLessThanOrEqual(1);
    for (const spy of [exec, batch, find]) expect(spy).not.toHaveBeenCalled();
    expect(await readLanePolicy(input, lane(4))).toEqual({ sources: ["delegated-agent"], maxPasses: 4 });
    expect(await errand.stored(a)).toEqual([null, null]);
  });
  it("costs one read of its grant and one of its log through the store a review command opens, which reads no batch", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { input } = command(errand, a), store = retryEndedItemHistory(input.store);
    const read = vi.fn<Store["read"]>(request => store.read(request)), opened = { ...input, store: { ...store, read } }, act = createReviewAct(opened);
    expect(store.readMany).toBeUndefined();
    await act.check(undefined);
    await act.enter(LAUNCH);
    expect(read.mock.calls.map(([{ reference }]) => reference.kind)).toEqual(["work-item/autonomy-grant", "work-item/autonomy-log"]);
  });
  it("is refused a look that came with a generation", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand;
    await expect(createReviewAct(command(errand, a).input).check("2b3c4d5e")).rejects.toMatchObject(reason("no-grant"));
  });
  it("is not read at all for a change that no stored work item holds", async () => {
    const errand = await errandToRaise(), { input, readMany } = command(errand, errand.h.a);
    expect(await readReviewRun({ ...input, workItem: undefined })).toBeNull();
    expect(readMany).not.toHaveBeenCalled();
  });
});

describe("the cap of a run", () => {
  it.each([[2, 5, 2], [5, 2, 2]])("is the lower of the %i it was given with and the %i the project has now", async (given, now, cap) => {
    const errand = await errandToRaise(), { h: { a } } = errand;
    await configure(a.root, { "review.standard_max_passes": String(given) });
    expect((await errand.give(a)).grant.passCeiling).toBe(given);
    expect(await readLanePolicy(command(errand, a).input, lane(now))).toMatchObject({ maxPasses: cap });
  });
  it("still holds while the run is suspended, and is gone once the run has ended", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand;
    await configure(a.root, { "review.standard_max_passes": "2" });
    const { grant } = await errand.give(a);
    await errand.add(a, "aaaaaaaa", { ...ENTRIES.suspended, grant: grant.id });
    expect(await readLanePolicy(command(errand, a).input, lane(5))).toMatchObject({ maxPasses: 2 });
    await errand.end(a);
    expect(await readLanePolicy(command(errand, a).input, lane(5))).toMatchObject({ maxPasses: 5 });
  });
});

describe("a look under a grant", () => {
  it("is logged by its launch, once for each command that stored or found it", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { generation } = (await errand.give(a)).grant;
    for (const found of [LAUNCH, () => Promise.resolve(LAUNCH)]) {
      const act = createReviewAct(command(errand, a).input);
      await act.check(generation);
      await act.enter(found);
      await act.enter(LAUNCH);
    }
    const entry = { kind: "review", target: { launch: LAUNCH }, namedBy: "arc review resolve", generation };
    expect(await looks(errand, a)).toMatchObject([entry, entry]);
  });
  it.each<[what: string, given: (generation: string) => string | undefined, before: (errand: ErrandToRaise) => Promise<unknown>, why: string]>([
    ["no generation", () => undefined, () => Promise.resolve(), "generation-missing"],
    ["another generation", () => "ffffffff", () => Promise.resolve(), "generation-not-in-force"],
    ["a stop that waits", generation => generation, errand => errand.add(errand.h.a, STOPPED, ENTRIES.breakOut), "stop-unanswered"],
  ])("is refused with %s, and nothing is logged", async (_what, given, before, why) => {
    const errand = await errandToRaise(), { h: { a } } = errand, { generation } = (await errand.give(a)).grant;
    await before(errand);
    const act = createReviewAct(command(errand, a).input);
    await expect(act.check(given(generation))).rejects.toMatchObject(reason(why));
    await expect(act.enter(LAUNCH)).resolves.toBeUndefined();
    expect(await looks(errand, a)).toEqual([]);
  });
  it("is refused at its entry where a stop came after the check, and names the launch to go on with", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { generation } = (await errand.give(a)).grant, act = createReviewAct(command(errand, a).input);
    await act.check(generation);
    await errand.add(a, STOPPED, ENTRIES.breakOut);
    await expect(act.enter(LAUNCH)).rejects.toMatchObject({ code: "invalid-input", remedy: { text: expect.stringContaining(`name it as launchId`) } });
    expect(await looks(errand, a)).toEqual([]);
  });
  it("is refused where no launch says what was read", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { generation } = (await errand.give(a)).grant, act = createReviewAct(command(errand, a).input);
    await expect(act.enter(LAUNCH)).rejects.toThrow("checked before it is logged");
    await act.check(generation);
    await expect(act.enter(undefined)).rejects.toMatchObject(reason("entry-refused"));
  });
});

describe("a look at an Errand whose run has ended", () => {
  it("is refused until the change is approved at the head it reads, and is then the person's own, with nothing logged", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand, { grant } = await errand.give(a), other = "f".repeat(40);
    await errand.end(a);
    const before = await errand.stored(a), head = (await a.exec("git", ["rev-parse", "HEAD"], { cwd: a.root })).stdout.trim(), refused = command(errand, a), act = createReviewAct(refused.input);
    for (const at of [undefined, head, other]) await expect(act.check(undefined, at)).rejects.toMatchObject({ ...reason("change-gate-owed"), message: expect.stringContaining(at ?? head) });
    await expect(act.check(grant.generation)).rejects.toMatchObject(reason("no-grant"));
    await act.enter(LAUNCH);
    expect(refused.batch).not.toHaveBeenCalled();
    expect(await errand.stored(a)).toEqual(before);

    await errand.add(a, STOPPED, { ...ENTRIES.progress, boundary: "publish", level: "task", head });
    await expect(createReviewAct(command(errand, a).input).check(undefined)).rejects.toMatchObject(reason("stop-unanswered"));
    await errand.add(a, "cccccccc", answerTo(STOPPED, "approve"));
    for (const at of [undefined, head]) {
      const approved = command(errand, a), look = createReviewAct(approved.input);
      await look.check(undefined, at);
      await look.enter(LAUNCH);
      expect(approved.batch).not.toHaveBeenCalled();
    }
    await expect(createReviewAct(command(errand, a).input).check(undefined, other)).rejects.toMatchObject(reason("change-gate-owed"));
    expect(await looks(errand, a)).toEqual([]);
  });
});

/** a command that has read the run, and how many stops its log holds */
async function responding({ granted = true }: { granted?: boolean } = {}) {
  const errand = await errandToRaise(), { h: { a } } = errand;
  if (granted) await errand.give(a);
  const { input } = command(errand, a), reads = new ReviewCommandReads(input.exec);
  await readReviewRun({ ...input, reads: reads.forCheckout(a.root, { store: input.store }) });
  return { reads, head: (await a.exec("git", ["rev-parse", "HEAD"], { cwd: a.root })).stdout.trim(),
    stops: async () => (await errand.entries(a)).filter(({ type }) => type === "stop") };
}

describe("the pass a lane offers under a grant", () => {
  type Request = Parameters<typeof breakOutOfResolve>[1];
  /** a lane's offer of a complete pass where its last look has settled, and the request it answers, each with what a case changes */
  const offer = (head: string, { closure = {}, payload = {}, asks = {} }: { closure?: object; payload?: object; asks?: object } = {}) => ({
    request: { target: { repository: "owner/repo", pullRequest: null, headSha: head }, attempts: [], ...asks } as unknown as Request,
    result: { state: "ready", nextAction: "local-prepare", diagnostics: [], payload: { coverage: "complete", ceilingOverrideApplied: false, ...payload },
      closure: { blockers: [], retired: [], creditedLook: { producerId: "local-1", headSha: head }, ...closure } } });
  const digest = `sha256:${"b".repeat(64)}`, earlier = "a".repeat(40);

  it("stops the run where nothing owes it", async () => {
    const { reads, head, stops } = await responding(), { request, result } = offer(head);
    expect(await breakOutOfResolve(reads, request, result)).toMatchObject({ ...result, breakOut: { ask: expect.stringContaining(`The review policy owes no other complete pass at ${head}`) } });
    expect(await stops()).toHaveLength(1);
  });
  it.each<[string, (head: string) => Parameters<typeof offer>[1]]>([
    ["it is the first look", () => ({ closure: { creditedLook: undefined } })],
    ["a fix owes it", head => ({ closure: { blockers: [{ kind: "code-fix-read-owed", launchId: LAUNCH, headSha: head, dispositionSetId: digest, remedy: "Read the fix." }] } })],
    ["a moved base owes it", head => ({ closure: { creditedLook: undefined, comparison: { kind: "difference", trees: [earlier, earlier], conflictedPaths: [], startingHeadSha: earlier, currentHeadSha: head } } })],
    ["a launch left it to the pull request", head => ({ closure: { owedOnPullRequest: { launchId: LAUNCH, headSha: head, sources: ["codex-pr"] } } })],
    ["it need not be a complete one", () => ({ payload: { coverage: undefined } })],
    ["it is the difference alone", () => ({ payload: { coverage: "incremental" } })],
    ["the person took it with this request", () => ({ asks: { additionalPassAuthorization: { nextPass: 2 } } })],
    ["the person took it past the cap", () => ({ asks: { ceilingOverride: { nextPass: 2 } } })],
    ["the person took it before, and review holds it", head => ({ closure: { blockers: [{ kind: "additional-pass-owed", headSha: head, decisionKey: digest, remedy: "Run it." }] } })],
    ["the pass past the cap is one that review was given", () => ({ payload: { ceilingOverrideApplied: true } })],
  ])("goes on with no stop where %s", async (_what, change) => {
    const { reads, head, stops } = await responding(), { request, result } = offer(head, change(head));
    // a closure that review could not print would be passed over, whatever it said
    ReviewClosureSchema.parse(result.closure);
    expect(await breakOutOfResolve(reads, request, result)).toBe(result);
    expect(await stops()).toEqual([]);
  });
  it("is today's offer for an Errand with no grant", async () => {
    const { reads, head, stops } = await responding({ granted: false }), { request, result } = offer(head);
    expect(await breakOutOfResolve(reads, request, result)).toBe(result);
    expect(await stops()).toEqual([]);
  });
});

describe("a recorded fix under a grant", () => {
  const fix = (head: string, argv: string[], awaits?: string) => ({ state: "errand-advanced", payload: { fixHeadSha: head },
    continuation: { invariant: "The verified fix is recorded.", argv: ["arc", "review", ...argv, "-"], ...(awaits === undefined ? {} : { awaits }) } });
  it.each(["resolve", "local prepare", "hosted request"])("goes on to its next look where nobody has to decide it: %s", async next => {
    const { reads, head, stops } = await responding(), result = fix(head, next.split(" "));
    expect(await breakOutOfResponse(reads, result)).toBe(result);
    expect(await stops()).toEqual([]);
  });
  it("stops the run where its next look waits for a person", async () => {
    const { reads, head, stops } = await responding();
    expect(await breakOutOfResponse(reads, fix(head, ["resolve"], "owner-decision"))).toMatchObject({ state: "errand-advanced", breakOut: { ask: expect.stringContaining("is past this run's cap") } });
    expect(await stops()).toHaveLength(1);
  });
  it("stops the run where no reader can make its next look", async () => {
    const { reads, head, stops } = await responding();
    expect(await breakOutOfResponse(reads, fix(head, ["stop"]))).toMatchObject({ breakOut: { ask: expect.stringContaining("No review source can make the review owed") } });
    expect(await stops()).toHaveLength(1);
  });
});
