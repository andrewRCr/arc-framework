/** every way an Errand ends, which ends its grant and closes its log in the write that retires its claim */
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ENTRIES, GRANT, strangeEntry } from "../fixtures/autonomy-log.js";
import { CALL_LIMIT } from "../helpers/call-limit.js";
import { listed } from "../helpers/inbox-route.js";
import { CAPTURE, errandToEnd, GIVEN, PULL_REQUEST, SLUG, toldBy, type ErrandToEnd } from "../helpers/store/errand-to-end.js";
import { hearing, watchBatches } from "../helpers/store/run-errand.js";
import { CLONE_IDS, newerGrant, put } from "../helpers/store/shared-errand.js";
import { PRODUCTION_REGISTRATIONS } from "../../src/lib/store/kinds/registrations.js";
import { createKindRegistry } from "../../src/lib/store/index.js";
import { createRefStore } from "../../src/lib/store/create.js";
import type { Store } from "../../src/lib/store/contract.js";

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const TIMEOUT = 6 * CALL_LIMIT, LIMIT = 4_096;
const RUN_WRITES = ["work-item/record", "work-item/autonomy-grant", "work-item/autonomy-log"];
const ROUTED = "**The linter reads each file twice.** Proposed route: the project inbox";
const CLOSE = ["errand", "close", SLUG, "--json"], ABANDON = ["errand", "abandon", SLUG, "--json"];
const LANDED = (head: string, mergeCommit: string) => ({ type: "close", landed: { repository: "owner/repo", pullRequest: PULL_REQUEST, head, mergeCommit } });

/** log as many concerns as no result could hold, each of them long */
async function addManyConcerns({ add }: ErrandToEnd, count = 12): Promise<void> {
  for (let number = 1; number <= count; number += 1)
    await add(`a00000${String(number).padStart(2, "0")}`, { ...ENTRIES.concern, text: `Concern ${number} of a long run. ${"The linter reads each file twice, and then once more. ".repeat(12)}` });
}
/** how many of those concerns a text shows from their first word to their route, and how many more it counts */
const countConcerns = (text: string) => ({ shown: text.match(/^- \*\*Concern \d+ of a long run\..*\*\* Proposed route: the project inbox$/gmu)?.length ?? 0, left: Number(/^(\d+) more did not fit here\./mu.exec(text)?.[1] ?? 0) });

describe("an Errand whose merge the command confirmed", () => {
  it("ends its grant and says what landed in the write that retires it, and gives the concern no ask has shown", async () => {
    const errand = await errandToEnd(), given = await errand.give();
    await errand.add("aaaaaaaa", ENTRIES.concern);
    const head = await errand.work(), landing = await errand.land(head), batches = watchBatches(errand.store);
    const closed = await errand.closeMerged(head, landing);
    expect(closed).toMatchObject({ outcome: "applied" });
    // the first write marks the Errand as awaiting its merge, and takes nothing of the run with it
    expect(batches()).toEqual([["work-item/record"], RUN_WRITES]);
    expect(await errand.retired()).toBe(true);
    const entries = await errand.entries();
    expect(entries).toMatchObject([{ id: GIVEN }, { id: "aaaaaaaa" }, { type: "change", kind: "ended", grant: given.id, verb: "arc errand merge" }, LANDED(head, landing)]);
    expect(await errand.storedGrant()).toMatchObject({ status: "whole", grant: { ...given, generation: entries[2]?.id } });
    expect(closed).toMatchObject({ notice: expect.stringContaining(ROUTED) });
    // the merge that runs again finds it retired, and closes nothing a second time
    const stored = await errand.stored();
    expect(await errand.closeMerged(head, landing)).toEqual({ outcome: "idempotent" });
    expect(await errand.stored()).toEqual(stored);
  }, TIMEOUT);

  it("counts the concerns that its notice can't hold, and names the command that shows them", async () => {
    const errand = await errandToEnd();
    await errand.give();
    await addManyConcerns(errand);
    const head = await errand.work(), closed = await errand.closeMerged(head, await errand.land(head));
    if (!("notice" in closed) || closed.notice === undefined) throw new Error(JSON.stringify(closed));
    const { shown, left } = countConcerns(closed.notice);
    expect(shown).toBeGreaterThan(1);
    expect(shown + left).toBe(12);
    expect(closed.notice.length).toBeLessThanOrEqual(LIMIT);
    expect(closed.notice).toMatch(new RegExp(`${left} more did not fit here\\. \`arc autonomy show ${SLUG}\` lists each with its proposed route\\.$`, "u"));
    const shownBy = await errand.arc(["autonomy", "show", SLUG, "--json"]);
    expect((shownBy.result as { report: string }).report.match(/Concern \d+ of a long run\./gu)).toHaveLength(12);
  }, TIMEOUT);

  it("is closed by arc errand close where its own close stopped, with the landing as the host gives it", async () => {
    const errand = await errandToEnd(), given = await errand.give();
    await errand.add("aaaaaaaa", ENTRIES.concern);
    const head = await errand.work(), landing = await errand.land(head), stray = join(errand.f.cwd, "stray.txt");
    await writeFile(stray, "Not committed\n");
    const before = await errand.stored();
    expect(await errand.closeMerged(head, landing)).toMatchObject({ outcome: "refused", detail: expect.stringContaining("dirty") });
    expect(await errand.stored()).toEqual(before);
    await rm(stray);
    const told = toldBy(await errand.arc(CLOSE));
    expect(await errand.entries()).toMatchObject([{ id: GIVEN }, { id: "aaaaaaaa" }, { kind: "ended", grant: given.id, verb: "arc errand close" }, LANDED(head, landing)]);
    expect(told).toContain(ROUTED);
  }, TIMEOUT);
});

