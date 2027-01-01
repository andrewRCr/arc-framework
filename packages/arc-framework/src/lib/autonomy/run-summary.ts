/** what a session or a person meets first about a run: its level with what is held, its grant's state where it can't be used, and what is owed */
import { z } from "zod";
import { getArcConfigField } from "../config/schema.js";
import { EntryIdSchema } from "../store/identity.js";
import { AutonomyGrantSchema } from "../store/kinds/autonomy/index.js";
import type { Remedy } from "../store/refusal.js";
import { unreadRecordRemedy } from "../store/unread-record-remedy.js";
import { COORDINATE_NAMES } from "./coordinates.js";
import { decideAutonomyRelease, describeAutonomyLevel, type LevelRuleFacts } from "./level-rule.js";
import type { ReadAutonomyStanding } from "./read-standing.js";
import { quoteLine } from "./quoted.js";
import { knownFacts } from "./standing.js";
import { AUTONOMY_COORDINATES } from "./terms.js";

/** each act a level can hand over. a merge is never a level's. */
const HANDED_OVER = ["commit", "push", "publish", "review", "base-merge"] as const;
const ids = z.array(EntryIdSchema);

/** a run in short, in words and as the same facts in data */
export const RunSummarySchema = z.strictObject({
  text: z.string().min(1),
  /** what has become of the grant. `unreadable` is also the answer where the records as a whole can't be read. */
  state: z.enum(["none", "in-force", "suspended", "in-conflict", "unreadable"]),
  /** the level the grant gives, also while it can't be used, `task` where none stands, and null where it can't be read */
  level: z.enum(getArcConfigField("autonomy.ceiling").policy.values).nullable(),
  /** the clone that has the run, and whether it is this one */
  run: z.strictObject({ clone: AutonomyGrantSchema.shape.clone, here: z.boolean() }).nullable(),
  /** what has changed since the grant was given, which suspends it */
  changed: z.array(z.enum(AUTONOMY_COORDINATES)),
  /** each act that the level, a setting or the grant's state holds here. a stop with no answer holds the others too. */
  held: z.array(z.enum(HANDED_OVER)),
  /** the ID of everything owed an answer, and how many log entries can't be read and could hold more. null where the log can't be read at all. */
  owed: z.strictObject({ stops: ids, decisions: ids, unread: z.number().int().nonnegative() }).nullable(),
});
/** a run in short, in words and as the same facts in data */
export type RunSummary = z.infer<typeof RunSummarySchema>;
/** the facts alone, where the words stand elsewhere in the same document */
export const RunFactsSchema = RunSummarySchema.omit({ text: true });

/** what a summary is composed from, all of it read already: the grant's standing with the settings beside it, or why the records can't be read */
export type RunSummaryInput = { readonly standing: ReadAutonomyStanding; readonly settings: Omit<LevelRuleFacts, "level"> }
  | { readonly unread: { readonly condition: string; readonly remedy: Remedy } };

/** what session start and recovery say below the summary. the run's plan and its log are in no file they list. */
export const REQUIRED_RUN_READ = "Required read: run `arc autonomy show` before you edit, ask a boundary or act. It prints the approved plan and the run's log.";

/** whether there is anything to say of a run: a grant stands, or something is owed or could be */
export function showsRun({ state, owed }: ReadAutonomyStanding): boolean {
  const { unansweredStops, owedDecisions } = knownFacts(owed);
  return state !== "none" || owed.status !== "whole" || unansweredStops.length + owedDecisions.length > 0;
}

/**
 * put a run in short. the first line gives the level in the words every surface shows, with the grant's state where it
 * releases nothing, and each thing owed follows on a line of its own.
 * @returns the summary, or null where no grant stands and nothing is owed
 */
