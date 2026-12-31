/** Each in-repo refusal names the concrete step that does its verb's job while state stays in the checkout. */
import { describe, expect, it } from "vitest";
import {
  adversarialRecordStep, cohortCloseStep, cohortRemoveStep, directionStep, entryEditStep, entryRemovalsStep, entryRemoveStep, errandQueueStep,
  handoffWriteStep, handoverStep, inboxListStep, projectionSaveStep, releaseCloseStep,
  resumeParkedStep, routeStep, taskMarkStep,
} from "../../../../src/lib/store/pre-flip-steps.js";

describe("pre-flip steps", () => {
  it.each([["close", "[x]"], ["defer", "[~]"]] as const)("task %s names the hand mark and its commit", (operation, mark) => {
    expect(taskMarkStep(operation)).toBe(`Mark the task ${mark} by hand in the task list and commit the mark, staged with`
      + " the task's own commit when that commit is still to come.");
  });

  it("release commit --close names the staged hand mark, then the commit without --close", () => {
    expect(releaseCloseStep()).toBe("Mark the task [x] by hand in the task list, stage the mark with this commit, and run"
      + " arc release commit again without --close.");
  });

  it("save names the commit for tracked files", () => {
    expect(projectionSaveStep()).toMatch(/commit edited tracked ARC files with git commit/u);
    expect(projectionSaveStep()).not.toContain("arc user save");
  });

  it("handoff write names the meta commit and the session notes it writes", () => {
    const step = handoffWriteStep();
    expect(step).toContain("Last Completed, Next Task, and Next Action and commit it");
    expect(step).toContain("SESSION-NOTES.md in the design unit's personal workspace");
    expect(step).toContain("Commit at Handoff");
    expect(step).not.toContain("arc user save");
    expect(step).not.toMatch(/existing|workflow/u);
  });

  it.each([
    { list: "personal", target: undefined, step: /^Read the personal inbox, INBOX\.USER\.md in your personal workspace\.$/u },
    { list: "personal", target: "example",
      step: /^Read the personal inbox, INBOX\.USER\.md in your personal workspace, for the captures whose WU_Target names example\.$/u },
    { list: "project", target: undefined, step: /^Read the project inbox, \.arc\/backlog\/INBOX\.PROJECT\.md\.$/u },
    { list: "example", target: undefined,
      step: /^Read the personal inbox, INBOX\.USER\.md in your personal workspace, for the captures whose WU_Target names example; .*Inbound Buffer — Pending Integration/u },
  ])("inbox $list (target $target) names the file that lists it", ({ list, target, step }) => {
    expect(inboxListStep(list, target)).toMatch(step);
  });

  it("direction names the view that still lists the work", () => {
    expect(directionStep()).toMatch(/no document for the project's order.*arc status --project/u);
  });

  it("route names each hand-written destination", () => {
    const step = routeStep();
    expect(step).toContain("INBOX.USER.md in your personal workspace with a WU_Target line");
    expect(step).toContain("_Shapes:_");
    expect(step).toContain("Inbound Buffer — Pending Integration");
    expect(step).toContain(".arc/backlog/INBOX.PROJECT.md");
    expect(step).not.toMatch(/route-discovered-work|Binding/u);
  });

  it("entry edit names each file an entry is edited in", () => {
    expect(entryEditStep()).toMatch(/by hand.*INBOX\.USER\.md in your personal workspace, \.arc\/backlog\/INBOX\.PROJECT\.md, .*Inbound Buffer — Pending Integration/u);
  });

  it("entry remove names each file an entry is deleted from", () => {
    expect(entryRemoveStep()).toMatch(/^Delete the entry by hand.*INBOX\.USER\.md in your personal workspace, \.arc\/backlog\/INBOX\.PROJECT\.md, .*Inbound Buffer — Pending Integration/u);
  });

  it("entry removals names the file whose Git history still holds the text", () => {
    expect(entryRemovalsStep()).toMatch(/git log -p -- \.arc\/backlog\/INBOX\.PROJECT\.md\..*no reason for a removal/u);
  });

  it("errand queue names its read separately from its write", () => {
    expect(errandQueueStep("read")).toMatch(/Queued entries are the marked entries in the Errand section of INBOX\.USER\.md.*arc errand next/u);
    expect(errandQueueStep("set")).toBe("Edit the queue marks and order in the Errand section of INBOX.USER.md.");
  });

  it("cohort close and remove name the tracked file's archive sweep and deletion", () => {
    expect(cohortCloseStep()).toMatch(/arc archive archives its final member.*tracked cohort-<name>\.md.*closeout sidecar.*commit/u);
    expect(cohortRemoveStep()).toBe("Delete the empty cohort's tracked cohort-<name>.md and commit the deletion.");
  });

  it.each([
    { activity: "draft-readiness", place: "Append this approved pass by hand to ADVERSARIAL-PASSES.md in design unit `example`'s personal workspace" },
    { activity: "task-generation", place: "Append this approved pass by hand to ADVERSARIAL-PASSES.md in design unit `example`'s personal workspace" },
    { activity: "verification", place: "Keep this approved pass by hand with design unit `example`'s criteria report" },
    { activity: "criteria", place: "Keep this approved pass by hand with design unit `example`'s criteria report" },
  ] as const)("adversarial record names the $activity record's place and the entry it holds", ({ activity, place }) => {
    const step = adversarialRecordStep(activity, "example");
    expect(step.startsWith(place)).toBe(true);
    expect(step).toContain("each finding with its account and action, the conditional decision, the response-performance"
      + " check, and the consumption fact");
  });

  it("names the in-repo steps for resume and handover", () => {
    expect(resumeParkedStep("example")).toBe("Resume the parked design unit with arc resume example, which restores its"
      + " preserved branch.");
    expect(handoverStep()).toBe("Edit Owner in the design unit's meta and commit the edit.");
  });
});
