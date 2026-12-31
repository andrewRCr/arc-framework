/** the checks that a merge of direction documents is held to: each one passes a right result and catches a wrong one */
import { describe, expect, it } from "vitest";
import { mergeLineText } from "../../../../../src/lib/store/concurrency/line-merge.js";
import { maskComments, outcomeBlocks, rejoinEntryList, splitEntryList } from "../../../../../src/lib/store/concurrency/entries.js";
import type { TextConflictRecord } from "../../../../../src/lib/store/conflict.js";
import { keyedReference, OwnerIdentitySchema } from "../../../../../src/lib/store/identity.js";
import { DIRECTION_CONFIG } from "../../../../../src/lib/store/kinds/entry-configs.js";
import { parseListText } from "../../../../../src/lib/store/kinds/entry-list.js";
import { writeOrderConfirmed } from "../../../../../src/lib/store/kinds/order-confirmed.js";
import { knownCase, randomCase, type KnownCase } from "../../../../helpers/store/outcome-merge/cases.js";
import { checkEitherSide, checkMerge, CHECKS, EITHER_SIDE, type CheckedMerge } from "../../../../helpers/store/outcome-merge/checks.js";
import { rulesShown } from "../../../../helpers/store/outcome-merge/confirmation-checks.js";
import { describeTally, GIVES_A_RESULT, mergeAtRandom, SEED_VARIABLE, type Merge } from "../../../../helpers/store/outcome-merge/random-merge.js";
import { readDocument } from "../../../../helpers/store/outcome-merge/reading.js";
import { below, seededRandom } from "../../../../helpers/store/outcome-merge/seeded.js";

const record = keyedReference(OwnerIdentitySchema.parse({ type: "person", name: "owner" }), "personal/document", "direction.md");
const label = { actor: "someone", time: "2026-10-01T00:00:00Z" };

const parts = (text: string) => splitEntryList(text, DIRECTION_CONFIG).parts;

interface OtherText { readonly top?: string; readonly last?: string }

function item(marks: string, token: string): string {
  const [name = "", words = "first"] = token.split("~");
  return `${marks} Item ${name}\n\n- _Id:_ \`${name.repeat(8)}\`\n- _Why here:_ ${words}`;
}

/** write a document from its shape: `2026-02-09 / a | 1: b c~new | none: d` has a date, an entry above the first outcome, an
 * outcome with two entries, one of them reading `new`, and a last list with one. outcomes are digits and entries letters. */
function doc(shape: string, { top, last }: OtherText = {}): string {
  const [line, body] = shape.includes("/") ? shape.split("/").map(part => part.trim()) : [undefined, shape];
  const blocks = ["# Direction", ...(top === undefined ? [] : [top]), ...(line === undefined ? [] : [`- _Order confirmed:_ \`${line}\``])];
  for (const group of (body ?? "").split("|").map(part => part.trim()).filter(part => part !== "")) {
    const [head, entries] = group.includes(":") ? group.split(":") : [undefined, group];
    if (head === "none") blocks.push(`## ${DIRECTION_CONFIG.lastList}`, ...(last === undefined ? [] : [last]));
    else if (head !== undefined) blocks.push(item("##", head));
    blocks.push(...(entries ?? "").split(" ").filter(token => token !== "").map(token => item("###", token)));
  }
  return `${blocks.join("\n\n")}\n`;
}

/** the conflict that a merge records for one item: what each copy says there, or something else where a test gives it */
function clash(name: string, current: string, incoming: string): TextConflictRecord {
  const side = (content: string) => ({ content: readDocument(content).byId.get(name.repeat(8))?.text ?? content, section: "", label });
  return { record, location: { kind: "entry", id: name.repeat(8) }, base: "", baseSection: null, current: side(current), incoming: side(incoming) };
}

function hunk(current: string, incoming: string): TextConflictRecord {
  return { record, location: { kind: "hunk", start: 2, end: 3 }, base: "", baseVersion: null, currentLines: 1, incomingLines: 1, current: { content: current, label }, incoming: { content: incoming, label } };
}

interface Outcome { readonly text: string; readonly conflicts?: readonly TextConflictRecord[] }
interface Documents { readonly base: string; readonly current: string; readonly incoming: string; readonly rightBase?: boolean }

function checked({ base, current, incoming, rightBase = true }: Documents, { text, conflicts = [] }: Outcome): CheckedMerge {
  return { rightBase, base: readDocument(base), current: readDocument(current), incoming: readDocument(incoming), result: readDocument(text), conflicts };
}

