/** A code adversarial pass binds the HEAD of the checkout holding its work unit, and no other checkout's. */
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { handleReviewAdversarialRecord } from "../../src/handlers/review-adversarial.js";

function request(activity: "verification" | "criteria") {
  const { artifacts, codeHead, ...header } = adversarialPassFixture(activity);
  void artifacts; void codeHead;
  return { ...header, workUnit: "example" };
}

it("binds a code pass to the HEAD of the checkout holding its work unit and refuses any other checkout", async () => {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd, exec } = h.native, store = h.reference.store;
  const primary = await h.reference.seedMeta("example");
  const spec = await h.reference.seed(recordReferences["work-item/spec"](primary.reference.owner),
    "# Spec\n\nA reviewed specification.\n");
  const tasks = await h.reference.seed(recordReferences["work-item/task-list"](primary.reference.owner),
    "# Tasks\n\n### `[ ]` **1.1 Implement behavior**\n\n- _Goal:_ Implement it.\n");
  const another = await h.reference.seedMeta("another-work-item");
  const occupy = (holder: typeof primary) => writeWorktreeMarker(cwd, { spawnedByArc: false, spawningIdentity: "test-user",
    createdAt: "2026-10-20T18:00:00Z", createdFor: boundWorkUnitSubject(holder) });
  const run = async (activity: "verification" | "criteria") => {
    let output = "", exitCode = 0;
    await handleReviewAdversarialRecord("-", { resolveRoot: () => cwd,
      readText: () => Promise.resolve(JSON.stringify(request(activity))), write: text => { output += text; },
      setExitCode: code => { exitCode = code; } }, undefined, { store, exec });
    return { envelope: JSON.parse(output), exitCode };
  };
  const before = await store.version();
  for (const holder of [null, another]) {
    if (holder !== null) await occupy(holder);
    expect(await run(holder === null ? "verification" : "criteria")).toMatchObject({ exitCode: 1, envelope: { error: {
      code: "invalid-input", message: expect.stringContaining("design unit `example`'s checkout") } } });
    expect(await store.version()).toEqual(before);
  }
  await writeFile(join(cwd, ".arc/system/.internal/worktree-marker.json"), "{");
  expect(await run("verification")).toMatchObject({ exitCode: 1, envelope: { error: { code: "corrupt-state",
    message: expect.stringContaining("Inspect and repair or remove the marker, then retry.") } } });
  expect((await run("verification")).envelope.error.message).not.toContain("design unit `example`'s checkout");
  expect(await store.version()).toEqual(before);
  await occupy(primary);
  const head = (await exec("git", ["rev-parse", "HEAD"], { cwd })).stdout.trim();
  for (const number of [1, 2]) for (const activity of ["verification", "criteria"] as const) {
    const result = await run(activity);
    expect(result.exitCode, JSON.stringify(result.envelope)).toBe(0);
    expect(result.envelope.payload.key).toEqual({ activity, number });
    const saved = lifecycleSuccess(await store.read({
      reference: recordReferences["review/adversarial-pass"](primary.reference.owner, result.envelope.payload.key) }));
    expect(JSON.parse(saved.content)).toMatchObject({ ...adversarialPassFixture(activity), codeHead: head,
      artifacts: { spec: spec.version, taskList: tasks.version } });
  }
});