export function composeRunSummary(input: RunSummaryInput): RunSummary | null {
  if ("unread" in input) return { text: sayUnread("records", input.unread), state: "unreadable", level: null, run: null, changed: [], held: [...HANDED_OVER], owed: null };
  const { standing, settings } = input, { state, run, owed, release } = standing;
  if (!showsRun(standing)) return null;
  const { unansweredStops: stops, owedDecisions: decisions } = knownFacts(owed), level = levelOf(standing);
  return {
    text: [sayLine(standing, level === null ? null : { ...settings, level }),
      ...listOwed("Stops with no answer, and nothing is released before each has one:", stops.map(({ id, kind, reason }) => `${id} (${kind}): ${quoteLine(reason)}`)),
      ...listOwed("Provisional decisions to confirm or reverse, and no merge goes ahead before then:", decisions.map(({ id, text }) => `${id}: ${quoteLine(text)}`))].join("\n"),
    state, level, run, changed: standing.state === "suspended" ? [...standing.changed] : [],
    held: HANDED_OVER.filter(act => release === null || level === null || decideAutonomyRelease(act, { ...settings, level }).state === "held"),
    owed: { stops: stops.map(({ id }) => id), decisions: decisions.map(({ id }) => id), unread: owed.status === "whole" ? 0 : owed.unknown.length },
  };
}

/** the same run with what is owed as a count, for a page that its whole text would make too long */
export function briefRun({ text, owed }: RunSummary): string {
  const [line = ""] = text.split("\n", 1), stops = owed?.stops.length ?? 0, decisions = owed?.decisions.length ?? 0;
  const count = (items: number, what: string): string[] => items === 0 ? [] : [`${items} ${what}${items === 1 ? "" : "s"}`];
  return stops + decisions === 0 ? line : `${line}\nOwed an answer: ${[...count(stops, "stop"), ...count(decisions, "provisional decision")].join(" and ")}.${
    stops === 0 ? " No merge goes ahead before then." : " Nothing is released while a stop is among them."}`;
}

function levelOf({ state, records: { grant } }: ReadAutonomyStanding): LevelRuleFacts["level"] | null {
  if (state === "none") return "task";
  return grant.status === "whole" ? grant.grant.level : null;
}

function sayLine(standing: ReadAutonomyStanding, level: LevelRuleFacts | null): string {
  const { run, owed } = standing;
  return [
    ...level === null ? [] : [describeAutonomyLevel(level)],
    ...sayState(standing),
    ...run?.here === false ? [`runs in the clone ${run.clone} and not in this one, where nothing is released`] : [],
    ...owed.status === "whole" ? [] : [`the log holds ${owed.unknown.length} ${owed.unknown.length === 1 ? "entry" : "entries"} that this version of ARC can't read `
      + `(${owed.unknown.map(({ id }) => id ?? "one with no ID").join(", ")}), so nothing is released and more can be owed. ${unreadRecordRemedy("the autonomy log")}`],
  ].join(" · ");
}

/** what has become of a grant that releases nothing in any clone. one in force needs no word beside its level. */
function sayState(standing: ReadAutonomyStanding): string[] {
  const waits = "so nothing is released until a person answers";
  switch (standing.state) {
    case "none": return ["no grant stands"];
    case "in-force": return [];
    case "suspended": return [`suspended, ${waits} (${standing.changed.length > 0 ? `changed: ${standing.changed.map(name => COORDINATE_NAMES[name]).join(", ")}`
      : `all is as it was, and ${standing.logged.map(({ id }) => id).join(", ")} in the log still suspends it`})`];
    case "in-conflict": return [`in conflict, ${waits}. ${standing.condition} ${standing.remedy.text}`];
    case "unreadable": return [sayUnread("grant", standing)];
  }
}

/** the condition can hold words of a record or of Git, so it is set apart */
function sayUnread(what: "grant" | "records", { condition, remedy }: { readonly condition: string; readonly remedy: Remedy }): string {
  return `level unknown · the autonomy ${what} can't be read, so nothing is released. ${quoteLine(condition)} ${remedy.text.replace(/\s+/gu, " ").trim()}`;
}

function listOwed(title: string, items: readonly string[]): string[] { return items.length === 0 ? [] : [title, ...items.map(item => `- ${item}`)]; }
