/** an Errand whose record names an entry that has gone back to an inbox takes it again only by a move */
import { expect, it } from "vitest";
import { listErrandQueue } from "../../src/lib/inbox/queue.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { entry } from "../helpers/inbox-harness.js";
import { seedQueue, setQueue } from "../helpers/inbox-queue.js";
import { createInboxRaceHarness, raceWrites } from "../helpers/inbox-race.js";
import { listed, listedEntry } from "../helpers/inbox-route.js";
import { addBareRemote } from "../helpers/integration.js";
import { repairCli, repairCliFixture } from "../helpers/repair-cli.js";
import { success } from "../helpers/store/suite-tools.js";
import { timeLimit } from "../helpers/time-limit.js";

const id = "12345678";
type Command = "open" | "link";

/** an Errand that took the entry by a start or a link, whose owner then moved the entry back to its inbox */
async function putOut(command: Command, inbox: "personal" | "project", slug: string) {
  const f = await repairCliFixture(), h = await createInboxRaceHarness(), { store } = h.context, key = `${inbox}:${id}`;
  await h.inbox(inbox, entry(id));
  const run = async (...args: string[]) => {
    const result = await repairCli(f, args, { store });
    expect(result, args.join(" ") + result.stdout + result.stderr).toMatchObject({ exitCode: 0 });
  };
  const primary = async (): Promise<StoreRecord> => {
    const { reference } = success(await store.lookup({ kind: "slug", slug: SlugSchema.parse(slug) }));
    return success(await store.read({ reference }));
  };
  if (command === "link") {
    await run("errand", "open", slug, "--intent", "Investigate the concern", "--json");
    await run("errand", "link", slug, "--from-inbox", key, "--json");
  } else {
    await addBareRemote(f.cwd);
    await f.exec("git", ["push", "-u", "origin", "main"]);
    await run("errand", "open", slug, "--from-inbox", key, "--json");
    await f.exec("git", ["push", "-u", "origin", "HEAD"]);
    await run("errand", "leave", slug, "--state", "paused", "--json");
  }
  const { owner } = (await primary()).reference, list = owner.type === "work-item" ? owner.uid ?? slug : slug;
  await run("route", id, "--from", list, "--expected-version", (await listedEntry(h.context, list, id)).version, "--to", inbox,
    ...(inbox === "personal" ? ["--section", "Errand"] : []));
  return { f, h, key, list, primary, ask: ["errand", command, slug, "--from-inbox", key] };
}

/** the words of a command that a remedy prints */
function printed(remedy: string, verb: string): string[] {
  const command = new RegExp(`\`arc (${verb} [^\`]+)\``, "u").exec(remedy)?.[1];
  if (command === undefined) throw new Error(`No ${verb} to run in: ${remedy}`);
  return command.split(" ");
}

it.each([["open", "project", "put-back"], ["open", "personal", "put-back"], ["link", "project", "put-back"], ["link", "personal", "put-back"],
  ["link", "project", "project"]] as const)("refuses to %s for a %s entry that Errand %s no longer holds, until the printed move puts it back", async (command, inbox, slug) => {
  const { f, h, key, list, primary, ask } = await putOut(command, inbox, slug);
  await seedQueue(h.context, [{ inbox, id }]);
  const state = async () => ({ primary: await primary(), inbox: await listed(h.context, inbox), errand: await listed(h.context, list), queue: await listErrandQueue(h.context) });
  const before = await state(), { version } = await listedEntry(h.context, inbox, id);
  const race = raceWrites(h.context.store, { rival: async () => {} });
  for (const named of [[], ["--expected-version", version]]) {
    const queued = await repairCli(f, [...ask, ...named, "--json"], { store: race.store });
    expect(queued, JSON.stringify(queued)).toMatchObject({ exitCode: 1, result: { outcome: "refused", reason: "entry-not-held", errand: slug, foundVersion: version,
      condition: expect.stringContaining(key), remedy: { text: expect.stringMatching(/^Take it off the queue first: .*`arc errand queue set`/u) } } });
  }
  expect(race.writes).toEqual([]);
  expect(await state()).toEqual(before);

  expect(await setQueue(h.context, [])).toMatchObject({ state: "set" });
  const refused = await repairCli(f, [...ask, "--json"], { store: h.context.store });
  const { remedy: { text } } = refused.result as { remedy: { text: string } };
  expect(text).not.toContain("queue");
  const move = printed(text, "route");
  expect(move).toEqual(["route", id, "--from", inbox, "--expected-version", version, "--to", list]);
  const moved = await repairCli(f, move, { store: h.context.store });
  expect(moved.stdout + moved.stderr).toContain(id);
  expect(await listed(h.context, inbox)).toEqual([]);
  const resumed = await repairCli(f, [...printed(text, "errand"), "--json"], { store: h.context.store });
  expect(resumed, JSON.stringify(resumed)).toMatchObject({ exitCode: 0, result: { outcome: command === "open" ? "applied" : "idempotent",
    originEntry: key, identity: { state: "open" } } });
  expect((await listed(h.context, list)).map(row => row.id)).toContain(id);
}, timeLimit("derived147790ms"));
