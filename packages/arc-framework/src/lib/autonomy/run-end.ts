/** plan what the end of an Errand writes of its run, in the batch that retires its claim, and say what the person has to hear of it */
import { caughtErrorMessage } from "../errors.js";
import type { Store } from "../store/contract.js";
import type { OwnerIdentity } from "../store/identity.js";
import { planAutonomyGrantWrite } from "../store/kinds/autonomy/index.js";
import { parseAutonomyLog, type AutonomyEntry } from "../store/kinds/autonomy-log/index.js";
import type { StoreRecord } from "../store/read.js";
import { logEntry, logRunEnd } from "./grant-change.js";
import type { AutonomyLogReading } from "./log-reading.js";
import { readAutonomyRecords, readCloneId, type AutonomyRecords } from "./read-standing.js";
import { knownFacts, settleByRecords } from "./standing.js";
import { listUnshownConcerns, type UnshownConcerns } from "./stop-report.js";

/** how an Errand ended, as the last entry of its log says it */
export type ErrandEnd = Extract<AutonomyEntry, { type: "close" }>;

/** the Errand that ends, how it ends, and where that is done */
export interface RunEndInput {
  readonly store: Pick<Store, "read" | "readMany">;
  readonly owner: OwnerIdentity;
  readonly end: ErrandEnd;
  /** a checkout of this clone that is still there, since the Errand's own can be gone by now. null where none is known */
  readonly checkoutRoot: string | null;
  readonly identity: string;
  /** the command that ends it, which the log names */
  readonly verb: string;
  readonly now: () => Date;
  readonly random: () => number;
}

/** what a person has to hear of a run that ends with its Errand */
export interface RunEndNews {
  readonly slug: string;
  /** why its records were left as they are, or null where they were not */
  readonly note: string | null;
  readonly concerns: UnshownConcerns;
}

/** what an end writes of the run, and what it says of it */
export interface RunEnd {
  /** the writes with what they were decided from, or null where the end writes nothing of a run */
  readonly plan: ReturnType<typeof planAutonomyGrantWrite> | null;
  /** what the log says is owed, as it stood before this end, or null where the records could not be read */
  readonly owed: AutonomyLogReading | null;
  /** null where there is nothing to say */
  readonly news: RunEndNews | null;
}

/** how much of a fault's own words the note takes */
const MAX_FAULT_CHARS = 300;
const NO_CONCERNS: UnshownConcerns = { title: "", items: [] };

/**
 * plan what ends the run of an Errand with the Errand itself: the end of each grant that stands, and the entry that
 * closes the log. an Errand with neither a grant nor a log costs one read and gets nothing. one that is merged has
 * ended already, so nothing in the two records ever holds its end up: where this build can't read them, both stay as
 * they are and the news says so
 */
export async function planRunEnd(input: RunEndInput): Promise<RunEnd> {
  try { return await planEnd(input); }
  catch (error) { return leaveUnread(input, caughtErrorMessage(error)); }
}

/** the end of a run as the write that retires its Errand asks for it, and what the last plan asked for has to say */
export interface RetiredRun { readonly planRetire: (primary: StoreRecord) => Promise<RunEnd["plan"]>; readonly news: () => RunEndNews | null }

/** bind the end of a run to the one write that retires its Errand. that write can plan more than once, and only its last plan is written */
export function retireRun(store: RunEndInput["store"], input: Omit<RunEndInput, "store" | "owner" | "now" | "random">): RetiredRun {
  let last: RunEnd | null = null;
  return { news: () => last?.news ?? null, planRetire: async ({ reference: { owner } }) => {
    last = await planRunEnd({ ...input, store, owner, now: () => new Date(), random: Math.random });
    return last.plan;
  } };
}

