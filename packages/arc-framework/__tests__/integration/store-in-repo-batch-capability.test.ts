/** In-repository command composition keeps single-read failure handling. */
import { expect, it, onTestFinished, vi } from "vitest";
import { createPersonalCommandStore } from "../../src/lib/store/personal-command-store.js";
import { IN_REPO_STORE_OVERRIDE } from "../../src/lib/store/selection.js";

type Backend = typeof import("../../src/lib/store/in-repo/backend.js");
const build = vi.hoisted(() => vi.fn<Backend["createInRepoBackend"]>());
vi.mock("../../src/lib/store/in-repo/backend.js", async importOriginal => {
  const actual = await importOriginal<Backend>();
  return { ...actual, createInRepoBackend: build.mockImplementation(actual.createInRepoBackend) };
});

it("offers neither batch operation on the in-repository backend or its personal command view", async () => {
  vi.stubEnv(IN_REPO_STORE_OVERRIDE, "1");
  onTestFinished(() => { vi.unstubAllEnvs(); });
  const exec = vi.fn(async () => { throw new Error("Unexpected Git call"); });
  const store = createPersonalCommandStore("/unused", exec, "test-user");
  expect(store.capabilities.stateOffBranch).toBe(false);
  expect(store).not.toHaveProperty("readMany");
  expect(store).not.toHaveProperty("lookupSlugs");
  expect(await store.maintain()).toMatchObject({ status: "ok" });
  expect(build).toHaveBeenCalledTimes(1);
  const backend = build.mock.results[0]?.value;
  expect(backend).toBeDefined();
  expect(backend).not.toHaveProperty("readMany");
  expect(backend).not.toHaveProperty("lookupSlugs");
  expect(exec).not.toHaveBeenCalled();
});
