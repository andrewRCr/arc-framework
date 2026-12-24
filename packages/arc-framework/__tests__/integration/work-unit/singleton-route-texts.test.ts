/** Shipped lifecycle texts send a design unit with no private delivery plan to the workflow its recorded state selects. */

import { readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { routeWorkUnit } from "../../../src/lib/load-set/workflow-route.js";
import { softWrappedProse } from "../../helpers/soft-wrapped-prose.js";

const ARC = resolve(import.meta.dirname, "../../../arc");
const LOOP = "system/workflows/arc/process-task-loop.template.md";
const LIFECYCLE = "system/workflows/arc/design-unit-lifecycle";
const HANDOFF = "system/workflows/arc/session-lifecycle/session-handoff.template.md";
const OPERATIONS = "reference/strategies/arc/strategy-session-operations.md";

const read = (path: string): Promise<string> => readFile(resolve(ARC, path), "utf8");

function section(document: string, heading: string): string {
  const body = document.split(`\n${heading}\n`)[1];
  expect(body, heading).toBeDefined();
  const level = /^#+/u.exec(heading)?.[0].length ?? 0;
  return body?.split(new RegExp(`\\n#{1,${String(level)}} `, "u"))[0] ?? "";
}

describe("singleton lifecycle routes in the shipped texts", () => {
  it("shows the review terms with the last implementation report and adds no stop for them", async () => {
    const loop = await read(LOOP);
    const report = loop.slice(loop.indexOf("- **Third**: **REPORT**"), loop.indexOf("- **Fourth**:"));
    expect(report).toMatch(softWrappedProse("only the verification task open"));
    expect(report).toMatch(/batch's[\s\S]*\(#review-terms\)/u);

    const terms = section(loop, "## Review Terms");
    for (const term of ["`review.standard_sources`", "criteria read", "`incremental`", "`full-final`", "fresh read",
      "`review.standard_max_passes`"]) expect(terms).toContain(term);
    expect(terms).toMatch(softWrappedProse("They add no question"));
    expect(terms).not.toMatch(/\[!IMPORTANT\]|interlock/u);
  });

  it("leads the task loop to the publication ask and leaves Candidate preparation to a private delivery plan", async () => {
    const [singleton, privatePlan] = section(await read(LOOP), "## Next Step").split("**With a private delivery plan:**");
    expect(singleton).toMatch(softWrappedProse("through the publication ask"));
    expect(singleton).toContain("integrate-design-unit.md");
    expect(singleton).not.toMatch(/Candidate|prepare-design-unit/u);
    expect(privatePlan).toContain("prepare-design-unit.md");
  });

  it.each(["review-pending", "publication-ready", "publication-claimed"] as const)(
    "documents the workflow the route selects at %s", async (locus) => {
      const row = (await read(OPERATIONS)).split("\n").find((line) => line.startsWith(`| \`${locus}\``)) ?? "";
      const { document } = routeWorkUnit({ sessionType: locus === "publication-claimed" ? "integration" : "prepublication",
        boundary: { schemaVersion: 3, locus }, taskCursor: { status: "no-open-task" }, openTask: "none", landed: false,
        completed: false, candidateRenewalRequired: false, deliveryCorrection: "none", planningStage: null });
      expect(row).toContain(`\`${basename(document ?? "", ".md")}\``);
    });

  it("resumes a reopen at the reads or at its task, and asks for publication again", async () => {
    const resume = section(await read(`${LIFECYCLE}/reopen-design-unit.md`), "### 3) Resume execution or the reads");
    const [task, reads, privatePlan] = resume.split(/\n(?=\*\*With)/u).slice(1);
    expect(task).toMatch(/process-task-loop\.md[\s\S]*verify-design-unit\.md/u);
    expect(reads).toContain("arc review pre-publication {name} --json");
    expect(reads).toMatch(softWrappedProse("Publication is asked again"));
    expect(`${task ?? ""}${reads ?? ""}`).not.toMatch(/Candidate|prepare-/u);
    expect(privatePlan).toContain("prepare-design-unit.md");
  });

  it("settles a partial scope's deferral before the ordinary route", async () => {
    const choices = section(await read(`${LIFECYCLE}/deactivate-design-unit.md`), "## Case B — some task work executed, not merged");
    const partial = choices.split(/\n(?=- \*\*)/u).find((block) => block.startsWith("- **Integrate the partial scope")) ?? "";
    expect(partial).toMatch(/arc task defer <id>[\s\S]*process-task-loop\.md[\s\S]*integrate-design-unit\.md/u);
  });

  it("asks for Completion Notes only where the landing differs from its plan", async () => {
    const archive = await read(`${LIFECYCLE}/archive-design-unit.md`);
    const owed = archive.split("**Completion Notes are owed**")[1]?.split("\n\n")[0] ?? "";
    expect(owed).toMatch(/superseded, deferred[\s\S]*deviation[\s\S]*after publication[\s\S]*the\s+section stays absent/u);
    expect(owed).toMatch(softWrappedProse("private delivery plan always owes them"));
  });

  it.each([LOOP, HANDOFF, OPERATIONS, "reference/QUICK-REFERENCE.template.md", `${LIFECYCLE}/reopen-design-unit.md`,
    `${LIFECYCLE}/archive-design-unit.md`, "reference/templates/arc/design-unit/template-tasks.md"])(
    "names attestation in %s only for a private delivery plan", async (path) => {
      for (const paragraph of (await read(path)).split(/\n\s*\n/u)) {
        if (/\barc attest\b/u.test(paragraph)) expect(paragraph.replace(/\s+/gu, " ")).toContain("private delivery plan");
      }
    });
});
