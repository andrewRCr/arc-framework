/** only folders whose owner is gone, and whose plan never launched or has settled, are removed */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeFileSync } from "node:fs";
import { access, chmod, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLabelledCapture, labelCapturePlan } from "../../../../../src/lib/checks/runner/capture-labels.js";
import { sweepAbandonedCaptures, type CaptureSweepIO } from "../../../../../src/lib/checks/runner/capture-sweep.js";
import { nodeSourcePresentationIO } from "../../../../../src/lib/checks/runner/source-io.js";
import { timeLimit } from "../../../../helpers/time-limit.js";

const adapter = ["/adapters/runner", "--profile", "development"];
const planId = "0b6d4a52-3f1c-4a7e-9d55-6b1f0c2e7a11";
let root: string;

beforeEach(async () => { root = await mkdtemp(join(tmpdir(), "arc-capture-sweep-")); });
afterEach(async () => { await rm(root, { recursive: true, force: true }); });

async function capture(plan?: { planId: string; adapter: readonly string[] }): Promise<string> {
  const directory = await createLabelledCapture(root);
  await mkdir(join(directory, "root"));
  await writeFile(join(directory, "root", "source.txt"), "captured\n");
  if (plan !== undefined) await labelCapturePlan([directory], plan);
  return directory;
}

function boundary(overrides: Partial<CaptureSweepIO> = {}): CaptureSweepIO & { settled: ReturnType<typeof vi.fn> } {
  const settled = vi.fn<CaptureSweepIO["settled"]>().mockResolvedValue(true);
  return { root, isProcessAlive: () => false, settled, ...overrides } as CaptureSweepIO & { settled: typeof settled };
}

const sweep = (io: CaptureSweepIO, signal = new AbortController().signal) => sweepAbandonedCaptures({ adapter, cwd: root, signal }, io);
const present = (path: string) => access(path).then(() => true, () => false);

describe("folders left by a process that is gone", () => {
  it("removes one that never reached an adapter, without asking", async () => {
    const directory = await capture();
    const io = boundary();
    await sweep(io);
    expect(await present(directory)).toBe(false);
    expect(io.settled).not.toHaveBeenCalled();
  });

  it("removes every folder of a settled plan after asking its adapter once", async () => {
    const directories = [await capture({ planId, adapter }), await capture({ planId, adapter })];
    const io = boundary();
    await sweep(io);
    expect(await Promise.all(directories.map(present))).toEqual([false, false]);
    expect(io.settled).toHaveBeenCalledOnce();
    expect(io.settled).toHaveBeenCalledWith(expect.objectContaining({ argv: adapter, planId, cwd: root }));
  });

  it("keeps a plan its adapter does not report settled, and removes it once it does", async () => {
    const directory = await capture({ planId, adapter });
    await sweep(boundary({ settled: async () => false }));
    expect(await present(join(directory, "root", "source.txt"))).toBe(true);
    await sweep(boundary());
    expect(await present(directory)).toBe(false);
  });

  it("keeps a plan another adapter command ran, without asking the configured one", async () => {
    const directory = await capture({ planId, adapter: ["/adapters/runner", "--profile", "other"] });
    const io = boundary();
    await sweep(io);
    expect(await present(directory)).toBe(true);
    expect(io.settled).not.toHaveBeenCalled();
  });

  it("keeps a folder whose plan label cannot be read", async () => {
    const directory = await capture();
    await writeFile(join(directory, "capture-plan.json"), "{");
    const io = boundary();
    await sweep(io);
    expect(await present(directory)).toBe(true);
    expect(io.settled).not.toHaveBeenCalled();
  });

  it("asks about a plan its owner recorded just before it ended", async () => {
    const directory = await capture();
    const io = boundary({ settled: vi.fn<CaptureSweepIO["settled"]>().mockResolvedValue(false), isProcessAlive: () => {
      writeFileSync(join(directory, "capture-plan.json"), JSON.stringify({ version: 1, planId, adapter }), { mode: 0o600 });
      return false;
    } });
    await sweep(io);
    expect(io.settled).toHaveBeenCalledOnce();
    expect(await present(join(directory, "root", "source.txt"))).toBe(true);
  });

  it("gives every plan a turn while the first questions never finish", async () => {
    const plans = Array.from({ length: 5 }, () => randomUUID());
    for (const plan of plans) await capture({ planId: plan, adapter });
    const asked = new Set<string>();
    for (const start of [0, 0.2]) {
      const controller = new AbortController();
      const question: CaptureSweepIO["settled"] = async ({ planId: plan, signal }) => {
        asked.add(plan);
        return await new Promise<boolean>(resolve => { signal.addEventListener("abort", () => { resolve(false); }, { once: true }); });
      };
      const settled = vi.fn(question);
      const sweeping = sweep(boundary({ settled, random: () => start }), controller.signal);
      await expect.poll(() => settled.mock.calls.length, { timeout: timeLimit("derived1140ms") }).toBe(4);
      controller.abort();
      await sweeping;
    }
    expect([...asked].sort()).toEqual([...plans].sort());
  });

  it("still finishes the other plans when one question fails", async () => {
    const other = "5f7b3b7e-59c5-4f0e-8f0a-2f0f6b7f4c22";
    const kept = await capture({ planId, adapter });
    const removed = await capture({ planId: other, adapter });
    await sweep(boundary({ settled: async question => {
      if (question.planId === planId) throw new Error("adapter unavailable");
      return true;
    } }));
    expect([await present(kept), await present(removed)]).toEqual([true, false]);
  });

  it("stops asking once its command is ready to finish", async () => {
    const directory = await capture({ planId, adapter });
    const controller = new AbortController();
    controller.abort();
    const io = boundary();
    await sweep(io, controller.signal);
    expect(await present(directory)).toBe(true);
    expect(io.settled).not.toHaveBeenCalled();
  });

  it.runIf(process.platform !== "win32" && process.getuid?.() !== 0).each([
    ["a later command", () => sweep(boundary())],
    ["the check that made the folder", (directory: string) => expect(nodeSourcePresentationIO.files.removeDirectory(directory)).rejects.toThrow()],
  ] as const)("finishes a removal that %s could not, without asking an adapter that may have forgotten the plan", async (_name, remove) => {
    const directory = await capture({ planId, adapter });
    await mkdir(join(directory, "root", "locked"));
    await writeFile(join(directory, "root", "locked", "file"), "captured\n");
    await chmod(join(directory, "root", "locked"), 0o500);
    await remove(directory);
    expect((await readdir(directory)).sort()).toEqual(["capture-owner.json", "root"]);
    await chmod(join(directory, "root", "locked"), 0o700);
    const io = boundary();
    await sweep(io);
    expect(await present(directory)).toBe(false);
    expect(io.settled).not.toHaveBeenCalled();
  });
});

