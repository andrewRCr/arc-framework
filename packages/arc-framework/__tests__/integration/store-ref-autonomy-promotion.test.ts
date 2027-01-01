/** an Errand that becomes a design unit, which settles first what its run still owes an answer to, and then ends the run */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ENTRIES, strangeEntry } from "../fixtures/autonomy-log.js";
import { CALL_LIMIT } from "../helpers/call-limit.js";
import { errandToEnd, GIVEN, PULL_REQUEST, SLUG, toldBy, type ErrandToEnd } from "../helpers/store/errand-to-end.js";
import { watchBatches } from "../helpers/store/run-errand.js";
import { CLONE_IDS, newerGrant, put } from "../helpers/store/shared-errand.js";
import { PRODUCTION_REGISTRATIONS } from "../../src/lib/store/kinds/registrations.js";
import { createKindRegistry } from "../../src/lib/store/index.js";
import { createRefStore } from "../../src/lib/store/create.js";

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const TIMEOUT = 8 * CALL_LIMIT, NAME = "wider-work", LIMIT = 4_096;
const PROMOTE = ["errand", "promote", SLUG, "--name", NAME, "--type", "feat", "--floor", "scale", "--class", "Light", "--json"];
const DECISION = "bbbbbbbb", STOP = "cccccccc";
const answer = ({ arc }: ErrandToEnd, entry: string, choice: string, words: string) => arc(["autonomy", "answer", entry, choice, "--words", "-", "--json"], { stdin: words });

/** ask for the promotion and give the text of its refusal, which has to have written nothing */
async function refusedPromotion(errand: ErrandToEnd): Promise<string> {
  const before = await errand.stored(), batches = watchBatches(errand.store), ran = await errand.arc(PROMOTE);
  expect(ran, ran.stdout + ran.stderr).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "promotion-source-invalid" } });
  expect(batches()).toEqual([]);
  expect(await errand.stored()).toEqual(before);
  expect(await errand.git("branch", "--show-current")).toBe(errand.branch);
  vi.mocked(errand.store.batch).mockRestore();
  return (ran.result as { recommendedPromptText: string }).recommendedPromptText;
}

