import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { softWrappedProse } from "../helpers/soft-wrapped-prose.js";
import { codeReviewSection } from "../helpers/code-review-section.js";

const root = resolve(import.meta.dirname, "../../../..");
const packageArc = resolve(root, "packages/arc-framework/arc");
const projectArc = resolve(root, ".arc");

const integrateWorkflow = "system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md";
const prepareWorkflow = "system/workflows/arc/design-unit-lifecycle/prepare-design-unit.md";
const errandWorkflow = "system/workflows/arc/supplemental/run-errand.md";
const workflows = [integrateWorkflow, errandWorkflow];

async function sharedReviewSection(workflow: string, heading: string): Promise<string> {
  const fragment = heading.toLowerCase().replaceAll(" ", "-");
  const path = "system/methods/code-review.md";
  const [packaged, project] = await Promise.all([
    readFile(resolve(packageArc, path), "utf8"),
    readFile(resolve(projectArc, path), "utf8"),
  ]);
  expect(project).toBe(packaged);
  return codeReviewSection(workflow, fragment, packaged);
}

describe("lifecycle review driver", () => {
  it.each(workflows)("projects the same typed driver through %s", async (path) => {
    const [packaged, project] = await Promise.all([
      readFile(resolve(packageArc, path), "utf8"),
      readFile(resolve(projectArc, path), "utf8"),
    ]);
    expect(project).toBe(packaged);
    expect(packaged).toContain("arc review resolve -");
    if (path !== errandWorkflow) expect(packaged).toContain("arc review hosted request -");
    const hosted = await sharedReviewSection(packaged, "Hosted await and settlement");
    expect(hosted).toContain("arc review hosted await -");
    expect(hosted).toContain("arc review hosted settle -");
    if (path === integrateWorkflow) {
      expect(packaged).toContain("arc review changeset resolve -");
    } else {
      expect(packaged).not.toContain("arc review changeset resolve -");
      expect(packaged).toContain("An Errand is always read whole, never in chunks");
      expect(packaged).toMatch(softWrappedProse("say what a moved head owes. Never judge that yourself"));
      expect(packaged).not.toContain("assess-evidence-applicability");
    }
    if (path !== errandWorkflow) {
      expect(packaged).toContain("review applicability");
      expect(packaged).toContain("assess-evidence-applicability");
      expect(packaged).toContain("judgmentRequired: true");
      expect(packaged).toContain("supplemental | fresh");
    }
    expect(packaged).not.toContain("agent-selected supplemental review");
    expect(hosted).toContain("`reply-and-resolve`");
    expect(hosted).toContain("A `not-applicable` finding appears in neither phase");
    expect(hosted).toContain("originating `target`");
    expect(hosted).toContain("changed `fixTarget`");
    if (path !== errandWorkflow) {
      const convergence = await sharedReviewSection(packaged, "Convergence");
      expect(convergence).toContain("Fix and delta");
      expect(convergence).toContain("checks run locally");
    }
    expect(packaged).not.toContain("`Coverage`");
    expect(hosted).toContain("no hosted settle, reply, resolution, or compensating summary");
    expect(packaged).not.toContain("project review coordinator");
    expect(packaged).not.toContain("coordinate-pr-review");
  });

  it("combines WU convergence, exact-head status, and checkpointed merge disclosure", async () => {
    const [workflow, preparation] = await Promise.all([
      readFile(resolve(packageArc, integrateWorkflow), "utf8"),
      readFile(resolve(packageArc, prepareWorkflow), "utf8"),
    ]);
    expect(workflow).toContain("arc review change-request resolve --head-ref");
    expect(workflow).toContain("arc review status --target '{targetRef}'");
    expect(workflow.indexOf("arc review status --target '{targetRef}'"))
      .toBeLessThan(workflow.indexOf("arc review hosted request -"));
    expect(workflow).toMatch(softWrappedProse("checkpoint now owns Candidate applicability, ordinary publication settlement"));
    expect(workflow).toMatch(/delivery\s+rebind, review status, and final readiness/u);
    expect(workflow).toContain("arc merge lock resolve -");
    expect(workflow).toContain("arc integrate checkpoint {name}");
    expect(workflow).toContain("arc integrate merge {name} --checkpoint {payload.checkpointHandle}");
    expect(workflow).toContain("Approve (or redirect)?");
    expect(workflow).toMatch(softWrappedProse("not an instruction to invoke merge this turn while those checks are pending"));
    expect(await sharedReviewSection(preparation, "Local operation")).toMatch(/runtime-owned bindings/i);
    expect(workflow).toContain("no-action record-only");
    expect(workflow).not.toContain("`Coverage`");
    expect(workflow).not.toContain("arc review readiness -");
    expect(workflow).not.toContain("arc merge lock release -");
    expect(workflow).not.toContain("arc merge lock hold -");
  });

  it("resumes the carried WU reservation through public review status", async () => {
    const workflow = await readFile(resolve(packageArc, integrateWorkflow), "utf8");

    expect(workflow).toContain("integrationBoundary.nextAction.command");
    expect(workflow).toContain("`resolve-delivery-status`");
    expect(workflow).toMatch(softWrappedProse("selects the first outstanding retained member"));
  });

  it("keeps attention suppression with the owner of each judgment", async () => {
    const [workUnit, errand] = await Promise.all([
      readFile(resolve(packageArc, prepareWorkflow), "utf8"),
      readFile(resolve(packageArc, errandWorkflow), "utf8"),
    ]);
    const chunkGate = await sharedReviewSection(workUnit, "Chunk gate");
    for (const pair of [
      "disabled / none",
      "below-threshold / continue-review",
      "scope-selected / continue-review",
      "evidence-unavailable / continue-review",
      "consider-chunks / select-review-scope",
      "delivery-bound / continue-review",
    ]) {
      expect(chunkGate).toContain(pair);
      expect(errand).not.toContain(pair);
    }
    expect(chunkGate).toMatch(softWrappedProse("semantically unchanged"));
    expect(chunkGate).toMatch(softWrappedProse("render `recommendedActionText` verbatim"));
    expect(chunkGate).toContain("uses the bound plan without also offering chunks");
    expect(errand).toContain("An Errand is always read whole, never in chunks");
    // a scope bound to the unopened target is stale once the opening adds the pull request's number
    expect(errand).not.toContain("scopeSelection");
  });

  it("shares an overridable change-focused policy with binding title constraints", async () => {
    const errand = await readFile(resolve(packageArc, errandWorkflow), "utf8");
    expect(errand).toContain("    - pull-request-format");
    const path = "system/methods/pull-request-format.md";
    const [packaged, project] = await Promise.all([
      readFile(resolve(packageArc, path), "utf8"),
      readFile(resolve(projectArc, path), "utf8"),
    ]);
    expect(project).toBe(packaged);
    const contract = packaged.slice(packaged.indexOf("> - **Contract:**"), packaged.indexOf("## pull-request-format.override"));
    expect(contract).toContain("squash");
    expect(contract).toContain("valid commit subject");
    expect(contract).toContain("multi-member delivery");
    for (const type of ["feat", "fix", "chore", "docs", "refactor", "test", "perf", "revert"]) {
      expect(contract).toContain(`\`${type}\``);
    }
    const headings = ["## Summary", "## Changes", "## Notes for Reviewers", "## Test Plan", "## Out of Scope"];
    const block = packaged.match(/```markdown\n([\s\S]*?)```/u)?.[1] ?? "";
    expect(block.match(/^## .+$/gmu)).toEqual(headings);
    expect(block.match(/Omit/gu)).toHaveLength(4);
    expect(packaged).toMatch(softWrappedProse("A credible alternative existed and the rationale is not visible in the diff"));
    expect(packaged).toMatch(softWrappedProse("Errands list every qualifying decision"));
    expect(packaged).toContain("commit-pinned permalink");
    expect(packaged).toContain("spec-{name}-prd.md");
    expect(packaged).toContain("spec-{name}-rfc.md");
    expect(packaged).toContain("inherited defaults");
    expect(packaged).toContain("undisclosed vulnerability");
    expect(packaged).toContain("No process, provenance, or review metadata");
    expect(packaged).toMatch(softWrappedProse("Do not supply a design reference"));
  });
});
