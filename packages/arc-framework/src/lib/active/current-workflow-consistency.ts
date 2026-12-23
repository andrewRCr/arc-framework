/**
 * encoding-consistency validator for the meta `Current Workflow` field — the
 * write-side drift guard.
 *
 * `Current Workflow` is a code-owned, single-owner field: lifecycle ceremonies
 * write it at planning-stage and publication-phase transitions, session-init
 * reads planning values to resolve the sub-stage, and nothing hand-edits it. this
 * validator asserts the field agrees with the rest of the meta state across the
 * `(State, Current Workflow, Design)` tuple, so a stale or mistyped value is
 * caught rather than silently mis-resolving a sub-stage:
 *
 *  - under `State: Planning`, `Current Workflow` names one of the three planning
 *    stages and agrees with the `Design` pointer per the event-driven repoint
 *    model — `draft-design` / `create-spec` keep `Design` on the draft (or
 *    `[none]` before one exists), and the `draft → spec` repoint rides
 *    create-spec finalization, so `generate-tasks` implies a `spec-*` `Design`.
 *  - under `State: Active`, `process-task-loop` names task execution,
 *    `prepare-work-unit` names a Candidate in private preparation, or a
 *    singleton's publication an earlier build withdrew, and `verify-work-unit`
 *    names a singleton reopened with no task, which resumes at its reads. the
 *    workflow route reads the task cursor and the integration boundary, not
 *    this value, so each of them reaches the same route.
 *  - under `State: Integrating`, `integrate-work-unit` represents public
 *    integration.
 *  - any non-planning state may carry `[none]` (or an absent legacy field) when
 *    no lifecycle workflow is live, such as a parked work unit's pointer-record.
 *
 * pure over its parsed-tuple input (no fs/git side effects): callers parse the
 * meta and pass the three field values.
 *
 * @module
 */

/** the State value under which `Current Workflow` is meaningful */
const PLANNING_STATE = "Planning";

/** the out-of-planning / absent-pointer sentinel */
const NONE_SENTINEL = "[none]";

/** the lifecycle workflows carried outside planning */
const TASK_EXECUTION_WORKFLOW = "process-task-loop";
const PREPUBLICATION_WORKFLOW = "prepare-work-unit";
const VERIFICATION_WORKFLOW = "verify-work-unit";
const INTEGRATION_WORKFLOW = "integrate-work-unit";

/** the closed set of planning-stage `Current Workflow` values, in stage order */
export const PLANNING_WORKFLOWS = ["draft-design", "create-spec", "generate-tasks"] as const;

/**
 * the `Next Action` boundary sentinel — "begin the workflow named in `Current Workflow`". a *relative* pointer: it
 * resolves against whatever `Current Workflow` currently names, so it stays correct as the stage advances and is
 * never a duplicated workflow filename. written at a clean stage boundary (the scaffold seed and each
 * finalization-advance); within a stage `Next Action` carries free-form within-stage judgment instead.
 */
export const BEGIN_CURRENT_WORKFLOW_SENTINEL = "[begin current workflow]";

/** a single planning-stage workflow basename */
export type PlanningWorkflow = (typeof PLANNING_WORKFLOWS)[number];

/** the default sub-stage when a planning meta carries no usable `Current Workflow` field */
export const PLANNING_ENTRY_STAGE: PlanningWorkflow = "draft-design";

/**
 * the parsed `(State, Current Workflow, Design)` tuple the validator reasons
 * over — semantic values recovered by the shared meta adapter
 */
export interface CurrentWorkflowConsistencyInput {
  /** the meta `State` value, e.g. `Planning` / `Active`; `null` when absent */
  state: string | null;
  /** the meta `Current Workflow` value; `[none]` / `null` when unset/absent */
  currentWorkflow: string | null;
  /** parsed meta `Design` identifiers; empty when unset */
  design: readonly string[];
}

/** whether `value` is one of the three planning-stage workflow basenames */
export function isPlanningWorkflow(value: string | null): value is PlanningWorkflow {
  return value !== null && (PLANNING_WORKFLOWS as readonly string[]).includes(value);
}

/**
 * resolve the planning sub-stage for a single-candidate session
 *
 * @param currentWorkflow - normalized workflow pointer from the selected meta
 * @param sessionType - session classification for the selected meta
 * @returns the selected planning workflow, its entry stage, or `null` outside planning
 */
export function resolvePlanningStage(
  currentWorkflow: string | null,
  sessionType: string | null,
): PlanningWorkflow | null {
  if (sessionType !== "planning") return null;
  return isPlanningWorkflow(currentWorkflow)
    ? currentWorkflow
    : PLANNING_ENTRY_STAGE;
}

/**
 * run the encoding-consistency invariant over the parsed tuple, returning one
 * diagnostic per inconsistency. an empty array means `Current Workflow` is
 * consistent with the rest of the meta state.
 */
export function checkCurrentWorkflowConsistency(input: CurrentWorkflowConsistencyInput): string[] {
  const diagnostics: string[] = [];
  const { state, currentWorkflow, design } = input;

  if (state !== PLANNING_STATE) {
    const allowed = currentWorkflow === null
      || currentWorkflow === NONE_SENTINEL
      || (state === "Active" && currentWorkflow === TASK_EXECUTION_WORKFLOW)
      || (state === "Active" && currentWorkflow === PREPUBLICATION_WORKFLOW)
      || (state === "Active" && currentWorkflow === VERIFICATION_WORKFLOW)
      || (state === "Integrating" && currentWorkflow === INTEGRATION_WORKFLOW);
    if (!allowed) {
      diagnostics.push(
        `Current Workflow "${currentWorkflow}" does not match non-planning State ` +
          `"${state ?? "(absent)"}"`,
      );
    }
    return diagnostics;
  }

  // State: Planning — the field must name a planning stage...
  if (!isPlanningWorkflow(currentWorkflow)) {
    diagnostics.push(
      `Current Workflow "${currentWorkflow ?? "(absent)"}" is not a planning stage under ` +
        `State: ${PLANNING_STATE} (expected one of ${PLANNING_WORKFLOWS.join(", ")})`,
    );
    return diagnostics; // stage unknown — Design agreement is not checkable
  }

  // ...and agree with the Design pointer per the event-driven repoint model
  const designNone = design.length === 0;
  const allDraft = design.length > 0 && design.every((item) => item.startsWith("draft-"));
  const allSpec = design.length > 0 && design.every((item) => item.startsWith("spec-"));
  const designDisplay = design.length === 0 ? NONE_SENTINEL : design.join(", ");

  if (currentWorkflow === "generate-tasks") {
    // the draft → spec repoint has fired (it rides create-spec finalization)
    if (!allSpec) {
      diagnostics.push(
        `Current Workflow "generate-tasks" requires Design to point at a spec-* artifact, ` +
          `but Design is "${designDisplay}"`,
      );
    }
  } else {
    // draft-design / create-spec — Design is the draft, or [none] before one
    // exists; it has not yet been repointed to the spec
    if (!designNone && !allDraft) {
      diagnostics.push(
        `Current Workflow "${currentWorkflow}" requires Design to point at a draft-* artifact ` +
          `(or "${NONE_SENTINEL}"), but Design is "${designDisplay}"`,
      );
    }
  }

  return diagnostics;
}
