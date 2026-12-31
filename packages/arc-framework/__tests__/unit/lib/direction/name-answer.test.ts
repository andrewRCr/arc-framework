/** the answer about a name, from what the records were found to show, and the words that say it */
import { describe, expect, it } from "vitest";
import { answerName, describeNameAnswer } from "../../../../src/lib/direction/name-answer.js";
import { NameAnswerSchema, type NameAnswer, type NameHolder, type RecordGap, type SplitDestination } from "../../../../src/lib/direction/name-schema.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import { localCalendarDate } from "../../../../src/lib/local-calendar-date.js";

const slug = (name: string) => SlugSchema.parse(name);
const uid = (digit: number): string => `${String(digit).repeat(8)}-1111-4111-8111-111111111111`;
const gap: RecordGap = { condition: "The history of `asked` is not in this clone.", remedy: { text: "Fetch it by name, then retry." } };

type Unit = Extract<NameHolder, { is: "unit" }>;
const unit = (name: string, changes: Partial<Unit> = {}): Unit => ({ is: "unit", name: slug(name), uid: uid(1), state: "open", fits: true, ...changes });
const sentTo = (name: string, changes: Partial<SplitDestination> = {}): SplitDestination => ({ name: slug(name), origin: "made-by-split", fits: true, ...changes });
const splitInto = (...destinations: SplitDestination[]): NameHolder => ({ is: "split-unit", name: slug("asked"), uid: uid(2), destinations });
const abandoned = (abandonedAt: string | null = "2026-12-03T18:00:00.000Z"): NameHolder => ({ is: "abandoned-unit", name: slug("asked"), uid: uid(3), abandonedAt });
const cohort = (state: "open" | "closed", ...units: string[]): NameHolder => ({ is: "cohort", name: slug("asked"), uid: uid(4), state,
  units: units.map(name => ({ name: slug(name) })) });
const errand = (state: "open" | "ended"): NameHolder => ({ is: "errand", name: slug("asked"), uid: uid(5), state });
const unreadable: NameHolder = { is: "unreadable-unit", name: slug("asked"), uid: uid(6), condition: "Its State is not one ARC knows.", remedy: { text: "Repair its meta." } };

/** answer for the name `asked`, and hold the answer to its schema */
function answer(holders: readonly NameHolder[], gaps: readonly RecordGap[] = []): NameAnswer {
  const given = answerName({ name: slug("asked"), holders, gaps });
  expect(NameAnswerSchema.parse(given)).toEqual(given);
  return given;
}
const words = (holders: readonly NameHolder[], gaps: readonly RecordGap[] = []): string => describeNameAnswer(answer(holders, gaps)).join("\n");

describe("a name with one answer", () => {
  it("puts the current name in place of a former name that belongs to one unit", () => {
    const renamed = unit("renamed");
    expect(answer([renamed])).toEqual({ kind: "former-name", name: "asked", gaps: [], unit: renamed, repair: { takeOut: "asked", putIn: ["renamed"] } });
    expect(words([renamed])).toBe("`asked` is a former name of the open design unit `renamed`.\nRepair: put `renamed` in place of `asked` on the `Work` line.");
  });

  it("puts every unit a split sent work to in place of the unit it retired", () => {
    const split = splitInto(sentTo("part-a"), sentTo("part-b"), sentTo("home", { origin: "existing" }));
    expect(answer([split])).toEqual({ kind: "split", name: "asked", gaps: [], unit: split, repair: { takeOut: "asked", putIn: ["part-a", "part-b", "home"] } });
    expect(words([split])).toBe("`asked` is a design unit, which a split retired. Its work went to `part-a`, `part-b` and `home`.\n"
      + "Repair: put `part-a`, `part-b` and `home` in place of `asked` on the `Work` line.");
  });

  it("names a unit once that a split sent work to twice", () => {
    expect(answer([splitInto(sentTo("home"), sentTo("home", { origin: "existing" }))]).repair).toEqual({ takeOut: "asked", putIn: ["home"] });
  });
});

