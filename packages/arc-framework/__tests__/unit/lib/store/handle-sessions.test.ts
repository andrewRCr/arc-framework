/** a command's store handle goes on after a pull only when the capture taken after it shows the ended session's state */
import { expect, it } from "vitest";
import { createCommandStore, type CommandReadSession } from "../../../../src/lib/store/handle-sessions.js";
import type { Store } from "../../../../src/lib/store/index.js";
import { makeGitProcessError } from "../../../helpers/git-exec-fake.js";
import { createLifecycleHarness, lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";

const tipListing = makeGitProcessError({ command: "git", args: ["for-each-ref", "refs/arc/"], exitCode: 128,
  stderr: "fatal: unable to read refs" });

/** a session over the live store whose capture after a pull fails when `recapture` says so, as a failed tip listing does */
async function commandStore(options: { recapture: "fails" | "matches"; pull?: Store["pull"] }) {
  const h = createLifecycleHarness();
  const meta = await h.seedMeta("current");
  const live: Store = { capabilities: h.store.capabilities, read: input => h.store.read(input),
    write: input => h.store.write(input), list: input => h.store.list(input), batch: input => h.store.batch(input),
    version: () => h.store.version(), history: input => h.store.history(input), changes: input => h.store.changes(input),
    lookup: input => h.store.lookup(input), push: input => h.store.push(input), maintain: () => h.store.maintain(),
    pull: options.pull ?? (input => h.store.pull(input)) };
  const openSession = async (prior?: CommandReadSession): Promise<CommandReadSession> => {
    if (prior && options.recapture === "fails") throw tipListing;
    return { store: live, close: async () => {}, checkLocation: async () => {}, wrapExec: exec => exec,
      location: { commonDir: "/repository/.git", gitDir: null }, tipsWithHistory: new Map() };
  };
  const handle = createCommandStore(live, openSession);
  const rewrite = { action: "put" as const, reference: meta.reference, expected: meta.version, content: `${meta.content}\nEdited.\n`,
    placement: { kind: "active" as const }, provenance: { verb: "edit", lifecycleAction: "edit" } };
  return { handle, live, meta, rewrite };
}

it("stops the command when the capture after a pull fails, refusing later changes and failing the close", async () => {
  const f = await commandStore({ recapture: "fails" });
  lifecycleSuccess(await f.handle.store.read({ reference: f.meta.reference }));
  await expect(f.handle.store.pull()).rejects.toBe(tipListing);
  await expect(f.handle.store.write(f.rewrite)).rejects.toBe(tipListing);
  await expect(f.handle.store.pull()).rejects.toBe(tipListing);
  await expect(f.handle.close()).rejects.toBe(tipListing);
  expect(lifecycleSuccess(await f.live.read({ reference: f.meta.reference })).content).toBe(f.meta.content);
});

it("goes on after a failed pull whose capture shows the ended session's state", async () => {
  const failure = new Error("The state remote is unreachable");
  const f = await commandStore({ recapture: "matches", pull: async () => { throw failure; } });
  lifecycleSuccess(await f.handle.store.read({ reference: f.meta.reference }));
  await expect(f.handle.store.pull()).rejects.toBe(failure);
  expect(lifecycleSuccess(await f.handle.store.read({ reference: f.meta.reference })).content).toBe(f.meta.content);
  lifecycleSuccess(await f.handle.store.write(f.rewrite));
  await expect(f.handle.close()).resolves.toBeUndefined();
});
