/** the log of the run that a checkout holds: who may write to it, and one write over it as it was read */
import { readConfigSettings } from "../config/status-reader.js";
import type { GitExec } from "../git/exec.js";
import type { Slug } from "../kernel/schema/slug.js";
import type { Store } from "../store/contract.js";
import { replaceAutonomyGrant, type AutonomyGrant } from "../store/kinds/autonomy/index.js";
import { addAutonomyEntry, type AutonomyEntry } from "../store/kinds/autonomy-log/index.js";
import { readErrandInHand, type HeldErrand } from "./errand-in-hand.js";
import type { ChangeDraw } from "./grant-change.js";
import type { AutonomyLogFacts } from "./log-reading.js";
import { readAutonomyStanding, type ReadAutonomyStanding } from "./read-standing.js";
import { refuse, refuseChanged, refuseElsewhere, refuseForStore, refuseUnreadable, refuseWithoutErrand, type RunRefusal } from "./run-refusal.js";
import { knownFacts } from "./standing.js";

/** whose run it is, and where it is written to */
export interface RunLogInput {
  readonly store: Store;
  readonly checkoutRoot: string;
  readonly exec: GitExec;
  readonly identity: Slug;
  readonly now: () => Date;
  readonly random: () => number;
}

/** a run's log as it was read, which a write is made over */
export interface OpenRunLog {
  readonly errand: HeldErrand;
  readonly standing: ReadAutonomyStanding;
  /** what the log says, as far as this build can read it */
  readonly facts: AutonomyLogFacts;
  /** the log's text, or null where there is none yet */
  readonly text: string | null;
}

/** nothing was written, since either record had changed after it was read */
type MovedOn = "moved-on";

/**
 * read the log of the run in hand and let one write be made over it. where either record changed before that write, all of
 * it is read and decided again, once
 * @param attempt - decides and writes over what was read, which the second call has new
 * @returns what the attempt gave, or why nothing was written. a failure of Git or of a file is thrown
 */
export async function withRunLog<Done>(input: RunLogInput, attempt: (open: OpenRunLog, input: RunLogInput) => Promise<Done | MovedOn>): Promise<Done | RunRefusal> {
  return withRun<Done>(input, async (open, bound) => await refuseWrite(open, bound) ?? attempt(open, bound));
}

/**
 * read the same and decide in the same way, for a caller that also answers where nobody may write. it asks `refuseWrite`
 * before it writes
 */
export async function withRun<Done>(input: RunLogInput, attempt: (open: OpenRunLog, input: RunLogInput) => Promise<Done | MovedOn | RunRefusal>): Promise<Done | RunRefusal> {
  const bound: RunLogInput = { ...input, exec: (command, args, options) => input.exec(command, args, { ...options, cwd: input.checkoutRoot }) };
  for (const last of [false, true]) {
    const open = await openRunLog(bound);
    if ("outcome" in open) return open;
    const done = await attempt(open, bound);
    if (done !== "moved-on") return done;
    if (last) return refuseChanged(open.errand);
  }
  throw new Error("Each attempt either ends or is the last");
}

async function openRunLog(input: RunLogInput): Promise<OpenRunLog | RunRefusal> {
  const errand = await readErrandInHand(input);
  if (errand.status === "none") return errand.because === "other-owner" ? refuse(errand.because, errand.condition, "Only the Errand's owner writes to its run's log.") : refuseWithoutErrand(errand);
  const read = await readAutonomyStanding({ ...input, owner: errand.owner });
  if (read.status === "refused") return refuseForStore(read.refusal, errand);
  const standing = read.result;
  return { errand, standing, facts: knownFacts(standing.owed), text: standing.records.log?.content ?? null };
}

/** whether an Errand has ever had a grant. an answer or an act in its log is no sign of one */
export function everHadGrant({ facts, standing: { records } }: Pick<OpenRunLog, "facts" | "standing">): boolean {
  // a grant lands with its entry, so where the log shows none but a record stands, the entry is one this build can't read
  return facts.showsGrant || records.grant.status !== "none";
}

/**
 * the one check of who may write: the clone that a standing grant names, or any clone once the run has ended
 * @returns why this clone may not, or null where it may
 */
export async function refuseWrite(open: OpenRunLog, input: Pick<RunLogInput, "checkoutRoot" | "exec">): Promise<RunRefusal | null> {
  const { errand, standing } = open, { run } = standing, { slug } = errand.record;
  if (!everHadGrant(open)) return refuse("no-grant", `Errand ${slug} has never had a grant, so it keeps no log of a run, and nothing was written.`,
    "Go on at the stops it has. To ask for a run, use arc autonomy set merge-ready.", errand);
  // only the record says which clone runs it. an entry this build can't read keeps no note and no answer out
  const unreadable = standing.state === "unreadable" ? refuseUnreadable(standing, errand) : null;
  if (unreadable !== null) return unreadable;
  if (run !== null && !run.here) {
    const { settings } = await readConfigSettings(input.checkoutRoot);
    return refuseElsewhere(errand, run.clone, { exec: input.exec, baseBranch: settings["branch.base"] });
  }
  return null;
}

/**
 * add an entry that holds a person's words or a session's to a log that is not written yet, or say which of them to shorten
 * @param texts - what the caller was given to put in it, each by the name the caller knows it by
 */
export function addToLog(log: string | null, entry: AutonomyEntry, draw: ChangeDraw, { texts, errand }: { readonly texts: Texts; readonly errand: HeldErrand }):
{ readonly id: string; readonly log: string } | RunRefusal {
  const added = addAutonomyEntry(log, entry, draw);
  return added.status === "added" ? added : refuseTooLong(added.condition, texts, errand);
}

type Texts = Readonly<Record<string, string>>;
/** refuse words that one entry can't hold, and name the longest of them */
export function refuseTooLong(condition: string, texts: Texts, errand: HeldErrand): RunRefusal {
  const longest = Object.entries(texts).sort(([, one], [, other]) => other.length - one.length).slice(0, 2).map(([name, { length }]) => `\`${name}\` (${length} characters)`);
  return refuse("entry-too-long", condition, `Shorten ${longest.join(" or ")}, then retry. Nothing was written.`, errand);
}

/**
 * write a log over the one that was read, with the grant where it changed too
 * @param action - what the caller is doing, for the record's history
 */
export async function writeRunLog({ store }: RunLogInput, { errand, standing: { records } }: OpenRunLog, { log, grant = null }: { readonly log: string; readonly grant?: AutonomyGrant | null },
  action: "note" | "answer" | "boundary" | "publish"): Promise<"written" | MovedOn | RunRefusal> {
  const written = await replaceAutonomyGrant(store, errand.owner, { grant, log, standing: records }, { verb: `autonomy-${action}`, lifecycleAction: action });
  return written.status === "refused" ? refuseForStore(written.refusal, errand) : written.status;
}
