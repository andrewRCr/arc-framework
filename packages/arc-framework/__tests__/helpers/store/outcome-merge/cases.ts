/** what a merge is given: a base and two changed copies, drawn at random, and some whose right result is plain without a merge */
import { withLastListLast } from "../../../../src/lib/store/concurrency/last-list.js";
import { DIRECTION_CONFIG } from "../../../../src/lib/store/kinds/entry-configs.js";
import { BESIDE, edited, filledWhereRemoved, freshIds, itemIds, longDraft, movedBesideRemoved, randomDraft, rewordItems, written, type Draft, type Editor, type Group, type Item } from "./documents.js";
import { newRemark } from "./remarks.js";
import { below, seededRandom, type Random } from "./seeded.js";

/** which base a merge gets: the version the copies parted from, one that this version was itself edited from, or none */
export type BaseKind = "right" | "older" | "none";
/** every kind of base, in the order that figures list them */
export const BASE_KINDS: readonly BaseKind[] = ["right", "older", "none"];

/** the documents of one merge */
export interface MergeCase {
  readonly baseKind: BaseKind;
  readonly base: string;
  readonly current: string;
  readonly incoming: string;
  readonly edits: { readonly current: readonly string[]; readonly incoming: readonly string[] };
}
/** a merge whose right result follows from how it was made, and how it was made */
export interface KnownCase extends MergeCase { readonly made: string; readonly result: string }

/** where a case draws its numbers and its IDs from */
interface Source { readonly random: Random; readonly newId: () => string }

// the day says who gave a date and the month when, so that of two copies either may be the later
const DAYS = { older: "2026-01-03", base: "2026-02-09", current: 16, incoming: 23 };
function dateOf(random: Random, copy: "current" | "incoming"): string { return `2026-0${3 + below(random, 4)}-${DAYS[copy]}`; }

/** how both copies start: with one sort of change each, or with the very same change */
type Start = Pick<Editor, "opening" | "begins" | "count">;

/** change a draft as one of the two copies, now and then by a confirmation and nothing else */
function copyOf(draft: Draft, { random, newId }: Source, copy: "current" | "incoming", how: Start = {}): { draft: Draft; edits: readonly string[] } {
  const date = dateOf(random, copy);
  if (random() < 0.1) return { draft: { ...draft, line: date }, edits: ["the order confirmed"] };
  return edited(draft, random, { date, newId, ...how });
}

function anyLine(random: Random, date: string): string | undefined {
  const draw = random();
  return draw < 0.2 ? undefined : draw < 0.32 ? "unconfirmed" : date;
}

/** put a comment over several lines above the first item, or in the last list when there is one */
function withRemark(draft: Draft, random: Random): Draft {
  const inLast = draft.groups.some(({ head }) => head === "last") && random() < 0.5, remark = newRemark(random);
  return inLast ? { ...draft, groups: draft.groups.map(group => group.head === "last" ? { ...group, remark } : group) } : { ...draft, remark };
}

/** two copies around an item that one removed and the other reworded, each with at most one more change */
function besideRemoved(source: Source, line: string | undefined): MergeCase {
  const { random, newId } = source, drafts = (random() < 0.6 ? movedBesideRemoved : filledWhereRemoved)(random, newId, line);
  const made = (which: keyof typeof BESIDE, copy: "current" | "incoming"): { draft: Draft; edits: readonly string[] } => {
    const { draft, edits } = copyOf(drafts[which], source, copy, { count: below(random, 2) });
    return { draft, edits: [BESIDE[which], ...edits] };
  };
  const removes = random() < 0.5, current = made(removes ? "removed" : "reworded", "current"), incoming = made(removes ? "reworded" : "removed", "incoming");
  return { baseKind: "right", base: written(drafts.base), current: written(current.draft), incoming: written(incoming.draft), edits: { current: current.edits, incoming: incoming.edits } };
}

/** draw the documents of one merge
 * @param seed - the same seed gives the same documents
 */
