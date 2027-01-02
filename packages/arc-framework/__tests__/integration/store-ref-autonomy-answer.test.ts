/** a person's answers in real clones: which are taken, what each one writes, and what the run does next */
import { describe, expect, it } from "vitest";
import { answerTo, ENTRIES, strangeEntry } from "../fixtures/autonomy-log.js";
import { errandToRaise } from "../helpers/store/errand-to-raise.js";
import { GIVEN, hearing, runErrand, watchBatches, type Client, type RunErrand } from "../helpers/store/run-errand.js";
import { CLONE_IDS, configure, descriptionOf, newerBuild, newerGrant, put, TWO_CLONES_MS } from "../helpers/store/shared-errand.js";
import { answerOnRun, type AnswerResult, type PersonAnswer } from "../../src/lib/autonomy/answer.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { MAX_AUTONOMY_ENTRY_CHARS, type AutonomyEntry } from "../../src/lib/store/kinds/autonomy-log/index.js";

const STOP = "11111111", OTHER = "22222222", LATER = "33333333";
type Said = Partial<PersonAnswer>;
const answer = (errand: Pick<RunErrand, "input">, client: Client, choice: string, said: Said = {}, changes?: Parameters<RunErrand["input"]>[1]): Promise<AnswerResult> =>
  answerOnRun(errand.input(client, changes), { entry: STOP, choice, words: "As you say.", changedDirection: false, surprise: null, completePass: null, ...said });
function answered(result: AnswerResult): Extract<AnswerResult, { outcome: "answered" }> {
  if (result.outcome !== "answered") throw new Error(`No answer was recorded: ${JSON.stringify(result)}`);
  return result;
}
const commandsFor = (id: string, ...choices: string[]) => choices.map(choice => ({ choice, command: ["arc", "autonomy", "answer", id, choice, "--words", "-"] }));
/** an Errand with a run, and one entry that waits for an answer */
async function asked(entry: AutonomyEntry) {
  const errand = await runErrand(), { h: { a } } = errand, grant = await errand.give(a);
  await errand.add(a, STOP, entry);
  return { ...errand, grantRecord: errand.grant, a, grant };
}

