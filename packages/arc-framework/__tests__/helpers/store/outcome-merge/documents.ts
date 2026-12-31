/** random documents of outcomes and entries, and the changes a person makes to one, all drawn from one seed */
import { DIRECTION_CONFIG } from "../../../../src/lib/store/kinds/entry-configs.js";
import { changedRemark, newRemark, remarkText, type Remark } from "./remarks.js";
import { below, oneOf, seededRandom, weighted, type Random } from "./seeded.js";

/** what an item says, each number a choice of words, so that two copies sometimes choose the same */
interface Words {
  readonly title: number;
  readonly why: number;
  readonly own: number;
  readonly note: number;
  readonly wrapped: boolean;
  readonly idFirst: boolean;
  readonly tight: boolean;
  readonly remark: Remark | undefined;
}
/** one item, and how many blank lines follow it */
export interface Item { readonly id: string; readonly words: Words; readonly blanks: number }
/** a heading with the entries below it. the first group of a document has no heading, and only the last list has text of
 * its own in `note` and `remark`. */
export interface Group { readonly head: Item | "none" | "last"; readonly note: number; readonly remark?: Remark | undefined; entries: Item[] }
/** a document before it is written out. `line` is what its `Order confirmed` line reads. */
export interface Draft {
  readonly newline: string;
  readonly bareEnd: boolean;
  readonly heading: number;
  note: number;
  remark: Remark | undefined;
  line: string | undefined;
  lineLast: boolean;
  groups: Group[];
}

const OUTCOMES = ["Ready for outside eyes", "A quiet release", "Fewer moving parts"];
const ENTRIES = ["Tidy the command help", "Share the inbox", "Name one owner"];
const NOTES = ["", "What was tried before, in one line.", "Above a rule.\n\n---\n\nBelow it.", "<!-- ## No goal\n### and no entry -->\nSeen.", "```sh\narc status\n```", "- a point\n  - a point of its own"];
const CHOICES = 4;

/** give IDs that no item had before
 * @param random - where they are drawn from
 * @returns a function that gives a new ID each time
 */
export function freshIds(random: Random): () => string {
  const used = new Set<string>();
  return () => {
    for (;;) {
      const id = below(random, 0x100000000).toString(16).padStart(8, "0");
      if (!used.has(id)) { used.add(id); return id; }
    }
  };
}

function words(random: Random): Words {
  return { title: below(random, ENTRIES.length), why: below(random, CHOICES), own: below(random, CHOICES), note: random() < 0.3 ? below(random, NOTES.length) : 0,
    wrapped: random() < 0.3, idFirst: random() < 0.7, tight: random() < 0.1, remark: random() < 0.06 ? newRemark(random) : undefined };
}

function newItem(random: Random, newId: () => string): Item {
  return { id: newId(), words: words(random), blanks: weighted(random, [1, 14, 1]) };
}

/** the items of one long list, and the outcome they stand under when they are entries */
interface LongList { readonly items: readonly Item[]; readonly over: Item | undefined }

function longList(random: Random, newId: () => string): LongList {
  return { items: Array.from({ length: 5 + below(random, 4) }, () => newItem(random, newId)), over: random() < 0.6 ? newItem(random, newId) : undefined };
}

function oneList({ items, over }: LongList, line: string | undefined): Draft {
  const list: Group[] = over === undefined ? items.map(item => ({ head: item, note: 0, entries: [] })) : [{ head: over, note: 0, entries: [...items] }];
  return { newline: "\n", bareEnd: false, heading: 1, note: 0, remark: undefined, line, lineLast: true, groups: [{ head: "none", note: 0, entries: [] }, ...list] };
}

/** draw a document that is one list, of an outcome's entries or of outcomes, long enough for a move in each copy with an item
 * between them
 * @param random - where it is drawn from
 * @param newId - gives each item its ID
 * @param line - what its `Order confirmed` line reads
 */
