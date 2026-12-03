/** A scratch move that fails puts back the empty destination it replaced. */
import { mkdir, mkdtemp, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it, onTestFinished, vi } from "vitest";
import { applyScratchReconcile } from "../../src/lib/user-reference-scratch.js";
import { RecordReferenceSchema } from "../../src/lib/store/identity.js";
import { createLifecycleHarness, lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return { ...actual, rename: vi.fn(actual.rename) };
});

it("restores the empty destination when the rename fails", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "arc-scratch-"));
  onTestFinished(async () => rm(cwd, { recursive: true, force: true }));
  const h = createLifecycleHarness();
  const original = await h.seedMeta("former", { owner: "andrew" });
  const reference = RecordReferenceSchema.parse({ ...original.reference, owner: { ...original.reference.owner, name: "current" } });
  lifecycleSuccess(await h.store.write({ action: "put", reference, expected: original.version,
    content: original.content.replaceAll("former", "current"), placement: { kind: "active" },
    provenance: { verb: "rename", lifecycleAction: "transition" } }));
  const root = join(cwd, ".arc/user/andrew/scratch/work-unit"), from = join(root, "former"), to = join(root, "current");
  await mkdir(from, { recursive: true });
  await mkdir(to);
  vi.mocked(rename).mockRejectedValueOnce(Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" }));
  await expect(applyScratchReconcile({ cwd, identity: "andrew", store: h.store })).rejects.toMatchObject({ code: "EBUSY" });
  expect((await stat(to)).isDirectory()).toBe(true);
  expect((await readdir(root)).sort()).toEqual(["current", "former"]);
});