export function randomCase(seed: number): MergeCase {
  const random = seededRandom(seed), newId = freshIds(random), kind = random();
  const baseKind = kind < 0.6 ? "right" : kind < 0.85 ? "older" : "none";
  const line = anyLine(random, baseKind === "older" ? DAYS.older : DAYS.base), sort = random(), begins = sort < 0.18 ? "move" : sort < 0.34 ? "comment" : undefined;
  if (baseKind === "right" && sort >= 0.34 && sort < 0.46) return besideRemoved({ random, newId }, line);
  const start = begins === "move" ? longDraft(random, newId, line) : begins === "comment" ? withRemark(randomDraft(random, newId, line), random) : randomDraft(random, newId, line);
  const parting = baseKind === "older" ? edited(start, random, { date: DAYS.base, newId, count: 1 + below(random, 4) }).draft : start;
  const how: Start = begins !== undefined ? { begins, count: below(random, 2) } : random() < 0.2 ? { opening: below(random, 0x7fffffff) } : {};
  const current = copyOf(parting, { random, newId }, "current", how), incoming = copyOf(parting, { random, newId }, "incoming", how);
  return { baseKind, base: baseKind === "none" ? "" : written(start), current: written(current.draft), incoming: written(incoming.draft), edits: { current: current.edits, incoming: incoming.edits } };
}

type Known = Pick<KnownCase, "made" | "base" | "current" | "incoming" | "result">;
function result(draft: Draft, line = draft.line): string { return withLastListLast(written({ ...draft, line }), DIRECTION_CONFIG); }

function start({ random, newId }: Source): Draft { return (random() < 0.15 ? longDraft : randomDraft)(random, newId, anyLine(random, DAYS.base)); }

function oneChanged(source: Source): Known {
  const base = start(source), copy = copyOf(base, source, "current").draft;
  return { made: "one copy alone changed", base: written(base), current: written(copy), incoming: written(base), result: result(copy) };
}

function bothTheSame(source: Source): Known {
  const base = start(source), copy = copyOf(base, source, "current").draft;
  return { made: "both copies hold the same", base: written(base), current: written(copy), incoming: written(copy), result: result(copy) };
}

/** two documents joined at an outcome that nobody touched, one changed in each copy, so each copy's changes hold in its part */
function twoParts({ random, newId }: Source): Known {
  const line = random() < 0.3 ? undefined : DAYS.base, draft = random() < 0.3 ? longDraft : randomDraft, front = draft(random, newId, line, false), back = draft(random, newId, undefined);
  const between = randomDraft(random, newId, undefined, false).groups[1]?.head ?? "none";
  if (between === "none" || between === "last") return twoParts({ random, newId });
  const join = (first: Draft, second: Draft, read = first.line): Draft =>
    ({ ...first, line: read, groups: [...first.groups, ...second.groups.map((group, index) => index === 0 ? { ...group, head: between } : group)] });
  const changedFront = edited(front, random, { date: "", newId, itemsOnly: true }).draft, changedBack = edited(back, random, { date: "", newId, itemsOnly: true }).draft;
  return { made: "each copy changed its own part", base: written(join(front, back)), result: result(join(changedFront, changedBack), "unconfirmed"),
    current: written(join(changedFront, back, random() < 0.5 ? dateOf(random, "current") : line)), incoming: written(join(front, changedBack, random() < 0.5 ? dateOf(random, "incoming") : line)) };
}

function confirmedBeside({ random, newId }: Source): Known {
  const base = start({ random, newId }), copy = edited(base, random, { date: "", newId, itemsOnly: true }).draft;
  const line = random() < 0.4 ? dateOf(random, "current") : base.line, confirmed = { ...base, line: dateOf(random, "incoming") };
  return { made: "one copy changed the order and the other confirmed the old one", base: written(base), current: written({ ...copy, line }), incoming: written(confirmed), result: result(copy, line) };
}

