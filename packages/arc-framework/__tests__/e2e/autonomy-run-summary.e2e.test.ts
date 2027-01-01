/** the run of an Errand as the built command shows it: at session start, in recovery after a compaction and in status, each in a process that saw nothing of it before */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { SessionInitAgendaSchema } from "../../src/commands/agenda/schema.js";
import { AutonomySetResultSchema } from "../../src/lib/autonomy/set-result.js";
import { briefRun, RunSummarySchema, type RunSummary } from "../../src/lib/autonomy/run-summary.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { RecoverAuditReportSchema } from "../../src/lib/recover/report.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { createDefaultRefStorePorts } from "../../src/lib/store/default-ports.js";
import { createKindRegistry, recordReferences } from "../../src/lib/store/index.js";
import { PRODUCTION_REGISTRATIONS } from "../../src/lib/store/kinds/registrations.js";
import { ENTRIES, logOf } from "../fixtures/autonomy-log.js";
import { newerGrant, put } from "../helpers/store/shared-errand.js";
import { errandRepository, ERRAND_TIMEOUT_MS, openErrand, primaryReference, resultJson } from "../helpers/store-errand-fixture.js";
import { runArcNoTty } from "./helpers.js";

const ADDRESS = "https://github.com/example/project.git", LEVEL = "merge-ready autonomy (next stop: the merge ask)";
const REQUIRED = "Required read: run `arc autonomy show` before you edit, ask a boundary or act. It prints the approved plan and the run's log.";
const [STOP, DECISION] = ["11111111", "22222222"] as const;

/** a project where a run can be given and only commits are held, with an Errand open in its first checkout, or in one of its own */
async function runnableErrand(...options: string[]) {
  const repo = await errandRepository(), config = join(repo.root, ".arc", "system", "arc-config.yml");
  const kept = (await readFile(config, "utf8")).split("\n").filter(line => !/^(?:autonomy\.ceiling|review\.standard_sources):/u.test(line)).join("\n");
  await writeFile(config, `${kept.trimEnd()}\nautonomy.ceiling: merge-ready\nreview.standard_sources: [delegated-agent]\n`);
  await repo.git(["commit", "-am", "Let a run be given"]);
  await repo.git(["push", "origin", "main"]);
  for (const [key, value] of [[`url.${repo.remote}.insteadOf`, ADDRESS], ["remote.origin.url", ADDRESS], ["arc.pushInterlock", "on-workflow"]] as const) await repo.git(["config", key, value]);
  const { checkout } = await openErrand(repo, "tidy-imports", "--intent", "Sort the imports.", ...options), { owner } = (await repo.read(primaryReference("tidy-imports"))).reference;
  return { repo, checkout, grant: recordReferences["work-item/autonomy-grant"](owner), log: recordReferences["work-item/autonomy-log"](owner) };
}
async function giveRun(checkout: string): Promise<void> {
  const set = async (args: string[], exitCode: number) => AutonomySetResultSchema.parse(resultJson(await runArcNoTty(["autonomy", "set", "merge-ready", ...args, "--json"], checkout), exitCode));
  const asked = await set([], 1);
  if (asked.outcome !== "confirmation-required") throw new Error(JSON.stringify(asked));
  expect(await set(["--confirm", asked.confirmation.id], 0)).toMatchObject({ outcome: "applied", change: "given" });
}

async function print(cwd: string, ...args: string[]): Promise<string> {
  const ran = await runArcNoTty(args, cwd);
  expect(ran.exitCode, ran.stdout + ran.stderr).toBe(0);
  return ran.stdout;
}
/** write the seed that a harness's compaction leaves */
const compact = (checkout: string): Promise<string> => print(checkout, "status", "--session-init", "--write-compaction-seed", "--json");

