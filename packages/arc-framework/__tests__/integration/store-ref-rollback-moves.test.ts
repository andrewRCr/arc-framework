/** A move of the store waits while lost saves are unsettled, whichever command starts or resumes it, and loses none of them. */
import { join } from "node:path";
import { expect, it } from "vitest";
import { AdvisoryLockTimeoutError } from "../../src/lib/advisory-lock.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { createRefStore, type StateVersion, type Store, type StoreMigrateResult } from "../../src/lib/store/index.js";
import { followFixture } from "../helpers/store/follow.js";
import { invokeStoreMigrate } from "../helpers/store/migrate-command.js";
import { invokeStoreRemote } from "../helpers/store/remote-command.js";
import { seedProjection } from "../helpers/store/projection/seeded-projection.js";
import { productionStore, switchFixture } from "../helpers/store/remote-move.js";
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

it.each([["backing", "code", "a linked worktree", "Restore"], ["code", "backing", "the primary checkout", "Or keep"]] as const)(
  "stops a move from %s to %s for a loss that only %s could notice", async (source, destination, holder, answer) => {
  const h = await switchFixture(source, destination), linked = join(h.a.root, "linked");
  await h.a.exec("git", ["worktree", "add", "--detach", linked, "HEAD"]);
  await seedProjection({ store: h.store, files: [], identity: SlugSchema.parse("andrew"), checkout: holder === "a linked worktree" ? linked : h.a.root });
  const lost = (await h.a.git(["rev-parse", ref])).stdout.trim();
  await h.a.git(["update-ref", ref, `${ref}^`]);
  const refused = await invokeStoreMigrate(["--to", h.to], h.ports);
  expect(refused).toMatchObject(stopped);
  if (refused.status !== "refused" || refused.refusal.code !== "store") throw new Error("The move did not stop");
  await follow(h.a, refused.refusal.refusal.remedy.text, answer);
  expect(await invokeStoreMigrate(["--to", h.to], h.ports)).toMatchObject({ status: "ok" });
  const moved = productionStore(h.a).store, read = await moved.read({ reference: h.pending });
  if (answer === "Restore") expect(success(read).content).toBe("Pending local state.\n");
  else expect(read).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
  const directory = destination === "backing" ? [`--git-dir=${join(h.a.root, ".git", "arc", "store")}`] : [];
  expect((await h.a.exec("git", [...directory, "for-each-ref", "--format=%(objectname)", "refs/arc-kept/"])).stdout).toBe(answer === "Restore" ? "" : lost);
}, TIMEOUT_MS);

it.each([["backing", "code"], ["code", "backing"]] as const)(
  "makes a checkout that looks for losses wait for a move from %s to %s, then look at the store it left", async (source, destination) => {
  const h = await switchFixture(source, destination), store = createRefStore(h.ports), from = success(await store.version());
  let looking: Promise<unknown> | undefined, looked = false;
  expect(await invokeStoreMigrate(["--to", h.to], { ...h.ports, migrateStep: async (step) => {
    if (step === "layout.delete") expect(looked).toBe(false);
    if (step !== "layout.record") return;
    // the copy is made, so the moved store keeps what this rollback loses in the old one
    await h.a.git(["update-ref", ref, `${ref}^`]);
    const to = success(await store.version());
    looking = store.rollbacks?.({ from, to }).finally(() => { looked = true; });
  } })).toMatchObject({ status: "ok" });
  expect(await looking).toMatchObject({ status: "ok", result: { refusal: null } });
  expect(success(await store.read({ reference: h.pending })).content).toBe("Pending local state.\n");
}, TIMEOUT_MS);

it("refuses to go on past a possible loss while a move holds the store", async () => {
  const h = await switchFixture("backing", "code"), from = success(await h.store.version());
  await h.a.git(["update-ref", ref, `${ref}^`]);
  const held = createRefStore({ ...h.ports, lock: async (name, waitMs) => {
    if (name === "layout") throw new AdvisoryLockTimeoutError("layout.lock", 10);
    return h.ports.lock(name, waitMs);
  } });
  const to = success(await held.version());
  expect(await held.rollbacks?.({ from, to })).toMatchObject({ status: "refused", refusal: { code: "lock-held", lock: "layout.lock" } });
  expect((await look(h.store, from)).refusal).toMatchObject({ code: "record-rolled-back", refs: [ref] });
}, TIMEOUT_MS);
