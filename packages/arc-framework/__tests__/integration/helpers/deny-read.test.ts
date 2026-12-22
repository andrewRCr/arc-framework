/** read denial and its restoration on fixture paths, through each platform's own access control */
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { denyRead, placeReadDenial } from "../../helpers/deny-read.js";
import { execFileWithTimeLimit } from "../../helpers/exec-file-with-time-limit.js";
import { expectedRejection } from "../../helpers/expected-rejection.js";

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
