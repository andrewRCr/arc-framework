/** Errand entry compiles personal captures and queued work without opening a checkout. */
import { describe, expect, it } from "vitest";
import { compileSessionInitAgenda } from "../../../src/commands/agenda/compile.js";
import { assertSessionInitAgenda } from "../../../src/commands/agenda/schema.js";
import type { AgendaCompileInput } from "../../../src/commands/agenda/compile-input.js";
import { describeStorePull } from "../../../src/lib/session-init/store-user-pull.js";
import { personal, setQueue } from "../../helpers/inbox-queue.js";
import { dirtyState } from "../../helpers/session-init-fixtures.js";
import { entry } from "../../helpers/inbox-harness.js";
import { MALFORMED_ENTRY_REMEDY } from "../../../src/lib/store/kinds/entry-list.js";
import { createSignalAgendaFixture } from "../../helpers/agenda-signal-fixtures.js";
import { wholeEntryGrant } from "../../fixtures/autonomy-grant.js";
import { put } from "../../helpers/store/shared-errand.js";
import { resolveQueueExecutionOffer } from "../../../src/lib/inbox/offer.js";
import { SlugSchema } from "../../../src/lib/kernel/index.js";
import { entryGrantReference, writeEntryGrant } from "../../../src/lib/store/kinds/autonomy/index.js";

async function compile(input: AgendaCompileInput) {
  const result = await compileSessionInitAgenda(input);
  expect(result.ok, JSON.stringify(result)).toBe(true);
  if (!result.ok) throw new Error(JSON.stringify(result.refusal));
  assertSessionInitAgenda(result.agenda);
  return result.agenda;
}

