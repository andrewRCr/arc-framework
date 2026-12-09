/** Recoverable transient publication failures before and during the Errand push. */
import { rename } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { syncFixture, syncErrandRef, syncPut, seedAheadErrand } from "../helpers/store/sync-fixture.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { transientContent } from "../helpers/store/in-repo-substrates.js";
import { success } from "../helpers/store/suite-tools.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";

useInRepoStoreForEach();

describe("Store sync failure behavior", () => {
  it("maps a configured remote outage to unreachable and recovers after restoring the repository", async () => {
    const h = await syncFixture();
    success(await h.a.store.write(syncPut()));
    const away = `${h.origin}-away`;
    await rename(h.origin, away);
    try {
      const publishes = success(await h.a.store.push()).publishes;
      expect(publishes).toEqual([
        { status: "failed", families: ["work-item", "claims"], retryCount: 0, waitedMs: expect.any(Number), failure: expect.objectContaining({ code: "unreachable", class: "recoverable", cause: "error", remedy: { text: expect.any(String) } }) },
      ]);
    } finally { await rename(away, h.origin); }
    expect(success(await h.a.store.push()).publishes).toEqual([
      { status: "pushed", families: ["work-item", "claims"], retryCount: 0, waitedMs: expect.any(Number) },
    ]);
  });

  it("maps an outage on the reconciled Errand push to unreachable and recovers after repair", async () => {
    const h = await syncFixture();
    await seedAheadErrand(h);
    const other = recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: "beta" }));
    success(await h.b.store.write({ ...syncPut(), reference: other, content: transientContent(other) }));
    const remoteBefore = (await h.remote("git", ["rev-parse", syncErrandRef])).stdout;
    const away = `${h.origin}-away`;
    const base = h.a.ports.exec;
    let attempts = 0;
    let moved = false;
    h.a.ports.exec = async (command, args, options) => {
      if (args[0] === "push" && args.includes(syncErrandRef) && ++attempts === 2) {
        await rename(h.origin, away);
        moved = true;
      }
      return base(command, args, options);
    };
    try {
      expect(success(await h.a.store.push()).publishes).toEqual([
        { status: "failed", families: ["work-item", "claims"], retryCount: 0, waitedMs: expect.any(Number), failure: expect.objectContaining({ code: "unreachable", class: "recoverable", cause: "error" }) },
      ]);
      expect(moved).toBe(true);
    } finally { if (moved) await rename(away, h.origin); }
    expect(success(await h.a.store.push()).publishes).toEqual([
      { status: "pushed", families: ["work-item", "claims"], retryCount: 0, waitedMs: expect.any(Number) },
    ]);
    expect((await h.remote("git", ["rev-parse", syncErrandRef])).stdout).not.toBe(remoteBefore);
    expect((await h.remote("git", ["ls-tree", "--name-only", syncErrandRef])).stdout.trim().split("\n")).toEqual(["alpha", "beta"]);
  });
});
