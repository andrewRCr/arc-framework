/** whether an act can go ahead, by what the grant, the log and the clone say of it. all of it is read already, and nothing is read here */
import { GRANT_ACTS, type AutonomyGrant, type StoredAutonomyGrant } from "../store/kinds/autonomy/index.js";
import { parseAutonomyLog, type AutonomyAnswer, type AutonomyEntry, type AutonomyStop, type LoggedEntry } from "../store/kinds/autonomy-log/index.js";
import type { Remedy, StoreRefusal } from "../store/refusal.js";
import { unreadRecordRemedy } from "../store/unread-record-remedy.js";
import { approvesCommit, type LineCommit } from "./commit-approval.js";
import { decideAutonomyRelease, type LevelRuleFacts, type RELEASE_COMMANDS_ALWAYS_ON, type SettingHold } from "./level-rule.js";
import type { AutonomyLogFacts } from "./log-reading.js";
import { findMergeHold, type MergeHold } from "./merge-release.js";
import { BRING_THE_RUN_HERE } from "./run-refusal.js";
import type { AutonomyStanding } from "./standing.js";

type UnderGrant<Entry> = Entry extends { readonly type: "act"; readonly generation: string } ? Omit<Entry, "type" | "namedBy" | "generation"> : never;
/** an act with its exact target, in the form the log holds it, apart from what named it and what released it */
export type LoggedAct = UnderGrant<AutonomyEntry>;
type LoggedReview = Extract<LoggedAct, { readonly kind: "review" }>;
/** the ID of a review's launch, which is its target in the log */
export type ReviewLaunchId = LoggedReview["target"]["launch"];
/**
 * a review as it is checked, with no target: its launch is stored, or found already stored, only after the check. so it
 * names the commit it reads, by its ID or as `HEAD`, which no entry holds
 */
export type ReviewAct = Omit<LoggedReview, "target"> & { readonly head: string; readonly target?: never };
/** a publication, whose target is a head and where it goes. its change request can have no number yet */
export type PublishAct = Extract<LoggedAct, { readonly kind: "publish" }>;
/** an act as it is checked. each one but a review brings its exact target */
export type AutonomyAct = Exclude<LoggedAct, LoggedReview> | ReviewAct;

/** a person's approval of a held commit, brought by the commit call itself before any log holds it */
export type CommitApproval = Pick<AutonomyAnswer, "to" | "text" | "changedDirection" | "surprise">;

/** one act as its command is asked for it */
export interface ActRequest<Act extends AutonomyAct = AutonomyAct> {
  readonly act: Act;
  /** the boundary, or the earlier result, that named the act */
  readonly namedBy: string;
  /** the generation the command was given with the act, or null where it was given none */
  readonly generation: string | null;
  /** null where the call brings none. only a commit can bring one, and only while the commit command is always on */
  readonly approval: CommitApproval | null;
}

/** why an act can't go ahead. a store's own refusal keeps its code */
export type ActRefusalReason = "log-unreadable" | "stop-unanswered" | "approval-not-taken" | MergeHold["reason"] | "change-gate-owed" | "no-grant" | "other-clone" | "grant-suspended"
  | "grant-in-conflict" | "grant-unreadable" | "generation-missing" | "generation-not-in-force" | "act-not-listed" | "held" | "never-released"
  | "records-changed" | "entry-refused" | StoreRefusal["code"];

/** an act refused, with the way on */
export interface ActRefusal {
  readonly outcome: "refused";
  readonly reason: ActRefusalReason;
  readonly condition: string;
  readonly remedy: Remedy;
  /** the command of the boundary to ask, which gives the person's question or the generation */
  readonly boundary: readonly string[];
  /** set where the grant or the log changed after the act was checked, so that it can be decided again from what they say now */
  readonly changed?: true;
}

/** what an act is settled from, all of it read at once */
export interface ActEvidence {
  readonly standing: AutonomyStanding;
  readonly grant: StoredAutonomyGrant;
  /** the log's text, or null where the work item has no log */
  readonly log: string | null;
}

/** what the records say of an act: refused, left to the person whose approval its command checks, or the grant's to release */
export type SettledAct = ActRefusal
  | { readonly outcome: "by-person"; readonly approval: CommitApproval | null }
  | { readonly outcome: "under-grant"; readonly grant: AutonomyGrant; readonly generation: string; /** the approval still to be logged */ readonly approval: CommitApproval | null };

const BOUNDARY: Readonly<Record<AutonomyAct["kind"], NonNullable<AutonomyStop["boundary"]>>> =
  { commit: "commit", publish: "publish", review: "publish", "base-merge": "merge", merge: "merge" };

