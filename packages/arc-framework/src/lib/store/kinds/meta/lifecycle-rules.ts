/** Metadata lifecycle consistency is judged against the resulting record placement. */
import { posix } from "node:path";
import { resolveArcPath } from "../../../layout/index.js";
import { SlugSchema } from "../../../kernel/index.js";
import { recordReferences, type RecordReference } from "../../identity.js";
import { resolveTaskListCursor } from "../../../task-list/cursor.js";
import { checkCurrentWorkflowConsistency } from "../../../active/current-workflow-consistency.js";
import { listLifecycleIndex } from "../../lifecycle-index.js";
import { requireCompleteInventory } from "../../lifecycle-storage.js";
import { brokenRule, observeRecord } from "../rule-support.js";
import { metaFieldChanged, metaFieldVersions } from "./check-support.js";
import type { BrokenRule, WriteCheckInput } from "../../write-check.js";

/** Require the lifecycle inventory that authorized archive to be complete at write admission, and the subject's slug and
 * any former slug the archive was given to select the prepared generation still: a generation arriving by pull changes no
 * record the prepared batch observed. */
export async function checkMetaArchiveInventory(input: WriteCheckInput): Promise<readonly BrokenRule[]> {
  if (input.writer.kind !== "verb" || input.writer.verb !== "archive" || input.next === undefined
    || input.purpose === "sync-observation" || !input.writer.archiveInventory) return [];
  const fail = (condition: string): readonly BrokenRule[] => [brokenRule("meta.archive-inventory", condition,
    `Resolve the named conflicts or repair the reported inventory, then ${archiveRetry(input.reference)}.`)];
  const listing = await listLifecycleIndex(input.before);
  if (listing.status === "refused") return fail(listing.refusal.condition);
  try { requireCompleteInventory({ capabilities: { stateOffBranch: true } }, listing.result); }
  catch (error) { return fail(error instanceof Error ? error.message : String(error)); }
  const held = await checkArchiveSlugHolder(input), { archiveOperand } = input.writer;
  return held.length > 0 || archiveOperand === undefined ? held : checkArchiveOperand(input, archiveOperand);
}

/** The retry that selects the prepared generation by its UID, which no other generation's slug or UID can stand for, and
 * keeps the archive's other options, such as its pull-request URL and completion date.
 * @param subject - The design unit being archived.
 * @returns The instruction to finish a remedy with, without a final period.
 */
export function archiveRetry(subject: RecordReference): string {
  return `retry \`arc archive ${holderUid(subject) ?? subject.owner.name}\` with the original command's other options`;
}

/** Refuse once the subject's slug selects anything but the prepared generation; the repair moves every other holder off it. */
async function checkArchiveSlugHolder(input: WriteCheckInput): Promise<readonly BrokenRule[]> {
  const subject = input.reference, { name } = subject.owner, uid = holderUid(subject);
  const keep = (others: readonly RecordReference[]): string => `Keep \`${name}\` on \`${uid}\`: ${others.map(holderRepair).join(", and ")}; then ${archiveRetry(subject)}.`;
  const held = await input.before.lookup({ kind: "slug", slug: name });
  if (held.status === "ok") return sameGeneration(subject, held.result.reference) ? [] : [brokenRule("meta.archive-inventory",
    `The slug \`${name}\` now selects \`${holderUid(held.result.reference) ?? held.result.reference.kind}\`, not \`${uid}\`, the generation this archive prepared.`,
    keep([held.result.reference]))];
  if (held.refusal.code !== "ambiguous-match") return [brokenRule("meta.archive-inventory", held.refusal.condition,
    `${held.refusal.remedy.text} Then ${archiveRetry(subject)}.`)];
  return [brokenRule("meta.archive-inventory",
    `The slug \`${name}\` now selects more than one live generation, not only \`${uid}\`, the one this archive prepared.`,
    keep(held.refusal.candidates.filter(reference => !sameGeneration(subject, reference))))];
}
/** Refuse once the former slug the archive was given selects anything but the prepared generation, as a fresh run would. */
async function checkArchiveOperand(input: WriteCheckInput, operand: string): Promise<readonly BrokenRule[]> {
  const subject = input.reference, uid = holderUid(subject);
  const refuse = (now: string): readonly BrokenRule[] => [brokenRule("meta.archive-inventory",
    `The slug \`${operand}\` this archive was given now selects ${now}, not \`${uid}\`, the generation it prepared.`,
    `To archive \`${uid}\` still, ${archiveRetry(subject)}.`)];
  const held = await input.before.lookup({ kind: "slug", slug: SlugSchema.parse(operand) });
  if (held.status === "ok") return sameGeneration(subject, held.result.reference) ? []
    : refuse(`\`${holderUid(held.result.reference) ?? held.result.reference.kind}\``);
  if (held.refusal.code === "ambiguous-match") return refuse("more than one live generation");
  return [brokenRule("meta.archive-inventory", held.refusal.condition, `${held.refusal.remedy.text} Then ${archiveRetry(subject)}.`)];
}
function sameGeneration(subject: RecordReference, reference: RecordReference): boolean {
  return reference.owner.type === subject.owner.type && holderUid(reference) === holderUid(subject);
}
/** The repair that moves one other holder off the slug, never the archive's own generation. */
function holderRepair(reference: RecordReference): string {
  const holder = holderUid(reference) ?? "<uid>";
  return reference.kind === "work-item/record" ? `close the Errand holder with \`arc errand close ${holder}\``
    : reference.kind === "cohort/document" ? `rename the cohort holder with \`arc rename --cohort ${holder} <new-slug>\``
      : `rename the design-unit holder with \`arc rename ${holder} <new-slug>\``;
}
function holderUid(reference: RecordReference): string | undefined {
  return reference.owner.type === "person" ? undefined : reference.owner.uid;
}