export function longDraft(random: Random, newId: () => string, line: string | undefined): Draft {
  return oneList(longList(random, newId), line);
}

/** draw a document, most often a small one
 * @param random - where it is drawn from
 * @param newId - gives each item its ID
 * @param line - what its `Order confirmed` line reads
 * @param mayHaveLast - whether it may hold the last list
 */
export function randomDraft(random: Random, newId: () => string, line: string | undefined, mayHaveLast = true): Draft {
  const entries = (weights: readonly number[]): Item[] => Array.from({ length: weighted(random, weights) }, () => newItem(random, newId));
  const draft: Draft = { newline: random() < 0.05 ? "\r\n" : "\n", bareEnd: random() < 0.05, heading: weighted(random, [1, 6, 6]), note: weighted(random, [4, 1, 0, 1]), remark: random() < 0.1 ? newRemark(random) : undefined, line, lineLast: random() < 0.6,
    groups: [{ head: "none", note: 0, entries: [] }] };
  if (random() < 0.05) return draft;
  draft.groups = [{ head: "none", note: 0, entries: entries([12, 4, 2, 1]) },
    ...Array.from({ length: weighted(random, [2, 5, 5, 3, 1]) }, () => ({ head: newItem(random, newId), note: 0, entries: entries([4, 5, 4, 2, 1]) }))];
  if (mayHaveLast && random() < 0.6) {
    const at = random() < 0.15 ? 1 + below(random, draft.groups.length) : draft.groups.length;
    draft.groups.splice(at, 0, { head: "last", note: weighted(random, [4, 1, 1]), remark: random() < 0.1 ? newRemark(random) : undefined, entries: entries([4, 5, 3, 1]) });
  }
  return draft;
}

function itemText({ id, words: { title, why, own, note, wrapped, idFirst, tight, remark } }: Item, role: "outcome" | "entry"): string {
  const idLine = `- _Id:_ \`${id}\``, fields: string[] = [];
  if (why > 0) fields.push(`- _Why here:_ Reason ${why}${wrapped ? ", which goes on\n  over a second line" : ""}`);
  if (own > 0 && role === "entry") fields.push(`- _Work:_ \`unit-${own}\`${wrapped ? ",\n  `unit-more`" : ""}`);
  if (own > 0 && role === "outcome") fields.push(...(own === 2 ? [] : [`- _By:_ \`2027-0${own}-28\``]), ...(own === 1 ? [] : [`- _Done when:_ check ${own} is green`]));
  const heading = role === "outcome" ? `## ${OUTCOMES[title] ?? ""}` : `### ${ENTRIES[title] ?? ""}`;
  const listed = (idFirst ? [idLine, ...fields] : [...fields, idLine]).join("\n");
  return [`${heading}\n${tight ? "" : "\n"}${listed}`, NOTES[note] ?? "", remarkText(remark)].filter(text => text !== "").join("\n\n");
}

/** a long document, a copy of it that removed one item, and a copy that reworded that item */
export interface RemovedAndReworded { readonly base: Draft; readonly removed: Draft; readonly reworded: Draft }

/** a long list taken apart at an item with two others or more on each side, and the way to write its parts as a document again */
function takenApart(random: Random, newId: () => string, line: string | undefined) {
  const { items, over } = longList(random, newId), at = 2 + below(random, items.length - 4), item = items.slice(at, at + 1);
  return { above: items.slice(0, at), item, again: item.map(each => reworded(random, each)), below: items.slice(at + 1), draft: (...parts: Item[][]) => oneList({ items: parts.flat(), over }, line) };
}

function withOneMoved(random: Random, items: readonly Item[]): Item[] {
  const others = [...items], from = below(random, items.length), moved = others.splice(from, 1);
  others.splice(anotherPlace(random, from, others.length), 0, ...moved);
  return others;
}

/** draw two copies that each moved an item on their own side of one that the first removed and the second reworded
 * @param random - where they are drawn from
 * @param newId - gives each item its ID
 * @param line - what every `Order confirmed` line reads
 * @returns the documents, and `merged`, which has both moves and the reworded item between them
 */