describe("Errand signal entry", () => {
  it.each([false, true])("keeps checkout attention on an empty or refused queue: refused=%s", async refused => {
    const { input, inbox } = await createSignalAgendaFixture(undefined, {
      dirty: async () => dirtyState({ state: "dirty", fileCount: 3 }),
    });
    if (refused) inbox.fixture.store.list = async () => { throw new Error("Queue read denied"); };
    input.signals = { errand: true, next: true };
    const agenda = await compile(input);
    const surfaces = agenda.steps.filter(step => step.type === "render" || step.type === "note");
    expect(surfaces).toEqual(expect.arrayContaining([
      expect.objectContaining({ surface: "header" }), expect.objectContaining({ surface: "dirty" }),
    ]));
    expect(surfaces.findIndex(step => step.surface === "errand-next"))
      .toBeLessThan(surfaces.findIndex(step => step.surface === "header"));
    expect(agenda.steps.at(-1)).toEqual({ type: "gate", kind: "stop", autoProceed: false });
  });

  it("retains operational notes sync attention as checkout context", async () => {
    const pull = describeStorePull({ status: "pulled", advisories: [{ condition: "A move remains unfinished.",
      remedy: { text: "Finish the move.", argv: ["arc", "store", "migrate"] } }] });
    const { input } = await createSignalAgendaFixture(undefined, { user: async () => pull }, true);
    input.signals = { errand: "Concern" };
    const agenda = await compile(input);
    expect(agenda.steps).toEqual(expect.arrayContaining([{ type: "note", surface: "store-sync",
      text: expect.stringContaining("Finish the move.") }]));
  });

  it.each(["captured concern", "Captured concern "])("does not adopt a non-exact seed %j", async seed => {
    const { input } = await createSignalAgendaFixture("## Errand\n\n" + entry("11111111", "Captured concern", "- _Hold:_ `true`"), {}, false);
    input.signals = { errand: seed };
    const agenda = await compile(input);
    const step = agenda.steps.at(-1);
    if (step?.type !== "fragment") throw new Error("Expected launch fragment");
    expect(step.args.seed).toBe(seed);
    expect(step.args).not.toHaveProperty("fromInbox");
  });

  it("frames a seeded entry with checkout-local attention", async () => {
    const { input } = await createSignalAgendaFixture(undefined, {
      dirty: async () => dirtyState({ state: "dirty", fileCount: 3 }),
    });
    input.signals = { errand: "Concern" };
    const agenda = await compile(input);
    expect(agenda.steps).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: "render", surface: "header" }),
      { type: "render", surface: "dirty", text: "**Uncommitted changes:** 3 file(s) dirty in working tree." },
    ]));
  });

  it.each([["", false], [", and launches one that has an approval as the person's own start", true]])("resolves the queue head and hands its exact key to launch%s", async (_what, approved) => {
    const { input, inbox } = await createSignalAgendaFixture(entry("11111111", "Queued concern"));
    expect(await setQueue(inbox.context, personal("11111111")))
      .toMatchObject({ state: "set" });
    if (approved) {
      const given = wholeEntryGrant({ source: [{ entry: "11111111", version: "v1:0123456789abcdef" }] }), { identity, store } = inbox.context;
      await put(store, entryGrantReference(SlugSchema.parse(identity), "11111111"), writeEntryGrant({ ...given, giver: { ...given.giver, identity: SlugSchema.parse(identity) } }));
      expect(await resolveQueueExecutionOffer(inbox.context)).toMatchObject({ result: { nextOffer: { approved: true } } });
    }
    input.signals = { errand: true, next: true, isolate: true };
    const agenda = await compile(input);
    expect(agenda.orientation).toEqual({ shape: "subject", subject: { kind: "errand", key: "personal:11111111" } });
    expect(agenda.steps).toEqual(expect.arrayContaining([{
      type: "render", surface: "errand-next", text: expect.stringMatching(/^Next queued Errand: personal:11111111 \(version v1:[0-9a-f]{16}\)\.$/u),
    }]));
    expect(agenda.steps.at(-1)).toEqual({ type: "fragment", target: {
      kind: "workflow", path: ".arc/system/workflows/arc/supplemental/run-errand.md",
    }, args: { mode: "launch", fromInbox: "personal:11111111", isolate: true, expectedVersion: expect.stringMatching(/^v1:[0-9a-f]{16}$/u), fromOffer: true } });
  });

  it("names every member passed over before the one offered, and stops when none is ready", async () => {
    const waits = entry("22222222", "Waits").replace("- _Id:_", "- _Waits on:_ `9999-01-01`\n- _Id:_");
    const { input, inbox } = await createSignalAgendaFixture([entry("11111111", "Which way").replace("- _Id:_", "- _Kind:_ `Decide`\n- _Id:_"), waits, entry("33333333", "Ready")].join("\n\n"));
    const surface = async () => {
      const agenda = await compile(input), step = agenda.steps.find(step => step.type === "render" && step.surface === "errand-next");
      return { text: step?.type === "render" ? step.text.split("\n") : [], last: agenda.steps.at(-1) };
    };
    const passedOver = [expect.stringMatching(/^Left out personal:11111111: The entry needs a decision/u), expect.stringMatching(/^Left out personal:22222222: The entry waits/u)];
    input.signals = { errand: true, next: true };
    expect(await setQueue(inbox.context, personal("11111111", "22222222", "33333333"))).toMatchObject({ state: "set" });
    expect(await surface()).toMatchObject({ text: [expect.stringMatching(/^Next queued Errand: personal:33333333 \(version v1:[0-9a-f]{16}\)\.$/u), ...passedOver], last: { type: "fragment", args: { fromInbox: "personal:33333333" } } });
    expect(await setQueue(inbox.context, personal("11111111", "22222222"))).toMatchObject({ state: "set" });
    expect(await surface()).toMatchObject({ text: ["No queued Errand is ready to start.", ...passedOver], last: { type: "gate", kind: "stop" } });
  });

  it("renders an empty queue and stops", async () => {
    const { input } = await createSignalAgendaFixture();
    input.signals = { errand: true, next: true };
    const agenda = await compile(input);
    expect(agenda.steps.find(step => step.type === "render" && step.surface === "errand-next"))
      .toMatchObject({ type: "render", surface: "errand-next", text: "No Errand is queued." });
    expect(agenda.steps.at(-1)).toEqual({ type: "gate", kind: "stop", autoProceed: false });
    expect(agenda.steps.filter(step => step.type === "offer" || step.type === "fragment")).toEqual([]);
  });

  it("keeps a queue read failure inside a typed recovery instruction", async () => {
    const { input, inbox } = await createSignalAgendaFixture();
    inbox.fixture.store.list = async () => { throw new Error("queue unavailable"); };
    input.signals = { errand: true, next: true };
    const agenda = await compile(input);
    const step = agenda.steps.find(step => step.type === "render" && step.surface === "errand-next");
    expect(step).toMatchObject({ text: expect.stringContaining("The Errand queue could not be read safely. queue unavailable") });
    expect(step).toMatchObject({ text: expect.stringContaining("Resolve the reported identity, inbox read, or lock failure.") });
    expect(step).toMatchObject({ text: expect.stringContaining("arc errand next --json") });
    expect(agenda.steps.at(-1)).toEqual({ type: "gate", kind: "stop", autoProceed: false });
  });

  it.each([false, true])("offers flagged captures and literal elicitation with isolate=%s", async isolate => {
    const content = "## Errand\n\n" + [entry("11111111", "Held", "- _Hold:_ `true`"),
      entry("22222222", "Remember", "- _Remind:_ `true`"), entry("33333333", "Unflagged")].join("\n\n");
    const { input } = await createSignalAgendaFixture(content, {}, false);
    input.signals = { errand: true, ...(isolate ? { isolate: true as const } : {}) };
    const agenda = await compile(input);
    expect(agenda.orientation).toEqual({ shape: "subject", subject: { kind: "errand", key: null } });
    expect(agenda.steps.at(-1)).toMatchObject({ type: "offer", id: "errand:pick", ask: "now", choices: [
      { kind: "signal", label: "Held", signal: "errand", value: "Held",
        recompile: ["arc", "agenda", "session-init", "--json", "--errand", "Held", ...(isolate ? ["--isolate"] : [])] },
      { kind: "signal", label: "Remember", signal: "errand", value: "Remember",
        recompile: ["arc", "agenda", "session-init", "--json", "--errand", "Remember", ...(isolate ? ["--isolate"] : [])] },
      { kind: "elicit", signal: "errand", recompile: ["arc", "agenda", "session-init", "--json", ...(isolate ? ["--isolate"] : [])] },
      { kind: "signal", signal: "errand", value: null, decline: true,
        recompile: ["arc", "agenda", "session-init", "--json", "--answered", "errand:pick=decline"] },
    ] });
  });

  it("reports a failed inbox read and keeps only elicitation and decline", async () => {
    const { input } = await createSignalAgendaFixture("## Errand\n\n" + entry("11111111", "Captured concern", "- _Hold:_ `true`"), {}, false);
    input.signals = { errand: true };
    const readUserInbox = input.entry.readUserInbox;
    input.entry.readUserInbox = async () => { throw new Error("personal inbox unavailable"); };
    const agenda = await compile(input);
    expect(agenda.steps).toEqual(expect.arrayContaining([expect.objectContaining({ type: "note", surface: "errand-inbox",
      text: expect.stringContaining("personal inbox unavailable") })]));
    expect(agenda.steps.at(-1)).toMatchObject({ type: "offer", choices: [
      { kind: "elicit", signal: "errand" }, { kind: "signal", value: null, decline: true },
    ] });
    input.entry.readUserInbox = readUserInbox;
    const repaired = await compile(input);
    expect(repaired.steps.at(-1)).toMatchObject({ type: "offer", choices: expect.arrayContaining([
      expect.objectContaining({ kind: "signal", value: "Captured concern" }),
    ]) });
    expect(repaired.steps).not.toEqual(expect.arrayContaining([expect.objectContaining({ surface: "errand-inbox" })]));
  });

  const unreadableInbox = async (): Promise<string> => "## Errand\n\n" + entry("11111111", "Captured concern", "- _Hold:_ `true`")
    + "\n\n### **Broken**\n- _Created:_ `2026-01-01`\n- _Id:_ `22222222`\n- _Hold:_ `maybe`\n\nProse";

  it("asks for a capture naming each unreadable entry with its repair, and offers the readable captures", async () => {
    const { input } = await createSignalAgendaFixture();
    input.signals = { errand: true };
    input.entry.readUserInbox = unreadableInbox;
    const agenda = await compile(input);
    const offer = agenda.steps.at(-1);
    expect(offer).toMatchObject({ type: "offer", ask: "now", text: expect.stringContaining("Entry 22222222 (Errand): Invalid Hold entry value: maybe"),
      choices: expect.arrayContaining([
        expect.objectContaining({ kind: "signal", label: "Captured concern (personal:11111111)", value: "personal:11111111" }),
      ]) });
    expect(offer).toMatchObject({ text: expect.stringContaining(MALFORMED_ENTRY_REMEDY) });
  });

  it("notes each unreadable entry with its repair before a seeded launch", async () => {
    const { input } = await createSignalAgendaFixture();
    input.signals = { errand: "personal:11111111" };
    input.entry.readUserInbox = unreadableInbox;
    const agenda = await compile(input);
    expect(agenda.steps).toEqual(expect.arrayContaining([expect.objectContaining({ type: "note", surface: "errand-inbox",
      text: expect.stringContaining("Entry 22222222 (Errand): Invalid Hold entry value: maybe") })]));
    expect(agenda.steps.at(-1)).toMatchObject({ type: "fragment", args: { mode: "launch", fromInbox: "personal:11111111" } });
  });

  it.each(["Hold", "Remind"])("adopts an exact flagged capture with %s", async flag => {
    const { input } = await createSignalAgendaFixture("## Errand\n\n" + entry("11111111", "Captured concern",
      `- _${flag}:_ \`true\`\n\nBody`), {}, false);
    input.signals = { errand: "Captured concern" };
    const agenda = await compile(input);
    expect(agenda.steps.at(-1)).toMatchObject({ type: "fragment", args: {
      mode: "launch", seed: "Captured concern", fromInbox: "Captured concern", isolate: false,
    } });
  });

  it("hands a seeded concern to launch with its literal seed and isolation preference", async () => {
    const { input } = await createSignalAgendaFixture();
    input.signals = { errand: "Fix a literal concern", isolate: true };
    const agenda = await compile(input);
    expect(agenda.orientation).toEqual({ shape: "subject", subject: { kind: "errand", key: "Fix a literal concern" } });
    expect(agenda.steps.at(-1)).toEqual({ type: "fragment", target: {
      kind: "workflow", path: ".arc/system/workflows/arc/supplemental/run-errand.md",
    }, args: { mode: "launch", seed: "Fix a literal concern", isolate: true } });
    expect(agenda.steps.filter(step => step.type === "read").every(step => !step.path.includes("active/"))).toBe(true);
    expect(agenda.steps.filter(step => step.type === "exec")).toEqual([]);
  });
});
