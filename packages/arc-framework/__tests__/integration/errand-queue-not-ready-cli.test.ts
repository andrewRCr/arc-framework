/** the queue passes over what is not ready through the real commands, and a person can still start it by its name */
import { expect, it } from "vitest";
import { readWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { entry } from "../helpers/inbox-harness.js";
import { seedQueue } from "../helpers/inbox-queue.js";
import { cliRows, repairCli, repairCliFixture } from "../helpers/repair-cli.js";
import { success } from "../helpers/store/suite-tools.js";
import { timeLimit } from "../helpers/time-limit.js";

const held = "11111111", ready = "22222222";
const members = [held, ready].map(id => ({ inbox: "project" as const, id }));

/** the project inbox with one entry that has this field and one without, both queued */
async function queued(field: string | null, protection: "full" | "partial" = "full") {
  const f = await repairCliFixture(protection), { store } = f.h.context, reference = f.h.fixture.reference("project-inbox/inbox");
  const saved = success(await store.list({ family: "project-inbox", kind: "project-inbox/inbox" }));
  const current = saved.status === "complete" ? saved.records[0] : undefined;
  if (current === undefined) throw new Error(`Expected ${reference.kind}`);
  const first = entry(held, "Held back").replace("- _Id:_", field === null ? "- _Id:_" : `- ${field}\n- _Id:_`);
  success(await store.write({ action: "put", reference: current.reference, expected: current.version, content: `## Inbox\n\n${first}\n\n${entry(ready, "Ready")}\n`, provenance: { verb: "edit", lifecycleAction: "edit" } }));
  await seedQueue(f.h.context, members);
  return f;
}

it.each([
  ["waits", "_Waits on:_ `9999-01-01`", "The entry waits: `9999-01-01` is not over yet."],
  ["needs a decision", "_Kind:_ `Decide`", "The entry needs a decision, because its kind is Decide."],
  ["needs a look", "_Waits on:_ the vendor's reply", "Whether the entry's wait is over is not known:"],
])("offers the next entry in place of one that %s, which a person still starts by its name", async (_case, field, reason) => {
  const f = await queued(field);
  expect(await repairCli(f, ["errand", "next", "--json"])).toMatchObject({ exitCode: 0, result: { state: "available", nextOffer: { key: `project:${ready}` },
    leftOut: [{ inbox: "project", id: held, reason: expect.stringContaining(reason) }] } });
  const opened = await repairCli(f, ["errand", "open", "by-name", "--from-inbox", `project:${held}`, "--json"]);
  expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 0, result: { outcome: "applied", identity: { originEntry: `project:${held}` } } });
  expect(await cliRows(f, "by-name")).toMatchObject([{ id: held }]);
  expect(await cliRows(f, "project")).toMatchObject([{ id: ready }]);
}, timeLimit("derived147790ms"));

it("passes over an entry that a partial Errand open in this clone holds, and names the Errand", async () => {
  const f = await queued(null, "partial");
  const opened = await repairCli(f, ["errand", "open", "in-place", "--from-inbox", `project:${held}`, "--json"]);
  expect(opened, JSON.stringify(opened)).toMatchObject({ exitCode: 0, result: { outcome: "applied" } });
  expect(await readWorktreeMarker(f.cwd)).toMatchObject({ kind: "present", marker: { originEntry: `project:${held}` } });
  await seedQueue(f.h.context, members);
  expect(await repairCli(f, ["errand", "next", "--json"])).toMatchObject({ exitCode: 0, result: { nextOffer: { key: `project:${ready}` },
    leftOut: [{ id: held, reason: expect.stringContaining("partial Errand in-place is open on it") }] } });
}, timeLimit("derived147790ms"));
