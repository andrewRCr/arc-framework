/** the one route from recorded lifecycle state to a workflow, its installed document and its first step */
import { describe, expect, it } from "vitest";

import {
  admitsWorkflow, classifyOpenTask, routeWorkUnit, terminalVerificationTaskId, withholdsSingletonBoundary,
  type WorkUnitRouteFacts,
} from "../../../src/lib/load-set/workflow-route.js";
import type { TaskListCursorFileResult } from "../../../src/lib/task-list/file-cursor.js";

const LIFECYCLE = "arc/design-unit-lifecycle";
const singleton = (locus: "review-pending" | "publication-ready" | "publication-claimed") => ({ schemaVersion: 3, locus });
const candidate = { schemaVersion: 2, locus: "candidate-review-pending" };
const found = (id: string): TaskListCursorFileResult => ({ status: "found", cursor: {
  section: { id, title: "Open", lineHint: 3 }, leaf: { id, title: "Open", lineHint: 3 } } });
const none: TaskListCursorFileResult = { status: "no-open-task" };
const malformed: TaskListCursorFileResult = { status: "malformed", error: { line: 3, message: "bad marker" } };

function facts(input: Partial<WorkUnitRouteFacts>): WorkUnitRouteFacts {
  return { sessionType: "execution", boundary: null, taskCursor: none, openTask: "none", landed: false, completed: false,
    candidateRenewalRequired: false, deliveryCorrection: "none", planningStage: null, ...input };
}

describe("the route from recorded state", () => {
  it.each([
    ["planning", facts({ sessionType: "planning", planningStage: "create-spec", taskCursor: null }),
      [null, "planning", "arc/create-spec.md", "stage"]],
    ["an implementation task before review", facts({ taskCursor: found("1.1"), openTask: "implementation" }),
      ["task-work", "process-task-loop", "arc/process-task-loop.md", "task"]],
    ["the verification task before its reads", facts({ taskCursor: found("2.1"), openTask: "verification" }),
      ["task-work", "process-task-loop", "arc/process-task-loop.md", "task"]],
    ["no open task before review", facts({}),
      ["verification-closeout", "verify-work-unit", `${LIFECYCLE}/verify-design-unit.md`, "verification"]],
    ["the reads with verification open", facts({ sessionType: "prepublication", boundary: singleton("review-pending"),
      taskCursor: found("2.1"), openTask: "verification" }),
    ["verification-closeout", "verify-work-unit", `${LIFECYCLE}/verify-design-unit.md`, "reads"]],
    ["the reads with no open task", facts({ sessionType: "prepublication", boundary: singleton("review-pending") }),
      ["verification-closeout", "verify-work-unit", `${LIFECYCLE}/verify-design-unit.md`, "reads"]],
    ["the publication ask", facts({ sessionType: "prepublication", boundary: singleton("publication-ready"),
      taskCursor: found("2.1"), openTask: "verification" }),
    ["verification-closeout", "verify-work-unit", `${LIFECYCLE}/verify-design-unit.md`, "publication"]],
    ["approval before the push", facts({ sessionType: "integration", boundary: singleton("publication-claimed") }),
      [null, "integrate-work-unit", `${LIFECYCLE}/integrate-design-unit.md`, "push"]],
    ["a merge not yet archived", facts({ sessionType: "integration", boundary: singleton("publication-claimed"), landed: true }),
      [null, "integrate-work-unit", `${LIFECYCLE}/integrate-design-unit.md`, "archive"]],
    ["an archived unit", facts({ sessionType: "integration", boundary: null, landed: true, completed: true }),
      [null, "integrate-work-unit", `${LIFECYCLE}/integrate-design-unit.md`, "cleanup"]],
    ["a task during integration", facts({ sessionType: "integration", boundary: singleton("publication-claimed"),
      taskCursor: found("3.1"), openTask: "implementation" }),
    ["task-work", "process-task-loop", "arc/process-task-loop.md", "task"]],
    ["a private plan's preparation", facts({ sessionType: "prepublication", boundary: candidate }),
      [null, "prepare-work-unit", `${LIFECYCLE}/prepare-design-unit.md`, "preparation"]],
    ["a private plan's delivery correction", facts({ sessionType: "integration", boundary: candidate,
      deliveryCorrection: "authoring-required" }),
    ["delivery-correction", "integrate-work-unit", `${LIFECYCLE}/integrate-design-unit.md`, "correction"]],
    ["a private plan's Candidate renewal", facts({ sessionType: "integration", boundary: null, candidateRenewalRequired: true }),
      ["verification-closeout", "verify-work-unit", `${LIFECYCLE}/verify-design-unit.md`, "verification"]],
    ["an unresolved phase", facts({ sessionType: null, taskCursor: null }), [null, null, null, null]],
  ] as const)("routes %s", (_label, input, [workUnitStage, workflow, document, step]) => {
    expect(routeWorkUnit(input)).toEqual({ workUnitStage, workflow, document, step });
  });
});

