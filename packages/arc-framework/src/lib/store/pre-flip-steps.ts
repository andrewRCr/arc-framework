/** The concrete step that does a verb's job while state stays in the checkout, one source for every in-repo refusal. */
import { basename } from "node:path";
import { SlugSchema } from "../kernel/index.js";
import { resolveArcPath } from "../layout/index.js";
import type { z } from "zod";
import type { ReviewAdversarialActivitySchema } from "./kinds/review/adversarial-pass/schema.js";

const personalInbox = (): string =>
  basename(resolveArcPath({ kind: "inbox", scope: { kind: "identity", identity: SlugSchema.parse("person") } }));
const projectInbox = (): string => resolveArcPath({ kind: "inbox", scope: { kind: "project" } });
const sessionNotes = (): string => basename(resolveArcPath({ kind: "user-document", identity: SlugSchema.parse("person"),
  document: { kind: "session-notes", workUnit: SlugSchema.parse("work-unit") } }));
const PASS_ENTRY = "each finding with its account and action, the conditional decision, the response-performance check,"
  + " and the consumption fact";

/** Name the hand mark that closes or defers a task, and the commit that carries it.
 * @param operation - The task verb refused.
 * @returns The pre-flip step.
 */
export function taskMarkStep(operation: "close" | "defer"): string {
  return `Mark the task ${operation === "close" ? "[x]" : "[~]"} by hand in the task list and commit the mark, staged with`
    + " the task's own commit when that commit is still to come.";
}

/** Name the hand mark a closing commit stages, and the commit made without the close.
 * @returns The pre-flip step.
 */
export function releaseCloseStep(): string {
  return "Mark the task [x] by hand in the task list, stage the mark with this commit, and run arc release commit again"
    + " without --close.";
}

/** Name the commit that keeps tracked state.
 * @returns The pre-flip step.
 */
export function projectionSaveStep(): string {
  return "Before the flip, state is the checkout's own files: commit edited tracked ARC files with git commit.";
}

/** Name the hand-written handoff: the meta's progress fields and their commit, then the session notes.
 * @returns The pre-flip step.
 */
export function handoffWriteStep(): string {
  return "Write the handoff by hand: update the active meta's Last Completed, Next Task, and Next Action and commit it,"
    + ` then write ${sessionNotes()} in the design unit's personal workspace, with that commit as its`
    + " Commit at Handoff and"
    + " the session's context.";
}

/** Name the file that lists one inbox form.
 * @param list - `personal`, `project`, or a work unit's slug.
 * @param target - The work unit a personal listing filters to.
 * @returns The pre-flip step.
 */
export function inboxListStep(list: string, target?: string): string {
  if (list === "personal" && target === undefined) return `Read the personal inbox, ${personalInbox()} in your personal workspace.`;
  if (list === "personal") return `Read the personal inbox, ${personalInbox()} in your personal workspace,`
    + ` for the captures whose WU_Target names ${target}.`;
  if (list === "project") return `Read the project inbox, ${projectInbox()}.`;
  return `Read the personal inbox, ${personalInbox()} in your personal workspace, for the captures whose WU_Target names ${list};`
    + " a backlog or Planning design unit holds its routed entries "
    + "in its draft's Inbound Buffer — Pending Integration section.";
}

/** Name the view that lists the project's work where nothing holds its order.
 * @returns The pre-flip step.
 */
export function directionStep(): string {
  return "State kept in the checkout has no document for the project's order. Run arc status --project to see the project's work and"
    + " each design unit's priority.";
}

/** Name where each routed entry is written by hand.
 * @returns The pre-flip step.
 */
export function routeStep(): string {
  return `Route by hand: a capture goes in ${personalInbox()} in your personal workspace with a WU_Target line naming its`
    + " design unit and a _Shapes:_ line; an entry for a backlog or Planning design unit goes in its draft's"
    + " Inbound Buffer —"
    + ` Pending Integration section; a project capture goes in ${projectInbox()}.`;
}

/** Name the file in which a list's entry is changed by hand.
 * @returns The pre-flip step.
 */
export function entryEditStep(): string {
  return `Edit the entry by hand in its list's file: ${entryListFiles()}`;
}

/** Name the file from which a list's entry is deleted by hand.
 * @returns The pre-flip step.
 */
export function entryRemoveStep(): string {
  return `Delete the entry by hand from its list's file: ${entryListFiles()}`;
}

function entryListFiles(): string {
  return `${personalInbox()} in your personal workspace, ${projectInbox()}, or a`
    + " backlog or Planning design unit's draft, in its Inbound Buffer — Pending Integration section.";
}

/** Name where a removed entry's text is still found, since nothing recorded why it went.
 * @returns The pre-flip step.
 */
export function entryRemovalsStep(): string {
  return `Read the Git history of the list's file, such as git log -p -- ${projectInbox()}. State kept in the checkout records`
    + " no reason for a removal.";
}

/** Name how the Errand queue is read or changed in a checkout.
 * @param operation - Read the queue or set it.
 * @returns The pre-flip step.
 */
export function errandQueueStep(operation: "read" | "set"): string {
  return operation === "set" ? `Edit the queue marks and order in the Errand section of ${personalInbox()}.`
    : `Queued entries are the marked entries in the Errand section of ${personalInbox()}, in file order. arc errand next`
      + " offers the first queued entry.";
}

/** Name the archive sweep that closes a cohort's tracked file.
 * @returns The pre-flip step.
 */
export function cohortCloseStep(): string {
  return "A cohort closes when arc archive archives its final member, sweeping its tracked cohort-<name>.md into the"
    + " closeout sidecar; author the closeout there and commit it with the archive.";
}

/** Name the deletion that removes an empty cohort's tracked file.
 * @returns The pre-flip step.
 */
export function cohortRemoveStep(): string {
  return "Delete the empty cohort's tracked cohort-<name>.md and commit the deletion.";
}

/** Name the record an approved adversarial pass is kept in by hand, and the entry it holds.
 * @param activity - The pass's activity.
 * @param workUnit - The work unit reviewed.
 * @returns The pre-flip step.
 */
export function adversarialRecordStep(activity: z.infer<typeof ReviewAdversarialActivitySchema>, workUnit: string): string {
  return activity === "verification" || activity === "criteria"
    ? `Keep this approved pass by hand with design unit \`${workUnit}\`'s criteria report, in its verification task's`
      + ` verification record: ${PASS_ENTRY}.`
    : `Append this approved pass by hand to ADVERSARIAL-PASSES.md in design unit \`${workUnit}\`'s personal workspace,`
      + ` beside SESSION-NOTES: ${PASS_ENTRY}.`;
}

/** Name the parked-work resume that serves before the flip.
 * @param name - The work unit.
 * @returns The pre-flip step.
 */
export function resumeParkedStep(name: string): string {
  return `Resume the parked design unit with arc resume ${name}, which restores its preserved branch.`;
}

/** Name the meta edit and commit that hand a work unit over.
 * @returns The pre-flip step.
 */
export function handoverStep(): string {
  return "Edit Owner in the design unit's meta and commit the edit.";
}
