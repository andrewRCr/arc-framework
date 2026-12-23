import { expect, it, vi } from "vitest";
import { runHandlerAt } from "../helpers/handler.js";
import { dispatchRegisteredCli } from "../helpers/registered-cli.js";
import { readSessionFixture } from "../helpers/store/read-session-cli.js";

const readCheckoutIdentity = vi.hoisted(() => vi.fn());
vi.mock("../../src/lib/git/worktree-identity.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../src/lib/git/worktree-identity.js")>(),
  resolveWorktreeIdentity: readCheckoutIdentity,
}));

it("prints no session-init envelope after the checkout identity probe rejects", async () => {
  const { root } = await readSessionFixture();
  readCheckoutIdentity.mockRejectedValueOnce(new Error("Could not read checkout identity"));
  let failure: unknown;
  const output = await runHandlerAt(root, async () => {
    try {
      await dispatchRegisteredCli(["--no-input", "--skip-projection", "status", "--session-init", "--json"]);
    } catch (error) {
      failure = error;
    }
  }, { env: { FORCE_COLOR: "0" } });

  expect(output.stdout).toBe("");
  expect(failure).toMatchObject({ code: "session-envelope.invalid", message: expect.stringMatching(/errandSweep:.+inboxState:/u) });
});