describe("a name with no repair", () => {
  it("says when a unit was abandoned, and that no reason is recorded", () => {
    expect(answer([abandoned()])).toMatchObject({ kind: "abandoned", repair: null, unit: { abandonedAt: "2026-12-03T18:00:00.000Z" } });
    expect(words([abandoned()])).toBe(`\`asked\` is a design unit, which was abandoned on ${localCalendarDate(new Date("2026-12-03T18:00:00Z"))}. ARC records no reason for it.\nNo repair follows from the records.`);
    expect(words([abandoned(null)])).toContain("was abandoned on a date its history does not give.");
  });

  it("lists a cohort's open units", () => {
    expect(answer([cohort("open", "member-a", "member-b")])).toMatchObject({ kind: "cohort", repair: null, cohort: { units: [{ name: "member-a" }, { name: "member-b" }] } });
    expect(words([cohort("open", "member-a", "member-b")])).toContain("`asked` is an open cohort, and not a design unit. Its open design units: `member-a` and `member-b`.");
    expect(words([cohort("closed")])).toContain("`asked` is a closed cohort, and not a design unit. It has no open design unit.");
  });

  it("says that an Errand is one", () => {
    expect(answer([errand("open")])).toMatchObject({ kind: "errand", repair: null });
    expect(words([errand("open")])).toContain("`asked` is an open Errand, and not a design unit.");
    expect(words([errand("ended")])).toContain("`asked` is an ended Errand, and not a design unit.");
  });

  it("lists each of two open holders with its UID", () => {
    const holders = [unit("asked", { fits: false }), unit("asked", { uid: uid(7), fits: false })];
    expect(answer(holders)).toMatchObject({ kind: "several-open", repair: null, units: [{ uid: uid(1) }, { uid: uid(7) }], others: [] });
    expect(words(holders)).toBe(["More than one open design unit has or had the name `asked`:", `- an open design unit, UID ${uid(1)}.`,
      `- an open design unit, UID ${uid(7)}.`, "No repair follows from the records."].join("\n"));
  });

  it("lists each of two open units that both gave the name up, beside a shipped one that has it", () => {
    const holders = [unit("one"), unit("two", { uid: uid(7) })], shipped = unit("asked", { uid: uid(8), state: "shipped", fits: false });
    expect(answer([...holders, shipped])).toEqual({ kind: "several-open", name: "asked", gaps: [], repair: null, units: holders, others: [shipped] });
    expect(words(holders)).toContain(`- a former name of the open design unit \`one\`, UID ${uid(1)}.\n- a former name of the open design unit \`two\`, UID ${uid(7)}.`);
  });

  it("gives the failure and the repair of a unit whose record cannot be read", () => {
    expect(answer([unreadable])).toMatchObject({ kind: "unreadable", repair: null, unit: { condition: "Its State is not one ARC knows." } });
    expect(words([unreadable])).toContain("`asked` is a design unit, whose record cannot be read. Its State is not one ARC knows. Repair its meta.");
  });

  it("says that nothing carries an unknown name", () => {
    expect(answer([])).toEqual({ kind: "unknown", name: "asked", gaps: [], repair: null });
    expect(words([])).toContain("No record in this clone carries the name `asked`.");
    expect(words([], [gap])).toContain("No record that could be read carries the name `asked`.");
  });

  it("leaves a name alone that means one unit as it stands, and lists what else had it", () => {
    expect(answer([unit("asked"), abandoned()])).toMatchObject({ kind: "one-unit", repair: null, unit: { name: "asked" }, others: [{ is: "abandoned-unit" }] });
    expect(words([unit("asked", { state: "shipped" })])).toBe("`asked` is a shipped design unit. It needs no repair.");
    expect(words([unit("asked"), abandoned()])).toContain("The records also show that it is, or was:\n- a design unit");
  });
});

const doubtful: [string, NameHolder[]][] = [
  ["two retired units", [abandoned(), splitInto(sentTo("part-a"))]],
  ["an open unit and a shipped one that were both renamed", [unit("one"), unit("two", { uid: uid(7), state: "shipped" })]],
  ["a renamed unit and a retired one", [unit("renamed"), abandoned()]],
  ["a renamed unit and a shipped one that keeps the name", [unit("renamed"), unit("asked", { uid: uid(7), state: "shipped", fits: false })]],
  ["a renamed unit and a cohort", [unit("renamed"), cohort("closed")]],
  ["a renamed unit and an Errand", [unit("renamed"), errand("ended")]],
  ["a rename that leads to no unit", [{ is: "renamed-unit", name: slug("asked"), renamedTo: slug("gone") }]],
];

describe("a name whose records leave a doubt", () => {
  it.each(doubtful)("offers no repair for %s, and lists what the records show", (_case, holders) => {
    expect(answer(holders)).toEqual({ kind: "undecided", name: "asked", gaps: [], repair: null, holders });
    expect(describeNameAnswer(answer(holders))).toEqual([
      "The records do not settle which design unit `asked` means. It is, or was:",
      ...holders.map(({ uid: id }) => expect.stringMatching(id === undefined ? /^- / : new RegExp(`^- .*, UID ${id}`, "u"))), "No repair follows from the records."]);
  });

  it.each([
    ["a former name", unit("renamed")], ["a split", splitInto(sentTo("part-a"))],
  ] as const)("offers no repair for %s while a record is missing, and says what", (_case, holder) => {
    expect(answer([holder], [gap])).toMatchObject({ repair: null, gaps: [gap] });
    expect(words([holder], [gap])).toContain("No repair is offered, because a record that might change the answer is missing or cannot be read.");
    expect(words([holder], [gap])).toContain(`${gap.condition} ${gap.remedy.text}`);
  });

  it("offers no repair when the unit's current name means another unit too", () => {
    expect(answer([unit("renamed", { fits: false })])).toMatchObject({ kind: "former-name", repair: null });
    expect(words([unit("renamed", { fits: false })])).toContain("No repair is offered, because `renamed` does not surely mean that unit.");
  });

  it("offers no repair when a unit that got work no longer has its name to itself, or when the split names none", () => {
    const split = splitInto(sentTo("part-a"), sentTo("home", { origin: "existing", fits: false }));
    expect(answer([split])).toMatchObject({ kind: "split", repair: null });
    expect(words([split])).toContain("No repair is offered, because the units that got the work are not surely what `home` would mean.");
    expect(answer([splitInto()])).toMatchObject({ kind: "split", repair: null });
    expect(words([splitInto()])).toContain("No repair is offered, because the split names no unit that got its work.");
  });
});
