/** publication choices for moves and follows over real receivers */

import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { handleStoreMigrate } from "../../src/commands/store-migrate.js";
import { handleStoreRemote } from "../../src/commands/store-remote.js";
import { writeBackingRepository } from "../../src/lib/config/status-reader.js";
import type { PromptRenderer } from "../../src/lib/command-input/prompter.js";
import { runStoreMigrate, runStoreRemote } from "../../src/lib/store/index.js";
import { runStorePersonal } from "../../src/lib/store/personal-command.js";
import { makeInteractionContext } from "../helpers/interaction-context.js";
import { followFixture } from "../helpers/store/follow.js";
import { personalRef, personalTimeout } from "../helpers/store/personal-publication.js";
import { switchFixture } from "../helpers/store/remote-move.js";
import { success } from "../helpers/store/suite-tools.js";

const silent = { write: () => {}, setExitCode: () => {} };

it("asks once for a remote copy, keeps the local edit and leaves the answer set to keep", async () => {
  const h = await switchFixture();
  expect(await runStorePersonal(h.ports, { choice: "keep" })).toMatchObject({ status: "ok" });
  const questions = vi.fn<(message: string) => Promise<void>>(async () => {});
  const renderer = confirmCopy(questions);
  const result = await handleStoreMigrate({ to: h.to }, makeInteractionContext(), { ...silent, ports: h.ports, promptRenderer: renderer });
  expect(result).toMatchObject({ status: "ok" });
  expect(questions).toHaveBeenCalledExactlyOnceWith(`Copy published state to ${h.destinationDirectory}? Everything this clone last saw at the old home for everyone, including inbox, working memory, notes, queue, claims and direction with earlier versions and deleted entries, goes there. So does state that arrives at the old home during the move or before another clone follows it. ARC couldn't tell who can read what you publish there.`);
  expect(success(await h.store.push()).personalHeld).toMatchObject({ reason: "keep" });
  expect(success(await h.store.read({ reference: h.pending })).content).toBe("Pending local state.\n");
  expect((await h.a.exec("git", [`--git-dir=${h.destinationDirectory}`, "rev-parse", personalRef])).stdout.trim()).toBe(h.sourcePersonal);
}, personalTimeout);

it("follows the moved store while retaining a kept edit without asking about a copy", async () => {
  const { follower, destinationDirectory, sourcePersonal } = await followFixture();
  expect(await runStorePersonal(follower.ports, { choice: "keep" })).toMatchObject({ status: "ok" });
  expect(await runStoreMigrate(follower.ports)).toMatchObject({ status: "designation-needed" });
  expect(await runStoreRemote(follower.ports, { remote: "backing", role: "push" })).toMatchObject({ status: "ok" });
  const result = success(await follower.store.push());
  expect(result.personalHeld).toMatchObject({ reason: "keep" });
  expect(success(await follower.store.read({ reference: follower.unpublished })).content).toBe("Unpublished follower data.\n");
  expect((await follower.exec("git", [`--git-dir=${destinationDirectory}`, "rev-parse", personalRef])).stdout.trim()).toBe(sourcePersonal);
}, personalTimeout);

it("takes explicit copy authority in no-input mode and skips the question for a trial", async () => {
  const h = await switchFixture();
  const noInput = makeInteractionContext({ noInput: true });
  const question = vi.fn<(message: string) => Promise<void>>(async () => {});
  const io = { ...silent, ports: h.ports, promptRenderer: confirmCopy(question) };
  expect(await handleStoreMigrate({ to: h.to, trial: true }, makeInteractionContext(), io)).toMatchObject({ status: "ok" });
  expect(question).not.toHaveBeenCalled();
  expect(await handleStoreMigrate({ to: h.to }, noInput, io)).toMatchObject({ status: "refused", refusal: { code: "personal-answer-required" } });
  expect(await handleStoreMigrate({ to: h.to, personal: "publish" }, noInput, io)).toMatchObject({ status: "ok" });
  expect(question).not.toHaveBeenCalled();
  expect(success(await h.store.push()).personalHeld).toMatchObject({ reason: "unanswered", address: h.destinationDirectory });
}, personalTimeout);

it("checks the copy address after the move question", async () => {
  const h = await switchFixture("code", "upstream"), other = join(h.a.root, "another.git");
  await h.a.git(["init", "--bare", other]);
  const renderer = confirmCopy(async () => { await h.a.exec("git", ["remote", "set-url", "--push", "upstream", other]); });
  const result = await handleStoreMigrate({ to: h.to }, makeInteractionContext(), { ...silent, ports: h.ports, promptRenderer: renderer });
  expect(result).toMatchObject({ status: "refused", refusal: { code: "personal-answer-required",
    condition: "The move's state push address changed while the question was open." } });
  for (const destination of [other, h.destinationDirectory]) {
    expect((await h.a.exec("git", [`--git-dir=${destination}`, "for-each-ref", "refs/arc/"])).stdout).toBe("");
  }
}, personalTimeout);

it.each(["leave-source", "remote"] as const)("requires an answer for a %s copy to backing", async command => {
  const h = await switchFixture("backing", "backing");
  await writeBackingRepository(h.a.root, h.destinationDirectory);
  const io = { ...silent, ports: h.ports };
  const invoke = (personal?: "publish") => command === "leave-source"
    ? handleStoreMigrate({ leaveSource: true, to: "backing", personal }, makeInteractionContext({ noInput: true }), io)
    : handleStoreRemote("backing", "push", { personal }, makeInteractionContext({ noInput: true }), io);
  expect(await invoke()).toMatchObject({ status: "refused", refusal: { code: "personal-answer-required" } });
  expect(await invoke("publish")).toMatchObject({ status: "ok" });
  expect((await h.a.exec("git", [`--git-dir=${h.destinationDirectory}`, "rev-parse", personalRef])).stdout.trim()).toBe(h.sourcePersonal);
  expect(success(await h.store.push()).personalHeld).toMatchObject({ reason: "unanswered", address: h.destinationDirectory });
}, personalTimeout);

function confirmCopy(observe: (message: string) => Promise<void>): PromptRenderer {
  return {
    confirm: async (_context, question) => {
      expect(question.initialValue).toBe(false);
      await observe(question.message);
      return { kind: "answered", value: true };
    },
    text: async () => { throw new Error("Unexpected text question"); },
    select: async () => { throw new Error("Unexpected select question"); },
    multiselect: async () => { throw new Error("Unexpected multiselect"); },
  };
}