describe("the promotion of an Errand that runs under a grant", () => {
  it("is refused while a decision has no answer, and made after it, with the run ended in its own write", async () => {
    const errand = await errandToEnd(), given = await errand.give();
    await errand.add("aaaaaaaa", ENTRIES.concern);
    await errand.add(DECISION, ENTRIES.provisional);
    const told = await refusedPromotion(errand);
    expect(told).toContain("The order of groups was open. Undecided: How groups are ordered. Chosen: By path. Set aside: By length.");
    for (const choice of ["confirm", "reverse"]) expect(told).toContain(`\`arc autonomy answer ${DECISION} ${choice} --words -\``);
    expect(told).toContain(PROMOTE.join(" "));

    expect(await answer(errand, DECISION, "confirm", "By path is right.")).toMatchObject({ exitCode: 0 });
    const batches = watchBatches(errand.store), promoted = toldBy(await errand.arc(PROMOTE));
    expect(batches()).toEqual([["work-item/meta", "work-item/autonomy-grant", "work-item/autonomy-log"]]);
    const entries = await errand.entries();
    expect(entries.slice(4)).toMatchObject([{ kind: "ended", grant: given.id, verb: "arc errand promote" }, { type: "close", end: "promoted" }]);
    expect(await errand.storedGrant()).toMatchObject({ grant: { id: given.id, generation: entries[4]?.id } });
    expect(promoted).toContain("**The linter reads each file twice.** Proposed route: the project inbox");
  }, TIMEOUT);

  it("is refused while a stop has no answer", async () => {
    const errand = await errandToEnd();
    await errand.give();
    await errand.add(STOP, { ...ENTRIES.overlap });
    const told = await refusedPromotion(errand);
    expect(told).toContain("Publication waits for a person. Recommended: Wait for the other change to land.");
    for (const choice of ["go-on", "end"]) expect(told).toContain(`\`arc autonomy answer ${STOP} ${choice} --words -\``);
  }, TIMEOUT);

  it("is not made by the answer that reverses a decision and asks for it, until the log says what was done", async () => {
    const errand = await errandToEnd();
    await errand.give();
    await errand.add(DECISION, ENTRIES.provisional);
    expect(await answer(errand, DECISION, "reverse", "By length, and then promote it.")).toMatchObject({ exitCode: 0 });
    // another session has only the records to go by, and each that runs the command before the correction reads the same
    const told = await refusedPromotion(errand);
    expect(told).toContain("The order of groups was open. The answer: By length, and then promote it.");
    const request = /`(\{"schemaVersion":1[^`]+\})`/u.exec(told)?.[1];
    if (request === undefined) throw new Error(told);
    expect(told).toContain("`arc autonomy note -`");
    expect(await refusedPromotion(errand)).toBe(told);

    // the request works as it is printed, once it says what was done
    expect(await errand.arc(["autonomy", "note", "-", "--json"], { stdin: request.replace("<what was done>", "Ordered them by length.") })).toMatchObject({ exitCode: 0 });
    toldBy(await errand.arc(PROMOTE));
    expect((await errand.entries()).slice(3)).toMatchObject([{ kind: "correction", reverses: DECISION }, { kind: "ended" }, { type: "close", end: "promoted" }]);
  }, TIMEOUT);

  it("leaves a design unit at today's stops, whose record shows the whole log", async () => {
    const errand = await errandToEnd();
    await errand.give();
    await errand.add("aaaaaaaa", ENTRIES.signal);
    toldBy(await errand.arc(PROMOTE));
    expect(await errand.arc(["autonomy", "set", "task", "--json"])).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "design-unit" } });
    const shown = await errand.arc(["autonomy", "show", NAME, "--json"]);
    expect(shown, shown.stdout).toMatchObject({ exitCode: 0, result: { level: null, workItem: { kind: "design-unit", name: NAME, finished: false }, grant: { state: "none", because: "ended" },
      log: { waiting: [], entries: [{ id: GIVEN }, { id: "aaaaaaaa" }, { entry: { kind: "ended" } }, { entry: { type: "close", end: "promoted" } }] } } });
    const { report } = shown.result as { report: string };
    for (const part of ["No level applies to a design unit yet.", "Close: promoted", "A test file outside the concern changed with it."]) expect(report).toContain(part);
  }, TIMEOUT);

  it("counts what its refusal can't hold, and names the command that shows it", async () => {
    const errand = await errandToEnd();
    await errand.give();
    for (let number = 1; number <= 9; number += 1) await errand.add(`b000000${number}`, { ...ENTRIES.provisional, text: `Point ${number} was open.`, undecided: "How groups are ordered. ".repeat(20) });
    const told = await refusedPromotion(errand), shown = told.match(/Point \d was open\./gu)?.length ?? 0;
    expect(told.length).toBeLessThanOrEqual(LIMIT);
    expect(shown).toBeGreaterThan(1);
    expect(told).toContain(`${9 - shown} more did not fit here. \`arc autonomy show ${SLUG}\` lists each.`);
    expect(told).toContain(PROMOTE.join(" "));
  }, TIMEOUT);
});

