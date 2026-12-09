/** In-repo publication before and after identity configuration. */
import { describe, expect, it } from "vitest";
import { syncFixture, syncErrandRef, seedAheadErrand } from "../helpers/store/sync-fixture.js";
import { success } from "../helpers/store/suite-tools.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";

useInRepoStoreForEach();

describe("Store transient publication", () => {
  it("reports no identity with a configured remote, preserves refs, and recovers after configuration", async () => {
    const h = await syncFixture();
    const remoteErrandBefore = await seedAheadErrand(h);
    const localErrandBefore = (await h.a.exec("git", ["rev-parse", syncErrandRef])).stdout;
    await h.a.exec("git", ["config", "--unset", "arc.identity"]);
    await h.a.exec("git", ["config", "user.name", ""]);
    const before = (await h.remote("git", ["show-ref"])).stdout;
    expect(success(await h.a.store.push())).toEqual({ states: [{ status: "no-identity", families: ["work-item", "claims"], remedy: { text: expect.stringContaining("arc.identity") } }], pulls: [], publishes: [] });
    expect((await h.remote("git", ["show-ref"])).stdout).toBe(before);
    expect((await h.a.exec("git", ["rev-parse", syncErrandRef])).stdout).toBe(localErrandBefore);
    expect((await h.a.exec("git", ["for-each-ref", "--format=%(refname)", "refs/notes/arc/user/andrew"])).stdout).toBe("");
    await h.a.exec("git", ["config", "arc.identity", "andrew"]);
    await h.a.exec("git", ["config", "user.name", "Clone A"]);
    expect(success(await h.a.store.push()).publishes).toEqual([
      { status: "pushed", families: ["work-item", "claims"], retryCount: 0, waitedMs: expect.any(Number) },
    ]);
    expect((await h.remote("git", ["rev-parse", syncErrandRef])).stdout).not.toBe(remoteErrandBefore);
  });
});