/** the promises that a result breaks, by name */
function broken(documents: Documents, outcome: Outcome): string[] {
  return [...checkMerge(checked(documents, outcome))].filter(([, finding]) => finding !== undefined && finding.length > 0).map(([name]) => name);
}

interface WrongResults extends Documents { readonly promise: string; readonly right: Outcome; readonly wrong: Readonly<Record<string, Outcome>> }

const [BASE, CURRENT, INCOMING] = ["2026-02-09", "2026-03-16", "2026-03-23"];
const oneNote = { base: doc("1: a", { top: "Note." }), current: doc("1: a", { top: "New note." }), incoming: doc("1: a", { top: "Note." }) };
const twoNotes = { base: doc("1: a", { top: "Note." }), current: doc("1: a", { top: "Ours." }), incoming: doc("1: a", { top: "Theirs." }) };
const twoComments = { base: doc("1: a", { top: "<!--\nOne.\nThree.\n-->" }), current: doc("1: a", { top: "<!--\nOne.\n### No entry\nThree.\n-->" }), incoming: doc("1: a", { top: "Two.\nThree." }) };
const twoWordings = { base: doc("1: a b"), current: doc("1: a~ours b"), incoming: doc("1: a~theirs b") };

const WRONG: readonly WrongResults[] = [
  { promise: "nothing is lost or doubled", base: doc("1: a b"), current: doc("1: a b c"), incoming: doc("1: a b"), right: { text: doc("1: a b c") },
    wrong: { "an added item is gone": { text: doc("1: a b") }, "an item both hold is gone": { text: doc("1: a c") }, "an item stands there twice": { text: doc("1: a b c b") }, "an item comes from nowhere": { text: doc("1: a b c d") } } },
  { promise: "nothing is lost or doubled", ...twoComments, right: { text: twoComments.current, conflicts: [hunk("<!--\nOne.\n### No entry\nThree.\n-->", "Two.\nThree.")] },
    wrong: { "a comment is cut open over the items below it": { text: doc("1: a", { top: "<!--\nOne.\nThree." }) }, "a heading is let out of a comment": { text: doc("1: a", { top: "One.\n### No entry\nThree.\n-->" }) } } },
  { promise: "a removal wins over a move alone", base: doc("1: a b"), current: doc("1: b a"), incoming: doc("1: a"), right: { text: doc("1: a") }, wrong: { "the moved item came back": { text: doc("unconfirmed / 1: b a") } } },
  { promise: "a removal wins over a move alone", base: doc("1: a | 2: b"), current: doc("1: a | 2: b"), incoming: doc("1: a b"), right: { text: doc("1: a b") }, wrong: { "an outcome came back with nothing under it": { text: doc("unconfirmed / 1: a b | 2:") } } },
  { promise: "an edit survives a removal", base: doc("1: a b"), current: doc("1: a b~new"), incoming: doc("1: a"), right: { text: doc("unconfirmed / 1: a b~new") }, wrong: { "the edited item is gone": { text: doc("1: a") } } },
  { promise: "an edit survives a removal", base: doc("1: a | 2: b"), current: doc("1: a"), incoming: doc("1: a | 2~new: b"), right: { text: doc("unconfirmed / 1: a | 2~new:") }, wrong: { "the edited outcome is gone": { text: doc("1: a") } } },
  { promise: "each item reads as the copy that changed it wrote it", base: doc("1: a b"), current: doc("1: b a"), incoming: doc("1: a~new b"), right: { text: doc("1: b a~new") }, wrong: { "a move undid the edit": { text: doc("1: b a") } } },
  { promise: "each item reads as the copy that changed it wrote it", base: doc("1: a"), current: doc(""), incoming: doc("1: a b"), right: { text: doc("unconfirmed / 1: b") }, wrong: { "an outcome came back without its reason": { text: doc("unconfirmed / 1~: b") } } },
  { promise: "a clash keeps both versions, and nothing else is one", ...twoWordings, right: { text: doc("1: a~ours b"), conflicts: [clash("a", doc("1: a~ours"), doc("1: a~theirs"))] },
    wrong: { "no conflict is recorded": { text: doc("1: a~ours b") }, "the conflict lacks a version": { text: doc("1: a~ours b"), conflicts: [clash("a", doc("1: a~ours"), doc("1: a~ours"))] },
      "an item that does not clash is in conflict": { text: doc("1: a~ours b"), conflicts: [clash("a", doc("1: a~ours"), doc("1: a~theirs")), clash("b", doc("1: b"), doc("1: b"))] } } },
  { promise: "an entry stands under the outcome that its copies decide", base: doc("1: a | 2: b | 3:"), current: doc("1: | 2: b | 3: a"), incoming: doc("1: | 2: b a | 3:"), right: { text: doc("unconfirmed / 1: | 2: b a | 3:") },
    wrong: { "it stands under the greater ID": { text: doc("unconfirmed / 1: | 2: b | 3: a") }, "it stands where it was": { text: doc("unconfirmed / 1: a | 2: b | 3:") } } },
  { promise: "an entry stands under the outcome that its copies decide", base: doc("1: a"), current: doc("1: | none: a"), incoming: doc("a | 1:"), right: { text: doc("unconfirmed / a | 1: | none:") }, wrong: { "the last list goes before the space above": { text: doc("unconfirmed / 1: | none: a") } } },
  { promise: "an entry stands under the outcome that its copies decide", base: doc("1: a | 2:"), current: doc("1: | 2: a"), incoming: doc("1: a~new | 2:"), right: { text: doc("1: | 2: a~new") }, wrong: { "one copy's move is lost": { text: doc("1: a~new | 2:") } } },
  { promise: "an order the copies agree on is kept", base: doc("1: a b"), current: doc("1: a d b"), incoming: doc("1: a c b"), right: { text: doc("unconfirmed / 1: a c d b") },
    wrong: { "the greater ID comes first": { text: doc("unconfirmed / 1: a d c b") }, "an added item stands elsewhere": { text: doc("unconfirmed / 1: a c b d") }, "the order itself is another": { text: doc("unconfirmed / 1: b a c d") } } },
  { promise: "one copy's order is kept when only it moved anything", base: doc("1: a b c"), current: doc("1: c a b"), incoming: doc("1: a b c d"), right: { text: doc("unconfirmed / 1: c a b d") }, wrong: { "the move is lost": { text: doc("unconfirmed / 1: a b c d") } } },
  { promise: "one copy's order is kept when only it moved anything", base: doc("1: | 2: a | 3:"), current: doc("2: a | 3: | 1:"), incoming: doc("1: | 2: a~new | 3:"), right: { text: doc("2: a~new | 3: | 1:") }, wrong: { "an outcome's move is half kept": { text: doc("2: a~new | 1: | 3:") } } },
  { promise: "one copy's order is kept when only it moved anything", base: doc("1: a b c d"), current: doc("1: c e b d"), incoming: doc("1: a~new b c d"), right: { text: doc("unconfirmed / 1: a~new c e b d") }, wrong: { "an item it added went ahead of one it moved, beside one it removed": { text: doc("unconfirmed / 1: e a~new c b d") } } },
  { promise: "both copies' moves hold with an unmoved item between", base: doc("1: a b c d e"), current: doc("1: b a c d e"), incoming: doc("1: a b c e d"), right: { text: doc("unconfirmed / 1: b a c e d") },
    wrong: { "both moves are lost": { text: doc("unconfirmed / 1: a b c d e") }, "one move is lost": { text: doc("unconfirmed / 1: a b c e d") } } },
  { promise: "both copies' moves hold with an unmoved item between", base: doc("1: | 2: | 3: a | 4: | 5:"), current: doc("2: | 1: | 3: a | 4: | 5:"), incoming: doc("1: | 2: | 3: a | 5: | 4:"), right: { text: doc("unconfirmed / 2: | 1: | 3: a | 5: | 4:") }, wrong: { "one outcome's move is lost": { text: doc("unconfirmed / 2: | 1: | 3: a | 4: | 5:") } } },
  { promise: "both copies' moves hold beside an item that one removed and the other edited", base: doc("1: a b c d e"), current: doc("1: b a d e"), incoming: doc("1: a b c~new e d"), right: { text: doc("unconfirmed / 1: b a c~new e d") },
    wrong: { "the move of the copy that removed it is lost": { text: doc("unconfirmed / 1: a b c~new e d") }, "the other copy's move is lost": { text: doc("unconfirmed / 1: b a c~new d e") }, "a moved item crossed it": { text: doc("unconfirmed / 1: b c~new a e d") } } },
  { promise: "both copies' moves hold beside an item that one removed and the other edited", base: doc("1: | 2: | 3: | 4: | 5:"), current: doc("1: | 2: | 5: | 4:"), incoming: doc("2: | 1: | 3~new: | 4: | 5:"), right: { text: doc("unconfirmed / 2: | 1: | 3~new: | 5: | 4:") }, wrong: { "one outcome's move is lost": { text: doc("unconfirmed / 2: | 1: | 3~new: | 4: | 5:") } } },
  { promise: "an unmoved item keeps what stood on each side of it", rightBase: false, base: doc("1: a b c"), current: doc("1: b a c f"), incoming: doc("1: a b c"), right: { text: doc("1: b a c f") }, wrong: { "an added item crossed it": { text: doc("1: b a f c") } } },
  { promise: "items of one copy keep their order and stand together", rightBase: false, base: "", current: doc("1: c a"), incoming: doc("1: b d"), right: { text: doc("unconfirmed / 1: c a b d") },
    wrong: { "the copies' items are mixed": { text: doc("unconfirmed / 1: c b a d") }, "one copy's order is turned": { text: doc("unconfirmed / 1: a c b d") } } },
  { promise: "an item put in two places takes the earlier one", base: doc("1: a b c d"), current: doc("1: a d b c"), incoming: doc("1: d a b c"), right: { text: doc("unconfirmed / 1: d a b c") }, wrong: { "it takes the later one": { text: doc("unconfirmed / 1: a d b c") } } },
  { promise: "an item put in two places takes the earlier one", rightBase: false, base: doc("1: a b"), current: doc("1: a b c"), incoming: doc("1: c a b"), right: { text: doc("unconfirmed / 1: c a b") }, wrong: { "one that the base lacks takes the later one": { text: doc("unconfirmed / 1: a b c") } } },
  { promise: "what every copy has before an item stays before it where no base says what moved", rightBase: false, base: "", current: doc("1: b d a c"), incoming: doc("1: c a b d"), right: { text: doc("unconfirmed / 1: b c a d") }, wrong: { "two items are turned that both copies have in one order": { text: doc("unconfirmed / 1: c d a b") } } },
  { promise: "what every copy has before an item stays before it where no base says what moved", rightBase: false, base: "", current: doc("1: e b a"), incoming: doc("1: a b"), right: { text: doc("unconfirmed / 1: e a b") }, wrong: { "an item of one copy fell below": { text: doc("unconfirmed / 1: a e b") } } },
  { promise: "the last list is written last", ...twoComments, right: { text: twoComments.current, conflicts: [hunk("<!--\nOne.\n### No entry\nThree.\n-->", "Two.\nThree.")] },
    wrong: { "its heading is let out of a comment above the first item": { text: doc("1: a", { top: "One.\n## No outcome\nThree.\n-->" }) } } },
  { promise: "the last list is written last", base: doc("1: a"), current: doc("1: a | none: b"), incoming: doc("1: a | 2: c"), right: { text: doc("unconfirmed / 1: a | 2: c | none: b") }, wrong: { "an outcome stands below it": { text: doc("unconfirmed / 1: a | none: b | 2: c") } } },
  { promise: "text of no item is kept", ...oneNote, right: { text: oneNote.current }, wrong: { "the old text stands": { text: oneNote.base }, "one copy's change is a conflict": { text: oneNote.current, conflicts: [hunk("New note.", "Note.")] } } },
  { promise: "text of no item is kept", ...twoNotes, right: { text: twoNotes.current, conflicts: [hunk("Ours.", "Theirs.")] }, wrong: { "one copy's text is nowhere": { text: twoNotes.current } } },
  { promise: "text of no item is kept", base: doc("1: a | none: b"), current: doc("1: a | none: b", { last: "What waits." }), incoming: doc("1: a | none: b"), right: { text: doc("1: a | none: b", { last: "What waits." }) }, wrong: { "the last list lost its text": { text: doc("1: a | none: b") } } },
  { promise: "an order unlike both copies' is marked", base: doc(`${BASE} / 1: a`), current: doc(`${CURRENT} / 1: a b`), incoming: doc(`${INCOMING} / 1: a c`), right: { text: doc("unconfirmed / 1: a b c") }, wrong: { "the later date stands, as without the rule for two changed orders": { text: doc(`${INCOMING} / 1: a b c`) } } },
  { promise: "a date stands only over what its own copy held", base: doc(`${BASE} / 1: a`), current: doc(`${BASE} / 1: a b`), incoming: doc(`${INCOMING} / 1: a`), right: { text: doc(`${BASE} / 1: a b`) }, wrong: { "the later date stands, as without the rule for one changed order": { text: doc(`${INCOMING} / 1: a b`) } } },
  { promise: "an item that came back marks the order", base: doc(`${BASE} / 1: a b`), current: doc(`${BASE} / 1: a b~new`), incoming: doc(`${INCOMING} / 1: a`), right: { text: doc("unconfirmed / 1: a b~new") },
    wrong: { "the later date stands, as without the rule for what comes back": { text: doc(`${INCOMING} / 1: a b~new`) }, "the date from before stands": { text: doc(`${BASE} / 1: a b~new`) } } },
  { promise: "a question raised in one copy stays", base: doc(`${BASE} / 1: a`), current: doc("unconfirmed / 1: a"), incoming: doc(`${INCOMING} / 1: a`), right: { text: doc("unconfirmed / 1: a") }, wrong: { "the other copy's date answers it": { text: doc(`${INCOMING} / 1: a`) } } },
  { promise: "an order that needs no person is not marked", base: doc(`${BASE} / 1: a`), current: doc(`${CURRENT} / 1: a b`), incoming: doc(`${BASE} / 1: a~new`), right: { text: doc(`${CURRENT} / 1: a~new b`) }, wrong: { "it is marked all the same": { text: doc("unconfirmed / 1: a~new b") } } },
  { promise: "the line is one that a copy has", base: doc(`${BASE} / 1: a`), current: doc(`${CURRENT} / 1: a`), incoming: doc(`${INCOMING} / 1: a`), right: { text: doc(`${INCOMING} / 1: a`) }, wrong: { "it reads as before both": { text: doc(`${BASE} / 1: a`) }, "it is gone": { text: doc("1: a") } } },
  { promise: "a confirmation holds while nobody else changes the order", base: doc(`${BASE} / 1: a`), current: doc(`${CURRENT} / 1: a`), incoming: doc(`${BASE} / 1: a~new`), right: { text: doc(`${CURRENT} / 1: a~new`) }, wrong: { "the date from before stands": { text: doc(`${BASE} / 1: a~new`) } } },
];

