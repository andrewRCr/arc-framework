/** Git replacement-ref checks for commands that depend on an unchanged object view */

import type { ExecResult, GitExec } from "./exec.js";
import { GIT_DIAGNOSTIC_MAX_CHARS, normalizeGitRejection } from "./process-error.js";

const REPLACEMENT_REF_PREFIX = "refs/replace/";

/** outcome of checking whether Git replacement refs can affect the command */
export type ReplacementRefCheck =
  | { kind: "pass" }
  | { kind: "refused"; reason: "replacement-refs"; refs: readonly string[]; remedy: "remove-replacement-refs" }
  | { kind: "refused"; reason: "replace-ref-base"; variable: "GIT_REPLACE_REF_BASE"; remedy: "unset-variable" }
  | { kind: "could-not-run"; detail: string; remedy: "retry" };

/** check whether the repository and command environment are free of replacement refs */
export async function checkReplacementRefs(
  exec: GitExec,
  cwd: string,
  environment: NodeJS.ProcessEnv = process.env,
): Promise<ReplacementRefCheck> {
  if (environment.GIT_REPLACE_REF_BASE !== undefined) {
    return { kind: "refused", reason: "replace-ref-base", variable: "GIT_REPLACE_REF_BASE", remedy: "unset-variable" };
  }
  // git replace lists even dangling refs, which git for-each-ref can omit
  const listing = ["replace", "--list", "--format=short"];
  let result: ExecResult;
  try {
    result = await exec("git", listing, { cwd, preserveOutput: true });
  } catch (error) {
    const failure = normalizeGitRejection(error, { command: "git", args: listing });
    return { kind: "could-not-run", detail: failure.message, remedy: "retry" };
  }
  const { stdout, stderr } = result;
  const diagnostic = stderr?.trim();
  if (diagnostic) {
    return { kind: "could-not-run", detail: diagnostic.slice(0, GIT_DIAGNOSTIC_MAX_CHARS), remedy: "retry" };
  }
  if (stdout === "") return { kind: "pass" };
  const names = stdout.split(/\r?\n/u);
  if (names.pop() !== "" || !names.every(isValidReplacementName) || new Set(names).size !== names.length) {
    return { kind: "could-not-run", detail: "Git returned a malformed replacement-ref listing.", remedy: "retry" };
  }
  const refs = names.map(name => `${REPLACEMENT_REF_PREFIX}${name}`);
  return { kind: "refused", reason: "replacement-refs", refs, remedy: "remove-replacement-refs" };
}

function isValidReplacementName(name: string): boolean {
  if (name.includes("..") || name.includes("@{") || name.endsWith(".")) return false;
  for (const character of name) {
    if (character <= " " || character === "\u007f" || "~^:?*[\\".includes(character)) return false;
  }
  return name.split("/").every(part => part !== "" && !part.startsWith(".") && !part.endsWith(".lock"));
}
