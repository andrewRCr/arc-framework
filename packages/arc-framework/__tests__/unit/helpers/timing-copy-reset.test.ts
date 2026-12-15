/** Tests for returning a prepared timing copy to its prepared content between timed commands. */

import { mkdtemp, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { recordPreparedCopy, resetPreparedCopy, type PreparedCopyRecord } from "../../helpers/store/projection/timing-copy-reset.js";

const cleanup: string[] = [];

async function preparedCopy(): Promise<PreparedCopyRecord> {
  const root = await mkdtemp(join(tmpdir(), "arc-copy-reset-"));
  cleanup.push(root);
  await mkdir(join(root, ".git", "refs", "heads"), { recursive: true });
  await writeFile(join(root, ".git", "index"), "prepared index");
  await writeFile(join(root, ".git", "refs", "heads", "main"), "prepared tip\n");
  await mkdir(join(root, "checkout", ".arc"), { recursive: true });
  await writeFile(join(root, "checkout", ".arc", "reference"), "prepared reference");
  // git's own state is copied, as the timing copies copy it; everything else is linked
  const record = await recordPreparedCopy(root, { copied: path => path.startsWith(".git/") });
  cleanup.push(record.snapshot);
  return record;
}

async function exists(path: string): Promise<boolean> {
  return await stat(path).then(() => true, () => false);
}

afterEach(async () => {
  await Promise.all(cleanup.splice(0).map(path => rm(path, { recursive: true, force: true })));
});

describe("resetPreparedCopy", () => {
  it("returns a linked file a writer replaced to its prepared content and identity", async () => {
    const record = await preparedCopy();
    const reference = join(record.root, "checkout", ".arc", "reference");
    const prepared = await stat(reference, { bigint: true });
    await writeFile(`${reference}.tmp`, "a command's reference, longer than before");
    await rename(`${reference}.tmp`, reference);

    const reset = await resetPreparedCopy(record);

    const restored = await stat(reference, { bigint: true });
    expect(await readFile(reference, "utf8")).toBe("prepared reference");
    expect([restored.ino, restored.mtimeNs, restored.size]).toEqual([prepared.ino, prepared.mtimeNs, prepared.size]);
    expect(reset).toEqual({ restored: ["checkout/.arc/reference"], deleted: [] });
    expect(await resetPreparedCopy(record)).toEqual({ restored: [], deleted: [] });
  });

  it("returns a copied file written in place to its prepared content", async () => {
    const record = await preparedCopy();
    const index = join(record.root, ".git", "index");
    await writeFile(index, "a command's index, written in place");

    const reset = await resetPreparedCopy(record);

    expect(await readFile(index, "utf8")).toBe("prepared index");
    expect(reset).toEqual({ restored: [".git/index"], deleted: [] });
    expect(await resetPreparedCopy(record)).toEqual({ restored: [], deleted: [] });
  });

  it("deletes an added file and an added directory with what it holds", async () => {
    const record = await preparedCopy();
    await mkdir(join(record.root, ".git", "refs", "arc-remotes", "origin"), { recursive: true });
    await writeFile(join(record.root, ".git", "refs", "arc-remotes", "origin", "work"), "pulled tip\n");
    await writeFile(join(record.root, ".git", "FETCH_HEAD"), "fetched\n");

    const reset = await resetPreparedCopy(record);

    expect(await exists(join(record.root, ".git", "refs", "arc-remotes"))).toBe(false);
    expect(await exists(join(record.root, ".git", "FETCH_HEAD"))).toBe(false);
    expect(reset).toEqual({ restored: [], deleted: [".git/FETCH_HEAD", ".git/refs/arc-remotes"] });
  });

  it("restores a removed file and a removed directory", async () => {
    const record = await preparedCopy();
    await rm(join(record.root, ".git", "refs", "heads", "main"));
    await rm(join(record.root, "checkout"), { recursive: true });

    const reset = await resetPreparedCopy(record);

    expect(await readFile(join(record.root, ".git", "refs", "heads", "main"), "utf8")).toBe("prepared tip\n");
    expect(await readFile(join(record.root, "checkout", ".arc", "reference"), "utf8")).toBe("prepared reference");
    expect(reset).toEqual({ restored: [".git/refs/heads/main", "checkout/.arc/reference"], deleted: [] });
  });

  it("refuses a linked file written in place, naming it", async () => {
    const record = await preparedCopy();
    await writeFile(join(record.root, "checkout", ".arc", "reference"), "a command's reference written in place");

    await expect(resetPreparedCopy(record)).rejects.toThrow(/checkout\/\.arc\/reference.*written in place/u);
  });

  it("refuses a reset it cannot complete, naming the entry", async () => {
    const record = await preparedCopy();
    await writeFile(join(record.root, ".git", "index"), "a command's index");
    await rm(join(record.snapshot, ".git", "index"));

    await expect(resetPreparedCopy(record)).rejects.toThrow(/\.git\/index/u);
  });
});