export function movedBesideRemoved(random: Random, newId: () => string, line: string | undefined): RemovedAndReworded & { readonly merged: Draft } {
  const { above, item, again, below: under, draft } = takenApart(random, newId, line), movedAbove = withOneMoved(random, above), movedUnder = withOneMoved(random, under);
  const copies = random() < 0.5 ? { removed: draft(movedAbove, under), reworded: draft(above, again, movedUnder) } : { removed: draft(above, movedUnder), reworded: draft(movedAbove, again, under) };
  return { base: draft(above, item, under), ...copies, merged: draft(movedAbove, again, movedUnder) };
}

/** draw a copy that put others in the place of an item it removed, one from above it, one from below and a new one, and a copy
 * that only reworded that item
 * @param random - where they are drawn from
 * @param newId - gives each item its ID
 * @param line - what every `Order confirmed` line reads
 */
export function filledWhereRemoved(random: Random, newId: () => string, line: string | undefined): RemovedAndReworded {
  const { above, item, again, below: under, draft } = takenApart(random, newId, line), upper = [...above], lower = [...under], there: Item[] = [];
  for (const one of [...upper.splice(below(random, upper.length), 1), ...lower.splice(below(random, lower.length), 1), newItem(random, newId)]) there.splice(below(random, there.length + 1), 0, one);
  return { base: draft(above, item, under), removed: draft(upper, there, lower), reworded: draft(above, again, under) };
}

/** write a draft out as a document's text */
export function written({ newline, bareEnd, heading, note, remark, line, lineLast, groups }: Draft): string {
  const above = [heading === 0 ? "" : "# Direction", heading === 2 ? "_What is wanted, in order._" : "", remarkText(remark), NOTES[note] ?? ""];
  if (line !== undefined) above.splice(lineLast ? above.length : 1, 0, `- _Order confirmed:_ \`${line}\``);
  const blocks: { text: string; blanks: number }[] = above.filter(text => text !== "").map(text => ({ text, blanks: 1 }));
  for (const { head, note: own, remark: ownRemark, entries } of groups) {
    if (head === "last") blocks.push({ text: [`## ${DIRECTION_CONFIG.lastList}`, remarkText(ownRemark), NOTES[own] ?? ""].filter(part => part !== "").join("\n\n"), blanks: 1 });
    else if (head !== "none") blocks.push({ text: itemText(head, "outcome"), blanks: head.blanks });
    blocks.push(...entries.map(entry => ({ text: itemText(entry, "entry"), blanks: entry.blanks })));
  }
  const text = blocks.map(block => `${block.text}\n${"\n".repeat(block.blanks)}`).join("").trimEnd();
  return `${text}${text === "" || bareEnd ? "" : "\n"}`.replaceAll("\n", newline);
}

/** what one change needs: the draft it changes in place, its own source of numbers, and what the person doing it stamps */
interface Change { readonly draft: Draft; readonly random: Random; readonly newId: () => string; readonly date: string; readonly mayHaveLast: boolean }

function places({ groups }: Draft): { group: Group; index: number }[] {
  return groups.flatMap(group => group.entries.map((_, index) => ({ group, index })));
}

function takeEntry(change: Change, from: readonly { group: Group; index: number }[]): { group: Group; index: number; entry: Item } | undefined {
  const place = oneOf(change.random, from), entry = place?.group.entries[place.index];
  if (place === undefined || entry === undefined) return undefined;
  place.group.entries.splice(place.index, 1);
  return { ...place, entry };
}

/** draw where an item goes that was taken from `from` and leaves `others` behind: half the time past one neighbor, and else anywhere */
function anotherPlace(random: Random, from: number, others: number): number {
  if (random() < 0.5) return from === 0 ? 1 : from === others || random() < 0.5 ? from - 1 : from + 1;
  const to = below(random, others);
  return to < from ? to : to + 1;
}