describe("an answer that its entry offers", () => {
  it.each<[what: string, entry: AutonomyEntry, choice: string, next: RegExp]>([
    ["a break-out", ENTRIES.breakOut, "go-on", /^Do what the person said, then go on under the same grant\.$/u],
    ["an ask no boundary made", ENTRIES.design, "go-on", /go on under the same grant/u],
    ["fixes to make", ENTRIES.findings, "approve", /^The person approved the fixes\. Make them, then go on under the same grant\. Their commit, its review and its publication each go by that grant/u],
    ["fixes to leave", ENTRIES.findings, "go-on", /^Do what the person said, then go on under the same grant\.$/u],
    ["a held commit", ENTRIES.progress, "approve", /approved this act/u],
    ["a merge ask", ENTRIES.mergeAsk, "approve", /approved this exact merge request/u],
    ["a merge ask that wants something else first", ENTRIES.mergeAsk, "go-on", /^This answer gives no merge\. Do what the person said first/u],
    ["a decision to keep", ENTRIES.provisional, "confirm", /^The decision stands/u],
    ["a decision to undo", ENTRIES.provisionalHeld, "reverse", /^Make the correction before anything else\./u],
  ])("is logged with the person's words, and changes nothing else: %s", async (_what, entry, choice, next) => {
    const errand = await asked(entry), { a } = errand, [grant] = await errand.stored(a), wrote = watchBatches(a.store);
    const result = answered(await answer(errand, a, choice, { words: "Yes.\nGo on." }));
    const logged = { id: result.answer.id, type: "answer", to: STOP, choice, text: "Yes.\nGo on.", changedDirection: false, surprise: null };
    expect(result).toMatchObject({ ended: null, grant: null, written: [logged], generation: GIVEN, next: expect.stringMatching(next), waiting: [] });
    expect(result.answer).toEqual(logged);
    expect((await errand.entriesOf(a)).slice(2)).toEqual([logged]);
    // so an answer to a merge ask gives no later merge either: the grant hands over what it did before
    expect(wrote()).toEqual([["work-item/autonomy-log"]]);
    expect((await errand.stored(a))[0]).toEqual(grant);
    expect(await errand.standing(a)).toMatchObject({ state: "in-force", owed: { unansweredStops: [], owedDecisions: [] }, release: { generation: GIVEN } });
  });
  it("says what a yes to a look's fixes covers by what has become of the grant since", async () => {
    const errand = await asked(ENTRIES.findings), { a, grant } = errand;
    await errand.add(a, OTHER, { ...ENTRIES.suspended, grant: grant.id });
    const { next } = answered(await answer(errand, a, "approve"));
    expect(next).toMatch(/^The person approved the fixes\. Make them once the run can go on\. The grant is suspended, so nothing is released/u);
    const ended = await asked(ENTRIES.findings);
    await ended.add(ended.a, OTHER, { ...ENTRIES.ended, grant: ended.grant.id });
    expect(answered(await answer(ended, ended.a, "approve"))).toMatchObject({ generation: null, next: `The person approved the fixes. Make them in one commit on top of ${ENTRIES.findings.head}. This answer covers that commit, the review it owes and its publication. A second commit is asked about.` });
  });
  it("records a change of direction, a surprise and another complete pass where the person named them", async () => {
    const errand = await asked(ENTRIES.gate), { a } = errand;
    const result = answered(await answer(errand, a, "go-on", { changedDirection: true, surprise: "The order was never written down.", completePass: "One more by the delegated reader." }));
    expect((await errand.entriesOf(a)).at(-1)).toMatchObject({ changedDirection: true, surprise: "The order was never written down.", completePass: "One more by the delegated reader." });
    expect(result.next).toContain("another complete pass");
  });
  it("gives no merge and no promotion with a reversal, and owes the correction", async () => {
    const errand = await asked(ENTRIES.provisional), { a } = errand;
    const { next } = answered(await answer(errand, a, "reverse", { words: "By length. And merge it." }));
    expect(next).toContain(`as a correction with reverses set to ${STOP}`);
    expect(next).toContain("This answer gives no merge and no promotion.");
    expect(await errand.standing(a)).toMatchObject({ owed: { owedDecisions: [], reversals: [{ of: STOP, done: [] }] } });
  });
  it("gives no merge where the person wants another pass of review first, or reversed a decision with it, and says what comes first", async () => {
    for (const reversed of [false, true]) {
      const errand = await asked({ ...ENTRIES.mergeAsk, decision: reversed }), { a } = errand;
      if (reversed) {
        await errand.add(a, OTHER, ENTRIES.provisional);
        const { next } = answered(await answer(errand, a, "reverse", { entry: OTHER }));
        expect(next).toContain(`The merge ask ${STOP} takes its own answer before the correction can be committed. Record go-on there`);
      }
      expect(answered(await answer(errand, a, "approve", reversed ? {} : { completePass: "One more by the delegated reader." })).next).toMatch(/^This answer gives no merge\. Do what the person said first, [^.]*\. Then ask the merge boundary again/u);
    }
  });
  it("says what still waits after it", async () => {
    const errand = await asked(ENTRIES.breakOut), { a } = errand;
    await errand.add(a, OTHER, ENTRIES.provisional);
    await errand.add(a, LATER, ENTRIES.gate);
    const { next, waiting } = answered(await answer(errand, a, "go-on"));
    expect(waiting).toEqual([{ entry: LATER, about: ENTRIES.gate.reason, answers: commandsFor(LATER, "go-on", "end") },
      { entry: OTHER, about: ENTRIES.provisional.text, answers: commandsFor(OTHER, "confirm", "reverse") }]);
    expect(next).toContain("nothing is released before the other stop has its answer");
  });
  it("says that a grant that can't be used still releases nothing", async () => {
    const errand = await asked(ENTRIES.breakOut), { a } = errand;
    await errand.add(a, OTHER, { ...ENTRIES.suspended, grant: errand.grant.id });
    expect(answered(await answer(errand, a, "go-on"))).toMatchObject({ generation: null, next: expect.stringContaining("nothing is released") });
  });
});

