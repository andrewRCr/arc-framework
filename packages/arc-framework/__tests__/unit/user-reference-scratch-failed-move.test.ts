/** A scratch move that fails puts back the empty destination it replaced, or says that it could not. */
import { chmod, mkdir, mkdtemp, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it, onTestFinished, vi } from "vitest";
import { applyScratchReconcile } from "../../src/lib/user-reference-scratch.js";
import { RecordReferenceSchema } from "../../src/lib/store/identity.js";
import { createLifecycleHarness, lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return { ...actual, mkdir: vi.fn(actual.mkdir), rename: vi.fn(actual.rename) };
});

/** A renamed work unit whose former scratch folder moves onto an empty folder under its new name. */
async function renamedScratch() {
  const cwd = await mkdtemp(join(tmpdir(), "arc-scratch-"));
  onTestFinished(async () => rm(cwd, { recursive: true, force: true }));
  const h = createLifecycleHarness();
  const original = await h.seedMeta("former", { owner: "andrew" });
  const reference = RecordReferenceSchema.parse({ ...original.reference, owner: { ...original.reference.owner, name: "current" } });
  lifecycleSuccess(await h.store.write({ action: "put", reference, expected: original.version,
    content: original.content.replaceAll("former", "current"), placement: { kind: "active" },
    provenance: { verb: "rename", lifecycleAction: "transition" } }));
  const root = join(cwd, ".arc/user/andrew/scratch/work-unit"), to = join(root, "current");
  await mkdir(join(root, "former"), { recursive: true });
  await mkdir(to);
  await chmod(to, 0o700);
  const busy = Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" });
  return { input: { cwd, identity: "andrew", store: h.store }, root, to, busy };
}

it("restores the empty destination with its permissions when the rename fails", async () => {
  const { input, root, to, busy } = await renamedScratch();
  const mode = (await stat(to)).mode;
  vi.mocked(rename).mockRejectedValueOnce(busy);
  await expect(applyScratchReconcile(input)).rejects.toBe(busy);
  expect((await stat(to)).mode).toBe(mode);
  expect((await readdir(root)).sort()).toEqual(["current", "former"]);
});

it("reports a destination it could not put back, carrying both the move and restore failures", async () => {
  const { input, root, to, busy } = await renamedScratch();
  const denied = Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" });
  vi.mocked(rename).mockRejectedValueOnce(busy);
  vi.mocked(mkdir).mockRejectedValueOnce(denied);
  await expect(applyScratchReconcile(input)).rejects.toMatchObject({
    message: expect.stringContaining(`Create ${to} again if it is missing, then retry.`), errors: [busy, denied], cause: denied });
  expect(await readdir(root)).toEqual(["former"]);
});
