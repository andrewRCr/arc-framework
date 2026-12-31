/** Capture choices preserve the selected backend's adoption operand. */
import { describe, expect, it } from "vitest";
import { compileSessionInitAgenda } from "../../../src/commands/agenda/compile.js";
import { assertSessionInitAgenda } from "../../../src/commands/agenda/schema.js";
import type { AgendaCompileInput } from "../../../src/commands/agenda/compile-input.js";
import { routeEntry } from "../../../src/lib/inbox/route.js";
import { ArchiveQuarterSchema } from "../../../src/lib/kernel/index.js";
import { moveRequest, saveLateEdit } from "../../helpers/inbox-route.js";
import { success } from "../../helpers/store/suite-tools.js";
import { prepareErrandAdoption } from "../../../src/lib/inbox/errand-adoption.js";
import { createSignalAgendaFixture } from "../../helpers/agenda-signal-fixtures.js";
import { entry } from "../../helpers/inbox-harness.js";

async function compile(input: AgendaCompileInput) {
  const result = await compileSessionInitAgenda(input);
  if (!result.ok) throw new Error(JSON.stringify(result.refusal));
  assertSessionInitAgenda(result.agenda);
  return result.agenda;
}

describe("store-backed Errand captures", () => {
  it.each([false, true])("offers each personal Errand with a distinct qualified ID with isolate=%s", async isolate => {
    const content = "## Errand\n\n" + [entry("11111111", "Same title", "- _Hold:_ `true`"),
      entry("22222222", "Same title", "- _Remind:_ `true`"), entry("33333333", "Unflagged")].join("\n\n")
      + "\n\n## Work Unit\n\n" + entry("44444444", "Work", "- _Hold:_ `true`");
    const { input } = await createSignalAgendaFixture(content);
    input.signals = { errand: true, ...(isolate ? { isolate: true as const } : {}) };
    const agenda = await compile(input);
    const offer = agenda.steps.at(-1);
    if (offer?.type !== "offer") throw new Error("Expected capture picker");
    expect(offer.choices).toEqual([
      { kind: "signal", label: "Same title (personal:11111111)", signal: "errand", value: "personal:11111111",
        recompile: ["arc", "agenda", "session-init", "--json", "--errand", "personal:11111111", ...(isolate ? ["--isolate"] : []),
          "--expected-version", expect.stringMatching(/^v1:[0-9a-f]{16}$/u)] },
      { kind: "signal", label: "Same title (personal:22222222)", signal: "errand", value: "personal:22222222",
        recompile: ["arc", "agenda", "session-init", "--json", "--errand", "personal:22222222", ...(isolate ? ["--isolate"] : []),
          "--expected-version", expect.stringMatching(/^v1:[0-9a-f]{16}$/u)] },
      { kind: "signal", label: "Unflagged (personal:33333333)", signal: "errand", value: "personal:33333333",
        recompile: ["arc", "agenda", "session-init", "--json", "--errand", "personal:33333333", ...(isolate ? ["--isolate"] : []),
          "--expected-version", expect.stringMatching(/^v1:[0-9a-f]{16}$/u)] },
      { kind: "signal", label: "Pick from the project inbox", signal: "errand", value: true,
        recompile: ["arc", "agenda", "session-init", "--json", "--errand", ...(isolate ? ["--isolate"] : []), "--project-inbox"] },
      { kind: "elicit", label: "Describe a new concern", signal: "errand",
        recompile: ["arc", "agenda", "session-init", "--json", ...(isolate ? ["--isolate"] : [])] },
      { kind: "signal", label: "Continue without an Errand", signal: "errand", value: null, decline: true,
        recompile: ["arc", "agenda", "session-init", "--json", "--answered", "errand:pick=decline"] },
    ]);
    input.signals = { errand: true, projectInbox: true, ...(isolate ? { isolate: true } : {}) };
    expect((await compile(input)).steps.at(-1)).toEqual({ type: "fragment", target: { kind: "workflow",
      path: ".arc/system/workflows/arc/supplemental/choose-errands.md" }, args: { isolate } });
  });

  it("leaves out a late edit while its destination accepts entries and offers it when that unit ends", async () => {
    const id = "11111111", key = `personal:${id}`;
    const { input, inbox } = await createSignalAgendaFixture("## Errand\n\n" + entry(id, "Original"));
    delete input.envelope.inboxState;
    input.signals = { errand: true };
    const { store } = inbox.context;
    const unit = await inbox.workUnit();
    const saved = success(await store.read({ reference: inbox.fixture.reference("personal/inbox") }));
    expect(await routeEntry(await moveRequest(inbox.context, "personal", id, unit.reference.owner.name), inbox.context))
      .toMatchObject({ state: "routed" });
    await saveLateEdit(store, saved, text => text.replace("Original", "Late edit"));

    const offer = async () => (await compile(input)).steps.at(-1);
    expect(await offer()).toMatchObject({ type: "offer", choices: expect.not.arrayContaining([expect.objectContaining({ value: key })]) });
    success(await store.write({ action: "put", reference: unit.reference, content: unit.content.replace("`Active`", "`Shipped`"),
      expected: unit.version, placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") },
      provenance: { verb: "archive", lifecycleAction: "archive" } }));
    expect(await offer()).toMatchObject({ type: "offer", choices: expect.arrayContaining([expect.objectContaining({
      label: `Late edit (${key})`, value: key,
    })]) });
  });

  it.each(["personal", "project"] as const)("hands an explicit %s ID to the real adoption planner", async list => {
    const { input, inbox } = await createSignalAgendaFixture();
    await inbox.inbox(list, entry("12345678", "Selected concern"));
    const seed = `${list}:12345678`;
    input.signals = { errand: seed, isolate: true };
    const agenda = await compile(input);
    const step = agenda.steps.at(-1);
    if (step?.type !== "fragment") throw new Error("Expected launch fragment");
    expect(step.args).toEqual({ mode: "launch", seed, fromInbox: seed, isolate: true });
    const from = step.args.fromInbox;
    if (typeof from !== "string") throw new Error("Expected adoption operand");
    expect(await prepareErrandAdoption({ slug: "selected", from }, inbox.context))
      .toMatchObject({ status: "ok", result: { origin: { title: seed }, writes: expect.any(Array) } });
  });

  it("keeps a disappeared selection as a reference and permits retry after repair", async () => {
    const { input, inbox } = await createSignalAgendaFixture();
    input.signals = { errand: "personal:12345678" };
    const step = (await compile(input)).steps.at(-1);
    if (step?.type !== "fragment") throw new Error("Expected launch fragment");
    expect(step.args.fromInbox).toBe("personal:12345678");
    const from = step.args.fromInbox;
    if (typeof from !== "string") throw new Error("Expected adoption operand");
    expect(await prepareErrandAdoption({ slug: "selected", from }, inbox.context))
      .toMatchObject({ status: "refused", refusal: { code: "entry-gone" } });
    await inbox.inbox("personal", entry("12345678", "Restored concern"));
    expect(await prepareErrandAdoption({ slug: "selected", from }, inbox.context))
      .toMatchObject({ status: "ok", result: { origin: { title: from } } });
  });

  it("treats a flagged title as a new concern after the flip", async () => {
    const { input, inbox } = await createSignalAgendaFixture("## Errand\n\n" + entry("12345678", "Captured concern", "- _Hold:_ `true`"));
    input.signals = { errand: "Captured concern" };
    const step = (await compile(input)).steps.at(-1);
    if (step?.type !== "fragment") throw new Error("Expected launch fragment");
    expect(step.args).toEqual({ mode: "launch", seed: "Captured concern", isolate: false });
    const from = step.args.fromInbox;
    if (from !== undefined && typeof from !== "string") throw new Error("Unexpected adoption operand");
    expect(await prepareErrandAdoption({ slug: "new-concern", from, intent: "Captured concern" }, inbox.context))
      .toMatchObject({ status: "ok", result: { origin: null } });
  });

});
