import { expect, it } from "vitest";

import { deriveAcceptedStopStartingPoint } from "../../../src/lib/git/accepted-stop-starting-point.js";
import type { RawGitExec } from "../../../src/lib/git/exec.js";
import { scriptGitExec } from "../../helpers/git-exec-fake.js";

const baseTipSha = "a".repeat(40);
const headSha = "b".repeat(40);
const tree = "c".repeat(40);
const bothCommits = { stdout: `${baseTipSha} commit 123\n${headSha} commit 456\n` };
const missingHead = { stdout: `${baseTipSha} commit 123\n${headSha} missing\n` };
const rawExec: RawGitExec = async () => ({ stdout: Buffer.from(tree) });
const options = { cwd: "/repo", baseTipSha, headSha, rawExec };

it.each([
  {
    failure: "shallow history",
    shallow: ["true", "false"],
    objects: [bothCommits],
    reason: "incomplete-history",
    remedy: /fetch --unshallow/,
  },
  {
    failure: "a missing commit",
    shallow: ["false"],
    objects: [missingHead, bothCommits],
    reason: "unverified-endpoints",
    remedy: /fetch the missing commits/iu,
  },
])("offers a repair for $failure and can offer the stop on retry", async ({ shallow, objects, reason, remedy }) => {
  const { exec } = scriptGitExec([
    { match: ["rev-parse", "--is-shallow-repository"], responses: shallow.map((stdout) => ({ stdout })) },
    { match: ["cat-file", "--batch-check"], responses: objects },
    { match: ["merge-base", "--all", baseTipSha, headSha], responses: [{ stdout: baseTipSha }] },
    { match: { prefix: ["merge-tree", "--write-tree"] }, responses: [{ stdout: tree }] },
  ]);

  await expect(deriveAcceptedStopStartingPoint({ ...options, exec })).resolves.toMatchObject({
    kind: "could-not-run", reason, recovery: { kind: "repair", remedy: expect.stringMatching(remedy) },
  });
  await expect(deriveAcceptedStopStartingPoint({ ...options, exec })).resolves.toEqual({
    kind: "offered", startingPoint: { diffBaseSha: baseTipSha, headSha },
  });
});
