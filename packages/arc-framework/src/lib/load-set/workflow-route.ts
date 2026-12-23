/**
 * the one route from recorded lifecycle state to the workflow a session enters, the installed document it loads, and
 * the step it starts at.
 *
 * it reads only recorded state: the session phase the meta's State and placement give, the integration boundary's
 * version and locus, the task list's cursor and whether its open task is the terminal verification task, and whether
 * the merge recorded a landing commit. a singleton (the version-three boundary) runs one workflow to the publication
 * ask and a second after it; a unit with a private delivery plan keeps verification, Candidate preparation and terminal
 * integration. session start, the status reader, recovery and the load set all read through this module.
 *
 * @module
 */
import type { TaskListCursorFileResult } from "../task-list/file-cursor.js";
import { scanTaskListStructure } from "../task-list/scanner.js";
import { findTerminalVerificationTask } from "../task-list/terminal-verification.js";

/** session phase resolved from the meta's State and the boundary it shows */
export type RouteSessionType = "planning" | "execution" | "prepublication" | "integration";

/** planning-stage workflow basename resolved from `Current Workflow` */
export type RoutePlanningStage = "draft-design" | "create-spec" | "generate-tasks";

/** deterministic work substage derived from canonical lifecycle facts */
export type LoadSetWorkUnitStage = "task-work" | "verification-closeout" | "delivery-correction";

/** workflow values a session resolves; stored values keep the spelling they were written with */
export type LifecycleWorkflow = "planning" | "process-task-loop" | "verify-work-unit" | "prepare-work-unit"
  | "integrate-work-unit";

/** the step a workflow is entered at, named apart from any document's headings */
export type WorkflowStep = "stage" | "task" | "verification" | "reads" | "publication" | "preparation" | "correction"
  | "push" | "archive" | "cleanup";

/** the task list's open task, as the route reads it */
export type OpenTask = "implementation" | "verification" | "none" | "unreadable";

/** the boundary facts the route reads: its version and locus, never its rendered next action */
export interface RouteBoundary {
  readonly schemaVersion: number;
  readonly locus: string;
}

/** delivery-owned correction signal, as the subject reader projects it */
export type RouteDeliveryCorrection = "none" | "authoring-required" | "scoped-verification-required"
  | "verification-required" | "candidate-renewal-required" | "refused";

/** recorded state one route is selected from */
export interface WorkUnitRouteFacts {
  readonly sessionType: RouteSessionType | null;
  /** the boundary the session shows, after a withheld one is dropped */
  readonly boundary: RouteBoundary | null;
  readonly taskCursor: TaskListCursorFileResult | null;
  readonly openTask: OpenTask;
  /** the merge recorded a landing commit on the unit's record */
  readonly landed: boolean;
  /** the unit's meta sits in the completed archive */
  readonly completed: boolean;
  readonly candidateRenewalRequired: boolean;
  readonly deliveryCorrection: RouteDeliveryCorrection;
  readonly planningStage: RoutePlanningStage | null;
}

/** the workflow value, its installed document relative to the workflows root, and its first step */
export interface WorkUnitRoute {
  readonly workUnitStage: LoadSetWorkUnitStage | null;
  readonly workflow: LifecycleWorkflow | null;
  readonly document: string | null;
  readonly step: WorkflowStep | null;
}

const LIFECYCLE_ROOT = "arc/design-unit-lifecycle";
const DOCUMENTS: Readonly<Record<Exclude<LifecycleWorkflow, "planning">, string>> = {
  "process-task-loop": "arc/process-task-loop.md",
  "verify-work-unit": `${LIFECYCLE_ROOT}/verify-design-unit.md`,
  "prepare-work-unit": `${LIFECYCLE_ROOT}/prepare-design-unit.md`,
  "integrate-work-unit": `${LIFECYCLE_ROOT}/integrate-design-unit.md`,
};

/** whether a boundary is the singleton's, which has no Candidate */
export function isSingletonBoundary(boundary: RouteBoundary | null): boolean {
  return boundary?.schemaVersion === 3;
}

/** the terminal verification task's ID, or null when the list names no unique one */
export function terminalVerificationTaskId(content: string): string | null {
  const scan = scanTaskListStructure(content);
  if (scan.status === "malformed") return null;
  const terminal = findTerminalVerificationTask(scan.events);
  return terminal.status === "found" ? terminal.parent.item.id : null;
}

/** classify the cursor's open task against the terminal verification task */
export function classifyOpenTask(cursor: TaskListCursorFileResult | null, verificationTaskId: string | null): OpenTask {
  if (cursor === null || cursor.status === "no-open-task") return "none";
  if (cursor.status !== "found") return "unreadable";
  return verificationTaskId !== null && cursor.cursor.section.id === verificationTaskId ? "verification" : "implementation";
}

/**
 * whether an Active singleton executes a task, so its session runs the task loop and does not show the boundary.
 * an unreadable list goes the same way, so it meets the task loop's own refusal and not a workflow that never reads it.
 */
