/** Compile session entry decisions into an asserted agenda or an actionable refusal. */

import { compileColdStart } from "./cold-start.js";
import { compileOrient } from "./orient.js";
import { compileStartSignal } from "./signal-start.js";
import { compileCurrentHusk } from "./husk.js";
import { compileTransientResume } from "./transient.js";
import { createSessionInitAgenda } from "./document.js";
import { compileHousekeepSignal, compileContextSignal } from "./signal-checkout.js";
import { compilePlanSignal } from "./signal-plan.js";
import { compileErrandSignal } from "./signal-errand.js";
import { compileBranchGone } from "./recovery.js";
import { compileWorkUnitResume } from "./resume.js";
import { resolveAgendaRow } from "./row.js";
import type { AgendaCompileInput } from "./compile-input.js";
import type { AgendaRefusal } from "./parse.js";
import { type AgendaStep, type SessionInitAgenda } from "./schema.js";
import { renderDegradedSlot, renderLocus, renderUnknownCheckout } from "./render.js";

/** A compiled agenda or an actionable input refusal. */
export type AgendaCompileResult = { ok: true; agenda: SessionInitAgenda } | { ok: false; refusal: AgendaRefusal };

/** Compile the next session boundary from the current probe and recorded decisions. */
export async function compileSessionInitAgenda(input: AgendaCompileInput): Promise<AgendaCompileResult> {
  const row = resolveAgendaRow(input.envelope, input.signals);
  switch (row) {
    case "stop": return { ok: true, agenda: compileStop(input) };
    case "branch-gone": return { ok: true, agenda: await compileBranchGone(input) };
    case "context": return { ok: true, agenda: await compileContextSignal(input) };
    case "housekeep": return { ok: true, agenda: await compileHousekeepSignal(input) };
    case "plan": return { ok: true, agenda: await compilePlanSignal(input) };
    case "errand": return compileErrandEntry(input);
    case "cold-start": return { ok: true, agenda: await compileColdStart(input) };
    case "orient": return { ok: true, agenda: await compileOrient(input) };
    case "current-husk": return { ok: true, agenda: await compileCurrentHusk(input) };
    case "transient": return { ok: true, agenda: await compileTransientResume(input) };
    case "work-unit": {
      const locus = input.envelope.derivedLocusState;
      const entering = locus.ok ? locus.value.entering : null;
      const warning = entering?.kind === "selected" ? entering.row.context?.integrationBoundaryWarning : undefined;
      if (warning !== undefined) {
        return { ok: true, agenda: compileStop(input, { type: "render", surface: "locus", text: warning }) };
      }
      return { ok: true, agenda: await compileWorkUnitResume(input) };
    }
    case "start": return compileStartEntry(input);
    default: {
      const unreachable: never = row;
      throw new Error(`Unexpected session entry row: ${String(unreachable)}`);
    }
  }
}

async function compileErrandEntry(input: AgendaCompileInput): Promise<AgendaCompileResult> {
  if (input.entry.store?.capabilities.stateOffBranch !== true) {
    if (input.signals.expectedVersion !== undefined) return { ok: false, refusal: {
      code: "invalid-input", flags: ["--expected-version"], row: "errand",
      remedy: "Entry versions are available in a store-backed inbox. Use --errand with the capture title for an inbox kept in the checkout.",
    } };
    if (input.signals.projectInbox) return { ok: false, refusal: { code: "invalid-input", flags: ["--project-inbox"],
      row: "errand", remedy: "The project inbox requires a store-backed inbox. Use bare --errand to pick from your captures." } };
  }
  return { ok: true, agenda: await compileErrandSignal(input) };
}

async function compileStartEntry(input: AgendaCompileInput): Promise<AgendaCompileResult> {
  const start = await compileStartSignal(input);
  if (start.ok) return start;
  const signals = { ...input.signals };
  delete signals.start;
  const fallback = await compileSessionInitAgenda({ ...input, signals });
  if (!fallback.ok) return fallback;
  const steps: AgendaStep[] = [start.note, ...fallback.agenda.steps.map((step): AgendaStep =>
    step.type === "gate" && step.kind === "proceed" ? { ...step, autoProceed: false } : step)];
  return { ok: true, agenda: createSessionInitAgenda(input, fallback.agenda.orientation, steps) };
}

function compileStop(input: AgendaCompileInput, locus = renderLocus(input.envelope, true)): SessionInitAgenda {
  const { envelope } = input;
  const steps: AgendaStep[] = [];
  if (locus !== null) steps.push(locus);
  const degradedHusk = renderDegradedSlot("currentHusk", envelope.currentHusk);
  if (degradedHusk !== null) steps.push(degradedHusk);
  const unknownCheckout = renderUnknownCheckout(envelope.worktree);
  if (unknownCheckout !== null) steps.push(unknownCheckout);
  steps.push({ type: "gate", kind: "stop", autoProceed: false });
  return createSessionInitAgenda(input, { shape: "none" }, steps);
}