describe("each check", () => {
  it.each(WRONG.flatMap(({ wrong, ...given }) => Object.entries(wrong).map(([why, result]) => ({ ...given, why, result }))))("$promise: catches that $why", ({ promise, right, result, ...documents }) => {
    expect(broken(documents, right)).toEqual([]);
    expect(broken(documents, result)).toContain(promise);
  });

  it("has a wrong result above that it catches", () => {
    expect(Object.keys(CHECKS).filter(name => !WRONG.some(({ promise }) => promise === name))).toEqual([]);
  });
});

describe("two moves, one in each copy", () => {
  const promise = "both copies' moves hold beside an item that one removed and the other edited";
  const removed = { base: doc("1: a b c d e"), current: doc("1: b a d e"), incoming: doc("1: a b c~new e d") };

  it.each([
    { what: "its own copy moved it as well", incoming: doc("1: c~new a b e d"), text: doc("unconfirmed / 1: c~new b a e d") },
    { what: "the copy without it moved an item past its place", current: doc("1: b d a e"), text: doc("unconfirmed / 1: b d a c~new e") },
    { what: "both moved items on one side of it", incoming: doc("1: b a c~new e d"), text: doc("unconfirmed / 1: b a c~new e d") },
    { what: "only one copy moved anything", incoming: doc("1: a b c~new d e"), text: doc("unconfirmed / 1: b a c~new d e") },
  ])("are held to nothing by an item that one copy removed and the other edited where $what", ({ text, ...documents }) => {
    expect(CHECKS[promise]?.(checked({ ...removed, ...documents }, { text }))).toBeUndefined();
  });

  it("still mark the order there", () => {
    const names = broken({ ...removed, base: doc(`${BASE} / 1: a b c d e`), incoming: doc(`${INCOMING} / 1: a b c~new e d`) }, { text: doc(`${INCOMING} / 1: b a c~new e d`) });
    expect(names).toEqual(expect.arrayContaining(["an order unlike both copies' is marked", "an item that came back marks the order"]));
  });
});