describe("an answer that is not taken", () => {
  it.each<[entry: AutonomyEntry, given: string, offered: string[]]>([
    [ENTRIES.breakOut, "approve", ["go-on", "end"]], [ENTRIES.progress, "go-on", ["approve", "end"]], [ENTRIES.mergeAsk, "confirm", ["approve", "go-on", "end"]],
    [ENTRIES.suspension, "go-on", ["resume", "end"]], [ENTRIES.provisional, "end", ["confirm", "reverse"]], [ENTRIES.design, "maybe", ["go-on", "end"]],
  ])("gives those its entry offers as commands, and writes nothing (case %#)", async (entry, given, offered) => {
    const errand = await asked(entry), { a } = errand, before = await errand.stored(a);
    expect(await answer(errand, a, given)).toMatchObject({ outcome: "refused", reason: "not-offered", condition: expect.stringContaining(given), offered: commandsFor(STOP, ...offered) });
    expect(await errand.stored(a)).toEqual(before);
  });
  it.each<[what: string, entry: AutonomyEntry, first: string, second: string]>([
    ["a stop", ENTRIES.breakOut, "go-on", "end"], ["a decision", ENTRIES.provisional, "confirm", "reverse"]])(
    "shows the one that is there already: %s", async (_what, entry, first, second) => {
      const errand = await asked(entry), { a } = errand, { answer: given } = answered(await answer(errand, a, first, { words: "Keep it." })), before = await errand.stored(a);
      for (const choice of [first, second, "maybe"]) expect(await answer(errand, a, choice)).toMatchObject({ outcome: "refused", reason: "already-answered", answered: [given] });
      expect(await errand.stored(a)).toEqual(before);
    });
  it("names what does wait, where the entry named takes no answer or is not there", async () => {
    const errand = await asked(ENTRIES.breakOut), { a } = errand, before = await errand.stored(a), waiting = [{ entry: STOP }];
    expect(await answer(errand, a, "go-on", { entry: "99999999" })).toMatchObject({ outcome: "refused", reason: "no-such-entry", waiting });
    expect(await answer(errand, a, "go-on", { entry: GIVEN })).toMatchObject({ outcome: "refused", reason: "takes-no-answer", waiting });
    expect(await errand.stored(a)).toEqual(before);
  });
  it("is turned down where it is too long for the log, with what to shorten", async () => {
    const errand = await asked(ENTRIES.breakOut), { a } = errand, before = await errand.stored(a);
    expect(await answer(errand, a, "go-on", { words: "x".repeat(MAX_AUTONOMY_ENTRY_CHARS) })).toMatchObject({ outcome: "refused", reason: "entry-too-long",
      remedy: { text: expect.stringContaining("`--words`") } });
    expect(await errand.stored(a)).toEqual(before);
  });
});

/** an Errand whose run was suspended, with the stop that showed it */
async function suspended() {
  const errand = await asked(ENTRIES.suspension);
  await errand.add(errand.a, OTHER, { ...ENTRIES.suspended, grant: errand.grant.id, coordinates: ["ceiling"] });
  return errand;
}
const lowerCeiling = (root: string) => configure(root, { "autonomy.ceiling": "task" });

