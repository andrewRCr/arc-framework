/** what a person wrote in an order of their own is searched for wherever others can read */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "vitest";
import { makeGitExec, makeGitExecInput } from "../integration.js";

/** what every message about a person's own document calls it. it is said on the screen alone, so nothing stored holds it. */
const NOTICE = "own direction document";

/** find words in every commit that these refs reach, with its message, and in every file's name and text
 * @returns each word found, with the object that holds it
 */
async function findWords(root: string, refs: readonly string[], words: readonly string[]): Promise<string[]> {
  if (refs.length === 0) return [];
  const { stdout } = await makeGitExec(root)("git", ["rev-list", "--objects", ...refs]), names = stdout.split("\n").map(line => line.split(" ")[0] ?? "").filter(Boolean);
  const objects = await makeGitExecInput(root)(["cat-file", "--batch"], `${[...new Set(names)].join("\n")}\n`);
  // each object follows a line with its name, its type and its size
  return objects.split(/^(?=[0-9a-f]{40,64} (?:commit|tree|blob|tag) \d+$)/mu).flatMap(object => words.filter(word => object.includes(word)).map(word => `${word} in ${object.split("\n")[0] ?? ""}`));
}

/** find words in the files of a checkout that a commit could take, by their names. a bare repository has none. */
async function findInFiles(root: string, words: readonly string[]): Promise<string[]> {
  const git = makeGitExec(root);
  if ((await git("git", ["rev-parse", "--is-bare-repository"])).stdout.trim() === "true") return [];
  const { stdout } = await git("git", ["ls-files", "--cached", "--others", "--exclude-standard"]), found: string[] = [];
  for (const file of stdout.split("\n").filter(Boolean)) {
    const content = await readFile(join(root, file), "utf8").catch(() => "");
    found.push(...words.filter(word => content.includes(word)).map(word => `${word} in ${file}`));
  }
  return found;
}

/** expect that nothing a person wrote in their own order is in a repository but in that person's own refs, nor in a file that a
 * commit could take, and that no message about the order was stored. what they wrote has to be found in their own refs, so that a
 * search which sees nothing does not pass.
 * @param root - a clone, or a remote that the person publishes to
 * @param owner - whose order it is
 * @param words - what identifies an entry: its ID, its title and its reason
 * @param when - what was done before, for the failure's message
 */
export async function expectNoTrace(root: string, owner: string, words: readonly string[], when = ""): Promise<void> {
  const { stdout } = await makeGitExec(root)("git", ["for-each-ref", "--format=%(refname)"]), refs = stdout.split("\n").filter(Boolean), isOwn = (ref: string): boolean => ref.includes(`/user/${owner}/`);
  expect(await findWords(root, refs.filter(ref => !isOwn(ref)), [...words, NOTICE]), when).toEqual([]);
  expect(await findInFiles(root, [...words, NOTICE]), when).toEqual([]);
  const own = await findWords(root, refs.filter(isOwn), words);
  expect(words.filter(word => !own.some(line => line.startsWith(`${word} in `))), "not found in the person's own refs either").toEqual([]);
}