function moveWithin(change: Change): boolean {
  const taken = takeEntry(change, places(change.draft).filter(({ group }) => group.entries.length > 1));
  if (taken === undefined) return false;
  taken.group.entries.splice(anotherPlace(change.random, taken.index, taken.group.entries.length), 0, taken.entry);
  return true;
}

function moveAcross(change: Change): boolean {
  const { draft, random } = change;
  if (places(draft).length === 0) return false;
  if (change.mayHaveLast && random() < 0.2 && !draft.groups.some(({ head }) => head === "last")) draft.groups.push({ head: "last", note: 0, entries: [] });
  if (draft.groups.length < 2) return false;
  const taken = takeEntry(change, places(draft)), to = oneOf(random, draft.groups.filter(group => group !== taken?.group));
  if (taken === undefined || to === undefined) return false;
  to.entries.splice(below(random, to.entries.length + 1), 0, taken.entry);
  return true;
}

function outcomesAt({ groups }: Draft): number[] {
  return groups.flatMap(({ head }, index) => typeof head === "string" ? [] : [index]);
}

function moveOutcome({ draft, random }: Change): boolean {
  const before = outcomesAt(draft), from = below(random, before.length), [group] = before.length < 2 ? [] : draft.groups.splice(before[from] ?? 0, 1);
  if (group === undefined) return false;
  const others = outcomesAt(draft), to = anotherPlace(random, from, others.length);
  draft.groups.splice(others[to] ?? (others.at(-1) ?? 0) + 1, 0, group);
  return true;
}

function anotherChoice(random: Random, choices: number, now: number): number { return (now + 1 + below(random, choices - 1)) % choices; }

function reworded(random: Random, item: Item): Item {
  const { words: now } = item, field = weighted(random, [2, 4, 3, 1]);
  const next = field === 0 ? { title: anotherChoice(random, ENTRIES.length, now.title) } : field === 1 ? { why: anotherChoice(random, CHOICES, now.why) }
    : field === 2 ? { own: anotherChoice(random, CHOICES, now.own) } : { note: anotherChoice(random, NOTES.length, now.note) };
  return { ...item, words: { ...now, ...next } };
}

function changeItems(draft: Draft, read: (item: Item) => Item): void {
  draft.groups = draft.groups.map(group => ({ ...group, head: typeof group.head === "string" ? group.head : read(group.head), entries: group.entries.map(read) }));
}

/** reword the items that `chosen` picks, in place */
export function rewordItems(draft: Draft, random: Random, chosen: (id: string) => boolean): void {
  changeItems(draft, item => chosen(item.id) ? reworded(random, item) : item);
}

/** the ID of each item of a draft that says what `fits` asks for, an outcome's before those of its entries */
export function itemIds({ groups }: Draft, fits: (words: Words) => boolean = () => true): string[] {
  return groups.flatMap(({ head, entries }) => [...(typeof head === "string" ? [] : [head]), ...entries]).filter(({ words: said }) => fits(said)).map(({ id }) => id);
}

function rewordOne({ draft, random }: Change): boolean {
  const id = oneOf(random, itemIds(draft));
  rewordItems(draft, random, each => each === id);
  return id !== undefined;
}

function rewordOther({ draft, random }: Change): boolean {
  const last = draft.groups.findIndex(({ head }) => head === "last"), group = draft.groups[last];
  if (group === undefined || random() < 0.6) draft.note = anotherChoice(random, NOTES.length, draft.note);
  else draft.groups[last] = { ...group, note: anotherChoice(random, 3, group.note) };
  return true;
}

