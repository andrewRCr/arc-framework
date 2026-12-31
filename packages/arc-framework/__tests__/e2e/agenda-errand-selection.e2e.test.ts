/** A picked personal capture starts at the version the picker showed. */
import { join } from "node:path";
import { expect, it } from "vitest";
import { assertSessionInitAgenda } from "../../src/commands/agenda/schema.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { capture, errandRepository, listCapture, personalInbox, resultJson, type ErrandRepository } from "../helpers/store-errand-fixture.js";
import { readStoreRecord, seedStore } from "../helpers/store/seed-store.js";
import { runArcNoTty, type RunResult } from "./helpers.js";
import { timeLimit } from "../helpers/time-limit.js";

const id = "12345678", key = `personal:${id}`;
const personal = (title: string): string => `## Errand\n\n${capture(title, id)}`;

function run(repo: ErrandRepository, args: string[]): Promise<RunResult> {
  // keep projection timing notices on stderr so the result remains JSON
  return runArcNoTty(["--no-input", ...args], repo.root, { env: { FORCE_COLOR: undefined } });
}

async function compile(repo: ErrandRepository, args: string[]) {
  const agenda = resultJson(await run(repo, args));
  assertSessionInitAgenda(agenda);
  return agenda.steps.at(-1);
}

async function pick(repo: ErrandRepository, title: string): Promise<string[]> {
  const offer = await compile(repo, ["agenda", "session-init", "--errand", "--json"]);
  if (offer?.type !== "offer") throw new Error("Expected the personal Errand picker");
  const choice = offer.choices.find(choice => choice.kind === "signal" && choice.value === key);
  expect(choice?.label).toBe(`${title} (${key})`);
  if (choice?.kind !== "signal") throw new Error("Expected the capture choice");
  return choice.recompile.slice(1);
}

async function openArgs(repo: ErrandRepository, selection: string[], version: string): Promise<string[]> {
  const launch = await compile(repo, selection);
  expect(launch).toMatchObject({ type: "fragment", args: { fromInbox: key, expectedVersion: version } });
  if (launch?.type !== "fragment") throw new Error("Expected a launch fragment");
  expect(launch.args).not.toHaveProperty("fromOffer");
  return ["errand", "open", "selected-capture", "--from-inbox", String(launch.args.fromInbox),
    "--expected-version", String(launch.args.expectedVersion), "--json"];
}

it("refuses an older pick after newer edits arrive, then shows and starts the updated concern", async () => {
  const repo = await errandRepository();
  await repo.put(personalInbox, personal("Original concern"), (await repo.read(personalInbox)).version);
  const version = (await listCapture(repo, "personal")).version, selection = await pick(repo, "Original concern");
  const refspec = "refs/arc/user/test-user/personal:refs/arc/user/test-user/personal";
  const peer = join(repo.root, ".git", "picker-peer"), identity = SlugSchema.parse("test-user");
  await repo.git(["push", "origin", refspec]);
  await repo.git(["clone", repo.remote, peer]);
  await repo.git(["config", "user.name", "Picker peer"], peer);
  await repo.git(["config", "user.email", "picker@example.test"], peer);
  await repo.git(["fetch", "origin", refspec], peer);

  const peerEdit = async (title: string): Promise<void> => {
    const previous = await readStoreRecord(peer, identity, personalInbox);
    await seedStore(peer, identity, [{ reference: personalInbox, expected: previous.version, content: personal(title) }]);
    await repo.git(["push", "origin", refspec], peer);
  };
  await peerEdit("Edited before recompile");
  const staleOpen = await openArgs(repo, selection, version);
  expect((await repo.read(personalInbox)).content).toContain("Edited before recompile");
  await peerEdit("Updated concern");

  expect(resultJson(await run(repo, staleOpen), 1)).toMatchObject({
    outcome: "refused", reason: "changed-entry", foundVersion: expect.any(String),
    remedy: { text: expect.stringContaining("arc inbox personal") },
  });
  expect((await repo.read(personalInbox)).content).toContain("Updated concern");
  const current = (await listCapture(repo, "personal")).version;
  expect(current).not.toBe(version);
  const currentOpen = await openArgs(repo, await pick(repo, "Updated concern"), current);
  expect(resultJson(await run(repo, currentOpen))).toMatchObject({ outcome: "applied", identity: { originEntry: key } });
  expect((await repo.read(personalInbox)).content).not.toContain("Updated concern");
}, timeLimit("derived221684ms"));