describe("the comparison of both sides", () => {
  const compared = (documents: Documents, ours: Outcome, theirs: Outcome) => {
    const other = checked({ ...documents, current: documents.incoming, incoming: documents.current }, theirs);
    return checkEitherSide(checked(documents, ours), other);
  };
  const added = { base: doc("1: a"), current: doc("1: a b"), incoming: doc("1: a c") }, merged = { text: doc("unconfirmed / 1: a b c") };
  const clashOf = (ours: string, theirs: string) => clash("a", doc(`1: a~${ours}`), doc(`1: a~${theirs}`));

  it("passes one result from both sides, and a clash whose sides are exchanged", () => {
    expect(compared(added, merged, merged)).toEqual([]);
    expect(compared(twoWordings, { text: doc("1: a~ours b"), conflicts: [clashOf("ours", "theirs")] }, { text: doc("1: a~theirs b"), conflicts: [clashOf("theirs", "ours")] })).toEqual([]);
  });

  it.each([
    { what: "another order", theirs: { text: doc("unconfirmed / 1: a c b") }, says: "the items stand as" },
    { what: "another confirmation", theirs: { text: doc(`${BASE} / 1: a b c`) }, says: `the order reads unconfirmed on one side and ${BASE} on the other` },
    { what: "other blank lines", theirs: { text: `${merged.text}\n` }, says: "the text differs" },
  ])("catches $what on one side", ({ theirs, says }) => {
    expect(compared(added, merged, theirs)).toEqual([expect.stringContaining(says)]);
  });

  it("catches a clash that calls the same version current on both sides", () => {
    const ours = { text: doc("1: a~ours b"), conflicts: [clashOf("ours", "theirs")] };
    expect(compared(twoWordings, ours, ours)).toEqual(["the clashes do not hold the same two versions with their sides exchanged"]);
  });
});

