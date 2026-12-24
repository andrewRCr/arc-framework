/** the triage read at the command's boundary: its text and JSON, the setting it takes, and the requests it refuses */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { handleInboxTriage } from "../../../src/handlers/inbox-triage.js";
import { InboxTriageResultSchema } from "../../../src/lib/inbox/triage.js";
import { readReviewAfterDays } from "../../../src/lib/inbox/settings.js";
import type { Store } from "../../../src/lib/store/contract.js";
import { inboxListStep } from "../../../src/lib/store/pre-flip-steps.js";
import { createInboxHarness, entry } from "../../helpers/inbox-harness.js";
import { personal, seedQueue } from "../../helpers/inbox-queue.js";
import { setStoreClock } from "../../helpers/inbox-triage.js";
import { listedEntry } from "../../helpers/inbox-route.js";
import { removeListed } from "../../helpers/entry-removal.js";
import { assertSchemaAccepts } from "../../helpers/schema-assertion.js";
import { makeTempRoot } from "../../helpers/temp-repo.js";

const A = "aaaaaaaa", B = "bbbbbbbb";

/** a folder with a configuration, as the command's checkout */
async function configured(content?: string): Promise<string> {
  const root = await makeTempRoot("arc-triage-config-");
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, ".git")); await mkdir(join(root, ".arc/system"), { recursive: true });
  if (content !== undefined) await writeFile(join(root, ".arc/system/arc-config.yml"), content);
  return root;
}

async function run(store: Store, cwd: string, list = "personal", options: { target?: string; json?: boolean } = {}) {
  let stdout = "", stderr = "", exit = -1;
  await handleInboxTriage(list, options, undefined, { store, cwd, identity: "test-user", now: () => new Date(),
    output: { stdout: value => { stdout += value; }, stderr: value => { stderr += value; }, exit: code => { exit = code; } } });
  return { stdout, stderr, exit };
}

it("prints each group, why an entry is set apart, and the queue with its version", async () => {
  const h = createInboxHarness();
  await h.inbox("personal", `${entry(A).replace("- _Id:_", "- _Hold:_ `true`\n- _Id:_")}\n\n${entry(B, "Other")}`);
  const queue = await seedQueue(h.context, personal(B, "cccccccc")), { version } = await listedEntry(h.context, "personal", A);
  expect(await run(h.context.store, await configured())).toEqual({ exit: 0, stderr: "", stdout: [
    "Undecided: 1", `  ${A} ${version} Concern (Hold)`, "Set apart: 1", `  ${B} Other: in your Errand queue`,
    `Queue: 2, at version ${queue.version}`, `  personal:${B} ${B}`, "  personal:cccccccc cccccccc (gone: nothing records where it went)", "Units named: 0", ""].join("\n") });
});

it("covers two of the periods the project's configuration sets", async () => {
  const h = createInboxHarness(), before = Date.now();
  const { stdout, exit } = await run(h.context.store, await configured("inbox.review_after_days: 7\n"), "personal", { json: true });
  const result = assertSchemaAccepts(InboxTriageResultSchema, JSON.parse(stdout));
  expect(exit).toBe(0);
  if (result.state !== "read") throw new Error(result.reason);
  const covered = before - Date.parse(result.removalsSince);
  expect(covered).toBeLessThanOrEqual(14 * 86_400_000);
  expect(covered).toBeGreaterThan(13.9 * 86_400_000);
});

it.each([["no configuration", undefined, 90], ["no value", "inbox.review_after_days:\n", 90], ["a value that is refused", "inbox.review_after_days: soon\n", 90],
  ["a value", "inbox.review_after_days: 30\n", 30]])("takes the review period from %s", async (_case, content, days) => {
  expect(await readReviewAfterDays({ checkout: { root: await configured(content), exec: async () => { throw new Error("Git was started"); } } })).toBe(days);
});

it.each([["project", {}], ["personal", { target: "example" }]])("refuses a triage of %s with %o, before any read", async (list, options) => {
  const h = createInboxHarness(), result = await run(h.context.store, await configured(), list, { ...options, json: true });
  expect(result.exit).toBe(1);
  expect(assertSchemaAccepts(InboxTriageResultSchema, JSON.parse(result.stdout))).toMatchObject({ state: "refused", code: "invalid-input", remedy: { text: "Use arc inbox personal --triage." } });
});

it("names the step to take while state is not off the branch, in its own shape", async () => {
  const h = createInboxHarness(), store: Store = Object.create(h.context.store);
  Object.defineProperty(store, "capabilities", { value: { stateOffBranch: false } });
  const result = await run(store, await configured(), "personal", { json: true });
  expect(result.exit).toBe(1);
  expect(assertSchemaAccepts(InboxTriageResultSchema, JSON.parse(result.stdout))).toMatchObject({ state: "refused", code: "unsupported", remedy: { text: inboxListStep("personal") } });
});

it("prints each unit named, with what is open under the name", async () => {
  const h = createInboxHarness(), unit = await h.workUnit(), { name } = unit.reference.owner;
  await h.inbox("personal", [name, "never-was"].map((target, index) => entry(String(index + 1).repeat(8)).replace("- _Id:_", `- _WU_Target:_ \`${target}\`\n- _Id:_`)).join("\n\n"));
  expect((await run(h.context.store, await configured())).stdout.split("Units named: 2\n")[1]).toBe([`  ${name}, named by 11111111`,
    `    design unit ${name} (owned by test-user; active; scope window unknown: activated; without its checkout here, whether verification began cannot be read; ask arc status ${name} --json)`,
    "  never-was, named by 22222222: no open work has this name", ""].join("\n"));
});

it("prints an entry's past removals under it", async () => {
  const h = createInboxHarness(); await h.inbox("personal", entry(A)); await h.inbox("project", entry(A));
  setStoreClock(h.context.store, new Date());
  await removeListed(h.context, "project", A, { reason: "Too small" });
  expect((await run(h.context.store, await configured())).stdout).toMatch(/\n {4}Removed before: declined on \d{4}-\d\d-\d\d by test-user, from project: Too small\n/u);
});