/** change a comment over several lines, where the document has one more often than where it has none */
function changeRemark({ draft, random }: Change): boolean {
  const groups = draft.groups, last = groups.findIndex(({ head }) => head === "last"), holders = itemIds(draft, ({ remark }) => remark !== undefined);
  const inLast = groups[last], held = [...draft.remark === undefined ? [] : ["top"], ...inLast?.remark === undefined ? [] : ["last"], ...holders];
  const at = oneOf(random, held.length > 0 && random() < 0.95 ? held : ["top", ...inLast === undefined ? [] : ["last"], ...itemIds(draft)]);
  if (at === "top") draft.remark = changedRemark(random, draft.remark);
  else if (at === "last" && inLast !== undefined) groups[last] = { ...inLast, remark: changedRemark(random, inLast.remark) };
  else changeItems(draft, item => item.id === at ? { ...item, words: { ...item.words, remark: changedRemark(random, item.words.remark) } } : item);
  return true;
}

function addEntry({ draft, random, newId }: Change): boolean {
  const entries = oneOf(random, draft.groups)?.entries;
  entries?.splice(below(random, entries.length + 1), 0, newItem(random, newId));
  return true;
}

function addOutcome({ draft, random, newId }: Change): boolean {
  const others = outcomesAt(draft), head = newItem(random, newId);
  draft.groups.splice(oneOf(random, [...others, (others.at(-1) ?? 0) + 1]) ?? 1, 0, { head, note: 0, entries: random() < 0.3 ? [newItem(random, newId)] : [] });
  return true;
}

function removeEntry(change: Change): boolean { return takeEntry(change, places(change.draft)) !== undefined; }

function removeOutcome({ draft, random }: Change): boolean {
  const at = oneOf(random, outcomesAt(draft));
  if (at !== undefined) draft.groups.splice(at, 1);
  return at !== undefined;
}

/** take an outcome's heading and own text out, so that its entries fall to what stands above, with `instead` before them */
function dissolve({ draft, random }: Change, instead: (head: Item) => Item[]): boolean {
  const at = oneOf(random, outcomesAt(draft)), above = at === undefined ? undefined : draft.groups[at - 1], group = at === undefined ? undefined : draft.groups[at];
  if (at === undefined || above === undefined || group === undefined || typeof group.head === "string") return false;
  above.entries.push(...instead(group.head), ...group.entries);
  draft.groups.splice(at, 1);
  return true;
}

function removeHeading(change: Change): boolean { return dissolve(change, () => []); }

function outcomeToEntry(change: Change): boolean { return dissolve(change, head => [{ ...head, id: change.newId() }]); }

function entryToOutcome(change: Change): boolean {
  const taken = takeEntry(change, places(change.draft));
  if (taken === undefined) return false;
  change.draft.groups.splice(change.draft.groups.indexOf(taken.group) + 1, 0, { head: { ...taken.entry, id: change.newId() }, note: 0, entries: taken.group.entries.splice(taken.index) });
  return true;
}

function moveLastList({ draft, random, mayHaveLast }: Change): boolean {
  if (!mayHaveLast) return false;
  const at = draft.groups.findIndex(({ head }) => head === "last"), [group] = at < 0 ? [] : draft.groups.splice(at, 1);
  if (group !== undefined && group.entries.length === 0 && random() < 0.5) return true;
  draft.groups.splice(1 + below(random, draft.groups.length), 0, group ?? { head: "last", note: 0, entries: [] });
  return true;
}

function confirm({ draft, date }: Change): boolean { draft.line = date; return true; }

function question({ draft }: Change): boolean { draft.line = "unconfirmed"; return true; }

