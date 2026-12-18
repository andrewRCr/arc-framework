/** command inputs and checkout context for the task close, defer and uncapture verbs */
import { z } from "zod";
import * as p from "../lib/terminal.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { ParentTaskIdSchema } from "../lib/task-list/scanner.js";
import { usesOffBranchState } from "../lib/store/lifecycle-write.js";
import { resolveCurrentWorkUnit } from "../lib/store/current-work-unit.js";
import { resolveVerbBase, buildExecutor, parseLifecycleCommand, refuse, type VerbBase } from "./lifecycle-shared.js";
import { runTaskClose, runTaskDefer, runTaskUncapture, type TaskVerbContext, type TaskCloseResult, type TaskUncaptureResult } from "../lib/work-unit/verbs/task-close.js";

/** Registered task close input with repeatable commit choices or a state-only close. */
export const TaskCloseCommandInputSchema = z.strictObject({
  ids: z.array(ParentTaskIdSchema).default([]), commit: z.array(z.string().min(1)).default([]), stateOnly: z.boolean().default(false),
});
/** Registered deferral input takes one task identifier. */
export const TaskDeferCommandInputSchema = z.strictObject({ id: ParentTaskIdSchema });
/** registered capture removal names its tasks and at least one commit */
export const TaskUncaptureCommandInputSchema = z.strictObject({
  ids: z.array(ParentTaskIdSchema).min(1), commit: z.array(z.string().min(1)).min(1),
});
/** Input registrations collected by the lifecycle group. */
export const taskCommandInputRegistrations = [
  { commandPath: "task close", schema: TaskCloseCommandInputSchema, schemaFields: { "operand.ids": "ids", "option.commit": "commit", "option.state-only": "stateOnly" } },
  { commandPath: "task defer", schema: TaskDeferCommandInputSchema, schemaFields: { "operand.id": "id" } },
  { commandPath: "task uncapture", schema: TaskUncaptureCommandInputSchema, schemaFields: { "operand.ids": "ids", "option.commit": "commit" } },
] as const;

/** Bind the current work-unit identity and preserve the executor's operational store.
 * @param base - Resolved checkout, identity, and I/O
 * @returns Task verb context or absence after reporting a current-work-unit refusal
 */
export async function createTaskCommandContext(base: VerbBase): Promise<TaskVerbContext | null> {
  const { executor, settings } = await buildExecutor(base);
  const common = { store: executor.store, projectId: executor.projectId, cwd: base.cwd, exec: base.io.exec, baseBranch: settings["branch.base"] };
  if (!usesOffBranchState(executor.store)) return { ...common, slug: "" };
  const current = await resolveCurrentWorkUnit({ cwd: base.cwd, store: executor.store });
  if (current.status === "unbound") { refuse(current.unbound.reason); return null; }
  if (current.status !== "resolved") {
    refuse(`Task commands require one current design unit (${current.status}). Run session-init to select it.`);
    return null;
  }
  return { ...common, slug: current.candidate.reference.owner.name };
}

/** Close the current checkout's tasks and render their capture outcome.
 * @param ids - Named tasks, or the cursor leaf
 * @param opts - Repeatable commit choices or a state-only close
 * @param interaction - Invocation-owned interaction policy
 * @returns Nothing
 */
export async function handleTaskClose(ids: string[], opts: { commit?: string[]; stateOnly?: boolean }, interaction?: InteractionContext): Promise<void> {
  const input = parseLifecycleCommand(TaskCloseCommandInputSchema, { ids, ...opts }, ["task", "close"]);
  if (input === null) return;
  const base = await resolveVerbBase(interaction); if (base === null) return;
  const ctx = await createTaskCommandContext(base); if (ctx === null) return;
  renderTaskClose(await runTaskClose(ctx, { ids: input.ids, commits: input.commit, stateOnly: input.stateOnly }));
}

/** Defer one open task in the current checkout.
 * @param id - Exact task identifier
 * @param interaction - Invocation-owned interaction policy
 * @returns Nothing
 */
