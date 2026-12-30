/**
 * built-CLI commands run from a checkout entered by another spelling than the real path Git lists: an 8.3 short name on
 * Windows, a symbolic link elsewhere
 */
import { execFile } from "node:child_process";
import { access, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, it, onTestFinished } from "vitest";
import { resolveWorktreeMarkerPath, writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { writeMetaPause } from "../../src/lib/store/kinds/meta/section-writer.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { identity, invoke, repository } from "../helpers/store-locus-inbox-fixture.js";
import { seededWorkUnitSubject, seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { cleanupTempDir, git } from "./helpers.js";
import { timeLimit } from "../helpers/time-limit.js";

const SEQUENCE_TIMEOUT_MS = timeLimit("derived147790ms");
const slug = "field-survey";
const since = "2026-01-01T00:00:00.000Z";
const pause = { pausedBy: identity, since, reason: "Awaiting a survey", waitsOn: null, resumeNotes: null, open: false };

/** spell a checkout another way than the real path Git lists */
async function alternateSpelling(checkout: string): Promise<string> {
  if (process.platform !== "win32") {
    const link = `${checkout}-link`;
    await symlink(checkout, link);
    onTestFinished(() => rm(link, { force: true }));
    return link;
  }
  const { stdout } = await promisify(execFile)("cmd.exe", ["/d", "/c", `for %I in ("${checkout}") do @echo %~sI`],
    { windowsVerbatimArguments: true });
  const short = stdout.trim();
  // a volume that keeps no short names still accepts another letter case
  return short.toLowerCase() === checkout.toLowerCase() ? checkout.toLowerCase() : short;
}

async function bind(root: string, target: string, spawnedByArc: boolean): Promise<void> {
  const content = writeMetaPause(
    makeMetaFixture(slug, { owner: identity, state: "Planning", currentWorkflow: "draft-design" }), pause);
  const { meta } = await seedWorkUnit(root, slug, { identity, content });
  await writeFile(join(root, ".git", "info", "exclude"), "\n/.arc/system/.internal/worktree-marker.json\n", { flag: "a" });
  await writeWorktreeMarker(target,
    { spawnedByArc, createdFor: seededWorkUnitSubject(meta), spawningIdentity: identity, createdAt: since });
  if (spawnedByArc) await invoke(target, ["save", "--json"]);
}

it("releases the primary checkout", async () => {
  const root = await repository();
  await bind(root, root, false);
  const result = await invoke(await alternateSpelling(root), ["locus", "release", "--json"]);
  expect(JSON.parse(result.stdout)).toMatchObject({ status: "released", checkoutPath: root, spawned: false });
  await expect(access(resolveWorktreeMarkerPath(root))).rejects.toMatchObject({ code: "ENOENT" });
}, SEQUENCE_TIMEOUT_MS);

it("releases and removes a spawned checkout", async () => {
  const root = await repository();
  const target = `${root}-held`;
  onTestFinished(() => cleanupTempDir(target));
  await git(root, ["worktree", "add", "--detach", target, "main"]);
  await bind(root, target, true);
  const result = await invoke(await alternateSpelling(target), ["locus", "release", "--json"]);
  expect(JSON.parse(result.stdout)).toMatchObject({ status: "released", checkoutPath: target, spawned: true });
  await expect(access(target)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await git(root, ["worktree", "list", "--porcelain"])).not.toContain("-held");
}, SEQUENCE_TIMEOUT_MS);

it("abandons an Errand from its own checkout with no projection fault for the removed folder", async () => {
  const root = await repository(true);
  const opened = await invoke(root,
    ["errand", "open", "field-notes", "--type", "fix", "--isolate", "--intent", "Tidy the field notes", "--json"]);
  const { allocation } = JSON.parse(opened.stdout) as { allocation: { checkoutPath: string } };
  onTestFinished(() => cleanupTempDir(allocation.checkoutPath));
  const inside = await alternateSpelling(allocation.checkoutPath);
  const result = await invoke(inside, ["errand", "abandon", "field-notes", "--json"]);
  expect(JSON.parse(result.stdout)).toMatchObject({ outcome: "applied", operation: "errand-abandon" });
  await expect(access(allocation.checkoutPath)).rejects.toMatchObject({ code: "ENOENT" });
  expect(result.stderr).not.toContain("Fan-out failed");
}, SEQUENCE_TIMEOUT_MS);

it.runIf(process.platform === "win32")("reads a relative file beside the link a checkout was entered by", async () => {
  const root = await repository();
  const views = `${root}-views`;
  onTestFinished(() => rm(views, { recursive: true, force: true }));
  await mkdir(views);
  const link = join(views, "field-notes");
  await symlink(root, link, "junction");
  const beside = join(views, "chosen.yml");
  await writeFile(beside, await readFile(join(root, ".arc", "system", "arc-config.yml")));
  // the real checkout has no such file beside it, so reading from there fails
  await invoke(link, ["config", "validate", "--file", "..\\chosen.yml"]);
}, SEQUENCE_TIMEOUT_MS);