/** refuse an act, naming the boundary that its command's caller asks next */
export function refuseAct({ kind }: AutonomyAct, reason: ActRefusalReason, condition: string, remedy: Remedy): ActRefusal {
  return { outcome: "refused", reason, condition, remedy, boundary: ["arc", "autonomy", "boundary", BOUNDARY[kind]] };
}

/** refuse a review or a publication of an Errand whose run has ended, where no approval covers it at its head. nobody has seen there what the run did */
export function refuseUnseen(act: AutonomyAct, head: string): ActRefusal {
  return refuseAct(act, "change-gate-owed", `The run of this Errand has ended, and no approval covers this ${act.kind === "publish" ? "publication" : act.kind} at ${head}.`,
    { text: "Ask the boundary, which shows the person the change with what the run did, and asks for it as it stands. Once its stop is answered with approve, run this command again." });
}

/**
 * settle an act by what its log owes, then by whether a grant releases anything here. where no grant stands and no
 * generation came with the act, it is left to the person's own approval, which the command checks for itself
 * @param alwaysOn - which release commands are always on, by which a commit call can bring its approval
 */
export function settleAct(request: ActRequest, evidence: ActEvidence, alwaysOn: typeof RELEASE_COMMANDS_ALWAYS_ON): SettledAct {
  const { act } = request, { owed } = evidence.standing;
  if (owed.status === "holds-unknown") return refuseAct(act, "log-unreadable", `The autonomy log holds ${owed.unknown.length === 1 ? "an entry" : `${owed.unknown.length} entries`} `
    + `that this version of ARC does not know: ${owed.unknown.map(({ id }) => id ?? "one with no ID").join(", ")}.`, { text: unreadRecordRemedy("the autonomy log") });
  const stops = settleStops(request, evidence.log, owed, alwaysOn);
  if ("outcome" in stops) return stops;
  return (act.kind === "merge" ? settleMerge(act, evidence) : null) ?? settleStanding(request, evidence, stops.approval);
}

/** refuse while a stop has no answer, apart from a commit's own stop whose approval came with the call */
function settleStops({ act, approval }: ActRequest, log: string | null, { unansweredStops: open }: AutonomyLogFacts, alwaysOn: typeof RELEASE_COMMANDS_ALWAYS_ON):
ActRefusal | { readonly approval: CommitApproval | null } {
  const takes = alwaysOn.commit && act.kind === "commit", own = takes && findOwnStops(log, act).some(({ id }) => id === approval?.to);
  if (own ? open.some(({ id }) => id !== approval?.to) : open.length > 0) return refuseAct(act, "stop-unanswered",
    `The run waits at ${open.length === 1 ? "a stop" : `${open.length} stops`} with no answer: ${open.map(({ id, kind }) => `${id} (${kind})`).join(", ")}.`,
    { text: `Log the person's answer to ${open.length === 1 ? "it" : "each"} with arc autonomy answer, then retry. The boundary gives the stop again.` });
  if (approval !== null && !own) return refuseAct(act, "approval-not-taken", takes ? `The approval that came with this call names ${approval.to}, which is no stop that asked for this commit.`
    : `This ${act.kind} takes no approval with its call, and one came for ${approval.to}.`, { text: "Log an answer that is still owed with arc autonomy answer, then retry without the approval." });
  // an approval already in the log is not logged twice
  return { approval: open.length === 0 ? null : approval };
}

/** each stop that asked for this very act because something held it, answered or not. the head it was shown at binds it to the act */
function findOwnStops(log: string | null, act: AutonomyAct): LoggedEntry<AutonomyStop>[] {
  const head = act.kind === "commit" ? act.target.parent : act.kind === "publish" ? act.target.head : null;
  return parseAutonomyLog(log).entries.filter(entry => entry.type === "stop").filter(stop => stop.kind === "progress" && stop.boundary === act.kind && stop.head === head);
}

/**
 * settle what only a merge owes, whatever has become of the grant. no level releases a merge, so whatever does release one
 * belongs here, before any grant is asked about
 * @returns the refusal, or null where nothing here holds the merge
 */
function settleMerge(act: Extract<AutonomyAct, { readonly kind: "merge" }>, { grant, log }: ActEvidence): ActRefusal | null {
  const hold = findMergeHold(log, act.target, grant.status !== "none");
  return hold === null ? null : refuseAct(act, hold.reason, hold.condition, hold.remedy);
}

const NO_GRANT = { "no-record": "This Errand has no grant", ended: "This Errand's grant has ended", "claim-not-live": "No open Errand has the claim that the grant was given for" } as const;
const PASS_IT = { text: "Ask the boundary, then retry with the generation it gives." };

