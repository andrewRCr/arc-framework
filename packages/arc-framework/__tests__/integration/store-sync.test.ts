/** In-repo publication: independent configuration states, and the configured push of the transient families alone. */
import { describe, expect, it } from "vitest";
import { trackedWriteFixture } from "../helpers/store/tracked-write-fixture.js";
import { success } from "../helpers/store/suite-tools.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { RecordReferenceSchema } from "../../src/lib/store/identity.js";
import { addBareRemote } from "../helpers/integration.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";

describe("repository store sync", () => {
  useInRepoStoreForEach();
  it("reports absent identity and origin independently without changing refs", async () => {
    const h = await trackedWriteFixture();
    await h.exec("git", ["commit", "--allow-empty", "-m", "Initialize"]);
    const before = (await h.exec("git", ["show-ref", "--head"])).stdout;
    expect(success(await h.store.push())).toEqual({ states: [
      { status: "no-remote" },
      { status: "no-identity", families: ["work-item", "claims"], remedy: { text: expect.stringContaining("arc.identity") } },
    ], pulls: [], publishes: [] });
    expect((await h.exec("git", ["show-ref", "--head"])).stdout).toBe(before);
    h.ports.identity = async () => SlugSchema.parse("andrew");
    expect(success(await h.store.push())).toEqual({ states: [{ status: "no-remote" }], pulls: [], publishes: [] });
  });

  it("publishes only the transient families, as a measured no-op, when no Errand ref exists", async () => {
    const h = await trackedWriteFixture();
    await h.exec("git", ["commit", "--allow-empty", "-m", "Initialize"]);
    await addBareRemote(h.root);
    await h.exec("git", ["push", "origin", "main"]);
    h.ports.identity = async () => SlugSchema.parse("andrew");
    h.ports.remote = async () => "origin";
    const reference = RecordReferenceSchema.parse({ kind: "personal/inbox", owner: { type: "person", name: "andrew" } });
    success(await h.store.write({ action: "put", reference, content: "# User Inbox\n\nA personal note.\n", expected: null,
      provenance: { verb: "save", lifecycleAction: "save" } }));
    const remoteBefore = (await h.exec("git", ["ls-remote", "origin"])).stdout;

    expect(success(await h.store.push())).toEqual({ states: [], pulls: [], publishes: [
      { status: "noop", families: ["work-item", "claims"], retryCount: 0, waitedMs: expect.any(Number) },
    ] });
    expect((await h.exec("git", ["ls-remote", "origin"])).stdout).toBe(remoteBefore);
  });
});