async function planEnd(input: RunEndInput): Promise<RunEnd> {
  const { store, owner, end, verb, now, random } = input, read = await readAutonomyRecords(store, owner);
  if (read.status === "refused") return leaveUnread(input, read.refusal.condition);
  const { records, owed } = read.result, { grant: stored } = records, log = records.log?.content ?? null;
  if (stored.status === "none" && log === null) return { plan: null, owed, news: null };
  const tell = (note: string | null): RunEnd => {
    const concerns = listUnshownConcerns(log);
    return { plan: null, owed, news: note === null && concerns.items.length === 0 ? null : { slug: owner.name, note, concerns } };
  };
  if (stored.status === "unreadable") return tell(leftAsTheyAre(owner, `This version of ARC can't read the autonomy grant of ${owner.name}, so the grant and its log`));
  // it could be the word that released a merge, or an end of its own, so this build can't say how such a log closes
  if (owed.status !== "whole") return tell(leftAsTheyAre(owner, `The autonomy log of ${owner.name} holds an entry that this version of ARC does not know, so the log and any grant`));
  const draw = { at: now(), random }, stands = stored.status === "whole" && settleByRecords(stored, owed).state !== "none";
  const ended = stands ? await logRunEnd(store, stored, { log, facts: owed }, { verb, reason: reasonFor(end) }, draw) : null;
  if (ended === null && !showsRun(log, owed)) return tell(null);
  const closed = logEntry(ended?.log ?? log, end, draw);
  const grant = ended !== null && stored.status === "whole" && await writesGrant(input, stored) ? { ...stored.grant, generation: ended.generation } : null;
  return { ...tell(null), plan: planAutonomyGrantWrite(owner, { grant, log: closed.log, standing: records }) };
}

/** whether the work ever had a grant, or a person gave its merge ahead without one */
function showsRun(log: string | null, owed: AutonomyLogReading): boolean {
  return knownFacts(owed).showsGrant || parseAutonomyLog(log).entries.some(entry => entry.type === "act" && "word" in entry);
}

/**
 * whether the end goes in the grant's own record too. another clone may be changing the grant now, and the end in the log
 * holds whichever copy of it a sync keeps. a conflict is settled by a write of the grant alone
 */
async function writesGrant({ checkoutRoot, identity }: RunEndInput, { grant, conflicts }: Extract<AutonomyRecords["grant"], { status: "whole" }>): Promise<boolean> {
  return conflicts.length > 0 || checkoutRoot !== null && grant.clone === await readCloneId({ checkoutRoot, identity });
}

function reasonFor(end: ErrandEnd): string {
  if ("landed" in end) return "The Errand merged.";
  switch (end.end) {
    case "nothing-changed": return "The Errand closed with nothing changed.";
    case "abandoned": return "The Errand was abandoned.";
    case "promoted": return "The Errand became a design unit.";
    case "rolled-back": return "The Errand's start was undone.";
  }
}

function leftAsTheyAre({ name }: OwnerIdentity, records: string): string {
  return `${records} were left as they are. The run ended with the Errand all the same. If a newer ARC build wrote them, arc autonomy show ${name} prints both once this checkout's ARC CLI is updated.`;
}

function leaveUnread({ owner }: RunEndInput, fault: string): RunEnd {
  const note = `The autonomy grant and log of ${owner.name} could not be read, so they were left as they are. Any run ended with the Errand all the same. What went wrong: ${fault.slice(0, MAX_FAULT_CHARS)}`;
  return { plan: null, owed: null, news: { slug: owner.name, note, concerns: NO_CONCERNS } };
}

/**
 * put the news after what a result says already, within the most that it can hold. a concern that does not fit is counted,
 * and the command that shows it is named, since a result cut short would say nothing of what it left out
 * @param text - what the result says already, which is empty where it says nothing
 */
export function tellRunEnd(text: string, { slug, note, concerns: { title, items } }: RunEndNews, limit: number): string {
  const said = [text, note ?? ""].filter(part => part !== "").join(" ");
  if (items.length === 0) return shorten(said, limit);
  const show = `\`arc autonomy show ${slug}\``;
  const none = `${title}\n\n${items.length === 1 ? "The one concern does" : `The ${items.length} concerns do`} not fit here. ${show} lists ${items.length === 1 ? "it" : "each"} with its proposed route.`;
  // what was said already gives way only where not even that much fits after it
  const before = said === "" ? "" : `${shorten(said, limit - none.length - 2)}\n\n`;
  return before + fitItems(items, limit - before.length, (shown, left) => shown.length === 0 ? none
    : `${title}\n\n${shown.map(item => `- ${item}`).join("\n")}${left === 0 ? "" : `\n\n${left} more did not fit here. ${show} lists ${left === 1 ? "it" : "each"} with its proposed route.`}`);
}

/**
 * render as many items as a limit takes, each of them whole, with the number of those left out
 * @param render - what the items shown and that number read as, which has to fit with no item in it
 */
export function fitItems(items: readonly string[], limit: number, render: (shown: readonly string[], left: number) => string): string {
  const shown: string[] = [];
  for (const item of items) if (render([...shown, item], items.length - shown.length - 1).length <= limit) shown.push(item);
  return render(shown, items.length - shown.length);
}

function shorten(text: string, limit: number): string { return text.length <= limit ? text : `${text.slice(0, Math.max(0, limit - 1))}…`; }