/** right results worked out by hand, step by step from the rules of where an item goes, for merges in which the moves meet */
const MEETING: readonly (Documents & { readonly why: string; readonly text: string })[] = [
  { why: "a swap of neighbors beside a move of one of them", base: doc("1: a b c d"), current: doc("1: b a c d"), incoming: doc("1: a c d b"), text: doc("unconfirmed / 1: a c d b") },
  { why: "both copies swap the same neighbors", base: doc(`${BASE} / 1: a b c`), current: doc(`${CURRENT} / 1: b a c`), incoming: doc(`${INCOMING} / 1: b a c`), text: doc(`${INCOMING} / 1: b a c`) },
  { why: "one item moved to two gaps takes the earlier", base: doc("1: a b c d"), current: doc("1: a d b c"), incoming: doc("1: d a b c"), text: doc("unconfirmed / 1: d a b c") },
  { why: "four items that both copies put in one gap in different orders", rightBase: false, base: "", current: doc("1: b d a c"), incoming: doc("1: c a b d"), text: doc("unconfirmed / 1: b c a d") },
  { why: "an added item keeps its place beside a move that meets another", base: doc("1: a b c d"), current: doc("1: b e c a d"), incoming: doc("1: c a b d"), text: doc("unconfirmed / 1: c b e a d") },
  { why: "an entry removed in one copy and edited in the other while both reorder", base: doc("1: a b c"), current: doc("1: c a"), incoming: doc("1: c a b~new"), text: doc("unconfirmed / 1: c a b~new") },
  { why: "both copies added an entry beside one that one removed and the other edited", base: doc("1: a b c d"), current: doc("1: a b e c~new d"), incoming: doc("1: b a f d"), text: doc("unconfirmed / 1: b a e f c~new d") },
  { why: "an entry moved to two outcomes", base: doc("1: a | 2: b | 3: c"), current: doc("1: | 2: a b | 3: c"), incoming: doc("1: | 2: b | 3: c a"), text: doc("unconfirmed / 1: | 2: a b | 3: c") },
  { why: "an outcome removed while each copy moves one of its entries elsewhere", base: doc("1: a b | 2: c"), current: doc("2: c a b"), incoming: doc("1: b | 2: c | none: a"), text: doc("unconfirmed / 2: c a b | none:") },
  { why: "an outcome removed while the other copy adds an entry under it", base: doc("1: a | 2: b"), current: doc("1: a b"), incoming: doc("1: a | 2: b c"), text: doc("unconfirmed / 1: a b | 2: c") },
  { why: "an outcome moved in one copy and an entry moved out of it in the other", base: doc("1: a | 2: b c | 3:"), current: doc("2: b c | 1: a | 3:"), incoming: doc("1: a | 2: b | 3: c"), text: doc("unconfirmed / 2: b | 1: a | 3: c") },
];

