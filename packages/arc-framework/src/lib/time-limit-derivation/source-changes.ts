/** which of a package's files differ between a commit and the source the index read, through Git, a port a test fakes */

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

/** the source at a run's head against the source the index read */
export interface SourceChanges {
  /**
   * of the package-relative paths, those whose text at the commit differs from the source the index read, a path that
   * only one of them holds included; refuses a commit it cannot read rather than answer that nothing changed
   */
  changed(commit: string, paths: readonly string[]): ReadonlySet<string>;
}

const commit = /^[0-9a-f]{40}$/u;

function git(cwd: string, args: readonly string[], input?: string): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"],
    ...(input === undefined ? {} : { input }) });
}

// each path's blob at the commit, by package-relative path
function blobsAt(root: string, prefix: string, head: string): Map<string, string> {
  const listed = git(root, ["ls-tree", "-r", "-z", "--full-tree", head, "--", prefix]);
  const blobs = new Map<string, string>();
  for (const entry of listed.split("\0")) {
    const [meta, path] = entry.split("\t");
    const blob = meta?.split(" ")[2];
    if (path?.startsWith(prefix) === true && blob !== undefined) blobs.set(path.slice(prefix.length), blob);
  }
  return blobs;
}

// each path's blob as the working tree holds it now, for the paths it holds
function blobsRead(root: string, prefix: string, paths: readonly string[]): Map<string, string> {
  const present = paths.filter(path => existsSync(join(root, prefix, path)));
  if (present.length === 0) return new Map();
  const hashed = git(root, ["hash-object", "--stdin-paths"], `${present.map(path => `${prefix}${path}`).join("\n")}\n`);
  const blobs = hashed.trim().split("\n");
  return new Map(present.map((path, index) => [path, blobs[index] ?? ""]));
}

/** compare a package's working tree, which the source index reads, with a commit, through Git in the package's clone */
export function gitSourceChanges(packageRoot: string): SourceChanges {
  return {
    changed: (head, paths) => {
      const root = git(packageRoot, ["rev-parse", "--show-toplevel"]).trim();
      const prefix = git(packageRoot, ["rev-parse", "--show-prefix"]).trim();
      try {
        if (!commit.test(head)) throw new Error("it is not a full commit ID");
        git(root, ["cat-file", "-e", `${head}^{commit}`]);
      } catch (error) {
        const reason = error instanceof Error ? error.message.split("\n", 1)[0] ?? "" : String(error);
        throw new Error(`Commit ${head} cannot be read in this clone (${reason}). Fetch it with \`git fetch origin ${head}\``
          + " and retry.", { cause: error });
      }
      const atHead = blobsAt(root, prefix, head);
      const read = blobsRead(root, prefix, paths);
      return new Set(paths.filter(path => atHead.get(path) === undefined || atHead.get(path) !== read.get(path)));
    },
  };
}
