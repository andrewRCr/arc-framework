import { expect, it } from "vitest";

import { deriveLocalReadStartingPoint, type LocalReadConclusion } from "../../../src/lib/git/local-read-starting-point.js";

import { buildLocalCompleteReviewInput } from "../../../src/lib/git/review-read-input.js";
import { scriptGitExec } from "../../helpers/git-exec-fake.js";

const admittedHeadSha = "a".repeat(40);
const observedBaseTipSha = "b".repeat(40);
const admission = { cwd: "/repo", admittedHeadSha, observedBaseTipSha };

it("withholds complete-pass credit when both the comparison and its difference were omitted", async () => {
  const diffBaseSha = "c".repeat(40);
  const { exec } = scriptGitExec([
    { match: ["rev-parse", "--is-shallow-repository"], responses: [{ stdout: "false" }] },
    { match: ["cat-file", "--batch-check"],
      responses: [{ stdout: `${observedBaseTipSha} commit 123\n${admittedHeadSha} commit 456\n` }] },
    { match: ["merge-base", "--all", observedBaseTipSha, admittedHeadSha], responses: [{ stdout: diffBaseSha }] },
  ]);
  const incomplete = { kind: "code-complete", input: buildLocalCompleteReviewInput(diffBaseSha, admittedHeadSha) };
  await expect(deriveLocalReadStartingPoint({ ...admission, exec, read: incomplete as LocalReadConclusion }))
    .resolves.toEqual({ kind: "not-credited", reason: "input-mismatch" });
});

it("does not credit an admitted code read that has not concluded", async () => {
  await expect(deriveLocalReadStartingPoint({ ...admission, read: { kind: "not-concluded" } }))
    .resolves.toEqual({ kind: "not-credited", reason: "not-concluded" });
});

it("withholds credit while the admitted history is shallow and credits the read after fetching history", async () => {
  const diffBaseSha = "c".repeat(40);
  const { exec } = scriptGitExec([
    { match: ["rev-parse", "--is-shallow-repository"], responses: [{ stdout: "true" }, { stdout: "false" }] },
    {
      match: ["cat-file", "--batch-check"],
      responses: [{ stdout: `${observedBaseTipSha} commit 123\n${admittedHeadSha} commit 456\n` }],
    },
    { match: ["merge-base", "--all", observedBaseTipSha, admittedHeadSha], responses: [{ stdout: diffBaseSha }] },
  ]);
  const options = {
    ...admission,
    exec,
    read: { kind: "code-complete" as const, comparison: null, input: buildLocalCompleteReviewInput(diffBaseSha, admittedHeadSha) },
  };

  await expect(deriveLocalReadStartingPoint(options)).resolves.toEqual({
    kind: "not-credited", reason: "admission-unavailable", detail: "The local repository is shallow.",
  });
  await expect(deriveLocalReadStartingPoint(options)).resolves.toEqual({
    kind: "credited", startingPoint: { diffBaseSha, headSha: admittedHeadSha },
  });
});

it("withholds credit when the local commit probe is malformed and credits on retry", async () => {
  const diffBaseSha = "c".repeat(40);
  const { exec } = scriptGitExec([
    { match: ["rev-parse", "--is-shallow-repository"], responses: [{ stdout: "false" }] },
    {
      match: ["cat-file", "--batch-check"],
      responses: [
        { stdout: `${observedBaseTipSha} commit 123\n` },
        { stdout: `${observedBaseTipSha} commit 123\n${admittedHeadSha} commit 456\n` },
      ],
    },
    { match: ["merge-base", "--all", observedBaseTipSha, admittedHeadSha], responses: [{ stdout: diffBaseSha }] },
  ]);
  const options = {
    ...admission,
    exec,
    read: { kind: "code-complete" as const, comparison: null, input: buildLocalCompleteReviewInput(diffBaseSha, admittedHeadSha) },
  };

  await expect(deriveLocalReadStartingPoint(options)).resolves.toEqual({
    kind: "not-credited", reason: "admission-unavailable", detail: "Git could not verify the observed commits.",
  });
  await expect(deriveLocalReadStartingPoint(options)).resolves.toEqual({
    kind: "credited", startingPoint: { diffBaseSha, headSha: admittedHeadSha },
  });
});
