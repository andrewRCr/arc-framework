/** end the run of the Errand that a checkout holds, in whichever clone it is asked and whatever the project's settings say now */
import type { Slug } from "../kernel/schema/slug.js";
import type { Store } from "../store/contract.js";
import { replaceAutonomyGrant } from "../store/kinds/autonomy/index.js";
import { readClaimedErrand, type HeldErrand } from "./errand-in-hand.js";
import { logEnds, logEntry, readGrantsBeside } from "./grant-change.js";
import type { AutonomyLogReading } from "./log-reading.js";
import { readAutonomyRecords, readCloneId } from "./read-standing.js";
import { refuse, refuseForStore, refuseWithoutErrand, type RunRefusal } from "./run-refusal.js";
import { knownFacts, settleByRecords } from "./standing.js";

/** where a run is to end, and for whom */
export interface EndInput {
  readonly store: Store;
  readonly checkoutRoot: string;
  /** the identity it is asked under. anyone may end a run, so it has to own nothing */
  readonly identity: Slug;
  readonly now: () => Date;
  readonly random: () => number;
}

/** what came of asking for an end */
export type EndResult = RunRefusal
  | { readonly outcome: "none-stands"; readonly errand: HeldErrand; /** what is still owed an answer, with or without a grant */ readonly owed: AutonomyLogReading }
  | {
    readonly outcome: "ended";
    readonly errand: HeldErrand;
    /** the ID of each grant this ended, the one that stood first */
    readonly grants: readonly [string, ...string[]];
    /** the clone that had the run, and whether it is this one. another one goes on until it hears of the end */
    readonly run: { readonly clone: string; readonly here: boolean };
    readonly owed: AutonomyLogReading;
  };

/** how often an end is tried in all. it takes authority away and gives none, so one that lost a race is planned again */
const ATTEMPTS = 3;
const CAUSE = { verb: "arc autonomy set", reason: "It was asked to end. The Errand keeps the stops it has without a grant." } as const;

/**
 * end the grant that stands on the Errand a checkout holds. only the two records are read, and nothing is compared with
 * the project around them, so no setting, branch or owner can keep a run from ending. what is owed stays owed
 * @returns what ended, that nothing stood, or why nothing could be read or written
 */
export async function endErrandGrant(input: EndInput): Promise<EndResult> {
  const errand = await readClaimedErrand(input);
  if (errand.status === "none") return refuseWithoutErrand(errand);
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const ended = await endOnce(input, errand);
    if (ended !== "records-changed") return ended;
  }
  return refuse("records-changed", `The autonomy records of Errand ${errand.record.slug} kept changing while this ran, so nothing was written.`, "Run the same command again.", errand);
}

async function endOnce({ store, checkoutRoot, identity, now, random }: EndInput, errand: HeldErrand): Promise<EndResult | "records-changed"> {
  const read = await readAutonomyRecords(store, errand.owner);
  if (read.status === "refused") return refuseForStore(read.refusal, errand);
  const { records, owed } = read.result, { grant: stored, log } = records, settled = settleByRecords(stored, owed);
  if (settled.state === "unreadable") return { outcome: "refused", reason: "grant-unreadable", condition: settled.condition, remedy: settled.remedy, errand };
  if (stored.status !== "whole" || settled.state === "none" || settled.state === "undecided" && stored.grant.subject.claimId !== errand.record.claimId)
    return { outcome: "none-stands", errand, owed };
  const { grant } = stored, here = grant.clone === await readCloneId({ checkoutRoot, identity });
  const beside = await readGrantsBeside(store, stored, knownFacts(owed)), draw = { at: now(), random };
  // the stored grant's own end comes last, and is logged where the log holds one already too: its entry is the generation
  const { id: generation, log: next } = logEntry(logEnds(log?.content ?? null, beside, CAUSE, draw), { type: "change", kind: "ended", grant: grant.id, ...CAUSE }, draw);
  // another clone may be changing the grant now, and the end in the log holds whichever copy of it a sync keeps. a conflict
  // is settled by a write of the grant alone
  const writesGrant = here || stored.conflicts.length > 0;
  const written = await replaceAutonomyGrant(store, errand.owner, { grant: writesGrant ? { ...grant, generation } : null, log: next, standing: records },
    { verb: "autonomy-set", lifecycleAction: "end" });
  if (written.status === "moved-on") return "records-changed";
  return written.status === "refused" ? refuseForStore(written.refusal, errand) : { outcome: "ended", errand, grants: [grant.id, ...beside], run: { clone: grant.clone, here }, owed };
}
