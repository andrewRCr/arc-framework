/** Structural contract for the current-WU checkpoint, reconcile, and merge spine. */

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { softWrappedPattern, softWrappedProse } from "../helpers/soft-wrapped-prose.js";

const ROOT = join(import.meta.dirname, "..", "..", "..", "..");
const WORKFLOWS = [
  join(
    ROOT,
    "packages",
    "arc-framework",
    "arc",
    "system",
    "workflows",
    "arc",
    "design-unit-lifecycle",
    "integrate-design-unit.md",
  ),
  join(ROOT, ".arc", "system", "workflows", "arc", "design-unit-lifecycle", "integrate-design-unit.md"),
];

describe("integration current-WU reconcile workflow", () => {
  it.each(WORKFLOWS)("handles a pending landing-link write before delivery closeout in %s", async (path) => {
    const workflow = await readFile(path, "utf8");
    const merge = workflow.indexOf("arc integrate merge {name} --checkpoint");
    const closeout = workflow.indexOf("arc delivery closeout -", merge);
    expect(merge).toBeGreaterThan(-1);
    expect(closeout).toBeGreaterThan(merge);

    const dispatch = workflow.slice(merge, closeout);
    const pending = dispatch.indexOf("not-written");
    expect(pending, "Handle the not-written landing-link result before delivery closeout").toBeGreaterThan(-1);
    const [recovery] = dispatch.slice(pending).split(/`[\w-]+ \/ [\w-]+`/u);
    expect(recovery).toContain("payload.landingLink.remedy.argv");
    expect(dispatch.slice(0, pending)).toMatch(/`written`\s+or\s+`not-applicable`/u);
    const resume = dispatch.slice(dispatch.indexOf("`merged-at-head`"));
    expect(resume).toMatch(/(?:verify|confirm)[\s\S]*landing[- ](?:commit )?link/iu);
    expect(resume).toMatch(/retained[^.]*checkpoint/iu);
    expect(resume).toMatch(/retained `written` or `not-applicable` merge result/u);
    expect(resume).toContain("same landing-link result check");
  });

  it.each(WORKFLOWS)("routes Candidate applicability through typed checkpoint results in %s", async (path) => {
    const content = await readFile(path, "utf8");
    const start = content.indexOf("### 10) Behind-base reconcile gate and merge");
    const end = content.indexOf("### 11) Post-merge worktree cleanup", start);
    const step = content.slice(start, end);

    expect(step).toContain("`candidate-applicability / rerun-checkpoint`");
    expect(step).toContain("`candidate-applicability / request-authority`");
    expect(step).toContain("payload.selectionOfferText");
    expect(step).toContain("payload.recommendedActionText");
    expect(step).toContain("payload.selectionPromptText");
    expect(step).toContain("payload.resolutionSelector");
    expect.soft(step).toContain("`selectedBy`");
    expect.soft(step).toContain("`choice`");
    expect.soft(step).toContain("`targetedEvidenceRef`");
    expect(step).toContain("arc candidate applicability resolve {name} -");
    expect(step).not.toContain("commit-selection");
    expect(step).toMatch(softWrappedPattern(/`exact-replay\s+\/\s+continue`\s+mean\s+the\s+selection\s+is\s+recorded;\s+restart\s+this\s+step/iu));
    expect(step).toMatch(softWrappedPattern(/machine-proved\s+`applicable`[\s\S]*no\s+attended\s+step/iu));
    expect(step).toMatch(softWrappedPattern(/explicit\s+`changed`[\s\S]*ordinary\s+scope\s+selection/iu));
  });

  it.each(WORKFLOWS)("rebinds stale terminal state through ordinary delivery reconciliation in %s", async (path) => {
    const content = await readFile(path, "utf8");
    const start = content.indexOf("### 10) Behind-base reconcile gate and merge");
    const end = content.indexOf("### 11) Post-merge worktree cleanup", start);
    const step = content.slice(start, end);

    expect(step).toContain("`terminal-rebind-required / reconcile-delivery-state`");
    expect(step).toContain("`remedy.argv`");
    expect(step).toContain("`remedy.stdin`");
    expect(step).toMatch(softWrappedProse("adds no new operation"));
    expect(step).toContain("`rebound / rerun-checkpoint`");
    expect(step).not.toMatch(softWrappedPattern(/terminal(?:(?!\r?\n[ \t]*(?:>[ \t]*)?\r?\n)[\s\S])*recovery\s+operation/iu));
  });

  it.each(WORKFLOWS)("resumes ordinary publication settlement for a newly recognized Candidate in %s", async (path) => {
    const content = await readFile(path, "utf8");
    const start = content.indexOf("### 10) Behind-base reconcile gate and merge");
    const end = content.indexOf("### 11) Post-merge worktree cleanup", start);
    const step = content.slice(start, end);

    expect(step).toContain("`candidate-publication-required / resume-pre-publication`");
    expect(step).toContain("payload.attestArgv");
    expect(step).toContain("payload.recommendedActionText");
    expect(step).toMatch(/ordinary\s+pre-publication/u);
    expect(step).toMatch(softWrappedPattern(/resume-pre-publication[\s\S]*`publication-pending`\s+or\s+`hosted-review-pending`\s+locus\s+keeps\s+publication/u));
    expect(step).toMatch(softWrappedPattern(/`blocked\s+\/\s+establish-new-root`\s+result\s+has\s+no\s+locus[\s\S]*`delta`,\s+then\s+stop/u));
    expect(step).toMatch(softWrappedPattern(/aside\s+from\s+both\s+the\s+index\s+and\s+the\s+working\s+tree[\s\S]*restart\s+this\s+step[\s\S]*completed\s+verification,\s+the\s+returned\s+`continuation\.argv`/u));
    expect(step).not.toContain("publication-boundary commit");
    expect(step).toMatch(softWrappedPattern(/staged\s+change\s+to\s+the\s+review\s+copy[\s\S]*even\s+when\s+`designExport`\s+is\s+absent,\s+and\s+commit\s+and\s+push\s+it\s+when\s+one\s+is\s+staged/iu));
    expect(step).toContain("arc publish {name} --json");
    expect(step).toMatch(softWrappedPattern(/already-open\s+Step\s+2\s+review[\s\S]*restart\s+this\s+step/iu));
  });

  it.each(WORKFLOWS)("checks the exact review copy before every merge checkpoint in %s", async (path) => {
    const workflow = await readFile(path, "utf8");
    const start = workflow.indexOf("### 10) Behind-base reconcile gate and merge");
    const entry = workflow.slice(start, workflow.indexOf("arc integrate checkpoint {name}", start)).replace(/\s+/gu, " ");
    expect(entry).toContain(".arc/specs/{name}/spec-{name}.md");
    expect(entry).toMatch(/every entry[^.]*index[^.]*PR head/iu);
    expect(entry).toMatch(/staged[^.]*`git restore --source=HEAD --staged --worktree --/iu);
    expect(entry).toMatch(/Step 7[^.]*Step 9/iu);
    expect(entry).toMatch(/headPublished: true[^.]*remedy\.argv/u);
    expect(entry).toMatch(/head-mismatch[^.]*original head/u);
    const resume = workflow.slice(0, workflow.indexOf("Resolve worktree/branch presence"));
    expect(resume).toMatch(/shipped[^.]*headAhead: true[^.]*Step 10[^.]*lookup/iu);

    const refresh = workflow.slice(workflow.indexOf("`candidate-publication-required / refresh-shipped-delivery`"));
    expect(refresh.split("`terminal-rebind-required / reconcile-delivery-state`")[0]).toMatch(
      /restart this\s+step/u,
    );
  });

  it.each(WORKFLOWS)("renews a shipped delivery boundary without a commit or private review replay in %s", async (path) => {
    const content = await readFile(path, "utf8");
    const start = content.indexOf("### 10) Behind-base reconcile gate and merge");
    const end = content.indexOf("### 11) Post-merge worktree cleanup", start);
    const step = content.slice(start, end);

    expect(step).toContain("`candidate-publication-required / refresh-shipped-delivery`");
    expect(step).not.toContain("commit-boundary");
    expect(step).not.toContain("refresh publication boundary");
    expect(step).toMatch(softWrappedPattern(/refresh-shipped-delivery[\s\S]*payload\.attestArgv[\s\S]*restart\s+this\s+step/iu));
    expect(step).toMatch(softWrappedPattern(/refresh-shipped-delivery[\s\S]*does\s+not\s+enter\s+private\s+pre-publication\s+review/iu));
    expect(step).toMatch(softWrappedPattern(/refresh-shipped-delivery[\s\S]*`blocked\s+\/\s+establish-new-root`\s+result\s+has\s+no\s+locus[\s\S]*intended\s+change\s+is\s+not\s+a\s+refresh\s+and\s+stops\s+for\s+direction/u));
  });

  it.each(WORKFLOWS)("orders typed procedures around the final integration interlock in %s", async (path) => {
    const content = await readFile(path, "utf8");
    const start = content.indexOf("### 10) Behind-base reconcile gate and merge");
    const end = content.indexOf("### 11) Post-merge worktree cleanup", start);
    const step = content.slice(start, end);
    const orderedSurfaces = [
      "arc design-unit reconcile {name} --apply --json",
      "arc integrate checkpoint {name}",
      "checkpoint's supplied `remedy.argv` unchanged",
      "payload.interlockSurface.machineEvidence.text",
      "`integration-interlock`:",
      "arc integrate merge {name} --checkpoint {payload.checkpointHandle}",
    ];

    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    let previous = -1;
    for (const surface of orderedSurfaces) {
      const current = step.indexOf(surface);
      expect(current, surface).toBeGreaterThan(previous);
      previous = current;
    }

    expect(step.match(softWrappedPattern(/`push-interlock`\s+release/gu))).toHaveLength(2);
    expect(step).not.toMatch(softWrappedPattern(/`commit-interlock`\s+release/u));
    const flatStep = step.replace(/\s+/gu, " ");
    const skippedClean = flatStep.indexOf("`skipped-clean / continue-reconcile` restarts this step without a push");
    const mergedOnly = flatStep.indexOf("`merged / run-quality-gates`");
    const exactChecks = flatStep.indexOf("arc check new-head --from <pre-merge head>", mergedOnly);
    const basePush = flatStep.indexOf("`push-interlock` release", exactChecks);
    const postMergeRerun = flatStep.indexOf("Restart this step", basePush);
    expect(skippedClean).toBeGreaterThan(-1);
    expect(mergedOnly).toBeGreaterThan(skippedClean);
    expect(exactChecks).toBeGreaterThan(mergedOnly);
    expect(basePush).toBeGreaterThan(exactChecks);
    expect(postMergeRerun).toBeGreaterThan(basePush);
    expect(flatStep.slice(mergedOnly, postMergeRerun)).not.toContain("review-applicability judgment");
    expect(flatStep.slice(mergedOnly, postMergeRerun)).not.toContain("arc review status");
    expect(step).toMatch(softWrappedPattern(/`pending`[\s\S]*requires\s+direction/u));

    expect(flatStep).toContain("No checkpoint approval carries across the overlapping base-merge arm");
    expect(flatStep).toContain("review carries across it only as the typed applicability result decides");
    for (const invariant of [
      "Advisory receipts are not merge authority.",
      "The integration interlock is the sole merge authority.",
    ]) {
      expect(step.split(invariant)).toHaveLength(2);
    }

    for (const retiredMechanic of [
      "arc base drift --json",
      "git merge --no-edit",
      "arc status {name} --json",
      "arc merge lock release -",
      "gh pr merge",
    ]) {
      expect(step).not.toContain(retiredMechanic);
    }
  });
});
