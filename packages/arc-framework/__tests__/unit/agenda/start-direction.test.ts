/** what a start on a named design unit says of the project's order: one sentence that offers to add the unit, and no question */
import { expect, it } from "vitest";
import { compileSessionInitAgenda } from "../../../src/commands/agenda/compile.js";
import { assertSessionInitAgenda } from "../../../src/commands/agenda/schema.js";
import { readDirection } from "../../../src/lib/direction/read-direction.js";
import type { Store } from "../../../src/lib/store/contract.js";
import { OwnerIdentitySchema, recordReferences } from "../../../src/lib/store/identity.js";
import { createSignalAgendaFixture } from "../../helpers/agenda-signal-fixtures.js";
import { createTestStatusContext } from "../../helpers/status-context.js";
import { createCountingStore } from "../../helpers/store/counting-store.js";
import { createLifecycleHarness } from "../../helpers/store/lifecycle-harness.js";

const DOCUMENT = recordReferences["project-vector/direction"](OwnerIdentitySchema.parse({ type: "project", name: "project" }));
const OWN = recordReferences["user-vector/direction"](OwnerIdentitySchema.parse({ type: "person", name: "test-user" }));
const entry = (id: string, name: string) => `### Work ${id}\n\n- _Id:_ \`${id}\`\n- _Work:_ \`${name}\`\n\n`;
const direction = (text: string) => ({ type: "render", surface: "direction", text });

/** start the planned unit `target` from a session whose own unit is `current`, over a store with the document given */
async function start(content?: string, wrap: (store: Store) => Store = store => store, own?: string) {
  const h = createLifecycleHarness();
  await h.seedMeta("target", { state: "Planning", currentWorkflow: null }, { kind: "backlog", commitment: "planned" });
  if (content !== undefined) await h.seed(DOCUMENT, content);
  if (own !== undefined) await h.seed(OWN, own);
  const counted = createCountingStore(wrap(h.store)), { input } = await createSignalAgendaFixture(undefined, {
    direction: async () => ({ lines: [{ kind: "unnamed", document: "project", unit: "current" }], first: [] }) });
  input.entry = await createTestStatusContext({ store: counted.store, identity: "test-user", cwd: "/repo" });
  input.signals = { start: "target" };
  const compile = async () => {
    const compiled = await compileSessionInitAgenda(input);
    if (!compiled.ok) throw new Error(compiled.refusal.remedy);
    assertSessionInitAgenda(compiled.agenda);
    return { steps: compiled.agenda.steps, said: compiled.agenda.steps.filter(step => step.type === "render" && step.surface === "direction"),
      reads: counted.count({ operation: "read", input: { reference: DOCUMENT } }) };
  };
  return { h, compile };
}

it("offers to add a unit that no entry names, in one sentence, and asks nothing", async () => {
  const { steps, said, reads } = await (await start(entry("a0000001", "current"))).compile();
  expect(said).toEqual([direction("Direction · `target` is in no entry of the project's order, and `arc route --to project-direction` adds one.")]);
  expect(steps.filter(step => step.type === "offer")).toEqual([]);
  expect(steps.at(-1)).toEqual({ type: "gate", kind: "launch", autoProceed: false });
  expect(reads).toBe(1);
});

it.each([["a unit that an entry names", entry("a0000001", "target")], ["a project with no document", undefined]] as const)("says nothing for %s", async (_name, content) => {
  const { steps, said, reads } = await (await start(content)).compile();
  expect(said).toEqual([]);
  expect(steps.at(-1)).toEqual({ type: "gate", kind: "launch", autoProceed: false });
  expect(reads).toBe(1);
});

it("gives the failure and its repair in place of an offer when the document cannot be read, and starts", async () => {
  const { h, compile } = await start(entry("a0000001", "current"));
  const stored = [...h.store.state.records.values()].find(({ reference }) => reference.kind === DOCUMENT.kind);
  if (stored === undefined) throw new Error("Expected a stored document");
  stored.content = "### Work\n\n- _Work:_ no name in backticks\n";
  const read = await readDirection(h.store, { document: "project" });
  if (read.kind !== "unreadable") throw new Error("Expected an unreadable document");
  const { steps, said } = await compile();
  expect(said).toEqual([direction(`Direction · ${read.reason} ${read.remedy.text}`)]);
  expect(steps.at(-1)).toEqual({ type: "gate", kind: "launch", autoProceed: false });
});

it("says nothing of a person's own order, which need not hold the unit, unless that cannot be read", async () => {
  const offer = direction("Direction · `target` is in no entry of the project's order, and `arc route --to project-direction` adds one.");
  for (const name of ["target", "current"]) {
    const { compile } = await start(entry("a0000001", "current"), undefined, entry("b0000001", name));
    expect((await compile()).said).toEqual([offer]);
  }
  const { h, compile } = await start(entry("a0000001", "current"), undefined, entry("b0000001", "target"));
  const stored = [...h.store.state.records.values()].find(({ reference }) => reference.kind === OWN.kind);
  if (stored === undefined) throw new Error("Expected a stored document");
  stored.content = "### Work\n\n- _Work:_ no name in backticks\n";
  expect((await compile()).said).toEqual([{ ...direction(""), text: expect.stringMatching(/^Your direction · \S/u) }, offer]);
});

it("starts when reading the document fails outright, and says so", async () => {
  const { steps } = await (await start(undefined, store => new Proxy(store, { get(target, key) {
    if (key === "read") return async (input: Parameters<Store["read"]>[0]) => {
      if (input.reference.kind === DOCUMENT.kind) throw new Error("The store went away.");
      return target.read(input);
    };
    const value: unknown = Reflect.get(target, key, target);
    return typeof value === "function" ? value.bind(target) : value;
  } }))).compile();
  expect(steps).toContainEqual({ type: "render", surface: "direction", text: expect.stringMatching(/^Direction · The store went away\. Run the command again\. /u) });
  expect(steps.at(-1)).toEqual({ type: "gate", kind: "launch", autoProceed: false });
});