describe("a right result", () => {
  it.each(MEETING)("passes every check where moves meet: $why", ({ text, ...documents }) => {
    expect(broken(documents, { text })).toEqual([]);
    expect(broken({ ...documents, current: documents.incoming, incoming: documents.current }, { text })).toEqual([]);
  });

  /** where a text's items are among its parts, and one of those places */
  const places = (all: ReturnType<typeof parts>, draw: () => number, fits: (index: number) => boolean = () => true) => {
    const at = all.flatMap((part, index) => part.kind === "entry" && fits(index) ? [index] : []);
    return at[below(draw, at.length)];
  };
  /** ways to spoil a result, each undefined where the document gives nothing to spoil */
  const spoiled: Readonly<Record<string, (known: KnownCase, draw: () => number) => string | undefined>> = {
    "without one of its items": ({ result }, draw) => {
      const all = parts(result), gone = places(all, draw);
      return gone === undefined ? undefined : rejoinEntryList({ parts: all.filter((_, index) => index !== gone) });
    },
    "with one of its items twice": ({ result }, draw) => {
      const all = parts(result), twice = all[places(all, draw) ?? -1];
      return twice === undefined ? undefined : `${result}\n\n${twice.bytes}\n`;
    },
    "with two neighbors exchanged": ({ result }, draw) => {
      const all = parts(result).map(part => part.kind === "entry" ? { ...part, separator: "\n\n" } : part), from = places(all, draw, index => all[index + 1]?.kind === "entry");
      return from === undefined ? undefined : rejoinEntryList({ parts: [...all.slice(0, from), ...all.slice(from, from + 2).reverse(), ...all.slice(from + 2)] });
    },
    "with one of its items reworded": ({ result }, draw) => {
      const all = parts(result), chosen = places(all, draw);
      return chosen === undefined ? undefined : rejoinEntryList({ parts: all.map((part, index) => index === chosen ? { ...part, bytes: `${part.bytes}\n\nMore.` } : part) });
    },
    "with a mark on its order": ({ result }) => writeOrderConfirmed(result, "unconfirmed", DIRECTION_CONFIG),
    "without the line on its order": ({ result }) => writeOrderConfirmed(result, undefined, DIRECTION_CONFIG),
    "with a date that no copy gave": ({ result }) => writeOrderConfirmed(result, "2026-12-31", DIRECTION_CONFIG),
    // what is left without the rules for two changed orders, for one, and for what comes back
    "with the later date of its copies on its order": ({ result, current, incoming }) => {
      const later = [current, incoming].map(text => readDocument(text).line ?? "").filter(line => line.startsWith("2")).sort().at(-1);
      return later === undefined ? undefined : writeOrderConfirmed(result, later, DIRECTION_CONFIG);
    },
  };

  it.each(Object.entries(spoiled).map(([how, spoil]) => ({ how, spoil })))("passes every check where it is known from how the copies were made, and fails $how", ({ spoil }) => {
    const tried = new Map<string, number>();
    for (let seed = 1; seed <= 300; seed += 1) {
      const known = knownCase(seed), { made, result } = known, wrong = spoil(known, seededRandom(seed));
      expect({ seed, made, broken: broken(known, { text: result }) }).toEqual({ seed, made, broken: [] });
      if (wrong === undefined || wrong === result) continue;
      tried.set(made, (tried.get(made) ?? 0) + 1);
      expect({ seed, made, caught: broken(known, { text: wrong }).length > 0 }).toEqual({ seed, made, caught: true });
    }
    expect([...tried.values()].reduce((sum, count) => sum + count, 0)).toBeGreaterThan(75);
  });
});