describe("an answer that lets a suspended run go on", () => {
  it("keeps the person's words, and puts the grant at a new generation in the same batch", async () => {
    const errand = await suspended(), { a, grant } = errand, wrote = watchBatches(a.store);
    const said = { words: "Yes. I had not meant to lower it.", changedDirection: true, surprise: "It holds a run that stands.", completePass: "One more by the delegated reader." };
    const result = answered(await answer(errand, a, "resume", said)), [spoken, resumed] = (await errand.entriesOf(a)).slice(3);
    expect(wrote()).toEqual([["work-item/autonomy-grant", "work-item/autonomy-log"]]);
    expect(spoken).toEqual({ id: result.answer.id, type: "answer", to: STOP, choice: "resume", text: said.words, changedDirection: true, surprise: said.surprise, completePass: said.completePass });
    expect(resumed).toMatchObject({ type: "change", kind: "resumed", grant: grant.id, answers: OTHER, verb: "arc autonomy answer" });
    expect(result).toMatchObject({ answer: spoken, written: [spoken, resumed], ended: null, grant: { id: grant.id, generation: resumed?.id }, generation: resumed?.id, waiting: [], next: expect.stringMatching(/^The run goes on under the same grant/u) });
    expect(result.next).not.toMatch(/suspended|nothing is released/u);
    expect(await errand.standing(a)).toMatchObject({ state: "in-force", release: { generation: resumed?.id }, records: { grant: { grant: { ...grant, generation: resumed?.id } } } });
  });
  it("settles every suspension that is open and every stop that showed one, and leaves another stop owed", async () => {
    const errand = await suspended(), { a, grant } = errand;
    await errand.add(a, LATER, { ...ENTRIES.suspended, grant: grant.id, coordinates: ["owner"] });
    await errand.add(a, "44444444", ENTRIES.suspension);
    await errand.add(a, "55555555", ENTRIES.breakOut);
    const result = answered(await answer(errand, a, "resume", { entry: "44444444" }));
    expect(result.answer).toMatchObject({ to: "44444444", choice: "resume" });
    expect(result.written).toMatchObject([{ type: "answer", to: STOP }, { type: "answer", to: "44444444" }, { kind: "resumed", answers: OTHER }, { kind: "resumed", answers: LATER }]);
    expect(result).toMatchObject({ grant: { id: grant.id }, generation: null, waiting: [{ entry: "55555555" }], next: expect.stringContaining("nothing is released before the other stop has its answer") });
    expect(await errand.standing(a)).toMatchObject({ state: "in-force", owed: { unansweredStops: [{ id: "55555555" }], openSuspensions: [] } });
  });
  it("is refused while something is still changed, with nothing written, and the answer offered instead ends the run", async () => {
    const errand = await suspended(), { a, grant } = errand;
    await lowerCeiling(a.root);
    const before = await errand.stored(a), refused = await answer(errand, a, "resume");
    expect(refused).toMatchObject({ outcome: "refused", reason: "still-changed", condition: expect.stringContaining("the project's autonomy.ceiling"), offered: commandsFor(STOP, "end"),
      remedy: { text: expect.stringMatching(/^Put that back, or run arc autonomy set merge-ready .* After a new run is approved, this stop still takes its own answer: arc autonomy answer 11111111 resume --words -$/u) } });
    expect(await errand.stored(a)).toEqual(before);
    expect(answered(await answer(errand, a, "end"))).toMatchObject({ ended: { grants: [grant.id] } });
  });
  it.each<[what: string, setup: (errand: Awaited<ReturnType<typeof suspended>>) => Promise<unknown>, reason: string]>([
    ["the log holds an entry this build does not know", async ({ a, log, text }) => put(a.store, log, `${await text(a) ?? ""}\n${strangeEntry("99999999", "{}")}`), "log-unreadable"],
    ["the grant has ended", ({ a, grant, add }) => add(a, LATER, { ...ENTRIES.ended, grant: grant.id }), "not-suspended"],
  ])("is refused where %s, with nothing written and what can be answered", async (_what, setup, reason) => {
    const errand = await suspended(), { a } = errand;
    await setup(errand);
    const before = await errand.stored(a);
    expect(await answer(errand, a, "resume")).toMatchObject({ outcome: "refused", reason, offered: commandsFor(STOP, "end") });
    expect(await errand.stored(a)).toEqual(before);
  });
  it("names the option to shorten, as every other answer does", async () => {
    const errand = await suspended(), { a } = errand, before = await errand.stored(a);
    const refused = await answer(errand, a, "resume", { surprise: "x".repeat(MAX_AUTONOMY_ENTRY_CHARS) });
    expect(refused).toMatchObject({ outcome: "refused", reason: "entry-too-long", remedy: { text: expect.stringContaining(`\`--surprise\` (${MAX_AUTONOMY_ENTRY_CHARS} characters)`) } });
    expect(refused).not.toHaveProperty("offered");
    expect(await errand.stored(a)).toEqual(before);
  });
  it("is never written again by itself where a record changed first, since it hands over authority", async () => {
    const errand = await suspended(), { a } = errand, store = hearing(a.store, () => errand.add(a, LATER, ENTRIES.signal));
    const refused = await answer(errand, a, "resume", {}, { store });
    expect(refused).toMatchObject({ outcome: "refused", reason: "records-changed", remedy: { text: "Run the same command again." } });
    expect(refused).not.toHaveProperty("offered");
    expect((await errand.entriesOf(a)).map(({ id }) => id)).toEqual([GIVEN, STOP, OTHER, LATER]);
    answered(await answer(errand, a, "resume"));
  });
});

/** an Errand whose run was suspended, with each stop that showed it, and whose concern has changed for good */
async function changedForGood(...stops: string[]) {
  const errand = await errandToRaise(), { h: { a } } = errand, { grant: first } = await errand.give(a);
  await put(a.store, errand.description, descriptionOf("Sort the exports too."));
  await errand.add(a, OTHER, { ...ENTRIES.suspended, grant: first.id, coordinates: ["concern"] });
  for (const stop of stops) await errand.add(a, stop, ENTRIES.suspension);
  const input: RunErrand["input"] = ({ root, exec, store }, changes = {}) => ({ store, checkoutRoot: root, exec, identity: SlugSchema.parse("andrew"), ...errand.drawing, ...changes });
  return { ...errand, a, first, input };
}

