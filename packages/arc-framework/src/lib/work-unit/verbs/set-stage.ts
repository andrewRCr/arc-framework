/**
 * The planning-stage-pointer write — the lightweight write half of the
 * planning-stage-pointer mechanics.
 *
 * Writes the active WU's `Current Workflow` field so the meta carries one
 * deterministic value naming the live sub-stage, retiring session-init's
 * free-form prose-parse. Not a lifecycle transition — no relocation, no phase
 * change — just the `Current Workflow` write through the executor's
 * `writeCurrentWorkflowField` seam (the same write the activate-exit clear reuses).
 *
 * Two invocation shapes:
 *
 * - **Finalization-advance** (`advance: true`) — a planning workflow, at its
 *   finalization, advances the pointer to the *next* stage and resets `Next Action`
 *   to the `[begin current workflow]` boundary sentinel (one deterministic op, so the
 *   sentinel never has to be hand-written). This is what makes a fresh session after
 *   handoff resolve the next stage, not the just-finished one.
 * - **Entry correction** (`advance: false`, the default) — `create-spec`'s entry,
 *   when `draft-design` was skipped (no draft), corrects the stale `draft-design`
 *   pointer. `Next Action` is left untouched: the relative sentinel re-resolves
 *   against the new `Current Workflow` on its own.
 *
 * The CLI verb spelling is provisional, pending idiomatic-alignment.
 *
 * @module
 */

import {
  isPlanningWorkflow,
  PLANNING_WORKFLOWS,
  BEGIN_CURRENT_WORKFLOW_SENTINEL,
} from "../../active/current-workflow-consistency.js";
import { isSlugSafe } from "../../kernel/schema/slug.js";
import { resolveArcPath } from "../../layout/index.js";
import { readWorkUnit, recordPut, batchLifecycleWrites, usesOffBranchState, workUnitMetaPath } from "../../store/lifecycle-write.js";
import type { StoreRefusal, Remedy } from "../../store/refusal.js";
import { checkAdvancingPause } from "../../store/lifecycle-pause.js";
import { writeMetaCurrentWorkflow, writeMetaNextAction } from "../../store/kinds/meta/writers.js";
import type { ExecuteTransitionContext } from "../lifecycle-executor.js";

/**
 * The executor capabilities the stage-pointer write needs: the `Current Workflow`
 * write always, and the bullet-field write for the `Next Action` sentinel reset on
 * an `advance`.
 */
export type SetStageContext = Pick<
  ExecuteTransitionContext,
  "cwd" | "writeCurrentWorkflowField" | "writeSoftFields" | "store"
>;

/** The outcome of a {@link runSetStage} run. */
export type SetStageResult =
  | { status: "ok"; metaPath: string; stage: string; advanced: boolean }
  | { status: "rejected"; reason: string; refusal?: StoreRefusal; remedy?: Remedy };

/**
 * Write the named WU's `Current Workflow` to `stage`, optionally advancing at a
 * stage boundary. Refuses a `stage` outside the planning enum
 * (`draft-design` / `create-spec` / `generate-tasks`) — the clear to `[none]` is
 * the `activate` edge's encoding leg, not this command's, so a refused stage
 * performs no write.
 *
 * On `advance`, additionally resets `Next Action` to the `[begin current workflow]`
 * boundary sentinel (the finalization-advance shape); otherwise `Next Action` is
 * left untouched (the entry-correction shape — the relative sentinel re-resolves).
 *
 * @param ctx - The executor seams carrying the stage-pointer and bullet-field writes.
 * @param params - `name` (the WU slug, resolving `.arc/active/meta-<name>.md`), the target `stage`, and `advance`.
 * @returns `ok` with the written meta path, stage, and whether it advanced, or `rejected` with a reason.
 */
export async function runSetStage(
  ctx: SetStageContext,
  params: { name: string; stage: string; advance?: boolean },
): Promise<SetStageResult> {
  const name = params.name.trim();
  if (name === "") {
    return { status: "rejected", reason: "A design-unit name is required to set the planning stage." };
  }
  // `name` flows straight into the meta path below, so reject anything but a slug
  // before it can escape `.arc/active/` via separators or dot-segments.
  if (!isSlugSafe(name)) {
    return {
      status: "rejected",
      reason: "`set-stage` requires a slug-safe name (`[a-z0-9-]`, no path separators or dot segments).",
    };
  }
  const { stage, advance = false } = params;
  if (!isPlanningWorkflow(stage)) {
    return {
      status: "rejected",
      reason: `\`${stage}\` is not a planning stage (expected one of ${PLANNING_WORKFLOWS.join(", ")}).`,
    };
  }
  if (ctx.store !== undefined && usesOffBranchState(ctx.store)) {
    const read = await readWorkUnit(ctx.store, name);
    if (read.status === "refused") return { status: "rejected", reason: read.refusal.condition, refusal: read.refusal };
    const pause = await checkAdvancingPause(ctx.store, name, read.result);
    if (pause.status === "rejected") return pause;
    const metaPath = await workUnitMetaPath(ctx.cwd, read.result);
    let content = writeMetaCurrentWorkflow(read.result.content, stage);
    if (advance) content = writeMetaNextAction(content, BEGIN_CURRENT_WORKFLOW_SENTINEL);
    const written = await batchLifecycleWrites(ctx.store, [recordPut(read.result, { content })],
      { verb: "set-stage", lifecycleAction: "set-stage" });
    return written.status === "refused" ? { status: "rejected", reason: written.refusal.condition, refusal: written.refusal }
      : { status: "ok", metaPath, stage, advanced: advance };
  }
  const metaPath = resolveArcPath({
    kind: "work-unit-artifact",
    placement: { kind: "active", scope: { kind: "project" } },
    slug: name,
    artifact: "meta",
  });
  await ctx.writeCurrentWorkflowField(metaPath, stage);
  if (advance) {
    await ctx.writeSoftFields(metaPath, { "Next Action": BEGIN_CURRENT_WORKFLOW_SENTINEL });
  }
  return { status: "ok", metaPath, stage, advanced: advance };
}