describe("an Errand that arc errand close ends", () => {
  it("names what landed outside the run, and fits the concerns after everything else its result says", async () => {
    const errand = await errandToEnd();
    await errand.give();
    await addManyConcerns(errand);
    const head = await errand.work(), landing = await errand.land(head), told = toldBy(await errand.arc(CLOSE));
    expect((await errand.entries()).at(-1)).toMatchObject(LANDED(head, landing));
    const { shown, left } = countConcerns(told);
    expect(shown).toBeGreaterThan(1);
    expect(shown + left).toBe(12);
    expect(told.length).toBeLessThanOrEqual(LIMIT);
    expect(told).toMatch(/^Finalized merged Errand 'tidy-imports' and retired its identity\. Continue from checkout '[^']+'\.\n\n\*\*Found along the way so far\.\*\*/u);
  }, TIMEOUT);

  it("gives the proof that nothing changed, and says that nothing was published", async () => {
    const errand = await errandToEnd(), given = await errand.give(), head = await errand.git("rev-parse", "HEAD");
    await errand.add("aaaaaaaa", ENTRIES.concern);
    const batches = watchBatches(errand.store), told = toldBy(await errand.arc(CLOSE));
    expect(batches()).toEqual([RUN_WRITES]);
    expect((await errand.entries()).slice(2)).toMatchObject([{ kind: "ended", grant: given.id }, { type: "close", end: "nothing-changed", proof: head }]);
    expect(told).toContain("without a tracked change, so nothing was published");
    expect(told).toContain(ROUTED);
  }, TIMEOUT);

  it("leaves out a concern that the last answered stop has shown", async () => {
    const errand = await errandToEnd();
    await errand.give();
    await errand.add("aaaaaaaa", { ...ENTRIES.concern, text: "Shown at the stop." });
    await errand.add("bbbbbbbb", ENTRIES.gate);
    await errand.add("cccccccc", { ...ENTRIES.goOn, to: "bbbbbbbb" });
    await errand.add("dddddddd", ENTRIES.concern);
    const told = toldBy(await errand.arc(CLOSE));
    expect(told).toContain(`**Found along the way since the last answered stop.** A route is taken only once a person agrees to it.\n\n- ${ROUTED}`);
    expect(told).not.toContain("Shown at the stop");
  }, TIMEOUT);

  it("gives no concern again that the merge ask has shown, where its grant had ended before that", async () => {
    const errand = await errandToEnd(), { id } = await errand.give();
    await errand.add("aaaaaaaa", { ...ENTRIES.concern, text: "Shown at the merge." });
    await errand.add("bbbbbbbb", { ...ENTRIES.ended, grant: id });
    await errand.add("cccccccc", ENTRIES.mergeAsk);
    await errand.add("dddddddd", { ...ENTRIES.approve, to: "cccccccc" });
    await errand.add("eeeeeeee", ENTRIES.concern);
    const told = toldBy(await errand.arc(CLOSE));
    expect(told).toContain(ROUTED);
    expect(told).not.toContain("Shown at the merge");
  }, TIMEOUT);

  it.each<[what: string, setup: (errand: ErrandToEnd) => Promise<unknown>, writes: string[], added: unknown[]]>([
    ["closes the log alone where the grant has ended already", async ({ give, add }) => { const { id } = await give(); await add("eeeeeeee", { ...ENTRIES.ended, grant: id }); },
      ["work-item/record", "work-item/autonomy-log"], [{ type: "close" }]],
    ["ends in the log alone a run that another clone has", ({ give }) => give({ clone: CLONE_IDS[1] }), ["work-item/record", "work-item/autonomy-log"], [{ kind: "ended", grant: GRANT }, { type: "close" }]],
    ["closes the log of an Errand that was merged on a word given ahead, with no grant", ({ add }) => add("aaaaaaaa", ENTRIES.mergeByWord), ["work-item/record", "work-item/autonomy-log"], [{ type: "close" }]],
    ["writes nothing of a run for an Errand whose log shows none", ({ add }) => add("aaaaaaaa", ENTRIES.gate), ["work-item/record"], []],
  ])("%s", async (_what, setup, writes, added) => {
    const errand = await errandToEnd();
    await setup(errand);
    const before = await errand.entries(), grant = await errand.storedGrant(), batches = watchBatches(errand.store);
    toldBy(await errand.arc(CLOSE));
    expect(batches()).toEqual([writes]);
    expect((await errand.entries()).slice(before.length)).toMatchObject(added);
    expect(await errand.entries()).toHaveLength(before.length + added.length);
    expect(await errand.storedGrant()).toEqual(grant);
  }, TIMEOUT);
});