describe("a promotion where a record can't be read", () => {
  it("is made where a newer build wrote the grant, leaves both records as they are, and says so", async () => {
    const errand = await errandToEnd();
    await errand.give();
    await put(createRefStore({ ...errand.h.fixture.ports, registry: createKindRegistry(PRODUCTION_REGISTRATIONS.filter(({ kind }) => !kind.endsWith("/autonomy-grant"))) }), errand.grant, newerGrant(3));
    const before = await errand.stored(), told = toldBy(await errand.arc(PROMOTE));
    expect(await errand.stored()).toEqual(before);
    expect(told).toMatch(/^Promoted Errand 'tidy-imports'.*This version of ARC can't read the autonomy grant of tidy-imports/u);
  }, TIMEOUT);

  it("is refused where the log holds an entry of a newer build, since that can be a question", async () => {
    const errand = await errandToEnd();
    await errand.give();
    await put(errand.store, errand.log, `${await errand.text() ?? ""}\n${strangeEntry("ffffffff", "{\"type\":\"stop\",\"kind\":\"later\"}")}`);
    expect(await refusedPromotion(errand)).toMatch(/holds an entry that this version of ARC does not know, so it can't tell whether an answer is still owed\..*update this checkout's ARC CLI/su);
  }, TIMEOUT);
});

it("writes what it writes today for an Errand that never had a grant", async () => {
  const errand = await errandToEnd(), batches = watchBatches(errand.store), reads = vi.spyOn(errand.store, "readMany"), told = toldBy(await errand.arc(PROMOTE));
  expect(batches()).toEqual([["work-item/meta"]]);
  expect(await errand.stored()).toEqual([null, null]);
  expect(told).toBe(`Promoted Errand '${SLUG}' to 'feat/${NAME}' and settled its exact originating generation.`);
  expect(reads.mock.calls.filter(([{ references }]) => references.some(({ kind }) => kind.startsWith("work-item/autonomy-")))).toHaveLength(1);
}, TIMEOUT);

describe("the promotion of an Errand that was left as awaiting its merge", () => {
  /** leave the Errand with its change request open, and close that request on the host without merging it */
  async function leftErrand(setup: (errand: ErrandToEnd) => Promise<unknown>) {
    const errand = await errandToEnd();
    await setup(errand);
    const head = await errand.work(), pull = { number: PULL_REQUEST, url: `https://github.com/owner/repo/pull/${PULL_REQUEST}`, state: "OPEN", baseRefName: "main", headRefName: errand.branch,
      headRefOid: head, reviewDecision: "", isCrossRepository: false };
    await errand.answerAsHost([pull]);
    toldBy(await errand.arc(["errand", "leave", SLUG, "--state", "awaiting-merge", "--json"]));
    await errand.answerAsHost([{ ...pull, state: "CLOSED" }]);
    return errand;
  }

  it("resumes the Errand before it is refused, since an answer can be recorded nowhere else", async () => {
    const errand = await leftErrand(async ({ give, add }) => { await give({ clone: CLONE_IDS[1] }); await add(DECISION, ENTRIES.provisional); });
    // no other command takes the Errand up again while its change request is closed
    expect(await answer(errand, DECISION, "confirm", "By path.")).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "no-errand" } });
    expect(await errand.arc(["errand", "open", SLUG, "--json"])).toMatchObject({ exitCode: 1, result: { outcome: "refused" } });

    const refused = await errand.arc(PROMOTE), { recommendedPromptText: told } = refused.result as { recommendedPromptText: string };
    expect(refused).toMatchObject({ exitCode: 1, result: { outcome: "refused" } });
    expect(told).toContain(`The Errand is open again in '${errand.f.cwd}'`);
    expect(told).toContain(`Its run is in this clone now, and no longer in the clone ${CLONE_IDS[1]}.`);
    expect((await errand.entries()).map(entry => "kind" in entry ? entry.kind : entry.type)).toEqual(["given", "provisional", "moved"]);
    expect(await answer(errand, DECISION, "confirm", "By path.")).toMatchObject({ exitCode: 0 });
    toldBy(await errand.arc(PROMOTE));
    expect((await errand.entries()).slice(4)).toMatchObject([{ kind: "ended" }, { type: "close", end: "promoted" }]);
  }, TIMEOUT);

  it("says so where the grant can't be taken along", async () => {
    const errand = await leftErrand(async ({ give, grant, h }) => {
      await give({ clone: CLONE_IDS[1] });
      await put(createRefStore({ ...h.fixture.ports, registry: createKindRegistry(PRODUCTION_REGISTRATIONS.filter(({ kind }) => !kind.endsWith("/autonomy-grant"))) }), grant, newerGrant(3));
    });
    const before = await errand.stored(), told = toldBy(await errand.arc(PROMOTE));
    expect(told).toContain(`This version of ARC can't read the autonomy grant of ${SLUG}, so the grant and its log were left as they are.`);
    expect(await errand.stored()).toEqual(before);
  }, TIMEOUT);
});
