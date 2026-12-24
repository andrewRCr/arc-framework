/** `arc inbox project --review` at the command's boundary: its text and JSON, the setting it takes, and the requests it refuses */
import { expect, it } from "vitest";
import { handleInboxReview } from "../../../src/handlers/inbox-review.js";
import type { InboxOptions } from "../../../src/handlers/inbox.js";
import { ProjectReviewResultSchema } from "../../../src/lib/inbox/project-review.js";
import type { InboxContext } from "../../../src/lib/inbox/types.js";
import type { Store } from "../../../src/lib/store/contract.js";
import { MALFORMED_ENTRY_REMEDY } from "../../../src/lib/store/kinds/entry-list.js";
import { PROJECTED_RECORD_MAX_BYTES } from "../../../src/lib/store/limits.js";
import { inboxListStep } from "../../../src/lib/store/pre-flip-steps.js";
import { removeListed } from "../../helpers/entry-removal.js";
import { createInboxHarness, entry } from "../../helpers/inbox-harness.js";
import { listedEntry, saveList } from "../../helpers/inbox-route.js";
import { configuredCheckout } from "../../helpers/inbox-settings.js";
import { countReads, setStoreClock } from "../../helpers/inbox-triage.js";
import { assertSchemaAccepts } from "../../helpers/schema-assertion.js";

const A = "aaaaaaaa", B = "bbbbbbbb", C = "cccccccc", D = "dddddddd", E = "eeeeeeee";

async function run(context: InboxContext, options: InboxOptions & { triage?: boolean } = {}, config = "inbox.review_after_days: 10\n", list = "project") {
  let stdout = "", stderr = "", exit = -1;
  const { root } = await configuredCheckout(config);
  await handleInboxReview(list, options, undefined, { store: context.store, cwd: root, identity: context.identity, now: context.now,
    output: { stdout: value => { stdout += value; }, stderr: value => { stderr += value; }, exit: code => { exit = code; } } });
  return { stdout, stderr, exit };
}

/** an entry reviewed on this day of January, before the harness's clock on 1 February */
const reviewed = (id: string, title: string, date: number, fields = "", prose = "- _Observation:_ a list"): string =>
  entry(id, title, prose).replace("- _Id:_", `- _Reviewed:_ \`2026-01-${String(date).padStart(2, "0")}\`\n${fields}- _Id:_`);

it("prints each entry under the reason for its place, with who captured it and why it was removed before", async () => {
  const h = createInboxHarness(); await h.inbox("project", reviewed(B, "Name the cause", 20));
  setStoreClock(h.context.store, new Date("2026-01-20T18:00:00Z"));
  await removeListed(h.context, "project", B, { reason: "Too small" });
  await saveList(h.context.store, h.fixture.reference("project-inbox/inbox"), () => `## Inbox\n\n${[
    reviewed(A, "Keep a late edit", 21, "- _Kind:_ `Fix`\n- _Area:_ `Storage`\n- _Captured by:_ `test-user`\n", "A close loses the edit. It happens rarely."),
    reviewed(B, "Name the cause", 20, "- _Captured by:_ `alice`\n- _Waits on:_ a reply\n"), reviewed(D, "Not yet", 31),
    entry(C, "Choose a lock").replace("- _Created:_ `2026-01-01`", "- _Kind:_ `Decide`"), reviewed(E, "Broken", 1).replace("2026-01-01", "soon")].join("\n\n")}\n`);
  const version = Object.fromEntries(await Promise.all([A, B, C].map(async id => [id, (await listedEntry(h.context, "project", id).catch(() => ({ version: "" }))).version] as const)));
  const { stdout, stderr, exit } = await run(h.context);
  expect(exit).toBe(0);
  expect(stdout.split("\n")).toEqual([
    "Project inbox review: 3 due.",
    "",
    "More than 30 days overdue, or without a date: 1, oldest first",
    `  [ ] ${C} ${version[C] ?? ""}  Decide, no date, needs a decision`,
    "      Choose a lock",
    "      Prose",
    "",
    "Due, and captured by you: 1, oldest first",
    `  [ ] ${A} ${version[A] ?? ""}  Fix, Storage, 11 days, ready, captured by test-user`,
    "      Keep a late edit",
    "      A close loses the edit.",
    "",
    "Due, and not captured by you: 1, oldest first",
    `  [ ] ${B} ${version[B] ?? ""}  No kind, 12 days, needs a look, captured by alice`,
    "      Name the cause",
    "      Waits on: a reply (nothing here is in backticks, so nothing can be checked)",
    "      Removed before: declined on 2026-01-20 by test-user, from project: Too small",
    "",
  ]);
  expect(stderr).toContain(`Entry ${E}`);
  expect(stderr.endsWith(`${MALFORMED_ENTRY_REMEDY}\n`)).toBe(true);
});

