/** read denial and its restoration on fixture paths, through each platform's own access control */
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi, type RunnerTestCase } from "vitest";

import { denyRead, placeReadDenial } from "../../helpers/deny-read.js";
import { execFileWithTimeLimit } from "../../helpers/exec-file-with-time-limit.js";
import { expectedRejection } from "../../helpers/expected-rejection.js";

// a held icacls lets a case end while its denial is still restoring; every other call runs the real program
const icacls = vi.hoisted(() => ({ hold: undefined as { reached: () => void; released: Promise<void> } | undefined }));
vi.mock("node:child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  const { promisify } = await import("node:util");
  const execute = promisify(actual.execFile);
  const held = async (args: readonly string[]) => {
    if (args.includes("/remove:d")) { icacls.hold?.reached(); await icacls.hold?.released; }
    return { stdout: "", stderr: "" };
  };
  return { ...actual, execFile: Object.assign(actual.execFile.bind(undefined), {
    [promisify.custom]: (file: string, args: readonly string[], options?: Parameters<typeof execute>[2]) =>
      icacls.hold !== undefined && file === "icacls" ? held(args) : execute(file, args, options),
  }) };
});

const refused = process.platform === "win32" ? "EPERM" : "EACCES";
const roots: string[] = [];
const restores: Array<() => Promise<void>> = [];

afterEach(async () => {
  for (const restore of restores.splice(0).reverse()) await restore();
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function fixture(): Promise<{ file: string; directory: string; child: string }> {
  const root = await mkdtemp(join(tmpdir(), "arc-deny-read-"));
  roots.push(root);
  const directory = join(root, "records");
  await mkdir(directory);
  const child = join(directory, "child.md");
  const file = join(root, "record.md");
  await Promise.all([writeFile(child, "child\n"), writeFile(file, "record\n")]);
  return { file, directory, child };
}

// a mode does not deny root its reads, so the denial cannot be observed there
describe.skipIf(process.getuid?.() === 0)("denyRead", () => {
  it("refuses reads of a denied file, which can still be deleted and then needs no restoring", async () => {
    const { file } = await fixture();
    const restore = await denyRead(file);

    await expect(readFile(file, "utf8")).rejects.toMatchObject({ code: refused });
    await rm(file);
    await expect(readFile(file, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    await expect(restore()).resolves.toBeUndefined();
  });

  it("refuses listing a denied directory and reading its children", async () => {
    const { directory, child } = await fixture();
    restores.push(await denyRead(directory));

    await expect(readdir(directory)).rejects.toMatchObject({ code: refused });
    await expect(readFile(child, "utf8")).rejects.toMatchObject({ code: refused });
  });

  it("returns every access when each denial is restored", async () => {
    const { file, directory, child } = await fixture();
    const restoreFile = await denyRead(file);
    const restoreDirectory = await denyRead(directory);

    await restoreFile();
    await restoreDirectory();

    expect(await readFile(file, "utf8")).toBe("record\n");
    expect(await readdir(directory)).toEqual(["child.md"]);
    expect(await readFile(child, "utf8")).toBe("child\n");
  });
});

// the cases above skip where this process reads past a denial, so a program that opens files plainly shows it is there
it.runIf(process.platform === "win32")("refuses an ordinary program a denied file and a denied directory's children", async () => {
  const { file, directory, child } = await fixture();
  const type = (path: string) => execFileWithTimeLimit("cmd", ["/d", "/c", "type", path], { timeout: 10_000 });
  await expect(type(file)).resolves.toMatchObject({ stdout: expect.stringContaining("record") });
  restores.push(await placeReadDenial(file), await placeReadDenial(directory));

  expect(await expectedRejection(type(file))).toMatchObject({ code: 1 });
  expect(await expectedRejection(type(child))).toMatchObject({ code: 1 });
});

// with icacls held no denial is placed, so the path stays readable and the skip path runs on every platform
describe("a denial whose restore finishes after its case ended", () => {
  let denial: Promise<unknown> = Promise.resolve();
  let release = () => {};
  let next: RunnerTestCase | undefined;

  it("ends while its restore is still running", async () => {
    const { file } = await fixture();
    const platform = Object.getOwnPropertyDescriptor(process, "platform");
    Object.defineProperty(process, "platform", { value: "win32" });
    try {
      const released = new Promise<void>((resolve) => { release = resolve; });
      const reached = new Promise<void>((resolve) => { icacls.hold = { reached: resolve, released }; });
      denial = denyRead(file).catch((error: unknown) => error);
      await reached;
    } finally {
      icacls.hold = undefined;
      if (platform) Object.defineProperty(process, "platform", platform);
    }
  });

  it("does not skip the case running when it finishes", async ({ task }) => {
    next = task;
    release();
    expect(await denial).toHaveProperty("message", expect.stringContaining("reads past a Windows read denial"));
  });

  it("leaves that case recorded as passed", () => {
    expect(next?.result?.state).toBe("pass");
  });
});
