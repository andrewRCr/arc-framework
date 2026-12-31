/** an order in text, as the project view opens with the project's and as `arc direction` prints either one whole */
import { DIRECTION_NAMES, type DirectionDocument } from "../inbox/direction-name.js";
import { describeFlag } from "./flags.js";
import { describeUnitState } from "./names.js";
import type { Direction, DirectionEntry, DirectionOutcome, Flag } from "./schema.js";

/** how much of the order to print */
export interface OrderLayout {
  /** how many entries of each outcome to print, every one when this is left out */
  readonly entries?: number;
  /** whether each item shows its ID and its version */
  readonly versions?: boolean;
  /** whose order it is, the project's when this is left out */
  readonly document?: DirectionDocument;
}

type Readable = Extract<Direction, { kind: "readable" }>;
/** how many entries of each outcome the project view prints */
const BLOCK_ENTRIES = 10;
const LABELS = { now: "Now", next: "Next", later: "Later" } as const;
const IN_CONFLICT = "In conflict";
/** the printed name of a group whose entries serve no outcome, which no document holds */
const NO_OUTCOME = "No outcome yet";

/** lay out the section that the project view opens with, which prints the first ten entries of each outcome */
export function renderDirectionBlock(direction: Direction): string {
  return `## Direction\n\n${renderOrder(direction, { entries: BLOCK_ENTRIES })}`;
}

/** lay out the whole order for a person who means to change it: the document's version and when a person last confirmed the
 * order, then every item with its ID and its version
 * @param direction - the order
 * @param document - whose it is
 */
export function renderWholeDirection(direction: Direction, document: DirectionDocument): string {
  const order = renderOrder(direction, { versions: true, document });
  return direction.kind === "readable" ? `${document === "personal" ? "Your direction" : "Direction"} at version ${direction.version}, ${confirmedWhen(direction)}.\n\n${order}` : order;
}

function confirmedWhen({ orderConfirmed: date }: Readable): string {
  if (date === null) return "never confirmed";
  return date === "unconfirmed" ? "not confirmed since a merge changed it" : `confirmed on ${date}`;
}

/** lay out the order, or say in one line why there is none to show */
export function renderOrder(direction: Direction, layout: OrderLayout = {}): string {
  const { document = "project" } = layout, isOwn = document === "personal";
  if (direction.kind === "absent") return `${isOwn ? "You have written no direction of your own yet." : "No direction is written yet."} arc route --to ${DIRECTION_NAMES[document]} adds a first entry, and its --template prints the shape.`;
  if (direction.kind === "unreadable") return oneLine(`${isOwn ? "Your direction" : "The project's direction"} cannot be read. ${ended(direction.condition)} ${direction.remedy.text}`);
  const { flags, groups, unnamed } = direction;
  return [flags.map(flagLine), ...groups.flatMap(group => groupBlocks(group, layout)), ...unnamedBlocks(unnamed)]
    .filter(lines => lines.length > 0).map(lines => lines.join("\n")).join("\n\n");
}

function groupBlocks({ outcome, entries }: Readable["groups"][number], layout: OrderLayout): string[][] {
  // a conflict waits for a person, so an entry that has one is printed wherever it stands
  const shown = entries.filter((entry, index) => index < (layout.entries ?? Infinity) || isConflicted(entry)), left = entries.length - shown.length;
  return [outcome === null ? [`**${NO_OUTCOME}**`] : outcomeLines(outcome, layout), shown.flatMap(entry => entryLines(entry, layout)),
    left === 0 ? [] : [`${left} more ${left === 1 ? "entry" : "entries"}. arc direction prints them all.`]];
}

function outcomeLines(outcome: DirectionOutcome, layout: OrderLayout): string[] {
  const { place, title, fields: { By: by }, counts: { now, next, later }, flags } = outcome;
  return [[`**${place}. ${title}**`, ...isConflicted(outcome) ? [IN_CONFLICT] : [], ...by === undefined ? [] : [`by ${by}`],
    `${now} ${LABELS.now}, ${next} ${LABELS.next}, ${later} ${LABELS.later}`, ...versionOf(outcome, layout)].join(" · "), ...flags.map(flagLine)];
}

/** an entry's title and label, then under them a line for each unit it names, its reason, and what is wrong with it */
function entryLines(entry: DirectionEntry, layout: OrderLayout): string[] {
  const { place, title, label, names, flags, fields: { "Why here": reason } } = entry, marker = `${place}. `;
  const ofName = (name: string): Flag | undefined => flags.find(({ about }) => about.kind === "name" && about.name === name);
  const under = [
    ...names.map(({ name, state }) => {
      const flag = ofName(name);
      return state !== null ? `\`${name}\` ${describeUnitState(state)}` : flag === undefined ? `\`${name}\`` : flagLine(flag);
    }),
    ...reason === undefined ? [] : [oneLine(reason)],
    ...flags.filter(({ about }) => about.kind !== "name").map(flagLine),
  ];
  return [[`${marker}${title}`, label === null ? IN_CONFLICT : LABELS[label], ...versionOf(entry, layout)].join(" · "), ...under.map(line => `${" ".repeat(marker.length)}${line}`)];
}

function unnamedBlocks({ running, ready }: Readable["unnamed"]): string[][] {
  const lines = [...running.flatMap(({ flags }) => flags.map(flagLine)), ...ready === 0 ? [] : [`${ready} ready design ${ready === 1 ? "unit" : "units"}`]];
  return lines.length === 0 ? [] : [["**In no entry**"], lines.map(line => `- ${line}`)];
}

function isConflicted({ flags }: Pick<DirectionEntry, "flags">): boolean { return flags.some(({ code }) => code === "conflict"); }

function versionOf({ id, version }: Pick<DirectionEntry, "id" | "version">, { versions = false }: OrderLayout): string[] {
  return versions ? [`${id ?? "no ID"} ${version}`] : [];
}

function flagLine(flag: Flag): string { return oneLine(`Flag: ${describeFlag(flag)} ${flag.remedy.text}`); }

/** a refusal from the store can lack its period */
function ended(sentence: string): string { return /[.!?]\s*$/u.test(sentence) ? sentence : `${sentence}.`; }

/** a field's value keeps the lines that its author wrapped it onto, and a refusal can hold a list */
function oneLine(text: string): string { return text.replace(/\s+/gu, " ").trim(); }