describe("folders that may still be in use, or that ARC did not make", () => {
  it("keeps one whose owner is running", async () => {
    const directories = [await capture(), await capture({ planId, adapter })];
    const io = boundary({ isProcessAlive: () => true });
    await sweep(io);
    expect(await Promise.all(directories.map(present))).toEqual([true, true]);
    expect(io.settled).not.toHaveBeenCalled();
  });

  it("keeps one whose owner belongs to a process namespace this command cannot see", async () => {
    const directory = await capture();
    await writeFile(join(directory, "capture-owner.json"), JSON.stringify({ version: 1, pid: 4242,
      processScope: "pid:[another]", processInstance: "e4f7a1a2-0e55-4a68-8c69-0ad8a2b1c001" }));
    await sweep(boundary());
    expect(await present(directory)).toBe(true);
  });

  it("keeps one without an owner label", async () => {
    const directory = await mkdtemp(join(root, "arc-check-source-"));
    await mkdir(join(directory, "root"));
    await sweep(boundary());
    expect(await present(directory)).toBe(true);
  });

  it("ignores folders with other names", async () => {
    const directory = join(root, "someone-elses-folder");
    await mkdir(directory, { mode: 0o700 });
    await writeFile(join(directory, "capture-owner.json"), JSON.stringify({ version: 1, pid: 4242 }));
    await sweep(boundary());
    expect(await present(directory)).toBe(true);
  });

  it.runIf(process.platform !== "win32")("keeps one that others could have written, and never follows a link", async () => {
    const open = await capture();
    await chmod(open, 0o777);
    const outside = await mkdtemp(join(tmpdir(), "arc-capture-outside-"));
    try {
      const target = await createLabelledCapture(outside);
      await symlink(target, join(root, "arc-check-source-linked"));
      await sweep(boundary());
      expect([await present(open), await present(target)]).toEqual([true, true]);
    } finally { await rm(outside, { recursive: true, force: true }); }
  });
});

it("does nothing when the temporary folder cannot be listed", async () => {
  await expect(sweep(boundary({ root: join(root, "missing") }))).resolves.toBeUndefined();
});
