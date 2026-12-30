/** Persistent native configuration damage must not let acquisition cleanup replace a typed refusal. */
import { join } from "node:path";
import { expect, it } from "vitest";
import { createRefStore, PullResultSchema, RecordReferenceSchema } from "../../src/lib/store/index.js";
import { isCompletedGitFailure } from "../../src/lib/git/process-error.js";
import { completenessFault } from "../helpers/store/completeness-configuration.js";
import { refSyncFixture } from "../helpers/store/ref-sync.js";
import { personal, provenance } from "../helpers/store/remote-move.js";
import { success } from "../helpers/store/suite-tools.js";
import { timeLimit } from "../helpers/time-limit.js";

it.each(["default", "separate"] as const)("returns a typed %s pull failure before repairing persistent configuration", async layout => {
  const h = await refSyncFixture(layout);
  success(await h.a.store.write({ action: "put", reference: personal, expected: null, content: "Published.\n", provenance }));
  success(await h.a.store.push()); success(await h.b.store.pull());
  const ref = "refs/arc/user/andrew/personal", first = (await h.remote("git", ["rev-parse", ref])).stdout.trim();
  const current = success(await h.a.store.read({ reference: personal }));
  success(await h.a.store.write({ action: "put", reference: personal, expected: current.version, content: "New published.\n", provenance }));
  success(await h.a.store.push()); success(await h.b.store.pull());
  const second = (await h.remote("git", ["rev-parse", ref])).stdout.trim();
  await h.remote("git", ["update-ref", ref, first, second]);
  const pending = RecordReferenceSchema.parse({ ...personal, key: "retained-local.md" });
  success(await h.b.store.write({ action: "put", reference: pending, expected: null, content: "Retained local.\n", provenance }));
  await h.b.exec("git", ["remote", "add", "aaa", join(h.b.root, "unavailable.git")]);
  await h.b.exec("git", ["config", "remote.aaa.arc-state", "read"]);
  const broken = completenessFault(h.b.ports, `refs/arc-remotes/${h.remoteName}/`, "native", true);
  const store = createRefStore(broken.ports);
  try {
    const observed: unknown = await store.pull().catch(error => error);
    expect(broken.evidence(), JSON.stringify(observed)).toMatchObject({ fetched: true, injected: true, restored: false });
    expect(isCompletedGitFailure(broken.evidence().failure)).toBe(true);
    expect(observed).toMatchObject({ status: "ok" });
    if (typeof observed !== "object" || observed === null || !("result" in observed)) throw new Error("Pull returned no result");
    const result = PullResultSchema.parse(observed.result);
    expect(result.pulls).toContainEqual(expect.objectContaining({ remote: "aaa", status: "failed" }));
    expect(result.pulls).toContainEqual(expect.objectContaining({ remote: h.remoteName, status: "failed",
      failure: expect.objectContaining({ code: "refused", remedy: { text: expect.stringContaining("Repair") } }),
      notices: expect.arrayContaining([expect.objectContaining({ kind: "history-diverged", ref })]) }));
  } finally { await broken.repair(); }
  expect(success(await store.read({ reference: personal })).content).toBe("New published.\n");
  const retried = success(await store.pull());
  expect(retried.pulls.find(row => row.remote === h.remoteName)?.status).not.toBe("failed");
  expect(retried.pulls.flatMap(row => row.notices)).toContainEqual(expect.objectContaining({ kind: "history-diverged", ref }));
  expect(success(await store.read({ reference: pending })).content).toBe("Retained local.\n");
  await h.remote("git", ["update-ref", ref, second, first]);
  expect(success(await store.pull()).pulls.find(row => row.remote === h.remoteName)?.notices).toEqual([]);
  expect(success(await store.read({ reference: personal })).content).toBe("New published.\n");
}, timeLimit("derived65685ms"));