export async function handleTaskDefer(id: string, interaction?: InteractionContext): Promise<void> {
  const input = parseLifecycleCommand(TaskDeferCommandInputSchema, { id }, ["task", "defer"]);
  if (input === null) return;
  const base = await resolveVerbBase(interaction); if (base === null) return;
  const ctx = await createTaskCommandContext(base); if (ctx === null) return;
  renderTaskDefer(await runTaskDefer(ctx, input.id));
}

/** remove commit captures from the current checkout's named tasks
 * @param ids - tasks whose links to remove
 * @param opts - repeatable commit choices
 * @param interaction - invocation-owned interaction policy
 * @returns nothing
 */
export async function handleTaskUncapture(ids: string[], opts: { commit?: string[] }, interaction?: InteractionContext): Promise<void> {
  const input = parseLifecycleCommand(TaskUncaptureCommandInputSchema, { ids, ...opts }, ["task", "uncapture"]);
  if (input === null) return;
  const base = await resolveVerbBase(interaction); if (base === null) return;
  const ctx = await createTaskCommandContext(base); if (ctx === null) return;
  renderTaskUncapture(await runTaskUncapture(ctx, { ids: input.ids, commits: input.commit }));
}

/** render each removed capture and the commits default capture now skips
 * @param result - uncaptured or refused outcome
 * @returns nothing
 */
export function renderTaskUncapture(result: TaskUncaptureResult): void {
  if (result.status === "refused") { refuse(result.reason, result.refusal, result.remedy); return; }
  for (const item of result.removed) p.log.success(`Removed ${item.sha} from Task ${item.task}.`);
  for (const sha of result.excluded) p.log.info(`No task holds ${sha} now, so default capture skips it. ${recaptureRoute(sha)}`);
}

// closing is how a task takes a commit, so only an already closed task can take one at once
function recaptureRoute(sha: string): string {
  return `If a closed task did that work, run arc task close <its task> --commit ${sha}; if an open one did, name the commit with --commit when that task closes.`;
}

/** Render a task deferral outcome with the same recovery boundary as a close.
 * @param result - Deferred or refused task outcome
 * @returns Nothing
 */
export function renderTaskDefer(result: Awaited<ReturnType<typeof runTaskDefer>>): void {
  if (result.status === "refused") { refuse(result.reason, result.refusal, result.remedy); return; }
  p.log.success(`Deferred ${result.ids.join(", ")}.`);
}

/** Render a task close outcome, including every attribution and repair.
 * @param result - Closed or refused task outcome
 * @returns Nothing
 */
export function renderTaskClose(result: TaskCloseResult): void {
  if (result.status === "refused") { refuse(result.reason, result.refusal, result.remedy); return; }
  p.log.success(`${result.changed ? "Closed" : "Unchanged"} ${result.ids.join(", ")}.`);
  const attributed = new Set(result.attributions.map((item) => item.sha));
  for (const sha of result.captured) if (!attributed.has(sha)) p.log.info(`Captured ${sha}.`);
  for (const warning of result.warnings) p.log.warn(warning);
  for (const item of result.attributions) p.log.info(`${item.sha} matches ${item.matched}; attributed to ${item.task ?? "the exclusions"}.`);
  if (result.uncapturedTasks.length > 0) p.log.info(`Tasks ${result.uncapturedTasks.join(", ")} received no commits: each matched an earlier copy and went where that copy is held. If they did that work too, add it with arc task close ${result.uncapturedTasks.join(" ")} ${result.captured.map((sha) => `--commit ${sha}`).join(" ")}.`);
  for (const item of result.shared) {
    p.log.info(`${item.sha} is also captured by Task ${item.holders.join(", ")}. If only one side did that work, remove the other link: `
      + `arc task uncapture ${item.holders.join(" ")} --commit ${item.sha}, or arc task uncapture ${result.ids.join(" ")} --commit ${item.sha}.`);
  }
  if (result.earlier.length > 0) {
    const ids = result.ids.join(" ");
    p.log.info([`This close also captured ${result.earlier.length === 1 ? "a commit" : `${result.earlier.length} commits`} made before this one:`,
      ...result.earlier.map((item) => `  ${item.sha} ${item.subject}`),
      `If one is not the work of ${result.ids.join(", ")}, remove it:`,
      ...result.earlier.map((item) => `  arc task uncapture ${ids} --commit ${item.sha}`), recaptureRoute("<sha>")].join("\n"));
  }
}
