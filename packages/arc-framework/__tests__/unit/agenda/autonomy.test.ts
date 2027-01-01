/** a session that starts on an Errand learns of its run before it enters the workflow, and one with no run learns nothing */
import { afterEach, describe, expect, it, vi } from "vitest";
import { compileSessionInitAgenda } from "../../../src/commands/agenda/compile.js";
import type { AgendaCompileInput } from "../../../src/commands/agenda/compile-input.js";
import { assertSessionInitAgenda } from "../../../src/commands/agenda/schema.js";
import { readRunSummary } from "../../../src/lib/autonomy/read-run-summary.js";
import { createStore } from "../../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../../src/lib/store/default-ports.js";
import { createTransientAgendaFixture } from "../../helpers/agenda-transient-fixtures.js";
import { baseBranchSync, configSessionInit } from "../../helpers/session-init-fixtures.js";
import { RUN_SUMMARY } from "../../fixtures/run-summary.js";

vi.mock("../../../src/lib/autonomy/read-run-summary.js", () => ({ readRunSummary: vi.fn(async () => null) }));
const read = vi.mocked(readRunSummary);
afterEach(() => { read.mockReset().mockResolvedValue(null); });

/** the fixture's session, with the store that every real one has */
async function session(probes: Parameters<typeof createTransientAgendaFixture>[1] = {}) {
  const { input, row } = await createTransientAgendaFixture("errand", probes);
  input.entry.store = createStore(createDefaultStorePorts({ checkoutRoot: row.checkout.path }));
  return input;
}
async function compile(input: AgendaCompileInput) {
  const result = await compileSessionInitAgenda(input);
  if (!result.ok) throw new Error(JSON.stringify(result.refusal));
  assertSessionInitAgenda(result.agenda);
  return result.agenda;
}

describe("a session that starts on an Errand", () => {
  it("is told of its run and of the read it requires, right before the workflow", async () => {
    const input = await session(), plain = await compile(input);
    read.mockResolvedValue(RUN_SUMMARY);
    const agenda = await compile(input);
    expect(agenda.steps.at(-2)).toEqual({ type: "render", surface: "autonomy",
      text: `${RUN_SUMMARY.text}\nRequired read: run \`arc autonomy show\` before you edit, ask a boundary or act. It prints the approved plan and the run's log.` });
    expect([...agenda.steps.slice(0, -2), agenda.steps.at(-1)]).toEqual(plain.steps);
    expect(read).toHaveBeenLastCalledWith({ store: input.entry.store, checkoutRoot: input.entry.cwd, exec: input.entry.io.exec, identity: input.entry.identity });
  });

  it("carries the same facts as data", async () => {
    const input = await session();
    read.mockResolvedValue(RUN_SUMMARY);
    const { text, ...facts } = RUN_SUMMARY;
    expect((await compile(input)).autonomy).toEqual(facts);
    expect(text).not.toBe("");
  });

  it("is told nothing where there is no run", async () => {
    const agenda = await compile(await session());
    expect(read).toHaveBeenCalledOnce();
    expect(agenda).not.toHaveProperty("autonomy");
    expect(agenda.steps.filter(step => step.type === "render" && step.surface === "autonomy")).toEqual([]);
  });

  it("is told only once its checkout is settled, where it must recompile first", async () => {
    const config = configSessionInit();
    config.settings["session.init_pull.base"] = "always";
    const input = await session({ config: async () => config, baseBranchSync: async () => baseBranchSync({ state: "remote-ahead", behind: 3 }) });
    read.mockResolvedValue(RUN_SUMMARY);
    const agenda = await compile(input);
    expect(agenda.steps.map(({ type }) => type)).toEqual(["exec"]);
    expect(agenda).not.toHaveProperty("autonomy");
    expect(read).not.toHaveBeenCalled();
  });
});
