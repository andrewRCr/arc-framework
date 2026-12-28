/** A move of the store waits while lost saves are unsettled, whichever command starts or resumes it, and loses none of them. */
import { expect, it } from "vitest";
import { createRefStore, type StateVersion, type Store, type StoreMigrateResult } from "../../src/lib/store/index.js";
import { followFixture } from "../helpers/store/follow.js";
import { invokeStoreMigrate } from "../helpers/store/migrate-command.js";
import { invokeStoreRemote } from "../helpers/store/remote-command.js";
import { switchFixture } from "../helpers/store/remote-move.js";
import { follow, look } from "../helpers/store/rollback.js";
import { success } from "../helpers/store/suite-tools.js";

const ref = "refs/arc/user/andrew/personal", TIMEOUT_MS = process.platform === "win32" ? 240_000 : 60_000;
const stopped = { status: "refused", refusal: { code: "store", refusal: { code: "record-rolled-back", refs: [ref] } } };

/** Move the personal record back a save outside ARC, notice it, and return the report's commands. */
async function lose(side: { git: (args: string[]) => Promise<{ stdout: string }> }, store: Store): Promise<string> {
  const from: StateVersion = success(await store.version());
  await side.git(["update-ref", ref, `${ref}^`]);
  const { refusal } = await look(store, from);
  if (!refusal) throw new Error("The loss was not noticed");
  return refusal.remedy.text;
}

it.each([["backing", "code"], ["code", "backing"], ["code", "upstream"]] as const)(
  "stops a move from %s to %s before it copies anything, then carries the restored saves", async (source, destination) => {
  const h = await switchFixture(source, destination), remedy = await lose(h.a, h.store);
  const received = async (): Promise<string> => (await h.a.exec("git", [`--git-dir=${h.destinationDirectory}`, "for-each-ref"])).stdout;
  for (const args of [["--to", h.to, "--trial"], ["--to", h.to]]) expect(await invokeStoreMigrate(args, h.ports)).toMatchObject(stopped);
  expect(await received()).toBe("");
  await follow(h.a, remedy, "Restore");
  expect(await invokeStoreMigrate(["--to", h.to], h.ports)).toMatchObject({ status: "ok" });
  expect(success(await h.store.read({ reference: h.pending })).content).toBe("Pending local state.\n");
}, TIMEOUT_MS);

it("stops a resumed move that has not switched yet, and finishes it once the loss is settled", async () => {
  const h = await switchFixture("backing", "code");
  await expect(invokeStoreMigrate(["--to", h.to], { ...h.ports, migrateStep: async (step) => { if (step === "remote.switch") throw new Error("Paused"); } }))
    .rejects.toThrow("Paused");
  const remedy = await lose(h.a, h.store), resume = (): Promise<StoreMigrateResult> => invokeStoreMigrate([], h.ports);
  expect(await resume()).toMatchObject(stopped);
  await follow(h.a, remedy, "Restore");
  expect(await resume()).toMatchObject({ status: "ok" });
  expect(success(await h.store.read({ reference: h.pending })).content).toBe("Pending local state.\n");
}, TIMEOUT_MS);

it("stops following a teammate's move, and follows it once the loss is settled", async () => {
  const { follower } = await followFixture(undefined, "code"), remedy = await lose(follower, follower.store);
  const accept = async () => (await invokeStoreRemote(["backing", "push", "--json"], { cwd: follower.root, ports: follower.ports })).result;
  expect(await accept()).toMatchObject(stopped);
  await follow(follower, remedy, "Restore");
  expect(await accept()).toMatchObject({ status: "ok", result: { layout: "separate" } });
  expect(success(await follower.store.read({ reference: follower.unpublished })).content).toBe("Unpublished follower data.\n");
}, TIMEOUT_MS);

it.each([["backing", "code"], ["code", "backing"]] as const)(
  "carries a loss noticed during a move from %s to %s into the new store, where the next command reports it", async (source, destination) => {
  const h = await switchFixture(source, destination), store = createRefStore(h.ports);
  let remedy = "";
  expect(await invokeStoreMigrate(["--to", h.to], { ...h.ports, migrateStep: async (step) => {
    if (step === "layout.build") remedy = await lose(h.a, store);
  } })).toMatchObject({ status: "ok" });
  expect(remedy).not.toBe("");
  const { refusal } = await look(store, null);
  expect(refusal).toMatchObject({ code: "record-rolled-back", refs: [ref] });
  await follow(h.a, refusal?.remedy.text ?? "", "Restore");
  expect((await look(store, null)).refusal).toBeNull();
  expect(success(await store.read({ reference: h.pending })).content).toBe("Pending local state.\n");
}, TIMEOUT_MS);
