/** In-repo pull configuration and interim-backend maintenance. */
import { describe, expect, it } from "vitest";
import { syncFixture } from "../helpers/store/sync-fixture.js";
import { trackedWriteFixture } from "../helpers/store/tracked-write-fixture.js";
import { success } from "../helpers/store/suite-tools.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";

useInRepoStoreForEach();

describe("repository store pull", () => {
  it("reports no pulls with a configured identity and remote", async () => {
    const h = await syncFixture();
    expect(success(await h.a.store.pull())).toEqual({ states: [], pulls: [] });
  });
  it.each(["no-remote", "no-identity"] as const)("reports %s without fetching", async (state) => {
    const h = await trackedWriteFixture();
    h.ports.identity = async () => state === "no-identity" ? null : SlugSchema.parse("andrew");
    h.ports.remote = async () => state === "no-remote" ? null : "origin";
    h.ports.exec = async () => { throw new Error("No Git call should be needed"); };
    const result = success(await h.store.pull());
    expect(result.pulls).toEqual([]);
    expect(result.states).toMatchObject([{ status: state, ...(state === "no-identity" ? { families: ["personal"] } : {}) }]);
  });
  it("reports no maintenance measurements on the interim backend", async () => {
    const h = await trackedWriteFixture();
    expect(success(await h.store.maintain())).toEqual({ measurements: null });
  });
});