describe("an Errand that is abandoned", () => {
  it("puts its entry back with no grant in the write that ends its run, and owes nothing after it", async () => {
    const errand = await errandToEnd(), given = await errand.give();
    await errand.add("aaaaaaaa", ENTRIES.concern);
    await errand.add("bbbbbbbb", ENTRIES.breakOut);
    await errand.add("cccccccc", ENTRIES.provisional);
    const batches = watchBatches(errand.store), told = toldBy(await errand.arc(ABANDON));
    const [written, ...more] = batches();
    expect(more).toEqual([]);
    expect(written).toEqual(expect.arrayContaining([...RUN_WRITES, "work-item/description", "project-inbox/inbox"]));
    expect(await errand.retired()).toBe(true);
    expect((await listed(errand.h.context, "project")).map(({ id }) => id)).toEqual([CAPTURE]);
    expect((await errand.entries()).slice(4)).toMatchObject([{ kind: "ended", grant: given.id, verb: "arc errand abandon" }, { type: "close", end: "abandoned" }]);
    const personal = await errand.store.list({ family: "personal", kind: "personal/autonomy-grant" });
    expect(personal).toMatchObject({ status: "ok", result: { status: "absent" } });
    expect(told).toContain(ROUTED);
    expect((await errand.arc(["autonomy", "show", SLUG, "--json"])).result).toMatchObject({ grant: { state: "none", because: "ended" }, log: { waiting: [] } });
  }, TIMEOUT);
});

describe("an Errand that is left", () => {
  it.each(["paused", "awaiting-merge"] as const)("as %s keeps its grant, its log and what is owed", async state => {
    const errand = await errandToEnd();
    await errand.give();
    await errand.add("aaaaaaaa", ENTRIES.concern);
    await errand.add("bbbbbbbb", ENTRIES.breakOut);
    await errand.add("cccccccc", ENTRIES.provisional);
    const head = await errand.work();
    await errand.answerAsHost([{ number: PULL_REQUEST, state: "OPEN", baseRefName: "main", headRefName: errand.branch, headRefOid: head, reviewDecision: "" }]);
    const before = await errand.stored(), batches = watchBatches(errand.store);
    toldBy(await errand.arc(["errand", "leave", SLUG, "--state", state, "--json"]));
    expect(batches()).toEqual([["work-item/record"]]);
    expect(await errand.stored()).toEqual(before);
    expect((await errand.arc(["autonomy", "show", SLUG, "--json"])).result).toMatchObject({ grant: { state: expect.stringMatching(/in-force|suspended/u) }, log: { waiting: [{ entry: "bbbbbbbb" }, { entry: "cccccccc" }] } });
  }, TIMEOUT);
});

/** land the Errand's work on the host, so that a close which fails can be run again */
const landed = async ({ work, land }: ErrandToEnd): Promise<unknown> => land(await work());
/** the two ends that one test takes in turn, each with the words its result starts with and what it needs first */
const ENDS = [["close", CLOSE, /^Finalized merged Errand/u, landed], ["abandon", ABANDON, /^Abandoned Errand/u, async () => Promise.resolve()]] as const;

