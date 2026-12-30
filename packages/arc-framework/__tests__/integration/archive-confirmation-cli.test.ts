/** `arc archive` asks before it ships a work unit whose record shows no merge, through the registered CLI */
import { expect, it } from "vitest";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import type { Store } from "../../src/lib/store/contract.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { mergeLifecycleLinks, recordPut } from "../../src/lib/store/lifecycle-write.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { repairCli, repairCliFixture } from "../helpers/repair-cli.js";
import { createDecomposeHarness } from "../helpers/store/decompose-harness.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { timeLimit } from "../helpers/time-limit.js";

const workflows = { Planning: "create-spec", Active: "process-task-loop", Integrating: "integrate-work-unit" } as const;
const completed = { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } as const;

function identity(record: StoreRecord) {
  const owner = record.reference.owner;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a stored UID");
  return { name: owner.name, uid: owner.uid };
}

async function fixture(state: keyof typeof workflows = "Integrating") {
  const cli = await repairCliFixture(), h = createDecomposeHarness();
  const unit = await h.seedMeta("example", { state, currentWorkflow: workflows[state] });
  const archiveFrom = async (store: Store, ...options: string[]) => {
    const run = await repairCli(cli, ["archive", "example", "--pr-url", "https://github.com/o/r/pull/1", ...options], { store });
    return { exitCode: run.exitCode ?? 0, output: run.stdout + run.stderr };
  };
  return { ...h, unit,
    archive: (...options: string[]) => archiveFrom(h.store, ...options),
    archiveFrom,
    read: async () => lifecycleSuccess(await h.store.read({ reference: unit.reference })) };
}

it.each(["Active", "Integrating"] as const)("changes nothing for an %s work unit with no recorded merge until --yes", async (state) => {
  const f = await fixture(state);
  await f.seedMeta("waiting", { state: "Planning", currentWorkflow: null, dependsOn: ["example"] }, { kind: "backlog", commitment: "planned" });
  await f.seedMeta("unrelated", { state: "Planning", currentWorkflow: null }, { kind: "backlog", commitment: "planned" });
  await f.seedMeta("finished", { state: "Shipped", currentWorkflow: null, dependsOn: ["example"] }, completed);
  const before = await f.read();

  const held = await f.archive();

  expect(held.exitCode, held.output).toBe(1);
  expect(held.output).toContain("No merge is recorded for `example`.");
  expect(held.output).toContain("depend on it: `waiting`.");
  expect(held.output).toContain("--yes");
  expect(await f.read()).toEqual(before);

  const confirmed = await f.archive("--yes");
  expect(confirmed.exitCode, confirmed.output).toBe(0);
  expect(await f.read()).toMatchObject({ placement: { kind: "completed" }, fields: { state: "Shipped" } });
  // finishing an archive that already ran asks nothing
  const again = await f.archive();
  expect(again.exitCode, again.output).toBe(0);
}, timeLimit("derived65685ms"));

it("archives without asking once the merge is recorded", async () => {
  const f = await fixture();
  const landingCommit = { repository: "123e4567-e89b-42d3-a456-426614174099", sha: "a".repeat(40) };
  lifecycleSuccess(await f.store.write({ ...recordPut(f.unit, { links: mergeLifecycleLinks(f.unit.links, { landingCommit }) }),
    provenance: { verb: "integrate-merge", lifecycleAction: "landing-link" } }));

  const archived = await f.archive();

  expect(archived.exitCode, archived.output).toBe(0);
  expect(await f.read()).toMatchObject({ placement: { kind: "completed" }, links: { landingCommit } });
}, timeLimit("derived65685ms"));

it("leaves a work unit the archive refuses to that refusal", async () => {
  const f = await fixture("Planning");

  const refused = await f.archive();

  expect(refused.exitCode, refused.output).toBe(1);
  expect(refused.output).not.toContain("No merge is recorded");
}, timeLimit("derived65685ms"));

it.each(["read", "list", "lookup"] as const)("archives nothing without --yes, whichever %s fails once and would then succeed", async (operation) => {
  const f = await fixture(), before = await f.read();
  await f.seedStub("elsewhere");
  await f.seedMeta("unrelated", { dependsOn: ["elsewhere"] });
  const failingAt = (position: number) => {
    let calls = 0;
    const store = Object.create(f.store) as Store;
    Object.defineProperty(store, operation, { value: async (...input: unknown[]) => ++calls === position
      ? { status: "refused", refusal: { code: "unreachable", class: "recoverable", cause: "network", condition: "The state refs are locked.",
        remedy: { text: "Wait for the other command, then retry." } } }
      : Reflect.apply(f.store[operation], f.store, input) });
    return { store, calls: () => calls };
  };
  const whole = failingAt(0);
  expect((await f.archiveFrom(whole.store)).output).toContain("No merge is recorded");
  expect(whole.calls(), `The archive must ${operation} before it asks`).toBeGreaterThan(0);

  for (let position = 1; position <= whole.calls(); position++) {
    const held = await f.archiveFrom(failingAt(position).store);
    expect(held.exitCode, `${operation} ${String(position)}: ${held.output}`).toBe(1);
    expect(held.output, `${operation} ${String(position)}`).toMatch(/The state refs are locked\.|No merge is recorded/u);
    expect(await f.read(), `${operation} ${String(position)}`).toEqual(before);
  }
}, timeLimit("derived65685ms"));

it("never ships a work unit that another command starts while the archive runs", async () => {
  const startedBefore = async (position: number) => {
    const f = await fixture("Planning");
    let calls = 0;
    const store = Object.create(f.store) as Store;
    store.read = async (input) => {
      if (++calls === position) lifecycleSuccess(await f.store.write({ ...recordPut(f.unit, {
        content: makeMetaFixture("example", { state: "Active", currentWorkflow: workflows.Active }) }),
      provenance: { verb: "start", lifecycleAction: "start" } }));
      return f.store.read(input);
    };
    return { calls: () => calls, result: await f.archiveFrom(store), unit: await f.read() };
  };
  const whole = await startedBefore(0);
  expect(whole.calls(), "The archive must read the record").toBeGreaterThan(0);

  for (let position = 1; position <= whole.calls(); position++) {
    const { result, unit } = await startedBefore(position);
    expect(result.exitCode, `read ${String(position)}: ${result.output}`).toBe(1);
    expect(unit, `read ${String(position)}`).toMatchObject({ placement: { kind: "active" }, fields: { state: "Active" } });
  }
}, timeLimit("derived65685ms"));

it("names a dependent that still lists the unit the archived one replaced", async () => {
  const f = await fixture();
  const origin = await f.seedStub("origin");
  const dependent = await f.seedMeta("started", { dependsOn: ["origin"] });
  await f.seedRetiredWorkUnit(origin, { kind: "decompose", successors: [identity(f.unit)],
    incoming: [{ dependent: identity(dependent), disposition: { kind: "replace", replacementTargets: [identity(f.unit)] } }] });

  const held = await f.archive();

  expect(held.exitCode, held.output).toBe(1);
  expect(held.output).toContain("depend on it: `started`.");
}, timeLimit("derived65685ms"));