/** each change by name: how often it is drawn beside the others, whether it adds, moves or removes an item, and the change */
const EDITS: Readonly<Record<string, { readonly weight: number; readonly items: boolean; readonly apply: (change: Change) => boolean }>> = {
  "an entry moved within its list": { weight: 4, items: true, apply: moveWithin },
  "an entry moved to another list": { weight: 3, items: true, apply: moveAcross },
  "an outcome moved with its entries": { weight: 3, items: true, apply: moveOutcome },
  "an item reworded": { weight: 5, items: false, apply: rewordOne },
  "other text reworded": { weight: 1, items: false, apply: rewordOther },
  "a comment over several lines changed": { weight: 1, items: false, apply: changeRemark },
  "an entry added": { weight: 2, items: true, apply: addEntry },
  "an outcome added": { weight: 1, items: true, apply: addOutcome },
  "an entry removed": { weight: 2, items: true, apply: removeEntry },
  "an outcome removed with its entries": { weight: 1, items: true, apply: removeOutcome },
  "an outcome's heading removed": { weight: 1, items: true, apply: removeHeading },
  "an outcome turned into an entry": { weight: 0.7, items: true, apply: outcomeToEntry },
  "an entry turned into an outcome": { weight: 0.7, items: true, apply: entryToOutcome },
  "the last list moved, added or taken out": { weight: 0.7, items: false, apply: moveLastList },
  "the order confirmed": { weight: 2.5, items: false, apply: confirm },
  "the order questioned": { weight: 0.6, items: false, apply: question },
};
const WITHIN_ITEMS = ["an entry moved within its list", "an entry moved to another list", "an outcome moved with its entries", "an item reworded", "an entry removed",
  "an outcome removed with its entries", "an outcome's heading removed", "an outcome turned into an entry", "an entry turned into an outcome"];

/** what the two copies made around an item that one of them removed did with it */
export const BESIDE = { removed: "an item removed beside moves", reworded: "an item reworded that the other copy removed" };

/** the name of every change that a copy can hold, and of a copy with none */
export const EDIT_NAMES: readonly string[] = [...Object.keys(EDITS), ...Object.values(BESIDE), "nothing at all"];

/** who changes a document: the date they confirm with, their own IDs, and how many changes they make at most */
export interface Editor {
  readonly date: string;
  readonly newId: () => string;
  /** how many changes beside those that the settings below add, drawn when it is left out */
  readonly count?: number;
  /** a seed for the first change, so that two editors who share it start with the same one */
  readonly opening?: number;
  /** what to begin with: a move within a list, or some changes of a comment over several lines */
  readonly begins?: "move" | "comment";
  /** leave other text, the line and the last list's heading as they are, and add an item at the end, so that the order changed */
  readonly itemsOnly?: boolean;
}

/** change a draft as a person would, in its file or by commands
 * @param draft - the document they start from, left as it is
 * @param random - where the changes are drawn from
 * @param editor - who makes them
 * @returns the changed document and the name of each change. in the file, a change of items also dates the order, unless a
 *   person still has to look at it.
 */
export function edited(draft: Draft, random: Random, { date, newId, count = weighted(random, [2, 14, 12, 7, 2, 2]), opening, begins, itemsOnly = false }: Editor): { draft: Draft; edits: string[] } {
  const copy: Draft = { ...draft, groups: draft.groups.map(group => ({ ...group, entries: [...group.entries] })) }, edits: string[] = [];
  const names = itemsOnly ? WITHIN_ITEMS : Object.keys(EDITS), weights = names.map(name => EDITS[name]?.weight ?? 0);
  const inFile = !itemsOnly && random() < 0.6;
  const change = (name: string, own: Random): boolean => {
    const applied = EDITS[name]?.apply({ draft: copy, random: own, newId, date, mayHaveLast: !itemsOnly }) === true;
    if (applied) edits.push(name);
    return applied;
  };
  if (begins === "comment") for (let changes = 1 + below(random, 2); changes > 0; changes -= 1) change("a comment over several lines changed", random);
  if (begins === "move" && !change("an entry moved within its list", random)) change("an outcome moved with its entries", random);
  for (let step = 0; step < count; step += 1) {
    const own = step === 0 && opening !== undefined ? seededRandom(opening) : random;
    change(names[weighted(own, weights)] ?? "", own);
  }
  if (itemsOnly) change("an outcome added", random);
  if (inFile && copy.line !== "unconfirmed" && edits.some(name => EDITS[name]?.items)) copy.line = date;
  return { draft: copy, edits: edits.length === 0 ? ["nothing at all"] : edits };
}