describe("a suspension's stop that outlives the grant it was about", () => {
  it("is answered once a new run is approved, with the answer alone, and then the new grant releases", async () => {
    const errand = await changedForGood(STOP), { a, first } = errand, suspended = await errand.stored(a);
    expect(await answer(errand, a, "resume")).toMatchObject({ outcome: "refused", reason: "still-changed", remedy: { text: expect.stringContaining(`arc autonomy answer ${STOP} resume --words -`) } });
    expect(await errand.stored(a)).toEqual(suspended);
    const { grant } = await errand.give(a), [stored] = await errand.stored(a), before = await errand.entries(a), wrote = watchBatches(a.store);
    expect(grant.id).not.toBe(first.id);
    const result = answered(await answer(errand, a, "resume", { words: "Yes, under the new one." }));
    expect(wrote()).toEqual([["work-item/autonomy-log"]]);
    expect((await errand.stored(a))[0]).toEqual(stored);
    expect((await errand.entries(a)).slice(before.length)).toEqual([{ id: result.answer.id, type: "answer", to: STOP, choice: "resume", text: "Yes, under the new one.", changedDirection: false, surprise: null }]);
    expect(result).toMatchObject({ written: [result.answer], ended: null, grant: null, generation: grant.generation, waiting: [],
      next: `The run goes on under the grant in force, ${grant.id}, at its generation ${grant.generation}. Ask again where it stopped.` });
    expect(await errand.standing(a)).toMatchObject({ state: "in-force", release: { generation: grant.generation }, owed: { unansweredStops: [] } });
  });
  it("takes an answer of its own where two wait, and nothing is released before both have one", async () => {
    const errand = await changedForGood(STOP, LATER), { a } = errand, { grant } = await errand.give(a);
    const one = answered(await answer(errand, a, "resume"));
    expect(one).toMatchObject({ written: [{ to: STOP }], generation: null, waiting: [{ entry: LATER, answers: commandsFor(LATER, "resume", "end") }],
      next: `The run goes on under the grant in force, ${grant.id}. Ask again where it stopped. Another stop waits, and nothing is released before the other stop has its answer.` });
    expect(await errand.standing(a)).toMatchObject({ owed: { unansweredStops: [{ id: LATER }] } });
    expect(answered(await answer(errand, a, "resume", { entry: LATER }))).toMatchObject({ written: [{ to: LATER }], generation: grant.generation, waiting: [], next: expect.stringContaining(grant.generation) });
    expect(await errand.standing(a)).toMatchObject({ release: { generation: grant.generation }, owed: { unansweredStops: [] } });
  });
  it("resumes the new grant where that one has been suspended since", async () => {
    const errand = await changedForGood(STOP), { a } = errand, { grant } = await errand.give(a);
    await errand.add(a, LATER, { ...ENTRIES.suspended, grant: grant.id, coordinates: ["ceiling"] });
    await lowerCeiling(a.root);
    expect(await answer(errand, a, "resume")).toMatchObject({ outcome: "refused", reason: "still-changed" });
    await configure(a.root);
    const wrote = watchBatches(a.store), result = answered(await answer(errand, a, "resume"));
    expect(wrote()).toEqual([["work-item/autonomy-grant", "work-item/autonomy-log"]]);
    expect(result).toMatchObject({ written: [{ type: "answer", to: STOP }, { kind: "resumed", grant: grant.id, answers: LATER }], grant: { id: grant.id }, next: expect.stringMatching(/^The run goes on under the same grant/u) });
    expect(result.generation).not.toBe(grant.generation);
    expect(await errand.standing(a)).toMatchObject({ state: "in-force", release: { generation: result.generation }, owed: { unansweredStops: [] } });
  });
  it("is not answered again by itself where the new grant is suspended before the write, since the answer would then resume it", async () => {
    const errand = await changedForGood(STOP), { a } = errand, { grant } = await errand.give(a), [stored] = await errand.stored(a), before = await errand.entries(a);
    const store = hearing(a.store, () => errand.add(a, LATER, { ...ENTRIES.suspended, grant: grant.id, coordinates: ["ceiling"] }));
    expect(await answer(errand, a, "resume", {}, { store })).toMatchObject({ outcome: "refused", reason: "records-changed", remedy: { text: "Run the same command again." } });
    expect((await errand.stored(a))[0]).toEqual(stored);
    expect((await errand.entries(a)).slice(before.length).map(({ id }) => id)).toEqual([LATER]);
  });
  it("is answered beside an entry this build does not know, and the answer says that this still holds the run", async () => {
    const errand = await changedForGood(STOP), { a, log } = errand, { grant } = await errand.give(a), text = (await errand.stored(a))[1]?.content ?? "";
    await put(a.store, log, `${text}\n${strangeEntry("99999999", "{}")}`);
    const { generation, next } = answered(await answer(errand, a, "resume"));
    expect(generation).toBeNull();
    expect(next).toMatch(new RegExp(`^The run goes on under the grant in force, ${grant.id}\\. .*nothing is released: update ARC first\\.$`, "u"));
  });
});