function removedBesideEdit({ random, newId }: Source): Known {
  const base = start({ random, newId }), ids = new Set(itemIds(base).filter(() => random() < 0.4)), copy = { ...base };
  const under = base.groups.flatMap(({ head, entries }) => typeof head !== "string" && ids.has(head.id) ? entries.map(({ id }) => id) : []);
  const gone = new Set([...ids, ...under]);
  if (gone.size === 0) return removedBesideEdit({ random, newId });
  rewordItems(copy, random, id => gone.has(id));
  const without: Draft = { ...base, line: random() < 0.5 ? dateOf(random, "incoming") : base.line,
    groups: base.groups.filter(({ head }) => typeof head === "string" || !gone.has(head.id)).map(group => ({ ...group, entries: group.entries.filter(({ id }) => !gone.has(id)) })) };
  return { made: "one copy removed what the other edited", base: written(base), current: written(copy), incoming: written(without), result: result(copy, "unconfirmed") };
}

function movedBeside({ random, newId }: Source): Known {
  const { base, removed, reworded, merged } = movedBesideRemoved(random, newId, anyLine(random, DAYS.base));
  const dated = (draft: Draft, copy: "current" | "incoming"): string => written(random() < 0.5 ? { ...draft, line: dateOf(random, copy) } : draft);
  return { made: "each copy moved an item on its side of one that one removed and the other edited", base: written(base), current: dated(removed, "current"), incoming: dated(reworded, "incoming"), result: result(merged, "unconfirmed") };
}

/** two documents written apart, which share no item, so each list has one copy's items and then the other's */
function writtenApart({ random, newId }: Source): Known {
  const [first, second] = [start({ random, newId }), start({ random, newId })];
  if (itemIds(first).length === 0 || itemIds(second).length === 0) return writtenApart({ random, newId });
  const smallestFirst = <T>(ours: readonly T[], theirs: readonly T[], idOf: (item: T) => string): T[] => {
    const smallest = [...ours, ...theirs].map(idOf).sort()[0];
    return ours.some(item => idOf(item) === smallest) ? [...ours, ...theirs] : [...theirs, ...ours];
  };
  const withoutText = (group: Group): Group => ({ ...group, note: 0, remark: undefined });
  // the text of no item is the first one's in both, since two would clash, and so are the line ends
  const other: Draft = { ...second, newline: first.newline, heading: first.heading, note: first.note, remark: first.remark, groups: second.groups.map(withoutText) }, one: Draft = { ...first, groups: first.groups.map(withoutText) };
  const entries = (head: "none" | "last"): Group => ({ head, note: 0, entries: smallestFirst(...[one, other].map(({ groups }) => groups.find(group => group.head === head)?.entries ?? []) as [Item[], Item[]], ({ id }) => id) });
  const outcomes = [one, other].map(({ groups }) => groups.filter(({ head }) => typeof head !== "string")) as [Group[], Group[]];
  const last = [one, other].some(({ groups }) => groups.some(({ head }) => head === "last")) ? [entries("last")] : [];
  const both: Draft = { ...one, groups: [entries("none"), ...smallestFirst(...outcomes, ({ head }) => typeof head === "string" ? "" : head.id), ...last] };
  return { made: "two documents written apart", base: "", current: written(one), incoming: written(other), result: result(both, "unconfirmed") };
}

/** draw a merge whose right result is known from how it is made, so that the checks can be tried without a merge
 * @param seed - the same seed gives the same merge
 */
export function knownCase(seed: number): KnownCase {
  const random = seededRandom(seed), newId = freshIds(random), makers = [oneChanged, bothTheSame, twoParts, confirmedBeside, removedBesideEdit, writtenApart, movedBeside];
  const { made, base, current, incoming, result: right } = (makers[seed % makers.length] ?? oneChanged)({ random, newId }), exchanged = random() < 0.5;
  return { made, base, result: right, current: exchanged ? incoming : current, incoming: exchanged ? current : incoming, baseKind: "right", edits: { current: [], incoming: [] } };
}
