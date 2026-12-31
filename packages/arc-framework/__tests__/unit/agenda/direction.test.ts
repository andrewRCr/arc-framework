/** what a session's agenda shows of the project's order, which never stops a start */
import { describe, expect, it } from "vitest";
import { compileSessionInitAgenda } from "../../../src/commands/agenda/compile.js";
import { compileDirectionOrientation } from "../../../src/commands/agenda/direction.js";
import { orderOrientationSurfaces } from "../../../src/commands/agenda/orientation.js";
import { assertSessionInitAgenda, type AgendaSignals } from "../../../src/commands/agenda/schema.js";
import type { DirectionLine } from "../../../src/lib/direction/session.js";
import { resolveTaskListCursor } from "../../../src/lib/task-list/cursor.js";
import { createAgendaFixtureInput } from "../../helpers/agenda-fixtures.js";
import { makeMetaFixture } from "../../helpers/meta-fixture.js";
import { activeSessionInit, sessionInitFixture, worktreeSync, type SessionInitProbeOverrides } from "../../helpers/session-init-fixtures.js";

/** compile the agenda of a session on a design unit, in a checkout where nothing else stops an automatic start */
async function resume(direction?: SessionInitProbeOverrides["direction"], signals: AgendaSignals = { next: true }) {
  const envelope = await sessionInitFixture({
    active: async () => activeSessionInit({ resolution: "single", path: ".arc/active/meta-work.md", sessionType: "execution", taskListPath: ".arc/active/tasks-work.md" }),
    taskCursor: async () => resolveTaskListCursor("# Tasks\n\n## **Phase 1:** Work\n\n### `[ ]` **1.1 Implement behavior**\n"),
    worktree: async () => worktreeSync({ branch: "feat/work" }), ...direction === undefined ? {} : { direction } });
  const compiled = await compileSessionInitAgenda(createAgendaFixtureInput(envelope, { signals, read: { exists: async () => true, size: async () => 1000,
    read: async path => path.endsWith("SESSION-NOTES.md") ? "**Commit at Handoff:** aaaaaaa\n" : makeMetaFixture("work", { currentWorkflow: "process-task-loop" }),
    git: async () => "a".repeat(40) } }));
  if (!compiled.ok) throw new Error(compiled.refusal.remedy);
  assertSessionInitAgenda(compiled.agenda);
  return compiled.agenda;
}

const resumeWith = (line: DirectionLine) => resume(async () => ({ lines: [line], first: [] }));
const rendered = ({ steps }: Awaited<ReturnType<typeof resume>>) => steps.flatMap(step => step.type === "render" && step.surface === "direction" ? [step.text] : []);
const entry = { kind: "entry", document: "project", place: 9, entries: 33, title: "ARC says what the project is steering toward",
  reason: "So an order has a reason.", others: 0 } as const;
const failed = { kind: "failed", document: "project", condition: "The document is broken.", remedy: { text: "Run arc save, then retry." } } as const;
const unnamed = { kind: "unnamed", document: "project", unit: "docs-site-refresh" } as const;

describe("the entry that a session's design unit serves", () => {
  it.each([
    ["the entry with its reason", entry, "Direction · #9 of 33 · ARC says what the project is steering toward · So an order has a reason."],
    ["an entry that gives no reason", { ...entry, reason: null }, "Direction · #9 of 33 · ARC says what the project is steering toward"],
    ["one other entry that names the unit", { ...entry, others: 1 },
      "Direction · #9 of 33 · ARC says what the project is steering toward · So an order has a reason. · 1 other entry names it."],
    ["how many others name the unit", { ...entry, reason: null, others: 2 },
      "Direction · #9 of 33 · ARC says what the project is steering toward · 2 other entries name it."],
    ["that no entry names the unit", unnamed, "Direction · `docs-site-refresh` is in no entry of the project's order."],
    ["why the order cannot say, with the repair", failed, "Direction · The document is broken. Run arc save, then retry."],
  ] as const)("is one line that says %s", async (_name, line, text) => {
    expect(rendered(await resumeWith(line))).toEqual([text]);
  });

  it("stands after the locus and ahead of what the checkout needs", () => {
    const [direction] = compileDirectionOrientation({ ok: true, value: { lines: [entry], first: [] } });
    if (direction === undefined) throw new Error("Expected a surface");
    const beside = ["dirty", "worktree-diverged", "locus", "header"].map(id => ({ id, steps: [{ type: "render" as const, surface: id, text: id }] }));
    expect(orderOrientationSurfaces([direction, ...beside]).map(step => step.type === "render" && step.surface))
      .toEqual(["header", "locus", "direction", "worktree-diverged", "dirty"]);
  });

  it.each([["an entry", entry], ["no entry", unnamed], ["a failure", failed]] as const)("does not stop an automatic start with %s", async (_name, line) => {
    const agenda = await resumeWith(line);
    expect(rendered(agenda)).toHaveLength(1);
    expect(agenda.steps.at(-1)).toEqual({ type: "gate", kind: "proceed", autoProceed: true });
  });

  it("does not stop an automatic start when the order could not be asked, and says so", async () => {
    const { steps } = await resume(async () => { throw new Error("The store went away."); });
    expect(steps).toContainEqual({ type: "render", surface: "degraded-slot", text: "direction unavailable (runtime): The store went away." });
    expect(steps.at(-1)).toEqual({ type: "gate", kind: "proceed", autoProceed: true });
  });

  it("is nothing for an envelope without the slot, which compiles as one written before the order was", async () => {
    const agenda = await resume();
    expect(rendered(agenda)).toEqual([]);
    expect(agenda.steps.at(-1)).toEqual({ type: "gate", kind: "proceed", autoProceed: true });
  });
});

describe("the units that the order puts first", () => {
  const first = [{ unit: "docs-site-refresh", document: "personal" as const, place: 4, title: "The docs read well", reason: "New people start there." },
    { unit: "command-help", document: "project" as const, place: 7, title: "Tidy the command help", reason: null }];

  it("are a list under one heading, each with the entry it serves, in a session with nothing in hand", async () => {
    const compiled = await compileSessionInitAgenda(createAgendaFixtureInput(await sessionInitFixture({ direction: async () => ({ lines: [], first }) }), {
      read: { exists: async () => true, size: async () => 1000, read: async () => "", git: async () => "" } }));
    if (!compiled.ok) throw new Error(compiled.refusal.remedy);
    expect(compiled.agenda.steps).toContainEqual({ type: "render", surface: "direction-first", text: "**First in the order, not started:**\n"
      + "- `docs-site-refresh` · #4 in your direction · The docs read well · New people start there.\n- `command-help` · #7 · Tidy the command help" });
    expect(rendered(compiled.agenda)).toEqual([]);
  });

  it("stand ahead of the units in flight, and stop nothing", () => {
    const surfaces = compileDirectionOrientation({ ok: true, value: { lines: [failed], first } });
    expect(surfaces.map(({ id, informational }) => ({ id, informational }))).toEqual([{ id: "direction", informational: true }, { id: "direction-first", informational: true }]);
    const beside = ["housekeep", "in-flight-work-units", "reminder", "locus"].map(id => ({ id, steps: [{ type: "render" as const, surface: id, text: id }] }));
    expect(orderOrientationSurfaces([...surfaces, ...beside]).map(step => step.type === "render" && step.surface))
      .toEqual(["locus", "direction", "reminder", "direction-first", "in-flight-work-units", "housekeep"]);
  });
});