describe("an answer that ends the run", { timeout: TWO_CLONES_MS }, () => {
  it("ends the grant in the same batch, and leaves what else is owed", async () => {
    const errand = await asked(ENTRIES.breakOut), { a, grant } = errand;
    await errand.add(a, OTHER, ENTRIES.provisional);
    const wrote = watchBatches(a.store), result = answered(await answer(errand, a, "end", { words: "Stop here." }));
    expect(wrote()).toEqual([["work-item/autonomy-grant", "work-item/autonomy-log"]]);
    const [said, change] = (await errand.entriesOf(a)).slice(3);
    expect(said).toEqual({ id: result.answer.id, type: "answer", to: STOP, choice: "end", text: "Stop here.", changedDirection: false, surprise: null, grant: grant.id });
    expect(change).toMatchObject({ type: "change", kind: "ended", grant: grant.id, verb: "arc autonomy answer", reason: expect.stringContaining(STOP) });
    expect(result).toMatchObject({ ended: { grants: [grant.id] }, written: [said, change], grant: { id: grant.id, generation: change?.id }, generation: null, waiting: [{ entry: OTHER }], next: expect.stringContaining("The run has ended.") });
    expect(await errand.standing(a)).toMatchObject({ state: "none", because: "ended", run: null, release: null, owed: { unansweredStops: [], owedDecisions: [{ id: OTHER }] },
      records: { grant: { grant: { ...grant, generation: change?.id } } } });
  });
  it("settles a stop of a run that has ended already, and ends nothing again", async () => {
    const errand = await asked(ENTRIES.suspension), { a, grant } = errand;
    await errand.add(a, OTHER, { ...ENTRIES.ended, grant: grant.id });
    const [before] = await errand.stored(a), wrote = watchBatches(a.store);
    expect(answered(await answer(errand, a, "end"))).toMatchObject({ ended: { grants: [] }, written: [{ choice: "end" }], grant: null, next: expect.stringContaining("had ended already") });
    expect(wrote()).toEqual([["work-item/autonomy-log"]]);
    expect((await errand.stored(a))[0]).toEqual(before);
    expect(await errand.standing(a)).toMatchObject({ state: "none", because: "ended", owed: { unansweredStops: [] } });
  });
  it("ends each grant that a sync left standing, and settles the conflict", async () => {
    const errand = await runErrand(), { h: { a, b } } = errand;
    await errand.share();
    await errand.give(a, { id: "aaaaaaaa", generation: "a0000001" });
    await errand.give(b, { id: "bbbbbbbb", generation: "b0000001", clone: CLONE_IDS[1] });
    await errand.sync();
    const clash = await errand.standing(a), here = clash.run?.here === true ? a : b;
    expect(clash.state).toBe("in-conflict");
    await errand.add(here, STOP, ENTRIES.breakOut);
    const ended = answered(await answer(errand, here, "end")), [stood, beside] = ended.ended?.grants ?? [];
    // the stored grant comes first, and its record takes the last entry as its generation
    expect([stood, beside].sort()).toEqual(["aaaaaaaa", "bbbbbbbb"]);
    expect(ended.written).toMatchObject([{ choice: "end", grant: stood }, { kind: "ended", grant: beside }, { kind: "ended", grant: stood, id: ended.grant?.generation }]);
    expect(ended.grant?.id).toBe(stood);
    expect(await errand.standing(here)).toMatchObject({ state: "none", because: "ended", owed: { endedGrants: ["aaaaaaaa", "bbbbbbbb"] }, records: { grant: { conflicts: [] } } });
    await errand.sync();
    for (const client of [a, b]) expect(await errand.standing(client)).toMatchObject({ state: "none", because: "ended", records: { grant: { conflicts: [] } } });
  });
});

