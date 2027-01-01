/** everything that a display of an order prints beside the document: labels, counts, states and flags */
import type { DirectionDocument } from "../inbox/direction-name.js";
import type { RecordReference } from "../store/identity.js";
import { DIRECTION_CONFIG } from "../store/kinds/entry-configs.js";
import { writeEntryList, type ParsedEntryList, type ParsedListEntry } from "../store/kinds/entry-list.js";
import { readOrderConfirmed } from "../store/kinds/order-confirmed.js";
import { flagConflict, flagDocumentConflict, flagEntry, flagOutcome, flagUnconfirmed, flagUnnamedUnit } from "./flags.js";
import { findUnnamed, isRunning, readNames, type NameReading, type UnitRecords, type UnsettledName } from "./names.js";
import { readOrder, type OrderGroup, type PlacedItem } from "./order.js";
import type { Direction, DirectionEntry, DirectionOutcome, Flag } from "./schema.js";

/** a direction document, and what its flags and states come from */
export interface DirectionInput extends UnitRecords {
  /** which document it is, for the commands that its flags name */
  readonly name: DirectionDocument;
  /** the document, parsed by the grammar of direction documents */
  readonly document: ParsedEntryList;
  /** the document's version in the store */
  readonly version: string;
  /** the records of each item's open conflicts, by the item's ID */
  readonly conflicts: ReadonlyMap<string, readonly RecordReference[]>;
  /** the records of the open conflicts that are about no one item, when there are any */
  readonly documentConflicts?: readonly RecordReference[];
  /** the date on the local calendar, as YYYY-MM-DD */
  readonly today: string;
}

/** work out what every display of the order prints. it reads the task list of each unit that is building and named, and
 * nothing else.
 * @returns the order, or `absent` when it holds neither items nor conflicts
 */
export async function workOutDirection(input: DirectionInput): Promise<Direction> {
  const empty = workOutEmptyDirection(input);
  if (empty !== undefined) return empty;
  const order = readOrder(input.document), entries = order.flatMap(group => group.entries.map(({ item }) => item));
  const readings = await readNames(entries.filter(item => conflictsOf(item, input).length === 0).flatMap(namesOf), input);
  // an entry in conflict still names its units, so none of them runs unseen
  const unnamed = findUnnamed(new Set(entries.flatMap(namesOf)), input);
  const orderConfirmed = readOrderConfirmed(writeEntryList(input.document), DIRECTION_CONFIG) ?? null;
  return { kind: "readable", version: input.version, orderConfirmed, flags: [...orderConfirmed === "unconfirmed" ? [flagUnconfirmed(input.name)] : [], ...flagOrder(input)],
    groups: order.map(group => workOutGroup(group, readings, input)),
    // a person's own order need not hold every unit that runs, so only the project's has a gap there
    unnamed: { running: unnamed.running.map(name => ({ name, flags: input.name === "project" ? [flagUnnamedUnit(name)] : [] })), ready: unnamed.ready } };
}

/** report an order without items, including any conflicts, independently of the design unit listing */
export function workOutEmptyDirection(input: Pick<DirectionInput, "document" | "version" | "conflicts" | "documentConflicts">):
  Extract<Direction, { kind: "absent" | "readable" }> | undefined {
  if (input.document.entries.length > 0) return undefined;
  const flags = flagOrder(input);
  return flags.length === 0 ? { kind: "absent" } : {
    kind: "readable", version: input.version, orderConfirmed: readOrderConfirmed(writeEntryList(input.document), DIRECTION_CONFIG) ?? null,
    flags, groups: [], unnamed: { running: [], ready: 0 },
  };
}

type Readings = ReadonlyMap<string, NameReading>;
type Group = Extract<Direction, { kind: "readable" }>["groups"][number];

function namesOf({ work = [] }: ParsedListEntry): readonly string[] { return [...new Set(work)]; }

function conflictsOf({ id }: ParsedListEntry, { conflicts }: DirectionInput): readonly RecordReference[] {
  return id === undefined ? [] : conflicts.get(id) ?? [];
}

/** a conflict over an item that the document no longer holds has no item to stand beside */
function flagOrder({ document, conflicts, documentConflicts = [] }: Pick<DirectionInput, "document" | "conflicts" | "documentConflicts">): Flag[] {
  const held = new Set(document.entries.map(({ id }) => id));
  const apart = [...documentConflicts, ...[...conflicts].flatMap(([id, records]) => held.has(id) ? [] : records)];
  return apart.length === 0 ? [] : [flagDocumentConflict(apart)];
}

function workOutGroup({ outcome, entries }: OrderGroup, readings: Readings, input: DirectionInput): Group {
  const read = entries.map(placed => workOutEntry(placed, readings, input));
  const waiting = outcome !== null && read.some(({ running }) => running) ? "next" : "later";
  const labelled = read.map(({ entry, running }): DirectionEntry => ({ ...entry, label: running === null ? null : running ? "now" : waiting }));
  return { outcome: outcome === null ? null : workOutOutcome(outcome, labelled, input), entries: labelled };
}

/** an entry without its label, and whether it is running, which an entry in conflict does not say */
function workOutEntry({ item, place }: PlacedItem, readings: Readings, input: DirectionInput): { entry: Omit<DirectionEntry, "label">; running: boolean | null } {
  const names = namesOf(item), conflicts = conflictsOf(item, input), base = describeItem(item, place);
  if (conflicts.length > 0) return { running: null, entry: { ...base, names: names.map(name => ({ name, state: null })), flags: [flagConflict(item, conflicts)] } };
  const unsettled = new Map<string, UnsettledName>(), states: DirectionEntry["names"] = [];
  for (const name of names) {
    const reading = readings.get(name) ?? { unsettled: "unmatched" };
    if ("unsettled" in reading) unsettled.set(name, reading.unsettled);
    states.push({ name, state: "state" in reading ? reading.state : null });
  }
  const shipped = states.length > 0 && states.every(({ state }) => state?.kind === "shipped");
  return { running: states.some(({ state }) => state !== null && isRunning(state)), entry: { ...base, names: states, flags: flagEntry(item, { unsettled, shipped, document: input.name }) } };
}

function workOutOutcome({ item, place }: PlacedItem, entries: readonly DirectionEntry[], input: DirectionInput): DirectionOutcome {
  const conflicts = conflictsOf(item, input), count = (label: DirectionEntry["label"]): number => entries.filter(entry => entry.label === label).length;
  return { ...describeItem(item, place), counts: { now: count("now"), next: count("next"), later: count("later") },
    flags: conflicts.length > 0 ? [flagConflict(item, conflicts)] : flagOutcome(item, { entries: entries.length, today: input.today, document: input.name }) };
}

function describeItem({ id, version, title, fields }: ParsedListEntry, place: number): Pick<DirectionEntry, "id" | "version" | "place" | "title" | "fields"> {
  return { id: id ?? null, version, place, title, fields };
}
