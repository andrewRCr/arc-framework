/** refusals that take precedence over copy questions */

import { expect, it, vi } from "vitest";
import { handleStoreMigrate } from "../../src/commands/store-migrate.js";
import { handleStoreRemote } from "../../src/commands/store-remote.js";
import { writeBackingRepository } from "../../src/lib/config/status-reader.js";
import type { PromptRenderer } from "../../src/lib/command-input/prompter.js";
import { makeInteractionContext } from "../helpers/interaction-context.js";
import { followFixture } from "../helpers/store/follow.js";
import { personalTimeout } from "../helpers/store/personal-publication.js";
import { switchFixture } from "../helpers/store/remote-move.js";

it.each([false, true])("refuses a copy to the source before asking for confirmation (leave-source=%s)", async leaveSource => {
  const h = await switchFixture("backing", "backing");
  const { confirm, overrides } = observeQuestions();
  const result = await handleStoreMigrate({ to: "backing", leaveSource }, makeInteractionContext(), { ...overrides, ports: h.ports });
  expect(result).toMatchObject({ status: "refused", refusal: { code: "request-invalid", condition: expect.stringMatching(/same state remote|old source/u) } });
  expect(confirm).not.toHaveBeenCalled();
}, personalTimeout);

it("refuses a stale backing pointer before asking for confirmation", async () => {
  const { follower, origin } = await followFixture(undefined, "backing");
  const { confirm, overrides } = observeQuestions();
  const run = (role: "read" | "push") => handleStoreRemote("backing", role, {}, makeInteractionContext(), { ...overrides, ports: follower.ports });
  expect(await run("read")).toMatchObject({ status: "ok" });
  expect(await run("push")).toMatchObject({ status: "ok" });
  await writeBackingRepository(follower.root, origin);
  expect(await run("push")).toMatchObject({ status: "refused", refusal: { code: "moved" } });
  expect(confirm).not.toHaveBeenCalled();
}, personalTimeout);

function observeQuestions() {
  const unexpected = async (): Promise<never> => { throw new Error("Unexpected prompt form"); };
  const confirm = vi.fn<PromptRenderer["confirm"]>(async () => ({ kind: "answered", value: false }));
  const promptRenderer: PromptRenderer = { confirm, text: unexpected, select: unexpected, multiselect: unexpected };
  return { confirm, overrides: { promptRenderer, write: () => {}, setExitCode: () => {} } };
}