describe("who may answer", { timeout: TWO_CLONES_MS }, () => {
  it("is not a clone that the standing grant does not name, and each once the run has ended, where both answers stand", async () => {
    const errand = await asked(ENTRIES.breakOut), { h: { a, b }, grant } = errand;
    await errand.share();
    const before = await errand.stored(b);
    for (const choice of ["go-on", "end"]) expect(await answer(errand, b, choice)).toMatchObject({ outcome: "refused", reason: "other-clone", condition: expect.stringContaining(CLONE_IDS[0]),
      remedy: { text: expect.stringMatching(/\n1\. git fetch origin chore\/tidy-imports .*\n2\. arc autonomy set merge-ready --move$/u) } });
    expect(await errand.stored(b)).toEqual(before);

    await errand.add(a, OTHER, { ...ENTRIES.ended, grant: grant.id });
    await errand.sync();
    const first = answered(await answer(errand, a, "go-on", { words: "From here." })).answer, second = answered(await answer(errand, b, "end", { words: "From there." })).answer;
    await errand.sync();
    for (const client of [a, b]) {
      expect(await errand.standing(client)).toMatchObject({ owed: { status: "whole", unansweredStops: [] } });
      const told = await answer(errand, client, "go-on");
      if (told.outcome !== "refused") throw new Error("A third answer was taken");
      expect(told.answered).toHaveLength(2);
      expect(told.answered).toEqual(expect.arrayContaining([first, second]));
    }
  });
  it("is no one on an Errand that never had a grant", async () => {
    const errand = await runErrand(), { h: { a } } = errand;
    expect(await answer(errand, a, "go-on")).toMatchObject({ outcome: "refused", reason: "no-grant" });
    expect(await errand.stored(a)).toEqual([null, null]);
  });
  it("is no one while a newer build's grant can't be read", async () => {
    const errand = await asked(ENTRIES.breakOut), { a } = errand;
    await put(newerBuild(a), errand.grantRecord, newerGrant(3));
    expect(await answer(errand, a, "end")).toMatchObject({ outcome: "refused", reason: "grant-unreadable" });
  });
  it("is not held up by an entry this build does not know, which takes no answer itself", async () => {
    const errand = await asked(ENTRIES.breakOut), { a, log } = errand, newer = strangeEntry(OTHER, '{"type":"merge-word","head":"x"}');
    await put(a.store, log, `${await errand.text(a) ?? ""}\n${newer}`);
    expect(await answer(errand, a, "go-on", { entry: OTHER })).toMatchObject({ outcome: "refused", reason: "entry-unknown", remedy: { text: expect.stringContaining("update this checkout's ARC CLI") } });
    expect(answered(await answer(errand, a, "go-on"))).toMatchObject({ generation: null, next: expect.stringContaining("update ARC") });
    expect(await errand.text(a)).toContain(newer);
  });
});

describe("an answer and a change that arrives before it is written", () => {
  it("is written over what arrived, where its question has no answer yet", async () => {
    const errand = await asked(ENTRIES.breakOut), { a } = errand, store = hearing(a.store, () => errand.add(a, OTHER, ENTRIES.gate));
    expect(answered(await answer(errand, a, "go-on", {}, { store })).waiting).toMatchObject([{ entry: OTHER }]);
    expect((await errand.entriesOf(a)).map(({ type }) => type)).toEqual(["change", "stop", "stop", "answer"]);
  });
  it("is not written where that change answered the same question", async () => {
    const errand = await asked(ENTRIES.breakOut), { a } = errand, store = hearing(a.store, () => errand.add(a, OTHER, answerTo(STOP)));
    for (const choice of ["end", "go-on"]) expect(await answer(errand, a, choice, {}, { store })).toMatchObject({ outcome: "refused", reason: "already-answered", answered: [{ id: OTHER }] });
    expect(await errand.standing(a)).toMatchObject({ state: "in-force" });
    expect(await errand.entriesOf(a)).toHaveLength(3);
  });
});