/** have each surface show a checkout's run, and check that all of them show the same one */
async function show(checkout: string) {
  const agenda = SessionInitAgendaSchema.parse(JSON.parse(await print(checkout, "agenda", "session-init", "--json")));
  const page = await print(checkout, "recover", "audit"), report = RecoverAuditReportSchema.parse(JSON.parse(await print(checkout, "recover", "audit", "--json")));
  const status = await print(checkout, "status"), { autonomy: slot } = JSON.parse(await print(checkout, "status", "--json")) as { autonomy?: { ok: true; value: RunSummary } };
  expect(report.verdict).toMatchObject({ status: "ready" });
  const summary = slot === undefined ? null : RunSummarySchema.parse(slot.value), steps = agenda.steps.filter(step => step.type === "render" && step.surface === "autonomy");
  if (summary === null) {
    expect(steps).toEqual([]);
    for (const json of [agenda, report]) expect(json).not.toHaveProperty("autonomy");
    expect(page).not.toContain("autonomy");
    expect(status).not.toContain("Autonomy:");
    return null;
  }
  const { text, ...facts } = summary;
  expect(steps).toEqual([{ type: "render", surface: "autonomy", text: `${text}\n${REQUIRED}` }]);
  expect(agenda.autonomy).toEqual(facts);
  expect(report.autonomy).toEqual(summary);
  // a long checkout path can leave the page no room to name what is owed, and then it counts it
  const brief = briefRun(summary), whole = Buffer.byteLength(page.replace(`\n${brief}\n${REQUIRED}`, () => `\n${text}\n${REQUIRED}`));
  expect(page).toContain(`\n${whole > 2048 ? brief : text}\n${REQUIRED}\n`);
  // the terminal breaks long lines and draws a border beside them
  const flat = (printed: string) => printed.replace(/[│\s]+/gu, "");
  expect(flat(status)).toContain(flat(`Autonomy:${text}`));
  expect(status).not.toContain("arc autonomy show");
  return summary;
}

it("shows a run in force with what is held, and a suspended one with the stop and the decision written since the compaction", async () => {
  const { repo, checkout, log } = await runnableErrand();
  await giveRun(checkout);
  await compact(checkout);
  expect(await show(checkout)).toMatchObject({ text: `${LEVEL} · commits held`, state: "in-force", level: "merge-ready", held: ["commit"], owed: { stops: [], decisions: [], unread: 0 } });
  await repo.git(["config", "arc.commitInterlock", "on-workflow"]);
  expect(await show(checkout)).toMatchObject({ text: LEVEL, state: "in-force", held: [] });

  const config = join(checkout, ".arc", "system", "arc-config.yml");
  await writeFile(config, (await readFile(config, "utf8")).replace("branch.protection: full", "branch.protection: partial"));
  await repo.git(["commit", "-am", "Protect less"], checkout);
  await compact(checkout);
  const before = await repo.read(log);
  await repo.put(log, before.content + logOf([STOP, ENTRIES.breakOut], [DECISION, ENTRIES.provisional]).replace(/^[\s\S]*?(?=### )/u, ""), before.version);
  expect(await show(checkout)).toMatchObject({ state: "suspended", changed: ["protection"], owed: { stops: [STOP], decisions: [DECISION], unread: 0 }, text: [
    `${LEVEL} · suspended, so nothing is released until a person answers (changed: the project's branch.protection)`,
    "Stops with no answer, and nothing is released before each has one:", `- ${STOP} (break-out): \`Publication waits for a person.\``,
    "Provisional decisions to confirm or reverse, and no merge goes ahead before then:", `- ${DECISION}: \`The order of groups was open.\``].join("\n") });
}, 2 * ERRAND_TIMEOUT_MS);

it("names a grant that it can't read, and fails nothing for it", async () => {
  const { repo, checkout, grant } = await runnableErrand();
  await compact(checkout);
  const ports = createDefaultRefStorePorts({ checkoutRoot: repo.root, backingRepository: async () => null });
  await put(createRefStore({ ...ports, identity: async () => SlugSchema.parse("test-user"), registry: createKindRegistry(PRODUCTION_REGISTRATIONS.filter(({ kind }) => !kind.endsWith("/autonomy-grant"))) }),
    grant, newerGrant(3));
  expect(await show(checkout)).toMatchObject({ state: "unreadable", level: null, text: expect.stringContaining("level unknown · the autonomy grant can't be read, so nothing is released.") });
}, ERRAND_TIMEOUT_MS);

it("shows no line in the checkout of an Errand with no run, and none in the main checkout once it has one", async () => {
  const { repo, checkout } = await runnableErrand("--isolate");
  expect(checkout).not.toBe(repo.root);
  await compact(checkout);
  expect(await show(checkout)).toBeNull();
  await giveRun(checkout);
  await compact(repo.root);
  expect(await show(repo.root)).toBeNull();
}, 2 * ERRAND_TIMEOUT_MS);