describe("the task the route reads", () => {
  const list = "# Task List: Example\n\n## **Phase 1:** Build\n\n### `[ ]` **1.1 Build it**\n\n"
    + "## **Phase 2:** Verification\n\n### `[ ]` **2.1 Verify the result**\n";

  it("names only the terminal Verification phase's one parent", () => {
    expect(terminalVerificationTaskId(list)).toBe("2.1");
    expect(terminalVerificationTaskId(list.replace("Verification", "Checks"))).toBeNull();
    expect(terminalVerificationTaskId(`${list}\n## **Phase 3:** Verification\n\n### \`[ ]\` **3.1 Again**\n`)).toBeNull();
  });

  it.each([
    [found("1.1"), "2.1", "implementation"], [found("2.1"), "2.1", "verification"], [found("2.1"), null, "implementation"],
    [none, "2.1", "none"], [null, null, "none"], [malformed, "2.1", "unreadable"],
    [{ status: "missing", path: ".arc/active/tasks-x.md" }, null, "unreadable"],
  ] as const)("classifies %j with terminal task %s as %s", (cursor, verification, expected) => {
    expect(classifyOpenTask(cursor, verification)).toBe(expected);
  });

  it.each([
    ["Active", singleton("review-pending"), "implementation", true],
    ["Active", singleton("publication-ready"), "unreadable", true],
    ["Active", singleton("review-pending"), "verification", false],
    ["Active", singleton("review-pending"), "none", false],
    ["Active", candidate, "implementation", false],
    ["Integrating", singleton("publication-claimed"), "implementation", false],
  ] as const)("withholds a %s %j boundary while a %s task executes: %s", (state, boundary, openTask, expected) => {
    expect(withholdsSingletonBoundary({ state, boundary, openTask })).toBe(expected);
  });
});

describe("the session types the status reader admits", () => {
  it.each([
    ["prepublication", singleton("review-pending"), found("2.1"), "verify-work-unit", true],
    ["prepublication", singleton("publication-ready"), none, "verify-work-unit", true],
    ["prepublication", singleton("review-pending"), none, "prepare-work-unit", false],
    ["prepublication", candidate, none, "prepare-work-unit", true],
    ["prepublication", candidate, none, "verify-work-unit", false],
    ["execution", null, none, "verify-work-unit", true],
    ["execution", null, found("1.1"), "process-task-loop", true],
    ["execution", null, found("1.1"), "verify-work-unit", false],
    ["integration", singleton("publication-claimed"), none, "integrate-work-unit", true],
    ["integration", singleton("publication-claimed"), found("3.1"), "process-task-loop", true],
    ["planning", null, null, "planning", true],
    [null, null, null, null, true],
  ] as const)("admits %s with %j, cursor %j and %s: %s", (sessionType, boundary, taskCursor, workflow, expected) => {
    expect(admitsWorkflow({ sessionType, boundary, taskCursor, workflow, completedRecovery: false })).toBe(expected);
  });

  it("admits only the second workflow for a completed unit", () => {
    expect(admitsWorkflow({ sessionType: "integration", boundary: null, taskCursor: none, workflow: "integrate-work-unit",
      completedRecovery: true })).toBe(true);
    expect(admitsWorkflow({ sessionType: "integration", boundary: null, taskCursor: none, workflow: "verify-work-unit",
      completedRecovery: true })).toBe(false);
  });
});
