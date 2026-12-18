/** Fixture-owned executable search paths that exclude ambient CLI installations. */
import { constants } from "node:fs";
import { access, mkdir, mkdtemp, readdir, symlink } from "node:fs/promises";
import { delimiter, dirname, join, resolve } from "node:path";

/**
 * Link only the utilities required by native hook fixtures into their owned temporary repository.
 * @param root - Temporary fixture root, whose cleanup owns the generated directory
 * @returns A PATH retaining utility resolution without exposing any ambient arc executable
 */
export async function restrictedGitPath(root: string): Promise<string> {
  const parent = join(root, ".git");
  await mkdir(parent, { recursive: true });
  const bin = await mkdtemp(join(parent, "cli-absence-"));
  const libraries = new Set<string>();
  const directories = [...new Set([...(process.env.PATH ?? "").split(delimiter)
    .map(raw => raw.replace(/^"(.*)"$/u, "$1")), "/usr/bin", "/bin"])];
  for (const name of ["git", "bash", "sh", "env", "awk", "cat", "dirname", "basename", "cut", "grep", "head", "sed", "sort", "comm", "wc", "tr", "node"]) {
    const executable = process.platform === "win32" ? `${name}.exe` : name;
    let source: string | undefined;
    for (const directory of directories) {
      const candidate = resolve(directory, executable);
      try { await access(candidate, constants.X_OK); source = candidate; break; }
      catch { /* Continue to the next executable search directory. */ }
    }
    if (source === undefined) throw new Error(`${name} executable unavailable`);
    await symlink(source, join(bin, executable), "file");
    if (process.platform === "win32") await linkCompanions(dirname(source), bin, libraries);
  }
  return bin;
}

/**
 * link the libraries and Git transport programs beside a linked program into the directory, once per name
 *
 * Windows loads a program's libraries from the directory it was started from, which for a link is the link's own. Git's
 * shell tools need the msys runtime beside them, and Git itself the libraries of its own `bin` directory. Started from a
 * link, Git also misses its own programs, so a push to a local repository finds `git-receive-pack` only on `PATH`.
 */
async function linkCompanions(directory: string, bin: string, linked: Set<string>): Promise<void> {
  for (const name of await readdir(directory)) {
    if (!/\.dll$|^git-(receive-pack|upload-pack|upload-archive)\.exe$/iu.test(name) || linked.has(name.toLowerCase())) {
      continue;
    }
    linked.add(name.toLowerCase());
    await symlink(join(directory, name), join(bin, name), "file");
  }
}
