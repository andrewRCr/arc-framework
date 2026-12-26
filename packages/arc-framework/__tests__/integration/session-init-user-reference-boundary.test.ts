import { expect, it, vi } from "vitest";
import { runHandlerAt } from "../helpers/handler.js";
import { dispatchRegisteredCli } from "../helpers/registered-cli.js";
import { readSessionFixture } from "../helpers/store/read-session-cli.js";

const readCheckoutIdentity = vi.hoisted(() => vi.fn());
vi.mock("../../src/lib/git/worktree-identity.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../src/lib/git/worktree-identity.js")>(),
  resolveWorktreeIdentity: readCheckoutIdentity,
}));

it("starts the session without the primary-only checks after the checkout identity probe rejects", async () => {
  const { root } = await readSessionFixture();
  readCheckoutIdentity.mockRejectedValueOnce(new Error("Could not read checkout identity"));
  const output = await runHandlerAt(root, async () => {
    await dispatchRegisteredCli(["--no-input", "--skip-projection", "status", "--session-init", "--json"]);
  }, { env: { FORCE_COLOR: "0" } });

  const envelope = JSON.parse(output.stdout) as Record<string, unknown>;
  expect(envelope).toMatchObject({ mode: "session-init", worktree: { ok: true, value: { identity: { kind: "unknown" } } } });
  for (const slot of ["sweep", "orphanBranchSweep", "errandSweep", "inboxState", "pausedWork", "userReferenceReconcile"]) {
    expect(envelope).not.toHaveProperty(slot);
  }
});
