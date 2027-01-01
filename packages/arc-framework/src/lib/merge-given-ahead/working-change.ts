/** the paths and the size of the change a checkout holds, before all of it is committed */
import { createHash } from "node:crypto";
import { copyFile, lstat, mkdtemp, open, readlink, rm, stat, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { parseNumstat } from "../change-stats.js";
import { resolveSoleMergeBase } from "../git/base-overlap.js";
import { readChangedPaths } from "../git/changed-paths.js";
import type { RawGitExec } from "../git/exec.js";
import { readGitBlobEntries } from "../io-context.js";
import type { ChangeRangeInput, ChangeRangeResult } from "./change-range.js";
import { INSPECTED_BYTES, requireWholeCount, type ChangeSize, type ReadSide } from "./change-size.js";

/** some of a change's paths, and how many lines they change */
interface ChangePart { readonly paths: readonly string[]; readonly size: ChangeSize }

/** a checkout, with the commit its change starts from and the read of its files on disk */
interface Checkout { readonly root: string; readonly base: string; readonly git: RawGitExec; readonly onDisk: ReadSide }

/**
 * a person's settings that would change what a read finds or write in the repository. without the first a file is listed
 * for its time alone. the second would mark every entry put in an index, and the third would store part of the scratch
 * index beside the repository's own.
 */
const SETTINGS = ["diff.autoRefreshIndex=true", "core.ignoreStat=false", "core.splitIndex=false"].flatMap(setting => ["-c", setting]);

/**
 * read which paths a checkout's change touches and how many lines it changes, from its merge base to its files on disk
 *
 * committed, staged and unstaged changes count alike, and so does an edit that an index mark hides. every line of an
 * untracked file that Git does not ignore counts as added, a copy's included. nothing is judged, fetched or written in
 * the repository: Git works through scratch copies of the index.
 * @param input - the commit the change would land on, and the checkout, whose `HEAD` is the change's branch
 * @returns the change's paths and size, or why its history gives no single start
 * @throws when Git cannot read the change, or a path in it is not UTF-8
 */
export async function readWorkingChange(input: Omit<ChangeRangeInput, "headSha">): Promise<ChangeRangeResult> {
  const { checkoutRoot: root, baseSha } = input;
  const git: RawGitExec = (args, options) => input.exec([...SETTINGS, ...args], { ...options, cwd: root, objectAccess: "local-only" });
  const start = await resolveSoleMergeBase({ leftRevision: "HEAD", rightRevision: baseSha,
    exec: async (_command, args) => ({ stdout: text((await git(args)).stdout) }) });
  // a failed read says nothing about the history, so it never passes for one without a single merge base
  if (start.status === "unavailable") throw new Error(start.detail);
  if (start.status !== "resolved") return { kind: "no-single-merge-base", reason: start.status };
  const checkout: Checkout = { root, base: start.mergeBase, git, onDisk: paths => readFilesOnDisk(root, paths) };
  const scratch = await mkdtemp(join(tmpdir(), "arc-working-change-"));
  try {
    const tracked = await readTracked(checkout, join(scratch, "tracked"));
    const untracked = await readUntracked(checkout, join(scratch, "untracked"));
    return { kind: "read", paths: [...new Set([...tracked.paths, ...untracked.paths])].sort(), size: addSizes(tracked.size, untracked.size) };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

/** read what Git tracks, as the merge will once it is committed */
async function readTracked({ root, base, git, onDisk }: Checkout, indexFile: string): Promise<ChangePart> {
  await copyIndexWithoutMarks(root, git, indexFile);
  const diff: RawGitExec = ([command = "", ...args]) => git([command, "--ignore-submodules=none", ...args], { indexFile });
  const paths = await readChangedPaths(async (_command, args) => ({ stdout: text((await diff(args)).stdout) }), root, base, undefined);
  const { stdout } = await diff(["diff", "--numstat", "-z", "-M", "-C", "--find-copies-harder", base, "--"]);
  return { paths, size: await requireWholeCount(parseNumstat(stdout), stdout,
    files => readGitBlobEntries(root, base, files, { objectAccess: "local-only" }, git), onDisk) };
}

/** copy the index and take every mark off it that would have Git pass over a file on disk */
async function copyIndexWithoutMarks(root: string, git: RawGitExec, indexFile: string): Promise<void> {
  const index = resolve(root, text((await git(["rev-parse", "--git-path", "index"])).stdout).trimEnd());
  const { mtimeMs } = await stat(index), second = Math.floor(mtimeMs / 1_000);
  await copyFile(index, indexFile);
  // Git compares the content of a file as new as its index, so a copy with a later time would hide an edit made just then
  await utimes(indexFile, second, second);
  // a name is decoded only where it is marked, so that one that is not UTF-8 stops no read it has no part in
  const listed = Buffer.from((await git(["ls-files", "-v", "-s", "-z"])).stdout).toString("latin1").split("\0");
  const marked = listed.filter(line => /^[a-zS]/u.test(line)).map(line => text(Buffer.from(line, "latin1")));
  const entries = await Promise.all(marked.map(async line => {
    const entry = line.slice(2);
    // a sparse checkout leaves such a file out, which changes nothing
    const leftOut = /^s/iu.test(line) && await isGone(join(root, entry.slice(entry.indexOf("\t") + 1)));
    return leftOut ? "" : `${entry}\0`;
  }));
  // an entry put back has no mark, and no time or size for Git to trust in place of the content
  if (entries.some(Boolean)) await git(["update-index", "-z", "--index-info"], { indexFile, input: new TextEncoder().encode(entries.join("")) });
}

/** read what Git neither tracks nor ignores. Git itself counts it, so a link and a filtered file count as Git would store them. */
async function readUntracked({ base, git, onDisk }: Checkout, indexFile: string): Promise<ChangePart> {
  const files = text((await git(["ls-files", "--others", "--exclude-standard", "-z"])).stdout).split("\0").filter(Boolean);
  if (files.length === 0) return { paths: [], size: parseNumstat(new Uint8Array()) };
  // Git lists a repository inside this one as a folder, and would store it as one commit under the folder's name
  const paths = files.map(file => file.replace(/\/$/u, ""));
  // an index of these files alone, in which none matches its entry, so that Git reads each one from disk
  await git(["update-index", "-z", "--index-info"], { indexFile, input: new TextEncoder().encode(paths.map(path => `100644 ${base} 0\t${path}\0`).join("")) });
  const emptyTree = createHash(base.length === 40 ? "sha1" : "sha256").update("tree 0\0").digest("hex");
  const { stdout } = await git(["diff", "--numstat", "-z", "--no-renames", "--ignore-submodules=none", emptyTree, "--"], { indexFile });
  return { paths, size: await requireWholeCount(parseNumstat(stdout), stdout, () => Promise.resolve(new Map()), onDisk) };
}

/** read as much of each file as tells binary from text, and a link's own content in place of what it leads to */
async function readFilesOnDisk(root: string, paths: readonly string[]): ReturnType<ReadSide> {
  const files = new Map<string, { bytes: Uint8Array }>();
  for (const path of paths) {
    const at = join(root, path);
    if (await isGone(at)) continue;
    files.set(path, { bytes: (await lstat(at)).isSymbolicLink() ? await readlink(at, "buffer") : await readStart(at) });
  }
  return files;
}

async function readStart(path: string): Promise<Uint8Array> {
  const file = await open(path);
  try {
    const { buffer, bytesRead } = await file.read(new Uint8Array(INSPECTED_BYTES), 0, INSPECTED_BYTES, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

/** whether nothing is at a path. a file in place of a folder above it means the same. */
async function isGone(path: string): Promise<boolean> {
  try { await lstat(path); return false; }
  catch (error) {
    if (error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "ENOTDIR")) return true;
    throw error;
  }
}

/** add two counts, neither of which is known unless both are */
function addSizes(left: ChangeSize, right: ChangeSize): ChangeSize {
  if (left.kind === "unknown") return left;
  if (right.kind === "unknown") return right;
  return { kind: "known", metrics: { lines: left.metrics.lines + right.metrics.lines, files: left.metrics.files + right.metrics.files } };
}

/** decode Git's output exactly: nothing trimmed or replaced, and no leading mark dropped */
function text(bytes: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
}