describe.each(ENDS)("the batch of arc errand %s", (_name, command, done, prepare) => {
  it("retires nothing and ends nothing where it is refused", async () => {
    const errand = await errandToEnd();
    await errand.give();
    await prepare(errand);
    const before = await errand.stored(), batch = errand.store.batch.bind(errand.store), spy = vi.spyOn(errand.store, "batch").mockImplementation(async input =>
      input.writes.some(write => write.action === "put" && write.placement?.kind === "completed") ? Promise.resolve({ status: "refused", refusal: { code: "record-malformed", class: "recoverable",
        reference: errand.log, rule: "test", condition: "The disk is full.", remedy: { text: "Free some space." } } }) : batch(input));
    expect(await errand.arc(command)).toMatchObject({ exitCode: 1, result: { outcome: "refused", recommendedPromptText: expect.stringContaining("The disk is full.") } });
    expect(await errand.retired()).toBe(false);
    expect(await errand.stored()).toEqual(before);
    // the same command goes through once the store takes writes again
    spy.mockRestore();
    expect(toldBy(await errand.arc([...command, ...await confirming(errand, command)]))).toMatch(done);
    expect((await errand.entries()).slice(1)).toMatchObject([{ kind: "ended" }, { type: "close" }]);
  }, TIMEOUT);

  it("is planned again over what the log holds by then, where an entry reaches it just before", async () => {
    const errand = await errandToEnd();
    await errand.give();
    await prepare(errand);
    const told = toldBy(await errand.arc(command, { store: hearing(errand.store, ...command === CLOSE ? [async () => Promise.resolve()] : [], () => errand.add("aaaaaaaa", ENTRIES.concern)) }));
    expect(await errand.entries()).toMatchObject([{ id: GIVEN }, { id: "aaaaaaaa" }, { kind: "ended" }, { type: "close" }]);
    expect(told).toContain(ROUTED);
  }, TIMEOUT);

  it.each<[what: string, setup: (errand: ErrandToEnd) => Promise<unknown>, said: RegExp]>([
    ["a newer build wrote the grant", async ({ give, add, grant, h }) => {
      await give();
      await add("aaaaaaaa", ENTRIES.concern);
      const newer: Store = createRefStore({ ...h.fixture.ports, registry: createKindRegistry(PRODUCTION_REGISTRATIONS.filter(({ kind }) => !kind.endsWith("/autonomy-grant"))) });
      await put(newer, grant, newerGrant(3));
    }, /This version of ARC can't read the autonomy grant of tidy-imports, so the grant and its log were left as they are\. The run ended with the Errand/u],
    ["the log holds an entry of a newer build", async ({ give, add, store, log, text }) => {
      await give();
      await add("aaaaaaaa", ENTRIES.concern);
      await put(store, log, `${await text() ?? ""}\n${strangeEntry("ffffffff", "{\"type\":\"stop\",\"kind\":\"later\"}")}`);
    }, /The autonomy log of tidy-imports holds an entry that this version of ARC does not know, so the log and any grant were left as they are\. The run ended with the Errand/u],
  ])("goes ahead where %s, leaves both records as they are, and says so", async (_what, setup, said) => {
    const errand = await errandToEnd();
    await setup(errand);
    await prepare(errand);
    const before = await errand.stored(), told = toldBy(await errand.arc(command));
    expect(await errand.retired()).toBe(true);
    expect(await errand.stored()).toEqual(before);
    expect(told).toMatch(done);
    expect(told).toMatch(said);
    expect(told).toContain(ROUTED);
  }, TIMEOUT);

  it("writes what it writes today for an Errand with no grant and no log, and reads for a run once", async () => {
    const errand = await errandToEnd();
    await prepare(errand);
    const batches = watchBatches(errand.store), reads = vi.spyOn(errand.store, "readMany"), told = toldBy(await errand.arc(command));
    expect(batches()).toEqual(command === CLOSE ? [["work-item/record"], ["work-item/record"]] : [["work-item/record", "project-inbox/inbox", "work-item/description", "project-inbox/routing-receipt"]]);
    expect(await errand.stored()).toEqual([null, null]);
    expect(told).not.toMatch(/autonomy|found along/iu);
    const forRun = reads.mock.calls.filter(([{ references }]) => references.some(({ kind }) => kind.startsWith("work-item/autonomy-")));
    expect(forRun.map(([{ references }]) => references.map(({ kind }) => kind))).toEqual([["work-item/autonomy-grant", "work-item/autonomy-log"]]);
  }, TIMEOUT);
});

/** the confirmation that an end asks for once its checkout has let the Errand go */
async function confirming({ arc }: ErrandToEnd, command: readonly string[]): Promise<string[]> {
  const asked = (await arc(command)).result as { outcome: string; generation?: string };
  return asked.outcome === "confirmation-required" && asked.generation !== undefined ? ["--confirm-foreign-generation", asked.generation] : [];
}
