/** the answer about a name, from what the stored records show, and the words that say it */
import { localCalendarDate } from "../local-calendar-date.js";
import type { NameAnswer, NameHolder, NameRecords, NameRepair } from "./name-schema.js";

type Holder<K extends NameHolder["is"]> = Extract<NameHolder, { is: K }>;

/**
 * decide what a name is, and the edit that repairs it
 *
 * the edit is there only when one thing has the name or ever had it, every name it puts in surely means its unit, and no
 * record that might change that is missing.
 */
export function answerName({ name, holders, gaps }: NameRecords): NameAnswer {
  const asked = { name, gaps: [...gaps] }, settled = { ...asked, repair: null };
  const units = holders.filter((holder): holder is Holder<"unit"> => holder.is === "unit"), open = units.filter(({ state }) => state === "open");
  // an open unit that has the name comes before one that gave it up, and two of either kind leave no way to choose
  const current = open.filter(unit => unit.name === name), tied: readonly NameHolder[] = current.length > 0 ? current : open;
  if (tied.length > 1) return { kind: "several-open", ...settled, units: current.length > 0 ? current : open, others: holders.filter(holder => !tied.includes(holder)) };
  const fitting = units.find(unit => unit.name === name && unit.fits);
  if (fitting) return { kind: "one-unit", ...settled, unit: fitting, others: holders.filter(holder => holder !== fitting) };
  const [only] = holders;
  if (only === undefined) return { kind: "unknown", ...settled };
  if (holders.length > 1) return { kind: "undecided", ...settled, holders: [...holders] };
  const repair = gaps.length > 0 ? null : repairFor(only, name);
  switch (only.is) {
    case "unit": return only.name === name ? { kind: "undecided", ...settled, holders: [only] } : { kind: "former-name", ...asked, repair, unit: only };
    case "split-unit": return { kind: "split", ...asked, repair, unit: only };
    case "abandoned-unit": return { kind: "abandoned", ...settled, unit: only };
    case "renamed-unit": return { kind: "undecided", ...settled, holders: [only] };
    case "unreadable-unit": return { kind: "unreadable", ...settled, unit: only };
    case "cohort": return { kind: "cohort", ...settled, cohort: only };
    case "errand": return { kind: "errand", ...settled, errand: only };
  }
}

function repairFor(holder: NameHolder, takeOut: NameRecords["name"]): NameRepair | null {
  const units = holder.is === "unit" ? [holder] : holder.is === "split-unit" ? holder.destinations : [];
  return units.length > 0 && units.every(({ fits }) => fits) ? { takeOut, putIn: [...new Set(units.map(({ name }) => name))] } : null;
}

/** say an answer in words, a line for each thing it says */
export function describeNameAnswer(answer: NameAnswer): string[] {
  const { name, gaps } = answer;
  const doubts = gaps.map(({ condition, remedy }) => `Missing or unreadable: ${condition} ${remedy.text}`);
  if (answer.kind === "one-unit") return [`${quoted(name)} is ${describeHolder(answer.unit, name)} It needs no repair.`,
    ...listHolders("The records also show that it is, or was:", answer.others, name), ...doubts];
  return [...describeFinding(answer), describeRepair(answer), ...doubts];
}

function describeFinding(answer: Exclude<NameAnswer, { kind: "one-unit" }>): string[] {
  const { name } = answer, asked = quoted(name);
  switch (answer.kind) {
    case "unknown": return [`No record ${answer.gaps.length === 0 ? "in this clone" : "that could be read"} carries the name ${asked}.`];
    case "several-open": return listHolders(`More than one open design unit has or had the name ${asked}:`, [...answer.units, ...answer.others], name);
    case "undecided": return listHolders(`The records do not settle which design unit ${asked} means. It is, or was:`, answer.holders, name);
    case "cohort": return [`${asked} is ${describeHolder(answer.cohort, name)}`];
    case "errand": return [`${asked} is ${describeHolder(answer.errand, name)}`];
    case "former-name": case "split": case "abandoned": case "unreadable": return [`${asked} is ${describeHolder(answer.unit, name)}`];
  }
}

function listHolders(heading: string, holders: readonly NameHolder[], name: string): string[] {
  return holders.length === 0 ? [] : [heading, ...holders.map(holder => `- ${describeHolder(holder, name, holder.uid)}`)];
}

/** finish the sentence that says what a name is */
function describeHolder(holder: NameHolder, name: string, uid?: string): string {
  const id = uid === undefined ? "" : `, UID ${uid}`, renamed = holder.name !== name;
  const unit = (state = ""): string => renamed ? `a former name of the ${state}design unit ${quoted(holder.name)}${id}`
    : `${state === "open " ? "an" : "a"} ${state}design unit${id}`;
  switch (holder.is) {
    case "unit": return `${unit(`${holder.state} `)}.`;
    case "split-unit": return `${unit()}, which a split retired. ${holder.destinations.length === 0 ? "The records name no design unit that got its work."
      : `Its work went to ${listNames(holder.destinations)}.`}`;
    case "abandoned-unit": return `${unit()}, which was abandoned ${holder.abandonedAt === null ? "on a date its history does not give"
      : `on ${localCalendarDate(new Date(holder.abandonedAt))}`}. ARC records no reason for it.`;
    case "renamed-unit": return `the old name of a design unit${id}. It was renamed to ${quoted(holder.renamedTo)}, which now leads to no one unit. Check that name next.`;
    case "unreadable-unit": return `${unit()}, whose record cannot be read. ${holder.condition} ${holder.remedy.text}`;
    case "cohort": return `${holder.state === "open" ? "an open" : "a closed"} cohort${renamed ? `, now named ${quoted(holder.name)}` : ""}${id}, and not a design unit. ${
      holder.units.length === 0 ? "It has no open design unit." : `Its open design units: ${listNames(holder.units)}.`}`;
    case "errand": return `an ${holder.state} Errand${renamed ? `, now named ${quoted(holder.name)}` : ""}${id}, and not a design unit.`;
  }
}

function describeRepair(answer: NameAnswer): string {
  if (answer.repair !== null) return `Repair: put ${listNames(answer.repair.putIn.map(name => ({ name })))} in place of ${quoted(answer.repair.takeOut)} on the \`Work\` line.`;
  if (answer.kind !== "former-name" && answer.kind !== "split") return "No repair follows from the records.";
  if (answer.gaps.length > 0) return "No repair is offered, because a record that might change the answer is missing or cannot be read.";
  if (answer.kind === "former-name") return `No repair is offered, because ${quoted(answer.unit.name)} does not surely mean that unit.`;
  const unsure = answer.unit.destinations.filter(({ fits }) => !fits);
  return unsure.length === 0 ? "No repair is offered, because the split names no unit that got its work."
    : `No repair is offered, because the units that got the work are not surely what ${listNames(unsure)} would mean.`;
}

function quoted(name: string): string { return `\`${name}\``; }

function listNames(named: readonly { readonly name: string }[]): string {
  const names = named.map(({ name }) => quoted(name)), last = names.pop() ?? "";
  return names.length === 0 ? last : `${names.join(", ")} and ${last}`;
}
