/** Cached initialized repositories must match the store selected by the next CLI invocation. */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, it, onTestFinished, vi, type TestContext } from "vitest";
import { IN_REPO_STORE_OVERRIDE } from "../../src/lib/store/selection.js";
import { initializedRepository } from "../helpers/initialized-repository.js";
import * as preparedRepository from "../helpers/prepared-repository.js";
import { cleanupTempDir } from "./helpers.js";

it("keeps empty-override and in-repo initialization templates separate", async () => {
  onTestFinished(() => { vi.unstubAllEnvs(); });
  vi.stubEnv(IN_REPO_STORE_OVERRIDE, "");
  const ref = await initializedRepository("initialized");
  onTestFinished(() => cleanupTempDir(ref));
  expect(existsSync(join(ref, ".git", "arc", "store"))).toBe(true);

  vi.stubEnv(IN_REPO_STORE_OVERRIDE, "1");
  const inRepo = await initializedRepository("initialized");
  onTestFinished(() => cleanupTempDir(inRepo));
  expect(existsSync(join(inRepo, ".git", "arc", "store")), "in-repo fixture contains a ref store").toBe(false);
});

function committedCopy(context: TestContext, store: "ref" | "in-repo"): Promise<string> {
  const copy = initializedRepository("initialized-and-committed", { store });
  context.onTestFinished(() => copy.then(cleanupTempDir, () => {}));
  return copy;
}

it("builds each template for its requested store across a process override switch", async (context) => {
  context.onTestFinished(() => { vi.unstubAllEnvs(); });
  vi.stubEnv(IN_REPO_STORE_OVERRIDE, "");
  const refBuild = committedCopy(context, "ref");
  vi.stubEnv(IN_REPO_STORE_OVERRIDE, "1");
  const inRepoBuild = committedCopy(context, "in-repo");

  // both builds have yielded at repository creation and still have their CLI and hooks to run
  vi.stubEnv(IN_REPO_STORE_OVERRIDE, "");
  const [ref, inRepo] = await Promise.all([refBuild, inRepoBuild]);
  expect(existsSync(join(ref, ".git", "arc", "store"))).toBe(true);
  expect(existsSync(join(inRepo, ".git", "arc", "store")), "in-repo fixture contains a ref store").toBe(false);
  expect(process.env[IN_REPO_STORE_OVERRIDE]).toBe("");
});

it("copies both cached store templates in a later case", async (context) => {
  const prepare = vi.spyOn(preparedRepository, "prepareRepositoryTemplate");
  context.onTestFinished(() => { prepare.mockRestore(); });
  context.onTestFinished(() => { vi.unstubAllEnvs(); });
  vi.stubEnv(IN_REPO_STORE_OVERRIDE, "1");

  const [ref, inRepo] = await Promise.all([committedCopy(context, "ref"), committedCopy(context, "in-repo")]);
  expect(prepare).not.toHaveBeenCalled();
  expect(existsSync(join(ref, ".git", "arc", "store"))).toBe(true);
  expect(existsSync(join(inRepo, ".git", "arc", "store")), "in-repo fixture contains a ref store").toBe(false);
});