export function withholdsSingletonBoundary(input: { state: string | null; boundary: RouteBoundary | null; openTask: OpenTask }):
boolean {
  return input.state === "Active" && isSingletonBoundary(input.boundary)
    && (input.openTask === "implementation" || input.openTask === "unreadable");
}

/** the work substage inside execution, the singleton's reads, or integration */
export function routeWorkUnitStage(facts: Pick<WorkUnitRouteFacts, "sessionType" | "boundary" | "taskCursor"
  | "candidateRenewalRequired" | "deliveryCorrection">): LoadSetWorkUnitStage | null {
  const cursor = facts.taskCursor?.status;
  if (facts.sessionType === "execution") return cursor === "no-open-task" ? "verification-closeout" : "task-work";
  if (facts.sessionType === "prepublication") return isSingletonBoundary(facts.boundary) ? "verification-closeout" : null;
  if (facts.sessionType !== "integration") return null;
  if (cursor === "found") return "task-work";
  if (cursor !== "no-open-task") return null;
  if (facts.deliveryCorrection === "authoring-required" || facts.deliveryCorrection === "scoped-verification-required") {
    return "delivery-correction";
  }
  return facts.candidateRenewalRequired || facts.deliveryCorrection === "verification-required" ? "verification-closeout" : null;
}

/** the workflow value a session phase and its substage select */
export function routeWorkflow(sessionType: RouteSessionType | null, stage: LoadSetWorkUnitStage | null): LifecycleWorkflow | null {
  if (sessionType === "planning") return "planning";
  if (sessionType === null) return null;
  if (stage === "verification-closeout") return "verify-work-unit";
  if (stage === "task-work" || sessionType === "execution") return "process-task-loop";
  return sessionType === "prepublication" ? "prepare-work-unit" : "integrate-work-unit";
}

/** the installed document of a lifecycle workflow, relative to the workflows root */
export function lifecycleDocument(workflow: Exclude<LifecycleWorkflow, "planning">): string {
  return DOCUMENTS[workflow];
}

/** the installed document a workflow value loads, relative to the workflows root */
export function workflowDocument(workflow: string | null, planningStage: RoutePlanningStage | null): string | null {
  if (workflow === "planning") return planningStage === null ? null : `arc/${planningStage}.md`;
  return workflow !== null && Object.hasOwn(DOCUMENTS, workflow) ? lifecycleDocument(workflow as keyof typeof DOCUMENTS) : null;
}

/** the step the selected workflow is entered at */
export function routeWorkflowStep(facts: Pick<WorkUnitRouteFacts, "boundary" | "landed" | "completed">
  & { workflow: LifecycleWorkflow | null; workUnitStage: LoadSetWorkUnitStage | null }): WorkflowStep | null {
  switch (facts.workflow) {
    case null: return null;
    case "planning": return "stage";
    case "process-task-loop": return "task";
    case "prepare-work-unit": return "preparation";
    case "verify-work-unit":
      if (!isSingletonBoundary(facts.boundary)) return "verification";
      return facts.boundary?.locus === "review-pending" ? "reads" : "publication";
    case "integrate-work-unit":
      if (facts.completed) return "cleanup";
      if (facts.landed) return "archive";
      return facts.workUnitStage === "delivery-correction" ? "correction" : "push";
  }
}

/** select the workflow value, its installed document and its first step from recorded state */
export function routeWorkUnit(facts: WorkUnitRouteFacts): WorkUnitRoute {
  const workUnitStage = routeWorkUnitStage(facts);
  const workflow = routeWorkflow(facts.sessionType, workUnitStage);
  return { workUnitStage, workflow, document: workflowDocument(workflow, facts.planningStage),
    step: routeWorkflowStep({ ...facts, workflow, workUnitStage }) };
}

/** whether a session phase, the boundary it shows and its cursor admit a resolved workflow value */
export function admitsWorkflow(input: {
  sessionType: RouteSessionType | null;
  boundary: RouteBoundary | null;
  taskCursor: TaskListCursorFileResult | null;
  workflow: string | null;
  completedRecovery: boolean;
}): boolean {
  const { sessionType, workflow, taskCursor } = input;
  if (sessionType === "planning") return workflow === "planning";
  if (sessionType === "execution") {
    return workflow === (taskCursor?.status === "no-open-task" ? "verify-work-unit" : "process-task-loop");
  }
  if (sessionType === "prepublication") {
    return workflow === (isSingletonBoundary(input.boundary) ? "verify-work-unit" : "prepare-work-unit");
  }
  if (sessionType === "integration") {
    if (input.completedRecovery) return workflow === "integrate-work-unit";
    if (taskCursor?.status === "found") return workflow === "process-task-loop";
    return workflow === "integrate-work-unit" || workflow === "verify-work-unit";
  }
  return workflow === null;
}