function settleStanding({ act, generation }: ActRequest, { standing, grant }: ActEvidence, approval: CommitApproval | null): SettledAct {
  if (standing.state === "none") return generation === null ? { outcome: "by-person", approval } : refuseAct(act, "no-grant", `${NO_GRANT[standing.because]}, and the act came with the generation ${generation}.`,
    { text: "Ask the boundary. With no grant standing, the act takes the person's own approval and no generation." });
  const { release } = standing;
  if (release === null || grant.status !== "whole") return refuseUnusable(act, standing);
  if (generation === null) return refuseAct(act, "generation-missing", "A grant stands on this Errand, and the act came without its generation.", PASS_IT);
  if (generation !== release.generation) return refuseAct(act, "generation-not-in-force", `The generation ${generation} is not the one in force.`, PASS_IT);
  return { outcome: "under-grant", grant: grant.grant, generation, approval };
}

/** refuse under a grant that stands and releases nothing here. another clone's comes first, since only that clone can go on with it */
function refuseUnusable(act: AutonomyAct, standing: Exclude<AutonomyStanding, { state: "none" }>): ActRefusal {
  if (standing.run?.here === false) return refuseAct(act, "other-clone", `The grant on this Errand runs in the clone ${standing.run.clone}, and not in this one.`,
    { text: `Go on with the run in that clone. ${BRING_THE_RUN_HERE}` });
  if (standing.state === "in-conflict" || standing.state === "unreadable") return refuseAct(act, `grant-${standing.state}`, standing.condition, standing.remedy);
  if (standing.state !== "suspended") throw new Error("A grant in force in this clone gave no generation");
  const { changed, logged } = standing;
  const asks = "Ask the boundary, which asks the person. They can";
  return changed.length > 0
    ? refuseAct(act, "grant-suspended", `The grant is suspended, since these changed: ${changed.join(", ")}.`,
      { text: `${asks} have that put back, approve the run as things are now with arc autonomy set merge-ready, or end it with arc autonomy set task.` })
    : refuseAct(act, "grant-suspended", `The grant is still suspended in its log, by ${logged.map(({ id }) => id).join(", ")}.`,
      { text: `${asks} let the same run go on with arc autonomy set merge-ready, or end it with arc autonomy set task.` });
}

/**
 * refuse an act that the grant does not hand over, or that its level or a setting holds. a person's approval of the act's
 * own stop lets it past a setting of theirs, and past nothing else
 * @param settings - the ceiling and the two settings, as read for this act
 * @param line - for a commit, the commits behind it that an approval given on an earlier head could reach over
 * @returns the refusal, or null where the act is released
 */
export function refuseByGrant({ act }: ActRequest, { grant, approval }: Extract<SettledAct, { outcome: "under-grant" }>, log: string | null,
  settings: Omit<LevelRuleFacts, "level">, alwaysOn: typeof RELEASE_COMMANDS_ALWAYS_ON, line: readonly LineCommit[] = []): ActRefusal | null {
  // a commit and a base merge are part of every run, so no grant lists them
  const listed = GRANT_ACTS.find(kind => kind === act.kind);
  if (listed !== undefined && !grant.acts.includes(listed)) return refuseAct(act, "act-not-listed", `The grant hands over ${grant.acts.join(" and ")}, and not ${listed}.`,
    { text: "Ask the boundary. Only a new grant, whose text lists the act, hands it over." });
  const decision = decideAutonomyRelease(act.kind, { ...settings, level: grant.level }, alwaysOn);
  // a merge that got this far has its own logged approval, which is all that ever releases one
  if (decision.state === "released" || act.kind === "merge") return null;
  if (decision.state === "never") return refuseAct(act, "never-released", `No level releases a ${act.kind}.`, { text: "Ask the boundary, which asks the person for it." });
  if (decision.by === "level") return refuseAct(act, "held", `The level ${decision.level} holds this ${act.kind}.`, { text: "Ask the boundary, which asks the person for it." });
  const approved = decision.setting !== "autonomy.ceiling" && (approval !== null || isApproved(log, act, line));
  return approved ? null : refuseAct(act, "held", `${describeHold(decision)}, which holds this ${act.kind}.`,
    { text: "Ask the boundary, which asks the person for it. Once its stop is answered with approve, retry." });
}

function isApproved(log: string | null, act: AutonomyAct, line: readonly LineCommit[]): boolean {
  if (act.kind === "commit") return approvesCommit(log, act.target.parent, line);
  const approved = new Set(parseAutonomyLog(log).entries.flatMap(entry => entry.type === "answer" && entry.choice === "approve" ? [entry.to] : []));
  return findOwnStops(log, act).some(({ id }) => approved.has(id));
}

/** say what a setting holds an act by, as a clause with no period */
export function describeHold(hold: SettingHold): string {
  if (hold.cause === "chosen") return `${hold.setting} is ${hold.value}`;
  return hold.cause === "unset" ? `${hold.setting} is not set` : hold.reason;
}
