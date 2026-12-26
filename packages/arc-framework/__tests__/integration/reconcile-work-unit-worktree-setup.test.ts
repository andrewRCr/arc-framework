/** A zero-exit setup must leave hooks usable before either provisioning path succeeds. */
import { resolvedWorktreePaths } from "../helpers/resolved-worktree-paths.js";
import { stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";

import { readWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { passingProjectionRemovalSlots } from "../../src/lib/git/worktree-removal.js";
import { createNodeProvisioningDependencies } from "../../src/lib/locus/provisioning-runtime.js";
import { provisionTransientLocus } from "../../src/lib/locus/provisioning.js";
import type { LocusIdentityV1 } from "../../src/lib/locus/schema/identity.js";
import {
  nodeReconcileWorkUnitWorktreeFs,
  reconcileWorkUnitWorktree,
} from "../../src/lib/work-unit/mutators/reconcile-work-unit-worktree.js";
import { commitAll, createTempRepo, makeGitExec } from "../helpers/integration.js";
import { removeGitBackedDirs } from "../helpers/temp-repo.js";

const postCreateScript = 'node project-setup.cjs "two words"';
const branch = "chore/setup-hooks";
const identity: LocusIdentityV1 = {
  kind: "errand", key: "setup-hooks", claimId: "a".repeat(32), protection: "full",
  branch, purpose: "errand", origin: "description", originEntry: null,
  state: "open", savedHead: null, changeRequest: null,
};

it.each(["errand", "work-unit"] as const)("rolls back %s setup and replays after repairing hooks", async (kind) => {
  const primary = await createTempRepo("arc-provision-hooks-");
  const linked = `${primary}-linked`;
  const exec = makeGitExec(primary);
  try {
    await writeFile(join(primary, "project-setup.cjs"), `
const { execFileSync } = require("node:child_process");
const { mkdirSync } = require("node:fs");
const { deepEqual } = require("node:assert/strict");
deepEqual(process.argv.slice(2), ["two words"]);
const repaired = execFileSync("git", ["config", "--bool", "--get", "fixture.setupRepaired"], { encoding: "utf8" });
if (repaired.trim() === "true") mkdirSync(".hooks/generated", { recursive: true });
`);
    await commitAll(primary, "seed project setup");
    await exec("git", ["config", "core.hooksPath", ".hooks/generated"]);
    await exec("git", ["config", "fixture.setupRepaired", "false"]);

    const provision = async (): Promise<string> => {
      if (kind === "work-unit") {
        const result = await reconcileWorkUnitWorktree({ exec, chdir: () => {}, fs: nodeReconcileWorkUnitWorktreeFs }, {
          mutation: "spawn", branch, base: "main", locationTemplate: linked, repo: "fixture",
          wuName: "setup-hooks", spawningIdentity: "test-user", primaryWorktreePath: primary, postCreateScript,
        });
        if (result.mutation !== "spawn") throw new Error("Expected work-unit spawn");
        return result.worktreePath;
      }
      const result = await provisionTransientLocus({
        proposal: {
          kind: "proposal", allocation: { kind: "spawn", primaryPath: primary },
          subject: { kind: "errand", key: identity.key, claimId: identity.claimId },
        },
        protection: "full", identity, branch, expectedBranchHead: null, base: "main", locationTemplate: linked,
        repo: "fixture", spawningIdentity: "test-user", parentCheckoutPath: null, establishedAt: "2026-10-08T00:00:00.000Z",
        dependencies: createNodeProvisioningDependencies({
          exec, base: "main", branch, postCreateScript, registeredHarnessDirs: "",
          projectionRemovalSlots: passingProjectionRemovalSlots,
        }),
      });
      if (result.kind === "error") throw result.error;
      if (result.kind === "refused") throw new Error(result.reason);
      return result.receipt.checkoutPath;
    };

    await expect(provision()).rejects.toThrow(
      /worktree\.post_create failed: Configured core\.hooksPath '\.hooks\/generated'.*Repair the setup command 'node project-setup\.cjs "two words"'/u,
    );
    await expect(stat(linked)).rejects.toMatchObject({ code: "ENOENT" });
    expect(resolvedWorktreePaths((await exec("git", ["worktree", "list", "--porcelain", "-z"])).stdout)).not.toContain(resolve(linked));
    expect((await exec("git", ["for-each-ref", "--format=%(refname)", `refs/heads/${branch}`])).stdout).toBe("");

    await exec("git", ["config", "fixture.setupRepaired", "true"]);
    expect(await provision()).toBe(linked);
    expect((await stat(join(linked, ".hooks/generated"))).isDirectory()).toBe(true);
    expect(await readWorktreeMarker(linked)).toMatchObject({
      kind: "present",
      marker: kind === "errand" ? { provisioning: "ready" } : { wuName: "setup-hooks" },
    });
  } finally {
    await removeGitBackedDirs([linked, primary]);
  }
});
