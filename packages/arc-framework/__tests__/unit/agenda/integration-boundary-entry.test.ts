/** Integration authority gates work-unit entry without intercepting other entry rows. */
import { describe, expect, it } from "vitest";
import { compileSessionInitAgenda } from "../../../src/commands/agenda/compile.js";
import type { AgendaCompileInput } from "../../../src/commands/agenda/compile-input.js";
import { assertSessionInitAgenda } from "../../../src/commands/agenda/schema.js";
import { createAgendaFixtureInput, forRow, frameWithRow, workUnitRow } from "../../helpers/agenda-fixtures.js";
import { createRecoveryAgendaFixture } from "../../helpers/agenda-recovery-fixtures.js";
import { createSignalAgendaFixture } from "../../helpers/agenda-signal-fixtures.js";

const warning = "Integration boundary unavailable. Repair it before resuming the work unit.";

function rowWithWarning() {
  const row = workUnitRow();
  if (row.context === null) throw new Error("Expected fixture work-unit context");
  return { ...row, context: { ...row.context, integrationBoundaryWarning: warning } };
}

async function compile(input: AgendaCompileInput) {
  const result = await compileSessionInitAgenda(input);
  if (!result.ok) throw new Error(JSON.stringify(result.refusal));
  assertSessionInitAgenda(result.agenda);
  return result.agenda;
}

describe("integration-boundary warning at agenda entry", () => {
  it("stops ordinary work-unit entry with the boundary warning", async () => {
    const agenda = await compile(createAgendaFixtureInput(await forRow(rowWithWarning())));
    expect(agenda.orientation).toEqual({ shape: "none" });
    expect(agenda.steps).toEqual([
      { type: "render", surface: "locus", text: warning },
      { type: "gate", kind: "stop", autoProceed: false },
    ]);
  });

  it("keeps context-only reads and checkout orientation", async () => {
    const { input } = await createSignalAgendaFixture(undefined, {
      derivedLocusState: async () => frameWithRow(rowWithWarning()),
    });
    const agenda = await compile({ ...input, signals: { context: true } });
    expect(agenda.orientation).toEqual({ shape: "checkout" });
    const reads = agenda.steps.filter(step => step.type === "read");
    expect(reads.some(step => step.path.endsWith("AGENT-BRIEF.ARC.md"))).toBe(true);
    expect(reads.some(step => step.path.endsWith("DEV-RULES.ARC.md"))).toBe(true);
  });

  it("keeps the branch-gone recovery action for the resolved destination", async () => {
    const input = await createRecoveryAgendaFixture({
      kind: "resolved",
      remoteEvidence: "exact",
      candidate: { branch: "feat/recover", proposedAction: "switch" },
    }, false, { derivedLocusState: async () => frameWithRow(rowWithWarning()) });
    const agenda = await compile(input);
    expect(agenda.steps).toMatchObject([{
      type: "exec",
      id: "branch-gone:resolved",
      actions: [{ argv: ["git", "switch", "--", "feat/recover"] }],
    }]);
  });
});
