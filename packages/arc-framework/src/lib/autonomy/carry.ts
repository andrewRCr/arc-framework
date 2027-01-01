/** take the grant of an Errand that was left to the clone that resumes it, in the resume's own batch and never in its way */
import { caughtErrorMessage } from "../errors.js";
import type { Store } from "../store/contract.js";
import type { OwnerIdentity } from "../store/identity.js";
import { planAutonomyGrantWrite } from "../store/kinds/autonomy/index.js";
import { unreadRecordRemedy } from "../store/unread-record-remedy.js";
import { logEntry, ownCloneId } from "./grant-change.js";
import { readAutonomyRecords, readCloneId } from "./read-standing.js";
import { settleByRecords } from "./standing.js";

/** the Errand that is resumed, and the clone it is resumed in */
export interface GrantCarryInput {
  readonly store: Pick<Store, "read" | "readMany">;
  readonly owner: OwnerIdentity;
  /** the claim that is resumed. a grant given for another one is no grant of this Errand */
  readonly claimId: string;
  readonly checkoutRoot: string;
  readonly identity: string;
  /** the command that resumes it, which the log names */
  readonly verb: string;
  readonly now: () => Date;
  readonly random: () => number;
}

/** what a resume writes for the grant, and what it says about it */
export interface GrantCarry {
  /** the two writes with what they were decided from, or null where the resume writes nothing more */
  readonly plan: ReturnType<typeof planAutonomyGrantWrite> | null;
  /** a sentence or more for the resume's own result, of bounded length since that result takes no more, or null */
  readonly note: string | null;
}

/** how much of a fault's own words the note takes */
const MAX_FAULT_CHARS = 300;
const NOTHING: GrantCarry = { plan: null, note: null };
const leaveAsItIs = (because: string): GrantCarry => ({ plan: null, note: `Its autonomy grant was left as it is, since ${because}` });

/**
 * plan what a resume writes so that the run goes on in this clone: the grant with this clone and a new generation, and
 * the change that says so. only the two records are read. where no grant stands, or it names this clone already, there is
 * nothing to write. a grant that can't be taken along never holds the Errand up: both records stay, and the note says why
 */
export async function planGrantCarry(input: GrantCarryInput): Promise<GrantCarry> {
  try { return await planCarry(input); }
  catch (error) { return leaveAsItIs(`it could not be taken along: ${caughtErrorMessage(error).slice(0, MAX_FAULT_CHARS)}`); }
}

async function planCarry({ store, owner, claimId, checkoutRoot, identity, verb, now, random }: GrantCarryInput): Promise<GrantCarry> {
  const read = await readAutonomyRecords(store, owner);
  if (read.status === "refused") return leaveAsItIs("its records could not be read. Run arc autonomy set merge-ready to see why.");
  const { records, owed } = read.result, { grant: stored, log } = records, settled = settleByRecords(stored, owed);
  if (settled.state === "unreadable") return leaveAsItIs(`this version of ARC can't read it. ${unreadRecordRemedy("the autonomy grant")}`);
  if (settled.state === "in-conflict") return leaveAsItIs(`two versions of it stand. ${settled.remedy.text}`);
  if (settled.state !== "undecided" || settled.grant.subject.claimId !== claimId) return NOTHING;
  const { grant } = settled, from = grant.clone;
  if (owed.status !== "whole") return leaveAsItIs(`its log holds an entry that this version of ARC does not know. ${unreadRecordRemedy("the autonomy log")}${
    from === await readCloneId({ checkoutRoot, identity }) ? "" : ` The run stays with the clone ${from} until arc autonomy set merge-ready --move brings it here.`}`);
  const clone = await ownCloneId(checkoutRoot, identity);
  if (clone === from) return NOTHING;
  const moved = logEntry(log?.content ?? null, { type: "change", kind: "moved", grant: grant.id, verb, reason: `The Errand was left, and then resumed here. The run was in the clone ${from}.`, clone }, { at: now(), random });
  return { plan: planAutonomyGrantWrite(owner, { grant: { ...grant, clone, generation: moved.id }, log: moved.log, standing: records }),
    note: `Its run is in this clone now, and no longer in the clone ${from}.` };
}