/** Check a changed in-flight state/workflow/design tuple.
 * @param input - Proposed metadata write.
 * @returns Lifecycle consistency violations.
 */
export async function checkMetaStage(input: WriteCheckInput): Promise<readonly BrokenRule[]> {
  const versions = metaFieldVersions(input), { next } = versions;
  if (next === undefined) return [];
  const after = await observeRecord(input.after, input.reference);
  if (after.status !== "known") return [brokenRule("meta.stage",
    after.status === "unavailable" ? after.condition : "The proposed meta's placement is unavailable.",
    "Repair the record observation and retry the write against complete placement evidence.")];
  if (after.value.placement?.kind !== "active") return [];
  let entered = input.prior === undefined;
  if (!entered) {
    const before = await observeRecord(input.before, input.reference);
    if (before.status !== "known") return [brokenRule("meta.stage",
      before.status === "unavailable" ? before.condition : "The stored meta's placement is unavailable.",
      "Repair the record observation and retry the write against complete placement evidence.")];
    entered = before.value.placement?.kind !== "active";
  }
  if (!entered && !(["state", "currentWorkflow", "design"] as const).some((key) => metaFieldChanged(versions, key))) return [];
  const problems = checkCurrentWorkflowConsistency(next);
  return problems.length === 0 ? [] : [brokenRule("meta.stage", problems.join("; "),
    "Use the lifecycle verb to align State, Current Workflow, and Design, then retry.")];
}
/** Check an own completed task list when preparation fields change.
 * @param input - Proposed metadata write.
 * @returns Task-list preparation violations.
 */
export async function checkMetaPrepareTasks(input: WriteCheckInput): Promise<readonly BrokenRule[]> {
  const versions = metaFieldVersions(input), { next } = versions;
  if (next === undefined || next.currentWorkflow !== "prepare-work-unit"
    || (!metaFieldChanged(versions, "currentWorkflow") && !metaFieldChanged(versions, "taskList"))) return [];
  const after = await observeRecord(input.after, input.reference);
  if (after.status !== "known") return [brokenRule("meta.prepare-tasks",
    after.status === "unavailable" ? after.condition : "The proposed meta's placement is unavailable.",
    "Repair the record observation and retry against complete placement evidence.")];
  if (after.value.placement?.kind !== "active") return [];
  const filename = posix.basename(resolveArcPath({ kind: "work-unit-artifact", slug: input.reference.owner.name,
    artifact: "tasks", placement: { kind: "active", scope: { kind: "project" } } }));
  let problem: string | undefined;
  if (next.taskList !== filename) problem = `Task List must name ${filename}; unset task-list sentinels name no list`;
  else {
    const list = await observeRecord(input.after, recordReferences["work-item/task-list"](input.reference.owner));
    if (list.status !== "known") problem = list.status === "unavailable" ? list.condition : "The own task list is absent";
    else {
      const cursor = resolveTaskListCursor(list.value.content);
      if (cursor.status === "found") problem = `The own task list still holds open task ${cursor.cursor.leaf.id}`;
      else if (cursor.status === "malformed") problem = `Malformed task cursor at line ${cursor.error.line}: ${cursor.error.message}`;
    }
  }
  return problem === undefined ? [] : [brokenRule("meta.prepare-tasks", problem,
    "Name the own task list, complete its open tasks through the close verb, or repair its cursor, then retry preparation.")];
}
