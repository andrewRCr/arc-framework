/** settle files that a branch and its base both changed by checking the result Git makes of them */

import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { CheckDeclarationSchema, type CheckDeclaration } from "../checks/declaration.js";
import { displayLine, RUNNER_TEXT_LIMIT } from "../checks/display-text.js";
import { createCheckIndexView } from "../checks/index-view.js";
import { runCheckProcess } from "../checks/process.js";
import { parseTypedProjectFile, typedProjectFileLocation } from "../config/typed-file-reader.js";
import type { OverlapSettlement, OverlapSettler } from "../git/base-drift-types.js";
import type { GitExec } from "../git/exec.js";
import { readMergeTreeComposition } from "../git/merge-tree.js";
import { createExecaRawGitExec } from "../git/process-executor.js";

/**
 * settle an overlap only where checks declared on the base vouch for every shared file. Git must combine both sides
 * cleanly, and each such check must pass on the combined tree, read through a private index, so the checkout is never
 * touched. anything else leaves the overlap standing. one pair of commits is settled once, since a merge reads it
 * several times.
 * @param exec - Git over the checkout whose head is compared with its base
 * @returns the settler for that checkout
 */
export function createOverlapSettler(exec: GitExec): OverlapSettler {
  const settlements = new Map<string, Promise<OverlapSettlement>>();
  return ({ baseOid, headOid, paths }) => {
    const key = [baseOid, headOid, ...paths].join("\0");
    const settlement = settlements.get(key) ?? settle(exec, { baseOid, headOid, paths })
      .catch((error: unknown) => unsettled(`The combined result could not be checked: ${error instanceof Error ? error.message : String(error)}`));
    settlements.set(key, settlement);
    return settlement;
  };
}

function unsettled(detail: string): OverlapSettlement {
  const line = displayLine(detail, RUNNER_TEXT_LIMIT);
  return { status: "unsettled", detail: line.endsWith(".") ? line : `${line}.` };
}

async function settle(exec: GitExec, { baseOid, headOid, paths }: Parameters<OverlapSettler>[0]): Promise<OverlapSettlement> {
  // the base decides which files count, so a branch cannot widen what its own merge accepts
  const [base, head] = await Promise.all([baseOid, headOid].map((revision) => readDeclaredChecks(exec, revision)));
  const vouching = Object.entries(base ?? {}).filter(([, check]) => check.settles_overlap?.some((path) => paths.includes(path)));
  const settled = paths.flatMap((path) => vouching.filter(([, check]) => check.settles_overlap?.includes(path)).map(([check]) => ({ path, check })));
  if (!paths.every((path) => settled.some((entry) => entry.path === path))) return { status: "not-covered" };
  // the check's code comes from the checkout, so it can speak for the base's only where the branch declares it alike,
  // files included, and nothing uncommitted changes what runs
  const differing = vouching.filter(([id, check]) => !isDeepStrictEqual(check, head?.[id])).map(([id]) => id);
  if (differing.length > 0) return unsettled(`This branch does not declare ${differing.join(", ")} as its base does. Taking in the base makes them alike`);
  if ((await exec("git", ["status", "--porcelain", "--untracked-files=no"])).stdout !== "") {
    return unsettled("The checkout has uncommitted changes, so its checks may not be the committed ones. Commit or stash them, then retry");
  }

  const root = (await exec("git", ["rev-parse", "--show-toplevel"])).stdout.trim();
  const combined = await readMergeTreeComposition({ exec: createExecaRawGitExec(root), left: baseOid, right: headOid });
  if (combined.state === "conflict") return unsettled(`Git cannot combine both sides of ${combined.paths.join(", ")}.`);
  if (combined.state === "unavailable") return unsettled(combined.detail);

  const index = await createCheckIndexView(exec, root, combined.tree);
  try {
    for (const [id, check] of vouching) {
      const command = typeof check.command === "string" ? [check.command] : check.command;
      const result = await runCheckProcess(command, resolve(root, check.root), undefined, { shell: check.shell, indexFile: index.file });
      if (!result.started || result.notRunReason !== undefined) {
        return unsettled(`${id} could not run on the combined result: ${result.notRunReason ?? result.output}`);
      }
      if (result.exitCode !== 0) return unsettled(`${id} did not pass on the combined result: ${result.output}`);
    }
  } finally { await index.remove(); }
  return { status: "settled", settled };
}

type DeclaredChecks = CheckDeclaration["checks"];

/** the checks one commit declares, or nothing where its declaration is absent or invalid */
async function readDeclaredChecks(exec: GitExec, revision: string): Promise<DeclaredChecks | undefined> {
  const location = typedProjectFileLocation("check-declaration");
  const content = await exec("git", ["show", `${revision}:${location}`]).then(({ stdout }) => stdout, () => undefined);
  if (content === undefined) return undefined;
  const parsed = parseTypedProjectFile(content, "check-declaration", CheckDeclarationSchema);
  return parsed.status === "valid" ? parsed.value.checks : undefined;
}