it("counts a blank line as a change of the text of no item, since it can stand in a clash", () => {
  const top = ["<!--\nOne.\nTwo.\n-->", "<!--\nOne.\n\nTwo.\n-->", "One.\nTwo."].map(text => doc("1: a", { top: text })), [base = "", current = "", incoming = ""] = top;
  expect(broken({ base, current, incoming }, { text: current, conflicts: [hunk("<!--\nOne.\n\nTwo.\n-->", "One.\nTwo.")] })).toEqual([]);
  expect(broken({ base, current, incoming: base }, { text: current, conflicts: [hunk("<!--\nOne.\n\nTwo.\n-->", "One.\nTwo.")] })).toEqual(["text of no item is kept"]);
});

it("holds a merge to one copy's text of no item only where the other left that text as it was, blank lines too", () => {
  const [base, current, incoming] = ["Above.\nOne.\n\nBelow.", "Above.\n\nOne.\nBelow.", "Above.\n\nBelow."].map(top => doc("1: a", { top })) as [string, string, string];
  expect(broken({ base, current, incoming }, { text: current })).toEqual([]);
  expect(broken({ base, current: base, incoming }, { text: current })).toEqual(["text of no item is kept"]);
});

it("reads both versions of a clash over text of no item that is written with other line ends", () => {
  const [base, current, incoming] = [oneNote.base, twoNotes.current, twoNotes.incoming].map(text => text.replaceAll("\n", "\r\n")) as [string, string, string];
  expect(broken({ base, current, incoming }, { text: current, conflicts: [hunk("Ours.\r", "Theirs.\r")] })).toEqual([]);
  expect(broken({ base, current, incoming }, { text: current, conflicts: [hunk("Ours.\r", "Ours.\r")] })).toEqual(["text of no item is kept"]);
});

