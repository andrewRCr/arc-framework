/** `arc archive` asks before it ships a work unit whose record shows no merge, through the registered CLI */
import { expect, it } from "vitest";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { mergeLifecycleLinks, recordPut } from "../../src/lib/store/lifecycle-write.js";
import { repairCli, repairCliFixture } from "../helpers/repair-cli.js";
import { createLifecycleHarness, lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";

const workflows = { Planning: "create-spec", Active: "process-task-loop", Integrating: "integrate-work-unit" } as const;
const completed = { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } as const;

async function fixture(state: keyof typeof workflows = "Integrating") {
  const cli = await repairCliFixture(), h = createLifecycleHarness();
  const unit = await h.seedMeta("example", { state, currentWorkflow: workflows[state] });
  return { ...h, unit,
    archive: async (...options: string[]) => {
      const run = await repairCli(cli, ["archive", "example", "--pr-url", "https://github.com/o/r/pull/1", ...options], { store: h.store });
      return { exitCode: run.exitCode ?? 0, output: run.stdout + run.stderr };
    },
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
}, 60_000);

it("archives without asking once the merge is recorded", async () => {
  const f = await fixture();
  const landingCommit = { repository: "123e4567-e89b-42d3-a456-426614174099", sha: "a".repeat(40) };
  lifecycleSuccess(await f.store.write({ ...recordPut(f.unit, { links: mergeLifecycleLinks(f.unit.links, { landingCommit }) }),
    provenance: { verb: "integrate-merge", lifecycleAction: "landing-link" } }));

  const archived = await f.archive();

  expect(archived.exitCode, archived.output).toBe(0);
  expect(await f.read()).toMatchObject({ placement: { kind: "completed" }, links: { landingCommit } });
}, 60_000);

it("leaves a work unit the archive refuses to that refusal", async () => {
  const f = await fixture("Planning");

  const refused = await f.archive();

  expect(refused.exitCode, refused.output).toBe(1);
  expect(refused.output).not.toContain("No merge is recorded");
}, 60_000);
