/** Real remote outcomes retained beside the repository fixture's named sync limitations. */
import { describe, expect, it } from "vitest";
import { createInRepoFixture } from "../helpers/store/in-repo-fixture.js";
import { inRepoRemote } from "../helpers/store/in-repo-remote.js";
import { syncErrandRef, syncPut, syncErrand } from "../helpers/store/sync-fixture.js";
import { seed, success, update } from "../helpers/store/suite-tools.js";
import { makeGitExec } from "../helpers/integration.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/index.js";
import { transientContent } from "../helpers/store/in-repo-substrates.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";

// The repository fixture's synchronization is the in-repo implementation's.
useInRepoStoreForEach();

describe("repository fixture existing sync behavior", () => {
  it("publishes every transient role to the actual remote", async () => {
    const fixture = await createInRepoFixture();
    const remote = fixture.remote(true);
    if (!remote) throw new Error("Expected an actual remote store");
    const records = [];
    for (const kind of ["work-item/record", "claims/groom", "claims/housekeep"] as const) records.push(await seed(fixture, fixture.reference(kind)));
    expect(success(await fixture.store.push()).publishes).toEqual([
      { status: "pushed", families: ["work-item", "claims"], retryCount: 0, waitedMs: expect.any(Number) },
    ]);
    for (const record of records) expect(success(await remote.read({ reference: record.reference })).content).toBe(record.content);
  });

  it("retains pushed on repeated unchanged Errand pushes", async () => {
    const h = await inRepoRemote();
    h.remote(true);
    success(await h.a.store.write(syncPut()));
    const remote = makeGitExec(h.origin);
    const errandTip = (await remote("git", ["rev-parse", syncErrandRef])).stdout;
    for (let repetition = 0; repetition < 2; repetition++) {
      expect(success(await h.a.store.push()).publishes).toEqual([
        { status: "pushed", families: ["work-item", "claims"], retryCount: 0, waitedMs: expect.any(Number) },
      ]);
      expect((await remote("git", ["rev-parse", syncErrandRef])).stdout).toBe(errandTip);
    }
  });

  it("reconciles after only the remote edits an existing transient entry", async () => {
    const fixture = await createInRepoFixture();
    const remote = fixture.remote(true);
    if (!remote) throw new Error("Expected an actual remote store");
    const local = await seed(fixture, fixture.reference("work-item/record"));
    const base = success(await remote.read({ reference: local.reference }));
    const changed = fixture.content(local.reference, "changed");
    success(await remote.write(update(fixture, base, changed)));
    expect(success(await fixture.store.push()).publishes).toEqual([{ status: "reconciled", families: ["work-item", "claims"], retryCount: 0, waitedMs: expect.any(Number) }]);
    expect(success(await fixture.store.read({ reference: local.reference })).content).toBe(changed);
    expect(success(await remote.read({ reference: local.reference })).content).toBe(changed);
  });

  it("reconciles disjoint transient entries into both local and remote snapshots", async () => {
    const h = await inRepoRemote();
    success(await h.a.store.write(syncPut()));
    h.remote(true);
    const other = recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: "beta" }));
    const content = transientContent(other);
    success(await h.b.store.write({ ...syncPut(), reference: other, content }));
    expect(success(await h.a.store.push()).publishes).toEqual([{ status: "reconciled", families: ["work-item", "claims"], retryCount: 0, waitedMs: expect.any(Number) }]);
    expect(success(await h.a.store.read({ reference: syncErrand })).content).toBe(syncPut().content);
    expect(success(await h.a.store.read({ reference: other })).content).toBe(content);
    expect((await makeGitExec(h.origin)("git", ["ls-tree", "--name-only", syncErrandRef])).stdout.split("\n").sort()).toEqual(["alpha", "beta"]);
    expect(success(await h.remoteStore.read({ reference: other })).content).toBe(content);
    expect(success(await h.remoteStore.read({ reference: syncErrand })).content).toBe(syncPut().content);
  });
});