describe("a run of random merges", () => {
  const byLines: Merge = mergeLineText, oneCopy: Merge = ({ current }) => ({ content: current, conflicts: [] });

  it("gives the same documents for the same seed", () => {
    expect(randomCase(7)).toEqual(randomCase(7));
    expect(new Set(Array.from({ length: 50 }, (_, seed) => randomCase(seed).current)).size).toBeGreaterThan(40);
  });

  it("draws only documents that a save takes, each comment closed and no heading let out of one", () => {
    const faults = Array.from({ length: 1000 }, (_, seed) => randomCase(seed + 1)).flatMap(({ base, current, incoming }) => [base, current, incoming]).filter(text => {
      const kinds = outcomeBlocks(text, DIRECTION_CONFIG).map(({ kind }) => kind), hidden = maskComments(`${text}x`).endsWith(" ");
      return hidden || !parseListText(text, DIRECTION_CONFIG).success || kinds.filter(kind => kind === "last-list").length > 1 || parts(text).some(part => part.kind === "entry" && part.id === undefined);
    });
    expect(faults).toEqual([]);
  });

  it("stops at the first merge that breaks a promise, and says how to see it again", () => {
    const { merges, broken: names, reports } = mergeAtRandom({ first: 1, count: 200, merge: oneCopy }), [report = ""] = Object.values(reports), { base, current, incoming } = randomCase(merges);
    expect(Object.keys(names)).not.toEqual([]);
    for (const text of [`Seed ${merges}, base: `, base, current, incoming, "----- result -----", `${SEED_VARIABLE}=${merges}`]) expect(report).toContain(text);
    expect(mergeAtRandom({ first: merges, count: 1, merge: oneCopy }).reports).toEqual(reports);
  });

  it("catches a merge by lines, and one that throws", () => {
    const lines = mergeAtRandom({ first: 1, count: 100, merge: byLines, goOn: true });
    expect(lines.merges).toBe(100);
    expect(Object.keys(lines.broken)).toEqual(expect.arrayContaining(["nothing is lost or doubled", "an order unlike both copies' is marked", EITHER_SIDE]));
    expect(describeTally(lines)).toContain("Merges that broke a promise");
    const refusal = mergeAtRandom({ first: 1, count: 5, merge: () => { throw new Error("no merge here"); } });
    expect(refusal).toMatchObject({ merges: 1, broken: { [GIVES_A_RESULT]: 1 } });
    expect(refusal.reports[GIVES_A_RESULT]).toContain("no merge here");
  });
});

describe("a merge that would show a rule of the confirmation missing", () => {
  const shown = ({ base, current, incoming }: Documents) => rulesShown({ base: readDocument(base), current: readDocument(current), incoming: readDocument(incoming) });
  const none = { bothChanged: false, cameBack: false, oneChanged: false };

  it.each([
    { what: "each copy added an item", base: doc(`${BASE} / 1: a`), current: doc(`${CURRENT} / 1: a b`), incoming: doc(`${BASE} / 1: a c`), rules: { ...none, bothChanged: true } },
    { what: "one copy removed what the other edited", base: doc(`${BASE} / 1: a b`), current: doc(`${BASE} / 1: a b~new`), incoming: doc(`${INCOMING} / 1: a`), rules: { ...none, cameBack: true } },
    { what: "one copy added an item and the other confirmed the order later", base: doc(`${BASE} / 1: a`), current: doc(`${CURRENT} / 1: a b`), incoming: doc(`${INCOMING} / 1: a`), rules: { ...none, oneChanged: true } },
    { what: "the copy that added an item confirmed last", base: doc(`${BASE} / 1: a`), current: doc(`${INCOMING} / 1: a b`), incoming: doc(`${CURRENT} / 1: a`), rules: none },
    { what: "a question was open before", base: doc("unconfirmed / 1: a"), current: doc("unconfirmed / 1: a b"), incoming: doc("unconfirmed / 1: a c"), rules: none },
  ])("is told from what goes in: $what", ({ rules, ...documents }) => {
    expect(shown(documents)).toEqual(rules);
    expect(shown({ ...documents, current: documents.incoming, incoming: documents.current })).toEqual(rules);
  });
});
