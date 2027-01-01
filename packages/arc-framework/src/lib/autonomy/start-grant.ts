/**
 * what a start does with the approval of its entry. where nothing has changed since the person answered, the Errand takes
 * the grant as it was given, and otherwise it gets none. either way the entry's own grant goes with the entry, in the one
 * write that claims the Errand
 */
import type { GitExec } from "../git/exec.js";
import { SlugSchema, type Slug } from "../kernel/schema/slug.js";
import type { OwnerIdentity, RecordReference } from "../store/identity.js";
import { AutonomyGrantSchema, describeEntryGrant, planAutonomyGrantWrite, planEntryGrantRemovals, type AutonomyGrant, type EntryGrant, type EntryGrantRecords } from "../store/kinds/autonomy/index.js";
import type { Mutation } from "../store/write.js";
import { listChanges } from "./confirmation.js";
import { changedCoordinates, COORDINATE_NAMES, type ComparedGrant } from "./coordinates.js";
import { logEntry, ownCloneId } from "./grant-change.js";
import { quoteBlock } from "./quoted.js";
import { readRunSettings } from "./raise.js";
import { describedEntries, readLiveProject } from "./read-standing.js";
import type { UnusedCause } from "./start-result.js";
import type { AutonomyCoordinate } from "./terms.js";

/** the checkout a start runs in, for whom, and what its changes are drawn from */
export interface StartPlace { readonly checkoutRoot: string; readonly exec: GitExec; readonly identity: Slug; readonly now: () => Date; readonly random: () => number }

/** the entry a start takes and the Errand it makes of it */
export interface ApprovedStart {
  /** what the person's records hold of an approval for the entry */
  readonly approval: EntryGrantRecords;
  /** the version of the entry in its inbox */
  readonly version: string;
  /** whether the person's queue still has the entry. an approval counts only while it does */
  readonly queued: boolean;
  /** the Errand as the open claims it */
  readonly errand: { readonly owner: OwnerIdentity; readonly claimId: string; readonly intent: string };
  /** the text of the description that the start writes */
  readonly description: string;
}

/** an approval that gave its Errand no grant */
export interface UnusedApproval {
  readonly state: "not-used";
  readonly entry: string;
  readonly because: UnusedCause;
  /** each term that is not as it was when the person answered */
  readonly changed: readonly AutonomyCoordinate[];
  /** why, in a sentence */
  readonly condition: string;
  /** why as the person is shown it, with what they approved where that has changed */
  readonly report: string;
}
/** what became of the approval that the entry of a start had */
export type StartApproval = UnusedApproval | { readonly state: "moved"; readonly entry: string; readonly grant: AutonomyGrant };

/** what a start's batch writes for an approval, and what became of it */
export interface StartGrantPlan {
  readonly outcome: StartApproval;
  readonly writes: readonly Mutation[];
  /** the conflicts with no grant beside them, which another write of the batch has to name in its `resolves` */
  readonly unresolved: readonly RecordReference[];
}

/** plan what a start writes for the approval of its entry, by what stands at this moment in the checkout it runs in */
export async function planStartGrant(start: ApprovedStart, place: StartPlace): Promise<StartGrantPlan> {
  const { writes, unresolved } = planEntryGrantRemovals([start.approval]), judged = await judgeApproval(start, place);
  if ("state" in judged) return { outcome: judged, writes, unresolved };
  const { errand: { owner }, description, approval: { entry } } = start, { given, terms } = judged;
  const reason = `The start of entry ${entry} brought the grant that a person gave it on the text ${given.confirmation.id}.`;
  const logged = logEntry(null, { type: "change", kind: "given", grant: given.id, verb: "arc errand open", reason }, { at: place.now(), random: place.random });
  const { coordinates } = terms, written = describedEntries(description).map(({ entry: id, version }) => ({ entry: id, version }));
  const grant = AutonomyGrantSchema.parse({ ...given, ...terms, spanStart: null, clone: await ownCloneId(place.checkoutRoot, place.identity), generation: logged.id,
    // the entry's text changes on its way into the description, so later reads compare with what is written there
    coordinates: { ...coordinates, concern: { ...coordinates.concern, description: written } } });
  return { outcome: { state: "moved", entry, grant }, unresolved,
    writes: [...writes, ...planAutonomyGrantWrite(owner, { grant, log: logged.log, standing: { grant: { status: "none" }, log: null } }).writes] };
}

/** say why a setting of the checkout lets no run start from an approved entry, or null where both allow one */
export async function forbidsRun(entry: string, checkoutRoot: string): Promise<UnusedApproval | null> {
  const settings = await readRunSettings(checkoutRoot);
  return "outcome" in settings ? unused(entry, "setting", settings.condition) : null;
}

/** compare the approval with what stands now, by the same terms as an open Errand's grant. a setting that forbids a run comes first, whatever else has changed */
async function judgeApproval({ approval, version, queued, errand }: ApprovedStart, { checkoutRoot, exec, identity }: StartPlace): Promise<UnusedApproval | { given: EntryGrant; terms: ComparedGrant }> {
  const { entry } = approval, forbidden = await forbidsRun(entry, checkoutRoot);
  if (forbidden !== null) return forbidden;
  if (!queued) return unused(entry, "left-queue", "The entry was no longer in your queue, and an approval counts only while its entry is there.");
  const stood = describeEntryGrant(approval);
  if (stood.status === "none") throw new Error(`No approval stands on entry ${entry}`);
  if (stood.status === "in-conflict") return unused(entry, "in-conflict", "Two versions of it stood, since two clones changed it between syncs.");
  if (stood.status === "unreadable") return unused(entry, "unreadable", "This version of ARC can't read it.");
  const { grant: given } = stood, { owner } = errand;
  if (given.giver.identity !== identity) return unused(entry, "another-identity", `${given.giver.identity} gave it, and the identity here is ${identity}.`);
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("An Errand that a start claims has a UID");
  const terms: ComparedGrant = { ...given, subject: { kind: "errand", slug: SlugSchema.parse(owner.name), uid: owner.uid, claimId: errand.claimId },
    coordinates: { ...given.coordinates, concern: { ...given.coordinates.concern, description: given.source } } };
  // the entry is compared as the person saw it, in its inbox
  const description = [{ entry, version }], project = await readLiveProject({ checkoutRoot, exec });
  const changed = changedCoordinates(terms, { ...project, claimId: errand.claimId, owner: identity, intent: errand.intent, description, changeRequest: null });
  if (changed.length === 0) return { given, terms };
  const condition = `These are not as they were when it was given: ${changed.map(name => COORDINATE_NAMES[name]).join(", ")}.`;
  return { ...unused(entry, "changed", condition), changed, report: [`**The approval of entry \`${entry}\` was not used.** These are not as they were when you gave it:`,
    listChanges(terms, changed, { intent: errand.intent, description }),
    ...changed.includes("concern") ? [`You approved this text of the entry:\n\n${quoteBlock(given.coordinates.concern.text)}`] : [],
    ...given.chosenReviewSource === null ? [] : [`You had chosen \`${given.chosenReviewSource}\` to review it. The new question chooses no one.`]].join("\n\n") };
}

function unused(entry: string, because: UnusedCause, condition: string): UnusedApproval {
  return { state: "not-used", entry, because, changed: [], condition, report: `**The approval of entry \`${entry}\` was not used.** ${condition}` };
}
