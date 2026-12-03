/** Independent in-repo publication configuration states. */
import { describe, expect, it } from "vitest";
import { trackedWriteFixture } from "../helpers/store/tracked-write-fixture.js";
import { success } from "../helpers/store/suite-tools.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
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
});