it("says that nothing is due, and why it then goes on with entries not due yet", async () => {
  const h = createInboxHarness(); await h.inbox("project", reviewed(A, "Small", 31));
  expect(await run(h.context)).toEqual({ exit: 0, stderr: "", stdout: "Project inbox review: nothing is due.\n" });
  await h.context.store.read({ reference: h.fixture.reference("project-inbox/inbox") });
  const saved = await saveList(h.context.store, h.fixture.reference("project-inbox/inbox"), content => `${content}\n${reviewed(B, "Large", 30, "", `- ${"x".repeat(PROJECTED_RECORD_MAX_BYTES / 2)}`)}\n`);
  const { stdout } = await run(h.context);
  expect(stdout.replace(/\s+/gu, " ")).toContain(`Project inbox review: nothing is due, 2 not due yet. The list holds ${Buffer.byteLength(saved.content)} of the ${PROJECTED_RECORD_MAX_BYTES} bytes it can. `
    + "That is past half, so entries not due yet follow the due ones. Not due yet: 2, closest to their review first ");
  expect(stdout.indexOf(B)).toBeLessThan(stdout.indexOf(A));
  expect(stdout.split("\n").filter(line => line.length > 100)).toEqual([]);
});

it.each([["inbox.review_after_days: 31\n", 1], ["inbox.review_after_days: 32\n", 0], ["", 0]])("judges what is due by the project's review period, set as %j, in its JSON", async (config, due) => {
  const h = createInboxHarness(); await h.inbox("project", entry(A));
  const { stdout, exit } = await run(h.context, { json: true }, config);
  expect(exit).toBe(0);
  expect(assertSchemaAccepts(ProjectReviewResultSchema, JSON.parse(stdout))).toMatchObject({ state: "read", entries: due === 1 ? [{ id: A, due: true, group: "others", pastRemovals: [] }] : [] });
});

it.each([
  ["project", { area: "Storage" }, "arc inbox project with --area <name>"], ["project", { kind: "Fix" }, "--kind <kind>"], ["project", { triage: true }, "arc inbox personal --triage"],
  ["project", { target: "example" }, "arc inbox personal --target <slug>"], ["personal", {}, "arc inbox personal"], ["example", {}, "arc inbox example"],
])("refuses a review of %s with %o before any read, and names both commands that work", async (list, options, command) => {
  const h = createInboxHarness(), { store, reads } = countReads(h.context.store);
  const { stdout, exit } = await run({ ...h.context, store }, { ...options, json: true }, undefined, list);
  expect(exit).toBe(1);
  const result = assertSchemaAccepts(ProjectReviewResultSchema, JSON.parse(stdout));
  expect(result).toMatchObject({ state: "refused", code: "invalid-input", remedy: { text: expect.stringContaining("Use arc inbox project --review by itself, ") } });
  expect(result.state === "refused" ? result.remedy.text : "").toContain(command);
  expect(reads).toEqual([]);
  expect((await run({ ...h.context, store }, options, undefined, list)).stderr).toMatch(/^Error \[invalid-input\]: .+ Use arc inbox project --review by itself, .+\.\n$/u);
});

it("names the step to take while state is not off the branch, in its own shape", async () => {
  const h = createInboxHarness(), store: Store = Object.create(h.context.store);
  Object.defineProperty(store, "capabilities", { value: { stateOffBranch: false } });
  const { stdout, exit } = await run({ ...h.context, store }, { json: true });
  expect(exit).toBe(1);
  expect(assertSchemaAccepts(ProjectReviewResultSchema, JSON.parse(stdout))).toMatchObject({ state: "refused", code: "unsupported", remedy: { text: inboxListStep("project") } });
});
